"use client";

import { useEffect, useState } from "react";

/** Sticky table of contents that follows the reader down the page. */
export function DocNav({ items }: { items: { id: string; title: string; glyph: string }[] }) {
  const [active, setActive] = useState(items[0]?.id);
  useEffect(() => {
    const seen = new Map<string, boolean>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = items.find((i) => seen.get(i.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-90px 0px -60% 0px" },
    );
    for (const i of items) {
      const el = document.getElementById(i.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [items]);

  return (
    <nav aria-label="Docs" className="lg:sticky lg:top-24 lg:max-h-[calc(100svh-120px)] lg:overflow-y-auto">
      <p className="kicker">On this page</p>
      <ol className="mt-4 flex gap-1 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
        {items.map((i) => (
          <li key={i.id} className="shrink-0">
            <a
              href={`#${i.id}`}
              aria-current={active === i.id ? "location" : undefined}
              className={`group flex items-center gap-3 rounded-full px-3 py-1.5 text-[14px] transition-colors duration-150 lg:rounded-[10px] ${active === i.id ? "bg-surface text-fg shadow-[inset_0_0_0_1px_var(--heat-line)]" : "text-fg-3 hover:bg-surface/60 hover:text-fg"}`}
            >
              <span className={`w-4 text-center font-rune text-[15px] transition-colors ${active === i.id ? "text-accent-ink" : "text-fg-3 group-hover:text-accent-ink"}`} aria-hidden>{i.glyph}</span>
              {i.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
