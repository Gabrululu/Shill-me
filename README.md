# Shill me

**Trading fees fund creator campaigns. Shill me is a Solana Token-2022 attention token for startups.** Each transfer sends a fee into Token-2022 withheld balances. Anyone can sweep the fees into a program-controlled treasury. The startup reserves budgets and vets creators. The verifier reviews published posts. An approved submission releases a fixed payout to the creator’s Token-2022 associated token account.

Built for the Dev3pack Solana hackathon and the Request for Startups idea of directing token trading revenue to marketing.

## Demo and addresses

- Program deployed to devnet at `J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF`. [Program on Solana Explorer](https://explorer.solana.com/address/J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF?cluster=devnet) · [Deployment transaction](https://explorer.solana.com/tx/4ATGi6epBxNHSh8ZGU9jW4VGHvQayYYJrnNrMJvCUAWGT2Hxa7shyMq3GJgXiNsjMmXhtRtxgnCXDqPB2kkskM2B?cluster=devnet)
- Devnet addresses. [SHILL mint](https://explorer.solana.com/address/6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW?cluster=devnet) · [Pool PDA](https://explorer.solana.com/address/AnvBmNfpgquz4W8TRcJpyU8LHfNKvumWHTG2H3E8Cf9p?cluster=devnet) · [Treasury ATA](https://explorer.solana.com/address/Do2AMZT7aMYSECwKtYnfd86paJmvjMW1eH6LcMdNn419?cluster=devnet).
- Demo campaign `SHILLDEMO` reserves 1,000 SHILL and offers 100 SHILL gross per approved submission, up to ten. Deadline `2026-12-05T21:34:30.000Z`. [Campaign account](https://explorer.solana.com/address/GpFvqSU35eQsMC4ukSJnFHaUiW5iRKLPaugG9g7vXNr1?cluster=devnet) · [Campaign creation](https://explorer.solana.com/tx/3r9NcRc5GpSk21wuMYtcsxx5nE1GnSQqu9bpFovkPHWpztKyNDSBDtyJU83yALR8vk97TRaqBSTNbpXffLqKfLj8?cluster=devnet)
- The demo round trip credited 2,000 SHILL of fees to the treasury. [Mint and pool initialization](https://explorer.solana.com/tx/3wPhiopwMF2ST9Pg3PzVCn6jpHXMYtDBeUAfFtj2wAPRShpeZnCCsXCzJf6TmNvMGPPGGEjQ7swYFVSgdyd338En?cluster=devnet) · [Trades and sweep](https://explorer.solana.com/tx/5kTh5DQeQXMFeHPxFK4hbu7xiZidj17BSn99j73qWU8Bug8CFyvddq5ZPxmjmZNQk5Vf9CxX2iqEJJU3icoorake?cluster=devnet)
- Live demo for the hackathon judges. [Open Shill me](https://shill-me-dev3pack.gabrululu.chatgpt.site/?mint=6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW)
- Demo video shows the E2E run using a local Solana validator. [Download demo video](app/public/demo.mp4) · [Watch on Sites](https://shill-me-dev3pack.gabrululu.chatgpt.site/demo.mp4)

## Architecture

```mermaid
flowchart LR
    A[Token-2022 transfers] --> B[Withheld fees]
    B -->|Permissionless sweep| C[Treasury ATA owned by Pool PDA]
    D[Startup authority] --> E[Campaign budget and creator registry]
    F[Vetted creator wallet] -->|Submit URL| G[Pending submission PDA]
    G --> H[Verifier agent]
    H -->|Fresh scrape| I[Firecrawl]
    H -->|Relevance and spam| J[AI SDK judge]
    H -->|Signed attestation and evidence hash| K[Shill me program]
    E --> K
    G --> K
    C -->|Only approved fixed payout| K
    K -->|Token-2022 transfer_checked| L[Creator's canonical ATA]
```

- `programs/shill_me` contains the Anchor program. `shared` contains the generated IDL, PDA derivation and transaction logic reused by CLI and browser.
- `app` contains a Next.js dashboard, campaigns, creator and agent log. The browser reads Solana RPC and signs writes through the connected wallet.
- `agent` contains the TypeScript verifier. `scripts` creates the mint, runs a trade round trip and exercises the security invariants.

## Setup

Install Rust 1.85 or newer, Agave 4.1.2, and Anchor 1.2.2 using the [Anchor installation guide](https://www.anchor-lang.com/docs/installation). Use Node.js 22.18 or newer and pnpm 12 (`corepack enable` picks the version pinned in `package.json`). The workspace overrides pin the Solana JavaScript client to `@solana/web3.js@1.99.0`, and `pnpm-workspace.yaml` keeps dependency install scripts disabled.

```bash
pnpm install --frozen-lockfile
anchor build
cp target/idl/shill_me.json shared/shill_me.json
cp target/types/shill_me.ts shared/shill_me-idl.ts
cp .env.example .env
```

### Fund the devnet signers

The public deployment wallet in this workspace is:

```text
8wYNzrgYqw1qRmo8TDxUrRPFTwLEPbgTE88m2TR3367W
```

Use the **Devnet** network in your wallet or request test SOL through the web faucet. Fund the verifier's public address separately for review transactions and recipient account creation. [Solana Devnet Faucet](https://faucet.solana.com/)

```bash
solana-keygen pubkey .shill-me/payer.json
solana-keygen pubkey .shill-me/verifier.json
solana --url devnet balance 8wYNzrgYqw1qRmo8TDxUrRPFTwLEPbgTE88m2TR3367W
```

On a fresh clone, generate each missing signer file before running those commands. Fund the public addresses derived from your files. The workspace address above belongs to the existing deployment signer.

```bash
mkdir -p -m 700 .shill-me
test -f .shill-me/payer.json || solana-keygen new --outfile .shill-me/payer.json
test -f .shill-me/verifier.json || solana-keygen new --outfile .shill-me/verifier.json
```

### Configure the environment

| Variable | Where it comes from |
| --- | --- |
| `RPC_URL` | Use `https://api.devnet.solana.com` for Solana devnet, or a devnet endpoint from your RPC provider. |
| `PAYER_KEYPAIR` | Path to the funded deployment and pool authority keypair. The template uses `.shill-me/payer.json`. |
| `VERIFIER_KEYPAIR` | Path to the distinct verifier keypair configured when creating the pool. The template uses `.shill-me/verifier.json`. |
| `FIRECRAWL_API_KEY` | Sign in and create or copy a key under **API Keys**. [Firecrawl dashboard](https://www.firecrawl.dev/app/api-keys) |
| `AGENT_LLM_API_KEY` | Open **AI Gateway → API Keys** in Vercel, select **Create key**, and copy the value into this variable. [Vercel AI Gateway authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok) |
| `AGENT_LLM_MODEL` | Use a `provider/model` identifier available to your AI Gateway team. The template proposes `openai/gpt-4.1-mini`. [Model catalog](https://vercel.com/ai-gateway/models) |
| `MINT` | Copy the public `mint` value from `.shill-me/devnet.json` after `pnpm create-mint`. It is optional for the agent and limits reviews to that mint. |
| `SHILL_ME_AGENT_LOG` | Local JSON output path. The default is `.shill-me/agent-log.json`. |

Keep API keys in the root `.env` and signer files in `.shill-me/`. For the browser, use only the public mint and a browser-safe RPC URL in `app/.env.local`.

To deploy a **new instance** from a clean checkout, first run `anchor keys sync` to update the program IDs to your locally generated deployment key, rebuild and copy both IDL files again. Deploy with `solana --url devnet --keypair .shill-me/payer.json program deploy target/deploy/shill_me.so --program-id target/deploy/shill_me-keypair.json`. A deployment to the listed Program ID uses its existing deployment key.

```bash
pnpm create-mint
pnpm simulate-trades
```

The mint script creates the Token-2022 mint and supply, revokes mint authority, and initializes the pool in a single transaction. It writes the public addresses to `.shill-me/devnet.json`. The authority wallet receives inventory for the round-trip demo. The round trip uses two real `transfer_checked` calls and sweeps both accounts inside the same transaction.

Create `app/.env.local` with the public mint address. You can also select a mint in the dashboard or share `/?mint=<mint>`.

```dotenv
NEXT_PUBLIC_MINT=<mint from create-mint>
NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
```

```bash
pnpm dev
```

The dashboard can show unswept balances when the RPC supports Token-2022 account scans. Sweep can still collect fees already harvested into the mint when that scan is unavailable.

### Enable Google and Apple sign-in

Create an app in the [Privy dashboard](https://dashboard.privy.io/), enable Google and Apple under **Login Methods**, and allow the origin of your frontend, such as `https://shill-me-dev3pack.gabrululu.chatgpt.site`. For local development, also allow `http://localhost:3000`. Follow Privy's provider-specific setup if Apple requires additional configuration. [Configure login methods](https://docs.privy.io/basics/get-started/dashboard/configure-login-methods)

Set the public App ID in `app/.env.local` and rebuild the frontend. Only the App ID belongs in the browser configuration.

```dotenv
NEXT_PUBLIC_PRIVY_APP_ID=<public Privy app ID>
```

Social sign-in creates a Solana account for the creator and lets them confirm submissions in Privy. The organizer still enables that account for the campaign, and the creator needs a small amount of test SOL to send a submission on Devnet. Existing Solana accounts remain supported.

### Creator onboarding

The **Publicar** page walks a creator through four tracked steps: connect, get approved, top up test SOL, submit.

- **Access request link.** The creator types their handle and copies a link to `/campaigns/?creator=<address>&handle=<handle>`. When the organizer opens it with the authority wallet, the approval form is pre-filled. No address is retyped.
- **Test SOL guidance.** Without a sponsor, a balance below 0.01 SOL shows a copy-address button and the web faucet. Public Devnet no longer serves RPC airdrops (HTTP 410), so the in-page airdrop button appears only against a local validator. With a sponsor this step disappears.
- **Inline URL checks.** The post link is validated against the supported domains as soon as the field loses focus.
- **Demo mint by default.** On a Devnet RPC with no `NEXT_PUBLIC_MINT` or `?mint=`, the app opens the public `SHILLDEMO` pool.

## Gasless submissions

Creators can submit without holding SOL. `pnpm sponsor` starts a small HTTP service that acts as fee payer and, in the same transaction, transfers the creator exactly the rent that `submit_post` locks in the submission and URL-claim accounts. The creator signs only `submit_post`; their balance starts and ends at zero. No program change is required.

The service signs only a transaction it rebuilds byte for byte from the submitted URL, campaign and creator, after checking the creator's signature, the canonical post URL and an active creator registration. It simulates before sending and limits each creator to one attempt every 30 seconds and the service to 30 per minute. Abuse is bounded by vetted creators: the program allows one submission per creator per campaign. Each submission costs the sponsor about 0.0032 SOL of rent plus the network fee.

| Variable | Purpose |
| --- | --- |
| `SPONSOR_KEYPAIR` | Funded keypair that pays fees and rent. Falls back to `VERIFIER_KEYPAIR`. Use a dedicated, lightly funded key. |
| `MINT` | Required. The service only sponsors this pool. |
| `SPONSOR_PORT` | Default `8787`. |
| `SPONSOR_ALLOWED_ORIGINS` | Comma-separated browser origins for CORS. Default `http://localhost:3000`. |

```bash
pnpm sponsor
```

Set `NEXT_PUBLIC_SPONSOR_URL` (for example `http://localhost:8787`) in `app/.env.local`. When the sponsor responds, the **Publicar** page drops the test SOL step. When it is unset or unreachable, the page falls back to the self-paid flow with the one-click Devnet top-up.

## Languages

The interface ships in Spanish and English. It follows `?lang=es|en`, then the visitor's saved choice, then the browser language, and the header has an ES/EN switch. Strings live in `app/lib/messages.ts`; the `es` dictionary defines the keys and TypeScript requires every key in `en`.

## Run the verifier

Set `FIRECRAWL_API_KEY`, `AGENT_LLM_API_KEY` (Vercel AI Gateway), `AGENT_LLM_MODEL` (`provider/model`), `VERIFIER_KEYPAIR`, `RPC_URL` and optionally `MINT` in `.env`.

```bash
pnpm agent          # polls every 15 seconds
pnpm agent --once
```

1. The agent fetches Pending submissions with an Anchor `.all()` memcmp filter. It checks the configured verifier, pool, campaign and creator.
2. Firecrawl scrapes the HTTPS URL with `maxAge: 0`, Markdown and JSON extraction for the author handle, campaign code, wallet code and topic.
3. The agent checks HTTP 200, the resolved URL, the vetted handle and exact occurrences of the campaign code and the first six characters of the creator’s wallet address. Supported domains are dev.to, Hashnode, Substack, GitHub Gist and best-effort X. X returns Grok-processed content and costs 30 base credits or 34 with JSON extraction. Instagram, LinkedIn and Reddit are outside Shill me’s allowlist. [Firecrawl billing](https://github.com/firecrawl/firecrawl-docs/blob/main/billing.mdx#x-xcom-billing)
4. The Vercel AI SDK asks the judge for structured approval and a short relevance or spam reason. Service errors leave the submission pending for retry.
5. The verifier signs `attest_and_pay` and commits `SHA-256(UTF-8(markdown + scrapeId))` for scraped content. Rejections before scraping commit the empty-evidence hash. The local JSON log records the reason, URL and confirmed transaction. The web Agent log reads the on-chain status and reason code directly and locates the attestation in transaction history.

## On-chain security

| Guarantee | Enforcement |
| --- | --- |
| Treasury custody | The canonical Token-2022 ATA belongs to the Pool PDA. The startup authority cannot sign for the PDA. Sweep can only credit that ATA. |
| Safe mint | Pool initialization requires the TransferFeeConfig extension alone. Both scheduled fee rates must be at most 500 bps. Mint, freeze and fee-configuration authorities must be disabled. Only the Pool PDA may withdraw withheld fees. |
| Fixed payment | The instruction accepts no amount argument and derives the destination from the creator recorded in the submission. Both the verifier signer and active creator registration are checked. |
| Bounded campaigns | A campaign reserves available balance. A payout consumes its reservation at the fixed gross amount and checks deadline, open state, budget and paid-post limit. Closing releases the unused reservation in place. |
| Replay and reuse | Submission and URL claim PDAs allow one submission per creator and one exact SHA-256 URL claim per campaign. The on-chain program recomputes the hash. The app and verifier additionally normalize submitted URLs. |
| Auditing | The program records fee totals, coarse reason codes, evidence hashes and review timestamps. Token-2022 rounds the fee up subject to its maximum, so recipient net may be lower than gross. The UI displays both. |

The verifier key is centralized. Whoever controls it can approve eligible submissions and their fixed payouts within campaign limits. The startup can rotate this key, pause payouts, vet creators, open campaigns and release reservations by closing campaigns. An upgradeable deployment also trusts its program upgrade authority. Firecrawl and the LLM are external evidence sources. A hash anchors the reviewed input but does not prove authorship or content quality.

## Reproduce the security demo

Run against devnet with a deployed program and a funded payer, or against a disposable local Agave validator with the exact same SBF build. The tests use real Token-2022 instructions and create fresh accounts per run.

```bash
# Terminal 1
solana-test-validator --ledger .shill-me/test-ledger \
  --mint "$(solana-keygen pubkey ~/.config/solana/id.json)" \
  --bpf-program J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF target/deploy/shill_me.so

# Terminal 2
RPC_URL=http://127.0.0.1:8899 pnpm e2e
```

The dashboard’s **Try withdraw as authority** runs a real RPC simulation of a Token-2022 transfer. The failure is expected, and the wallet sends no transaction. **Simulate trading** emulates trade flow with two real wallet transfers. It does not use a DEX or represent market volume. The E2E script signs controlled attestations with a test verifier to exercise the payout checks. A live editorial review requires API credentials and a published post containing both codes.
