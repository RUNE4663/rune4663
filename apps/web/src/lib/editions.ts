import type { Hex } from "viem";

const FUTHARK = "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ";
const STONES = [
  { name: "Basalt", base: "#2a211b", edge: "#5b4535" },
  { name: "Obsidian", base: "#16110e", edge: "#3e2f25" },
  { name: "Tuff", base: "#8a6a4a", edge: "#c39a6b" },
  { name: "Pumice", base: "#b9a58c", edge: "#e3d4bd" },
  { name: "Scoria", base: "#5a2618", edge: "#a2492b" },
  { name: "Ember stone", base: "#c96a1e", edge: "#f3a44c" },
];
const GLOWS = ["Banked", "Smoulder", "Ember", "Flare"];

/** Deterministic traits from the on-chain seed (keccak of the Bitcoin block hash and token id). */
export function traitsFromSeed(seed: Hex) {
  const b = (i: number) => parseInt(seed.slice(2 + i * 2, 4 + i * 2), 16);
  const glyphs = Array.from(FUTHARK);
  return {
    glyph: glyphs[b(0) % glyphs.length]!,
    stone: STONES[b(1) % STONES.length]!,
    glow: GLOWS[b(2) % GLOWS.length]!,
    cracks: 1 + (b(3) % 5),
    tilt: (b(4) % 21) - 10,
  };
}

const esc = (v: string) => v.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function editionSvg(seed: Hex | null, serial: number, rawSymbol: string) {
  // Symbols are creator input, so they are escaped before entering the SVG.
  const symbol = esc(rawSymbol);
  if (!seed) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><rect width="600" height="600" fill="#1a1410"/><path d="M300 110 L460 200 L460 400 L300 490 L140 400 L140 200Z" fill="#261d16" stroke="#5b4535" stroke-width="3"/><text x="300" y="320" text-anchor="middle" font-family="monospace" font-size="22" fill="#b6a593">Waiting for its Bitcoin block</text><text x="300" y="560" text-anchor="middle" font-family="monospace" font-size="18" fill="#93816e">${symbol} · #${serial}</text></svg>`;
  }
  const t = traitsFromSeed(seed);
  const glow = { Banked: 0.25, Smoulder: 0.45, Ember: 0.7, Flare: 1 }[t.glow as "Banked"];
  const cracks = Array.from({ length: t.cracks }, (_, i) => {
    const x = 170 + ((parseInt(seed.slice(10 + i * 4, 14 + i * 4), 16) % 260));
    return `<path d="M${x} 150 l${(i % 2 ? 1 : -1) * 18} 60 l${(i % 2 ? -1 : 1) * 12} 50" stroke="${t.stone.edge}" stroke-width="2" fill="none" opacity="0.55"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd9a0" stop-opacity="${glow}"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></radialGradient></defs><rect width="600" height="600" fill="#120d0a"/><g transform="rotate(${t.tilt} 300 300)"><path d="M300 100 L470 195 L470 405 L300 500 L130 405 L130 195Z" fill="${t.stone.base}" stroke="${t.stone.edge}" stroke-width="4"/>${cracks}<circle cx="300" cy="300" r="140" fill="url(#g)"/><text x="300" y="360" text-anchor="middle" font-size="190" fill="#fff1d6" opacity="${0.55 + glow * 0.45}">${t.glyph}</text></g><text x="300" y="560" text-anchor="middle" font-family="monospace" font-size="18" fill="#b6a593">${symbol} · #${serial} · ${t.stone.name} · ${t.glow}</text></svg>`;
}
