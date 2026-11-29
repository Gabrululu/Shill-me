/** Liveness shared by the verifier loop and the sponsor's /health endpoint when both run in one process. */
export const health = {
  verifier: null as null | { lastTickAt: string | null; lastError: string | null; reviewed: number },
  monitor: null as null | { lastRunAt: string | null; lastError: string | null; checked: number; intervalHours: number },
};
