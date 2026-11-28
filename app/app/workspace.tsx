"use client";

import { useAnchorWallet, ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider, WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter, SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { rejectionReasons, walletCode } from "../../shared/posts.ts";
import { simulateTradesWithWallet } from "../../shared/trades.ts";
import {
  amountText, attestTransaction, closeCampaign, configuredMint, createCampaign, endpoint, explorer, netAmount,
  programId, selectMint, snapshot, submitPost, sweepFees, tryAuthorityWithdrawal, vetCreator, writer,
} from "../lib/atenea";
import type { Campaign, Row, Snapshot, Submission, Wallet } from "../lib/atenea";
import { Header, Hero } from "./shell";
import type { ScreenName } from "./shell";

const panel = "rounded-sm border border-border bg-card p-5 sm:p-6";
const button = "min-h-11 rounded-sm border border-border bg-secondary px-4 py-2 text-sm font-bold hover:border-primary focus-visible:border-primary";
const primary = "min-h-11 rounded-sm bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:brightness-110";
const field = "mt-2 w-full rounded-sm border border-input bg-background px-3 py-2 text-base text-foreground";

type Run = (action: () => Promise<{ message: string; tx?: string }>) => Promise<void>;

export default function Workspace({ screen }: { screen: ScreenName }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <Content screen={screen} />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function Content({ screen }: { screen: ScreenName }) {
  const wallet = useAnchorWallet();
  const key = wallet?.publicKey ?? null;
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState("");
  const [version, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ message: string; tx?: string; failed?: boolean }>();
  useEffect(() => {
    if (!configuredMint) return;
    let active = true;
    async function load() {
      try {
        const value = await snapshot(screen, key);
        if (active) {
          setError("");
          setData(value);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load on-chain data.");
      }
    }
    void load();
    const timer = setInterval(load, 20_000);
    return () => { active = false; clearInterval(timer); };
  }, [screen, key, version]);

  const run = useCallback<Run>(async (action) => {
    setBusy(true);
    setNotice(undefined);
    try {
      setNotice(await action());
      refresh((current) => current + 1);
    } catch (reason) {
      setNotice({ message: reason instanceof Error ? reason.message : "Transaction failed.", failed: true });
    } finally {
      setBusy(false);
    }
  }, []);
  const isAuthority = !!(wallet && data?.pool.authority.equals(wallet.publicKey));
  return (
    <>
      <Header screen={screen}><WalletMultiButton /></Header>
      {screen === "dashboard" && <Hero />}
      <main className="mx-auto max-w-7xl space-y-6 px-5 py-8 md:py-10">
        {screen !== "dashboard" && <PageTitle screen={screen} />}
        {(!configuredMint || (screen === "dashboard" && error)) && (
          <form className={panel + " flex flex-wrap items-end gap-3"} onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              selectMint(String(form.get("mint")));
            } catch {
              setError("Enter a valid Solana mint address.");
            }
          }}>
            <div className="flex-1 basis-64"><Field label="Connect an initialized Atenea mint" name="mint" maxLength={44} /></div>
            <button className={primary}>Connect pool</button>
          </form>
        )}
        {configuredMint && !data && !error && <p role="status" className="text-muted-foreground">Reading the pool from Solana…</p>}
        {error && <p role="alert" className={panel + " text-destructive"}>{error}</p>}
        {notice && (
          <div role="status" className={panel + (notice.failed ? " border-destructive/60" : " border-primary/60")}>
            {notice.message}{notice.tx && <> <a className="text-primary underline" href={explorer("tx", notice.tx)} target="_blank" rel="noreferrer">View transaction</a></>}
          </div>
        )}
        {screen === "dashboard" && <Dashboard data={data} wallet={wallet} busy={busy} run={run} />}
        {screen === "campaigns" && data && <Campaigns data={data} wallet={wallet} isAuthority={isAuthority} busy={busy} run={run} />}
        {screen === "creator" && data && <Creator data={data} wallet={wallet} busy={busy} run={run} />}
        {screen === "agent" && data && <AgentLog data={data} />}
      </main>
      <footer className="mx-auto flex max-w-7xl items-center justify-between border-t border-border px-5 py-6 text-sm text-muted-foreground">
        <span>Atenea · Solana devnet</span>
        <Address value={programId.toBase58()}>Program on Explorer</Address>
      </footer>
    </>
  );
}

function PageTitle({ screen }: { screen: ScreenName }) {
  const words = {
    dashboard: ["Dashboard", ""],
    campaigns: ["Campaigns", "View reserved budgets and the payout promised for each verified post."],
    creator: ["Creator", "Submit a published post and track its review and payout."],
    agent: ["Agent log", "On-chain review decisions and their verifier transactions."],
  }[screen];
  return (
    <div className="pb-3">
      <h1 className="font-display text-5xl tracking-tight md:text-6xl">{words[0]}</h1>
      <p className="mt-3 text-muted-foreground">{words[1]}</p>
    </div>
  );
}

function Address({ value, children }: { value: string; children?: ReactNode }) {
  return <a className="break-all text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary" href={explorer("address", value)} target="_blank" rel="noreferrer">{children ?? value}</a>;
}

function Dashboard({ data, wallet, busy, run }: { data?: Snapshot; wallet?: Wallet; busy: boolean; run: Run }) {
  const stats = [
    ["Fees accrued", data?.pending, "Awaiting sweep"],
    ["Treasury balance", data?.treasury, "Controlled by the pool PDA"],
    ["Reserved", data?.pool.reserved, "Committed to open campaigns"],
    ["Paid to creators", data?.pool.totalPaid, "Gross payout total"],
  ] as const;
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={primary} disabled={!data || !wallet || busy} onClick={() => data && wallet && void run(async () => {
          const result = await simulateTradesWithWallet(writer(wallet), wallet.publicKey, data.mint);
          return { message: `Round-trip transfers generated ${amountText(BigInt(result.generatedFees), data.decimals)} ATENEA in fees and swept them to the treasury.`, tx: result.signature };
        })}>Simulate trading</button>
        <button type="button" className={button} disabled={!data || !wallet || busy} onClick={() => wallet && void run(async () => ({
          message: "Fees swept to the pool treasury.", tx: await sweepFees(wallet),
        }))}>Sweep fees</button>
        <button type="button" className={button + " border-destructive/60 text-destructive"} disabled={!data || busy} onClick={() => data && void run(async () => ({
          message: await tryAuthorityWithdrawal(data),
        }))}>Try withdraw as authority</button>
      </div>
      {!wallet && data && <p className="text-sm text-muted-foreground">Connect a wallet to sweep fees. Simulated trades use the connected wallet’s ATENEA inventory.</p>}
      <section aria-label="Treasury metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([title, value, note], index) => (
          <article key={title} className={panel + (index === 0 ? " border-primary/40 bg-primary/5" : "")}>
            <h2 className="text-sm font-semibold tracking-wide text-muted-foreground">{title}</h2>
            <p className={`mt-3 break-all font-display text-4xl ${index === 0 ? "text-primary" : ""}`}>
              {value == null ? "—" : amountText(value, data!.decimals)}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{value === null ? "RPC omits fee sources" : `ATENEA · ${note}`}</p>
          </article>
        ))}
      </section>
      {data && (
        <section className={panel}>
          <h2 className="font-display text-2xl">Pool accounts</h2>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-[9rem_1fr]">
            <dt className="text-muted-foreground">Mint</dt><dd><Address value={data.mint.toBase58()} /></dd>
            <dt className="text-muted-foreground">Pool PDA</dt><dd><Address value={data.address.toBase58()} /></dd>
            <dt className="text-muted-foreground">Treasury ATA</dt><dd><Address value={data.pool.treasury.toBase58()} /></dd>
            <dt className="text-muted-foreground">Verifier</dt><dd><Address value={data.pool.verifier.toBase58()} /></dd>
            <dt className="text-muted-foreground">Transfer fee</dt><dd>{(data.fee.transferFeeBasisPoints / 100).toFixed(2)}% · max {amountText(data.fee.maximumFee, data.decimals)} ATENEA</dd>
            <dt className="text-muted-foreground">Fees swept</dt><dd>{amountText(data.pool.totalSwept, data.decimals)} ATENEA</dd>
            <dt className="text-muted-foreground">Pool status</dt><dd>{data.pool.paused ? "Paused" : "Active"}</dd>
          </dl>
        </section>
      )}
    </>
  );
}

function Field({ label, name, type = "text", maxLength, inputMode, placeholder }: {
  label: string; name: string; type?: string; maxLength?: number; inputMode?: "decimal" | "numeric"; placeholder?: string;
}) {
  return <label className="text-sm font-semibold">{label}<input className={field} required name={name} type={type} maxLength={maxLength} inputMode={inputMode} placeholder={placeholder} /></label>;
}

function formAction(event: FormEvent<HTMLFormElement>, run: Run, execute: (form: FormData) => Promise<string>, message: string) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  void run(async () => ({ message, tx: await execute(form) }));
}

function Campaigns({ data, wallet, isAuthority, busy, run }: { data: Snapshot; wallet?: Wallet; isAuthority: boolean; busy: boolean; run: Run }) {
  const available = data.treasury - BigInt(data.pool.reserved.toString());
  return (
    <>
      {isAuthority && wallet && (
        <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
          <form className={panel + " space-y-4"} onSubmit={(event) => formAction(event, run, (form) => createCampaign(wallet, form, data.decimals), "Campaign budget reserved.")}>
            <h2 className="font-display text-2xl">Create campaign</h2>
            <p className="text-sm text-muted-foreground">{amountText(available, data.decimals)} ATENEA available to reserve.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Campaign code" name="code" maxLength={16} placeholder="ATENEA2026" />
              <Field label="Budget in ATENEA" name="budget" inputMode="decimal" />
              <Field label="Gross payout per post" name="payout" inputMode="decimal" />
              <Field label="Maximum paid posts" name="max" inputMode="numeric" />
              <Field label="Deadline in your local time" name="deadline" type="datetime-local" />
            </div>
            <button className={primary} disabled={busy || data.pool.paused}>Reserve budget</button>
          </form>
          <form className={panel + " space-y-4"} onSubmit={(event) => formAction(event, run, (form) => vetCreator(wallet, form), "Creator added to the pool.")}>
            <h2 className="font-display text-2xl">Vet a creator</h2>
            <div className="grid gap-4">
              <Field label="Creator wallet" name="wallet" maxLength={44} />
              <Field label="Publishing handle" name="handle" maxLength={32} placeholder="@handle" />
            </div>
            <button className={button} disabled={busy}>Vet creator</button>
          </form>
        </div>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {!data.campaigns.length && <p className={panel}>There are no campaigns for this pool yet.</p>}
        {data.campaigns.map((campaign) => (
          <CampaignCard key={campaign.publicKey.toBase58()} data={data} campaign={campaign}>
            {isAuthority && wallet && campaign.account.status.open && (
              <button type="button" className={button} disabled={busy} onClick={() => void run(async () => ({
                message: "Campaign closed and remaining reservation released.", tx: await closeCampaign(wallet, campaign.publicKey),
              }))}>Close campaign</button>
            )}
          </CampaignCard>
        ))}
      </div>
    </>
  );
}

function CampaignCard({ data, campaign, children }: { data: Snapshot; campaign: Row<Campaign>; children?: ReactNode }) {
  const c = campaign.account;
  const ends = new Date(c.deadline.toNumber() * 1000);
  const phase = c.status.closed ? "Closed" : ends.getTime() <= Date.now() ? "Expired" : "Open";
  const unit = (value: typeof c.budget | bigint) => amountText(value, data.decimals) + " ATENEA";
  return (
    <article className={panel + " space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl"><Address value={campaign.publicKey.toBase58()}>{c.code}</Address></h2>
        <span className="rounded-sm border border-border px-2 py-1 text-sm">{phase}</span>
      </div>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div><dt className="text-sm text-muted-foreground">Budget</dt><dd>{unit(c.budget)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Gross per post</dt><dd>{unit(c.payoutPerPost)}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Net at current fee</dt><dd>{unit(netAmount(c.payoutPerPost, data.fee))}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Posts paid</dt><dd>{c.paidCount.toString()} / {c.maxPosts.toString()}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Deadline</dt><dd><time dateTime={ends.toISOString()}>{ends.toLocaleString()}</time></dd></div>
      </dl>
      {children}
    </article>
  );
}

function Creator({ data, wallet, busy, run }: { data: Snapshot; wallet?: Wallet; busy: boolean; run: Run }) {
  const submitted = new Set(data.submissions.map((row) => row.account.campaign.toBase58()));
  const open = data.campaigns.filter(({ publicKey, account }) => account.status.open
    && account.deadline.toNumber() * 1000 > Date.now() && !submitted.has(publicKey.toBase58()));
  return (
    <>
      <section className={panel}>
        <h2 className="font-display text-2xl">Submit a post</h2>
        {!wallet && <p className="mt-3 text-muted-foreground">Connect your creator wallet to submit or view your posts.</p>}
        {wallet && !data.vetted && <p className="mt-3 text-muted-foreground">Your wallet needs approval from this pool’s authority before you can submit.</p>}
        {wallet && data.vetted && (
          <form className="mt-3 space-y-4" onSubmit={(event) => formAction(event, run, (form) => submitPost(wallet, form), "Post submitted for review.")}>
            <p className="text-muted-foreground">Include the campaign code and your wallet code <code className="text-primary">{walletCode(wallet.publicKey.toBase58())}</code> in the published post.</p>
            <p className="text-sm text-muted-foreground">Supported sources include dev.to, Hashnode, Substack, GitHub Gist and X where available.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm font-semibold">Campaign
                <select className={field} name="campaign" required disabled={!open.length} defaultValue="">
                  <option value="" disabled>{open.length ? "Choose a campaign" : "No eligible open campaigns"}</option>
                  {open.map(({ publicKey, account }) => <option key={publicKey.toBase58()} value={publicKey.toBase58()}>{account.code}</option>)}
                </select>
              </label>
              <Field label="Published post URL" name="url" type="url" maxLength={200} placeholder="https://dev.to/..." />
            </div>
            <button className={primary} disabled={busy || !open.length || data.pool.paused}>Submit post</button>
          </form>
        )}
      </section>
      {wallet && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">Your submissions</h2>
          {!data.submissions.length && <p className="text-muted-foreground">No submissions yet.</p>}
          {data.submissions.map((row) => <Review key={row.publicKey.toBase58()} row={row} campaigns={data.campaigns} />)}
        </section>
      )}
    </>
  );
}

function AgentLog({ data }: { data: Snapshot }) {
  return (
    <section className="space-y-3">
      {!data.submissions.length && <p className={panel}>There are no verified decisions for this pool yet.</p>}
      {data.submissions.map((row) => <Review key={row.publicKey.toBase58()} row={row} campaigns={data.campaigns} />)}
    </section>
  );
}

function Review({ row, campaigns }: { row: Row<Submission>; campaigns: Row<Campaign>[] }) {
  const entry = row.account;
  const campaign = campaigns.find(({ publicKey }) => publicKey.equals(entry.campaign))?.account;
  const [tx, setTx] = useState<string | null>(null);
  const publicKey = row.publicKey;
  const key = publicKey.toBase58();
  const reviewed = !entry.status.pending;
  useEffect(() => {
    if (!reviewed) return;
    let active = true;
    void attestTransaction(publicKey).then((signature) => { if (active) setTx(signature); }).catch(() => {});
    return () => { active = false; };
  }, [reviewed, publicKey]);
  const status = entry.status.paid ? "Paid" : entry.status.rejected ? "Rejected" : "Pending";
  const reason = entry.status.paid ? "Approved by the verifier" : rejectionReasons[entry.reasonCode] ?? "Rejected by the verifier";
  return (
    <article className={panel + " space-y-2"}>
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">{campaign?.code ?? "Campaign"}</h3>
        <span className={status === "Paid" ? "text-success" : status === "Rejected" ? "text-destructive" : "text-primary"}>{status}</span>
      </div>
      <p className="break-all text-sm">{entry.url}</p>
      <p className="text-sm text-muted-foreground">Creator <Address value={entry.creator.toBase58()}>{entry.creator.toBase58().slice(0, 8)}…</Address></p>
      {reviewed && <p className="text-sm">{reason}</p>}
      <div className="flex flex-wrap gap-4 text-sm">
        <Address value={key}>Submission on Explorer</Address>
        {tx && <a href={explorer("tx", tx)} target="_blank" rel="noreferrer" className="text-primary underline">Verifier transaction</a>}
      </div>
    </article>
  );
}
