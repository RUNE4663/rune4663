/** Typed client for the RUNE4663 read API. Contract ABIs re-export from @rune4663/contracts/abi. */
export * from "@rune4663/contracts/abi";

export type Network = "testnet" | "mainnet";
export const BASE_URL: Record<Network, string> = { testnet: "https://testnet.rune4663.com", mainnet: "https://rune4663.com" };

type Envelope<T> = { data: T; updated_at: string };

export class Rune4663 {
  constructor(private readonly base: string = BASE_URL.testnet) {}
  private async get<T>(path: string): Promise<T> {
    const r = await fetch(this.base + path);
    if (!r.ok) throw new Error(`${path} → ${r.status}`);
    return ((await r.json()) as Envelope<T>).data;
  }
  markets() { return this.get<unknown[]>("/api/v1/markets"); }
  market(id: number) { return this.get<Record<string, unknown>>(`/api/v1/markets/${id}`); }
  candles(id: number, interval: "1m" | "5m" | "15m" | "1h" | "4h" | "1d" = "5m") { return this.get<{ interval: string; candles: { time: number; open: number; high: number; low: number; close: number; volume: number }[] }>(`/api/v1/markets/${id}/candles?interval=${interval}`); }
  trades(id: number) { return this.get<unknown[]>(`/api/v1/markets/${id}/trades`); }
  holders(id: number) { return this.get<{ address: string; balance: string; heldSince: string | null }[]>(`/api/v1/markets/${id}/holders`); }
  passport(id: number) { return this.get<Record<string, unknown>>(`/api/v1/passport/${id}`); }
  activity() { return this.get<{ trades: unknown[]; lifecycle: unknown[] }>("/api/v1/activity"); }
  portfolio(address: string) { return this.get<Record<string, unknown>>(`/api/v1/portfolio/${address}`); }
  contracts() { return this.get<{ name: string; address: string; implementation: string | null; verified: boolean }[]>("/api/v1/contracts"); }
  vault() { return this.get<Record<string, unknown>>("/api/v1/vault"); }
}
