# Firebase setup

RoundTale has no demo mode: every build needs a Firebase project. Development builds can point at the local Emulator Suite; Release builds always use the production project. No Firebase credential or remote deployment is included in the repository.

RoundTale is built for the free **Spark** plan: it uses Firebase Authentication and Cloud Firestore only, with no Cloud Functions, no Cloud Messaging and no billing account. Everything a server would do runs in the app, and `firestore.rules` is the only server-side guarantee (see "Security model").

## Native development build

1. Create or select a Firebase project for your own development environment.
2. Register an iOS app with the bundle id from `app.json` (`ch.joey.roundtale`, or your own). Android is not maintained.
3. Download `GoogleService-Info.plist` from your Firebase project and put it at the repository root. It is ignored by git: never commit it.
4. Copy `.firebaserc.example` to `.firebaserc` and replace the default project id with your local Firebase project id.
5. Copy `.env.example` to `.env.local`, set `EXPO_PUBLIC_FIREBASE_ENABLED=true`, and add the Google OAuth web client id if needed. These switches only affect development builds (see below).
6. Run `npm run ios`: it generates the native iOS project the first time (`npx expo prebuild -p ios` does it on its own). React Native Firebase requires a development build; Expo Go is not supported.

## Environment switches and Release builds

Expo loads `.env.local` for every build, including `Release` exports, so a local emulator setting would otherwise end up in an App Store binary (this happened in 1.0.0 (3)). `src/services/firebase/client.ts` therefore decides from `__DEV__`:

| Build | Firebase | Emulators (127.0.0.1) | "FIREBASE LOCAL" label | App Check provider |
| --- | --- | --- | --- | --- |
| Debug / `npx expo run:ios` | `EXPO_PUBLIC_FIREBASE_ENABLED` | `EXPO_PUBLIC_USE_FIREBASE_EMULATORS` | only with emulators | debug (none with emulators) |
| Release (simulator, TestFlight, App Store) | always on, production project | never | never | App Attest, DeviceCheck fallback |

## Release build (App Store)

1. Make sure `GoogleService-Info.plist` at the repository root is the production one for `ch.joey.roundtale`.
2. Bump `expo.ios.buildNumber` in `app.json`.
3. Regenerate the native project and pods from a clean state:

   ```sh
   npx expo prebuild -p ios --clean
   ```

   Run CocoaPods with a UTF-8 locale (`export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8`) if `pod install` fails with `Unicode Normalization not appropriate for ASCII-8BIT`.
4. Archive the `RoundTale` scheme in `Release` from `ios/RoundTale.xcworkspace` (Xcode › Product › Archive, or `xcodebuild archive`), then upload through the Organizer or `xcodebuild -exportArchive` with an App Store export options plist.
5. Before uploading, launch a Release simulator build and check that the home screen shows no "FIREBASE LOCAL" label and that sign-in has no demo account:

   ```sh
   npx expo run:ios --configuration Release
   ```

   For a simulator build made directly with `xcodebuild`, pass `CODE_SIGN_IDENTITY="-"` rather than `CODE_SIGNING_ALLOWED=NO`. Without an ad-hoc signature, Firebase Auth fails with `auth/keychain-error`.

   The simulator cannot attest with App Attest or DeviceCheck: once App Check is enforced (see "App Check"), a Release simulator build can still open but can no longer sign in or sync. Check those on a device through TestFlight.

## Native build plugins

- React Native Firebase is opted out of Swift Package Manager through the `@react-native-firebase/app` plugin option `ios.disableSPM`, and `expo-build-properties` links pods as static frameworks.
- `expo-build-properties` `ios.enableSceneSupport: true` moves React Native startup into Expo's `ExpoAppSceneDelegate` and adds the scene manifest to Info.plist. Apps built with the iOS 27 SDK (Xcode 27) that don't adopt the UIScene life cycle crash at launch in `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption`. This needs `expo` 57.0.23 or newer, and the flag can be removed after upgrading to SDK 58.
- `plugins/with-pods-deployment-target.js` adds a Podfile `post_install` step that raises every pod's `IPHONEOS_DEPLOYMENT_TARGET` to 16.4, the app's minimum, because Xcode 27 rejects the older targets some podspecs still declare.
- The `@react-native-firebase/app-check` plugin adds `RNFBAppCheckModule.sharedInstance()` before `FirebaseApp.configure()` in `AppDelegate.swift` and the matching import in the bridging header. Keep it after `@react-native-firebase/app` in `app.json`: Expo runs the AppDelegate mods in reverse order, so the App Check block is written first and the app plugin then sees `FirebaseApp.configure()` already present. In the other order, `configure()` would be called twice and the app would crash at launch. For the same reason, regenerate an `ios/` folder made before App Check with `npx expo prebuild -p ios --clean`: without `--clean`, the existing AppDelegate keeps its `configure()` and the plugin adds a second one.
- `expo.ios.entitlements` sets `com.apple.developer.devicecheck.appattest-environment` to `production`, which App Check requires for App Attest.

If a Debug build stops linking after a React Native or Expo upgrade (for example duplicate or missing `Sealable` symbols between `React-Core-prebuilt` and source pods), the `ios/` folder or DerivedData is stale. `ios/` is generated, so recreate it with `npx expo prebuild -p ios --clean`, delete `~/Library/Developer/Xcode/DerivedData/RoundTale-*`, then run `npx expo run:ios` again.

When Firebase is enabled, the app subscribes in real time to the signed-in account's games, friends, private guests and notifications. Every operation that touches several documents (claiming a handle, answering a friend request, inviting players, correcting a game, rating it, deleting the account) is a single batch or transaction from `src/services/firebase/client.ts`, and the rules check its documents against each other with `getAfter()`. Notifications live in the app only: without a server there are no push notifications.

## Emulator Suite

Install Java 21 or newer, then run:

```sh
npm run firebase:emulators
npm run test:rules
```

`npm run firebase:emulators` uses the project id in your `.firebaserc`; `npm run test:rules` always runs offline against the demo project `demo-magic-scorebook`. Auth, Firestore and the Emulator UI are configured in `firebase.json`. No command in this repository deploys Firebase resources; publishing the rules to production is `npx firebase deploy --only firestore` (rules and indexes, both free on Spark).

## App Check

The API key in `GoogleService-Info.plist` is public, so without App Check anyone could create accounts and run requests until the Spark daily quota is spent, leaving the app unusable for everyone until the reset. App Check makes Firestore and Authentication accept only requests that carry a token from a genuine copy of the app.

`startAppCheck()` in `src/services/firebase/client.ts` runs before the first Auth or Firestore call:

- Release builds use `appAttestWithDeviceCheckFallback`. React Native Firebase falls back to DeviceCheck only below iOS 14, and RoundTale requires iOS 16.4, so every device attests with App Attest.
- Development builds use the debug provider. Its token is `EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN` from `.env.local` when set; the variable is read only in development code, so it never ships in a Release bundle.
- With the Emulator Suite, App Check is not started: the emulators ignore it.

### Console setup

1. Apple Developer: note the Team ID (Account › Membership details). With automatic signing, Xcode adds the App Attest capability to the `ch.joey.roundtale` identifier when it signs the archive. With manual profiles, enable **App Attest** on the identifier and regenerate the App Store profile.
2. Firebase console › App Check › Apps › the iOS app `ch.joey.roundtale` › **App Attest**: enter the Team ID and save. The default token lifetime (1 hour) is fine. DeviceCheck registration (a DeviceCheck `.p8` key, its Key ID and the Team ID) is optional, since no supported device uses it.
3. Debug token for the simulator and development builds against the real project:
   - Generate a UUID (`uuidgen`), add it in App Check › Apps › the iOS app › ⋮ › **Manage debug tokens**, and put it in `.env.local` as `EXPO_PUBLIC_APP_CHECK_DEBUG_TOKEN`. Restart Metro after changing it.
   - Without the variable, the debug provider generates a token on each install and logs it in the Xcode console (`App Check debug token: …`); register that one instead.
   - A debug token lets any client pass App Check: never commit it, keep one per developer machine, and delete it in the console if it leaks.

### Gradual rollout

Registering the app does not enforce anything: Firestore and Authentication stay in monitoring mode until **Enforce** is pressed.

1. Ship a build that includes App Check (bump `expo.ios.buildNumber`, archive, TestFlight). Builds uploaded before App Check, such as 1.0.0 (3), send no token.
2. Use the TestFlight build on a device and a development build with a registered debug token. In App Check › **APIs**, open Cloud Firestore and Authentication: requests from these builds must show as **Verified**. Unverified requests come from older builds or from clients without a token.
3. Once verified requests dominate and nothing still in use sends unverified ones, enforce **Cloud Firestore** first. Enforcement takes up to 15 minutes to apply. Check that sign-in, sync and invitations still work on the TestFlight build.
4. Then enforce **Authentication** and check sign-in again (email, Apple and Google).
5. If a legitimate build is refused, press **Unenforce** on that API: requests are accepted again within minutes, without an app update.

After enforcement, a build without a valid token (older builds, Release simulator builds, development builds without a registered debug token) can no longer sign in or read data.

## Security model

- Firestore denies access by default; `tests/emulator/firestore.rules.test.cjs` replays every batch the app writes and the matching abuse.
- Profiles hold public fields only (handle, display name, language). A handle is reserved in `handles/{handle}` in the same batch as the profile, so two accounts can never share one.
- Friendship exists only after the recipient accepts a request; a refused request cannot be sent again for 30 days. Blocking removes both friendship records atomically. The owner alone can read their block list.
- A game is readable by the accounts in `memberIds`, which the organizer writes; the app only lists games where the account also has a seat. Invitations go to friends only, and only the invitee can accept one.
- Only the organizer edits game facts. A correction bumps `revision` by one and writes its `revisions/{n}` entry and notices in the same batch.
- Each confirmed player rates once. The score is stored in `games/{id}/ratings/{uid}`, readable by its author only; the game keeps `ratingCount` and `ratingSum`, which every member can read, and the app shows the average from two ratings. The first rating can be recovered from the sum and a later score can sometimes be inferred from changes to that sum.
- Notices are written by the player whose action they announce, and only as part of that action (a friend request, an invitation, a correction).
- Account deletion runs in the app after a fresh sign-in: the Sign in with Apple token revocation, then a permanent `deletedAccounts/{uid}` marker (only the marker lets the account remove its ratings, refused requests and games, anonymize its seats or clear its name from corrections, and it can never rate or send a request again), then ratings, games (handed to the first accepted player or deleted when nobody else confirmed them, otherwise left with an anonymous seat), friendships, requests, guests and notices, and last the profile with its handle and the Firebase account. The profile goes last so an interrupted deletion can still be resumed from the app; each step can be retried.
- A handle is released only together with its profile (profile deleted or handle changed in the same batch).
- Game writes are checked in depth: commanders (at most two per seat, image URLs restricted to `https://cards.scryfall.io/`), the result, the live tracker (at most eight players and forty history entries) and timestamps. Every member listed in `memberIds` must hold a seat as organizer, pending or accepted player: a player who declined or left can never be added back silently.
- Guests remain private records owned by their creator and never receive app access or statistics.

### Upgrade to 1.1

Deploy the three collection-group indexes in `firestore.indexes.json` and wait for them to finish building. Deploy and verify `firestore.rules` before distributing the new client. Check both 1.0.3 and 1.1 against the updated rules. Account deletion queries the caller’s seats, ratings and corrections even when they previously declined a game or removed it from history. It must complete online. The app can resume an interrupted deletion on the next sign-in.

User-scoped writes cannot rewrite other users’ notifications, block lists or technical seat references. Run the administrative repair after legacy deletions and as part of ongoing deletion handling. With authorized Admin credentials and the project selected in `.firebaserc`, run `node scripts/cleanup-deleted-accounts.cjs --project PROJECT_ID` to inspect counts without writes. The scan can consume significant reads. Review the counts and quota first. Only an explicitly approved run should add `--apply --confirm-project PROJECT_ID`. The script checks the deletion marker and absence of both the Auth user and public profile. It preserves shared results and aggregate ratings. Exit code 2 indicates items needing manual review. Repeat the dry run to verify the result.

### Spark plan limits

- 50,000 document reads and 20,000 writes per day for the whole project; past them, the app stops syncing until the daily reset (no charge). Live, paused and pending games keep one participants listener, so a live tracker update costs one read per device watching the game; settled games read their seats once and again only when their revision or members change.
- No rate limiting beyond the rules: a player can still send many valid friend requests or corrections.
- Once enforced, App Check keeps clients other than the app from spending the quota; a signed-in player using the genuine app is still limited only by the rules.
