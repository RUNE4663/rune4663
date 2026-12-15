import "server-only";
import { NextResponse } from "next/server";

export const ok = (data: unknown, maxAge = 0) =>
  NextResponse.json({ data, updated_at: new Date().toISOString() }, { headers: maxAge ? { "Cache-Control": `public, max-age=${maxAge}, stale-while-revalidate=${maxAge * 4}` } : { "Cache-Control": "no-store" } });

export const fail = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });

export const intParam = (v: string) => (/^\d{1,9}$/.test(v) ? Number(v) : null);
