import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { AnchorProvider, Program, Wallet } from "@anchor-lang/core";
import type { ShillMe } from "../shared/shill_me-idl.ts";
import { Connection, Keypair } from "@solana/web3.js";

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function loadKeypair(value: string): Keypair {
  // Hosted deployments pass the secret itself: a JSON byte array or a base58 string.
  if (value.trim().startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(value)));
  const path = value.replace(/^~(?=\/)/, homedir());
  if (!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(value)) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
  }
  let number = 0n;
  for (const char of value) number = number * 58n + BigInt(alphabet.indexOf(char));
  const bytes: number[] = [];
  while (number > 0n) {
    bytes.unshift(Number(number & 255n));
    number >>= 8n;
  }
  for (const char of value) {
    if (char !== "1") break;
    bytes.unshift(0);
  }
  return Keypair.fromSecretKey(Uint8Array.from(bytes));
}

export function signer() {
  return loadKeypair(process.env.PAYER_KEYPAIR ?? process.env.ANCHOR_WALLET ?? "~/.config/solana/id.json");
}

export function client(payer: Keypair) {
  const connection = new Connection(process.env.RPC_URL ?? "https://api.devnet.solana.com", "confirmed");
  const provider = new AnchorProvider(connection, new Wallet(payer), {
    commitment: "confirmed", preflightCommitment: "confirmed",
  });
  const idl = JSON.parse(readFileSync(new URL("../shared/shill_me.json", import.meta.url), "utf8"));
  return new Program<ShillMe>(idl, provider);
}
