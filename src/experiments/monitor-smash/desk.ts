/**
 * 모니터 속 컴퓨터 화면(야근 중인 코드 창, 엑셀 창, Dock).
 * 유리 조각에 이 그림이 그대로 찍혀 떨어지므로 캔버스로 그린다.
 *
 * 같은 그림을 몇 번이고 다시 그릴 수 있도록(창 크기가 바뀌면 해상도만 바꿔 다시 그린다)
 * 무작위 값은 고정 시드의 난수로 만든다.
 */

import { DEFAULT_LOCALE, defineText, INTL_LOCALE, type Locale } from "@/lib/i18n";

/** 시안의 화면 폭(CSS px). 시안에서 px 로 쓴 크기를 이 폭에 대한 비율로 옮긴다. */
const SPIKE_W = 1056;
const SPIKE_H = 660;
const SEED = 0x5eed_2026;

const FONT = `-apple-system, "Apple SD Gothic Neo", sans-serif`;
const MONO = `ui-monospace, Menlo, monospace`;

const TEXT = defineText({
  ko: {
    menu: "●   파일    편집    보기    윈도우    도움말",
    clock: "금  오후 11:58",
    codeTitle: "main.ts — 야근 14일째",
    sheetTitle: "Q4_실적_최종_진짜최종(3).xlsx",
    head: ["", "1월", "2월", "3월", "합계", "목표"],
    row: (r: number) => `항목 ${r}`,
  },
  en: {
    menu: "●   File    Edit    View    Window    Help",
    clock: "Fri  11:58 PM",
    codeTitle: "main.ts — overtime, day 14",
    sheetTitle: "Q4_results_FINAL_really_final(3).xlsx",
    head: ["", "Jan", "Feb", "Mar", "Total", "Target"],
    row: (r: number) => `Item ${r}`,
  },
});

/** 고정 시드 난수 (mulberry32) */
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

/** shadowBlur·shadowOffset 은 변환 행렬을 따르지 않으므로 기기 픽셀 배율을 직접 곱한다. */
function deviceScale(ctx: CanvasRenderingContext2D): number {
  try {
    const m = ctx.getTransform();
    const s = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
    return Number.isFinite(s) && s > 0 ? s : 1;
  } catch {
    return 1;
  }
}

/** 컴퓨터 화면을 (0,0)–(w,h) 논리 좌표로 그린다. 해상도 배율은 호출자가 ctx 변환으로 정한다. */
export function drawDesk(ctx: CanvasRenderingContext2D, w: number, h: number, locale: Locale = DEFAULT_LOCALE): void {
  if (!(Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0)) return;
  const t = TEXT[locale];
  const fmt = new Intl.NumberFormat(INTL_LOCALE[locale]);
  const rng = seeded(SEED);
  const rand = (a: number, b: number) => a + rng() * (b - a);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];
  /** 시안 1px 에 해당하는 논리 크기 */
  const u = Math.min(w / SPIKE_W, h / SPIKE_H);
  const dev = deviceScale(ctx);

  const c = ctx;
  c.save();
  c.clearRect(0, 0, w, h);

  // 바탕화면
  const gr = c.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, "#14213d");
  gr.addColorStop(0.55, "#5b2a6e");
  gr.addColorStop(1, "#f0805a");
  c.fillStyle = gr;
  c.fillRect(0, 0, w, h);
  for (const [px, py, pr, col] of [
    [0.2, 0.85, 0.5, "rgba(255,170,90,.35)"],
    [0.85, 0.15, 0.4, "rgba(90,160,255,.3)"],
  ] as const) {
    const rg = c.createRadialGradient(w * px, h * py, 0, w * px, h * py, w * pr);
    rg.addColorStop(0, col);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = rg;
    c.fillRect(0, 0, w, h);
  }

  // 메뉴 막대
  const mb = h * 0.045;
  c.fillStyle = "rgba(20,20,28,.5)";
  c.fillRect(0, 0, w, mb);
  c.fillStyle = "rgba(255,255,255,.9)";
  c.font = `600 ${h * 0.024}px ${FONT}`;
  c.textBaseline = "middle";
  c.textAlign = "left";
  c.fillText(t.menu, w * 0.015, mb / 2);
  c.textAlign = "right";
  c.fillText(t.clock, w * 0.985, mb / 2);
  c.textAlign = "left";

  const windowFrame = (x: number, y: number, ww: number, wh: number, bg: string, bar: string, title: string, titleCol: string) => {
    const th = Math.max(18 * u, h * 0.05);
    c.save();
    c.shadowColor = "rgba(0,0,0,.45)";
    c.shadowBlur = 26 * u * dev;
    c.shadowOffsetY = 10 * u * dev;
    c.beginPath();
    c.roundRect(x, y, ww, wh, 10 * u);
    c.fillStyle = bg;
    c.fill();
    c.restore();
    c.save();
    c.beginPath();
    c.roundRect(x, y, ww, wh, 10 * u);
    c.clip();
    c.fillStyle = bar;
    c.fillRect(x, y, ww, th);
    ["#ff5f57", "#ffbd2e", "#28c840"].forEach((col, i) => {
      c.fillStyle = col;
      c.beginPath();
      c.arc(x + (14 + i * 16) * u, y + th / 2, 5 * u, 0, Math.PI * 2);
      c.fill();
    });
    c.fillStyle = titleCol;
    c.font = `600 ${h * 0.021}px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(title, x + ww / 2, y + th / 2);
    c.textAlign = "left";
    c.restore();
    return th;
  };

  // 코드 창
  {
    const [x, y, ww, wh] = [w * 0.04, h * 0.1, w * 0.5, h * 0.62];
    const th = windowFrame(x, y, ww, wh, "#1d1f26", "#2a2c35", t.codeTitle, "#aab");
    const lh = h * 0.032;
    const cols = ["#c792ea", "#82aaff", "#c3e88d", "#f78c6c", "#a6accd", "#89ddff"] as const;
    c.save();
    c.beginPath();
    c.rect(x, y + th, ww, wh - th);
    c.clip();
    c.textBaseline = "middle";
    for (let i = 0, ly = y + th + lh; ly < y + wh - 6 * u; i++, ly += lh) {
      c.fillStyle = "#4a4d5c";
      c.font = `${h * 0.02}px ${MONO}`;
      c.fillText(String(i + 1).padStart(2, " "), x + 10 * u, ly);
      let lx = x + 44 * u + (rng() < 0.6 ? Math.floor(rand(0, 4)) * 16 * u : 0);
      const segs = Math.floor(rand(1, 5));
      for (let s = 0; s < segs; s++) {
        const sw = rand(20, 90) * u;
        c.fillStyle = pick(cols);
        c.fillRect(lx, ly - 4 * u, sw, 8 * u);
        lx += sw + 8 * u;
      }
    }
    c.restore();
  }

  // 엑셀 창
  {
    const [x, y, ww, wh] = [w * 0.47, h * 0.3, w * 0.47, h * 0.52];
    const th = windowFrame(x, y, ww, wh, "#ffffff", "#1f7a4d", t.sheetTitle, "#fff");
    c.save();
    c.beginPath();
    c.rect(x, y + th, ww, wh - th);
    c.clip();
    const cw = ww / 6;
    const ch = h * 0.04;
    c.strokeStyle = "#dfe3e8";
    c.lineWidth = u;
    c.font = `${h * 0.019}px ${FONT}`;
    c.textBaseline = "middle";
    const head = t.head;
    for (let r = 0; r * ch < wh - th; r++) {
      for (let k = 0; k < 6; k++) {
        const cx = x + k * cw;
        const cy = y + th + r * ch;
        const alarm = r === 4 && k === 4;
        if (r === 0) {
          c.fillStyle = "#eef1f4";
          c.fillRect(cx, cy, cw, ch);
        }
        if (alarm) {
          c.fillStyle = "#ffd6d6";
          c.fillRect(cx, cy, cw, ch);
        }
        c.strokeRect(cx, cy, cw, ch);
        c.fillStyle = r === 0 ? "#555" : alarm ? "#d00" : "#333";
        const txt = r === 0 ? head[k] : k === 0 ? t.row(r) : alarm ? "-38%" : fmt.format(Math.round(rand(1000, 99999)));
        c.fillText(txt, cx + 6 * u, cy + ch / 2);
      }
    }
    c.restore();
  }

  // Dock
  {
    const dw = w * 0.42;
    const dh = h * 0.075;
    const dx = (w - dw) / 2;
    const dy = h - dh - h * 0.015;
    c.fillStyle = "rgba(255,255,255,.18)";
    c.beginPath();
    c.roundRect(dx, dy, dw, dh, 12 * u);
    c.fill();
    const icons = ["#4f8cff", "#ff5f57", "#ffbd2e", "#28c840", "#a259ff", "#ff7a59", "#00c2d1", "#e5e5ea"];
    const is = dh * 0.72;
    const gap = (dw - icons.length * is) / (icons.length + 1);
    icons.forEach((col, i) => {
      c.fillStyle = col;
      c.beginPath();
      c.roundRect(dx + gap + i * (is + gap), dy + (dh - is) / 2, is, is, is * 0.24);
      c.fill();
    });
  }

  c.restore();
}
