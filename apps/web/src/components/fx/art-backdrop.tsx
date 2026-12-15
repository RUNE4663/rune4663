"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useState } from "react";

const LavaArt = dynamic(() => import("./lava-art"), { ssr: false });

/** True once the browser can run WebGL2 and the visitor has not asked for less motion. */
export function useCanAnimate(delay = 0) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (!document.createElement("canvas").getContext("webgl2")) return;
    } catch {
      return;
    }
    const t = window.setTimeout(() => setOk(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return ok;
}

/** The day and night artwork, painted first, then brought to life by the lava shader. */
export function ArtBackdrop({ focus = [0.7, 0.5], priority = false }: { focus?: [number, number]; priority?: boolean }) {
  const live = useCanAnimate(150);
  const pos = { objectPosition: `${focus[0] * 100}% ${focus[1] * 100}%` };
  return (
    <>
      <Image src="/artwork-light.jpg" alt="" fill priority={priority} sizes="100vw" style={pos} className="-z-20 object-cover dark:hidden" />
      <Image src="/artwork-dark.jpg" alt="" fill priority={priority} sizes="100vw" style={pos} className="-z-20 hidden object-cover dark:block" />
      {live ? (
        <div className="absolute inset-0 -z-20">
          <LavaArt focus={focus} />
        </div>
      ) : null}
    </>
  );
}
