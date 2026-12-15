"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const LavaArt = dynamic(() => import("./lava-art"), { ssr: false });

/** True once the browser can run WebGL2 and the visitor has not asked for less motion. */
export function useCanAnimate(delay = 0) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("WebGL2RenderingContext" in window)) return;
    const t = window.setTimeout(() => setOk(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return ok;
}

/**
 * The day and night artwork, painted first, then brought to life by the lava shader.
 * Both pictures are lazy: the hidden theme's one is not fetched until the theme switches,
 * and the shader paints from these same elements instead of downloading its own copies.
 */
export function ArtBackdrop({ focus = [0.7, 0.5], priority = false }: { focus?: [number, number]; priority?: boolean }) {
  const live = useCanAnimate(0);
  const day = useRef<HTMLImageElement>(null);
  const night = useRef<HTMLImageElement>(null);
  const pos = { objectPosition: `${focus[0] * 100}% ${focus[1] * 100}%` };
  const fetchPriority = priority ? "high" : "auto";
  return (
    <>
      <Image ref={day} src="/artwork-light.jpg" alt="" fill loading="lazy" fetchPriority={fetchPriority} sizes="100vw" style={pos} className="-z-20 object-cover dark:hidden max-md:!object-[86%_50%]" />
      <Image ref={night} src="/artwork-dark.jpg" alt="" fill loading="lazy" fetchPriority={fetchPriority} sizes="100vw" style={pos} className="-z-20 hidden object-cover dark:block max-md:!object-[86%_50%]" />
      {live ? (
        <div className="absolute inset-0 -z-20">
          <LavaArt focus={focus} day={day} night={night} />
        </div>
      ) : null}
    </>
  );
}
