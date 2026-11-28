import { readFileSync } from "node:fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import { simulateTradesWithWallet } from "../shared/trades.ts";
import { client, signer } from "./runtime.ts";

export function simulateTrades(payer: Keypair, mint: PublicKey, amount?: bigint) {
  return simulateTradesWithWallet(client(payer), payer.publicKey, mint, amount);
}

if (import.meta.main) {
  const address = process.env.MINT || JSON.parse(readFileSync(".shill-me/devnet.json", "utf8")).mint;
  console.log(await simulateTrades(signer(), new PublicKey(address)));
}
