export async function register() {
  // Fail fast at boot instead of on the first request.
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { env } = await import("./server/env");
    env();
  }
}
