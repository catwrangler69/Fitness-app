# Coach

A coach for cycling, weightlifting and running, for beginners and for people who already train. Today's workout sets today's food targets, and what you log changes what comes next.

This is the core app: setup, Today, Train, Eat and Progress. It is not medical advice.

## Run it on your iPhone

You need a computer with [Node.js](https://nodejs.org) 22 or newer, and the **Expo Go** app from the App Store.

```
git clone https://github.com/catwrangler69/Fitness-app.git
cd Fitness-app
npm install
npx expo start
```

Put the phone and computer on the same Wi-Fi, then scan the code with the iPhone camera. If the phone cannot connect, use `npx expo start --tunnel`.

Two things to know:

- The computer has to be running `npx expo start` when you open the app this way. Installing it as a normal app needs an Apple Developer account and TestFlight.
- The project uses Expo SDK 58. The store version of Expo Go supports one SDK at a time, so when it moves to SDK 59 this project must be upgraded too: `npx expo install expo@^59.0.0 --fix`.

## Food data

A short list of common foods is built in and works offline, with rounded typical values. **Search USDA online** uses USDA FoodData Central. It works without setup but has a low shared limit. For your own free limit, get a key at [api.data.gov](https://api.data.gov/signup/) and put it in a file named `.env.local`:

```
EXPO_PUBLIC_USDA_API_KEY=your-key
```

That key is built into the app, so use it only for this free service. Never put a private key in an `EXPO_PUBLIC_` setting.

Barcodes use [Open Food Facts](https://openfoodfacts.org), under the Open Database License. Its data is kept separate from the built-in list.

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/engine` | Every calculation and safety rule, with no screen code |
| `src/data` | Built-in foods, meal ideas, online lookups |
| `src/store` | Saved data, kept on the phone |
| `src/app` | The screens |
| `src/ui` | Shared colors, fonts and controls |
| `tests` | Automated tests |

Run the checks with `npm test` and `npm run typecheck`. The tests include 100 simulated people using the app for 12 weeks. For more, run `SIM_PEOPLE=1000 npm test`.

## Before a public launch

- A certified coach and a registered dietitian should review the rules in `src/engine`, starting with `safety.ts`.
- No license has been chosen, so by default others may not reuse this code. The design plan calls for a lawyer to check that choice.

## Not built yet

AI coach, describe and photo logging, weekly calorie correction, Apple Health and ride file (.FIT) import, accounts, meal plans with recipes, subscriptions.
