import { DEFAULT_LOCALE, defineText, INTL_LOCALE, type Locale } from "@/lib/i18n";
import { describeScore } from "@/lib/rank/score";
import { MODE_LABEL } from "@/lib/rank/types";
import type { RunnerResult } from "@/lib/runner/game";

/**
 * 결과 공유 이미지(1080×1350 PNG). 브라우저 안에서 그려 내려받기만 하고 어디에도 보내지 않는다.
 */

export interface ShareCard {
  locale: Locale;
  title: string;
  mode: string;
  record: string;
  lines: string[];
  badge: string | null;
  footer: string;
}

export const SHARE_SIZE = { width: 1080, height: 1350 } as const;

const pad2 = (n: number) => String(n).padStart(2, "0");

const TEXT = defineText({
  ko: {
    combo: (n: number) => `최대 콤보 ${n}`,
    tally: (dodged: number, opened: number, crashed: number) => `피하기 ${dodged} · 열기 ${opened} · 충돌 ${crashed}`,
    bonus: (n: string) => `보너스 ${n}점`,
    first: "첫 기록",
    date: (d: Date) => `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`,
  },
  en: {
    combo: (n: number) => `Max combo ${n}`,
    tally: (dodged: number, opened: number, crashed: number) => `Dodged ${dodged} · Opened ${opened} · Crashed ${crashed}`,
    bonus: (n: string) => `Bonus ${n} pts`,
    first: "FIRST RECORD",
    date: (d: Date) => d.toLocaleDateString(INTL_LOCALE.en, { year: "numeric", month: "short", day: "numeric" }),
  },
});

/** 이미지에 들어갈 글. nick 은 랭킹에 올렸을 때만 넘긴다 */
export function shareCard(result: RunnerResult, nick: string | null, date: Date, locale: Locale = DEFAULT_LOCALE): ShareCard {
  const t = TEXT[locale];
  const { tally } = result;
  const lines = [t.combo(result.maxCombo), t.tally(tally.dodged, tally.opened, tally.crashed)];
  if (result.mode === "runnerEndless") lines.push(t.bonus(result.score.toLocaleString(INTL_LOCALE[locale])));
  if (nick) lines.push(nick);
  return {
    locale,
    title: "Hand Runner",
    mode: MODE_LABEL[locale][result.mode],
    record: describeScore(result.mode, result.value, locale),
    lines,
    badge: result.newRecord ? "NEW RECORD" : result.firstRecord ? t.first : null,
    footer: `Gesture Lab · 022 Hand Runner · ${t.date(date)}`,
  };
}

/** 영어 카드는 라틴 글꼴을 먼저 쓰고, 한글 닉네임은 뒤의 한글 글꼴로 그린다 */
const FONT: Record<Locale, string> = {
  ko: '"Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif',
  en: 'system-ui, -apple-system, "Segoe UI", "Helvetica Neue", Arial, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
};
const GOLD = "#ffd166";
const MARGIN = 96;

/** 가운데 정렬로 한 줄을 쓴다. 너비를 넘으면 들어갈 때까지 글자를 줄인다 (잘리지 않게) */
function fitText(ctx: CanvasRenderingContext2D, font: string, text: string, y: number, sizePx: number, weight: number, color: string): void {
  const max = SHARE_SIZE.width - MARGIN * 2;
  let size = sizePx;
  ctx.font = `${weight} ${size}px ${font}`;
  while (size > 18 && ctx.measureText(text).width > max) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${font}`;
  }
  ctx.fillStyle = color;
  ctx.fillText(text, SHARE_SIZE.width / 2, y);
}

export function drawShareCard(canvas: HTMLCanvasElement, card: ShareCard): void {
  const { width, height } = SHARE_SIZE;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const font = FONT[card.locale];

  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#14161c");
  bg.addColorStop(1, "#050506");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 아래쪽으로 멀어지는 세 갈래 길
  ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
  ctx.lineWidth = 3;
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    ctx.beginPath();
    ctx.moveTo(width / 2 + k * 70, 760);
    ctx.lineTo(width / 2 + k * 420, height);
    ctx.stroke();
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  fitText(ctx, font, card.title.toUpperCase(), 190, 44, 600, "#9a9a9a");
  fitText(ctx, font, card.mode, 300, 64, 500, "#ffffff");

  if (card.badge) {
    ctx.font = `700 40px ${font}`;
    const w = ctx.measureText(card.badge).width + 72;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 372, w, 72, 36);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.fillText(card.badge, width / 2, 422);
  }

  fitText(ctx, font, card.record, 660, 220, 700, card.badge ? GOLD : "#ffffff");

  let y = 800;
  for (const line of card.lines) {
    fitText(ctx, font, line, y, 46, 400, "#c4c4c4");
    y += 78;
  }

  fitText(ctx, font, card.footer, height - 90, 30, 400, "#8a8a8a");
}

/** 이미지를 만들어 파일로 내려받는다. 서버로 보내지 않는다 */
export function downloadShareImage(card: ShareCard, filename: string): void {
  const canvas = document.createElement("canvas");
  drawShareCard(canvas, card);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // 내려받기가 시작된 뒤에 놓는다
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
