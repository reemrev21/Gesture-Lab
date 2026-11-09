import type { BladeGame, Fruit } from "@/lib/blade/game";
import { KINDS } from "@/lib/blade/kinds";
import { BLADE } from "@/lib/blade/options";
import type { HandBlade } from "@/lib/blade/tracker";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Size } from "@/lib/gesture/types";
import { BOMB_FUSE_TIP, drawHalf, SpriteCache, stamp } from "./art";
import { Effects } from "./effects";

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export interface DrawInput {
  game: BladeGame;
  hands: Record<Hand, HandBlade> | null;
  fx: Effects;
  /** 카메라 영상이 켜져 있으면 도마를 반투명하게 깔아 영상이 흐리게 비치게 한다 */
  showVideo: boolean;
  debug: boolean;
  /** performance.now() */
  nowMs: number;
}

/** DPR 에 맞춰 비트맵 크기를 맞추고 CSS px 변환을 건다. 크기가 바뀌었으면 true (air-draw 의 것과 같다) */
function fitCanvas(canvas: HTMLCanvasElement, viewport: Size): boolean {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(viewport.width * dpr);
  const h = Math.round(viewport.height * dpr);
  let changed = false;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    changed = true;
  }
  canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0);
  return changed;
}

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

/** 어두운 나무 도마: 가로 판자, 나뭇결, 옹이, 가장자리 어둠 */
function paintBoard(ctx: Ctx, w: number, h: number): void {
  const rnd = seeded(7);
  ctx.fillStyle = "#24160d";
  ctx.fillRect(0, 0, w, h);
  const planks = Math.max(4, Math.round(h / 150));
  const ph = h / planks;
  for (let i = 0; i < planks; i++) {
    const y0 = i * ph;
    const tone = 0.85 + 0.3 * rnd();
    const base = ctx.createLinearGradient(0, y0, 0, y0 + ph);
    const c = (r: number, g: number, b: number, k = 1) => `rgb(${Math.round(r * tone * k)},${Math.round(g * tone * k)},${Math.round(b * tone * k)})`;
    base.addColorStop(0, c(70, 44, 26, 1.08));
    base.addColorStop(0.5, c(58, 36, 21));
    base.addColorStop(1, c(46, 28, 16));
    ctx.fillStyle = base;
    ctx.fillRect(0, y0, w, ph);
    // 나뭇결: 판자를 따라 흐르는 물결선
    const lines = 26;
    for (let k = 0; k < lines; k++) {
      const yy = y0 + ph * ((k + rnd()) / lines);
      const amp = ph * (0.01 + 0.03 * rnd());
      const freq = (0.002 + 0.004 * rnd()) * Math.PI * 2;
      const phase = rnd() * TAU;
      ctx.strokeStyle = rnd() < 0.7 ? `rgba(20,10,4,${0.12 + 0.18 * rnd()})` : `rgba(140,96,60,${0.06 + 0.1 * rnd()})`;
      ctx.lineWidth = 0.6 + 1.6 * rnd();
      ctx.beginPath();
      for (let x = -10; x <= w + 10; x += 12) {
        const y = yy + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase * 1.3) * amp * 0.35;
        if (x === -10) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // 옹이
    if (rnd() < 0.7) {
      const kx = w * (0.1 + 0.8 * rnd());
      const ky = y0 + ph * (0.3 + 0.4 * rnd());
      for (let ring = 6; ring >= 1; ring--) {
        ctx.strokeStyle = `rgba(18,9,3,${0.1 + 0.05 * ring})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(kx, ky, ring * ph * 0.05 * 2.2, ring * ph * 0.05, 0, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(15,7,2,0.6)";
      ctx.beginPath();
      ctx.ellipse(kx, ky, ph * 0.05, ph * 0.025, 0, 0, TAU);
      ctx.fill();
    }
    // 칼자국 몇 줄
    for (let k = 0; k < 5; k++) {
      const x = w * rnd();
      const y = y0 + ph * rnd();
      const len = 30 + 90 * rnd();
      const a = rnd() * TAU;
      ctx.strokeStyle = "rgba(150,110,75,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    // 판자 이음매
    ctx.fillStyle = "rgba(8,4,1,0.75)";
    ctx.fillRect(0, y0 + ph - 2, w, 2);
    ctx.fillStyle = "rgba(120,80,50,0.18)";
    ctx.fillRect(0, y0 + ph, w, 1);
  }
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.6);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.6)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

/** 폭탄 심지 끝의 화면 좌표 */
export function fuseTip(f: Fruit): { x: number; y: number } {
  const lx = BOMB_FUSE_TIP.x * f.r;
  const ly = BOMB_FUSE_TIP.y * f.r;
  const c = Math.cos(f.angle);
  const s = Math.sin(f.angle);
  return { x: f.x + lx * c - ly * s, y: f.y + lx * s + ly * c };
}

export class BladeRenderer {
  private readonly ctx: Ctx;
  private sprites: SpriteCache;
  private dpr = 1;
  private board: HTMLCanvasElement | null = null;
  private view: Size = { width: 0, height: 0 };

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2d context 없음");
    this.ctx = ctx;
    this.dpr = window.devicePixelRatio || 1;
    this.sprites = new SpriteCache(this.dpr);
  }

  get size(): Size {
    return this.view;
  }

  resize(viewport: Size): void {
    const changed = fitCanvas(this.canvas, viewport);
    const dpr = window.devicePixelRatio || 1;
    if (dpr !== this.dpr) {
      this.dpr = dpr;
      this.sprites = new SpriteCache(dpr);
    }
    if (changed || !this.board || this.view.width !== viewport.width || this.view.height !== viewport.height) {
      this.view = { width: viewport.width, height: viewport.height };
      const b = document.createElement("canvas");
      b.width = Math.max(1, Math.round(viewport.width * dpr));
      b.height = Math.max(1, Math.round(viewport.height * dpr));
      const bctx = b.getContext("2d");
      if (bctx) {
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintBoard(bctx, viewport.width, viewport.height);
      }
      this.board = b;
    }
  }

  /** 첫 판정 전에 모든 종류의 스프라이트를 한 번 그려 둔다 (첫 베기 순간의 끊김 방지) */
  warm(game: BladeGame): void {
    const short = Math.min(game.view.width, game.view.height);
    for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
      const r = KINDS[kind].size * short;
      this.sprites.get(kind, r);
      if (kind !== "bomb") this.sprites.get(kind, r, true);
    }
  }

  draw(d: DrawInput): void {
    const { ctx } = this;
    const { width: W, height: H } = this.view;
    const short = Math.min(W, H);
    const { game, fx, nowMs } = d;
    const t = nowMs / 1000;

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    const sh = fx.shakeOffset();
    ctx.translate(sh.x, sh.y);

    // 배경
    if (this.board) {
      ctx.globalAlpha = d.showVideo ? 0.8 : 1;
      ctx.drawImage(this.board, -12, -12, W + 24, H + 24);
      ctx.globalAlpha = 1;
    }
    if (game.fever) this.drawFeverTint(W, H, t, game.feverLeft);

    // 얼룩
    for (const s of fx.splats) {
      ctx.globalAlpha = Effects.splatAlpha(s);
      ctx.fillStyle = s.color;
      for (const [dx, dy, r] of s.blobs) {
        ctx.beginPath();
        ctx.arc(s.x + dx, s.y + dy, r, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 반쪽
    for (const h of game.halves) {
      const whole = this.sprites.get(h.kind, h.r);
      const face = this.sprites.get(h.kind, h.r, true);
      if (!whole || !face) continue;
      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(h.angle);
      drawHalf(ctx, whole, face, h.r, h.cut, h.side);
      ctx.restore();
    }

    // 과일·폭탄
    for (const f of game.fruits) {
      if (f.kind === "bomb" && !f.defused) this.drawBombGlow(f, t);
      if (f.ready) this.drawReadyRing(f, t);
      const s = this.sprites.get(f.kind, f.r);
      if (!s) continue;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.angle);
      // 그림자 대신 아래쪽에 살짝 어두운 그림자
      stamp(ctx, s, f.r);
      ctx.restore();
    }

    // 알갱이
    for (const p of fx.particles) {
      const k = 1 - p.age / p.life;
      if (p.kind === "drop") {
        ctx.globalAlpha = Math.min(1, k * 1.6);
        ctx.fillStyle = p.color;
        const sp = Math.hypot(p.vx, p.vy);
        const stretch = Math.min(2.6, 1 + sp / (short * 1.2));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * stretch, p.r, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === "smoke") {
        ctx.globalAlpha = 0.55 * k;
        ctx.fillStyle = `rgb(${p.color})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalAlpha = k;
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgb(${p.color})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.6 + 0.4 * k), 0, TAU);
        ctx.fill();
        ctx.globalCompositeOperation = "source-over";
      }
    }
    ctx.globalAlpha = 1;

    // 일섬 줄
    for (const s of fx.slashes) this.drawSlash(s.x, s.y, s.angle, s.age / s.life, W, H);

    // 궤적과 커서
    if (d.hands) {
      for (const hand of HANDS) this.drawTrail(d.hands[hand], nowMs, short);
      for (const hand of HANDS) this.drawCursor(d.hands[hand], short);
    }

    // 디버그: 판정원
    if (d.debug) {
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      for (const f of game.fruits) {
        ctx.strokeStyle = f.kind === "bomb" ? "rgba(255,80,80,0.9)" : "rgba(120,230,255,0.9)";
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.hitR, 0, TAU);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // 점수 팝업
    for (const p of fx.popups) {
      const k = p.age / p.life;
      const pop = k < 0.15 ? 0.6 + (k / 0.15) * 0.55 : k < 0.25 ? 1.15 - ((k - 0.15) / 0.1) * 0.15 : 1;
      ctx.globalAlpha = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      ctx.font = `900 ${Math.round(p.size * pop)}px system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(3, p.size * 0.16);
      ctx.strokeStyle = "rgba(20,10,4,0.85)";
      ctx.strokeText(p.text, p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 번쩍임 (흔들림과 무관하게 화면 전체)
    if (fx.flash > 0) {
      ctx.fillStyle = `rgba(${fx.flashColor},${Math.min(0.85, fx.flash)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawFeverTint(W: number, H: number, t: number, left: number): void {
    const { ctx } = this;
    const pulse = 0.5 + 0.5 * Math.sin(t * 7);
    // 끝나기 2초 전부터는 깜빡여 끝을 알린다
    const ending = left < 2 ? 0.55 + 0.45 * Math.abs(Math.sin(t * 9)) : 1;
    ctx.fillStyle = `rgba(255,170,40,${0.1 * ending})`;
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.55);
    g.addColorStop(0, "rgba(255,200,80,0)");
    g.addColorStop(0.7, `rgba(255,190,60,${(0.18 + 0.12 * pulse) * ending})`);
    g.addColorStop(1, `rgba(255,225,120,${(0.45 + 0.2 * pulse) * ending})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  private drawBombGlow(f: Fruit, t: number): void {
    const { ctx } = this;
    const pulse = 0.5 + 0.5 * Math.sin(t * 12 + f.id);
    const g = ctx.createRadialGradient(f.x, f.y, f.r * 0.8, f.x, f.y, f.r * 1.7);
    g.addColorStop(0, `rgba(255,40,30,${0.25 + 0.25 * pulse})`);
    g.addColorStop(1, "rgba(255,40,30,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * 1.7, 0, TAU);
    ctx.fill();
  }

  private drawReadyRing(f: Fruit, t: number): void {
    const { ctx } = this;
    const k = (t * 0.8) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.45 * (1 - k)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * (1.15 + 0.5 * k), 0, TAU);
    ctx.stroke();
  }

  /** 화면을 가로지르는 넓은 베기 줄. k: 0→1 진행 */
  private drawSlash(x: number, y: number, angle: number, k: number, W: number, H: number): void {
    const { ctx } = this;
    const len = Math.hypot(W, H);
    const reach = Math.min(1, k / 0.35);
    const fade = k < 0.35 ? 1 : 1 - (k - 0.35) / 0.65;
    const width = Math.min(W, H) * (0.05 + 0.03 * (1 - fade));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = "lighter";
    const half = len * reach;
    const g = ctx.createLinearGradient(0, -width, 0, width);
    g.addColorStop(0, "rgba(120,200,255,0)");
    g.addColorStop(0.4, `rgba(140,215,255,${0.55 * fade})`);
    g.addColorStop(0.5, `rgba(255,255,255,${fade})`);
    g.addColorStop(0.6, `rgba(140,215,255,${0.55 * fade})`);
    g.addColorStop(1, "rgba(120,200,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(-half, -width, 2 * half, 2 * width);
    ctx.restore();
  }

  private drawTrail(h: HandBlade, nowMs: number, short: number): void {
    const pts = h.trail;
    if (!h.visible || pts.length < 2) return;
    const { ctx } = this;
    const maxAge = BLADE.trailS * 1000;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const age = nowMs - b.wallMs;
      if (age > maxAge) continue;
      const k = 1 - age / maxAge;
      if (b.blade) {
        const w = short * 0.055 * k;
        ctx.strokeStyle = `rgba(70,140,255,${0.35 * k})`;
        ctx.lineWidth = w * 1.6;
        this.line(a.x, a.y, b.x, b.y);
        ctx.strokeStyle = `rgba(170,215,255,${0.85 * k})`;
        ctx.lineWidth = w * 0.6;
        this.line(a.x, a.y, b.x, b.y);
      } else if (b.live) {
        const w = short * 0.016 * k;
        ctx.strokeStyle = `rgba(110,210,255,${0.5 * k})`;
        ctx.lineWidth = w * 2.6;
        this.line(a.x, a.y, b.x, b.y);
        ctx.strokeStyle = `rgba(255,255,255,${0.95 * k})`;
        ctx.lineWidth = w;
        this.line(a.x, a.y, b.x, b.y);
      } else {
        ctx.strokeStyle = `rgba(200,200,200,${0.35 * k})`;
        ctx.lineWidth = Math.max(1, short * 0.004 * k);
        this.line(a.x, a.y, b.x, b.y);
      }
    }
    // 스윙 중이면 마지막 인식 점에서 예측한 칼끝(h.point)까지 이어 그린다
    const last = pts[pts.length - 1];
    if (h.swinging && last.live && (h.point.x !== last.x || h.point.y !== last.y)) {
      const w = short * (last.blade ? 0.055 : 0.016);
      ctx.strokeStyle = last.blade ? "rgba(170,215,255,0.85)" : "rgba(255,255,255,0.95)";
      ctx.lineWidth = last.blade ? w * 0.6 : w;
      this.line(last.x, last.y, h.point.x, h.point.y);
    }
  }

  private line(ax: number, ay: number, bx: number, by: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }

  private drawCursor(h: HandBlade, short: number): void {
    if (!h.visible) return;
    const { ctx } = this;
    const { x, y } = h.point;
    const r = short * 0.014;
    if (h.bladeOn) {
      // 손날: 넓은 띠
      const last = h.trail.length >= 2 ? h.trail[h.trail.length - 2] : null;
      const a = last ? Math.atan2(h.raw.y - last.y, h.raw.x - last.x) : 0;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = "rgba(120,180,255,0.35)";
      ctx.strokeStyle = "rgba(190,225,255,0.95)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-r * 2.6, -r * 0.6, r * 5.2, r * 1.2, r * 0.6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (h.fistOn) {
      ctx.fillStyle = "rgba(30,30,30,0.6)";
      ctx.strokeStyle = "rgba(120,120,120,0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.6, 0, TAU);
      ctx.fill();
      ctx.stroke();
      return;
    }
    if (h.cutting) {
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.beginPath();
      ctx.arc(x, y, r * 1.8, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,1)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, r * 0.3, 0, TAU);
      ctx.fill();
      return;
    }
    ctx.strokeStyle = "rgba(220,220,220,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
  }
}
