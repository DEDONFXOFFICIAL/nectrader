# NecTrader

**[Download NecTrader for Android](https://www.necflow.xyz/nectrader.apk)** ? Android preview for Seeker and other ARM64 Android phones ? [Release notes and checksums](https://github.com/DEDONFXOFFICIAL/nectrader/releases)

**Follow the community.** NecTrader shows where a Solana token's community moved in the last 30 days, then lets you follow them with a live Jupiter quote.

Pick a token, or paste any mint. NecTrader samples the token's sells across 30 days and follows each member who sold for up to 30 days after the sale. It then tells you, in plain English, what they bought next:

> Members of the BAN community who sold next bought STONK, WBTC and PUMP. We followed 19 members over the last 30 days: 13 moved into other tokens, 4 parked in SOL or stablecoins, and 2 have not bought anything yet.

Each destination shows how many members moved there, how long they typically took, and what they were paid with at the sale. One button opens a Jupiter quote for the most common destination. If you hold the token, the quote sells it into that destination. If you don't, the quote buys it with SOL.

<p>
  <img src="docs/screenshots/entry.png" alt="NecTrader entry screen: Follow the sellers, with Explore without a wallet and Connect Wallet" width="280">
  <img src="docs/screenshots/migration-picker.png" alt="Migration picker for BAN: members who sold next bought STONK, WBTC and PUMP, with sale payouts and a follow button" width="280">
</p>

NecTrader is an Android app built with Expo, React Native and Solana Mobile's Seeker Connect SDK. Its research comes from [NecFlow](https://www.necflow.xyz), our CoinGecko-powered Solana flow analytics app.

**Built on** the [official Solana Mobile Expo Kit Wallet template](https://solana.com/developers/templates/expo-kit-wallet). We ran `npx solana-mobile@latest create` with CLI 0.7.0 on December 12, 2026. The [scaffold commit](https://github.com/DEDONFXOFFICIAL/nectrader/commit/f326c9c80aff45910492d922a59b9628702c9333) contains the unmodified template. NecTrader connects and signs through Seeker Connect on Solana mainnet. See the [template license](docs/solana-mobile-template-LICENSE).

## Research without a wallet, trade with one

- **Explore without a wallet.** The migration picker works with no wallet connected. Nothing is signed and no address is needed.
- **Connect a wallet to trade.** Jupiter quotes, swaps, Nec AI on your holdings, notifications and exit plans need a connected Solana wallet. You approve every transaction in that wallet. NecTrader never asks for a recovery phrase and never holds keys.

## How CoinGecko API is used

CoinGecko is the data source for every research screen. NecTrader calls the NecFlow API (`/api/trader` and `/api/market`), and NecFlow calls the CoinGecko API on the server, so no API key is shipped in the app.

| NecTrader feature | CoinGecko API data |
| --- | --- |
| Migration picker ("follow the sellers") | Onchain token trades over a 30-day range (`/onchain/networks/solana/tokens/{mint}/trades/range`), then each seller's wallet trades and transfers (`/onchain/networks/solana/wallets/{wallet}/trades`) to find their next buy up to 30 days later. Token names and logos come from `/onchain/networks/solana/tokens/multi`. |
| Holdings worth and exit plans | USD prices from CoinGecko's onchain price endpoint (`/onchain/simple/networks/solana/token_price/{mints}`): holdings are sorted by worth, the price paid on each confirmed swap becomes the entry, and exit plans notify at the take-profit or stop-loss price. |
| Nec AI | Answers questions about your holdings or a pasted contract address only from NecFlow's CoinGecko-backed tools (migration briefs, token market data, the Migration Radar and Graveyard). |
| Rotation alerts | A snapshot of the token's main pool with 15-minute and 1-hour buy and sell counts (`/onchain/networks/solana/pools/{pool}?include_volume_breakdown=true`), comparing the latest 15 minutes with the 45 before. |
| You versus the crowd | Token trades (`/onchain/networks/solana/tokens/{mint}/trades`) to compare your first buy with other sampled buyers. |
| Sell to stables | The CoinGecko list of Solana stablecoins (`/coins/markets` by category). |
| Token profile, holders and wallet PnL in NecFlow | `/coins/{id}`, `/onchain/networks/solana/tokens/{mint}/top_holders`, `/onchain/wallets/{wallet}/pnl`. |

Migration data is powered by the [CoinGecko API](https://www.coingecko.com/en/api/).

## How Solana Mobile is used

- **Wallet connection and signing.** NecTrader connects through Solana Mobile Wallet Adapter, using the Seeker Connect SDK. The wallet you choose authorizes a Solana mainnet account and signs every swap and transfer on your device.
- **Jupiter quotes and swaps.** Buy, sell and migrate quotes come live from Jupiter through NecFlow's `/api/swap`. You review the estimated output, minimum output and price impact, then approve in your wallet. Phantom and Solflare sign the transaction, and NecTrader submits it through Jupiter or NecFlow. NecTrader checks Solana for confirmation and shows the resulting swap with a Solscan link.
- **App identity.** `www.necflow.xyz/.well-known/assetlinks.json` publishes NecTrader's signing certificate, so wallets can verify the app when it connects, and NecFlow follow links on the phone open NecTrader directly.
- **SOL transfers.** Send builds a SOL transfer with `@solana/kit` and sends it through Solana mainnet RPC after you approve it.
- **On-chain pool and wallet data.** Seller follow-ups, and rotation alerts read Solana pool trades and wallet trades, through CoinGecko's onchain API.

## Risk labels

NecTrader shows sampled evidence, not trade advice, and says so on screen:

- **Migration picker:** shares count sellers' next buys, not dollars. The sample covers the largest trades of up to 25 sellers, and one address can be a bot or a router.
- **Rotation alerts:** based on sampled pool volume, not the full order book.
- **Quotes:** Jupiter quotes can change before you sign. Check the price impact and the minimum you receive.

## Run locally

```sh
npm ci
npm run android
```

Connect a Seeker over USB, or start an Android emulator, before running the Android command. To preview the interface in a browser, run `npm run web`. Wallet approval requires the native Android app. [Seeker Connect quickstart](https://docs.solanamobile.com/solana-mobile-stack/seeker-connect-quickstart)

NecTrader uses the NecFlow API and the public Solana mainnet RPC. The app requires no environment variables. See [.env.example](.env.example).

```sh
npm run typecheck
npm run build
npm run build:web
```

## Features

- **Migrate** is the first screen. Choose a token from your holdings or the starter list, or paste a mint. It shows sellers' next buys over 30 days, the sale payout, and a Jupiter quote for each destination.
- **Notifications** sit behind the bell. Community moves, rotation alerts, exit-plan targets and confirmed swaps arrive with the NecTrader tune; each opens into a short brief and can be marked read or deleted, one at a time or all at once. NecTrader asks for notification permission after you connect a wallet.
- **Nec AI** is the research tab: ask which holdings are followable or dead, or paste a contract address to see whether people are moving in or out, where its buyers came from and where its members went.
- **Rotation alerts** follow your most valuable holdings. When sells spike in the latest 15 minutes compared with the preceding 45, a notification explains it and opens the migration picker for that token.
- **Pull down to refresh.** Balances also refresh on their own every 30 seconds, and holdings are sorted by worth.
- **Connect Wallet** authorizes a Solana mainnet account through the wallet on your device. The dashboard reads its SOL balance and token holdings.
- **Send** prepares a SOL transfer for you to approve in the device wallet. **Receive** shares your Solana address as text or a QR code.
- **Buy and Sell** show a live Jupiter quote. Select the pair and amount, review the quote, and approve in your wallet.
- **Sell to stables** in a holding opens the live CoinGecko list of Solana stablecoins. Search by name, symbol or mint, then choose a destination to quote through Jupiter.
- **You versus the crowd** compares the earliest purchase found for the connected address with the first purchases of other sampled buyers. A recent sample cannot establish what all early buyers still hold.
- **Exit plans** start from the price you actually paid in NecTrader (or today's price if you bought elsewhere). Set a take-profit and/or stop-loss percentage; NecTrader checks the price every minute while open and in the background, notifies you when a target is reached, and opens a live sell quote for you to approve.

## Built during Long Tail

NecTrader's first commit was December 8, 2026, during the hackathon build window. We built the Android migration picker and NecFlow QR handoff, wallet approvals and Jupiter swaps on Solana mainnet, swap recovery, and CoinGecko-backed wallet research, Nec AI, and exit alerts.

On December 12 we scaffolded the official Solana Mobile template and ported the Android app onto it. The signed 1.0.20 APK was released on December 13. The [NecFlow changelog](https://github.com/DEDONFXOFFICIAL/necflow/blob/main/CHANGELOG.md) covers the companion website and API.

The N mark shrinks into the centered wordmark. The title types “NecFlow,” erases “Flow,” and types “Trader.” With reduced motion enabled, the final wordmark appears straight away.
