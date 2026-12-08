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

Connect a Seeker over USB or start an Android emulator before running the Android command. To preview the interface in a browser, run `npm run web`. Seeker Connect requires a native Android development build. [Seeker Connect quickstart](https://docs.solanamobile.com/solana-mobile-stack/seeker-connect-quickstart)

## Wallet and trade modes

- **Create wallet preview** opens a sample portfolio. It leaves real keys and funds untouched.
- **Import wallet** takes a public Solana address and reads its holdings. It never asks for a recovery phrase.
- **Connect Seeker wallet** authorizes a device account through the native wallet. NecTrader reads its public token balances.
- **Send** prepares a SOL transfer with the connected Seeker wallet. The sender reviews it and approves it in the device wallet. It uses public Solana mainnet RPC by default. Set `EXPO_PUBLIC_SOLANA_RPC_URL` to a client-safe mainnet RPC URL to override it.
- **Receive** shares a Solana public address as text or a QR code.
- **Buy and Sell** show a sample order in the preview portfolio or request a read-only Jupiter quote for a public or connected account. Wallet approval and transaction execution happen in NecFlow.
- **Featured** lists the first ten pools in NecFlow's default Migration Radar order. It refreshes in the foreground and when the app reopens.
- **Migration alerts** appear in-app when a pool enters the top ten or climbs at least three places between refreshes.
- **Perpetuals** has a dedicated tab for planned trading support.

The supplied N mark opens the app. The title types “NecFlow,” erases “Flow,” and types “Trader.” Skip and reduced-motion options are available.

```sh
npm run typecheck
npm run build
npm run build:web
```
