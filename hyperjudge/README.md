# HyperJudge (iPhone and Android app)

HyperJudge by HyperMixer: watch a reel on Instagram, tap AssistiveTouch, guess the creator's
follower count in the Dynamic Island. Scores come from the HyperMixer server (`/api/judge`).

- App id `com.kraftxworks.hyperjudge`, widget `com.kraftxworks.hyperjudge.widget`,
  App Group `group.com.kraftxworks.hyperjudge`. iOS 17+.
- Expo SDK 58, built with EAS in the cloud (no Xcode needed on the Mac).

## How a round works

1. AssistiveTouch runs the shortcut: Take Screenshot → Extract Text from Image →
   **Start HyperJudge Round** (an action this app adds to Shortcuts).
2. The Dynamic Island pops open: "How many followers? 10K" with < > (1K, 2K, 5K … 10M+),
   Lock in and ✕. Long-press the island to open it again later.
3. Tap the island to open the app instead and use the scroll wheel.
4. After Lock in the island shows "Judging…", then the result in plain words, e.g.
   "👌 Close! +1 · @x has 2.1M · you said 10K · 12 pts · 🔥 2 in a row". It clears after 8 seconds.

## Android: share a reel, guess in a floating pill

Android has no Dynamic Island or AssistiveTouch shortcut, so a round starts from Instagram's
share sheet: Share on a reel → HyperJudge (or share a screenshot). The app's activity is
see-through (`plugins/withFloatingPill.js`), so the reel stays on screen and `Pill.tsx` draws only
a black pill at the top: the question, < 10K >, Lock in, then "Judging…" and the result. It closes
itself after 8 seconds. Links go to `/api/judge` as `{ url, guess }`, screenshots as a shrunk JPEG
`{ image, guess }`. The share intent comes from `expo-share-intent` (iOS share extension off).
Accounts live in SecureStore on Android (the App Group on iPhone). No special permissions.

```sh
npm run build:android-preview   # an APK to install and try
npm run build:android           # the Play Store bundle
```

## Setup in the app (3 taps)

1. **Add the HyperJudge shortcut**: shares `assets/HyperJudge.shortcut` (built by
   `shortcuts/build_hyperjudge_app.py`, signed on a Mac with `shortcuts sign --mode anyone`).
2. **Turn on AssistiveTouch**: opens Settings → Accessibility (`App-prefs:` link, falls back
   to the app's own settings page). App Review sometimes questions `App-prefs:` links; if so,
   drop them and keep the fallback.
3. **Open Instagram**.

If the intent's name or the team id changes, rebuild and re-sign the shortcut. The module's
Swift lives in `modules/hj-live/ios` (only the root `/ios` is generated and ignored).

## Accounts and leaderboard

Same accounts as HyperMixer (the Hypercurated Firebase project). Email and password use
Firebase's REST API; Apple, Google and Microsoft open HyperMixer's sign-in page
(`/?signin=google&app=hyperjudge`) in a sign-in sheet that returns to `hyperjudge://auth`.
The session sits in the App Group so island rounds are scored to the account.
`GET /api/judge?board=1&period=today|all` serves the leaderboard (top 50, plus your rank).

## Where things are

- `targets/widget/HyperJudgeWidget.swift`: the Live Activity (island + Lock Screen).
- `targets/widget/_shared/HJShared.swift`: round logic, the Shortcuts action and the island
  buttons. Linked into both the app and the widget by `@bacons/apple-targets`.
- `modules/hj-live`: lets the React Native screen lock in a wheel guess (calls `HJBridge`).
- `App.tsx`: Play (setup, wheel, last result), Leaderboard, sign-in sheet. `auth.ts`, `setup.ts`.

## Build

```sh
cd hyperjudge
npm install
npx eas-cli@latest init            # once: creates the Expo project, writes extra.eas.projectId
npx eas-cli@latest build --profile preview --platform ios
```

EAS asks for the Apple developer sign-in the first time and creates the app id, the widget id,
the App Group and the profiles. Add the team id to `app.json` as `ios.appleTeamId`
(apple-targets needs it for the widget). Everything here is native, so changes to the Swift
files need a new build; changes to `App.tsx` can go out with EAS Update once it's set up.
