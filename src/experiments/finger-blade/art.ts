import type { FruitKind, Kind } from "@/lib/blade/kinds";

/**
 * 과일·폭탄 그림 (설계서 5.8). 빛은 왼쪽 위에서 온다. 모든 그림은 중심 (0,0), 반지름 r(px) 기준.
 * 종류마다 통째 그림(WHOLE)과 단면 그림(FACE)이 있고, 오프스크린 캔버스에 한 번 그려 스프라이트로 찍는다.
 * 무늬의 난수는 종류마다 고정 씨앗이라 늘 같은 모양이 나온다.
 */

type Ctx = CanvasRenderingContext2D;
type Draw = (ctx: Ctx, r: number) => void;

const TAU = Math.PI * 2;

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 공통 도우미 ─────────────────────────────────────

/** 왼쪽 위가 밝은 방사형 그라데이션 */
function lit(ctx: Ctx, r: number, stops: [number, string][]): CanvasGradient {
  const g = ctx.createRadialGradient(-0.38 * r, -0.42 * r, r * 0.04, -0.08 * r, -0.08 * r, r * 1.18);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}

/** 오른쪽 아래 어두운 테두리. 이미 몸통으로 클립된 상태에서 부른다 */
function rimShade(ctx: Ctx, r: number, alpha: number, sy = 1): void {
  ctx.save();
  ctx.scale(1, sy);
  const g = ctx.createRadialGradient(-0.32 * r, -0.36 * r, r * 0.35, 0, 0, r * 1.08);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.62, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
  // 아래쪽 가장자리에 아주 옅은 반사광
  const b = ctx.createRadialGradient(0.35 * r, 0.75 * r, 0, 0.35 * r, 0.75 * r, r * 0.45);
  b.addColorStop(0, "rgba(255,255,255,0.08)");
  b.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = b;
  ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
  ctx.restore();
}

/** 흰 광택 타원 */
function gloss(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, alpha: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(255,255,255,${alpha})`);
  g.addColorStop(0.45, `rgba(255,255,255,${alpha * 0.45})`);
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function ellipse(ctx: Ctx, rx: number, ry: number, x = 0, y = 0, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}

/** 잎 하나: (x,y) 에서 rot 방향으로 len 만큼 뻗는다 */
function leaf(ctx: Ctx, x: number, y: number, len: number, wid: number, rot: number, light: string, dark: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.3, -wid * 1.1, len * 0.75, -wid * 0.9, len, 0);
  ctx.bezierCurveTo(len * 0.75, wid * 0.7, len * 0.3, wid * 0.9, 0, 0);
  const g = ctx.createLinearGradient(0, -wid, 0, wid);
  g.addColorStop(0, light);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "rgba(20,50,10,0.35)";
  ctx.lineWidth = Math.max(0.6, wid * 0.08);
  ctx.beginPath();
  ctx.moveTo(len * 0.05, 0);
  ctx.quadraticCurveTo(len * 0.5, -wid * 0.12, len * 0.92, 0);
  ctx.stroke();
  ctx.restore();
}

/** 원(또는 sy 로 눌린 타원) 안의 고른 난수 점 */
function inDisc(rnd: () => number, r: number, sy = 1): [number, number] {
  const a = rnd() * TAU;
  const d = Math.sqrt(rnd()) * r;
  return [Math.cos(a) * d, Math.sin(a) * d * sy];
}

/** 씨 하나: 뾰족한 쪽이 rot 방향 */
function seed(ctx: Ctx, x: number, y: number, len: number, wid: number, rot: number, color: string, shine = 0.35): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(len * 0.5, 0);
  ctx.bezierCurveTo(len * 0.2, -wid * 0.6, -len * 0.5, -wid * 0.6, -len * 0.5, 0);
  ctx.bezierCurveTo(-len * 0.5, wid * 0.6, len * 0.2, wid * 0.6, len * 0.5, 0);
  ctx.fillStyle = color;
  ctx.fill();
  if (shine > 0) {
    ctx.fillStyle = `rgba(255,255,255,${shine})`;
    ellipse(ctx, len * 0.14, wid * 0.14, -len * 0.18, -wid * 0.15);
    ctx.fill();
  }
  ctx.restore();
}

/** 가운데서 바깥으로 갈라진 조각들 (오렌지·레몬 단면) */
function segments(ctx: Ctx, r: number, n: number, inner: string, outer: string, rnd: () => number, gap = 0.035): void {
  const g = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * TAU + gap + (rnd() - 0.5) * 0.04;
    const a1 = ((i + 1) / n) * TAU - gap + (rnd() - 0.5) * 0.04;
    const mid = (a0 + a1) / 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(mid) * r * 0.09, Math.sin(mid) * r * 0.09);
    ctx.arc(0, 0, r, a0, a1);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    // 과육 알갱이 결: 중심으로 향하는 가는 선과 작은 물방울
    ctx.save();
    ctx.clip();
    for (let k = 0; k < 9; k++) {
      const a = a0 + (a1 - a0) * (0.12 + 0.76 * rnd());
      const d0 = r * (0.18 + 0.2 * rnd());
      const d1 = r * (0.6 + 0.38 * rnd());
      ctx.strokeStyle = k % 3 === 0 ? "rgba(255,255,255,0.32)" : "rgba(255,250,220,0.18)";
      ctx.lineWidth = Math.max(0.6, r * 0.018);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      ctx.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      ctx.stroke();
    }
    for (let k = 0; k < 6; k++) {
      const a = a0 + (a1 - a0) * (0.15 + 0.7 * rnd());
      const d = r * (0.35 + 0.55 * rnd());
      seed(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.13, r * 0.045, a, "rgba(255,255,255,0.16)", 0);
    }
    ctx.restore();
  }
}

/** 껍질 표면의 오돌토돌한 기공 */
function pores(ctx: Ctx, r: number, count: number, dark: string, light: string, rnd: () => number, sy = 1): void {
  for (let i = 0; i < count; i++) {
    const [x, y] = inDisc(rnd, r, sy);
    const s = r * (0.01 + 0.012 * rnd());
    ctx.fillStyle = dark;
    ellipse(ctx, s, s * 0.85, x, y);
    ctx.fill();
    if (x + y < 0 && rnd() < 0.6) {
      ctx.fillStyle = light;
      ellipse(ctx, s * 0.7, s * 0.6, x - s * 0.6, y - s * 0.6);
      ctx.fill();
    }
  }
}

// ── 수박 ─────────────────────────────────────────────

const WM_SY = 0.84;

const watermelonWhole: Draw = (ctx, r) => {
  const rx = r;
  const ry = r * WM_SY;
  const rnd = seeded(11);
  ctx.save();
  ellipse(ctx, rx, ry);
  ctx.clip();
  ctx.fillStyle = lit(ctx, r, [
    [0, "#b4dc76"],
    [0.45, "#79b44a"],
    [1, "#3f7d2a"],
  ]);
  ctx.fillRect(-rx, -ry, 2 * rx, 2 * ry);
  // 경선을 따라 양 끝에서 모이는 들쭉날쭉한 짙은 줄무늬
  const N = 9;
  for (let i = 0; i < N; i++) {
    const phi = -Math.PI / 2 + ((i + 0.5) * Math.PI) / N;
    const s = Math.sin(phi);
    const wK = Math.cos(phi) * 0.12 + 0.035;
    const steps = 44;
    const top: [number, number][] = [];
    const bot: [number, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const x = -rx + (2 * rx * k) / steps;
      const q = Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
      const wob = (Math.sin(k * 1.9 + i * 2.3) * 0.03 + (rnd() - 0.5) * 0.035) * r * q;
      const yc = ry * s * q + wob;
      const w = wK * r * q * (0.7 + 0.6 * rnd());
      top.push([x, yc - w]);
      bot.push([x, yc + w]);
    }
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (const [x, y] of top) ctx.lineTo(x, y);
    for (let k = bot.length - 1; k >= 0; k--) ctx.lineTo(bot[k][0], bot[k][1]);
    ctx.closePath();
    ctx.fillStyle = "#1c4d1f";
    ctx.fill();
  }
  // 밝은 줄무늬 사이의 가는 잎맥 같은 결
  ctx.strokeStyle = "rgba(220,240,170,0.18)";
  ctx.lineWidth = Math.max(0.6, r * 0.012);
  for (let i = 0; i < 18; i++) {
    const s = (rnd() * 2 - 1) * 0.95;
    ctx.beginPath();
    for (let k = 0; k <= 20; k++) {
      const x = -rx + (2 * rx * k) / 20;
      const q = Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
      const y = ry * s * q + Math.sin(k * 2.7 + i) * r * 0.012;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  rimShade(ctx, r, 0.55, WM_SY);
  ctx.restore();
  // 꼭지 쪽 작은 갈색 점
  ctx.fillStyle = "#6b4a22";
  ellipse(ctx, r * 0.05, r * 0.04, -rx * 0.95, -ry * 0.04);
  ctx.fill();
  gloss(ctx, -0.42 * r, -0.4 * r, 0.32 * r, 0.15 * r, -0.45, 0.5);
  gloss(ctx, -0.5 * r, -0.44 * r, 0.08 * r, 0.04 * r, -0.45, 0.8);
};

const watermelonFace: Draw = (ctx, r) => {
  const rx = r;
  const ry = r * WM_SY;
  const rnd = seeded(23);
  ctx.fillStyle = "#24592a";
  ellipse(ctx, rx, ry);
  ctx.fill();
  ctx.fillStyle = "#8fc566";
  ellipse(ctx, rx * 0.955, ry * 0.945);
  ctx.fill();
  ctx.fillStyle = "#eef5d2";
  ellipse(ctx, rx * 0.925, ry * 0.91);
  ctx.fill();
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx * 0.86);
  g.addColorStop(0, "#ff7a82");
  g.addColorStop(0.55, "#f53a52");
  g.addColorStop(0.9, "#e0243e");
  g.addColorStop(1, "#f06a72");
  ctx.save();
  ctx.scale(1, ry / rx);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 0.86, 0, TAU);
  ctx.fill();
  ctx.restore();
  // 과육의 반짝이는 알갱이
  for (let i = 0; i < 70; i++) {
    const [x, y] = inDisc(rnd, rx * 0.8, ry / rx);
    ctx.fillStyle = rnd() < 0.5 ? "rgba(255,200,205,0.28)" : "rgba(170,10,40,0.18)";
    ellipse(ctx, r * 0.018, r * 0.012, x, y, rnd() * TAU);
    ctx.fill();
  }
  // 씨: 가운데를 둘러 흩어진 검은 물방울
  const n = 13;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (rnd() - 0.5) * 0.35;
    const d = 0.42 + 0.26 * rnd();
    const x = Math.cos(a) * rx * d;
    const y = Math.sin(a) * ry * d;
    seed(ctx, x, y, r * 0.085, r * 0.05, a + Math.PI, "#1d130d", 0.4);
  }
};

// ── 오렌지 ───────────────────────────────────────────

const orangeWhole: Draw = (ctx, r) => {
  const rnd = seeded(31);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.clip();
  ctx.fillStyle = lit(ctx, r, [
    [0, "#ffd27a"],
    [0.4, "#ffa225"],
    [1, "#d66400"],
  ]);
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  pores(ctx, r, 220, "rgba(150,62,0,0.22)", "rgba(255,236,190,0.35)", rnd);
  rimShade(ctx, r, 0.42);
  ctx.restore();
  // 꼭지와 잎
  leaf(ctx, r * 0.06, -r * 0.93, r * 0.48, r * 0.17, -0.55, "#6dbb45", "#2c7424");
  ctx.fillStyle = "#4e6a22";
  ellipse(ctx, r * 0.07, r * 0.05, r * 0.03, -r * 0.92);
  ctx.fill();
  gloss(ctx, -0.38 * r, -0.4 * r, 0.3 * r, 0.17 * r, -0.65, 0.55);
  gloss(ctx, -0.46 * r, -0.46 * r, 0.07 * r, 0.04 * r, -0.65, 0.8);
};

const orangeFace: Draw = (ctx, r) => {
  const rnd = seeded(37);
  ctx.fillStyle = "#f08a14";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff0d4";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.93, 0, TAU);
  ctx.fill();
  segments(ctx, r * 0.86, 10, "#ffd27e", "#ff9320", rnd);
  ctx.fillStyle = "#fff0d4";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.075, 0, TAU);
  ctx.fill();
};

// ── 사과 ─────────────────────────────────────────────

function applePath(ctx: Ctx, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, -0.68 * r);
  ctx.bezierCurveTo(0.32 * r, -1.02 * r, 1.04 * r, -0.98 * r, 1.0 * r, -0.12 * r);
  ctx.bezierCurveTo(0.98 * r, 0.52 * r, 0.62 * r, 0.98 * r, 0.26 * r, 0.94 * r);
  ctx.bezierCurveTo(0.13 * r, 0.92 * r, -0.13 * r, 0.92 * r, -0.26 * r, 0.94 * r);
  ctx.bezierCurveTo(-0.62 * r, 0.98 * r, -0.98 * r, 0.52 * r, -1.0 * r, -0.12 * r);
  ctx.bezierCurveTo(-1.04 * r, -0.98 * r, -0.32 * r, -1.02 * r, 0, -0.68 * r);
  ctx.closePath();
}

const appleWhole: Draw = (ctx, r) => {
  const rnd = seeded(41);
  ctx.save();
  applePath(ctx, r);
  ctx.clip();
  ctx.fillStyle = lit(ctx, r, [
    [0, "#ff6a62"],
    [0.45, "#d91e2b"],
    [1, "#7f0b14"],
  ]);
  ctx.fillRect(-1.1 * r, -1.1 * r, 2.2 * r, 2.2 * r);
  // 한쪽이 노랗게 번진다
  const y = ctx.createRadialGradient(-0.55 * r, 0.4 * r, 0, -0.55 * r, 0.4 * r, 0.75 * r);
  y.addColorStop(0, "rgba(255,206,72,0.7)");
  y.addColorStop(0.5, "rgba(255,170,50,0.3)");
  y.addColorStop(1, "rgba(255,170,50,0)");
  ctx.fillStyle = y;
  ctx.fillRect(-1.1 * r, -1.1 * r, 2.2 * r, 2.2 * r);
  // 꼭지에서 아래로 흐르는 가는 줄무늬
  ctx.lineWidth = Math.max(0.6, r * 0.016);
  for (let i = 0; i < 46; i++) {
    const x0 = (rnd() * 2 - 1) * 0.95 * r;
    ctx.strokeStyle = rnd() < 0.7 ? "rgba(110,0,12,0.22)" : "rgba(255,190,120,0.18)";
    ctx.beginPath();
    ctx.moveTo(x0 * 0.3, -0.66 * r);
    ctx.quadraticCurveTo(x0 * 1.15, 0, x0 * 0.55, 0.92 * r);
    ctx.stroke();
  }
  // 작은 숨구멍 점
  for (let i = 0; i < 40; i++) {
    const [x, yy] = inDisc(rnd, 0.9 * r);
    ctx.fillStyle = "rgba(255,225,190,0.45)";
    ellipse(ctx, r * 0.01, r * 0.008, x, yy);
    ctx.fill();
  }
  // 꼭지 쪽 움푹한 자리
  const dip = ctx.createRadialGradient(0, -0.66 * r, 0, 0, -0.66 * r, 0.36 * r);
  dip.addColorStop(0, "rgba(60,0,0,0.55)");
  dip.addColorStop(1, "rgba(60,0,0,0)");
  ctx.fillStyle = dip;
  ctx.fillRect(-r, -r, 2 * r, r);
  rimShade(ctx, r, 0.45);
  ctx.restore();
  // 꼭지와 잎
  ctx.strokeStyle = "#5a3818";
  ctx.lineCap = "round";
  ctx.lineWidth = r * 0.065;
  ctx.beginPath();
  ctx.moveTo(0, -0.6 * r);
  ctx.quadraticCurveTo(0.02 * r, -0.95 * r, 0.15 * r, -1.13 * r);
  ctx.stroke();
  leaf(ctx, 0.07 * r, -0.88 * r, 0.5 * r, 0.2 * r, -0.3, "#78c24e", "#2f7a26");
  gloss(ctx, -0.45 * r, -0.32 * r, 0.3 * r, 0.2 * r, -0.75, 0.62);
  gloss(ctx, -0.55 * r, -0.4 * r, 0.08 * r, 0.05 * r, -0.75, 0.85);
};

const appleFace: Draw = (ctx, r) => {
  ctx.fillStyle = "#b5121f";
  applePath(ctx, r);
  ctx.fill();
  ctx.save();
  ctx.scale(0.955, 0.955);
  applePath(ctx, r);
  const g = ctx.createRadialGradient(0, 0.05 * r, 0, 0, 0.05 * r, r);
  g.addColorStop(0, "#fffbe8");
  g.addColorStop(0.6, "#f8eec8");
  g.addColorStop(1, "#ecd99c");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  // 가운데 별 모양 심
  ctx.fillStyle = "rgba(226,212,150,0.55)";
  ellipse(ctx, 0.3 * r, 0.33 * r, 0, 0.04 * r);
  ctx.fill();
  ctx.strokeStyle = "rgba(170,160,80,0.65)";
  ctx.lineWidth = Math.max(0.7, r * 0.022);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * TAU;
    const x = Math.cos(a) * 0.24 * r;
    const y = 0.04 * r + Math.sin(a) * 0.24 * r;
    ctx.moveTo(0, 0.04 * r);
    ctx.quadraticCurveTo(Math.cos(a + 0.35) * 0.18 * r, 0.04 * r + Math.sin(a + 0.35) * 0.18 * r, x, y);
    ctx.quadraticCurveTo(Math.cos(a - 0.35) * 0.18 * r, 0.04 * r + Math.sin(a - 0.35) * 0.18 * r, 0, 0.04 * r);
  }
  ctx.stroke();
  seed(ctx, -0.07 * r, 0.05 * r, 0.13 * r, 0.07 * r, -Math.PI / 2 - 0.35, "#5b3215", 0.45);
  seed(ctx, 0.07 * r, 0.05 * r, 0.13 * r, 0.07 * r, -Math.PI / 2 + 0.35, "#5b3215", 0.45);
};

// ── 레몬 ─────────────────────────────────────────────

const LEMON_SY = 0.78;

function lemonPath(ctx: Ctx, r: number): void {
  ctx.beginPath();
  const n = 72;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * TAU;
    const c = Math.cos(t);
    // 양 끝의 작은 돌기
    const k = 1 + 0.16 * Math.pow(Math.abs(c), 36);
    const x = r * 0.94 * k * c;
    const y = r * LEMON_SY * Math.sin(t);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

const lemonWhole: Draw = (ctx, r) => {
  const rnd = seeded(53);
  ctx.save();
  lemonPath(ctx, r);
  ctx.clip();
  ctx.fillStyle = lit(ctx, r, [
    [0, "#fffab0"],
    [0.4, "#ffe23d"],
    [1, "#c99a00"],
  ]);
  ctx.fillRect(-1.2 * r, -r, 2.4 * r, 2 * r);
  pores(ctx, r * 1.05, 230, "rgba(170,125,0,0.22)", "rgba(255,255,220,0.45)", rnd, LEMON_SY);
  rimShade(ctx, r, 0.4, LEMON_SY);
  ctx.restore();
  gloss(ctx, -0.36 * r, -0.36 * r, 0.32 * r, 0.12 * r, -0.35, 0.6);
  gloss(ctx, -0.45 * r, -0.4 * r, 0.07 * r, 0.035 * r, -0.35, 0.85);
};

const lemonFace: Draw = (ctx, r) => {
  const rnd = seeded(59);
  ctx.save();
  ctx.scale(1, LEMON_SY / 0.94);
  const R = r * 0.94;
  ctx.fillStyle = "#f2c81a";
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fffbe2";
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.93, 0, TAU);
  ctx.fill();
  segments(ctx, R * 0.83, 8, "#fffbc4", "#f7e65c", rnd, 0.04);
  ctx.fillStyle = "#fffbe2";
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.08, 0, TAU);
  ctx.fill();
  seed(ctx, R * 0.32, R * 0.12, R * 0.12, R * 0.06, 0.4, "#f1e7bf", 0.3);
  seed(ctx, -R * 0.25, -R * 0.3, R * 0.12, R * 0.06, -2.2, "#f1e7bf", 0.3);
  ctx.restore();
};

// ── 키위 ─────────────────────────────────────────────

const KIWI_SY = 0.84;

const kiwiWhole: Draw = (ctx, r) => {
  const rnd = seeded(61);
  const rx = r;
  const ry = r * KIWI_SY;
  ctx.save();
  ellipse(ctx, rx, ry);
  ctx.clip();
  ctx.fillStyle = lit(ctx, r, [
    [0, "#b9935c"],
    [0.45, "#8b6538"],
    [1, "#563c1c"],
  ]);
  ctx.fillRect(-rx, -ry, 2 * rx, 2 * ry);
  // 얼룩
  for (let i = 0; i < 22; i++) {
    const [x, y] = inDisc(rnd, rx, KIWI_SY);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 0.18);
    g.addColorStop(0, rnd() < 0.5 ? "rgba(60,38,15,0.22)" : "rgba(200,170,120,0.15)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r * 0.2, y - r * 0.2, r * 0.4, r * 0.4);
  }
  // 짧은 털
  ctx.lineCap = "round";
  for (let i = 0; i < 520; i++) {
    const [x, y] = inDisc(rnd, rx * 1.02, KIWI_SY);
    const a = Math.atan2(y, x) + (rnd() - 0.5) * 1.6;
    const len = r * (0.035 + 0.04 * rnd());
    ctx.strokeStyle = i % 3 === 0 ? "rgba(225,195,140,0.32)" : "rgba(55,35,15,0.42)";
    ctx.lineWidth = Math.max(0.5, r * 0.009);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
  rimShade(ctx, r, 0.45, KIWI_SY);
  ctx.restore();
  ctx.fillStyle = "#3a2810";
  ellipse(ctx, r * 0.045, r * 0.035, rx * 0.97, 0);
  ctx.fill();
  gloss(ctx, -0.4 * r, -0.38 * r, 0.26 * r, 0.12 * r, -0.4, 0.22);
};

const kiwiFace: Draw = (ctx, r) => {
  const rnd = seeded(67);
  const sy = KIWI_SY;
  ctx.save();
  ctx.scale(1, sy);
  ctx.fillStyle = "#6b4a24";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.955);
  g.addColorStop(0, "#f6f9dc");
  g.addColorStop(0.2, "#e4f2a4");
  g.addColorStop(0.36, "#a8d845");
  g.addColorStop(0.8, "#7cbc2c");
  g.addColorStop(1, "#5f9a20");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.955, 0, TAU);
  ctx.fill();
  // 심에서 퍼지는 결
  ctx.lineCap = "round";
  for (let i = 0; i < 70; i++) {
    const a = rnd() * TAU;
    const d0 = r * (0.26 + 0.06 * rnd());
    const d1 = r * (0.6 + 0.33 * rnd());
    ctx.strokeStyle = "rgba(235,250,180,0.32)";
    ctx.lineWidth = Math.max(0.6, r * 0.014);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
    ctx.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
    ctx.stroke();
  }
  // 심 둘레의 검은 씨 고리
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU + (rnd() - 0.5) * 0.12;
    const d = r * (0.3 + 0.1 * rnd());
    seed(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.06, r * 0.028, a, "#17110a", 0.25);
  }
  const c = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.24);
  c.addColorStop(0, "rgba(250,252,232,1)");
  c.addColorStop(0.7, "rgba(244,248,214,0.9)");
  c.addColorStop(1, "rgba(244,248,214,0)");
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.26, r * 0.2, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
};

// ── 딸기 ─────────────────────────────────────────────

function strawberryPath(ctx: Ctx, r: number): void {
  ctx.beginPath();
  ctx.moveTo(0, 1.0 * r);
  ctx.bezierCurveTo(-0.5 * r, 0.86 * r, -1.0 * r, 0.22 * r, -0.92 * r, -0.33 * r);
  ctx.bezierCurveTo(-0.86 * r, -0.84 * r, -0.32 * r, -0.9 * r, 0, -0.74 * r);
  ctx.bezierCurveTo(0.32 * r, -0.9 * r, 0.86 * r, -0.84 * r, 0.92 * r, -0.33 * r);
  ctx.bezierCurveTo(1.0 * r, 0.22 * r, 0.5 * r, 0.86 * r, 0, 1.0 * r);
  ctx.closePath();
}

const strawberryWhole: Draw = (ctx, r) => {
  ctx.save();
  strawberryPath(ctx, r);
  ctx.clip();
  ctx.fillStyle = lit(ctx, r, [
    [0, "#ff7470"],
    [0.4, "#e8192e"],
    [1, "#850814"],
  ]);
  ctx.fillRect(-1.1 * r, -1.1 * r, 2.2 * r, 2.2 * r);
  // 엇갈려 박힌 노란 씨
  strawberryPath(ctx, r * 0.97);
  const rows = 9;
  for (let j = 0; j < rows; j++) {
    const y = -0.62 * r + j * 0.2 * r;
    const off = j % 2 === 0 ? 0 : 0.1 * r;
    for (let x = -1.0 * r + off; x <= 1.0 * r; x += 0.2 * r) {
      const px = x + Math.sin(j * 1.7 + x) * 0.02 * r;
      if (!ctx.isPointInPath(px + 0, y)) continue;
      // isPointInPath 는 변환 전 좌표를 쓰므로 아래에서 다시 확인하지 않는다
      const tilt = (px / r) * 0.6;
      ctx.save();
      ctx.translate(px, y);
      ctx.rotate(tilt);
      ctx.fillStyle = "rgba(100,0,10,0.35)";
      ellipse(ctx, r * 0.045, r * 0.034, 0, 0);
      ctx.fill();
      seed(ctx, 0, r * 0.004, r * 0.055, r * 0.032, Math.PI / 2, "#ffd84d", 0.5);
      ctx.restore();
    }
  }
  rimShade(ctx, r, 0.45);
  ctx.restore();
  // 꽃받침 잎 다섯 장과 꼭지
  ctx.save();
  ctx.translate(0, -0.72 * r);
  ctx.scale(1, 0.62);
  const angles = [200, 248, 292, 340, 20, 160];
  for (const deg of angles) {
    const a = (deg * Math.PI) / 180;
    leaf(ctx, 0, 0, r * 0.46, r * 0.14, a, "#5cb848", "#21661f");
  }
  ctx.restore();
  ctx.strokeStyle = "#3f7a2b";
  ctx.lineCap = "round";
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(0, -0.74 * r);
  ctx.quadraticCurveTo(0.02 * r, -0.92 * r, 0.08 * r, -1.06 * r);
  ctx.stroke();
  gloss(ctx, -0.42 * r, -0.2 * r, 0.22 * r, 0.12 * r, -1.0, 0.55);
  gloss(ctx, -0.48 * r, -0.25 * r, 0.06 * r, 0.035 * r, -1.0, 0.85);
};

const strawberryFace: Draw = (ctx, r) => {
  const rnd = seeded(71);
  ctx.fillStyle = "#df1a30";
  strawberryPath(ctx, r);
  ctx.fill();
  ctx.save();
  ctx.scale(0.88, 0.9);
  strawberryPath(ctx, r);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, "#ffe3e8");
  g.addColorStop(0.45, "#ffa3b0");
  g.addColorStop(1, "#f04a62");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();
  // 심에서 가장자리로 뻗는 붉은 결
  ctx.strokeStyle = "rgba(225,40,70,0.32)";
  ctx.lineWidth = Math.max(0.6, r * 0.02);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU + (rnd() - 0.5) * 0.15;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 0.16 * r, Math.sin(a) * 0.4 * r);
    ctx.lineTo(Math.cos(a) * 0.72 * r, Math.sin(a) * 0.78 * r);
    ctx.stroke();
  }
  const c = ctx.createRadialGradient(0, -0.02 * r, 0, 0, -0.02 * r, 0.5 * r);
  c.addColorStop(0, "rgba(255,248,248,0.95)");
  c.addColorStop(1, "rgba(255,240,242,0)");
  ctx.fillStyle = c;
  ellipse(ctx, 0.2 * r, 0.52 * r, 0, -0.02 * r);
  ctx.fill();
};

// ── 바나나 ───────────────────────────────────────────

/** 바나나는 r 이 길이의 절반. 몸통 가운데가 (0,0) 이 되도록 위로 BANANA_DY 만큼 옮겨 그린다 */
const BANANA_DY = -0.17;

type Quad = [number, number, number, number, number, number];
const BANANA_INNER: Quad = [-0.95, -0.25, 0, 0.42, 0.95, -0.25];
const BANANA_OUTER: Quad = [-0.92, -0.12, 0, 0.86, 1.0, -0.15];

function bananaPath(ctx: Ctx, r: number): void {
  const [a, b, c, d, e, f] = BANANA_INNER;
  const [g, h, i, j, k, l] = BANANA_OUTER;
  const dy = BANANA_DY;
  ctx.beginPath();
  ctx.moveTo(a * r, (b + dy) * r);
  ctx.quadraticCurveTo(c * r, (d + dy) * r, e * r, (f + dy) * r);
  ctx.lineTo(k * r, (l + dy) * r);
  ctx.quadraticCurveTo(i * r, (j + dy) * r, g * r, (h + dy) * r);
  ctx.closePath();
}

function bananaRidge(ctx: Ctx, r: number, t: number): void {
  const p = BANANA_INNER.map((v, idx) => (v + (BANANA_OUTER[idx] - v) * t) * r);
  const dy = BANANA_DY * r;
  ctx.beginPath();
  ctx.moveTo(p[0], p[1] + dy);
  ctx.quadraticCurveTo(p[2], p[3] + dy, p[4], p[5] + dy);
  ctx.stroke();
}

const bananaWhole: Draw = (ctx, r) => {
  const rnd = seeded(83);
  ctx.save();
  bananaPath(ctx, r);
  ctx.clip();
  const g = ctx.createLinearGradient(0, -0.3 * r, 0, 0.4 * r);
  g.addColorStop(0, "#fff38a");
  g.addColorStop(0.35, "#ffdc3a");
  g.addColorStop(0.8, "#e6ad1c");
  g.addColorStop(1, "#b98510");
  ctx.fillStyle = g;
  ctx.fillRect(-1.1 * r, -r, 2.2 * r, 2 * r);
  // 길이 방향 능선
  ctx.lineWidth = Math.max(0.7, r * 0.022);
  ctx.strokeStyle = "rgba(255,255,225,0.55)";
  bananaRidge(ctx, r, 0.16);
  ctx.strokeStyle = "rgba(160,110,10,0.35)";
  bananaRidge(ctx, r, 0.42);
  bananaRidge(ctx, r, 0.72);
  // 갈색 반점 몇 개
  for (let i = 0; i < 9; i++) {
    const x = (rnd() * 1.4 - 0.7) * r;
    const y = (0.1 + 0.18 * rnd()) * r;
    ctx.fillStyle = "rgba(110,70,10,0.35)";
    ellipse(ctx, r * (0.012 + 0.012 * rnd()), r * 0.01, x, y + BANANA_DY * r * 0.2);
    ctx.fill();
  }
  // 양 끝으로 갈수록 초록·갈색 기운
  const ends = ctx.createLinearGradient(-r, 0, r, 0);
  ends.addColorStop(0, "rgba(90,60,10,0.55)");
  ends.addColorStop(0.12, "rgba(140,150,30,0.15)");
  ends.addColorStop(0.5, "rgba(0,0,0,0)");
  ends.addColorStop(0.86, "rgba(140,150,30,0.18)");
  ends.addColorStop(1, "rgba(90,70,20,0.5)");
  ctx.fillStyle = ends;
  ctx.fillRect(-1.1 * r, -r, 2.2 * r, 2 * r);
  ctx.restore();
  // 왼쪽 끝 검은 꽃자리, 오른쪽 끝 꼭지
  const dy = BANANA_DY * r;
  ctx.fillStyle = "#3a2810";
  ellipse(ctx, r * 0.05, r * 0.045, -0.93 * r, -0.19 * r + dy);
  ctx.fill();
  ctx.save();
  ctx.translate(0.97 * r, -0.2 * r + dy);
  ctx.rotate(-0.75);
  const s = ctx.createLinearGradient(0, -0.05 * r, 0, 0.05 * r);
  s.addColorStop(0, "#a08a3a");
  s.addColorStop(1, "#5a4a1a");
  ctx.fillStyle = s;
  ctx.fillRect(0, -0.045 * r, 0.2 * r, 0.09 * r);
  ctx.fillStyle = "#3a2c10";
  ctx.fillRect(0.17 * r, -0.05 * r, 0.05 * r, 0.1 * r);
  ctx.restore();
};

const bananaFace: Draw = (ctx, r) => {
  // 몸통 가운데의 가로 단면 (반쪽 클립이 반만 보여 준다)
  const cy = (0.22 + BANANA_DY) * r;
  const R = 0.15 * r;
  ctx.fillStyle = "#e9c52c";
  ctx.beginPath();
  ctx.arc(0, cy, R, 0, TAU);
  ctx.fill();
  const g = ctx.createRadialGradient(0, cy, 0, 0, cy, R * 0.85);
  g.addColorStop(0, "#fffbe8");
  g.addColorStop(1, "#f6e7b4");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, cy, R * 0.84, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#7a5420";
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i / 3) * TAU;
    ellipse(ctx, R * 0.09, R * 0.07, Math.cos(a) * R * 0.22, cy + Math.sin(a) * R * 0.22);
    ctx.fill();
  }
};

// ── 폭탄 ─────────────────────────────────────────────

/** 심지 끝 (반지름 단위). 렌더러가 불꽃 알갱이를 여기서 튀긴다 */
export const BOMB_FUSE_TIP = { x: 0.3, y: -1.38 } as const;

const bombWhole: Draw = (ctx, r) => {
  const R = r * 0.94;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.clip();
  ctx.fillStyle = lit(ctx, R, [
    [0, "#7a7f8a"],
    [0.22, "#2c2f36"],
    [1, "#040405"],
  ]);
  ctx.fillRect(-R, -R, 2 * R, 2 * R);
  // 아래쪽 푸른 반사광
  const b = ctx.createRadialGradient(0.4 * R, 0.6 * R, 0, 0.4 * R, 0.6 * R, 0.6 * R);
  b.addColorStop(0, "rgba(110,140,190,0.28)");
  b.addColorStop(1, "rgba(110,140,190,0)");
  ctx.fillStyle = b;
  ctx.fillRect(-R, -R, 2 * R, 2 * R);
  ctx.restore();
  // 금속 마개
  const cap = ctx.createLinearGradient(-0.22 * r, 0, 0.22 * r, 0);
  cap.addColorStop(0, "#b4b8c0");
  cap.addColorStop(0.5, "#6c7079");
  cap.addColorStop(1, "#33363c");
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.roundRect(-0.21 * r, -1.08 * r, 0.42 * r, 0.24 * r, 0.04 * r);
  ctx.fill();
  // 심지
  ctx.lineCap = "round";
  ctx.strokeStyle = "#cbb27c";
  ctx.lineWidth = r * 0.075;
  ctx.beginPath();
  ctx.moveTo(0, -1.06 * r);
  ctx.bezierCurveTo(0.04 * r, -1.28 * r, 0.24 * r, -1.2 * r, BOMB_FUSE_TIP.x * r, BOMB_FUSE_TIP.y * r);
  ctx.stroke();
  ctx.setLineDash([r * 0.04, r * 0.05]);
  ctx.strokeStyle = "#8a7244";
  ctx.lineWidth = r * 0.05;
  ctx.stroke();
  ctx.setLineDash([]);
  gloss(ctx, -0.36 * r, -0.4 * r, 0.3 * r, 0.16 * r, -0.65, 0.42);
  gloss(ctx, -0.45 * r, -0.47 * r, 0.07 * r, 0.04 * r, -0.65, 0.9);
};

// ── 표와 스프라이트 ─────────────────────────────────

export const WHOLE: Record<Kind, Draw> = {
  watermelon: watermelonWhole,
  orange: orangeWhole,
  apple: appleWhole,
  lemon: lemonWhole,
  kiwi: kiwiWhole,
  strawberry: strawberryWhole,
  banana: bananaWhole,
  bomb: bombWhole,
};

export const FACE: Record<FruitKind, Draw> = {
  watermelon: watermelonFace,
  orange: orangeFace,
  apple: appleFace,
  lemon: lemonFace,
  kiwi: kiwiFace,
  strawberry: strawberryFace,
  banana: bananaFace,
};

/** 스프라이트 반 폭 = 반지름 × 이 값 (잎·심지까지 담는다) */
export const SPRITE_MARGIN = 1.5;

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** 그려진 반지름(px, 정수) */
  r: number;
}

/** 종류·크기별로 한 번 그려 두는 캐시. 크기는 정수 px 로 묶는다 */
export class SpriteCache {
  private readonly map = new Map<string, Sprite>();
  constructor(private readonly dpr: number) {}

  get(kind: Kind, r: number, face = false): Sprite | null {
    const rr = Math.max(4, Math.round(r));
    const key = `${kind}${face ? "/face" : ""}:${rr}`;
    const hit = this.map.get(key);
    if (hit) return hit;
    const draw = face ? (kind === "bomb" ? null : FACE[kind]) : WHOLE[kind];
    if (!draw) return null;
    const half = rr * SPRITE_MARGIN;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.ceil(2 * half * this.dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, half * this.dpr, half * this.dpr);
    draw(ctx, rr);
    const sprite = { canvas, r: rr };
    this.map.set(key, sprite);
    return sprite;
  }

  clear(): void {
    this.map.clear();
  }
}

/** 지금 변환의 원점에 반지름 r 로 스프라이트를 찍는다 */
export function stamp(ctx: Ctx, s: Sprite, r: number): void {
  const half = r * SPRITE_MARGIN;
  ctx.drawImage(s.canvas, -half, -half, 2 * half, 2 * half);
}

/**
 * 반쪽 하나: 통째 그림을 베인 선으로 자르고, 그 위에 단면을 베인 선에 수직으로 살짝 눌러(0.92) 덮는다.
 * cut 은 과일 자기 좌표계의 베인 선 각도, side 는 남길 쪽(+1: 법선 (−sin, cos) 쪽).
 * 호출 전에 과일 위치로 옮기고 과일 회전만큼 돌려 둔다.
 */
export function drawHalf(ctx: Ctx, whole: Sprite, face: Sprite, r: number, cut: number, side: 1 | -1): void {
  const R = r * SPRITE_MARGIN;
  ctx.save();
  ctx.rotate(cut);
  ctx.beginPath();
  if (side === 1) ctx.rect(-R, 0, 2 * R, R);
  else ctx.rect(-R, -R, 2 * R, R);
  ctx.clip();
  ctx.rotate(-cut);
  stamp(ctx, whole, r);
  ctx.rotate(cut);
  ctx.scale(1, 0.92);
  ctx.rotate(-cut);
  stamp(ctx, face, r);
  ctx.restore();
}
