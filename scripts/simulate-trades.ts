import { readFileSync } from "node:fs";
import { getAccount, getMint, getTransferFeeAmount, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction } from "@solana/spl-token";
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { poolAddress, tokenAddress } from "../shared/addresses.ts";
import { client, signer } from "./runtime.ts";

export async function simulateTrades(payer: Keypair, mint: PublicKey, amount = 100_000_000_000n) {
  const program = client(payer);
  const connection = program.provider.connection;
  const token = TOKEN_2022_PROGRAM_ID;
  const pool = poolAddress(program.programId, mint);
  const treasury = tokenAddress(mint, pool);
  const left = tokenAddress(mint, payer.publicKey);
  const demoWallet = Keypair.generate();
  const right = tokenAddress(mint, demoWallet.publicKey);
  const { decimals } = await getMint(connection, mint, "confirmed", token);
  const outbound = await program.provider.sendAndConfirm!(new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, right, demoWallet.publicKey, mint, token),
    createTransferCheckedInstruction(left, mint, right, payer.publicKey, amount, decimals, [], token),
  ));
  const received = (await getAccount(connection, right, "confirmed", token)).amount;
  const before = (await getAccount(connection, treasury, "confirmed", token)).amount;
  const sweep = await program.methods.sweepFees().accountsStrict({ pool, mint, treasury, tokenProgram: token })
    .remainingAccounts([left, right].map((pubkey) => ({ pubkey, isWritable: true, isSigner: false })))
    .instruction();
  const settled = await program.provider.sendAndConfirm!(new Transaction().add(
    createTransferCheckedInstruction(right, mint, left, demoWallet.publicKey, received, decimals, [], token),
    sweep,
  ), [demoWallet]);
  const after = (await getAccount(connection, treasury, "confirmed", token)).amount;
  const leftover = getTransferFeeAmount(await getAccount(connection, right, "confirmed", token))?.withheldAmount ?? 0n;
  return { outbound, settled, swept: (after - before).toString(), leftover: leftover.toString() };
}

if (import.meta.main) {
  const address = process.env.MINT ?? JSON.parse(readFileSync(".atenea/devnet.json", "utf8")).mint;
  console.log(await simulateTrades(signer(), new PublicKey(address)));
}
