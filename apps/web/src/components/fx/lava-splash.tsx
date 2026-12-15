"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { STATE_RUNE, STATES } from "@/lib/lifecycle";
import { FACE, RIM, Z, cap, chip, dotTexture, inset, loft, stoneTextures } from "./stone-geo";

export const STONES = [
  { glyph: "ᚱ", name: "Raido", meaning: "the ride", label: "RUNE4663" },
  ...STATES.map((s) => ({ glyph: STATE_RUNE[s].glyph, name: STATE_RUNE[s].name, meaning: STATE_RUNE[s].meaning, label: s })),
];
// Where the stones float, as a share of the visible half-width and half-height. The bottom band stays clear for the prompt.
const WIDE = [[-0.62, 0.34], [-0.2, 0.5], [0.3, 0.44], [0.7, 0.12], [0.44, -0.3], [-0.04, -0.06], [-0.6, -0.26]];
const TALL = [[-0.5, 0.58], [0.4, 0.62], [-0.04, 0.3], [0.56, 0.06], [-0.56, 0.02], [0.38, -0.3], [-0.3, -0.34]];
const SIZE = [0.74, 0.6, 0.64, 0.58, 0.62, 0.7, 0.6];

const VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vP = w.xy;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Molten rock seen from above: domain-warped flow under a cracked crust of cooling plates.
const FRAG = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uTime, uDive, uIntro;
uniform vec2 uMouse, uDivePos;
uniform vec4 uStone[7];
uniform vec3 uBurst;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
  return s;
}
// x: distance to the nearest cell center, y: distance to the nearest border.
vec2 cells(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p), mr = vec2(0), mg = vec2(0);
  float md = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), o = h22(i + g);
    o = 0.5 + 0.38 * sin(t + 6.2831 * o);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < md) { md = d; mr = r; mg = g; }
  }
  float bd = 8.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = mg + vec2(x, y), o = h22(i + g);
    o = 0.5 + 0.38 * sin(t + 6.2831 * o);
    vec2 r = g + o - f;
    if (dot(mr - r, mr - r) > 0.0001) bd = min(bd, dot(0.5 * (mr + r), normalize(r - mr)));
  }
  return vec2(sqrt(md), bd);
}
vec3 ramp(float h) {
  vec3 c = mix(vec3(0.05, 0.018, 0.012), vec3(0.32, 0.05, 0.015), smoothstep(0.0, 0.3, h));
  c = mix(c, vec3(0.86, 0.2, 0.03), smoothstep(0.25, 0.55, h));
  c = mix(c, vec3(1.0, 0.52, 0.1), smoothstep(0.5, 0.8, h));
  return mix(c, vec3(1.0, 0.92, 0.7), smoothstep(0.82, 1.05, h));
}

void main() {
  vec2 p = vP;
  float t = uTime;
  // The dive spins the lava into a funnel around the chosen stone.
  vec2 dv = p - uDivePos;
  float dd = length(dv);
  float sw = uDive * 2.4 / (dd + 0.35);
  p = uDivePos + mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * dv * (1.0 - 0.35 * uDive);

  vec2 q = vec2(fbm(p * 0.32 + vec2(0.0, t * 0.05)), fbm(p * 0.32 + vec2(5.2, 1.3) - t * 0.04));
  vec2 r = vec2(fbm(p * 0.32 + 3.2 * q + vec2(1.7, 9.2) + t * 0.03), fbm(p * 0.32 + 3.2 * q + vec2(8.3, 2.8) - t * 0.025));
  float f = fbm(p * 0.32 + 3.6 * r);

  vec2 c = cells(p * 0.85 + r * 1.1, t * 0.18);
  float crack = 1.0 - smoothstep(0.0, 0.05 + 0.12 * f, c.y);
  float plate = smoothstep(0.1, 0.55, c.x);
  float heat = smoothstep(0.42, 0.9, f) * 0.9;
  heat = max(heat, crack * (0.5 + 0.6 * f));
  heat *= 1.0 - 0.35 * plate * (1.0 - heat);

  // Stones push rings through the melt; a hovered stone heats the pool under it.
  for (int i = 0; i < 7; i++) {
    vec4 s = uStone[i];
    float d = length(vP - s.xy);
    float wave = sin(d * 10.0 - t * 2.6 + float(i)) * exp(-d * 1.6) * smoothstep(0.35, 0.7, d);
    heat += wave * (0.07 + 0.12 * s.w) + exp(-d * d * 1.6) * (0.08 + 0.55 * s.w);
    heat -= exp(-d * d * 9.0) * 0.25 * (1.0 - s.w);
  }
  float dm = length(vP - uMouse);
  heat += exp(-dm * dm * 1.2) * 0.32 + sin(dm * 12.0 - t * 4.0) * exp(-dm * 2.2) * 0.06;
  float age = t - uBurst.z;
  float db = length(vP - uBurst.xy);
  heat += smoothstep(0.35, 0.0, abs(db - age * 3.2)) * exp(-age * 1.6) * 0.8;

  heat = heat * (0.25 + 0.75 * uIntro) + uDive * (0.9 + 1.6 * exp(-dd * dd * 0.6));
  vec3 col = ramp(clamp(heat, 0.0, 1.1));
  col += vec3(1.0, 0.45, 0.1) * pow(max(heat - 0.8, 0.0), 2.0) * 0.6;
  // Darker toward the far edge of the pool so the stones carry the eye.
  col *= 1.0 - 0.45 * smoothstep(4.0, 11.0, length(vP));
  gl_FragColor = vec4(col, 1.0);
}`;

function glyphTexture(glyph: string, family: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.font = `176px ${family}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "#ff8a1a";
  g.shadowBlur = 26;
  g.fillStyle = "#ffcc6e";
  g.fillText(glyph, 128, 138);
  g.shadowBlur = 6;
  g.shadowColor = "#fff2c8";
  g.fillStyle = "#fff8e6";
  g.fillText(glyph, 128, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * The gate: rune stones adrift on a lava lake, seen from above. Picking one sinks it,
 * the lake spins into a funnel and the camera dives after it. onDived fires once the screen is molten.
 */
export default function LavaSplash({ onDived, onReady, onPick }: { onDived: (x: number, y: number) => void; onReady: () => void; onPick: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const flash = useRef<HTMLDivElement>(null);
  const api = useRef<{ dive: (i: number) => void; hover: (i: number) => void }>(null);
  const [hovered, setHovered] = useState(-1);
  const [diving, setDiving] = useState(false);
  const cbs = useRef({ onDived, onReady });
  cbs.current = { onDived, onReady };

  useEffect(() => {
    const el = host.current!;
    let dead = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.domElement.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-1000";
    el.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0c0503");
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 60);
    const C0 = new THREE.Vector3(0, -2.4, 12.5);
    camera.position.copy(C0);
    const look = new THREE.Vector3();
    camera.lookAt(look);

    const lavaMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uDive: { value: 0 },
        uIntro: { value: 0 },
        uMouse: { value: new THREE.Vector2(99, 99) },
        uDivePos: { value: new THREE.Vector2() },
        uStone: { value: Array.from({ length: 7 }, () => new THREE.Vector4(99, 99, 0, 0)) },
        uBurst: { value: new THREE.Vector3(0, 0, -99) },
      },
      toneMapped: false,
    });
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(44, 34, 1, 1), lavaMat);
    scene.add(lava);

    // One stone body shared by all seven; each gets its own glowing glyph on top.
    const face = chip(FACE, 3, 0.07), outer = inset(face, -RIM);
    const bodyGeo = loft([[face, Z], [outer, Z - RIM], [outer, -(Z - RIM)], [face, -Z]]);
    const topGeo = cap(face, [], Z);
    const glyphGeo = new THREE.PlaneGeometry(1.7, 1.7).translate(0, 0, Z + 0.006);
    const { map, bump } = stoneTextures(512);
    const stoneMat = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.4, roughness: 0.85, side: THREE.DoubleSide });
    const hemi = new THREE.HemisphereLight("#ffd2a6", "#ff5a12", 1.25);
    const key = new THREE.DirectionalLight("#fff0dc", 1.6);
    key.position.set(-4, 5, 9);
    const hoverLight = new THREE.PointLight("#ffb060", 0, 4, 2);
    scene.add(hemi, key, hoverLight);

    const fam = getComputedStyle(document.documentElement).getPropertyValue("--font-runic").trim() || "serif";
    const glyphMats: THREE.MeshBasicMaterial[] = [];
    const stones = STONES.map((s, i) => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false });
      glyphMats.push(mat);
      g.add(new THREE.Mesh(bodyGeo, stoneMat), new THREE.Mesh(topGeo, stoneMat), new THREE.Mesh(glyphGeo, mat));
      g.scale.setScalar(SIZE[i]! * 0.62);
      g.rotation.z = (i * 1.7) % (Math.PI * 2);
      scene.add(g);
      return { g, mat, home: new THREE.Vector2(), hover: 0, phase: i * 1.37, sink: 0 };
    });
    document.fonts
      .load(`176px ${fam}`, STONES.map((s) => s.glyph).join(""))
      .catch(() => [])
      .then(() => {
        if (dead) return;
        stones.forEach((s, i) => {
          s.mat.map = glyphTexture(STONES[i]!.glyph, fam);
          s.mat.needsUpdate = true;
        });
      });

    // Sparks lifting off the lake.
    const N = 140;
    const sp = new Float32Array(N * 3), vel = new Float32Array(N);
    const reseed = (i: number, z = Math.random() * 3) => {
      sp.set([(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 10, z], i * 3);
      vel[i] = 0.25 + Math.random() * 0.6;
    };
    for (let i = 0; i < N; i++) reseed(i);
    const sparkGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(sp, 3));
    const dot = dotTexture();
    const sparkMat = new THREE.PointsMaterial({ size: 0.09, map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    scene.add(new THREE.Points(sparkGeo, sparkMat));

    let W = 1, H = 1, halfW = 1, halfH = 1;
    const fit = () => {
      W = el.clientWidth;
      H = el.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, W * H > 2_000_000 ? 1 : 1.5));
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      camera.fov = W / H < 0.8 ? 52 : 40;
      camera.updateProjectionMatrix();
      const dist = C0.length();
      halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * dist * 0.92;
      halfW = halfH * camera.aspect;
      const layout = W / H < 0.8 ? TALL : WIDE;
      stones.forEach((s, i) => s.home.set(layout[i]![0]! * halfW, layout[i]![1]! * halfH + 0.25));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);

    // Pointer on the lake, found by casting onto the z = 0 plane.
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), hit = new THREE.Vector3();
    const toLake = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.ray.intersectPlane(plane, hit) ? hit : null;
    };
    const onMove = (e: PointerEvent) => {
      const p = toLake(e.clientX, e.clientY);
      if (p) lavaMat.uniforms.uMouse!.value.set(p.x, p.y);
    };
    const onDown = (e: PointerEvent) => {
      const p = toLake(e.clientX, e.clientY);
      if (p) lavaMat.uniforms.uBurst!.value.set(p.x, p.y, clock.getElapsedTime());
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);

    const clock = new THREE.Clock();
    let hoverIdx = -1;
    let dive: { i: number; at: number; from: THREE.Vector3 } | null = null;
    let dived = false;
    api.current = {
      hover: (i) => (hoverIdx = i),
      dive: (i) => {
        if (dive) return;
        dive = { i, at: clock.getElapsedTime(), from: camera.position.clone() };
        const s = stones[i]!.g.position;
        lavaMat.uniforms.uDivePos!.value.set(s.x, s.y);
      },
    };

    const v = new THREE.Vector3();
    let raf = 0, first = true, visible = true, last = 0;
    const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting));
    io.observe(el);
    const frame = () => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      const t = clock.getElapsedTime();
      const dt = Math.min(t - last, 0.05);
      last = t;
      const intro = ease(clamp01(t / 1.6));
      lavaMat.uniforms.uTime!.value = t + 40;
      lavaMat.uniforms.uIntro!.value = intro;

      const k = dive ? clamp01((t - dive.at) / 1.75) : 0;
      stones.forEach((s, i) => {
        const rise = ease(clamp01((t - 0.35 - i * 0.12) / 1.1));
        s.hover += ((hoverIdx === i && !dive ? 1 : 0) - s.hover) * Math.min(1, dt * 9);
        const chosen = dive?.i === i;
        s.sink = chosen ? ease(clamp01((k - 0.18) / 0.5)) : 0;
        const wob = Math.sin(t * 0.9 + s.phase);
        s.g.position.set(
          s.home.x + Math.cos(t * 0.21 + s.phase) * 0.18,
          s.home.y + Math.sin(t * 0.17 + s.phase * 2) * 0.14,
          -0.9 + rise * 0.95 + wob * 0.05 + s.hover * 0.3 + (chosen ? Math.sin(Math.min(k, 0.18) / 0.18 * Math.PI) * 0.35 : 0) - s.sink * 1.5,
        );
        s.g.rotation.x = Math.sin(t * 0.7 + s.phase) * 0.06 + s.hover * 0.1;
        s.g.rotation.y = Math.cos(t * 0.6 + s.phase) * 0.06;
        s.g.rotation.z += dt * (0.05 + s.hover * 0.5 + (chosen ? k * 6 : 0)) * (i % 2 ? 1 : -1);
        s.g.scale.setScalar(SIZE[i]! * 0.62 * (1 + s.hover * 0.08));
        s.mat.opacity = 0.75 + 0.25 * Math.sin(t * 2 + s.phase) * (1 - s.hover) + s.hover * 0.25;
        s.mat.color.setScalar(1 + s.hover * 0.8 + (chosen ? 1.5 : 0));
        lavaMat.uniforms.uStone!.value[i]!.set(s.g.position.x, s.g.position.y, 0, Math.max(s.hover, chosen ? 1 : 0));

        // Keep the accessible button over its stone.
        const b = btns.current[i];
        if (b) {
          v.copy(s.g.position).project(camera);
          const x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
          v.set(s.g.position.x + 1.1 * s.g.scale.x, s.g.position.y, s.g.position.z).project(camera);
          const rad = Math.abs((v.x * 0.5 + 0.5) * W - x);
          b.style.transform = `translate(${x - rad}px, ${y - rad}px)`;
          b.style.width = b.style.height = `${rad * 2}px`;
        }
      });
      const hs = hoverIdx >= 0 ? stones[hoverIdx] : null;
      hoverLight.intensity += ((hs && !dive ? 3 : 0) - hoverLight.intensity) * Math.min(1, dt * 8);
      if (hs) hoverLight.position.set(hs.g.position.x, hs.g.position.y - 0.4, 1.4);

      for (let i = 0; i < N; i++) {
        sp[i * 3 + 2]! += vel[i]! * dt * (1 + k * 6);
        sp[i * 3]! += Math.sin(t + i) * dt * 0.1;
        if (sp[i * 3 + 2]! > 4) reseed(i, 0);
      }
      sparkGeo.attributes.position!.needsUpdate = true;
      sparkMat.opacity = 0.9 * intro;

      if (dive) {
        const s = stones[dive.i]!.g.position;
        const m = ease(clamp01((k - 0.12) / 0.88));
        lavaMat.uniforms.uDive!.value = ease(clamp01((k - 0.2) / 0.8));
        camera.position.lerpVectors(dive.from, v.set(s.x, s.y - 0.25, 0.45), m);
        look.set(s.x * m, s.y * m, 0);
        camera.fov = THREE.MathUtils.lerp(W / H < 0.8 ? 52 : 40, 78, m * m);
        camera.updateProjectionMatrix();
        if (flash.current) flash.current.style.opacity = String(clamp01((k - 0.58) / 0.38));
        if (k >= 1 && !dived) {
          dived = true;
          const p = s.clone().project(camera);
          cbs.current.onDived(((p.x * 0.5 + 0.5) * W) || W / 2, ((-p.y * 0.5 + 0.5) * H) || H / 2);
        }
      }
      camera.lookAt(look);
      renderer.render(scene, camera);
      if (first) {
        first = false;
        renderer.domElement.style.opacity = "1";
        cbs.current.onReady();
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      [lava.geometry, bodyGeo, topGeo, glyphGeo, sparkGeo].forEach((g) => g.dispose());
      [lavaMat, stoneMat, sparkMat, ...glyphMats].forEach((m) => m.dispose());
      glyphMats.forEach((m) => m.map?.dispose());
      [map, bump, dot].forEach((t) => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  const pick = (i: number) => {
    setDiving(true);
    setHovered(-1);
    onPick();
    api.current?.dive(i);
  };

  return (
    <div ref={host} className="absolute inset-0 overflow-hidden">
      <div className={`absolute inset-0 transition-opacity duration-300 ${diving ? "pointer-events-none opacity-0" : ""}`}>
        {STONES.map((s, i) => (
          <button
            key={s.name}
            ref={(b) => {
              btns.current[i] = b;
            }}
            type="button"
            aria-label={`Enter through ${s.name}, ${s.meaning}`}
            onPointerEnter={() => (api.current?.hover(i), setHovered(i))}
            onPointerLeave={() => (api.current?.hover(-1), setHovered(-1))}
            onFocus={() => (api.current?.hover(i), setHovered(i))}
            onBlur={() => (api.current?.hover(-1), setHovered(-1))}
            onClick={() => pick(i)}
            className="group absolute left-0 top-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#ffd9a0]/70"
            style={{ width: 0, height: 0 }}
          >
            <span
              className={`pointer-events-none absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#ffd9a0]/25 bg-[#1a0904]/80 px-3 py-1.5 text-[13px] text-[#ffe6c4] backdrop-blur transition-[opacity,transform] duration-200 ${hovered === i ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}
            >
              <span className="font-rune text-[#ffb347]">{s.glyph}</span> {s.name} · {s.label}
            </span>
          </button>
        ))}
      </div>
      <div ref={flash} className="pointer-events-none absolute inset-0 opacity-0" style={{ background: "radial-gradient(circle at 50% 55%, #fff6dc 0%, #ffc15a 24%, #ff6a14 52%, #8c1e04 100%)" }} />
    </div>
  );
}
