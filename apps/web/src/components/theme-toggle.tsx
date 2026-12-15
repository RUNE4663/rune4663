"use client";

import { Moon, Sun } from "lucide-react";
import { useDarkMode } from "./providers";

export function ThemeToggle() {
  const dark = useDarkMode();
  const flip = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("rune4663-theme", next ? "dark" : "light");
    } catch {}
  };
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="grid size-9 place-items-center rounded-[10px] text-fg-2 transition-colors duration-150 hover:bg-raised hover:text-fg active:scale-[0.97]"
    >
      {dark ? <Sun size={18} strokeWidth={1.5} /> : <Moon size={18} strokeWidth={1.5} />}
    </button>
  );
}
