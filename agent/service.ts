// Hosted entry point: the gasless sponsor (HTTP, with /health) and the verifier loop in one process.
// Either module failing at startup rejects here and exits, so the platform restarts the container.
await Promise.all([import("./sponsor.ts"), import("./index.ts")]);
