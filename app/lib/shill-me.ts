import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import type { ShillMe } from "../../shared/shill_me-idl.ts";
import {
  TOKEN_2022_PROGRAM_ID, calculateFee, createTransferCheckedInstruction, getAccount, getEpochFee,
  getMint, getTransferFeeAmount, getTransferFeeConfig, unpackAccount,
} from "@solana/spl-token";
import type { TransferFee } from "@solana/spl-token";
import { Connection, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { campaignAddress, creatorAddress, poolAddress, submissionAddress, tokenAddress, urlAddress } from "../../shared/addresses.ts";
import { postUrl } from "../../shared/posts.ts";
import idl from "../../shared/shill_me.json";

export const endpoint = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
function mintSelection() {
  if (typeof window !== "undefined") {
    const query = new URLSearchParams(location.search).get("mint");
    if (query) {
      localStorage.setItem("shill-me-mint", query);
      return query;
    }
    return localStorage.getItem("shill-me-mint") || process.env.NEXT_PUBLIC_MINT || "";
  }
  return process.env.NEXT_PUBLIC_MINT || "";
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
};

export const explorer = (kind: "address" | "tx", id: string) =>
  `https://explorer.solana.com/${kind}/${id}?cluster=devnet`;

export function writer(wallet: Wallet) {
  return new Program<ShillMe>(idl as unknown as ShillMe, new AnchorProvider(connection, wallet, { commitment: "confirmed", preflightCommitment: "confirmed" }));
}

function scope() {
  if (!configuredMint) throw new Error("Set NEXT_PUBLIC_MINT to the Shill me mint address.");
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
  const [pool, mintState, token, epochInfo, campaigns, vetted] = await Promise.all([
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
    fee: getEpochFee(config, BigInt(epochInfo.epoch)), pending, campaigns, submissions, vetted: vetted?.active === true };
}

export function amountText(raw: bigint | BN, decimals: number) {
  const digits = raw.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

export function tokenAmount(input: string, decimals: number) {
  if (!/^\d+(?:\.\d+)?$/.test(input)) throw new Error("Enter a valid positive token amount.");
  const [whole, fraction = ""] = input.split(".");
  if (fraction.length > decimals) throw new Error(`Use up to ${decimals} decimal places.`);
  const value = BigInt(whole + fraction.padEnd(decimals, "0"));
  if (value <= 0n || value > (1n << 64n) - 1n) throw new Error("Amount is outside the valid range.");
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
  if (!/^\d{1,9}$/.test(max) || Number(max) === 0) throw new Error("Enter a positive maximum number of posts.");
  if (!Number.isFinite(end) || end <= Date.now() / 1000) throw new Error("Choose a future deadline.");
  const code = String(form.get("code")).trim();
  if (!/^[A-Za-z0-9_-]{1,16}$/.test(code)) throw new Error("Use 1–16 letters, numbers, hyphens or underscores.");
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

export async function submitPost(wallet: Wallet, form: FormData) {
  const { pool } = scope();
  const campaign = new PublicKey(String(form.get("campaign")));
  const url = postUrl(String(form.get("url"))).href;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(new TextEncoder().encode(url))));
  return writer(wallet).methods.submitPost(url, Array.from(hash)).accountsStrict({
    pool, campaign, creator: wallet.publicKey,
    creatorEntry: creatorAddress(programId, pool, wallet.publicKey),
    submission: submissionAddress(programId, campaign, wallet.publicKey),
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
  if (value.err && proof) return "Blocked by Token-2022: the startup authority does not own the treasury ATA.";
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
