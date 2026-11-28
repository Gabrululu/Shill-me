import assert from "node:assert/strict";
import { getAccount, getMint, getTransferFeeConfig, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { Keypair } from "@solana/web3.js";
import { createDemoMint } from "./create-mint.ts";
import { client, signer } from "./runtime.ts";
import { simulateTrades } from "./simulate-trades.ts";

export async function testFees() {
  const authority = signer();
  const verifier = Keypair.generate();
  const addresses = await createDemoMint(authority, verifier);
  const connection = client(authority).provider.connection;
  const token = TOKEN_2022_PROGRAM_ID;
  const mint = await getMint(connection, addresses.mint, "confirmed", token);
  assert.equal(mint.mintAuthority, null);
  assert.ok(getTransferFeeConfig(mint)?.withdrawWithheldAuthority.equals(addresses.pool));
  const initial = await getAccount(connection, addresses.treasury, "confirmed", token);
  assert.ok(initial.owner.equals(addresses.pool));
  assert.equal(initial.amount, 0n);
  const trades = await simulateTrades(authority, addresses.mint);
  assert.ok(BigInt(trades.swept) > 0n);
  assert.equal(trades.leftover, "0");
  const funded = await getAccount(connection, addresses.treasury, "confirmed", token);
  assert.equal(funded.amount, BigInt(trades.swept));
  return { authority, verifier, addresses, funded: funded.amount };
}

if (import.meta.main) console.log((await testFees()).addresses);
