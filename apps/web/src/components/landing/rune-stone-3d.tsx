"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FACE, GROOVE, ISLAND, RIM, RUNE, WALL, Z, cap, chip, dotTexture, inset, loft, stoneTextures, type V2 } from "@/components/fx/stone-geo";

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
      if (drag && !drag.moved) {
        strikeAt = performance.now();
        window.dispatchEvent(new Event("rune:erupt"));
      }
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
      renderer.forceContextLoss();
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
