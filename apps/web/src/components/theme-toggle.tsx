"use client";

import { Moon, Sun } from "lucide-react";
import { useDarkMode } from "./providers";

export function ThemeToggle() {
  const dark = useDarkMode();
  const flip = () => {
    const root = document.documentElement;
    const next = !root.classList.contains("dark");
    const apply = async () => {
      root.classList.toggle("dark", next);
      try {
        localStorage.setItem("rune4663-theme", next ? "dark" : "light");
      } catch {}
      // Let React re-render the theme-dependent widgets before the new frame is captured.
      await new Promise((r) => setTimeout(r, 20));
    };
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return void apply();
    root.dataset.themeSwitch = "";
    document.startViewTransition(apply).finished.finally(() => delete root.dataset.themeSwitch);
  };
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="group grid size-10 place-items-center rounded-full border border-line bg-surface/70 text-fg-2 backdrop-blur-xl transition-[color,transform,background-color] duration-150 hover:-translate-y-px hover:bg-surface hover:text-fg active:scale-[0.96]"
    >
      <span className="transition-transform duration-500 ease-out group-hover:rotate-[24deg]">
        {dark ? <Sun size={17} strokeWidth={1.5} /> : <Moon size={17} strokeWidth={1.5} />}
      </span>
    </button>
  );
}
