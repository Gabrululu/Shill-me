// Evidence store shared by the verifier (writes) and the sponsor HTTP server (serves /evidence/:id).
// One JSON file per submission under SHILL_ME_EVIDENCE_DIR. On Railway, mount a volume there so
// evidence survives restarts. If the directory is not writable, records stay in memory only.
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isSubmissionId } from "../shared/evidence.ts";
import type { EvidenceRecord } from "../shared/evidence.ts";

const directory = resolve(process.env.SHILL_ME_EVIDENCE_DIR ?? ".shill-me/evidence");
const memory = new Map<string, EvidenceRecord>();

/** `persistent` is null until the first write, then whether records reach disk. */
export const evidenceStore = { directory, persistent: null as boolean | null };

export async function saveEvidence(record: EvidenceRecord) {
  memory.set(record.submission, record);
  try {
    await mkdir(directory, { recursive: true });
    const file = join(directory, record.submission + ".json");
    const temp = file + "." + process.pid + ".tmp";
    await writeFile(temp, JSON.stringify(record) + "\n");
    await rename(temp, file);
    evidenceStore.persistent = true;
  } catch (error) {
    if (evidenceStore.persistent !== false) {
      console.warn(`Evidence directory ${directory} is not writable; keeping evidence in memory only.`,
        error instanceof Error ? error.message : error);
    }
    evidenceStore.persistent = false;
  }
}

export async function getEvidence(submission: string): Promise<EvidenceRecord | null> {
  if (!isSubmissionId(submission)) return null;
  const cached = memory.get(submission);
  if (cached) return cached;
  try {
    const record = JSON.parse(await readFile(join(directory, submission + ".json"), "utf8")) as EvidenceRecord;
    memory.set(submission, record);
    return record;
  } catch {
    return null;
  }
}
