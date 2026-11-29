import type { Program } from "@anchor-lang/core";
import type { ShillMe } from "./shill_me-idl.ts";
import {
  calculateFee, createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction,
  createTransferCheckedInstruction, getAccount, getEpochFee, getMint, getTransferFeeConfig, TokenAccountNotFoundError, TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { poolAddress, tokenAddress } from "./addresses.ts";

export class TradeSimulationError extends Error {
  readonly reason: "shill" | "sol" | "preflight";

  constructor(reason: "shill" | "sol" | "preflight", detail?: unknown) {
    super(`Trade simulation failed: ${reason}`, { cause: detail });
    this.reason = reason;
  }
}

export async function simulateTradesWithWallet(
  program: Program<ShillMe>, payer: PublicKey, mint: PublicKey, requestedAmount?: bigint,
) {
  const connection = program.provider.connection;
  const token = TOKEN_2022_PROGRAM_ID;
  const pool = poolAddress(program.programId, mint);
  const treasury = tokenAddress(mint, pool);
  const left = tokenAddress(mint, payer);
  const demoWallet = Keypair.generate();
  const right = tokenAddress(mint, demoWallet.publicKey);
  const [mintState, { epoch }, source] = await Promise.all([
    getMint(connection, mint, "confirmed", token),
    connection.getEpochInfo("confirmed"),
    getAccount(connection, left, "confirmed", token).catch((error: unknown) => {
      if (error instanceof TokenAccountNotFoundError) throw new TradeSimulationError("shill", error);
      throw error;
    }),
  ]);
  const demoLimit = 100_000n * 10n ** BigInt(mintState.decimals);
  const amount = requestedAmount ?? (source.amount < demoLimit ? source.amount : demoLimit);
  if (amount <= 0n || amount > source.amount) throw new TradeSimulationError("shill");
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
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = payer;
  tx.recentBlockhash = blockhash;
  const { value } = await connection.simulateTransaction(new VersionedTransaction(tx.compileMessage()), {
    commitment: "confirmed", sigVerify: false,
  }).catch((error: unknown) => {
    throw new TradeSimulationError("preflight", error);
  });
  if (value.err) {
    const error = JSON.stringify(value.err);
    const needsSol = /AccountNotFound|InsufficientFundsFor(Rent|Fee)/.test(error)
      || value.logs?.some((line) => /insufficient lamports/i.test(line));
    throw new TradeSimulationError(needsSol ? "sol" : "preflight", value);
  }
  const signature = await program.provider.sendAndConfirm!(tx, [demoWallet]);
  return { signature, generatedFees: (outboundFee + calculateFee(fee, received)).toString() };
}
