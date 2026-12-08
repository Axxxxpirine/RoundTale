# Contributing to RoundTale

Thanks for helping. RoundTale is a small project maintained by one person, so a little preparation goes a long way.

## Before you start

- **Bugs**: open an issue with the app version (iOS Settings › General › iPhone Storage › RoundTale), your iPhone model and iOS version, and the steps that reproduce the problem.
- **Features and larger changes**: open an issue first and describe what you want to change and why, so we can agree on it before you spend time on code.
- **Small fixes** (typos, translations, obvious bugs) can go straight to a pull request.

Set up the project with the steps in [README.md](README.md#running-locally). Work against the Firebase Emulator Suite, never against a production database.

## Pull requests

- One topic per pull request, with a short description of what changes for the player.
- All checks must pass:

  ```sh
  npm run typecheck
  npm test
  npm run test:rules
  ```

- Add or update unit tests for any change in `src/domain/`, `src/services/` or `src/store/`.
- Every Firestore write the app makes must be allowed by `firestore.rules`, and every abuse of it refused. When you change the rules or a write, add a scenario in `tests/emulator/` and test it on a full table (8 players with commanders and the tracker): Firestore caps a request at 1000 rule expressions, and small tables hide that limit.
- Every text shown to players exists in English and French (`src/i18n/`).
- Keep the app usable one-handed at a table: large touch targets, readable in light and dark mode and with large text sizes.

## License

RoundTale is licensed under the Apache License 2.0. Unless you state otherwise, any contribution you submit is licensed under the same terms (section 5 of the license). The RoundTale name, icon and brand artwork are not covered (see [NOTICE](NOTICE)).
