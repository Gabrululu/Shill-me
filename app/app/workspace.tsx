"use client";

import { useAnchorWallet, ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter, SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
import { PublicKey } from "@solana/web3.js";
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { postUrl, walletCode } from "../../shared/posts.ts";
import { simulateTradesWithWallet, TradeSimulationError } from "../../shared/trades.ts";
import {
  AppError, accessRequestLink, attestTransaction, canAirdrop, closeCampaign, configuredMint, createCampaign, endpoint, explorer, netAmount,
  requestTestSol, selectMint, setPaused, snapshot, submitLamports, submitPost, sweepFees, tryAuthorityWithdrawal,
  verifiedEvidence, evidenceUrl, vetCreator, writer,
} from "../lib/shill-me";
import type { Campaign, EvidenceView, Row, Snapshot, Submission, Wallet } from "../lib/shill-me";
import type { MonitorCheck } from "../../shared/evidence.ts";
import { useI18n } from "../lib/i18n";
import type { MessageKey } from "../lib/messages";
import { AccountButton } from "./account-button";
import type { Social } from "./account-button";
import { Audiences, Faq, Trust } from "./home";
import type { ScreenName } from "./shell";

const panel = "rounded-sm border border-border bg-card p-5 sm:p-6";
const button = "min-h-11 rounded-sm border border-border bg-secondary px-4 py-2 text-sm font-bold transition-colors motion-reduce:transition-none hover:border-primary focus-visible:border-primary";
const primary = "min-h-11 rounded-sm bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:brightness-110";
const field = "mt-2 w-full rounded-sm border border-input bg-background px-3 py-2 text-base text-foreground";

const SocialAccount = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim()
  ? lazy(() => import("./social-account"))
  : null;

/** Notices keep a message key so they follow a language switch. */
type Notice = { message: MessageKey; vars?: Record<string, string | number>; tx?: string; failed?: boolean };
type Run = (action: () => Promise<Omit<Notice, "failed">>) => Promise<void>;

type WorkspaceProps = { screen: ScreenName; accountSlot: HTMLDivElement | null; loading: ReactNode };
type ContentProps = Pick<WorkspaceProps, "screen" | "accountSlot"> & { social?: Social };

export default function Workspace({ screen, accountSlot, loading }: WorkspaceProps) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <Suspense fallback={loading}>
            {SocialAccount ? (
              <SocialAccount>{(social) => <Content screen={screen} accountSlot={accountSlot} social={social} />}</SocialAccount>
            ) : <Content screen={screen} accountSlot={accountSlot} />}
          </Suspense>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

function Content({ screen, accountSlot, social }: ContentProps) {
  const { t } = useI18n();
  const existingAccount = useAnchorWallet();
  // A Google / Apple session takes precedence over a connected browser wallet.
  const wallet = social?.authenticated ? social.account : existingAccount;
  const identity = wallet?.publicKey.toBase58();
  const key = useMemo(() => identity ? new PublicKey(identity) : null, [identity]);
  const [data, setData] = useState<Snapshot>();
  const [dataOwner, setDataOwner] = useState<string>();
  const [error, setError] = useState<MessageKey>();
  const [version, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  useEffect(() => {
    if (!configuredMint) return;
    let active = true;
    async function load() {
      try {
        const value = await snapshot(screen, key);
        if (active) {
          setError(undefined);
          setData(value);
          setDataOwner(key?.toBase58());
        }
      } catch {
        if (active) setError("loadFailed");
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
      const failure = actionError(reason);
      setNotice({ ...failure, failed: true });
    } finally {
      setBusy(false);
    }
  }, []);
  const isAuthority = !!(wallet && data?.pool.authority.equals(wallet.publicKey));
  const signIn = <AccountButton social={social} align="start" />;
  const mintForm = (!configuredMint || (screen === "dashboard" && error)) && (
    <form className={panel + " flex flex-wrap items-end gap-3"} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      try {
        selectMint(String(form.get("mint")));
      } catch {
        setError("mintInvalid");
      }
    }}>
      <div className="flex-1 basis-64"><Field label={t("mintLabel")} name="mint" maxLength={44} /></div>
      <button className={primary}>{t("mintUse")}</button>
    </form>
  );
  const status = <>
    {configuredMint && (!data || (screen === "creator" && dataOwner !== identity)) && !error && <p role="status" className="text-muted-foreground">{t("loadingData")}</p>}
    {error && <div className={panel + " space-y-3"}>
      <p role="alert" className="text-destructive">{t(error)}</p>
      {configuredMint && <button className={button} type="button" onClick={() => refresh((current) => current + 1)}>{t("retry")}</button>}
    </div>}
  </>;
  return (
    <>
      {accountSlot && createPortal(<AccountButton social={social} />, accountSlot)}
      {screen === "dashboard" ? (
        <Dashboard data={data} wallet={wallet} busy={busy} run={run} signIn={signIn}>{mintForm}{status}</Dashboard>
      ) : (
        <div className="mx-auto max-w-7xl space-y-6 px-5 py-8 md:py-10">
          <PageTitle screen={screen} />
          {mintForm}
          {status}
          {screen === "campaigns" && data && <Campaigns data={data} wallet={wallet} isAuthority={isAuthority} busy={busy} run={run} signIn={signIn} />}
          {screen === "creator" && data && dataOwner === identity && <Creator data={data} wallet={wallet} busy={busy} run={run} signIn={signIn} />}
          {screen === "agent" && data && <AgentLog data={data} />}
        </div>
      )}
      {notice && <Toast notice={notice} onClose={() => setNotice(undefined)} />}
    </>
  );
}

/** Result of the last action, pinned to the viewport so it is visible wherever the button was. */
function Toast({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div role={notice.failed ? "alert" : "status"}
      className={`fixed inset-x-4 bottom-4 z-50 flex items-start gap-3 rounded-sm border bg-popover p-4 shadow-lg sm:left-auto sm:max-w-md motion-safe:animate-[toast-in_200ms_cubic-bezier(0,0,0.2,1)] ${notice.failed ? "border-destructive/70" : "border-primary/70"}`}>
      <span aria-hidden className={notice.failed ? "text-destructive" : "text-success"}>{notice.failed ? "✗" : "✓"}</span>
      <p className="flex-1 text-sm">
        {t(notice.message, notice.vars)}
        {notice.tx && <> <a className="text-primary underline" href={explorer("tx", notice.tx)} target="_blank" rel="noreferrer">{t("receipt")}</a></>}
      </p>
      <button type="button" onClick={onClose} aria-label={t("close")} className="-m-2 grid size-10 shrink-0 place-items-center rounded-sm text-muted-foreground hover:text-foreground">✕</button>
    </div>
  );
}

function actionError(reason: unknown): Pick<Notice, "message" | "vars"> {
  if (reason instanceof AppError) return { message: reason.key, vars: reason.vars };
  if (reason instanceof TradeSimulationError) {
    return { message: ({ shill: "tradeNeedsShill", sol: "needsSol", preflight: "tradePreflightFailed" } as const)[reason.reason] };
  }
  if (!(reason instanceof Error)) return { message: "actionFailed" };
  const detail = reason.message;
  if (reason.name === "WalletSignTransactionError" && !/user rejected|user declined|cancel/i.test(detail)) {
    return { message: "walletSigningFailed" };
  }
  const known: [RegExp, MessageKey][] = [
    [/reject|cancel|denied/i, "cancelled"],
    [/airdrop|429|Too Many|rate/i, "airdropBusy"],
    [/insufficient|lamports/i, "needsSol"],
    [/already in use/i, "alreadySubmitted"],
    [/https|specific post URL|Invalid URL/i, "urlInvalid"],
    [/deadline|expired|closed/i, "campaignEnded"],
  ];
  return { message: known.find(([pattern]) => pattern.test(detail))?.[1] ?? "actionFailed" };
}

function PageTitle({ screen }: { screen: ScreenName }) {
  const { t } = useI18n();
  const words = ({
    dashboard: ["navHome", "navHome"],
    campaigns: ["campaignsTitle", "campaignsLead"],
    creator: ["creatorTitle", "creatorLead"],
    agent: ["agentTitle", "agentLead"],
  } as Record<ScreenName, [MessageKey, MessageKey]>)[screen];
  return (
    <div className="pb-3">
      <h1 className="font-display text-5xl tracking-tight md:text-6xl">{t(words[0])}</h1>
      <p className="mt-3 text-muted-foreground">{t(words[1])}</p>
    </div>
  );
}

function Address({ value, children }: { value: string; children?: ReactNode }) {
  return <a className="break-all text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary" href={explorer("address", value)} target="_blank" rel="noreferrer">{children ?? value}</a>;
}

function Dashboard({ data, wallet, busy, run, signIn, children }: { data?: Snapshot; wallet?: Wallet; busy: boolean; run: Run; signIn: ReactNode; children: ReactNode }) {
  const { t, amount, lang } = useI18n();
  // Some public RPCs refuse the scan behind "waiting to join the fund"; hide the card instead of showing a dash.
  const stats = ([
    ["statTreasury", data?.treasury, "statTreasuryNote"],
    ["statReserved", data?.pool.reserved, "statReservedNote"],
    ["statPaid", data?.pool.totalPaid, "statPaidNote"],
    ["statPending", data?.pending, "statPendingNote"],
  ] as const).filter(([, value]) => !data || value !== null);
  const guard = (
    <button type="button" className={button} disabled={!data || busy} onClick={() => data && void run(async () => {
      await tryAuthorityWithdrawal(data);
      return { message: "guardWorks" };
    })}>{t("testGuard")}</button>
  );
  const tools: [MessageKey, MessageKey, ReactNode][] = [
    ["simulateTrades", "simulateHelp", <button key="simulate" type="button" className={primary} disabled={!data || !wallet || busy} onClick={() => data && wallet && void run(async () => {
      const result = await simulateTradesWithWallet(writer(wallet), wallet.publicKey, data.mint);
      return { message: "simulated", vars: { amount: amount(BigInt(result.generatedFees), data.decimals) }, tx: result.signature };
    })}>{t("simulateTrades")}</button>],
    ["sweep", "sweepHelp", <button key="sweep" type="button" className={button} disabled={!data || !wallet || busy} onClick={() => wallet && void run(async () => ({
      message: "swept", tx: await sweepFees(wallet),
    }))}>{t("sweep")}</button>],
    ["testGuard", "guardHelp", guard],
  ];
  return (
    <>
      <Trust guard={<a href="#try-fund" className={button + " inline-flex items-center"}>{t("tryFund")}</a>} />
      <section aria-labelledby="fund-title" className="mx-auto max-w-7xl space-y-6 px-5 py-14 md:py-20">
        <div>
          <h2 id="fund-title" className="font-display text-4xl md:text-5xl">{t("fundTitle")}</h2>
          <p className="mt-3 max-w-2xl text-muted-foreground">{t("fundLead")}</p>
        </div>
        {children}
        <div aria-label={t("statSummary")} className={`grid gap-4 sm:grid-cols-2 ${stats.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          {stats.map(([title, value, note], index) => (
            <article key={title} className={panel + (index === 0 ? " border-primary/40 bg-primary/5" : "")}>
              <h3 className="text-sm font-semibold normal-case tracking-wide text-muted-foreground">{t(title)}</h3>
              <p className={`mt-3 break-all font-mono tabular-nums text-3xl ${index === 0 ? "text-primary" : ""}`}>
                {!data ? <span aria-hidden className="inline-block h-8 w-28 rounded-sm bg-muted motion-safe:animate-pulse" /> : value == null ? "—" : amount(value, data.decimals)}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{data && value === null ? t("statUnavailable") : `${t("testShill")} · ${t(note)}`}</p>
            </article>
          ))}
        </div>
        <section id="try-fund" aria-labelledby="try-fund-title" className="scroll-mt-36 space-y-4 border-t border-border pt-6 md:scroll-mt-24">
          <div>
            <h3 id="try-fund-title" className="font-display text-2xl md:text-3xl">{t("tryFund")}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{t("tryFundLead")}</p>
          </div>
          {!wallet && data && (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-muted-foreground">{t("sweepHint")}</p>
              {signIn}
            </div>
          )}
          <ul className="grid gap-4 md:grid-cols-3">
            {tools.map(([title, help, control]) => (
              <li key={title} className={panel + " flex flex-col items-start gap-4"}>
                <p className="flex-1 text-sm text-muted-foreground">{t(help)}</p>
                {control}
              </li>
            ))}
          </ul>
        </section>
        {data && (
          <details className={panel + " py-2 sm:py-2"}>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold marker:text-primary">
              {t("addresses")}
            </summary>
            <dl className="mb-4 mt-3 grid gap-4 text-sm sm:grid-cols-[14rem_1fr]">
              <dt className="text-muted-foreground">{t("devMint")}</dt><dd><Address value={data.mint.toBase58()} /></dd>
              <dt className="text-muted-foreground">{t("devPool")}</dt><dd><Address value={data.address.toBase58()} /></dd>
              <dt className="text-muted-foreground">{t("treasuryAta")}</dt><dd><Address value={data.pool.treasury.toBase58()} /></dd>
              <dt className="text-muted-foreground">{t("verifier")}</dt><dd><Address value={data.pool.verifier.toBase58()} /></dd>
              <dt className="text-muted-foreground">{t("transferFee")}</dt><dd>{(data.fee.transferFeeBasisPoints / 100).toLocaleString(lang, { minimumFractionDigits: 2 })} % · {t("feeMax")} {amount(data.fee.maximumFee, data.decimals)} SHILL</dd>
              <dt className="text-muted-foreground">{t("feesSwept")}</dt><dd>{amount(data.pool.totalSwept, data.decimals)} SHILL</dd>
              <dt className="text-muted-foreground">{t("status")}</dt><dd>{t(data.pool.paused ? "paused" : "active")}</dd>
            </dl>
          </details>
        )}
      </section>
      <div className="border-t border-border"><Audiences /></div>
      <div className="border-t border-border"><Faq /></div>
    </>
  );
}

function Field({ label, name, type = "text", maxLength, inputMode, placeholder, defaultValue }: {
  label: string; name: string; type?: string; maxLength?: number; inputMode?: "decimal" | "numeric"; placeholder?: string; defaultValue?: string;
}) {
  return <label className="block text-sm font-semibold">{label}<input className={field} required name={name} type={type} maxLength={maxLength} inputMode={inputMode} placeholder={placeholder} defaultValue={defaultValue} /></label>;
}

/** Reads a creator access request (`?creator=&handle=`) shared by a creator. */
function accessRequest() {
  const query = new URLSearchParams(location.search);
  const creator = query.get("creator");
  if (!creator) return null;
  try {
    return { creator: new PublicKey(creator).toBase58(), handle: (query.get("handle") ?? "").slice(0, 32) };
  } catch {
    return null;
  }
}

function formAction(event: FormEvent<HTMLFormElement>, run: Run, execute: (form: FormData) => Promise<string>, message: MessageKey) {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  void run(async () => ({ message, tx: await execute(form) }));
}

function Campaigns({ data, wallet, isAuthority, busy, run, signIn }: { data: Snapshot; wallet?: Wallet; isAuthority: boolean; busy: boolean; run: Run; signIn: ReactNode }) {
  const { t, amount } = useI18n();
  const available = data.treasury - BigInt(data.pool.reserved.toString());
  const [request] = useState(accessRequest);
  return (
    <>
      {request && !isAuthority && (
        <div className={panel + " space-y-3 border-primary/60"}>
          <p>{t("accessRequestFrom", { who: request.handle || request.creator.slice(0, 8) + "…" })}</p>
          {!wallet ? signIn : <p className="text-sm text-muted-foreground">{t("wrongOrganizer")}</p>}
        </div>
      )}
      {isAuthority && wallet && (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.65fr_1fr]">
            <form className={panel + " space-y-4"} onSubmit={(event) => formAction(event, run, (form) => createCampaign(wallet, form, data.decimals), "reserved")}>
              <h2 className="font-display text-2xl">{t("createCampaign")}</h2>
              <p className="text-sm text-muted-foreground">{t("availableForCampaigns", { amount: amount(available, data.decimals) })}</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("fieldCode")} name="code" maxLength={16} placeholder="SHILL2026" />
                <Field label={t("fieldBudget")} name="budget" inputMode="decimal" />
                <Field label={t("fieldPayout")} name="payout" inputMode="decimal" />
                <Field label={t("fieldMax")} name="max" inputMode="numeric" />
                <Field label={t("fieldDeadline")} name="deadline" type="datetime-local" />
              </div>
              <button className={primary} disabled={busy || data.pool.paused}>{t("reserveBudget")}</button>
            </form>
            <form id="habilitar" className={panel + " space-y-4 scroll-mt-6" + (request ? " border-primary" : "")} onSubmit={(event) => formAction(event, run, (form) => vetCreator(wallet, form), "vetted")}>
              <h2 className="font-display text-2xl">{t("vetTitle")}</h2>
              {request && <p className="text-sm text-primary">{t("vetPrefilled")}</p>}
              <div className="grid gap-4">
                <Field label={t("fieldCreatorWallet")} name="wallet" maxLength={44} defaultValue={request?.creator} />
                <Field label={t("fieldHandle")} name="handle" maxLength={32} placeholder="@handle" defaultValue={request?.handle} />
              </div>
              <button className={button} disabled={busy}>{t("vetButton")}</button>
            </form>
          </div>
          <div className={panel + " flex flex-wrap items-center justify-between gap-3"}>
            <p>{t("status")}: <strong>{t(data.pool.paused ? "paused" : "active")}</strong></p>
            <button type="button" className={button} disabled={busy} onClick={() => void run(async () => ({
              message: data.pool.paused ? "resumedNotice" : "pausedNotice", tx: await setPaused(wallet, !data.pool.paused),
            }))}>{t(data.pool.paused ? "resumeButton" : "pauseButton")}</button>
          </div>
        </>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {!data.campaigns.length && <p className={panel}>{t("noCampaigns")}</p>}
        {data.campaigns.map((campaign) => (
          <CampaignCard key={campaign.publicKey.toBase58()} data={data} campaign={campaign}>
            <Link href={`/agent/?campaign=${campaign.publicKey.toBase58()}`} className={button + " inline-flex items-center"}>
              {t("campaignResults")}
            </Link>
            {isAuthority && wallet && campaign.account.status.open && (
              <button type="button" className={button} disabled={busy} onClick={() => void run(async () => ({
                message: "closedNotice", tx: await closeCampaign(wallet, campaign.publicKey),
              }))}>{t("closeCampaign")}</button>
            )}
          </CampaignCard>
        ))}
      </div>
    </>
  );
}

function acceptsPosts(campaign: Campaign, paused: boolean) {
  return !paused && Boolean(campaign.status.open) && campaign.deadline.toNumber() * 1000 > Date.now()
    && campaign.paidCount.lt(campaign.maxPosts)
    && campaign.paidAmount.add(campaign.payoutPerPost).lte(campaign.budget);
}

const campaignInstructions = (code: string): MessageKey => code === "SHILLDEMO" ? "demoInstructions" : "defaultInstructions";

function CampaignCard({ data, campaign, children }: { data: Snapshot; campaign: Row<Campaign>; children?: ReactNode }) {
  const { t, amount, date } = useI18n();
  const c = campaign.account;
  const ends = new Date(c.deadline.toNumber() * 1000);
  const open = acceptsPosts(c, data.pool.paused);
  const phase: MessageKey = c.status.closed ? "phaseClosed" : ends.getTime() <= Date.now() ? "phaseExpired" :
    data.pool.paused ? "phasePaused" : open ? "phaseOpen" : "phaseFull";
  const unit = (value: typeof c.budget | bigint) => amount(value, data.decimals) + " SHILL";
  return (
    <article className={panel + " space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-3xl">{c.code}</h2>
        <span className="rounded-sm border border-border px-2 py-1 text-sm">{t(phase)}</span>
      </div>
      <div>
        <p className="font-mono text-2xl text-primary tabular-nums">{unit(netAmount(c.payoutPerPost, data.fee))} {t("testSuffix")}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t("payoutNote")}</p>
      </div>
      <p>{t(campaignInstructions(c.code))} {t("bothCodes")}</p>
      <p className="text-sm text-muted-foreground">{t("submitBefore")} <time dateTime={ends.toISOString()}>{date(ends)}</time></p>
      {open && <Link href={`/creator/?campaign=${campaign.publicKey.toBase58()}`} className={primary + " inline-flex items-center"}>{t("participate")}</Link>}
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">{t("budgetDetails")}</summary>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          <div><dt>{t("budget")}</dt><dd className="font-mono tabular-nums">{unit(c.budget)}</dd></div>
          <div><dt>{t("grossPayout")}</dt><dd className="font-mono tabular-nums">{unit(c.payoutPerPost)}</dd></div>
          <div><dt>{t("paidPosts")}</dt><dd className="font-mono tabular-nums">{c.paidCount.toString()} {t("of")} {c.maxPosts.toString()}</dd></div>
        </dl>
        <p className="mt-3"><Address value={campaign.publicKey.toBase58()}>{t("campaignOnChain")}</Address></p>
      </details>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </article>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useI18n();
  const [feedback, setFeedback] = useState<MessageKey>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("copied");
    } catch {
      setFeedback("copyManually");
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={button} onClick={() => void copy()}>{label}</button>
      <span role="status" className="text-sm text-muted-foreground">{feedback && t(feedback)}</span>
    </div>
  );
}

function Steps({ items }: { items: { title: MessageKey; description: MessageKey; done: boolean }[] }) {
  const { t } = useI18n();
  const current = items.findIndex((item) => !item.done);
  return (
    <ol aria-label={t("progress")} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item, index) => {
        const state = item.done ? "done" : index === current ? "current" : "todo";
        return (
          <li key={item.title} aria-current={state === "current" ? "step" : undefined}
            className={`rounded-sm border p-4 ${state === "current" ? "border-primary bg-primary/5" : "border-border"} ${state === "todo" ? "opacity-60" : ""}`}>
            <p className={`font-mono text-xs uppercase ${state === "done" ? "text-success" : state === "current" ? "text-primary" : "text-muted-foreground"}`}>
              {state === "done" ? t("done") : t("step", { n: index + 1 })}
            </p>
            <h3 className="mt-1 text-base font-bold normal-case">{t(item.title)}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t(item.description)}</p>
          </li>
        );
      })}
    </ol>
  );
}

function AccessRequest({ wallet }: { wallet: Wallet }) {
  const { t } = useI18n();
  const [handle, setHandle] = useState("");
  const clean = handle.trim();
  const address = wallet.publicKey.toBase58();
  return (
    <div className="space-y-3">
      <p>{t("accessBody")}</p>
      <label className="block text-sm font-semibold">{t("yourHandle")}
        <input className={field} value={handle} maxLength={32} placeholder="@handle" autoComplete="nickname"
          onChange={(event) => setHandle(event.target.value)} />
      </label>
      {clean ? <CopyButton key={clean} value={accessRequestLink(wallet.publicKey, clean)} label={t("copyRequest")} />
        : <p className="text-sm text-muted-foreground">{t("requestHint")}</p>}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">{t("sendAddressInstead")}</summary>
        <p className="mt-2 break-all font-mono">{address}</p>
        <div className="mt-2"><CopyButton key={address} value={address} label={t("copyAddress")} /></div>
      </details>
      <p className="text-sm text-muted-foreground">{t("autoAdvance")}</p>
    </div>
  );
}

function TestSol({ wallet, busy, run }: { wallet: Wallet; busy: boolean; run: Run }) {
  const { t } = useI18n();
  const address = wallet.publicKey.toBase58();
  return (
    <div className="space-y-3">
      <p>{t("solBody")}</p>
      {canAirdrop ? (
        <button type="button" className={primary} disabled={busy} onClick={() => void run(async () => ({
          message: "toppedUp", tx: await requestTestSol(wallet.publicKey),
        }))}>{t(busy ? "toppingUp" : "topUp")}</button>
      ) : (
        <ol className="list-decimal space-y-3 pl-5 text-sm">
          <li><CopyButton value={address} label={t("copyAddress")} /></li>
          <li><a href="https://faucet.solana.com/" target="_blank" rel="noreferrer" className={primary + " inline-flex items-center"}>{t("openFaucet")}</a></li>
          <li>{t("faucetReturn")}</li>
        </ol>
      )}
    </div>
  );
}

function urlProblem(value: string): MessageKey | undefined {
  if (!value.trim()) return undefined;
  try {
    postUrl(value);
    return undefined;
  } catch (reason) {
    let parsed: URL;
    try {
      parsed = new URL(value.trim());
    } catch {
      return "urlNeedsFull";
    }
    if (parsed.protocol !== "https:") return "urlNeedsHttps";
    if (reason instanceof Error && /specific|200/.test(reason.message)) return "urlNeedsPost";
    return "urlUnsupported";
  }
}

function PostUrlField() {
  const { t } = useI18n();
  const [hint, setHint] = useState<MessageKey>();
  return (
    <label className="block text-sm font-semibold">{t("postLink")}
      <input className={field + (hint ? " border-destructive" : "")} required name="url" type="url" maxLength={200} placeholder="https://dev.to/..."
        aria-invalid={hint ? true : undefined} aria-describedby={hint ? "url-hint" : undefined}
        onBlur={(event) => setHint(urlProblem(event.currentTarget.value))}
        onInput={(event) => { if (hint) setHint(urlProblem(event.currentTarget.value)); }} />
      {hint && <span id="url-hint" role="alert" className="mt-2 block text-sm font-normal text-destructive">{t(hint)}</span>}
    </label>
  );
}

function Creator({ data, wallet, busy, run, signIn }: { data: Snapshot; wallet?: Wallet; busy: boolean; run: Run; signIn: ReactNode }) {
  const { t, amount } = useI18n();
  const [selected, setSelected] = useState(() => new URLSearchParams(location.search).get("campaign") ?? "");
  const submitted = new Set(data.submissions.map((row) => row.account.campaign.toBase58()));
  const open = data.campaigns.filter(({ publicKey, account }) => acceptsPosts(account, data.pool.paused)
    && !submitted.has(publicKey.toBase58()));
  const campaign = open.find((row) => row.publicKey.toBase58() === selected) ?? open[0];
  const address = wallet?.publicKey.toBase58();
  const code = address ? walletCode(address) : undefined;
  const codes = campaign && code ? t("codesText", { campaign: campaign.account.code, code }) : undefined;
  // A sponsor pays the network fee and rent, so the creator never needs SOL.
  const walletFunded = data.lamports !== null && data.lamports >= submitLamports;
  const funded = data.sponsored || data.lamports === null || walletFunded;
  const ready = !!wallet && data.vetted && funded;
  const steps: { title: MessageKey; description: MessageKey; done: boolean }[] = [
    { title: "stepConnect", description: "stepConnectBody", done: !!wallet },
    { title: "stepAccess", description: "stepAccessBody", done: !!wallet && data.vetted },
    ...(data.sponsored ? [] : [{ title: "stepSol" as const, description: "stepSolBody" as const, done: ready }]),
    { title: "stepPost", description: data.sponsored ? "stepPostGasless" : "stepPostBody", done: ready && data.submissions.length > 0 },
  ];

  return (
    <>
      <section aria-label={t("stepsLabel")} className={panel + " space-y-5"}>
        <Steps items={steps} />
        {!wallet && <div className="space-y-3"><p>{t("connectPrompt")}</p>{signIn}</div>}
        {wallet && !data.vetted && <AccessRequest wallet={wallet} />}
        {wallet && data.vetted && !funded && <TestSol wallet={wallet} busy={busy} run={run} />}
      </section>
      <section className={panel + " space-y-4"}>
        <h2 className="font-display text-2xl">{t("preparePost")}</h2>
        <form className="space-y-4" onSubmit={(event) => {
          event.preventDefault();
          if (!wallet || !ready) return;
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          const payWithWallet = submitter?.getAttribute("value") === "wallet";
          formAction(event, run, (form) => submitPost(wallet, form, payWithWallet), "submitted");
        }}>
          <label className="block text-sm font-semibold">{t("campaign")}
            <select className={field} name="campaign" required disabled={!open.length}
              value={campaign?.publicKey.toBase58() ?? ""} onChange={(event) => setSelected(event.target.value)}>
              {!open.length && <option value="">{t("noOpenCampaigns")}</option>}
              {open.map(({ publicKey, account }) => <option key={publicKey.toBase58()} value={publicKey.toBase58()}>{account.code}</option>)}
            </select>
          </label>
          {campaign && (
            <div className="space-y-2 rounded-sm border border-border bg-background p-4">
              <p><span className="font-mono font-semibold tabular-nums">{amount(netAmount(campaign.account.payoutPerPost, data.fee), data.decimals)} {t("testShill")}</span> {t("ifApproved")}</p>
              <p className="text-sm">{t(campaignInstructions(campaign.account.code))}</p>
              <p className="text-sm">{t("campaignCode")} <code className="text-primary">{campaign.account.code}</code></p>
              {code ? <p className="text-sm">{t("myCode")} <code className="text-primary">{code}</code></p>
                : <p className="text-sm text-muted-foreground">{t("codeAfterConnect")}</p>}
              {codes && <CopyButton key={codes} value={codes} label={t("copyCodes")} />}
              <p className="text-sm text-muted-foreground">{t("supportedSites")}</p>
            </div>
          )}
          {ready && campaign && (
            <>
              <PostUrlField />
              <p className="text-sm text-muted-foreground">{t("confirmHint")}{data.sponsored && <> {t("gaslessHint")}</>}</p>
              <div className="flex flex-wrap gap-3">
                <button type="submit" className={primary} disabled={busy}>{t(busy ? "submitting" : "submit")}</button>
                {data.sponsored && walletFunded && (
                  <button type="submit" value="wallet" className={button} disabled={busy}>{t("submitWithSol")}</button>
                )}
              </div>
            </>
          )}
          {wallet && !ready && campaign && <p className="text-sm text-muted-foreground">{t("completeSteps")}</p>}
        </form>
      </section>
      {wallet && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">{t("myPosts")}</h2>
          {!data.submissions.length && <p className="text-muted-foreground">{t("noPosts")}</p>}
          {data.submissions.some((row) => row.account.status.pending) && <p className="text-sm text-muted-foreground">{t("pendingRefresh")}</p>}
          {data.submissions.map((row) => <Review key={row.publicKey.toBase58()} row={row} data={data} />)}
        </section>
      )}
    </>
  );
}

function AgentLog({ data }: { data: Snapshot }) {
  const { t } = useI18n();
  const [campaignFilter, setCampaignFilter] = useState(() => new URLSearchParams(location.search).get("campaign") ?? "");
  const selectedCampaign = data.campaigns.find(({ publicKey }) => publicKey.toBase58() === campaignFilter);
  const submissions = selectedCampaign
    ? data.submissions.filter(({ account }) => account.campaign.equals(selectedCampaign.publicKey))
    : data.submissions;
  function filterCampaign(value: string) {
    setCampaignFilter(value);
    const url = new URL(location.href);
    if (value) url.searchParams.set("campaign", value);
    else url.searchParams.delete("campaign");
    window.history.replaceState(null, "", url);
  }
  return (
    <section className="space-y-3">
      <label className="block max-w-sm text-sm font-semibold">{t("filterCampaign")}
        <select className={field} value={selectedCampaign?.publicKey.toBase58() ?? ""} onChange={(event) => filterCampaign(event.target.value)}>
          <option value="">{t("allCampaigns")}</option>
          {data.campaigns.map(({ publicKey, account }) => (
            <option key={publicKey.toBase58()} value={publicKey.toBase58()}>{account.code}</option>
          ))}
        </select>
      </label>
      {!submissions.length && (
        <div className={panel + " space-y-4"}>
          <p>{selectedCampaign ? t("noCampaignReviews") : t("noReviews")}</p>
          {!selectedCampaign && <Link href="/creator/" className={primary + " inline-flex items-center"}>{t("beFirst")}</Link>}
        </div>
      )}
      {submissions.map((row) => <Review key={row.publicKey.toBase58()} row={row} data={data} />)}
    </section>
  );
}

const reasons: Record<number, MessageKey> = {
  1: "reason1", 2: "reason2", 3: "reason3", 4: "reason4", 5: "reason5", 6: "reason6", 7: "reason7",
};

function Mark({ ok }: { ok: boolean }) {
  return <span aria-hidden className={ok ? "text-success" : "text-destructive"}>{ok ? "✓" : "✗"}</span>;
}

const monitorText: Record<MonitorCheck["status"], MessageKey> = {
  same: "monitorSame", new: "monitorNew", changed: "monitorChanged", removed: "monitorRemoved", error: "monitorError",
};

function Review({ row, data }: { row: Row<Submission>; data: Snapshot }) {
  const { t, lang, date, amount } = useI18n();
  const entry = row.account;
  const campaign = data.campaigns.find(({ publicKey }) => publicKey.equals(entry.campaign))?.account;
  const [tx, setTx] = useState<string | null>(null);
  const [view, setView] = useState<EvidenceView | "error">();
  const [evidenceAttempt, setEvidenceAttempt] = useState(0);
  const publicKey = row.publicKey;
  const key = publicKey.toBase58();
  const reviewed = !entry.status.pending;
  const onChainHash = entry.evidenceHash;
  useEffect(() => {
    if (!reviewed) return;
    let active = true;
    const submission = new PublicKey(key);
    void attestTransaction(submission).then((signature) => { if (active) setTx(signature); }).catch(() => {});
    return () => { active = false; };
    // The on-chain hash never changes after review, so the submission key identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewed, key]);
  useEffect(() => {
    if (!reviewed) return;
    let active = true;
    const submission = new PublicKey(key);
    void verifiedEvidence(submission, onChainHash).then((value) => { if (active) setView(value); })
      .catch(() => { if (active) setView("error"); });
    return () => { active = false; };
    // The on-chain hash never changes after review, so the submission key identifies the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewed, key, evidenceAttempt]);
  const status: MessageKey = entry.status.paid ? "statusPaid" : entry.status.rejected ? "statusRejected" : "statusPending";
  const statusTone = entry.status.paid ? "border-success/40 bg-success/10 text-success"
    : entry.status.rejected ? "border-destructive/40 bg-destructive/10 text-destructive"
      : "border-primary/40 bg-primary/10 text-primary";
  const statusMark = entry.status.paid ? "✓" : entry.status.rejected ? "×" : "…";
  const record = view && view !== "error" ? view.record : null;
  const decision = record?.decision;
  const aiReason = decision?.judge === "ai" ? (lang === "es" ? decision.reasonEs ?? decision.reason : decision.reason) : null;
  const reason = entry.status.rejected && !aiReason ? reasons[entry.reasonCode] ?? "reasonOther" : null;
  const rejectionReason = aiReason ?? (reason ? t(reason) : t("reasonOther"));
  const checks = record?.evidence.checks;
  const lastCheck = record?.monitoring.at(-1);
  const link = evidenceUrl(publicKey);
  let postHref: string | null = null;
  try {
    postHref = postUrl(entry.url).href;
  } catch {
    // Keep malformed on-chain URLs as text instead of rendering them as links.
  }
  const checkItems = checks ? [
    { label: t("checkCampaignCode"), value: record?.campaignCode ?? campaign?.code ?? "—", ok: checks.campaignCode, result: checks.campaignCode ? t("checkFound") : t("checkMissing") },
    { label: t("checkWalletCode"), value: walletCode(entry.creator.toBase58()), ok: checks.walletCode, result: checks.walletCode ? t("checkFound") : t("checkMissing") },
    { label: t("checkAuthor"), value: checks.authorHandle ?? t("checkAuthorNone"), ok: checks.authorMatches, result: checks.authorMatches ? t("checkAuthorMatches") : t("checkAuthorMismatch") },
  ] : [];
  return (
    <article aria-labelledby={`review-${key}`} className={`${panel} space-y-4 border-l-4 ${
      entry.status.paid ? "border-l-success" : entry.status.rejected ? "border-l-destructive" : "border-l-primary"
    }`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">{t("campaign")}</p>
          <h3 id={`review-${key}`} className="font-display text-2xl">{campaign?.code ?? t("campaign")}</h3>
        </div>
        <span role="status" className={`inline-flex min-h-10 items-center gap-2 rounded-sm border px-3 text-sm font-bold ${statusTone}`}>
          <span aria-hidden="true">{statusMark}</span>{t(status)}
        </span>
      </header>
      <div className="rounded-sm border border-border bg-background p-3">
        <p className="font-mono text-xs uppercase tracking-wide text-muted-foreground">{t("postLink")}</p>
        {postHref ? (
          <a href={postHref} target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 max-w-full items-center gap-2 break-all text-sm font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary">
            {entry.url}<span aria-hidden="true">↗</span>
          </a>
        ) : <p className="mt-1 break-all text-sm">{entry.url}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <p className="text-muted-foreground">{t("account")} <Address value={entry.creator.toBase58()}>{entry.creator.toBase58().slice(0, 8)}…</Address></p>
        {reviewed && <p className="text-muted-foreground">{t("reviewedAt", { date: date(new Date(entry.reviewedAt.toNumber() * 1000)) })}</p>}
      </div>
      <section className={`space-y-1 rounded-sm border p-4 ${
        entry.status.paid ? "border-success/30 bg-success/5" : entry.status.rejected ? "border-destructive/30 bg-destructive/5" : "border-primary/30 bg-primary/5"
      }`} aria-label={t("reviewOutcome")}>
        <h4 className="text-sm font-bold">{t("reviewOutcome")}</h4>
        <p className="text-sm leading-relaxed">
          {entry.status.paid ? t("reviewPaidSummary") : entry.status.rejected
            ? <><span className="font-semibold">{t("reviewReason")}:</span> {rejectionReason}</>
            : t("reviewPendingSummary")}
        </p>
        {entry.status.rejected && <p className="text-sm text-muted-foreground">{t("reviewNextStep")}</p>}
        {entry.status.paid && aiReason && <p className="text-sm"><span className="font-semibold">{t("agentReason")}:</span> {aiReason}</p>}
        {entry.status.paid && campaign && (
          <p className="pt-1 font-mono text-sm font-semibold tabular-nums text-success">
            {t("reviewPayout", { amount: amount(netAmount(campaign.payoutPerPost, data.fee), data.decimals) })}
          </p>
        )}
      </section>
      {checkItems.length > 0 && (
        <section className="space-y-2" aria-label={t("reviewChecks")}>
          <h4 className="text-sm font-bold">{t("reviewChecks")}</h4>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {checkItems.map((item) => (
              <li key={item.label} className={`rounded-sm border p-3 ${item.ok ? "border-success/30 bg-success/5" : "border-destructive/40 bg-destructive/5"}`}>
                <div className="flex items-start gap-2">
                  <Mark ok={item.ok} />
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs text-muted-foreground">{item.label}</p>
                    <p className="break-words font-mono text-sm">{item.value}</p>
                    <p className={`text-xs font-semibold ${item.ok ? "text-success" : "text-destructive"}`}>{item.result}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {reviewed && (
        <section className="space-y-2 rounded-sm border border-border p-4" aria-label={t("proofStatus")} aria-busy={!view}>
          <h4 className="text-sm font-bold">{t("proofStatus")}</h4>
          {!view && <p role="status" className="text-sm text-muted-foreground">{t("evidenceLoading")}</p>}
          {view === "error" && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-destructive">{t("evidenceLoadFailed")}</p>
              <button type="button" className={button} onClick={() => {
                setView(undefined);
                setEvidenceAttempt((attempt) => attempt + 1);
              }}>{t("retryProof")}</button>
            </div>
          )}
          {view && view !== "error" && (
            <p className="text-sm" role="status">
              {view.verified === null ? <span className="text-muted-foreground">{t("evidenceMissing")}</span>
                : view.verified ? <><Mark ok /> {t(record?.evidence.markdown ? "evidenceVerified" : "evidenceEmpty")}</>
                  : <><Mark ok={false} /> {t("evidenceMismatch")}</>}
            </p>
          )}
        </section>
      )}
      {entry.status.paid && record && (
        <p className="text-sm">
          <span className="font-semibold">{t("monitorLabel")}:</span>{" "}
          {lastCheck ? <>
            <Mark ok={lastCheck.status === "same" || lastCheck.status === "new"} /> {t(monitorText[lastCheck.status])}
            {lastCheck.codesPresent === false && <> · {t("monitorCodesGone")}</>}
            <span className="text-muted-foreground"> · {t("monitorChecked", { date: date(new Date(lastCheck.checkedAt)) })}</span>
          </> : <span className="text-muted-foreground">{t("monitorPending")}</span>}
        </p>
      )}
      {record?.evidence.markdown && (
        <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-sm border border-border px-3 font-semibold hover:border-primary focus-visible:border-primary">
            {t("evidenceDetails")}<span aria-hidden="true">⌄</span>
          </summary>
          <dl className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr]">
            {record.evidence.topic && <><dt className="text-muted-foreground">{t("evidenceTopic")}</dt><dd>{record.evidence.topic}</dd></>}
            {decision?.model && <><dt className="text-muted-foreground">{t("evidenceModel")}</dt><dd className="font-mono">{decision.model}</dd></>}
            <dt className="text-muted-foreground">{t("evidenceScrape")}</dt><dd className="break-all font-mono">{record.evidence.scrapeId}</dd>
            <dt className="text-muted-foreground">{t("evidenceFingerprint")}</dt><dd className="break-all font-mono">{record.evidenceHash}</dd>
          </dl>
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-sm border border-border bg-background p-3 text-xs">{record.evidence.markdown.slice(0, 2000)}{record.evidence.markdown.length > 2000 ? "\n…" : ""}</pre>
        </details>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border pt-3 text-sm">
        <Address value={key}>{t("recordOnChain")}</Address>
        {tx && <a href={explorer("tx", tx)} target="_blank" rel="noreferrer" className="text-primary underline">{t("receipt")}</a>}
        {record && link && <a href={link} target="_blank" rel="noreferrer" className="text-primary underline">{t("evidenceJson")}</a>}
      </div>
    </article>
  );
}
