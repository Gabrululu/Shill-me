// Gasless submissions: pays the network fee and account rent for vetted creators' `submit_post`.
// The service signs only a transaction it can rebuild byte for byte from the submitted inputs.
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { BorshInstructionCoder } from "@anchor-lang/core";
import { PublicKey, Transaction } from "@solana/web3.js";
import { creatorAddress, poolAddress } from "../shared/addresses.ts";
import { postUrl } from "../shared/posts.ts";
import { SUBMISSION_SPACE, URL_CLAIM_SPACE, sponsoredSubmitTransaction } from "../shared/sponsor.ts";
import type { SponsorInfo } from "../shared/sponsor.ts";
import { client, loadKeypair } from "../scripts/runtime.ts";
import { evidenceStore, getEvidence } from "./evidence.ts";
import { health } from "./health.ts";

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required");
  return value;
}

const sponsor = loadKeypair(process.env.SPONSOR_KEYPAIR ?? required("VERIFIER_KEYPAIR"));
const program = client(sponsor);
const connection = program.provider.connection;
const instructions = new BorshInstructionCoder(program.idl);
const pool = poolAddress(program.programId, new PublicKey(required("MINT")));
const port = Number(process.env.PORT ?? process.env.SPONSOR_PORT ?? 8787);
const origins = (process.env.SPONSOR_ALLOWED_ORIGINS ?? "http://localhost:3000").split(",").map((item) => item.trim()).filter(Boolean);
const rentLamports = (await connection.getMinimumBalanceForRentExemption(SUBMISSION_SPACE))
  + await connection.getMinimumBalanceForRentExemption(URL_CLAIM_SPACE);
const info: SponsorInfo = { feePayer: sponsor.publicKey.toBase58(), rentLamports };

// One sponsored attempt per creator every 30 seconds and at most 30 per minute overall.
const lastByCreator = new Map<string, number>();
let windowStart = Date.now();
let windowCount = 0;
function allow(creator: string) {
  const now = Date.now();
  if (now - windowStart > 60_000) { windowStart = now; windowCount = 0; }
  if (windowCount >= 30 || now - (lastByCreator.get(creator) ?? 0) < 30_000) return false;
  windowCount += 1;
  lastByCreator.set(creator, now);
  return true;
}

class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

async function body(request: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 4096) throw new Refusal(413, "too_large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as { transaction?: unknown };
  } catch {
    throw new Refusal(400, "invalid_json");
  }
}

async function sponsorSubmission(encoded: unknown) {
  if (typeof encoded !== "string") throw new Refusal(400, "invalid_transaction");
  let tx: Transaction;
  try {
    tx = Transaction.from(Buffer.from(encoded, "base64"));
  } catch {
    throw new Refusal(400, "invalid_transaction");
  }
  const instructionCount = tx.instructions.length;
  const submit = tx.instructions.at(-1);
  // Rebuild the current format and the two formats sent by older web builds.
  if (![2, 3, 4].includes(instructionCount) || !submit?.programId.equals(program.programId) || !tx.recentBlockhash) {
    throw new Refusal(400, "unexpected_instructions");
  }
  const decoded = instructions.decode(submit.data) as { name: string; data: Record<string, unknown> } | null;
  if (!decoded || !["submit_post", "submitPost"].includes(decoded.name)) throw new Refusal(400, "unexpected_instructions");
  const url = decoded.data.url;
  const urlHash = decoded.data.url_hash ?? decoded.data.urlHash;
  if (typeof url !== "string" || !Array.isArray(urlHash)) throw new Refusal(400, "unexpected_instructions");
  try {
    if (postUrl(url).href !== url) throw new Error("noncanonical");
  } catch {
    throw new Refusal(400, "invalid_url");
  }
  // IDL account order: creator, pool, campaign, creator_entry, submission, url_claim, system_program.
  const creator = submit.keys[0]?.pubkey;
  const campaign = submit.keys[2]?.pubkey;
  if (!creator || !campaign || creator.equals(sponsor.publicKey)) throw new Refusal(400, "unexpected_instructions");

  const expected = await sponsoredSubmitTransaction(program, {
    sponsor: sponsor.publicKey, creator, pool, campaign, url, urlHash: urlHash as number[],
    rentLamports, blockhash: tx.recentBlockhash,
  }, instructionCount === 2 ? "none" : instructionCount === 3 ? "limit" : "fixed");
  if (!expected.serializeMessage().equals(tx.serializeMessage())) throw new Refusal(400, "transaction_mismatch");
  const creatorSignature = tx.signatures.find(({ publicKey }) => publicKey.equals(creator))?.signature;
  if (!creatorSignature || !tx.verifySignatures(false)) throw new Refusal(400, "missing_creator_signature");

  const entry = await program.account.creatorEntry.fetchNullable(creatorAddress(program.programId, pool, creator));
  if (!entry?.active) throw new Refusal(403, "creator_not_vetted");
  if (!allow(creator.toBase58())) throw new Refusal(429, "rate_limited");

  tx.partialSign(sponsor);
  const simulation = await connection.simulateTransaction(tx);
  if (simulation.value.err) {
    const logs = simulation.value.logs?.join("\n") ?? "";
    throw new Refusal(422, /already in use/i.test(logs) ? "already_submitted" : "simulation_failed");
  }
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true });
  const latest = await connection.getLatestBlockhash("confirmed");
  const confirmation = await connection.confirmTransaction({ signature, ...latest }, "confirmed");
  if (confirmation.value.err) throw new Refusal(422, "transaction_failed");
  return signature;
}

createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin && (origins.includes("*") || origins.includes(origin))) {
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("access-control-allow-headers", "content-type");
    response.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    response.setHeader("vary", "origin");
  }
  try {
    if (request.method === "OPTIONS") return void response.writeHead(204).end();
    if (request.method === "GET" && request.url?.startsWith("/health")) {
      // Unhealthy when the verifier loop runs in this process but has not completed a poll in 2 minutes.
      const lastTick = health.verifier?.lastTickAt ? Date.parse(health.verifier.lastTickAt) : null;
      const stale = health.verifier !== null && (lastTick === null ? process.uptime() > 120 : Date.now() - lastTick > 120_000);
      return send(response, stale ? 503 : 200, {
        ok: !stale, sponsor: info.feePayer, verifier: health.verifier, monitor: health.monitor,
        evidence: { persistent: evidenceStore.persistent },
      });
    }
    // Public verifier evidence: anyone can recompute the on-chain hash, so any origin may read it.
    const evidencePath = request.url?.match(/^\/evidence\/([^/?#]+)/);
    if (request.method === "GET" && evidencePath) {
      response.setHeader("access-control-allow-origin", "*");
      response.setHeader("cache-control", "public, max-age=30");
      const record = await getEvidence(decodeURIComponent(evidencePath[1]));
      return record ? send(response, 200, record) : send(response, 404, { error: "not_found" });
    }
    if (request.method === "GET") return send(response, 200, info);
    if (request.method !== "POST") return send(response, 405, { error: "method_not_allowed" });
    const signature = await sponsorSubmission((await body(request)).transaction);
    console.log(JSON.stringify({ sponsored: signature, timestamp: new Date().toISOString() }));
    send(response, 200, { signature });
  } catch (error) {
    if (error instanceof Refusal) return send(response, error.status, { error: error.code });
    console.error(error instanceof Error ? error.message : error);
    send(response, 500, { error: "internal" });
  }
}).listen(port, () => {
  console.log(`Sponsor ${info.feePayer} listening on :${port} · ${rentLamports} lamports of rent per submission`);
});
