import { STATE_RUNE, type State } from "@/lib/lifecycle";

/** Signature detail: a lifecycle state carved as a small rune keycap. Used for lifecycle states only. */
export function RuneTag({ state, active = true, size = "sm" }: { state: State; active?: boolean; size?: "sm" | "md" }) {
  const r = STATE_RUNE[state];
  const box = size === "md" ? "h-8 min-w-8 text-[18px]" : "h-6 min-w-6 text-[14px]";
  return (
    <span className="inline-flex items-center gap-2" title={`${r.name}: ${r.meaning}`}>
      <span
        aria-hidden
        className={`${box} inline-grid place-items-center rounded-[6px] border font-rune leading-none ${
          active ? "border-accent/50 bg-accent/12 text-accent-ink" : "border-line bg-raised text-fg-3"
        }`}
      >
        {r.glyph}
      </span>
      <span className={active ? "text-fg" : "text-fg-3"}>{state}</span>
    </span>
  );
}
