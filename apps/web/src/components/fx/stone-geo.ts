import * as THREE from "three";

export type V2 = [number, number];

// Traced from the RUNE4663 logo: an irregular hexagonal stone with a chamfered rim and a carved Raido (R).
export const FACE: V2[] = [[0.04, 1.5], [1.1, 0.84], [1.0, -0.8], [-0.04, -1.5], [-1.1, -0.72], [-1.02, 0.94]];
export const fit = (p: V2[]): V2[] => p.map(([x, y]) => [x * 0.85 + 0.01, y * 0.85 - 0.03]);
export const RUNE = fit([[-0.62, -1.05], [-0.42, -1.05], [-0.42, -0.3], [0.16, -1.05], [0.413, -1.05], [-0.358, -0.053], [0.6, 0.06], [-0.62, 1.12]]);
export const ISLAND = fit([[-0.42, 0.141], [0.127, 0.206], [-0.42, 0.681]]);

export const Z = 0.38; // half thickness at the face
export const RIM = 0.2; // chamfer width and depth
export const GROOVE = 0.1; // carving depth
export const WALL = 0.035; // groove walls lean in by this much

export const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const area = (p: V2[]) => p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length]![1] - p[(i + 1) % p.length]![0] * y, 0) / 2;

/** Moves every edge inward by d (outward when d < 0), mitering corners. */
export function inset(p: V2[], d: number): V2[] {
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
export function chip(p: V2[], seg: number, amp: number): V2[] {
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
export function loft(rings: [V2[], number, THREE.Color?][]) {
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

export function cap(outline: V2[], holes: V2[][], z: number) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes = holes.map((h) => new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ShapeGeometry(s);
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 3.4 + 0.5, p.getY(i) / 3.4 + 0.5);
  g.translate(0, 0, z);
  return g;
}

export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
  const h = (a: number, b: number) => hash(a * 57 + b * 131);
  return (1 - w) * ((1 - u) * h(xi, yi) + u * h(xi + 1, yi)) + w * ((1 - u) * h(xi, yi + 1) + u * h(xi + 1, yi + 1));
}

/** Painted sandstone: warm mottling, fine grain and hairline cracks, plus a matching bump map. */
export function stoneTextures(size = 1024) {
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

export function dotTexture() {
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

