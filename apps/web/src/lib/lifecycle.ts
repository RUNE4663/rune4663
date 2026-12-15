export const STATES = ["Draft", "Anchored", "Verified", "Open", "Flowing", "Returned"] as const;
export type State = (typeof STATES)[number];

// Each state is carved with the Elder Futhark rune whose meaning matches the step.
export const STATE_RUNE: Record<State, { glyph: string; name: string; meaning: string; detail: string }> = {
  Draft: { glyph: "ᚲ", name: "Kenaz", meaning: "the torch, making", detail: "Name, ticker, supply and art are written to the registry by the creator wallet." },
  Anchored: { glyph: "ᛁ", name: "Isa", meaning: "ice, fixed", detail: "The Bitcoin reveal txid is pinned to the artifact. The tracker starts counting confirmations." },
  Verified: { glyph: "ᛏ", name: "Tiwaz", meaning: "truth, judgment", detail: "The runestone is decoded and the etched name matches. The Rune ID is written on-chain." },
  Open: { glyph: "ᛞ", name: "Dagaz", meaning: "dawn, breakthrough", detail: "A fixed-supply mirror and its ETH curve are live under a locked Market Charter." },
  Flowing: { glyph: "ᛚ", name: "Laguz", meaning: "water, flow", detail: "The first trade has settled. Every trade after it is indexed and charted." },
  Returned: { glyph: "ᛟ", name: "Othala", meaning: "home, inheritance", detail: "Every mirror unit has been burned on return to Bitcoin." },
};
