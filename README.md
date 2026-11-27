# Vethra

Vethra puts one check card in front of every token transfer on Robinhood Chain. AI assistants and scripts can draft a transaction in seconds, but the person who signs often cannot see where the tokens go, how much leaves the wallet, or whether the token is the one they meant. You type the request in plain words ("send 25 USDG to 0x…"), Vethra turns it into a draft, runs it against the newest block, and shows the network, the token and its identity, the amount, the recipient, the estimated fee, the measured balance changes and every warning it found. Then your own wallet signs, or you don't.

AI-assisted onchain actions with transaction previews and wallet approval for Robinhood Chain. Type what you want done. Read the check card. Sign only what you read.

## Read this before anything else

This repository is the working code behind https://vethra.xyz.

- **What runs today.** Balance checks and transfers of ETH or one ERC-20 token. The request parser is fixed rules, not a language model: the same words always give the same draft, and it asks a question instead of guessing. Every card is built from Robinhood Chain at the newest block, checked again right before the wallet opens, and followed by a receipt that compares what the card said with what landed. A read-only Check API gives assistants and scripts the same card.
- **Live data.** Token code and metadata, balances, recipient history, gas, base fees (last 24 blocks) and the Chainlink ETH/USD feed are read through the site's own rate-limited relay. The transfer itself is run inside one `eth_call` at the sender's address, so balance changes are measured, not assumed.
- **The contract.** `VethraIntentSender` runs an ERC-20 transfer only when it matches an EIP-712 intent the owner signed (token, recipient, amount, nonce, deadline, hash of the request words), under the owner's own daily caps, allowlist and pause. It never holds tokens; no admin, no fee, no upgrade. It is live on Robinhood Chain at `0x252f074ad323b64bbae3fb22f24db8b36325ca36` (verified source on Blockscout); the direct route (your wallet sends the transfer) works without it.
- **Planned, not built.** Swaps, approvals and contract calls; bulk simulation; analysis reports; token features.
- **What nothing here claims.** A card with no warning means these checks found nothing; it does not mean a transfer is risk free. No claim about any token's value, no promised value for $VETHRA, and nothing here is advice.

## Layout

| Path | What it is |
|---|---|
| `src/app/` | Pages (`/`, `/check`, `/receipts`, `/limits`, `/method`, `/api-docs`, `/token`) and API routes (`/api/check`, `/api/receipt`, `/api/intents`, `/api/chain`, `/api/rpc`). |
| `src/lib/check/` | The parser, amount maths, address checks (checksum, lookalikes), token resolution, card rules, reason bits, EIP-712 intent helpers. Pure and unit tested. |
| `src/lib/server/` | Chain reads: the simulation (balance probe), receipts, intent logs, chain snapshot, relay, rate limits. |
| `src/components/` | The check desk, receipts, limits, the home sections, the dot-field art, the wallet dialog. |
| `src/config/` | `brand.ts` (name, ticker, token address, links), `contracts.ts` (deployed address), `dex.ts` (chain addresses read). |
| `src/data/stock-tokens.json` | The vetted list of Robinhood Chain stock tokens (every emitter of the official stock-token beacon). |
| `contracts/` | Solidity sources (`src/`) and Foundry tests (`test/`: unit, fuzz, invariant, fork). |
| `scripts/` | `verify-deployment` and the contract artifact builder. |
| `public/` | Static images and wallet icons. |

## Run the tests

Node.js 20 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/):

```
cd contracts
bash setup.sh
forge test
```

The fork tests need a Robinhood Chain RPC: `forge test --match-contract Fork --fork-url <rpc> --evm-version cancun`.

### What was checked for this snapshot

2026-11-27 (UTC), Node.js 25.8.2, forge 1.5.1: `npm run typecheck` exit 0; `npm run lint` clean; `npm test` 41 pass / 0 fail (parser, amounts, checksum and lookalikes, card rules, EIP-712 digest parity with the contract's formula, reason bits, relay, rate limits, store, verify-deployment); `npm run build` 21 routes; `forge test` 41 unit and fuzz tests + 5 invariant tests passed (1,024 fuzz runs, 64 x 48 invariant calls); 4 fork tests passed against Robinhood Chain with the real USDG (signed intent executed, daily cap refused, balance probe measured). An end-to-end run on an anvil fork of Robinhood Chain (chain id 4663) passed (10 of 10 steps): wallet dialog and network add, navbar at 360/390/1440, a balance check without a wallet, a parser question, a direct USDG transfer whose receipt matched the card line by line, a signed intent executed by `VethraIntentSender` with the request hash matched, a daily-cap refusal shown before signing, lookalike and over-balance stops, an ETH transfer, the Check API, `verify-deployment` MATCH (and a mismatch for a wrong address). Deployment check 2026-11-27: `verify-deployment` MATCH against the mainnet `VethraIntentSender` (runtime with its two immutables, EIP-712 domain, creation input with no arguments). Not run: transfers or signed intents on mainnet.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:6880. Everything works with no configuration: the check desk (paste any address as "From" to read without a wallet), receipts, the Check API and live chain facts. Without `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (32 hex) the wallet dialog shows WalletConnect as "Not configured on this site yet". Without `KV_REST_API_URL` and `KV_REST_API_TOKEN` rate limits are kept in one server instance's memory.

## Contracts

| Contract | Address | Explorer |
|---|---|---|
| VethraIntentSender (with the internal library VethraIntentMath) | `0x252f074ad323b64bbae3fb22f24db8b36325ca36` | [Blockscout](https://robinhoodchain.blockscout.com/address/0x252f074ad323b64bbae3fb22f24db8b36325ca36) |

`VethraIntentSender` checks an EIP-712 `Intent(owner, token, to, amount, nonce, deadline, textHash)`: a valid low-s signature from the owner, a deadline in the future and at most 7 days away, an unused nonce (any order, cancellable), a recipient that is not the zero address, the owner, the contract or the token, the owner's allowlist when it is on, the owner's daily cap for that token (UTC day) and the owner's pause. Then it moves the tokens with `transferFrom` straight from the owner to the recipient and requires the recipient to receive exactly the amount (fee-on-transfer tokens are refused). `check` and `checkUnsigned` return a reason bitmask so a refusal is known before anyone signs. Each run emits `IntentExecuted` with the request hash and the executor. Owner settings change only from the owner's own wallet. No admin, no fee, no upgrade, not payable; native ETH is not handled (send ETH from the wallet).

`VethraBalanceProbe` is never deployed: its runtime code is placed at the sender's address inside one `eth_call` (a state override) to measure a transfer.

## Verify a deployment

```
npm run verify-deployment -- --sender <address> --sender-tx <creation tx>
```

For the live contract:

```
npm run verify-deployment -- --sender 0x252f074ad323b64bbae3fb22f24db8b36325ca36 --sender-tx 0xf57fbf85d7bedc1e356adbbc9ecd89bddbcc12d2550ce8df7b3890496c0f5cb7
```

The script computes the EIP-712 domain for that address, compares the bytecode on Robinhood Chain with the build in this repository (immutables filled in), reads `domainSeparator()`, checks the creation transaction, and prints MATCH or the first difference.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- Robinhood Chain RPC (official endpoint, public fallbacks): every value on a card, read at the newest block. A node that refuses state overrides gives a "computed, not measured" balance change, and the card says so.
- Chainlink ETH/USD on Robinhood Chain: fees in dollars.
- USDG and WETH at one fixed address each; stock tokens from the vetted list, re-proven live (proxy code hash, beacon slot, minted supply). Other tokens are read by address and their identity is not proven.
- Lookalike and first-time checks use the recipients kept in your own browser; the server keeps nothing about your checks.
- The chain can change between the card and the moment your transaction lands. Not checked: who the recipient really is, what a token issuer may do later, and what a contract recipient does with the tokens.

## Token

$VETHRA is the community token of Vethra on Robinhood Chain. Contract address: announced on https://vethra.xyz/token at launch. It has no promised value. Token features (extra Check API quota, bulk simulation, analysis reports) are concepts; the check desk works without the token.

## Deploy your own

1. Import the repository into a Next.js host (framework preset Next.js, root `./`).
2. Optional environment variables:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL` | Private RPC for server reads (state overrides + eth_getLogs) | `https://…` |
| `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | Public RPC override for the browser | `https://…` |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect in the wallet dialog | 32 hex characters |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared store for rate limits | REST URL and token |
| `STORE_KEY_PREFIX` | Key prefix in a shared store | text, default `vethra:` |

3. Point the domain at the host and check `/` (200), `/api/chain` (JSON with a block number) and a POST to `/api/check`.
4. Contract: deploy `VethraIntentSender()` (no arguments) from your own wallet (one creation transaction), put the address, block and transaction into `src/config/contracts.ts`, and run `npm run verify-deployment`.

## Contributing

Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test` and `npm run build`, and `bash setup.sh && forge test` in `contracts/` before opening a pull request. For a bug, open an issue with the expected and actual behavior and minimal steps. Keep private keys, seed phrases and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Use GitHub private vulnerability reporting: open the **Security** tab of this repository and choose **Report a vulnerability**. The contract, the API routes (especially the check endpoint and the relay) and transaction building are in scope; wallets, RPC providers, explorers and launchpads are not. There is no bug bounty.

## Notices and license

This project's original code is released under the [MIT License](LICENSE). The self-hosted fonts Geist and Geist Mono are under the SIL Open Font License (`src/fonts/OFL-geist.txt`). Wallet logos in `public/wallets/` belong to their projects and are used only to identify the wallet. Robinhood Chain is named as a network only; Vethra is not affiliated with Robinhood. The Vethra name, logo and artwork belong to the project and are not licensed for reuse as a brand.
