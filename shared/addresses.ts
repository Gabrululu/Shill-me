import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";

const encoder = new TextEncoder();

export function poolAddress(program: PublicKey, mint: PublicKey) {
  return PublicKey.findProgramAddressSync([encoder.encode("pool"), mint.toBytes()], program)[0];
}

export function campaignAddress(program: PublicKey, pool: PublicKey, id: bigint) {
  const seed = new Uint8Array(8);
  new DataView(seed.buffer).setBigUint64(0, id, true);
  return PublicKey.findProgramAddressSync([encoder.encode("campaign"), pool.toBytes(), seed], program)[0];
}

export function creatorAddress(program: PublicKey, pool: PublicKey, wallet: PublicKey) {
  return PublicKey.findProgramAddressSync([encoder.encode("creator"), pool.toBytes(), wallet.toBytes()], program)[0];
}

export function submissionAddress(program: PublicKey, campaign: PublicKey, creator: PublicKey) {
  return PublicKey.findProgramAddressSync([encoder.encode("submission"), campaign.toBytes(), creator.toBytes()], program)[0];
}

export function urlAddress(program: PublicKey, campaign: PublicKey, hash: Uint8Array) {
  return PublicKey.findProgramAddressSync([encoder.encode("url"), campaign.toBytes(), hash], program)[0];
}

export function tokenAddress(mint: PublicKey, owner: PublicKey) {
  return getAssociatedTokenAddressSync(mint, owner, true, TOKEN_2022_PROGRAM_ID);
}
