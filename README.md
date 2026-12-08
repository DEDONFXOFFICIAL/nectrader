# NecTrader

NecTrader is an Android wallet companion for [NecFlow](https://necflow.vercel.app). It uses Expo, React Native, and Solana Mobile's Seeker Connect SDK.

## Download the Android preview

Install the signed ARM64 preview on Seeker. See the release page for the APK checksum and testing status.

- [Download the NecTrader APK](https://github.com/DEDONFXOFFICIAL/nectrader/releases/download/v1.0.0-preview.1/NecTrader-preview-arm64.apk)
- [Android preview release notes](https://github.com/DEDONFXOFFICIAL/nectrader/releases/tag/v1.0.0-preview.1)

## Run locally

```sh
npm ci
npm run android
```

Connect a Seeker over USB or start an Android emulator before running the Android command. To preview the interface in a browser, run `npm run web`. Wallet approval requires the native Android app. [Seeker Connect quickstart](https://docs.solanamobile.com/solana-mobile-stack/seeker-connect-quickstart)

## Wallet and trade modes

- **Connect Wallet** authorizes a Solana mainnet account through the wallet on your device. The dashboard reads its SOL balance and token holdings. The app never asks for a recovery phrase.
- **Send** prepares a SOL transfer. The sender approves it in the device wallet. It uses public Solana mainnet RPC by default. Set `EXPO_PUBLIC_SOLANA_RPC_URL` to a client-safe mainnet RPC URL to override it.
- **Receive** shares a Solana public address as text or a QR code.
- **Buy and Sell** show a live Jupiter quote from the NecFlow backend. Select the pair and amount, then review the quote and approve in your wallet. NecTrader submits the signed swap through the backend and refreshes balances.
- **Featured** lists the first ten pools in NecFlow's default Migration Radar order. Tap a pool for a brief with Flow Pressure, pool activity, and an example of a liquidity route. The feed refreshes in the foreground and when the app reopens.
- **Migration alerts** appear in-app when a pool enters the top ten or climbs at least three places between refreshes.
- **Perpetuals** has a dedicated tab for planned trading support.

The supplied N mark shrinks into the centered wordmark. The title types “NecFlow,” erases “Flow,” and types “Trader.” With reduced motion enabled, the final wordmark appears briefly.

```sh
npm run typecheck
npm run build
npm run build:web
```
