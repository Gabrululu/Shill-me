// Public evidence for each verifier decision. The program stores only SHA-256(markdown + scrapeId);
// this record carries the inputs so anyone can recompute that hash and read why the agent decided.

/** What the agent checked in the scraped post before asking the AI judge. */
export type EvidenceChecks = {
  campaignCode: boolean;
  walletCode: boolean;
  authorHandle: string | null;
  authorMatches: boolean;
};

/** One Firecrawl re-check of a paid post. `status` is Firecrawl's change-tracking verdict. */
export type MonitorCheck = {
  checkedAt: string;
  status: "same" | "changed" | "removed" | "new" | "error";
  httpStatus: number | null;
  codesPresent: boolean | null;
};

export type EvidenceRecord = {
  version: 1;
  submission: string;
  url: string;
  creator: string;
  campaign: string;
  campaignCode: string;
  /** Null for paid posts reviewed before evidence was published; they still get monitoring. */
  decision: null | {
    approve: boolean;
    code: number;
    /** English reason. For AI decisions this is the judge's own words. */
    reason: string;
    reasonEs?: string;
    judge: "rules" | "ai";
    model?: string;
  };
  evidence: {
    scrapeId: string;
    markdown: string;
    httpStatus: number | null;
    topic?: string;
    checks?: EvidenceChecks;
  };
  /** Hex SHA-256 committed on-chain by attest_and_pay. */
  evidenceHash: string;
  tx: string | null;
  reviewedAt: string | null;
  monitoring: MonitorCheck[];
};

/** The exact UTF-8 text whose SHA-256 the verifier commits on-chain. */
export const evidencePreimage = (record: Pick<EvidenceRecord, "evidence">) =>
  record.evidence.markdown + record.evidence.scrapeId;

export const isSubmissionId = (value: string) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
