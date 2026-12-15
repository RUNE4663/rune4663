// Every Rune gets a stone carved with the Elder Futhark rune for its first letter.
const FUTHARK: Record<string, string> = {
  A: "ᚨ", B: "ᛒ", C: "ᚲ", D: "ᛞ", E: "ᛖ", F: "ᚠ", G: "ᚷ", H: "ᚺ", I: "ᛁ", J: "ᛃ", K: "ᚲ", L: "ᛚ", M: "ᛗ",
  N: "ᚾ", O: "ᛟ", P: "ᛈ", Q: "ᚲ", R: "ᚱ", S: "ᛊ", T: "ᛏ", U: "ᚢ", V: "ᚹ", W: "ᚹ", X: "ᛉ", Y: "ᛃ", Z: "ᛉ",
};
const STONES = [
  ["#ffc061", "#e7862a", "#9b4a12"],
  ["#ffad4d", "#d96a1d", "#87330c"],
  ["#f6c27a", "#cf8a3c", "#7c4a1c"],
  ["#ff9a5c", "#d2552a", "#7a240d"],
] as const;

export const runeOf = (name: string) => FUTHARK[name.replace(/[^a-z]/gi, "").charAt(0).toUpperCase()] ?? "ᚱ";

function seed(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function RuneAvatar({ name, className = "" }: { name: string; className?: string }) {
  const k = seed(name);
  const [hi, mid, lo] = STONES[k % STONES.length]!;
  const id = `ra${k.toString(36)}`;
  const tilt = ((k >> 3) % 9) - 4;
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={`${name} rune stone`}>
      <defs>
        <radialGradient id={`${id}b`} cx="50%" cy="78%" r="80%">
          <stop offset="0" stopColor="#7a2a08" />
          <stop offset="0.45" stopColor="#2a120a" />
          <stop offset="1" stopColor="#120c0a" />
        </radialGradient>
        <linearGradient id={`${id}s`} x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor={hi} />
          <stop offset="1" stopColor={mid} />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill={`url(#${id}b)`} />
      <path d="M0 84 C22 78 34 92 52 86 S84 74 100 82" stroke="#ff8a2a" strokeOpacity="0.55" strokeWidth="1.6" fill="none" />
      <g transform={`rotate(${tilt} 50 50)`}>
        <polygon points="51,13 81,31 79,69 49,88 20,71 21,32" fill={lo} />
        <polygon points="51,20 74,34 72,65 49,80 27,66 28,37" fill={`url(#${id}s)`} />
        <text x="50" y="61" textAnchor="middle" fontSize="34" fill="#fff4dc" style={{ fontFamily: "var(--font-runic)", filter: "drop-shadow(0 0 3px #ffb347)" }}>
          {runeOf(name)}
        </text>
      </g>
    </svg>
  );
}
