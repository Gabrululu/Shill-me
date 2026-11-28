import type { Program } from "@anchor-lang/core";
import type { ShillMe } from "./shill_me-idl.ts";
import {
  calculateFee, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createTransferCheckedInstruction, getEpochFee, getMint, getTransferFeeConfig, TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { poolAddress, tokenAddress } from "./addresses.ts";

export async function simulateTradesWithWallet(
  program: Program<ShillMe>, payer: PublicKey, mint: PublicKey, amount = 100_000_000_000n,
) {
  const connection = program.provider.connection;
  const token = TOKEN_2022_PROGRAM_ID;
  const pool = poolAddress(program.programId, mint);
  const treasury = tokenAddress(mint, pool);
  const left = tokenAddress(mint, payer);
  const demoWallet = Keypair.generate();
  const right = tokenAddress(mint, demoWallet.publicKey);
  const [mintState, { epoch }] = await Promise.all([
    getMint(connection, mint, "confirmed", token), connection.getEpochInfo("confirmed"),
  ]);
  const config = getTransferFeeConfig(mintState);
  if (!config) throw new Error("Mint is missing its transfer fee config.");
  const fee = getEpochFee(config, BigInt(epoch));
  const outboundFee = calculateFee(fee, amount);
  const received = amount - outboundFee;
  const sweep = await program.methods.sweepFees().accountsStrict({ pool, mint, treasury, tokenProgram: token })
    .remainingAccounts([left, right].map((pubkey) => ({ pubkey, isWritable: true, isSigner: false })))
    .instruction();
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(payer, right, demoWallet.publicKey, mint, token),
    createTransferCheckedInstruction(left, mint, right, payer, amount, mintState.decimals, [], token),
    createTransferCheckedInstruction(right, mint, left, demoWallet.publicKey, received, mintState.decimals, [], token),
    sweep,
    createCloseAccountInstruction(right, payer, demoWallet.publicKey, [], token),
  );
  const signature = await program.provider.sendAndConfirm!(tx, [demoWallet]);
  return { signature, generatedFees: (outboundFee + calculateFee(fee, received)).toString() };
}
