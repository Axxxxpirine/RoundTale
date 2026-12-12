# RoundTale

Life counter and shared game journal for in-person Magic: The Gathering games.

[Download on the App Store](https://apps.apple.com/app/id6807218469) · iOS 16.4 or later

Version 1.1 adds iPad layouts. The app supports ten locale variants across French, English, German, Italian, Spanish and Portuguese.

## What it does

- **Live games**: 2 to 8 players, life totals, poison, energy, experience, commander tax and commander damage, the Monarch, the Initiative, the City's Blessing, day and night, a pausable timer and undo.
- **Shared history**: find friends by handle, invite them to a game or add guests without an account. Every registered player who accepts sees the same game in their history.
- **Formats and commanders**: Commander, Brawl, Standard, Modern, Pioneer, Legacy, Vintage, Pauper, Draft, Sealed or a custom format, with commander search in English or French.
- **Past games and statistics**: record games played earlier, filter the history, follow games played, wins, win rate, time at the table and favorite formats and commanders, and rate each game from 1 to 5.

## Tech stack

- [Expo](https://expo.dev) SDK 57 and React Native 0.86, strict TypeScript, Expo Router
- [React Native Firebase](https://rnfirebase.io): Authentication, Cloud Firestore, App Check and Crashlytics (error reports), on the free Spark plan (no Cloud Functions)
- Zustand, React Hook Form, Zod and i18next
- Card data from the [Scryfall API](https://scryfall.com/docs/api)
- Google Mobile Ads and StoreKit for the banner and the "Remove ads" purchase

The app is built and maintained for iOS. The Android configuration is still in the project but is not maintained.

## Running locally

You need Node.js 22.22 or newer, npm, Xcode with an iOS Simulator, CocoaPods, Java 21 or newer (for the Firebase emulators) and the Firebase CLI (`npx firebase` works too). RoundTale uses native modules, so it runs in a development build, not in Expo Go.

1. Install the locked dependencies with `npm ci`. The local CommonJS adapter under `packages/` lets Expo Router use the patched ESM URI decoder.
2. Create your own free Firebase project and register an iOS app in it, then put its `GoogleService-Info.plist` at the repository root. [FIREBASE_SETUP.md](FIREBASE_SETUP.md) walks through every step. Never commit this file.
3. Copy `.firebaserc.example` to `.firebaserc` and put your Firebase project id in it, copy `.env.example` to `.env.local`, then set `EXPO_PUBLIC_FIREBASE_ENABLED=true`. Keep `EXPO_PUBLIC_USE_FIREBASE_EMULATORS=true` to work against the local Emulator Suite instead of a real database.
4. Start the emulators: `npm run firebase:emulators`.
5. Build and launch the app in the simulator: `npm run ios` (it runs `expo run:ios`, which generates the native project the first time).

Email and guest sign-in work with your own Firebase project. Sign in with Google also needs your own OAuth client: replace `expo.extra.googleIosClientId` in `app.json` with the iOS client id from your `GoogleService-Info.plist`. Running on a physical iPhone or iPad needs your own Apple team in `expo.ios.appleTeamId`.

## Checks

Run these before opening a pull request:

```sh
npm run typecheck   # TypeScript
npm test            # unit tests (Jest)
npm run test:rules  # Firestore security rules against the emulator
```

The end-to-end iOS scenario (Maestro, two accounts) is described in [E2E_TESTING.md](E2E_TESTING.md).

Before testing a release on hardware, register each device with AdMob using the comma-separated IDs in `EXPO_PUBLIC_ADMOB_TEST_DEVICE_IDS` at build time. Verify the test-ad label on each device. Development builds use a test unit. Check the UMP message and privacy options in every target region. The app only requests non-personalized ads. Test StoreKit in the sandbox, including Ask to Buy, interrupted purchases and restore after reinstall.

## Project layout

- `app/`: screens and routes (Expo Router)
- `src/domain/`: game logic, schemas and pure helpers, with their unit tests
- `src/services/`: Firebase, Scryfall, ads, purchases and error reporting
- `src/store/`: app state (Zustand)
- `src/components/`, `src/theme/`, `src/i18n/`: interface, design tokens and translations
- `firestore.rules`: the only server-side guarantee on the Spark plan, covered by `tests/emulator/`
- `PRODUCT.md`, `DESIGN.md`: product and design notes

## Name and branding

The code is open source; the RoundTale name, the app icon and the brand artwork in `assets/` are not (see [NOTICE](NOTICE)). If you publish your own version, give it its own name and icon, and replace every identifier that belongs to the official app:

- in `app.json`: `name`, `slug`, `scheme`, `ios.bundleIdentifier`, `ios.appleTeamId`, `extra.googleIosClientId` and the AdMob app id (`react-native-google-mobile-ads` plugin);
- in `src/services/ads.ts`: the banner ad unit and `TEST_DEVICE_IDS`;
- in `src/services/purchases.ts`: the "Remove ads" product id;
- your own Firebase project, privacy policy and support pages (`src/config/`).

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

RoundTale is an independent, unofficial app, not affiliated with Wizards of the Coast. Magic: The Gathering is a trademark of Wizards of the Coast LLC.
