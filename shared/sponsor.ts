import type { Program } from "@anchor-lang/core";
import { ComputeBudgetProgram, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import type { ShillMe } from "./shill_me-idl.ts";
import { creatorAddress, submissionAddress, urlAddress } from "./addresses.ts";

/**
 * Space allocated by `submit_post`. Submission: discriminator, status, campaign, creator,
 * url (4 + 200), url_hash, evidence_hash, reason_code, submitted_at, reviewed_at.
 */
export const SUBMISSION_SPACE = 8 + 1 + 32 + 32 + 4 + 200 + 32 + 32 + 1 + 8 + 8;
export const URL_CLAIM_SPACE = 8;

export type SponsorInfo = { feePayer: string; rentLamports: number };

export type SponsoredSubmit = {
  sponsor: PublicKey; creator: PublicKey; pool: PublicKey; campaign: PublicKey;
  url: string; urlHash: number[]; rentLamports: number; blockhash: string;
};

/**
 * Builds a gasless `submit_post`. The sponsor pays the network fee and transfers the creator
 * exactly the rent that `submit_post` moves into the two new accounts, so the creator needs no SOL.
 * The sponsor service rebuilds this transaction from the same inputs and signs only an exact match.
 */
export async function sponsoredSubmitTransaction(
  program: Program<ShillMe>, input: SponsoredSubmit, budget: "none" | "limit" | "fixed" = "fixed",
) {
  const submit = await program.methods.submitPost(input.url, input.urlHash).accountsStrict({
    pool: input.pool, campaign: input.campaign, creator: input.creator,
    creatorEntry: creatorAddress(program.programId, input.pool, input.creator),
    submission: submissionAddress(program.programId, input.campaign, input.creator),
    urlClaim: urlAddress(program.programId, input.campaign, Uint8Array.from(input.urlHash)),
    systemProgram: SystemProgram.programId,
  }).instruction();
  const transaction = new Transaction({ feePayer: input.sponsor, recentBlockhash: input.blockhash });
  // Declare both settings so the wallet can display the sponsor's fee as supplied.
  if (budget !== "none") transaction.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }));
  if (budget === "fixed") transaction.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 0 }));
  return transaction.add(
    SystemProgram.transfer({ fromPubkey: input.sponsor, toPubkey: input.creator, lamports: input.rentLamports }),
    submit,
  );
}
