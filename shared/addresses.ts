import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

export function poolAddress(program: PublicKey, mint: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("pool"), mint.toBuffer()], program)[0];
}

export function campaignAddress(program: PublicKey, pool: PublicKey, id: bigint) {
  const seed = Buffer.alloc(8);
  seed.writeBigUInt64LE(id);
  return PublicKey.findProgramAddressSync([Buffer.from("campaign"), pool.toBuffer(), seed], program)[0];
}

export function creatorAddress(program: PublicKey, pool: PublicKey, wallet: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("creator"), pool.toBuffer(), wallet.toBuffer()], program)[0];
}

export function submissionAddress(program: PublicKey, campaign: PublicKey, creator: PublicKey) {
  return PublicKey.findProgramAddressSync([Buffer.from("submission"), campaign.toBuffer(), creator.toBuffer()], program)[0];
}

export function urlAddress(program: PublicKey, campaign: PublicKey, hash: Uint8Array) {
  return PublicKey.findProgramAddressSync([Buffer.from("url"), campaign.toBuffer(), hash], program)[0];
}

export function tokenAddress(mint: PublicKey, owner: PublicKey) {
  return getAssociatedTokenAddressSync(mint, owner, true, TOKEN_2022_PROGRAM_ID);
}
