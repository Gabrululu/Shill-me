import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import type { ShillMe } from "../../shared/shill_me-idl.ts";
import {
  TOKEN_2022_PROGRAM_ID, calculateFee, createTransferCheckedInstruction, getAccount, getEpochFee,
  getMint, getTransferFeeAmount, getTransferFeeConfig, unpackAccount,
} from "@solana/spl-token";
import type { TransferFee } from "@solana/spl-token";
import { Connection, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { campaignAddress, creatorAddress, poolAddress, submissionAddress, tokenAddress, urlAddress } from "../../shared/addresses.ts";
import { postUrl } from "../../shared/posts.ts";
import { evidencePreimage } from "../../shared/evidence.ts";
import type { EvidenceRecord } from "../../shared/evidence.ts";
import { sponsoredSubmitTransaction } from "../../shared/sponsor.ts";
import type { SponsorInfo } from "../../shared/sponsor.ts";
import type { MessageKey } from "./messages";
import idl from "../../shared/shill_me.json";

/** A user-facing failure; `key` names a translated message in `messages.ts`. */
export class AppError extends Error {
  constructor(readonly key: MessageKey, readonly vars: Record<string, string | number> = {}) {
    super(key);
  }
}

export const endpoint = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
/** Public devnet demo mint, used when neither the URL nor the build selects one. */
export const demoMint = "6L9qwr4msYreMh4QL9RmKiACRGhWTwa4XXvfu9KThivW";
const isDevnetEndpoint = /devnet/i.test(endpoint);
function mintSelection() {
  if (typeof window !== "undefined") {
    const query = new URLSearchParams(location.search).get("mint");
    if (query) {
      localStorage.setItem("shill-me-mint", query);
      return query;
    }
    return localStorage.getItem("shill-me-mint") || process.env.NEXT_PUBLIC_MINT || (isDevnetEndpoint ? demoMint : "");
  }
  return process.env.NEXT_PUBLIC_MINT || (isDevnetEndpoint ? demoMint : "");
}

export const configuredMint = mintSelection();

export function selectMint(raw: string) {
  const mint = new PublicKey(raw.trim()).toBase58();
  const url = new URL(location.href);
  url.searchParams.set("mint", mint);
  location.assign(url);
}
export const programId = new PublicKey(idl.address);
export const connection = new Connection(endpoint, "confirmed");
const tokenProgram = TOKEN_2022_PROGRAM_ID;
const reader = new Program<ShillMe>(idl as unknown as ShillMe, { connection });

export type Wallet = AnchorProvider["wallet"];
export type Pool = {
  authority: PublicKey; mint: PublicKey; treasury: PublicKey; verifier: PublicKey;
  reserved: BN; totalSwept: BN; totalPaid: BN; paused: boolean;
};
export type Campaign = {
  pool: PublicKey; id: BN; code: string; budget: BN; payoutPerPost: BN;
  maxPosts: BN; paidCount: BN; paidAmount: BN; deadline: BN; status: { open?: object; closed?: object };
};
export type Submission = {
  creator: PublicKey; campaign: PublicKey; url: string; status: { pending?: object; paid?: object; rejected?: object };
  evidenceHash: number[]; reasonCode: number; reviewedAt: BN;
};
export type Row<T> = { publicKey: PublicKey; account: T };
export type Snapshot = {
  pool: Pool; address: PublicKey; mint: PublicKey; treasury: bigint;
  decimals: number; fee: TransferFee; pending: bigint | null;
  campaigns: Row<Campaign>[]; submissions: Row<Submission>[]; vetted: boolean;
  /** SOL balance of the connected creator in lamports, loaded on the creator screen only. */
  lamports: number | null;
  /** True when a sponsor service will pay the network fee and rent for this creator's submission. */
  sponsored: boolean;
};

export const explorer = (kind: "address" | "tx", id: string) =>
  `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;

export function writer(wallet: Wallet) {
  return new Program<ShillMe>(idl as unknown as ShillMe, new AnchorProvider(connection, wallet, { commitment: "confirmed", preflightCommitment: "confirmed" }));
}

function scope() {
  if (!configuredMint) throw new AppError("noMint");
  const mint = new PublicKey(configuredMint);
  const pool = poolAddress(programId, mint);
  return { mint, pool, treasury: tokenAddress(mint, pool), tokenProgram };
}

async function feeSources(mint: PublicKey, treasury: PublicKey) {
  const accounts = await connection.getProgramAccounts(tokenProgram, { filters: [{ memcmp: { offset: 0, bytes: mint.toBase58() } }] });
  const sources = [];
  for (const { pubkey, account } of accounts) {
    if (pubkey.equals(treasury) || account.data.length < 166) continue;
    const token = unpackAccount(pubkey, account, tokenProgram);
    const amount = getTransferFeeAmount(token)?.withheldAmount ?? 0n;
    if (amount > 0n) sources.push({ pubkey, amount });
  }
  return sources;
}

export async function snapshot(screen: string, wallet: PublicKey | null): Promise<Snapshot> {
  const { mint, pool: address, treasury } = scope();
  const [pool, mintState, token, epochInfo, campaigns, vetted, lamports, sponsor] = await Promise.all([
    reader.account.pool.fetch(address) as Promise<Pool>,
    getMint(connection, mint, "confirmed", tokenProgram),
    getAccount(connection, treasury, "confirmed", tokenProgram),
    connection.getEpochInfo("confirmed"),
    screen === "dashboard" ? Promise.resolve([]) : reader.account.campaign.all([{
      memcmp: { offset: 8, bytes: address.toBase58() },
    }]) as Promise<Row<Campaign>[]>,
    screen === "creator" && wallet
      ? reader.account.creatorEntry.fetchNullable(creatorAddress(programId, address, wallet))
      : Promise.resolve(null),
    screen === "creator" && wallet ? connection.getBalance(wallet, "confirmed") : Promise.resolve(null),
    screen === "creator" ? sponsorInfo() : Promise.resolve(null),
  ]);
  const config = getTransferFeeConfig(mintState);
  if (!config) throw new Error("Invalid Shill me mint.");
  let pending: bigint | null = null;
  if (screen === "dashboard") {
    try {
      pending = (await feeSources(mint, treasury)).reduce((sum, row) => sum + row.amount, config.withheldAmount);
    } catch {
      // Some public RPC endpoints restrict Token-2022 program account scans.
    }
  }
  let submissions: Row<Submission>[] = [];
  if (screen === "creator" && wallet) {
    const all = await reader.account.submission.all([{ memcmp: { offset: 41, bytes: wallet.toBase58() } }]) as Row<Submission>[];
    const keys = new Set(campaigns.map((row) => row.publicKey.toBase58()));
    submissions = all.filter((row) => keys.has(row.account.campaign.toBase58()));
  } else if (screen === "agent") {
    const all = await Promise.all(campaigns.map((campaign) => reader.account.submission.all([{
      memcmp: { offset: 9, bytes: campaign.publicKey.toBase58() },
    }]) as Promise<Row<Submission>[]>));
    submissions = all.flat().filter(({ account }) => !account.status.pending);
  }
  campaigns.sort((left, right) => right.account.id.cmp(left.account.id));
  submissions.sort((left, right) => right.account.reviewedAt.cmp(left.account.reviewedAt));
  return { pool, address, mint, treasury: token.amount, decimals: mintState.decimals,
    fee: getEpochFee(config, BigInt(epochInfo.epoch)), pending, campaigns, submissions, vetted: vetted?.active === true, lamports, sponsored: sponsor !== null };
}

export function tokenAmount(input: string, decimals: number) {
  const amount = input.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(amount)) throw new AppError("amountInvalid");
  const [whole, fraction = ""] = amount.split(".");
  if (fraction.length > decimals) throw new AppError("amountDecimals", { decimals });
  const value = BigInt(whole + fraction.padEnd(decimals, "0"));
  if (value <= 0n || value > (1n << 64n) - 1n) throw new AppError("amountRange");
  return new BN(value.toString());
}

export function netAmount(gross: BN, fee: TransferFee) {
  const amount = BigInt(gross.toString());
  return amount - calculateFee(fee, amount);
}

export async function createCampaign(wallet: Wallet, form: FormData, decimals: number) {
  const { pool, ...rest } = scope();
  const id = BigInt(Date.now());
  const max = String(form.get("max"));
  const end = Math.floor(new Date(String(form.get("deadline"))).getTime() / 1000);
  if (!/^\d{1,9}$/.test(max) || Number(max) === 0) throw new AppError("maxPostsInvalid");
  if (!Number.isFinite(end) || end <= Date.now() / 1000) throw new AppError("deadlinePast");
  const code = String(form.get("code")).trim();
  if (!/^[A-Za-z0-9_-]{1,16}$/.test(code)) throw new AppError("codeInvalid");
  return writer(wallet).methods.createCampaign(
    new BN(id.toString()), code, tokenAmount(String(form.get("budget")), decimals),
    tokenAmount(String(form.get("payout")), decimals), new BN(max), new BN(end),
  ).accountsStrict({
    ...rest, pool, authority: wallet.publicKey, systemProgram: SystemProgram.programId,
    campaign: campaignAddress(programId, pool, id),
  }).rpc();
}

export function closeCampaign(wallet: Wallet, campaign: PublicKey) {
  return writer(wallet).methods.closeCampaign().accountsStrict({
    pool: scope().pool, authority: wallet.publicKey, campaign,
  }).rpc();
}

export function vetCreator(wallet: Wallet, form: FormData) {
  const { pool } = scope();
  const creator = new PublicKey(String(form.get("wallet")).trim());
  const handle = String(form.get("handle")).trim();
  return writer(wallet).methods.vetCreator(creator, handle).accountsStrict({
    pool, authority: wallet.publicKey, creatorEntry: creatorAddress(programId, pool, creator),
    systemProgram: SystemProgram.programId,
  }).rpc();
}

export function setPaused(wallet: Wallet, paused: boolean) {
  return writer(wallet).methods.pause(paused).accountsStrict({ pool: scope().pool, authority: wallet.publicKey }).rpc();
}

export const sponsorUrl = process.env.NEXT_PUBLIC_SPONSOR_URL?.trim() ?? "";
let sponsorCache: Promise<SponsorInfo | null> | undefined;

/** Fetches the sponsor's fee payer once; null when no sponsor is configured or reachable. */
export function sponsorInfo() {
  if (!sponsorUrl) return Promise.resolve(null);
  sponsorCache ??= fetch(sponsorUrl).then(async (response) => {
    const info = await response.json() as SponsorInfo;
    new PublicKey(info.feePayer);
    if (!response.ok || !Number.isSafeInteger(info.rentLamports)) throw new Error("bad sponsor");
    return info;
  }).catch(() => {
    sponsorCache = undefined;
    return null;
  });
  return sponsorCache;
}

const sponsorErrors: Record<string, MessageKey> = {
  already_submitted: "alreadySubmitted", creator_not_vetted: "notVetted", rate_limited: "sponsorBusy",
  unexpected_instructions: "sponsoredTransactionChanged", transaction_mismatch: "sponsoredTransactionChanged",
  invalid_url: "urlInvalid", simulation_failed: "submitFailed", transaction_failed: "submitFailed",
};

function base64(bytes: Uint8Array) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

async function sponsoredSubmit(wallet: Wallet, info: SponsorInfo, campaign: PublicKey, url: string, hash: Uint8Array) {
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const tx = await sponsoredSubmitTransaction(writer(wallet), {
    sponsor: new PublicKey(info.feePayer), creator: wallet.publicKey, pool: scope().pool, campaign,
    url, urlHash: Array.from(hash), rentLamports: info.rentLamports, blockhash,
  });
  // Keep the legacy wire format while preserving the compiled message that the wallet signs.
  const unsigned = new VersionedTransaction(tx.compileMessage());
  const expectedMessage = Uint8Array.from(unsigned.message.serialize());
  const expectedPrograms = tx.instructions.map(({ programId }) => programId.toBase58());
  const signed = await wallet.signTransaction(unsigned);
  const signedMessage = signed.message.serialize();
  if (signedMessage.length !== expectedMessage.length || signedMessage.some((byte, index) => byte !== expectedMessage[index])) {
    console.warn("Sponsored submission changed by wallet", {
      expectedPrograms,
      signedPrograms: signed.message.compiledInstructions.map(
        ({ programIdIndex }) => signed.message.staticAccountKeys[programIdIndex]?.toBase58(),
      ),
      blockhashChanged: blockhash !== signed.message.recentBlockhash,
    });
    throw new AppError("sponsoredWalletChanged");
  }
  const response = await fetch(sponsorUrl, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ transaction: base64(signed.serialize()) }),
  }).catch(() => { throw new AppError("sponsorUnavailable"); });
  const result = await response.json().catch(() => ({})) as { signature?: string; error?: string };
  if (!response.ok || !result.signature) throw new AppError(sponsorErrors[result.error ?? ""] ?? "sponsorUnavailable");
  return result.signature;
}

export async function submitPost(wallet: Wallet, form: FormData, payWithWallet = false) {
  const { pool } = scope();
  const campaign = new PublicKey(String(form.get("campaign")));
  const url = postUrl(String(form.get("url"))).href;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(new TextEncoder().encode(url))));
  const sponsor = payWithWallet ? null : await sponsorInfo();
  if (sponsor) return sponsoredSubmit(wallet, sponsor, campaign, url, hash);
  const submission = submissionAddress(programId, campaign, wallet.publicKey);
  if (await reader.account.submission.fetchNullable(submission)) throw new AppError("alreadySubmitted");
  return writer(wallet).methods.submitPost(url, Array.from(hash)).accountsStrict({
    pool, campaign, creator: wallet.publicKey,
    creatorEntry: creatorAddress(programId, pool, wallet.publicKey),
    submission,
    urlClaim: urlAddress(programId, campaign, hash), systemProgram: SystemProgram.programId,
  }).rpc();
}

export async function sweepFees(wallet: Wallet) {
  const { mint, treasury, ...rest } = scope();
  const accounts = (await feeSources(mint, treasury).catch(() => [])).slice(0, 16);
  return writer(wallet).methods.sweepFees().accountsStrict({ mint, treasury, ...rest })
    .remainingAccounts(accounts.map(({ pubkey }) => ({ pubkey, isSigner: false, isWritable: true }))).rpc();
}

export async function tryAuthorityWithdrawal(data: Snapshot) {
  const authority = data.pool.authority;
  const { blockhash } = await connection.getLatestBlockhash();
  const message = new TransactionMessage({
    payerKey: authority, recentBlockhash: blockhash,
    instructions: [createTransferCheckedInstruction(
      data.pool.treasury, data.mint, tokenAddress(data.mint, authority), authority, 1n, data.decimals, [], tokenProgram,
    )],
  }).compileToLegacyMessage();
  const { value } = await connection.simulateTransaction(new VersionedTransaction(message), { sigVerify: false });
  const proof = value.logs?.find((line) => /owner does not match/i.test(line));
  if (value.err && proof) return true;
  if (value.err) throw new Error("Simulation failed before checking treasury ownership: " + JSON.stringify(value.err));
  throw new Error("Unexpected simulation result: the withdrawal was accepted.");
}

export async function attestTransaction(submission: PublicKey) {
  const discriminator = idl.instructions.find((ix) => ix.name === "attest_and_pay")!.discriminator;
  const signatures = await connection.getSignaturesForAddress(submission, { limit: 5 }, "confirmed");
  for (const { signature, err } of signatures) {
    if (err) continue;
    const details = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!details) continue;
    const message = details.transaction.message;
    const keys = message.getAccountKeys({ accountKeysFromLookups: details.meta?.loadedAddresses });
    const matching = message.compiledInstructions.some((ix) =>
      keys.get(ix.programIdIndex)?.equals(programId)
      && discriminator.every((byte, index) => ix.data[index] === byte)
      && ix.accountKeyIndexes.some((index) => keys.get(index)?.equals(submission)));
    if (matching) return signature;
  }
  return null;
}

/** Minimum balance that comfortably covers a submission's rent and fee. */
export const submitLamports = 0.01 * LAMPORTS_PER_SOL;

/** Only a local validator still serves RPC airdrops; public Devnet answers 410 and points to the web faucet. */
export const canAirdrop = /localhost|127\.0\.0\.1/.test(endpoint);

export async function requestTestSol(wallet: PublicKey) {
  if (!canAirdrop) throw new AppError("airdropDevnetOnly");
  const signature = await connection.requestAirdrop(wallet, 0.5 * LAMPORTS_PER_SOL);
  const latest = await connection.getLatestBlockhash("confirmed");
  await connection.confirmTransaction({ signature, ...latest }, "confirmed");
  return signature;
}

/** Shareable link that pre-fills the organizer's creator approval form. */
export function accessRequestLink(wallet: PublicKey, handle: string) {
  const url = new URL("/campaigns/", location.origin);
  if (configuredMint) url.searchParams.set("mint", configuredMint);
  url.searchParams.set("creator", wallet.toBase58());
  url.searchParams.set("handle", handle);
  return url.href + "#habilitar";
}

export type EvidenceView = { record: EvidenceRecord | null; verified: boolean | null };

/**
 * Fetches the verifier's published evidence and recomputes SHA-256(markdown + scrapeId) in the browser.
 * `verified` compares that hash with the one committed on-chain: null when no evidence is published.
 */
export async function verifiedEvidence(submission: PublicKey, onChainHash: number[]): Promise<EvidenceView> {
  if (!sponsorUrl) return { record: null, verified: null };
  const response = await fetch(`${sponsorUrl.replace(/\/$/, "")}/evidence/${submission.toBase58()}`);
  if (response.status === 404) return { record: null, verified: null };
  if (!response.ok) throw new Error("evidence unavailable");
  const record = await response.json() as EvidenceRecord;
  if (record.submission !== submission.toBase58() || !record.decision) return { record, verified: null };
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(evidencePreimage(record))));
  const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { record, verified: hex(digest) === hex(onChainHash) };
}

export const evidenceUrl = (submission: PublicKey) =>
  sponsorUrl ? `${sponsorUrl.replace(/\/$/, "")}/evidence/${submission.toBase58()}` : null;
