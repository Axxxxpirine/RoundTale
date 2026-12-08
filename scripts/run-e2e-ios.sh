#!/usr/bin/env bash
set -euo pipefail

E2E_APP_ID="${E2E_APP_ID:-$(node -p 'require("./app.json").expo.ios.bundleIdentifier')}"
E2E_PROJECT_ID="${E2E_FIREBASE_PROJECT_ID:-magicscorebook-app}"
E2E_MAESTRO_BIN="${MAESTRO_BIN:-$(command -v maestro || true)}"
E2E_TMP_DIR="$(mktemp -d -t magic-scorebook-e2e.XXXXXX)"
E2E_FIREBASE_PID=""
E2E_METRO_PID=""

cleanup() {
  if [[ -n "$E2E_METRO_PID" ]]; then kill "$E2E_METRO_PID" 2>/dev/null || true; fi
  if [[ -n "$E2E_FIREBASE_PID" ]]; then kill "$E2E_FIREBASE_PID" 2>/dev/null || true; fi
  rm -rf "$E2E_TMP_DIR"
}
trap cleanup EXIT INT TERM

if [[ -z "$E2E_MAESTRO_BIN" ]]; then
  echo "Maestro CLI is required. Install it from https://docs.maestro.dev/maestro-cli/how-to-install-maestro-cli" >&2
  exit 1
fi

if ! xcrun simctl list devices booted | rg -q '\(Booted\)'; then
  echo "Start one iOS Simulator before running the E2E suite." >&2
  exit 1
fi

if ! xcrun simctl get_app_container booted "$E2E_APP_ID" app >/dev/null 2>&1; then
  echo "The iOS development build is not installed. Run npm run ios once, then retry." >&2
  exit 1
fi

for E2E_PORT in 4000 8080 8081 9099; do
  if lsof -nP -iTCP:"$E2E_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $E2E_PORT is already in use. Stop the current Expo/Firebase development servers, then retry." >&2
    exit 1
  fi
done

wait_for_port() {
  local port="$1"
  local label="$2"
  local host="${3:-127.0.0.1}"
  local log_file="${4:-}"
  for _ in {1..120}; do
    if nc -z "$host" "$port" >/dev/null 2>&1; then return 0; fi
    sleep 0.5
  done
  echo "$label did not start." >&2
  if [[ -n "$log_file" && -f "$log_file" ]]; then tail -n 80 "$log_file" >&2; fi
  return 1
}

npx firebase emulators:start --project "$E2E_PROJECT_ID" --only auth,firestore >"$E2E_TMP_DIR/firebase.log" 2>&1 &
E2E_FIREBASE_PID=$!
wait_for_port 9099 "Firebase Auth Emulator" 127.0.0.1 "$E2E_TMP_DIR/firebase.log"
wait_for_port 8080 "Firestore Emulator" 127.0.0.1 "$E2E_TMP_DIR/firebase.log"

E2E_FIREBASE_PROJECT_ID="$E2E_PROJECT_ID" npm run test:e2e:seed

EXPO_PUBLIC_FIREBASE_ENABLED=true EXPO_PUBLIC_USE_FIREBASE_EMULATORS=true \
  npx expo start --dev-client --clear >"$E2E_TMP_DIR/metro.log" 2>&1 &
E2E_METRO_PID=$!
wait_for_port 8081 "Expo development server" 127.0.0.1 "$E2E_TMP_DIR/metro.log"

MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
  "$E2E_MAESTRO_BIN" test \
  -e APP_ID="$E2E_APP_ID" \
  --test-output-dir=.maestro/results \
  .maestro/flows/two-account-ios.yaml
