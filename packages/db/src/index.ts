import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client";

export * from "./generated/client";

const g = globalThis as unknown as { __rune4663Prisma?: PrismaClient };

// One pooled client per process; reused across Next.js hot reloads.
export function db(): PrismaClient {
  if (!g.__rune4663Prisma) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__rune4663Prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url, max: 5 }) });
  }
  return g.__rune4663Prisma;
}
