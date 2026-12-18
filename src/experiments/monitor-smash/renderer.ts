import type { Vec2 } from "@/lib/gesture/types";
import { DEFAULT_LOCALE, INTL_LOCALE, type Locale, type Localized } from "@/lib/i18n";
import type { DamageGrid } from "@/lib/smash/damage";
import type { BreakStyle, FinaleStyle, PunchOutcome } from "@/lib/smash/run";
import { GRID_COLS, GRID_ROWS, SCREEN_H, SCREEN_W, impactRadius } from "../../lib/smash/damage";
import { collapseShards, makeWeb, type Web } from "./cracks";
import { drawDesk } from "./desk";

/*
 * 유리 렌더러 (Canvas 2D).
 *
 * 좌표: 모든 판 상태(금, 구멍, 잔금, 액정 번짐, 조각, 가루)는 모니터 화면의 논리 좌표
 * 1600×1000 에 둔다. 그리는 순간에만 지금 캔버스 크기로 바꾸므로 창 크기가 바뀌어도
 * 깨진 자리가 그대로 남는다.
 *
 * 레이어:
 * - screen 캔버스(모니터 안): 데스크 → 액정 번짐·색줄 → 금·구멍·잔금 → 번쩍임 → 디버그 칸
 * - fx 캔버스(뷰포트 전체, position: fixed): 날아가는 조각, 가루, 붕괴 때의 전체 번쩍임
 * - 오프스크린 desk: 데스크 그림. 해상도만 바뀌면 같은 그림을 다시 그린다(고정 시드).
 * - 오프스크린 marks: 금·구멍·잔금. 고정 해상도(논리 크기 × MARK_SCALE)라 resize 와 무관하다.
 */

const LW = SCREEN_W;
const LH = SCREEN_H;
/** 시안 1px 에 해당하는 논리 크기. 시안 화면 폭은 약 1056px 였다. */
const PX = LW / 1056;
/** 금 레이어 해상도 배율. 2400×1500 이면 보통 화면에서 기기 픽셀과 거의 1:1 이다. */
const MARK_SCALE = 1.5;
const MAX_DPR = 2;
const MAX_BACKING = 4096;

// 오래 놀아도 느려지지 않도록 개수를 묶는다. 넘치면 오래된 것부터 버린다.
const MAX_SHARDS = 400;
const MAX_PARTICLES = 1500;
const MAX_FLASHES = 24;
const MAX_BLOTS = 40;
const MAX_LINES = 40;
/** 뷰포트 밖으로 이만큼(CSS px) 나간 조각은 버린다. */
const OFFSCREEN_MARGIN = 200;

/** 마지막 일격 뒤 와르르 무너지기까지 멈칫하는 시간 */
const COLLAPSE_DELAY_S = 0.26;
const COLLAPSE_SHAKE_PX = 28;
const FINALE_SHAKE_PX = 18;
const DEBRIS_SHAKE_PX = 3;
/** 마지막 일격의 큰 금 반경: 화면 대각선의 0.9 */
const FINALE_WEB_R = Math.hypot(LW, LH) * 0.9;

const LINE_COLORS = ["#ff00ff", "#00ffff", "#00ff66", "#ffffff", "#ff2a2a", "#3a6bff"] as const;

type Rng = () => number;
type ShardMode = "fall" | "blast";

interface Shard {
  /** 무게중심 기준 꼭짓점 */
  local: Vec2[];
  /** 처음 무게중심 (조각에 찍을 데스크 그림의 위치) */
  ox: number;
  oy: number;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  s: number;
  vs: number;
  g: number;
  life: number;
  delay: number;
  max: number;
  mode: ShardMode;
  alpha: number;
  seed: number;
  /** false 면 데스크 그림 없이 유리 빛깔만 (붕괴 뒤 부스러기) */
  textured: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
}

interface Flash {
  x: number;
  y: number;
  r: number;
  t: number;
  max: number;
  full: boolean;
}

interface Blot {
  x: number;
  y: number;
  r: number;
  target: number;
  circles: { dx: number; dy: number; rf: number }[];
}

interface ColorLine {
  x: number;
  w: number;
  col: string;
  a: number;
}

const finite = (v: number) => Number.isFinite(v);
const finitePt = (p: Vec2) => Number.isFinite(p.x) && Number.isFinite(p.y);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** 스타일별로 빠질 조각의 범위. 스펙 5.5 표와 시안의 hit() 를 그대로 옮겼다. */
export interface BreakPlan {
  /** 이 고리 번호까지의 조각이 빠진다. -1 이면 금만 간다. */
  lastRing: number;
  mode: ShardMode;
  /** 각 조각이 실제로 빠질 확률 */
  keep: number;
}

export function breakPlan(style: BreakStyle, k: number): BreakPlan {
  const kk = finite(k) ? clamp(k, 0, 1) : 0;
  switch (style) {
    case "crack":
      return { lastRing: kk > 0.8 ? 1 : kk > 0.45 ? 0 : -1, mode: "fall", keep: 0.8 };
    case "burst":
      return { lastRing: kk > 0.5 ? 1 : 0, mode: "blast", keep: 0.9 };
    case "lcd":
      return { lastRing: kk > 0.7 ? 0 : -1, mode: "fall", keep: 0.8 };
  }
}

/** 거미줄 금을 중심 기준으로 키운다. 가지 금은 길이를 그대로 두고 자리만 옮긴다. */
export function enlargeWeb(web: Web, factor: number): Web {
  const f = finite(factor) && factor > 0 ? factor : 1;
  const s = (p: Vec2): Vec2 => ({ x: web.cx + (p.x - web.cx) * f, y: web.cy + (p.y - web.cy) * f });
  return {
    cx: web.cx,
    cy: web.cy,
    rays: web.rays.map((r) => r.map(s)),
    rings: web.rings.map((r) => r.map(s)),
    branches: web.branches.map((b) => {
      const to = s(b[0]);
      const dx = to.x - b[0].x;
      const dy = to.y - b[0].y;
      return b.map((p) => ({ x: p.x + dx, y: p.y + dy }));
    }),
    cells: web.cells.map((c) => c.map(s)),
    cellRing: [...web.cellRing],
  };
}

/** 배열 끝에 넣되 max 개를 넘으면 오래된 것부터 버린다. */
function pushCapped<T>(arr: T[], item: T, max: number): void {
  if (arr.length >= max) arr.splice(0, arr.length - max + 1);
  arr.push(item);
}

function polyPath(ctx: CanvasRenderingContext2D, poly: Vec2[]): void {
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
}

function strokePts(ctx: CanvasRenderingContext2D, pts: Vec2[], w: number, col: string): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.lineWidth = w;
  ctx.strokeStyle = col;
  ctx.stroke();
}

/** 금 한 줄: 아래에 어두운 그림자, 위에 밝은 선. s 는 0~1 진하기. */
function crackLine(ctx: CanvasRenderingContext2D, pts: Vec2[], s: number): void {
  if (pts.length < 2) return;
  strokePts(
    ctx,
    pts.map((p) => ({ x: p.x + 0.8 * PX, y: p.y + 0.9 * PX })),
    1.3 * PX,
    `rgba(0,0,0,${0.4 * s})`,
  );
  strokePts(ctx, pts, (0.6 + 0.9 * s) * PX, `rgba(235,245,255,${0.3 + 0.6 * s})`);
}

/** 디버그 칸에서 다 깨진 칸 표시 */
const BROKEN_LABEL: Localized<string> = { ko: "깨짐", en: "broken" };

export interface GlassRendererOptions {
  /** 모니터 화면 캔버스 */
  screen: HTMLCanvasElement;
  /** 뷰포트 전체를 덮는 효과 캔버스 (position: fixed, pointer-events: none) */
  fx: HTMLCanvasElement;
  /** 흔들 요소 (모니터 전체). style.transform 만 쓴다. */
  shake: HTMLElement;
  rng?: Rng;
  /** 화면 속 글자(메뉴·창 제목·디버그 체력)의 언어. 기본 영어 */
  locale?: Locale;
}

export class GlassRenderer {
  private readonly screen: HTMLCanvasElement;
  private readonly fx: HTMLCanvasElement;
  private readonly shakeEl: HTMLElement;
  private readonly rng: Rng;
  private readonly sg: CanvasRenderingContext2D | null;
  private readonly fg: CanvasRenderingContext2D | null;
  private readonly desk: HTMLCanvasElement;
  private readonly deskG: CanvasRenderingContext2D | null;
  private readonly marks: HTMLCanvasElement;
  private readonly marksG: CanvasRenderingContext2D | null;

  private fxDpr = 1;
  private shards: Shard[] = [];
  private particles: Particle[] = [];
  private flashes: Flash[] = [];
  private blots: Blot[] = [];
  private lines: ColorLine[] = [];
  /** 붕괴 때 뷰포트 전체 번쩍임 */
  private fxFlash: { t: number; max: number } | null = null;
  private shakePx = 0;
  private glitch = 0;
  /** 붕괴 뒤: 화면이 검게 남는다 */
  private blackout = false;
  private pendingCollapse: { x: number; y: number; style: FinaleStyle; left: number } | null = null;
  private grid: DamageGrid | null = null;
  private debug = false;
  private disposed = false;
  private readonly locale: Locale;
  private readonly hpFmt: Intl.NumberFormat;
  /** 동작 줄이기 설정: 흔들림과 화면 전체 번쩍임을 끈다 */
  private readonly reduceMotion: boolean;

  constructor(opts: GlassRendererOptions) {
    this.locale = opts.locale ?? DEFAULT_LOCALE;
    this.hpFmt = new Intl.NumberFormat(INTL_LOCALE[this.locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    this.screen = opts.screen;
    this.fx = opts.fx;
    this.shakeEl = opts.shake;
    this.rng = opts.rng ?? Math.random;
    this.reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    this.sg = this.screen.getContext("2d");
    this.fg = this.fx.getContext("2d");

    this.desk = document.createElement("canvas");
    this.deskG = this.desk.getContext("2d");
    // 화면 크기를 알기 전에도 조각에 찍을 그림이 있도록 논리 크기로 먼저 그린다.
    this.renderDesk(LW, LH);

    this.marks = document.createElement("canvas");
    this.marks.width = Math.round(LW * MARK_SCALE);
    this.marks.height = Math.round(LH * MARK_SCALE);
    this.marksG = this.marks.getContext("2d");
    this.marksG?.setTransform(MARK_SCALE, 0, 0, MARK_SCALE, 0, 0);

    this.resize();
  }

  /* ------------------------------------------------------------ 공개 API */

  /** 판 상태는 그대로 두고 캔버스 해상도만 지금 크기에 맞춘다. */
  resize(): void {
    if (this.disposed) return;
    const raw = window.devicePixelRatio;
    const dpr = finite(raw) && raw > 0 ? Math.min(MAX_DPR, raw) : 1;

    // 흔들림 transform 의 영향을 받지 않는 레이아웃 크기를 쓴다.
    const cw = this.screen.clientWidth;
    const ch = this.screen.clientHeight;
    let screenChanged = false;
    if (finite(cw) && finite(ch) && cw > 0 && ch > 0) {
      const scale = Math.min(dpr, MAX_BACKING / cw, MAX_BACKING / ch);
      const bw = Math.max(1, Math.round(cw * scale));
      const bh = Math.max(1, Math.round(ch * scale));
      if (this.screen.width !== bw || this.screen.height !== bh) {
        this.screen.width = bw;
        this.screen.height = bh;
        screenChanged = true;
      }
      if (this.desk.width !== bw || this.desk.height !== bh) this.renderDesk(bw, bh);
    }

    const vw = this.fx.clientWidth || window.innerWidth;
    const vh = this.fx.clientHeight || window.innerHeight;
    if (finite(vw) && finite(vh) && vw > 0 && vh > 0) {
      const fdpr = Math.min(dpr, MAX_BACKING / vw, MAX_BACKING / vh);
      const fw = Math.max(1, Math.round(vw * fdpr));
      const fh = Math.max(1, Math.round(vh * fdpr));
      if (this.fx.width !== fw || this.fx.height !== fh) {
        this.fx.width = fw;
        this.fx.height = fh;
      }
      this.fxDpr = fdpr;
    }

    // 백킹 크기를 바꾸면 캔버스가 비워진다. ResizeObserver 콜백은 rAF 뒤·그리기 전에 돌므로
    // 여기서 바로 다시 그려야 빈 화면이 한 프레임 찍히지 않는다. 크기가 그대로면 다시 그리지 않는다.
    if (screenChanged) this.renderScreen();
  }

  /** 펀치 결과를 그린다. 소리에 쓸 빠진 조각 수를 돌려준다. */
  apply(outcome: PunchOutcome, grid: DamageGrid): { shards: number } {
    if (this.disposed || outcome.kind === "miss") return { shards: 0 };
    const { x, y } = outcome.at;
    if (!finite(x) || !finite(y)) return { shards: 0 };
    const k = finite(outcome.k) ? clamp(outcome.k, 0, 1) : 0;
    this.grid = grid;
    if (outcome.kind === "debris") return { shards: this.debris(x, y) };

    const shards = this.hit(x, y, k, outcome.style, outcome.damage.newlyBroken, grid);
    if (outcome.finale) this.finale(x, y, outcome.finale);
    return { shards };
  }

  setDebug(on: boolean): void {
    this.debug = on;
  }

  /** 물리 갱신과 그리기. rAF 에서 부른다. */
  tick(dtS: number): void {
    if (this.disposed) return;
    const dt = finite(dtS) && dtS > 0 ? Math.min(0.05, dtS) : 0;
    this.updateShake(dt);
    const rect = this.screen.getBoundingClientRect();
    this.update(dt, rect);
    this.renderScreen();
    this.renderFx(rect);
  }

  /** 새 판: 금·구멍·조각을 모두 지운다. 데스크 그림과 디버그 표시 여부는 유지한다. */
  reset(): void {
    this.shards = [];
    this.particles = [];
    this.flashes = [];
    this.blots = [];
    this.lines = [];
    this.fxFlash = null;
    this.glitch = 0;
    this.blackout = false;
    this.pendingCollapse = null;
    this.grid = null;
    this.clearMarks();
    this.shakePx = 0;
    this.shakeEl.style.transform = "";
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.disposed = true;
    const f = this.fg;
    if (f) {
      f.setTransform(1, 0, 0, 1, 0, 0);
      f.clearRect(0, 0, this.fx.width, this.fx.height);
    }
    // 오프스크린 캔버스 메모리를 바로 돌려준다.
    this.desk.width = 0;
    this.desk.height = 0;
    this.marks.width = 0;
    this.marks.height = 0;
  }

  /* ------------------------------------------------------------ 타격 */

  private rand(a: number, b: number): number {
    return a + this.rng() * (b - a);
  }

  /** 시안 hit(): 거미줄 금 → 조각 빠짐 → 가루 → (LCD) 번짐·색줄·지직 → 번쩍임·흔들림 → 깨진 칸 잔금 */
  private hit(x: number, y: number, k: number, style: BreakStyle, newlyBroken: number[], grid: DamageGrid): number {
    const web = makeWeb(x, y, k, this.rng);
    if (this.marksG) this.drawWeb(this.marksG, web, k);

    const plan = breakPlan(style, k);
    let n = 0;
    for (let i = 0; i < web.cells.length; i++) {
      if (web.cellRing[i] > plan.lastRing) continue;
      if (this.rng() > plan.keep) continue;
      const poly = web.cells[i];
      if (poly.length < 3 || !poly.every(finitePt)) continue;
      this.cutHole(poly);
      const delay = plan.mode === "fall" ? this.rand(0, 0.12) : 0;
      pushCapped(this.shards, this.makeShard(poly, plan.mode, x, y, delay, true), MAX_SHARDS);
      n++;
    }

    const burst = style === "burst";
    this.dust(x, y, Math.round(burst ? 40 + 60 * k : 10 + 25 * k), burst ? 1.5 : 1);

    if (style === "lcd") {
      pushCapped(this.blots, this.makeBlot(x, y, (20 + 110 * k) * PX), MAX_BLOTS);
      // 스펙: 세로 색줄 1~3개
      const nl = Math.min(3, 1 + Math.floor(this.rng() * (1 + 2 * k)));
      for (let i = 0; i < nl; i++) {
        pushCapped(
          this.lines,
          {
            x: clamp(x + this.rand(-140, 140) * PX, 0, LW - 2 * PX),
            w: this.rand(1, 3) * PX,
            col: LINE_COLORS[Math.floor(this.rng() * LINE_COLORS.length) % LINE_COLORS.length],
            a: this.rand(0.5, 0.9),
          },
          MAX_LINES,
        );
      }
      this.glitch = Math.max(this.glitch, 0.15 + 0.25 * k);
    }

    pushCapped(this.flashes, { x, y, r: (40 + 140 * k) * PX, t: 0, max: burst ? 0.16 : 0.1, full: false }, MAX_FLASHES);
    this.shakePx = Math.max(this.shakePx, (4 + 12 * k) * (burst ? 1.7 : 1));

    for (const i of newlyBroken) {
      if (Number.isInteger(i) && i >= 0 && i < GRID_COLS * GRID_ROWS) this.frostCell(grid.cellRect(i));
    }
    return n;
  }

  /** 시안 finale(): 화면을 가로지르는 큰 금, 지직, 흔들림. 약 0.26초 뒤 무너진다. */
  private finale(x: number, y: number, style: FinaleStyle): void {
    const web = enlargeWeb(makeWeb(x, y, 1, this.rng), FINALE_WEB_R / impactRadius(1));
    if (this.marksG) this.drawWeb(this.marksG, web, 1);
    this.glitch = Math.max(this.glitch, 0.3);
    this.shakePx = Math.max(this.shakePx, FINALE_SHAKE_PX);
    this.pendingCollapse = { x, y, style, left: COLLAPSE_DELAY_S };
  }

  /** 시안 collapse(): 화면 전체가 154조각으로 나뉘어 맞은 자리 가까운 것부터 떨어지거나 터진다. */
  private collapse(x: number, y: number, style: FinaleStyle): void {
    const mode: ShardMode = style === "burst" ? "blast" : "fall";
    const diag = Math.hypot(LW, LH);
    for (const tri of collapseShards(LW, LH, this.rng)) {
      const tcx = (tri[0].x + tri[1].x + tri[2].x) / 3;
      const tcy = (tri[0].y + tri[1].y + tri[2].y) / 3;
      const dist = Math.hypot(tcx - x, tcy - y) / diag;
      const delay = mode === "blast" ? dist * 0.15 : 0.02 + dist * 0.35 + this.rand(0, 0.06);
      pushCapped(this.shards, this.makeShard(tri, mode, x, y, delay, true), MAX_SHARDS);
    }
    this.blackout = true;
    this.clearMarks();
    this.blots = [];
    this.lines = [];
    if (!this.reduceMotion) {
      pushCapped(this.flashes, { x: 0, y: 0, r: 0, t: 0, max: 0.35, full: true }, MAX_FLASHES);
      this.fxFlash = { t: 0, max: 0.35 };
    }
    this.shakePx = COLLAPSE_SHAKE_PX;
    this.dust(x, y, 160, 1.6);
  }

  /** 다 깨진 뒤 빈 화면을 칠 때: 남은 부스러기 몇 개와 가루 */
  private debris(x: number, y: number): number {
    const n = 3 + Math.floor(this.rng() * 4);
    for (let i = 0; i < n; i++) {
      const px = x + this.rand(-30, 30) * PX;
      const py = y + this.rand(-30, 30) * PX;
      const size = this.rand(6, 16) * PX;
      const a0 = this.rand(0, Math.PI * 2);
      const tri: Vec2[] = [0, 1, 2].map((j) => {
        const a = a0 + (j * Math.PI * 2) / 3 + this.rand(-0.4, 0.4);
        const r = size * this.rand(0.6, 1);
        return { x: px + Math.cos(a) * r, y: py + Math.sin(a) * r };
      });
      pushCapped(this.shards, this.makeShard(tri, "fall", x, y, this.rand(0, 0.08), false), MAX_SHARDS);
    }
    this.dust(x, y, 14, 0.8);
    this.shakePx = Math.max(this.shakePx, DEBRIS_SHAKE_PX);
    return n;
  }

  /* ------------------------------------------------------------ 금 레이어 (논리 좌표, 고정 해상도) */

  private clearMarks(): void {
    const g = this.marksG;
    if (!g) return;
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.marks.width, this.marks.height);
    g.restore();
  }

  /** 울퉁불퉁한 꺾은선 (cracks.ts 의 jag 와 같은 방식, 그리기용) */
  private jag(pts: Vec2[], segs: number, amp: number): Vec2[] {
    const out: Vec2[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        const o = this.rand(-1, 1) * len * amp;
        out.push({ x: a.x + dx * t + nx * o, y: a.y + dy * t + ny * o });
      }
      out.push(b);
    }
    return out;
  }

  /** 시안 drawWeb(): 하얀 서리 → 갈래 금 → 동심원 금 → 가지 금 → 부서진 중심 */
  private drawWeb(g: CanvasRenderingContext2D, web: Web, k: number): void {
    const { cx, cy } = web;
    let maxLen = 0;
    for (const r of web.rays) {
      const end = r[r.length - 1];
      maxLen = Math.max(maxLen, Math.hypot(end.x - cx, end.y - cy));
    }
    if (!finite(maxLen) || maxLen <= 0) return;

    g.save();
    g.lineCap = "round";
    g.lineJoin = "round";

    const fr = g.createRadialGradient(cx, cy, 0, cx, cy, maxLen * 0.35);
    fr.addColorStop(0, `rgba(255,255,255,${0.1 + 0.12 * k})`);
    fr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fr;
    g.beginPath();
    g.arc(cx, cy, maxLen * 0.35, 0, Math.PI * 2);
    g.fill();

    for (const r of web.rays) {
      for (let j = 1; j < r.length; j++) {
        const rr = Math.hypot(r[j].x - cx, r[j].y - cy);
        crackLine(g, this.jag([r[j - 1], r[j]], 4, 0.05), clamp(1 - rr / (maxLen * 1.1), 0.15, 1));
      }
    }

    // 고리는 첫 점을 끝에 되풀이하지 않으므로 마지막 점과 첫 점을 이어 닫는다.
    web.rings.forEach((ring, ri) => {
      const j = ri + 1;
      const n = ring.length;
      for (let i = 0; i < n; i++) {
        if (this.rng() < 0.15 + j * 0.12) continue;
        const a = ring[i];
        const b = ring[(i + 1) % n];
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        m.x += (cx - m.x) * 0.06;
        m.y += (cy - m.y) * 0.06;
        crackLine(g, this.jag([a, m, b], 2, 0.08), (1 - j * 0.22) * 0.8);
      }
    });

    for (const b of web.branches) crackLine(g, b, 0.35);

    const cr = (4 + 8 * k) * PX;
    const cg = g.createRadialGradient(cx, cy, 0, cx, cy, cr * 2.2);
    cg.addColorStop(0, "rgba(255,255,255,.95)");
    cg.addColorStop(0.4, "rgba(255,255,255,.45)");
    cg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = cg;
    g.beginPath();
    g.arc(cx, cy, cr * 2.2, 0, Math.PI * 2);
    g.fill();
    const chips = 14 + 20 * k;
    for (let i = 0; i < chips; i++) {
      const a = this.rand(0, Math.PI * 2);
      const r0 = this.rand(0, cr);
      const l = this.rand(3 * PX, cr * 1.6);
      const a2 = a + this.rand(-0.5, 0.5);
      crackLine(
        g,
        [
          { x: cx + Math.cos(a) * r0, y: cy + Math.sin(a) * r0 },
          { x: cx + Math.cos(a2) * (r0 + l), y: cy + Math.sin(a2) * (r0 + l) },
        ],
        0.7,
      );
    }
    g.restore();
  }

  /** 시안 frostCell(): 다 깨진 칸에 잔금을 덮는다. */
  private frostCell(c: { x: number; y: number; w: number; h: number }): void {
    const g = this.marksG;
    if (!g) return;
    g.save();
    g.beginPath();
    g.rect(c.x, c.y, c.w, c.h);
    g.clip();
    g.fillStyle = "rgba(220,230,255,.05)";
    g.fillRect(c.x, c.y, c.w, c.h);
    g.lineCap = "round";
    for (let i = 0; i < 22; i++) {
      let p = { x: this.rand(c.x, c.x + c.w), y: this.rand(c.y, c.y + c.h) };
      let a = this.rand(0, Math.PI * 2);
      const pts = [p];
      for (let s = 0; s < 3; s++) {
        a += this.rand(-0.6, 0.6);
        const l = this.rand(6, 16) * PX;
        p = { x: p.x + Math.cos(a) * l, y: p.y + Math.sin(a) * l };
        pts.push(p);
      }
      crackLine(g, pts, 0.3);
    }
    g.restore();
  }

  /** 시안 cutHole(): 조각이 빠진 자리는 검은 구멍과 밝은 테두리 */
  private cutHole(poly: Vec2[]): void {
    const g = this.marksG;
    if (!g) return;
    g.save();
    g.fillStyle = "#030304";
    polyPath(g, poly);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,.85)";
    g.lineWidth = 1.2 * PX;
    g.lineJoin = "round";
    polyPath(g, poly);
    g.stroke();
    g.restore();
  }

  /* ------------------------------------------------------------ 조각·가루·번짐 */

  /** 시안 makeShard(): fall 은 중력으로 떨어지고, blast 는 나를 향해 커지며 사라진다. */
  private makeShard(poly: Vec2[], mode: ShardMode, ix: number, iy: number, delay: number, textured: boolean): Shard {
    let cx = 0;
    let cy = 0;
    for (const p of poly) {
      cx += p.x;
      cy += p.y;
    }
    cx /= poly.length;
    cy /= poly.length;
    const local = poly.map((p) => ({ x: p.x - cx, y: p.y - cy }));
    const dx = cx - ix;
    const dy = cy - iy;
    const d = Math.hypot(dx, dy) || 1;
    const base = { local, ox: cx, oy: cy, cx, cy, rot: 0, s: 1, life: 0, delay, mode, alpha: 1, seed: this.rand(0, 6), textured };
    if (mode === "blast") {
      const sp = this.rand(180, 620) * PX;
      return {
        ...base,
        vx: (dx / d) * sp,
        vy: (dy / d) * sp - 80 * PX,
        vr: this.rand(-10, 10),
        vs: this.rand(1.4, 3.2),
        g: 500 * PX,
        max: this.rand(0.6, 1.0),
      };
    }
    return {
      ...base,
      vx: (dx / d) * this.rand(20, 80) * PX,
      vy: this.rand(-50, 20) * PX,
      vr: this.rand(-4, 4),
      vs: 0,
      g: 1500 * PX,
      max: 3,
    };
  }

  /** 시안 burst(): 반짝이 가루 */
  private dust(x: number, y: number, n: number, power: number): void {
    for (let i = 0; i < n; i++) {
      pushCapped(
        this.particles,
        {
          x,
          y,
          vx: this.rand(-1, 1) * this.rand(80, 500) * power * PX,
          vy: this.rand(-1, 0.4) * this.rand(80, 460) * power * PX,
          life: 0,
          max: this.rand(0.4, 1.1),
          size: this.rand(1, 2.6) * PX,
        },
        MAX_PARTICLES,
      );
    }
  }

  /** 시안 makeBlot(): 액정이 검게 번지는 얼룩 (원 6개) */
  private makeBlot(x: number, y: number, target: number): Blot {
    const circles = Array.from({ length: 6 }, (_, i) => ({
      dx: i ? this.rand(-0.5, 0.5) : 0,
      dy: i ? this.rand(-0.5, 0.5) : 0,
      rf: i ? this.rand(0.35, 0.7) : 0.8,
    }));
    return { x, y, r: 4 * PX, target, circles };
  }

  /* ------------------------------------------------------------ 갱신 */

  private updateShake(dt: number): void {
    if (this.reduceMotion) {
      this.shakePx = 0;
      return;
    }
    if (this.shakePx > 0.3) {
      const s = this.shakePx;
      const tx = this.rand(-1, 1) * s;
      const ty = this.rand(-1, 1) * s;
      const rot = this.rand(-1, 1) * s * 0.03;
      this.shakeEl.style.transform = `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) rotate(${rot.toFixed(3)}deg)`;
      this.shakePx *= Math.exp(-dt * 12);
    } else if (this.shakePx !== 0) {
      this.shakePx = 0;
      this.shakeEl.style.transform = "";
    }
  }

  private update(dt: number, rect: DOMRect): void {
    if (this.pendingCollapse) {
      this.pendingCollapse.left -= dt;
      if (this.pendingCollapse.left <= 0) {
        const { x, y, style } = this.pendingCollapse;
        this.pendingCollapse = null;
        this.collapse(x, y, style);
      }
    }

    const rectOk = finite(rect.left) && finite(rect.top) && rect.width > 0 && rect.height > 0;
    const sx = rectOk ? rect.width / LW : 0;
    const sy = rectOk ? rect.height / LH : 0;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    for (const s of this.shards) {
      s.life += dt;
      if (s.life < s.delay) continue;
      s.vy += s.g * dt;
      s.cx += s.vx * dt;
      s.cy += s.vy * dt;
      s.rot += s.vr * dt;
      s.s += s.vs * dt;
      const lt = s.life - s.delay;
      s.alpha =
        s.mode === "blast" ? clamp(1 - lt / s.max, 0, 1) : lt > s.max ? clamp(1 - (lt - s.max) / 0.3, 0, 1) : 1;
    }
    this.shards = this.shards.filter((s) => {
      if (!(s.alpha > 0) || !finite(s.cx) || !finite(s.cy) || !finite(s.rot) || !finite(s.s)) return false;
      if (!rectOk) return true;
      const vx = rect.left + s.cx * sx;
      const vy = rect.top + s.cy * sy;
      return vy < vh + OFFSCREEN_MARGIN && vx > -OFFSCREEN_MARGIN * 2 && vx < vw + OFFSCREEN_MARGIN * 2;
    });

    const pg = 900 * PX;
    for (const p of this.particles) {
      p.life += dt;
      p.vy += pg * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.particles = this.particles.filter((p) => p.life < p.max && finite(p.x) && finite(p.y));

    for (const f of this.flashes) f.t += dt;
    this.flashes = this.flashes.filter((f) => f.t < f.max);
    if (this.fxFlash) {
      this.fxFlash.t += dt;
      if (this.fxFlash.t >= this.fxFlash.max) this.fxFlash = null;
    }

    const grow = Math.min(1, dt * 3);
    for (const b of this.blots) b.r += (b.target - b.r) * grow;
    this.glitch = Math.max(0, this.glitch - dt);
  }

  /* ------------------------------------------------------------ 그리기 */

  private renderDesk(bw: number, bh: number): void {
    const g = this.deskG;
    this.desk.width = bw;
    this.desk.height = bh;
    if (!g) return;
    g.setTransform(bw / LW, 0, 0, bh / LH, 0, 0);
    drawDesk(g, LW, LH, this.locale);
  }

  private renderScreen(): void {
    const g = this.sg;
    const W = this.screen.width;
    const H = this.screen.height;
    if (!g || W <= 0 || H <= 0) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, W, H);
    g.setTransform(W / LW, 0, 0, H / LH, 0, 0);

    if (this.blackout) {
      g.fillStyle = "#020203";
      g.fillRect(0, 0, LW, LH);
    } else {
      this.drawDeskLayer(g);
      for (const b of this.blots) {
        for (const c of b.circles) {
          const cx = b.x + c.dx * b.r;
          const cy = b.y + c.dy * b.r;
          const rr = Math.max(PX, c.rf * b.r);
          if (!finite(cx) || !finite(cy) || !finite(rr)) continue;
          const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
          gr.addColorStop(0, "rgba(0,0,0,.96)");
          gr.addColorStop(0.6, "rgba(8,0,18,.88)");
          gr.addColorStop(0.85, "rgba(110,40,255,.35)");
          gr.addColorStop(1, "rgba(0,255,220,0)");
          g.fillStyle = gr;
          g.beginPath();
          g.arc(cx, cy, rr, 0, Math.PI * 2);
          g.fill();
        }
      }
      for (const l of this.lines) {
        g.globalAlpha = l.a * this.rand(0.7, 1);
        g.fillStyle = l.col;
        g.fillRect(l.x, 0, l.w, LH);
      }
      g.globalAlpha = 1;
    }

    if (this.marks.width > 0) g.drawImage(this.marks, 0, 0, LW, LH);

    for (const f of this.flashes) {
      const a = 1 - f.t / f.max;
      if (f.full) {
        g.fillStyle = `rgba(255,255,255,${0.85 * a})`;
        g.fillRect(0, 0, LW, LH);
        continue;
      }
      const gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      gr.addColorStop(0, `rgba(255,255,255,${0.9 * a})`);
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }

    if (this.debug) this.drawDebug(g);
  }

  /** 데스크. LCD 지직 중에는 가로 띠를 엇갈려 찢어진 듯 그린다. */
  private drawDeskLayer(g: CanvasRenderingContext2D): void {
    const d = this.desk;
    if (d.width <= 0 || d.height <= 0) return;
    if (this.glitch <= 0) {
      g.drawImage(d, 0, 0, LW, LH);
      return;
    }
    const bands = 9;
    const dsy = d.height / LH;
    for (let i = 0; i < bands; i++) {
      const y0 = (LH * i) / bands;
      const h = LH / bands;
      const off = this.rng() < 0.5 ? this.rand(-26, 26) * PX : 0;
      const srcY = y0 * dsy;
      const srcH = Math.min(h * dsy, d.height - srcY);
      if (srcH <= 0) continue;
      g.drawImage(d, 0, srcY, d.width, srcH, off, y0, LW, h);
    }
    if (this.rng() < 0.5) {
      g.fillStyle = "rgba(0,0,0,.6)";
      g.fillRect(0, this.rand(0, LH), LW, this.rand(4, 30) * PX);
    }
  }

  /** 판정 칸 경계와 남은 체력 (D 키) */
  private drawDebug(g: CanvasRenderingContext2D): void {
    const cw = LW / GRID_COLS;
    const ch = LH / GRID_ROWS;
    g.save();
    g.lineWidth = PX;
    g.font = `600 ${16 * PX}px ui-monospace, Menlo, monospace`;
    g.textAlign = "left";
    g.textBaseline = "top";
    for (let i = 0; i < GRID_COLS * GRID_ROWS; i++) {
      const x = (i % GRID_COLS) * cw;
      const y = Math.floor(i / GRID_COLS) * ch;
      const raw = this.grid ? this.grid.hp[i] : 1;
      const broken = finite(raw) && raw <= 0;
      const hp = finite(raw) ? clamp(raw, 0, 1) : 0;
      g.strokeStyle = "rgba(0,255,180,.35)";
      g.strokeRect(x, y, cw, ch);
      g.fillStyle = broken ? "rgba(255,77,61,.22)" : `rgba(0,255,180,${0.12 * (1 - hp)})`;
      g.fillRect(x, y, cw, ch);
      g.fillStyle = broken ? "rgba(255,120,110,.95)" : "rgba(0,255,180,.9)";
      g.fillText(broken ? BROKEN_LABEL[this.locale] : this.hpFmt.format(hp), x + 8 * PX, y + 6 * PX);
    }
    g.restore();
  }

  private renderFx(rect: DOMRect): void {
    const f = this.fg;
    if (!f) return;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.globalAlpha = 1;
    f.clearRect(0, 0, this.fx.width, this.fx.height);
    f.setTransform(this.fxDpr, 0, 0, this.fxDpr, 0, 0);

    const rectOk = finite(rect.left) && finite(rect.top) && rect.width > 0 && rect.height > 0;
    if (rectOk) {
      const sx = rect.width / LW;
      const sy = rect.height / LH;
      const d = this.desk;
      const canTexture = d.width > 0 && d.height > 0;
      for (const s of this.shards) {
        const glint = Math.abs(Math.sin(s.rot * 1.7 + s.seed));
        f.save();
        f.translate(rect.left + s.cx * sx, rect.top + s.cy * sy);
        f.rotate(s.rot);
        f.scale(s.s * sx, s.s * sy);
        f.globalAlpha = s.alpha;
        polyPath(f, s.local);
        if (s.textured && canTexture) {
          f.save();
          f.clip();
          f.drawImage(d, -s.ox, -s.oy, LW, LH);
          f.fillStyle = `rgba(220,235,255,${0.06 + 0.24 * glint})`;
          f.fill();
          f.restore();
        } else {
          f.fillStyle = `rgba(200,220,240,${0.25 + 0.35 * glint})`;
          f.fill();
        }
        polyPath(f, s.local);
        f.lineWidth = (1.1 * PX) / Math.max(0.01, s.s);
        f.strokeStyle = "rgba(255,255,255,.8)";
        f.stroke();
        f.restore();
      }

      for (const p of this.particles) {
        f.globalAlpha = clamp(1 - p.life / p.max, 0, 1);
        f.fillStyle = this.rng() < 0.3 ? "#cfe6ff" : "#ffffff";
        f.fillRect(rect.left + p.x * sx, rect.top + p.y * sy, p.size * sx, p.size * sy);
      }
      f.globalAlpha = 1;
    }

    if (this.fxFlash) {
      const a = 1 - this.fxFlash.t / this.fxFlash.max;
      f.fillStyle = `rgba(255,255,255,${0.25 * a})`;
      f.fillRect(0, 0, this.fx.width / this.fxDpr, this.fx.height / this.fxDpr);
    }
  }
}
