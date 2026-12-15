"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

type V2 = [number, number];

// Traced from the RUNE4663 logo: an irregular hexagonal stone with a chamfered rim and a carved Raido (R).
const FACE: V2[] = [[0.04, 1.5], [1.1, 0.84], [1.0, -0.8], [-0.04, -1.5], [-1.1, -0.72], [-1.02, 0.94]];
const fit = (p: V2[]): V2[] => p.map(([x, y]) => [x * 0.85 + 0.01, y * 0.85 - 0.03]);
const RUNE = fit([[-0.62, -1.05], [-0.42, -1.05], [-0.42, -0.3], [0.16, -1.05], [0.413, -1.05], [-0.358, -0.053], [0.6, 0.06], [-0.62, 1.12]]);
const ISLAND = fit([[-0.42, 0.141], [0.127, 0.206], [-0.42, 0.681]]);

const Z = 0.38; // half thickness at the face
const RIM = 0.2; // chamfer width and depth
const GROOVE = 0.1; // carving depth
const WALL = 0.035; // groove walls lean in by this much

const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const area = (p: V2[]) => p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * y, 0) / 2;

/** Moves every edge inward by d (outward when d < 0), mitering corners. */
function inset(p: V2[], d: number): V2[] {
  const s = Math.sign(area(p));
  const n = (u: V2, v: V2): V2 => {
    const dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy);
    return [(-dy / l) * s, (dx / l) * s];
  };
  return p.map((c, i) => {
    const n1 = n(p[(i + p.length - 1) % p.length]!, c), n2 = n(c, p[(i + 1) % p.length]!);
    const k = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [c[0] + (n1[0] + n2[0]) * k, c[1] + (n1[1] + n2[1]) * k];
  });
}

/** Splits each edge and nudges the new points sideways so the rim reads as chipped stone. */
function chip(p: V2[], seg: number, amp: number): V2[] {
  return p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    return Array.from({ length: seg }, (_, k): V2 => {
      const j = k === 0 ? 0 : (hash(i * 13 + k) - 0.5) * amp;
      return [a[0] + (dx * k) / seg + (-dy / l) * j, a[1] + (dy * k) / seg + (dx / l) * j];
    });
  });
}

/** Triangle soup between two rings, with box-projected UVs and optional per-ring colors. */
function loft(rings: [V2[], number, THREE.Color?][]) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [];
  const put = (v: number[], c?: THREE.Color) => {
    pos.push(...v);
    if (c) col.push(c.r, c.g, c.b);
  };
  for (let r = 0; r < rings.length - 1; r++) {
    const [A, za, ca] = rings[r]!, [B, zb, cb] = rings[r + 1]!;
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length;
      const a0 = [...A[i]!, za], a1 = [...A[j]!, za], b0 = [...B[i]!, zb], b1 = [...B[j]!, zb];
      for (const [p, q, s, cp, cq, cs] of [[a0, a1, b1, ca, ca, cb], [a0, b1, b0, ca, cb, cb]] as const) {
        put(p, cp), put(q, cq), put(s, cs);
        const n = new THREE.Vector3(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!).cross(new THREE.Vector3(s[0]! - p[0]!, s[1]! - p[1]!, s[2]! - p[2]!));
        const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
        for (const v of [p, q, s]) {
          const [x, y, z] = v as unknown as [number, number, number];
          if (az >= ax && az >= ay) uv.push(x / 3.4 + 0.5, y / 3.4 + 0.5);
          else if (ax >= ay) uv.push(z / 3.4 + 0.5, y / 3.4 + 0.5);
          else uv.push(x / 3.4 + 0.5, z / 3.4 + 0.5);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (col.length) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function cap(outline: V2[], holes: V2[][], z: number) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ShapeGeometry(s);
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3.4 + 0.5, p.getY(i) / 3.4 + 0.5);
  g.translate(0, 0, z);
  return g;
}

function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
  const h = (a: number, b: number) => hash(a * 57 + b * 131);
  return (1 - w) * ((1 - u) * h(xi, yi) + u * h(xi + 1, yi)) + w * ((1 - u) * h(xi, yi + 1) + u * h(xi + 1, yi + 1));
}

/** Painted sandstone: warm mottling, fine grain and hairline cracks, plus a matching bump map. */
function stoneTextures(size = 1024) {
  const color = document.createElement("canvas"), bump = document.createElement("canvas");
  color.width = color.height = bump.width = bump.height = size;
  const cc = color.getContext("2d")!, bc = bump.getContext("2d")!;
  const ci = cc.createImageData(size, size), bi = bc.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const m = noise(x / 160, y / 160) * 0.6 + noise(x / 48, y / 48) * 0.3 + noise(x / 12, y / 12) * 0.1;
      const grain = hash(x * 3 + y * 1031) * 0.06;
      const t = 0.88 + (m - 0.5) * 0.34 + grain;
      const i = (y * size + x) * 4;
      ci.data[i] = Math.min(255, 236 * t);
      ci.data[i + 1] = Math.min(255, 128 * t);
      ci.data[i + 2] = Math.min(255, 34 * t);
      ci.data[i + 3] = 255;
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = 150 + (m - 0.5) * 120 + grain * 400;
      bi.data[i + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0);
  bc.putImageData(bi, 0, 0);
  // Cracks start near the rim and wander inward, branching once in a while.
  let seed = 7;
  const rnd = () => hash(seed++);
  const crack = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    const pts: [number, number][] = [[x, y]];
    for (let s = 0; s < len; s++) {
      ang += (rnd() - 0.5) * 0.9;
      x += Math.cos(ang) * 9;
      y += Math.sin(ang) * 9;
      pts.push([x, y]);
      if (depth < 1 && rnd() < 0.05) crack(x, y, ang + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd() * 0.6), len * 0.45, w * 0.7, depth + 1);
    }
    for (const [ctx, style, lw, dx] of [
      [cc, "rgba(255,214,150,0.45)", w * 0.7, 1.4],
      [cc, "rgba(110,40,4,0.85)", w, 0],
      [bc, "rgb(20,20,20)", w * 2.2, 0],
    ] as const) {
      ctx.strokeStyle = style;
      ctx.lineWidth = lw;
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach(([px, py], k) => (k ? ctx.lineTo(px + dx, py + dx) : ctx.moveTo(px + dx, py + dx)));
      ctx.stroke();
    }
  };
  for (let k = 0; k < 16; k++) {
    const a = rnd() * Math.PI * 2;
    crack(size / 2 + Math.cos(a) * size * 0.36, size / 2 + Math.sin(a) * size * 0.4, a + Math.PI + (rnd() - 0.5) * 1.2, 8 + rnd() * 18, 1.6 + rnd() * 1.4, 0);
  }
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return { map, bump: new THREE.CanvasTexture(bump) };
}

/** Soft light spilling out of the carving, drawn once and blended additively over the face. */
function haloTexture(size = 512, span = 2.8) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const tx = (p: V2[]) => p.map(([x, y]) => [((x / span) + 0.5) * size, (0.5 - y / span) * size] as const);
  g.filter = `blur(${size * 0.035}px)`;
  g.fillStyle = "#ffb04a";
  g.beginPath();
  for (const poly of [tx(RUNE), tx(ISLAND)]) poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.fill("evenodd");
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,240,200,1)");
  r.addColorStop(0.35, "rgba(255,160,60,0.8)");
  r.addColorStop(1, "rgba(255,90,20,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export default function RuneStone3D({ dark, onReady }: { dark: boolean; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.domElement.style.opacity = "0";
    renderer.domElement.style.transition = "opacity 900ms cubic-bezier(0.22,1,0.36,1)";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    scene.environment = env;
    scene.environmentIntensity = 0.25;
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.set(0, 0, 8.4);

    // Geometry: face with the carving cut out, chamfered rim, sides, back, and the glowing groove.
    const face = chip(FACE, 3, 0.07);
    const outer = inset(face, -RIM);
    const floorR = inset(RUNE, WALL), floorI = inset(ISLAND, -WALL);
    const geos = {
      front: cap(face, [RUNE], Z),
      island: cap(ISLAND, [], Z),
      body: loft([[face, Z], [outer, Z - RIM], [outer, -(Z - RIM)], [face, -Z]]),
      back: cap(face, [], -Z),
      walls: loft([[RUNE, Z, new THREE.Color("#d9822c")], [floorR, Z - GROOVE, new THREE.Color("#fff1cf")]]),
      islandWalls: loft([[ISLAND, Z, new THREE.Color("#d9822c")], [floorI, Z - GROOVE, new THREE.Color("#fff1cf")]]),
      floor: cap(floorR, [floorI], Z - GROOVE),
      halo: new THREE.PlaneGeometry(2.8, 2.8).translate(0, 0, Z + 0.004),
    };
    const { map, bump } = stoneTextures();
    const stoneMat = new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 1.6, roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
    const wallMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    const floorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff6e2"), toneMapped: false });
    const haloTex = haloTexture();
    const haloMat = new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

    const stone = new THREE.Group();
    stone.add(
      new THREE.Mesh(geos.front, stoneMat),
      new THREE.Mesh(geos.island, stoneMat),
      new THREE.Mesh(geos.body, stoneMat),
      new THREE.Mesh(geos.back, stoneMat),
      new THREE.Mesh(geos.walls, wallMat),
      new THREE.Mesh(geos.islandWalls, wallMat),
      new THREE.Mesh(geos.floor, floorMat),
      new THREE.Mesh(geos.halo, haloMat),
    );
    const glow = new THREE.PointLight("#ffb050", 1.6, 2.6, 2);
    glow.position.set(0, 0, Z + 0.7);
    stone.add(glow);
    scene.add(stone);

    const hemi = new THREE.HemisphereLight("#ffd9b0", "#2a0e04", 0.45);
    const key = new THREE.DirectionalLight("#fff1dc", 1.9);
    key.position.set(-3, 4, 5);
    const lava = new THREE.PointLight("#ff7417", 10, 9, 2);
    lava.position.set(0.5, -2.6, 1.8);
    const rim = new THREE.DirectionalLight("#ff8a3a", 1.8);
    rim.position.set(3.5, 1.5, -3);
    scene.add(hemi, key, lava, rim);

    // Embers drifting up past the stone.
    const N = 70;
    const ep = new Float32Array(N * 3), speed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      ep.set([(Math.random() - 0.5) * 4.6, -2.6 + Math.random() * 5.2, (Math.random() - 0.5) * 2.4], i * 3);
      speed[i] = 0.18 + Math.random() * 0.4;
    }
    const emberGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(ep, 3));
    const dot = dotTexture();
    const emberMat = new THREE.PointsMaterial({ size: 0.07, map: dot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.85 });
    scene.add(new THREE.Points(emberGeo, emberMat));

    // Input: hover tilts, horizontal drag turns (vertical stays scroll), a tap strikes the rune.
    const tilt = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
    let drag: { x: number; yaw: number; moved: boolean } | null = null;
    let yaw = 0;
    let strikeAt = -1e9;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (drag) {
        if (Math.abs(e.clientX - drag.x) > 5) drag.moved = true;
        yaw = Math.max(-1.2, Math.min(1.2, drag.yaw + (e.clientX - drag.x) * 0.008));
        return;
      }
      if (e.pointerType !== "mouse") return;
      tilt.y = ((e.clientX - r.left) / r.width - 0.5) * 0.55;
      tilt.x = ((e.clientY - r.top) / r.height - 0.5) * 0.4;
    };
    const onDown = (e: PointerEvent) => {
      drag = { x: e.clientX, yaw, moved: false };
      el.setPointerCapture(e.pointerId);
    };
    const onUp = () => {
      if (drag && !drag.moved) strikeAt = performance.now();
      drag = null;
    };
    // A cancelled pointer is the browser taking over to scroll: no strike.
    const onCancel = () => {
      drag = null;
    };
    const onLeave = () => {
      tilt.x = tilt.y = 0;
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("pointerleave", onLeave);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Keep the whole stone in frame on narrow boxes.
      camera.position.z = 8.4 * Math.max(1, 0.82 / camera.aspect);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = Boolean(e?.isIntersecting)));
    io.observe(el);

    const clock = new THREE.Clock();
    let night = darkRef.current ? 1 : 0;
    let raf = 0, first = true;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(clock.getDelta(), 0.05);
      if (!visible || document.hidden) return;
      const t = clock.elapsedTime, now = performance.now();
      night += ((darkRef.current ? 1 : 0) - night) * Math.min(1, dt * 2.5);

      const s = Math.min(1, (now - strikeAt) / 1100);
      const spin = s < 1 ? (1 - (1 - s) ** 3) * Math.PI * 2 : 0;
      const flare = Math.exp(-(now - strikeAt) / 450);
      if (!drag) yaw *= 1 - Math.min(1, dt * 3);
      cur.x += (tilt.x - cur.x) * Math.min(1, dt * 4);
      cur.y += (tilt.y - cur.y) * Math.min(1, dt * 4);
      stone.rotation.set(-0.1 + cur.x + Math.cos(t * 0.5) * 0.04, 0.2 + cur.y + yaw + spin + Math.sin(t * 0.4) * 0.12, -0.08);
      stone.position.y = Math.sin(t * 0.9) * 0.07;

      const pulse = 0.5 + Math.sin(t * 1.6) * 0.5;
      haloMat.opacity = 0.24 + pulse * 0.1 + night * 0.12 + flare * 0.6;
      glow.intensity = 1.2 + pulse * 0.5 + night * 0.8 + flare * 5;
      key.intensity = 1.9 - night * 0.8;
      hemi.intensity = 0.45 - night * 0.15;
      lava.intensity = 8 + night * 12 + Math.sin(t * 1.7) * 2.5 + Math.sin(t * 4.3) * 1.2 + flare * 20;
      renderer.toneMappingExposure = 0.95 + night * 0.08;

      for (let i = 0; i < N; i++) {
        const k = i * 3;
        ep[k + 1]! += speed[i]! * dt * (1 + flare * 5);
        ep[k]! += Math.sin(t * 0.8 + i) * dt * 0.08;
        if (ep[k + 1]! > 2.7) {
          ep[k + 1] = -2.6;
          ep[k] = (Math.random() - 0.5) * 4.6;
        }
      }
      emberGeo.attributes.position!.needsUpdate = true;
      emberMat.opacity = 0.55 + night * 0.35;

      renderer.render(scene, camera);
      if (first) {
        first = false;
        renderer.domElement.style.opacity = "1";
        readyRef.current?.();
      }
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("pointerleave", onLeave);
      Object.values(geos).forEach((g) => g.dispose());
      [stoneMat, wallMat, floorMat, haloMat, emberMat].forEach((m) => m.dispose());
      [map, bump, haloTex, dot, env].forEach((t) => t.dispose());
      emberGeo.dispose();
      pmrem.dispose();
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      ref={host}
      className="absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing [&>canvas]:size-full"
      role="img"
      aria-label="The RUNE4663 rune stone in 3D. Drag to turn it, tap to strike the rune."
    />
  );
}
