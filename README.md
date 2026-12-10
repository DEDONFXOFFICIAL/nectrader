# NecTrader

**Follow the sellers.** NecTrader shows where a Solana token's sellers moved their money over the last 30 days, then lets you follow them with one live Jupiter quote.

Pick a token, or paste any mint. NecTrader samples the token's sells across 30 days and follows each seller for up to 30 days after the sale. It then tells you, in plain English, what they bought next:

> Sellers of BONK next bought JUP, TTWO and CBBTC. We followed 24 sellers over the last 30 days: 9 moved into other tokens, 13 bought SOL or stablecoins, and 2 have not bought anything yet.

Each destination shows its share of sellers' next buys, how long sellers typically took to buy it, and what they were paid with at the sale. One button opens a Jupiter quote for the most common destination. If you hold the token, the quote sells it into that destination. If you don't, the quote buys it with SOL.

<p>
  <img src="docs/screenshots/entry.png" alt="NecTrader entry screen: Follow the sellers, with Explore without a wallet and Connect Wallet" width="280">
  <img src="docs/screenshots/migration-picker.png" alt="Migration picker for BONK: sellers next bought JUP, TTWO and CBBTC, with sale payouts and a migrate button" width="280">
</p>

NecTrader is an Android app built with Expo, React Native and Solana Mobile's Seeker Connect SDK. Its research comes from [NecFlow](https://necflow.vercel.app), our CoinGecko-powered Solana flow analytics app.

## Research without a wallet, trade with one

- **Explore without a wallet.** The migration picker works with no wallet connected. Nothing is signed and no address is needed.
- **Connect a wallet to trade.** Jupiter quotes, swaps and the research on your own holdings (rotation alerts, exit capacity, exit plans) need a connected Solana wallet. You approve every transaction in that wallet. NecTrader never asks for a recovery phrase and never holds keys.

## How CoinGecko is used

CoinGecko is the data source for every research screen. NecTrader calls the NecFlow API (`/api/trader` and `/api/market`), and NecFlow calls the CoinGecko API on the server, so no API key is shipped in the app.

| NecTrader feature | CoinGecko API data |
| --- | --- |
| Migration picker ("follow the sellers") | Onchain token trades over a 30-day range (`/onchain/networks/solana/tokens/{mint}/trades/range`), then each seller's wallet trades and transfers (`/onchain/networks/solana/wallets/{wallet}/trades`) to find their next buy up to 30 days later. Token names and logos come from `/onchain/networks/solana/tokens/multi`. |
| Rotation alerts | A snapshot of the token's main pool with 15-minute and 1-hour buy and sell counts (`/onchain/networks/solana/pools/{pool}?include_volume_breakdown=true`), comparing the latest 15 minutes with the 45 before. |
| You versus the crowd | Token trades (`/onchain/networks/solana/tokens/{mint}/trades`) to compare your first buy with other sampled buyers. |
| Exit capacity | Pool reserves (`/onchain/networks/solana/pools/{pool}?include_composition=true`) compared with the size you plan to sell. |
| Sell to stables | The CoinGecko list of Solana stablecoins (`/coins/markets` by category). |
| Graveyard look-alikes and decision replay | Coin markets and price history (`/coins/markets`, `/coins/{id}/market_chart`). |
| Token profile, holders and wallet PnL in NecFlow | `/coins/{id}`, `/onchain/networks/solana/tokens/{mint}/top_holders`, `/onchain/wallets/{wallet}/pnl`. |

Migration data is powered by the [CoinGecko API](https://www.coingecko.com/en/api/).

## How Solana is used

- **Wallet connection and signing.** NecTrader connects through Solana Mobile Wallet Adapter, using the Seeker Connect SDK. The wallet you choose authorizes a Solana mainnet account and signs every swap and transfer on your device.
- **Jupiter quotes and swaps.** Buy, sell and migrate quotes come live from Jupiter through NecFlow's `/api/swap`. You review the estimated output, minimum output and price impact, sign in your wallet, and NecTrader submits the signed transaction and refreshes balances.
- **SOL transfers.** Send builds a SOL transfer with `@solana/kit` and sends it through Solana mainnet RPC after you approve it.
- **On-chain pool and wallet data.** Seller follow-ups, rotation alerts and exit capacity read Solana pool trades, wallet trades and pool reserves, through CoinGecko's onchain API.

## Risk labels

NecTrader shows sampled evidence, not trade advice, and says so on screen:

- **Migration picker:** shares count sellers' next buys, not dollars. The sample covers the largest trades of up to 25 sellers, and one address can be a bot or a router.
- **Exit capacity and Flow Pressure:** based on sampled volume and live Jupiter quotes, not the full order book. Larger sells can fill worse than quoted.
- **Quotes:** Jupiter quotes can change before you sign. Check the price impact and the minimum you receive.

## Download the Android preview

Install the signed ARM64 preview on Seeker. See the release page for the APK checksum and testing status.

- [Download the NecTrader APK](https://github.com/DEDONFXOFFICIAL/nectrader/releases/download/v1.0.6-preview.1/NecTrader-1.0.6-arm64.apk)
- [Android preview release notes](https://github.com/DEDONFXOFFICIAL/nectrader/releases/tag/v1.0.6-preview.1)

## Run locally

```sh
npm ci
npm run android
```

Connect a Seeker over USB, or start an Android emulator, before running the Android command. To preview the interface in a browser, run `npm run web`. Wallet approval requires the native Android app. [Seeker Connect quickstart](https://docs.solanamobile.com/solana-mobile-stack/seeker-connect-quickstart)

NecTrader uses public Solana mainnet RPC by default. To use another RPC, set `EXPO_PUBLIC_SOLANA_RPC_URL` to a client-safe mainnet RPC URL. Anything prefixed `EXPO_PUBLIC_` is bundled into the app, so never put a private key or paid API key there.

```sh
npm run typecheck
npm run build
npm run build:web
```

## Features

- **Migrate** is the first screen. Choose a token from your holdings or the starter list, or paste a mint. It shows sellers' next buys over 30 days, the sale payout, and a Jupiter quote for each destination.
- **Rotation alerts** follow up to five holdings while the app is open. When sells spike in the latest 15 minutes compared with the preceding 45, a banner appears with **See where sellers go**, which opens the migration picker for that token.
- **Connect Wallet** authorizes a Solana mainnet account through the wallet on your device. The dashboard reads its SOL balance and token holdings.
- **Send** prepares a SOL transfer for you to approve in the device wallet. **Receive** shares your Solana address as text or a QR code.
- **Buy and Sell** show a live Jupiter quote. Select the pair and amount, review the quote, and approve in your wallet.
- **Sell to stables** in a holding opens the live CoinGecko list of Solana stablecoins. Search by name, symbol or mint, then choose a destination to quote through Jupiter.
- **You versus the crowd** compares the earliest purchase found for the connected address with the first purchases of other sampled buyers. A recent sample cannot establish what all early buyers still hold.
- **Portfolio overlap** shows anonymous buyer and seller overlap across watched holdings, with shared counts, cohort sizes and the period covered.
- **Exit capacity** quotes 10%, 25% and 100% of a holding before you open a sell, with Jupiter's estimated and minimum proceeds, price impact, and a comparison with the main pool's reserve when covered.
- **Exit plans** save a threshold and sell amount on this device. Readings below the threshold must span 30 minutes while the app is active; a gap resets the timer. A triggered plan opens a live quote for you to review and approve.
- **Signal records** include the trigger time and the signature of a confirmed plan exit, and compare recorded prices around the trigger and seven days later when coverage exists.
- **Decision replay** saves alert evidence and tries to capture a 25% Jupiter quote at the time. After seven days it checks CoinGecko prices, and it records confirmed output when you approve a sell from the alert. The journal stays on the device.
- **Graveyard look-alikes** compares weekly price and volume declines with past periods for Graveyard tokens and active meme listings, with each match's subsequent 14-day price change.

Built for the CoinGecko API × Superteam Long Tail hackathon. See the [NecFlow changelog](https://github.com/DEDONFXOFFICIAL/necflow/blob/main/CHANGELOG.md) for work built since December 1, 2026.

The N mark shrinks into the centered wordmark. The title types “NecFlow,” erases “Flow,” and types “Trader.” With reduced motion enabled, the final wordmark appears straight away.
