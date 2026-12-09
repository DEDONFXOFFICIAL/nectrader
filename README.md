# NecTrader

NecTrader is an Android wallet companion for [NecFlow](https://necflow.vercel.app). It uses Expo, React Native, and Solana Mobile's Seeker Connect SDK.

## Download the Android preview

Install the signed ARM64 preview on Seeker. See the release page for the APK checksum and testing status.

- [Download the NecTrader APK](https://github.com/DEDONFXOFFICIAL/nectrader/releases/download/v1.0.2-preview.1/NecTrader-1.0.2-arm64.apk)
- [Android preview release notes](https://github.com/DEDONFXOFFICIAL/nectrader/releases/tag/v1.0.2-preview.1)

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
- **You versus the crowd** compares the earliest purchase found for the connected address with the first purchases of other sampled buyers. Each result shows its trade count, peer count, and dates. A recent sample cannot establish what all early buyers still hold.
- **Exit cost** shows Jupiter’s price impact and minimum output when available. A separate comparison shows the planned sell size against the token balance of the main pool. Jupiter can route a swap through several pools.
- **Exit plans** save a threshold and sell amount on this device. Valid readings below the threshold must span 30 minutes while the app is active. A gap resets the timer. The app opens a live quote for review when you select a triggered plan. You approve the swap with your connected wallet.
- **Signal records** include the trigger time and the signature of a confirmed plan exit. The app can compare recorded prices around the trigger and seven days later when coverage exists. This is a market price comparison. A signed transaction lets you check the actual exit separately.
- **Graveyard look-alikes** require historical holder and Flow Pressure snapshots over comparable stages. The position view explains the missing coverage.

The supplied N mark shrinks into the centered wordmark. The title types “NecFlow,” erases “Flow,” and types “Trader.” With reduced motion enabled, the final wordmark appears briefly.

```sh
npm run typecheck
npm run build
npm run build:web
```
