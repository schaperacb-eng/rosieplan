# RosiePlan on a phone

RosiePlan can be installed from the browser and used like an app. The phone layout is a step toward a native app later. The spending math already lives in plain TypeScript, separate from the React screens.

## Install on iPhone

1. Open RosiePlan in Safari.
2. Tap the Share button.
3. Tap **Add to Home Screen**.
4. Name it RosiePlan and tap **Add**.

The icon opens the app in standalone mode, without the Safari toolbar. After you log in on a phone, the first screen is **Available to Spend**.

## Install on Android

1. Open RosiePlan in Chrome.
2. Tap the browser menu.
3. Tap **Install app** or **Add to Home screen**.
4. Confirm.

Chrome uses the web app manifest (`app/manifest.ts`): the name is RosiePlan, the theme color is Rosie pink `#d9568a`, and the background is cream `#faf7f2`.

## What the installed app does

- The manifest asks for `display: standalone` and starts at `/dashboard/home`.
- Icons live in `public/icons`, with `public/apple-touch-icon.png` for iOS.
- The viewport uses `viewport-fit=cover`. The dashboard header pads for the notch, and the bottom tab bar pads for the home indicator.
- On screens narrower than 640px, the main sections move to a bottom tab bar. The desktop links stay in the top bar at 640px and wider.
- A service worker (`public/sw.js`) caches only the app icons. It does not cache pages, login, or any budget, bank, or other financial response. Those requests always go to the network.

## Available to Spend

`lib/budget/available-to-spend.ts` answers how much of this month's bills and day-to-day spending is still unused.

It calls `buildCategorySummary` in `lib/budget/utils.ts`. That helper already decides what counts as spent: an entered actual amount, otherwise the budget on a cleared row, otherwise zero. Income and savings transfers are not part of the spending plan, so they are left out.

The screen shows that remaining amount, a spent-versus-planned bar, and the largest categories. The same function can be called from a future native screen with the month's `BudgetItem` list.

## A native app later

The web app is the first phone version, not the store app. A later Expo or React Native app can reuse the framework-free modules under `lib/` — especially `lib/budget`, `lib/savings`, `lib/loans`, and `lib/assets` — and draw its own screens.

A practical split when that work starts:

1. Keep calculations and route names in `lib/`. Do not import React there.
2. Move those modules into a shared package when the native project is created, instead of rewriting the formulas.
3. Rebuild the screens with native components. The web components in `components/` stay on the website.
4. Add the things a browser cannot do well — system notifications, home-screen widgets, and a store listing — in the native project.

Until then, Add to Home Screen is the install path. Desktop browsers keep the current top navigation and still open the budget ledger after login.
