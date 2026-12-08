# Nek Trader

Nek Trader is an Android wallet companion for [NecFlow](https://necflow.vercel.app). It uses Expo, React Native, and Solana Mobile's Seeker Connect SDK.

## Run locally

```sh
npm ci
npm run android
```

Connect a Seeker over USB or start an Android emulator before running the Android command. To preview the interface in a browser, run `npm run web`. Seeker Connect requires a native Android development build. [Seeker Connect quickstart](https://docs.solanamobile.com/solana-mobile-stack/seeker-connect-quickstart)

## Wallet and trade modes

- **Create wallet preview** opens a sample portfolio. It leaves real keys and funds untouched.
- **Import wallet** takes a public Solana address and reads its holdings. It never asks for a recovery phrase.
- **Connect Seeker wallet** authorizes a device account through the native wallet. Nek Trader reads its public token balances.
- **Buy and Sell** show a sample order in the preview portfolio or request a read-only Jupiter quote for a public or connected account. Wallet approval and transaction execution happen in NecFlow.
- **Migration Radar** reads the same public Solana pool feed as NecFlow.

The supplied Nek mark opens the app. The title types “Nek Flow,” erases “Flow,” and types “Trader.” Skip and reduced-motion options are available.

```sh
npm run typecheck
npm run build
npm run build:web
```
