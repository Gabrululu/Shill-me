# Shill me

**Trading fees fund creator campaigns. Shill me is a Solana Token-2022 attention token for startups.** Each transfer sends a fee into Token-2022 withheld balances. Anyone can sweep the fees into a program-controlled treasury. The startup reserves budgets and vets creators. The verifier reviews published posts. An approved submission releases a fixed payout to the creator’s Token-2022 associated token account.

Built for the Dev3pack Solana hackathon and the Request for Startups idea of directing token trading revenue to marketing. Everything runs on **Solana Devnet**. Open source under the [MIT License](LICENSE).

## How Solana and AI each do real work

- **AI decides; it never holds the money.** An autonomous verifier agent reads each submitted post with Firecrawl, checks the codes and the author, and asks an AI judge whether it is original and relevant. It signs its verdict with its own Solana key and explains it in English and Spanish.
- **Solana enforces; it never trusts the agent blindly.** The Anchor program pays only a fixed amount, only to the creator’s own token account, only within the campaign’s budget, deadline and post limit. The treasury is a PDA nobody can sign for. Trading fees from the Token-2022 transfer-fee extension fund it.
- **Every AI decision is verifiable.** The agent commits `SHA-256(markdown + scrapeId)` on-chain and publishes the evidence. The app recomputes the hash in the browser and shows *Evidence verified* next to each result.
- **Firecrawl keeps watching.** Paid posts are re-checked with Firecrawl change tracking, so the app shows whether a paid post is still online, unchanged and still carrying the campaign codes.

## Live deployment

| Part | Where | URL |
| --- | --- | --- |
| Web app (Next.js) | Vercel | [shill-me.vercel.app](https://shill-me.vercel.app/) · English: [?lang=en](https://shill-me.vercel.app/?lang=en) |
| Verifier + gasless sponsor + public evidence | Railway (Docker) | [shill-me.up.railway.app/health](https://shill-me.up.railway.app/health) · `/evidence/<submission>` |
| Anchor program | Solana Devnet | [`J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF`](https://explorer.solana.com/address/J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF?cluster=devnet) |

### Devnet addresses

- Program deployment. [Deployment transaction](https://explorer.solana.com/tx/4ATGi6epBxNHSh8ZGU9jW4VGHvQayYYJrnNrMJvCUAWGT2Hxa7shyMq3GJgXiNsjMmXhtRtxgnCXDqPB2kkskM2B?cluster=devnet)
- [SHILL mint](https://explorer.solana.com/address/6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW?cluster=devnet) · [Pool PDA](https://explorer.solana.com/address/AnvBmNfpgquz4W8TRcJpyU8LHfNKvumWHTG2H3E8Cf9p?cluster=devnet) · [Treasury ATA](https://explorer.solana.com/address/Do2AMZT7aMYSECwKtYnfd86paJmvjMW1eH6LcMdNn419?cluster=devnet)
- Demo campaign `SHILLDEMO` reserves 1,000 SHILL and offers 100 SHILL gross per approved submission, up to ten. Deadline `2026-12-05T21:34:30.000Z`. [Campaign account](https://explorer.solana.com/address/GpFvqSU35eQsMC4ukSJnFHaUiW5iRKLPaugG9g7vXNr1?cluster=devnet) · [Campaign creation](https://explorer.solana.com/tx/3r9NcRc5GpSk21wuMYtcsxx5nE1GnSQqu9bpFovkPHWpztKyNDSBDtyJU83yALR8vk97TRaqBSTNbpXffLqKfLj8?cluster=devnet)
- The demo round trip credited 2,000 SHILL of fees to the treasury. [Mint and pool initialization](https://explorer.solana.com/tx/3wPhiopwMF2ST9Pg3PzVCn6jpHXMYtDBeUAfFtj2wAPRShpeZnCCsXCzJf6TmNvMGPPGGEjQ7swYFVSgdyd338En?cluster=devnet) · [Trades and sweep](https://explorer.solana.com/tx/5kTh5DQeQXMFeHPxFK4hbu7xiZidj17BSn99j73qWU8Bug8CFyvddq5ZPxmjmZNQk5Vf9CxX2iqEJJU3icoorake?cluster=devnet)

| Signer | Public address | Pays for |
| --- | --- | --- |
| Pool authority (deployer) | `8wYNzrgYqw1qRmo8TDxUrRPFTwLEPbgTE88m2TR3367W` | Campaigns, creator approvals, pause |
| Verifier | `D7ujpNWZR3uzvkz4FESm5n5a6SU3aghBGAtwMSny3vXr` | Review transactions and the creator’s token account on first payout (~0.002 SOL each) |
| Sponsor | `62GRyrNyyAiN3NQkTa4dnmq5Xw8771WwkahMKXNecUxk` | Network fee and rent of gasless submissions (~0.0032 SOL each) |

Top up the verifier and sponsor at the [Solana Devnet Faucet](https://faucet.solana.com/). Public Devnet RPC airdrops are closed (HTTP 410), so the web faucet is the only free source.

## Architecture

```mermaid
flowchart LR
    A[Token-2022 transfers] --> B[Withheld fees]
    B -->|Permissionless sweep| C[Treasury ATA owned by Pool PDA]
    D[Startup authority] --> E[Campaign budget and creator registry]
    F[Vetted creator] -->|Signs submit_post| S[Sponsor on Railway]
    S -->|Pays fee and rent| G[Pending submission PDA]
    G --> H[Verifier on Railway]
    H -->|Fresh scrape| I[Firecrawl]
    H -->|Relevance and spam| J[AI SDK judge]
    H -->|Signed attestation and evidence hash| K[Shill me program]
    E --> K
    G --> K
    C -->|Only approved fixed payout| K
    K -->|Token-2022 transfer_checked| L[Creator's canonical ATA]
```

The browser (Vercel) reads Solana RPC directly and signs with the connected account. The service (Railway) runs the verifier loop and the sponsor in one process.

## Repository structure

```text
.
├── programs/                Anchor program (Rust)
│   ├── Cargo.toml           crate shill_me
│   └── src/lib.rs           instructions, accounts, errors
├── app/                     Next.js web app → Vercel
│   ├── app/                 routes (/, /campaigns, /creator, /agent), favicon and icons
│   │   ├── workspace.tsx    screens: dashboard, campaigns, creator flow, results
│   │   ├── account-button.tsx  single “Connect” button (Google / Apple or Solana wallet)
│   │   └── social-account.tsx  Privy session and embedded-account signing
│   └── lib/
│       ├── shill-me.ts      RPC reads, transactions, sponsor client
│       ├── messages.ts      Spanish and English strings
│       └── i18n.tsx         language provider and ES/EN switch
├── agent/                   verifier + sponsor service → Railway
│   ├── service.ts           hosted entry point: both in one process
│   ├── index.ts             verifier loop (Firecrawl + AI SDK judge) and Firecrawl monitoring
│   ├── sponsor.ts           HTTP: gasless submissions, /health, /evidence/<submission>
│   ├── evidence.ts          evidence store (one JSON file per decision)
│   └── health.ts            shared liveness state
├── shared/                  code used by the app, the agent and the scripts
│   ├── shill_me.json        generated IDL
│   ├── shill_me-idl.ts      generated client type
│   ├── addresses.ts         PDA derivation
│   ├── posts.ts             URL normalization and codes
│   ├── evidence.ts          public evidence format and hash preimage
│   ├── sponsor.ts           sponsored submit_post transaction builder
│   └── trades.ts            trade simulation
├── scripts/                 create-mint, simulate-trades, e2e, test-fees, runtime
├── Anchor.toml · Cargo.toml Anchor and Rust workspace (members = ["programs"])
├── Dockerfile · railway.json  service image and Railway settings
├── .dockerignore · .railwayignore · .vercelignore  keep secrets out of every upload
├── package.json · pnpm-workspace.yaml · pnpm-lock.yaml  pnpm workspace (root + app)
├── .env.example             local, Railway and Vercel variables
└── LICENSE                  MIT
```

Secrets live only in the root `.env` and in `.shill-me/` (keypairs). Both are ignored by git, Docker, Railway and Vercel.

## Local setup

Install Rust 1.85 or newer, Agave 4.1.2 and Anchor 1.2.2 using the [Anchor installation guide](https://www.anchor-lang.com/docs/installation). Use Node.js 22.18 or newer and pnpm 12 (`corepack enable` picks the version pinned in `package.json`). The workspace pins `@solana/web3.js@1.99.0`, and `pnpm-workspace.yaml` keeps dependency install scripts disabled.

```bash
pnpm install --frozen-lockfile
anchor build
cp target/idl/shill_me.json shared/shill_me.json
cp target/types/shill_me.ts shared/shill_me-idl.ts
cp .env.example .env
```

### Signers

On a fresh clone, create the signer files and fund their public addresses on Devnet.

```bash
mkdir -p -m 700 .shill-me
test -f .shill-me/payer.json    || solana-keygen new --outfile .shill-me/payer.json
test -f .shill-me/verifier.json || solana-keygen new --outfile .shill-me/verifier.json
test -f .shill-me/sponsor.json  || solana-keygen new --outfile .shill-me/sponsor.json
solana-keygen pubkey .shill-me/verifier.json
```

### Environment

`.env.example` documents three groups: local `.env`, Railway variables and Vercel variables.

| Variable | Where it comes from |
| --- | --- |
| `RPC_URL` | `https://api.devnet.solana.com`, or a Devnet endpoint from your RPC provider. |
| `PAYER_KEYPAIR` | Pool authority keypair. Template: `.shill-me/payer.json`. |
| `VERIFIER_KEYPAIR` | Verifier keypair configured when creating the pool. Template: `.shill-me/verifier.json`. |
| `SPONSOR_KEYPAIR` | Dedicated, lightly funded fee payer for gasless submissions. Falls back to `VERIFIER_KEYPAIR`. |
| `MINT` | Pool served by the agent and the sponsor. Copy `mint` from `.shill-me/devnet.json` after `pnpm create-mint`. |
| `FIRECRAWL_API_KEY` | [Firecrawl dashboard](https://www.firecrawl.dev/app/api-keys) → **API Keys**. |
| `AGENT_LLM_API_KEY` | Vercel **AI Gateway → API Keys**. [AI Gateway authentication](https://vercel.com/docs/ai-gateway/authentication-and-byok) |
| `AGENT_LLM_MODEL` | A `provider/model` from the [model catalog](https://vercel.com/ai-gateway/models). Template: `openai/gpt-4.1-mini`. |
| `SPONSOR_PORT` · `SPONSOR_ALLOWED_ORIGINS` | Local sponsor port (`8787`) and CORS origins (`http://localhost:3000`). |
| `SHILL_ME_AGENT_LOG` | Local JSON log. Default `.shill-me/agent-log.json`. |
| `SHILL_ME_EVIDENCE_DIR` | Public evidence store, one JSON file per decision. Default `.shill-me/evidence`. |
| `MONITOR_INTERVAL_HOURS` · `MONITOR_MAX_PER_RUN` | How often each paid post is re-checked with Firecrawl (`12`; `0` disables) and how many per pass (`10`). |

Keypair variables accept a file path locally or the keypair itself (the `[12,34,…]` JSON array, or base58) on hosted platforms.

The browser reads only public values from `app/.env.local`:

```dotenv
NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_MINT=6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW
NEXT_PUBLIC_SPONSOR_URL=http://localhost:8787
NEXT_PUBLIC_PRIVY_APP_ID=<public Privy App ID>
```

### Run everything locally

```bash
pnpm create-mint       # Token-2022 mint + pool, only for a new instance
pnpm simulate-trades   # real transfers that generate withheld fees
pnpm service           # verifier + sponsor on :8787 (or: pnpm agent / pnpm sponsor separately)
pnpm dev               # web app on http://localhost:3000
```

The mint script creates the Token-2022 mint and supply, revokes mint authority and initializes the pool in a single transaction. It writes the public addresses to `.shill-me/devnet.json`.

To deploy a **new program instance**, run `anchor keys sync`, rebuild, copy both IDL files again and deploy with `solana --url devnet --keypair .shill-me/payer.json program deploy target/deploy/shill_me.so --program-id target/deploy/shill_me-keypair.json`. Keep `target/deploy/shill_me-keypair.json`: it is the Program ID key.

## Deployment

### Service on Railway

The `Dockerfile` builds an image with only `agent/`, `shared/` and `scripts/runtime.ts`. It runs `node agent/service.ts`, which starts the verifier loop and the sponsor HTTP server together. The image contains no secrets.

1. Create a service from this repository. Railway detects the `Dockerfile`; `railway.json` sets the start command, `/health` healthcheck, one replica and restart on failure.
2. Set the variables (Railway → **Variables**):

   ```text
   PORT=8080
   RPC_URL=https://api.devnet.solana.com
   MINT=6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW
   AGENT_LLM_MODEL=openai/gpt-4.1-mini
   FIRECRAWL_API_KEY=<secret>
   AGENT_LLM_API_KEY=<secret>
   VERIFIER_KEYPAIR=<contents of .shill-me/verifier.json>
   SPONSOR_KEYPAIR=<contents of .shill-me/sponsor.json>
   SPONSOR_ALLOWED_ORIGINS=https://shill-me.vercel.app,http://localhost:3000
   SHILL_ME_EVIDENCE_DIR=/data/evidence
   RAILWAY_RUN_UID=0
   ```

   Add a **Volume** mounted at `/data` so published evidence survives restarts. `RAILWAY_RUN_UID=0` lets the process write to the root-owned volume. Without a volume, evidence lives in `/tmp` until the next restart; `/health` reports `"evidence":{"persistent":…}`.

3. **Networking** → generate a domain on port `8080`.
4. Check `https://<domain>/health` returns `{"ok":true,…}`. It reports the sponsor address, the verifier’s last poll, the monitoring pass and whether evidence is persistent, and returns 503 when the verifier has not completed a poll for 2 minutes.

| Symptom in the logs | Fix |
| --- | --- |
| `next start` / `next: not found` | Clear **Custom Start Command** and **Custom Build Command** in the dashboard, or set the start command to `node agent/service.ts`. |
| `ENOENT … .shill-me/verifier.json` | A keypair variable holds a path. Paste the file **contents** instead. |
| `… is required` | A required variable is missing. |
| Healthcheck `connection refused` | The process exited at startup; read the first lines of the deploy log. |
| `Application not found` | The domain has no active deployment, or points at another service or port. |

Keep **Serverless** off and **Replicas** at 1: the verifier must poll continuously, and two replicas would review the same submission twice.

### Web app on Vercel

| Setting | Value |
| --- | --- |
| Root Directory | `app` |
| Include files outside the Root Directory | Enabled (the app imports `../shared`) |
| Install Command | `pnpm install --frozen-lockfile` |
| Build Command | `next build --webpack` (from `app/package.json`) |

Environment variables, all public:

```text
NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
NEXT_PUBLIC_MINT=6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW
NEXT_PUBLIC_SPONSOR_URL=https://shill-me.up.railway.app
NEXT_PUBLIC_PRIVY_APP_ID=<public Privy App ID>
ENABLE_EXPERIMENTAL_COREPACK=1
```

`NEXT_PUBLIC_*` values are compiled into the bundle, so redeploy after changing them. `.vercelignore` keeps `.env`, `.shill-me/`, `target/`, `agent/` and `scripts/` out of `vercel deploy` uploads; its paths are anchored with `/` so they never match the app’s own `/agent` route.

After the first deployment, add the Vercel domain to `SPONSOR_ALLOWED_ORIGINS` on Railway and to the allowed origins in Privy.

### Google and Apple sign-in (Privy)

Create an app in the [Privy dashboard](https://dashboard.privy.io/), enable Google and Apple under **Login Methods**, and allow `https://shill-me.vercel.app` and `http://localhost:3000`. [Configure login methods](https://docs.privy.io/basics/get-started/dashboard/configure-login-methods). Only the public App ID goes into `NEXT_PUBLIC_PRIVY_APP_ID`.

## Using the app

### One Connect button

The header shows a single **Conectar / Connect** button. It opens a menu with two choices:

- **Google o Apple** creates a Solana account for the creator through Privy. Nothing to install; Privy shows each confirmation.
- **Billetera de Solana** opens the wallet list (Phantom, Solflare).

Once connected, the same button shows the short address with a menu to copy it or disconnect. Without a Privy App ID, the button opens the wallet list directly.

### Creator flow

The **Publicar** page tracks the steps and shows only the next action:

1. **Connect** with Google, Apple or a Solana wallet.
2. **Get access.** The creator types their handle and copies a request link to `/campaigns/?creator=<address>&handle=<handle>`. When the organizer opens it with the authority wallet, the approval form is pre-filled.
3. **Post and submit.** The page shows the campaign code and the creator’s personal code, validates the post URL as soon as the field loses focus, and sends the submission through the sponsor. The result appears under **Mis publicaciones** and **Resultados** within minutes.

Without a reachable sponsor, an extra step asks for 0.01 test SOL with a copy-address button and the web faucet.

### Organizer tools

With the pool authority wallet connected, **Campañas** shows the forms to create a campaign, approve a creator (pre-filled from request links), pause or resume payouts, and close campaigns.

### Languages

The interface is in Spanish and English. It follows `?lang=es|en`, then the visitor’s saved choice, then the browser language; the header has an ES/EN switch. Strings live in `app/lib/messages.ts`: the `es` dictionary defines the keys and TypeScript requires every key in `en`.

## Verifiable AI decisions

Each review publishes a record at `GET /evidence/<submission>` on the service (public, any origin):

| Field | Content |
| --- | --- |
| `decision` | Approve or reject, reason code, the judge’s own reason in English and Spanish, `rules` or `ai`, and the model ID |
| `evidence` | Firecrawl `scrapeId`, the scraped Markdown, HTTP status, detected topic, and the checks: campaign code, wallet code, detected author and whether it matches the approved handle |
| `evidenceHash` · `tx` | The hash committed by `attest_and_pay` and the transaction |
| `monitoring` | The latest Firecrawl re-checks of a paid post |

The **Resultados** and **Mis publicaciones** cards fetch that record, recompute `SHA-256(markdown + scrapeId)` with Web Crypto and compare it with the hash stored in the submission account. They show *Evidence verified*, the agent’s reason, each check, and an expandable view of exactly what the agent read. A record that does not match the on-chain hash is flagged. Decisions made by rules before scraping (unsupported URL, closed campaign, removed creator) commit the hash of empty evidence, which also verifies.

## Firecrawl integration

| Use | How |
| --- | --- |
| Review | `scrape` with `maxAge: 0`, Markdown, JSON extraction (author, codes, topic) and `changeTracking` (`git-diff`, tag `shill-me`). The review scrape becomes the change-tracking baseline. |
| Monitoring | Every `MONITOR_INTERVAL_HOURS`, each paid post is scraped again with the same tag. Firecrawl answers `same`, `changed` or `removed`; the agent also checks the codes are still present. The result appears under **Seguimiento** on the post’s card. |

A review costs about 5 Firecrawl credits and a monitoring check 1 credit.

## Gasless submissions

The sponsor acts as fee payer and, in the same transaction, transfers the creator exactly the rent that `submit_post` locks in the submission and URL-claim accounts (3,159,760 lamports). The creator signs only `submit_post`, and their balance starts and ends at zero. No program change is required.

The sponsor signs only a transaction it rebuilds byte for byte from the submitted URL, campaign and creator, after checking the creator’s signature, the canonical post URL and an active creator registration. It simulates before sending, limits each creator to one attempt every 30 seconds and the service to 30 per minute, and answers CORS only for `SPONSOR_ALLOWED_ORIGINS`. Abuse is bounded by vetted creators: the program allows one submission per creator per campaign.

## How the verifier reviews a post

```bash
pnpm agent          # polls every 15 seconds
pnpm agent --once
```

1. The agent fetches Pending submissions with an Anchor `.all()` memcmp filter. It checks the configured verifier, pool, campaign and creator.
2. Firecrawl scrapes the HTTPS URL with `maxAge: 0`, Markdown and JSON extraction for the author handle, campaign code, wallet code and topic.
3. The agent checks HTTP 200, the resolved URL, the vetted handle and exact occurrences of the campaign code and the first six characters of the creator’s wallet address. Supported domains are dev.to, Hashnode, Substack, GitHub Gist and best-effort X. X returns Grok-processed content and costs 30 base credits or 34 with JSON extraction. Instagram, LinkedIn and Reddit are outside Shill me’s allowlist. [Firecrawl billing](https://github.com/firecrawl/firecrawl-docs/blob/main/billing.mdx#x-xcom-billing)
4. The Vercel AI SDK asks the judge for structured approval and a short relevance or spam reason. Service errors leave the submission pending for retry.
5. The verifier signs `attest_and_pay` and commits `SHA-256(UTF-8(markdown + scrapeId))` for scraped content. Rejections before scraping commit the empty-evidence hash. It then publishes the evidence record described in [Verifiable AI decisions](#verifiable-ai-decisions). The **Resultados** page reads the on-chain status and reason code directly, locates the attestation in transaction history and verifies the evidence.

## On-chain security

| Guarantee | Enforcement |
| --- | --- |
| Treasury custody | The canonical Token-2022 ATA belongs to the Pool PDA. The startup authority cannot sign for the PDA. Sweep can only credit that ATA. |
| Safe mint | Pool initialization requires the TransferFeeConfig extension alone. Both scheduled fee rates must be at most 500 bps. Mint, freeze and fee-configuration authorities must be disabled. Only the Pool PDA may withdraw withheld fees. |
| Fixed payment | The instruction accepts no amount argument and derives the destination from the creator recorded in the submission. Both the verifier signer and active creator registration are checked. |
| Bounded campaigns | A campaign reserves available balance. A payout consumes its reservation at the fixed gross amount and checks deadline, open state, budget and paid-post limit. Closing releases the unused reservation in place. |
| Replay and reuse | Submission and URL claim PDAs allow one submission per creator and one exact SHA-256 URL claim per campaign. The on-chain program recomputes the hash. The app and verifier additionally normalize submitted URLs. |
| Auditing | The program records fee totals, coarse reason codes, evidence hashes and review timestamps. Token-2022 rounds the fee up subject to its maximum, so recipient net may be lower than gross. The UI displays both. |

The verifier key is centralized. Whoever controls it can approve eligible submissions and their fixed payouts within campaign limits. The startup can rotate this key, pause payouts, vet creators, open campaigns and release reservations by closing campaigns. An upgradeable deployment also trusts its program upgrade authority. Firecrawl and the LLM are external evidence sources. A hash anchors the reviewed input but does not prove authorship or content quality. The sponsor key only pays fees and rent; it cannot move treasury funds.

## Reproduce the security demo

Run against Devnet with a deployed program and a funded payer, or against a disposable local Agave validator with the exact same SBF build. The tests use real Token-2022 instructions and create fresh accounts per run.

```bash
# Terminal 1
solana-test-validator --ledger .shill-me/test-ledger \
  --mint "$(solana-keygen pubkey ~/.config/solana/id.json)" \
  --bpf-program J6Rt9sDbKrXZiJ3TD4hQ6vXz3jKs4MNGHyk3GRzdTYbF target/deploy/shill_me.so

# Terminal 2
RPC_URL=http://127.0.0.1:8899 pnpm e2e
```

On the home page, **Detalles técnicos → Probar la protección del fondo** runs a real RPC simulation of a Token-2022 transfer signed as the authority. The failure is expected, and no transaction is sent. **Simular movimientos de SHILL** emulates trade flow with two real wallet transfers; it does not use a DEX or represent market volume. The E2E script signs controlled attestations with a test verifier to exercise the payout checks. A live editorial review requires API credentials and a published post containing both codes.

## License

[MIT](LICENSE) © 2026 Jennifer Gabriela
