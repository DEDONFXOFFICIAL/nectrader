# NecTrader

NecTrader is an Android wallet companion for [NecFlow](https://necflow.vercel.app). It uses Expo, React Native, and Solana Mobile's Seeker Connect SDK.

## Download the Android preview

Install the signed ARM64 preview on Seeker. See the release page for the APK checksum and testing status.

- [Download the NecTrader APK](https://github.com/DEDONFXOFFICIAL/nectrader/releases/download/v1.0.4-preview.1/NecTrader-1.0.4-arm64.apk)
- [Android preview release notes](https://github.com/DEDONFXOFFICIAL/nectrader/releases/tag/v1.0.4-preview.1)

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
- **Sell to stables** in a holding opens the live CoinGecko list of Solana stablecoins. Search by name, symbol, or mint, then choose a destination to quote through Jupiter.
- **Migrate** ranks destinations by their share of observed later purchases in NecFlow's recent seller sample. It shows the immediate sale payout and later payment when available. Choose a destination and review a live swap from the held token before approving.
- **Keyboard handling** keeps the trade and transfer sheets scrollable when the keyboard opens, including the contract-address field.
- **You versus the crowd** compares the earliest purchase found for the connected address with the first purchases of other sampled buyers. Each result shows its trade count, peer count, and dates. A recent sample cannot establish what all early buyers still hold.
- **Wallet rotation alerts** follow up to five holdings while the app is open. An alert compares the latest 15 minutes with the preceding 45 at the same CoinGecko Onchain pool. Each alert separates immediate payouts from later purchases by sampled addresses.
- **Portfolio overlap** shows anonymous buyer and seller overlap across watched holdings. It reports shared counts, cohort sizes, and the common period covered by two recent trade samples.
- **Exit capacity** quotes 10%, 25%, and 100% of a holding before you open a sell. Quotes show Jupiter's estimated and minimum proceeds, price impact, and the CoinGecko main-pool reserve comparison when covered.
- **Exit cost** shows Jupiter’s price impact and minimum output when available. A separate comparison shows the planned sell size against the token balance of the main pool. Jupiter can route a swap through several pools.
- **Exit plans** save a threshold and sell amount on this device. Valid readings below the threshold must span 30 minutes while the app is active. A gap resets the timer. The app opens a live quote for review when you select a triggered plan. You approve the swap with your connected wallet.
- **Signal records** include the trigger time and the signature of a confirmed plan exit. The app can compare recorded prices around the trigger and seven days later when coverage exists. This is a market price comparison. A signed transaction lets you check the actual exit separately.
- **Decision replay** saves alert evidence and attempts to capture a 25% Jupiter quote at the time. Dismissed alerts stay in the journal. The app checks CoinGecko prices after seven days and records confirmed output when you approve a sell from the alert. The journal is local to the device and connected wallet.
- **Graveyard look-alikes** compares weekly price and volume declines with past periods for Graveyard tokens and active meme listings. Results include coverage and each match’s subsequent 14-day price change. Historical holder and Flow Pressure comparisons need comparable dated records.

Research is powered by the [CoinGecko API](https://www.coingecko.com/en/api/) for the CoinGecko API × Superteam Long Tail entry. Jupiter provides execution quotes and confirmed swap output. See the [NecFlow changelog](https://github.com/DEDONFXOFFICIAL/necflow/blob/main/CHANGELOG.md) for work built since December 1, 2026.

The supplied N mark shrinks into the centered wordmark. The title types “NecFlow,” erases “Flow,” and types “Trader.” With reduced motion enabled, the final wordmark appears briefly.

```sh
npm run typecheck
npm run build
npm run build:web
```
