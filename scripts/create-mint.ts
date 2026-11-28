import { mkdirSync, writeFileSync } from "node:fs";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID, AuthorityType, ExtensionType, TOKEN_2022_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction, createInitializeMintInstruction,
  createInitializeTransferFeeConfigInstruction, createMintToCheckedInstruction,
  createSetAuthorityInstruction, getMintLen,
} from "@solana/spl-token";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { poolAddress, tokenAddress } from "../shared/addresses.ts";
import { client, loadKeypair, signer } from "./runtime.ts";

type MintOptions = {
  feeBps?: number;
  feeAuthority?: boolean;
  keepMintAuthority?: boolean;
  wrongWithdrawAuthority?: boolean;
  freezeAuthority?: boolean;
};

export async function createDemoMint(payer: Keypair, verifier: Keypair, options: MintOptions = {}) {
  const { feeBps = 250, feeAuthority, keepMintAuthority, wrongWithdrawAuthority, freezeAuthority } = options;
  const program = client(payer);
  const mint = Keypair.generate();
  const pool = poolAddress(program.programId, mint.publicKey);
  const treasury = tokenAddress(mint.publicKey, pool);
  const inventory = tokenAddress(mint.publicKey, payer.publicKey);
  const token = TOKEN_2022_PROGRAM_ID;
  const space = getMintLen([ExtensionType.TransferFeeConfig]);
  const initialize = await program.methods.initializePool(verifier.publicKey).accountsStrict({
    authority: payer.publicKey, mint: mint.publicKey, pool, treasury, tokenProgram: token,
    associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
  }).instruction();
  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey, newAccountPubkey: mint.publicKey,
      lamports: await program.provider.connection.getMinimumBalanceForRentExemption(space),
      space, programId: token,
    }),
    createInitializeTransferFeeConfigInstruction(
      mint.publicKey, feeAuthority ? payer.publicKey : null,
      wrongWithdrawAuthority ? payer.publicKey : pool, feeBps, 1_000_000_000n, token,
    ),
    createInitializeMintInstruction(mint.publicKey, 6, payer.publicKey, freezeAuthority ? payer.publicKey : null, token),
    createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, inventory, payer.publicKey, mint.publicKey, token),
    createMintToCheckedInstruction(mint.publicKey, inventory, payer.publicKey, 10_000_000_000_000n, 6, [], token),
  );
  if (!keepMintAuthority) {
    tx.add(createSetAuthorityInstruction(mint.publicKey, payer.publicKey, AuthorityType.MintTokens, null, [], token));
  }
  tx.add(initialize);
  const signature = await program.provider.sendAndConfirm!(tx, [mint]);
  return { program: program.programId, mint: mint.publicKey, pool, treasury, inventory, authority: payer.publicKey, verifier: verifier.publicKey, signature };
}

if (import.meta.main) {
  if (!process.env.VERIFIER_KEYPAIR) throw new Error("VERIFIER_KEYPAIR is required");
  const addresses = await createDemoMint(signer(), loadKeypair(process.env.VERIFIER_KEYPAIR));
  mkdirSync(".shill-me", { recursive: true });
  writeFileSync(".shill-me/devnet.json", JSON.stringify(addresses, null, 2) + "\n");
  console.log(addresses);
}
