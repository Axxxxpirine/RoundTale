# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Stack

delegated: Expo React Native with strict TypeScript, Expo Router, React Native Firebase (Authentication and Cloud Firestore on the free Spark plan, without Cloud Functions or push notifications), React Hook Form, Zod, and i18next. Development and verification stay local.

## Users

Magic: The Gathering players recording in-person games with registered friends and manually named guests. The primary user is at a physical table, often using the phone one-handed while other players are waiting.

## Product Purpose

RoundTale records live or past games, gives every registered participant one shared result, gathers an anonymous aggregate rating, and turns the archive into useful personal statistics.

## Positioning

A shared table scorebook: one organizer captures the session once, confirmed account participants inherit the same record, and guests still fit naturally without being forced to install the app.

## Operating Context

The app is used around a physical game table and later for retrospective entry. It must tolerate unreliable connectivity, app backgrounding during a timer, compact phone screens, French and English content, and both light and dark system appearances.

## Capabilities and Constraints

- An account is required to use the app. Authentication offers email/password, Apple, and Google.
- Friends use unique handles, mutual requests, and shared invitations.
- Private reusable guest entries never gain app access, ratings, or automatic account matching.
- Games support 2–8 participants, live or retrospective capture, pause/resume timing, a winner, draw, or no result.
- Live games include an organizer-controlled table tracker for 2–8 participants. It starts at 40 life for Commander, 25 for Brawl, and 20 for other supported formats; records life, poison, energy, experience, commander tax per commander, commander damage per source, Monarch, Initiative, persistent City’s Blessing, and day/night; keeps a bounded undo history; and warns at the normal 0-life, 10-poison, and 21-damage thresholds without forcing a result over card effects or house rules.
- Retrospective capture records the actual local date, start time, duration, and result. The organizer can later correct format, participants, commanders, duration, and result; every correction is timestamped and announced to the other registered participants.
- V1 formats are Commander, Standard, Modern, Pioneer, Legacy, Vintage, Pauper, Draft, Sealed, Brawl, and a named custom format.
- Commander and Brawl use debounced Scryfall search with a bounded local cache and a readable offline fallback. Search accepts official French printed names and canonical English Oracle names. Each new selection freezes the stable Oracle identifier, the official French name and French printing image when available, plus the English Oracle name. The interface displays only the language currently selected for the app; English is the explicit fallback when no French paper printing exists. Commander presents one commander by default and reveals an optional second slot only for Partner or Background; Brawl permits one Brawl-legal commander. Full deck legality is not validated.
- Each registered participant may rate once from 1–5. Individual scores stay private to their author; the app shows only the aggregate and count, and hides the average below two ratings. Because the count and sum are readable by the game's members, a very small number of ratings can reveal an individual score.
- Friend requests, invitations and corrections appear as in-app notifications. There are no push notifications.
- Personal statistics cover played games, wins, win rate, total duration, most-played format, format distribution, and most-played commander.
- History can be narrowed by format, player, commander, personal victory, and recent period without hiding the active filter count.
- Every secondary route has an explicit exit. It uses the real navigation history when available and falls back to a stable parent destination when a screen was opened directly or replaced after a completed workflow; top-level tabs and the signed-out entry screen are the only intentional roots.
- The app is phone-first. Dedicated tablet layouts, decklists, tournaments, chat and social feed are outside scope. It is published on the App Store and funded by one banner ad and a "Remove ads" purchase.

## Brand Commitments

RoundTale is the selected public product name. Its compact Impeccable direction treats every screen as a native scorebook: strict vertical rhythm, one clear action per surface, compact continuous lists, a centered tabular chrono, and participant rows that preserve alignment before decoration. The app uses system typography, platform icons, native components, and authored vector/code geometry only; it does not depend on generated illustration, ornamental texture, or a radial table diagram. Scryfall thumbnails are factual card references attached to a player selection, never decorative backgrounds. Do not use Wizards logos, copied mana symbols, copied interface chrome, or fabricated card art.

## Evidence on Hand

The current Expo implementation, local Firebase emulator flows, compact iOS simulator captures, and `DESIGN.md` are the source of truth for the working product. Demo profiles and game facts remain synthetic; Scryfall card snapshots are external reference data and must retain their own identifiers and URLs.

## Product Principles

- Table speed beats configuration depth.
- One shared fact pattern represents a game.
- Compact hierarchy beats ornamental composition; spacing, baselines, and text growth remain predictable.
- Identity, guest data, and individual ratings stay private by default.
- Native trust on iOS and Android outranks cross-platform sameness.
- History should reward play without turning play into administration.

## Accessibility & Inclusion

Support Dynamic Type and Android font scaling, VoiceOver and TalkBack labels, iOS 44 pt and Android 48 dp touch targets, reduced motion, high contrast, light and dark themes, and complete French/English localization.
