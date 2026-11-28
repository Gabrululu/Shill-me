import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID,
  createTransferCheckedInstruction, getAccount, getTransferFeeAmount,
} from "@solana/spl-token";
import { BN } from "@anchor-lang/core";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import type { PublicKey } from "@solana/web3.js";
import { campaignAddress, creatorAddress, submissionAddress, tokenAddress, urlAddress } from "../shared/addresses.ts";
import { client } from "./runtime.ts";
import { testFees } from "./test-fees.ts";

console.log("Checking mint authority, fee schedule and treasury address");
const { authority, verifier, addresses, funded } = await testFees();
const { mint, pool, treasury, inventory } = addresses;
console.log("Mint:", mint.toBase58());
console.log("Pool:", pool.toBase58());
console.log("Treasury:", treasury.toBase58());
console.log("Fees swept:", funded.toString(), "base units");
const program = client(authority);
const tokenProgram = TOKEN_2022_PROGRAM_ID;
const systemProgram = SystemProgram.programId;
const a = Keypair.generate();
const b = Keypair.generate();
const c = Keypair.generate();
await program.provider.sendAndConfirm!(new Transaction().add(...[a, b, c, verifier].map((wallet) =>
  SystemProgram.transfer({ fromPubkey: authority.publicKey, toPubkey: wallet.publicKey, lamports: 20_000_000 }))));

const methods = program.methods;
const scope = { pool, mint, treasury, tokenProgram };
const admin = { pool, authority: authority.publicKey };
const conn = program.provider.connection;
const state = () => program.account.pool.fetch(pool);
const deadline = async (seconds: number) =>
  (await conn.getBlockTime(await conn.getSlot("confirmed")) ?? Math.floor(Date.now() / 1000)) + seconds;

function create(id: bigint, budget: number, payout: number, max: number, end: number, token = tokenProgram) {
  const campaign = campaignAddress(program.programId, pool, id);
  return methods.createCampaign(new BN(id.toString()), "SHILL", new BN(budget), new BN(payout), new BN(max), new BN(end))
    .accountsStrict({ ...scope, ...admin, tokenProgram: token, campaign, systemProgram });
}

const entry = (wallet: PublicKey) => creatorAddress(program.programId, pool, wallet);
const vet = (wallet: PublicKey) => methods.vetCreator(wallet, "creator").accountsStrict({
  ...admin, creatorEntry: entry(wallet), systemProgram,
}).rpc();

const remove = (wallet: PublicKey) => methods.removeCreator(wallet).accountsStrict({
  ...admin, creatorEntry: entry(wallet),
}).rpc();

function submit(campaign: PublicKey, creator: Keypair, slug: string, badHash = false) {
  const url = "https://dev.to/creator/" + slug;
  const hash = badHash ? Buffer.alloc(32) : createHash("sha256").update(url).digest();
  return methods.submitPost(url, Array.from(hash)).accountsStrict({
    pool, campaign, creator: creator.publicKey, creatorEntry: entry(creator.publicKey),
    submission: submissionAddress(program.programId, campaign, creator.publicKey),
    urlClaim: urlAddress(program.programId, campaign, hash), systemProgram,
  }).signers([creator]).rpc();
}

function attest(campaign: PublicKey, creator: PublicKey, opts: {
  approve?: boolean; reviewer?: Keypair; destination?: PublicKey; submission?: PublicKey;
} = {}) {
  const reviewer = opts.reviewer ?? verifier;
  return methods.attestAndPay(opts.approve ?? true, opts.approve === false ? 5 : 0, Array(32).fill(7))
    .accountsStrict({
      ...scope, campaign, creator, verifier: reviewer.publicKey, creatorEntry: entry(creator),
      submission: opts.submission ?? submissionAddress(program.programId, campaign, creator),
      destination: opts.destination ?? tokenAddress(mint, creator),
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID, systemProgram,
    }).signers([reviewer]).rpc();
}

const close = (campaign: PublicKey) => methods.closeCampaign().accountsStrict({ ...admin, campaign }).rpc();
const balance = async () => (await getAccount(conn, treasury, "confirmed", tokenProgram)).amount;
const end = await deadline(600);
const pda = (id: bigint) => campaignAddress(program.programId, pool, id);
const before = await balance();
await assert.rejects(program.provider.sendAndConfirm!(new Transaction().add(
  createTransferCheckedInstruction(treasury, mint, inventory, authority.publicKey, 1n, 6, [], tokenProgram),
)), /owner does not match|0x4/i);
assert.equal(await balance(), before);
console.log("Authority withdrawal rejected by Token-2022: owner does not match");
await assert.rejects(create(1n, Number(funded + 1n), 500, 1, end).rpc(), /Budget/);
await assert.rejects(create(1n, 1000, 500, 1, end, TOKEN_PROGRAM_ID).rpc(), /Constraint|InvalidProgramId/);
await assert.rejects(create(1n, 1000, 500, 1, await deadline(-1)).rpc(), /Expired/);
await create(1n, 1000, 500, 1, end).rpc();
assert.equal((await state()).reserved.toString(), "1000");
await assert.rejects(submit(pda(1n), a, "post-a"), /AccountNotInitialized/);
await assert.rejects(methods.pause(true).accountsStrict({ pool, authority: a.publicKey }).signers([a]).rpc(), /ConstraintHasOne/);
await vet(a.publicKey);
await vet(b.publicKey);
await vet(c.publicKey);
await assert.rejects(submit(pda(1n), a, "post-a", true), /UrlHash/);
await submit(pda(1n), a, "post-a");
await assert.rejects(submit(pda(1n), b, "post-a"), /already in use/);
await submit(pda(1n), b, "post-b");
await assert.rejects(attest(pda(1n), a.publicKey, { reviewer: authority }), /ConstraintHasOne/);
await assert.rejects(attest(pda(1n), a.publicKey, { destination: inventory }), /ConstraintAddress/);
await assert.rejects(attest(pda(1n), b.publicKey, {
  submission: submissionAddress(program.programId, pda(1n), a.publicKey),
}), /ConstraintHasOne|ConstraintSeeds/);
await remove(a.publicKey);
await assert.rejects(attest(pda(1n), a.publicKey), /CreatorInactive/);
await vet(a.publicKey);
await methods.pause(true).accountsStrict(admin).rpc();
await assert.rejects(attest(pda(1n), a.publicKey), /Paused/);
await methods.pause(false).accountsStrict(admin).rpc();
const paidTx = await attest(pda(1n), a.publicKey);
const creatorToken = await getAccount(conn, tokenAddress(mint, a.publicKey), "confirmed", tokenProgram);
assert.equal(creatorToken.amount, 487n);
assert.equal(getTransferFeeAmount(creatorToken)?.withheldAmount, 13n);
assert.equal(await balance(), before - 500n);
assert.equal((await state()).totalPaid.toString(), "500");
assert.equal((await state()).reserved.toString(), "500");
console.log("Verified payout transaction:", paidTx);
console.log("Gross debit: 500 | creator net: 487 | withheld fee: 13 base units");
await assert.rejects(attest(pda(1n), a.publicKey), /Reviewed/);
await assert.rejects(attest(pda(1n), b.publicKey), /MaxPosts/);
await close(pda(1n));
await assert.rejects(close(pda(1n)), /Closed/);
await assert.rejects(attest(pda(1n), b.publicKey), /Closed/);
await attest(pda(1n), b.publicKey, { approve: false });
const rejected = await program.account.submission.fetch(submissionAddress(program.programId, pda(1n), b.publicKey));
assert.equal(rejected.reasonCode, 5);
assert.deepEqual(Array.from(rejected.evidenceHash), Array(32).fill(7));
assert.equal((await state()).reserved.toString(), "0");

await create(2n, 500, 500, 2, end).rpc();
await submit(pda(2n), a, "budget-a");
await submit(pda(2n), b, "budget-b");
await attest(pda(2n), a.publicKey);
await assert.rejects(attest(pda(2n), b.publicKey), /Budget/);

const shortEnd = await deadline(18);
await create(3n, 500, 500, 1, shortEnd).rpc();
await submit(pda(3n), a, "deadline-a");
while (await deadline(0) < shortEnd) await new Promise((resolve) => setTimeout(resolve, 800));
await assert.rejects(submit(pda(3n), c, "deadline-c"), /Expired/);
await assert.rejects(attest(pda(3n), a.publicKey), /Expired/);
await close(pda(3n));
assert.equal(await balance(), before - 1000n);
assert.equal((await state()).reserved.toString(), "0");
await assert.rejects(methods.setVerifier(a.publicKey).accountsStrict({
  pool, authority: a.publicKey,
}).signers([a]).rpc(), /ConstraintHasOne/);
await methods.setVerifier(c.publicKey).accountsStrict(admin).rpc();
assert.ok((await state()).verifier.equals(c.publicKey));
await assert.rejects(attest(pda(2n), b.publicKey, { approve: false }), /ConstraintHasOne/);
await attest(pda(2n), b.publicKey, { approve: false, reviewer: c });
console.log("Duplicate URL, replay, expired and closed campaigns, destination, budgets, max posts and verifier rotation checked");
console.log("Shill me on-chain security checks passed");
if (process.env.SHILL_ME_E2E_RESULT) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(process.env.SHILL_ME_E2E_RESULT, JSON.stringify({ ...addresses, paidTx }, null, 2) + "\n");
}
