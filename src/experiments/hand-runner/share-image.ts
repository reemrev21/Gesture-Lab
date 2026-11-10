import { describeScore } from "@/lib/rank/score";
import { MODE_LABEL } from "@/lib/rank/types";
import type { RunnerResult } from "@/lib/runner/game";

/**
 * 결과 공유 이미지(1080×1350 PNG). 브라우저 안에서 그려 내려받기만 하고 어디에도 보내지 않는다.
 */

export interface ShareCard {
  title: string;
  mode: string;
  record: string;
  lines: string[];
  badge: string | null;
  footer: string;
}

export const SHARE_SIZE = { width: 1080, height: 1350 } as const;

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 이미지에 들어갈 글. nick 은 랭킹에 올렸을 때만 넘긴다 */
export function shareCard(result: RunnerResult, nick: string | null, date: Date): ShareCard {
  const { tally } = result;
  const lines = [`최대 콤보 ${result.maxCombo}`, `피하기 ${tally.dodged} · 열기 ${tally.opened} · 충돌 ${tally.crashed}`];
  if (result.mode === "runnerEndless") lines.push(`보너스 ${result.score.toLocaleString("ko-KR")}점`);
  if (nick) lines.push(nick);
  return {
    title: "Hand Runner",
    mode: MODE_LABEL[result.mode],
    record: describeScore(result.mode, result.value),
    lines,
    badge: result.newRecord ? "NEW RECORD" : result.firstRecord ? "첫 기록" : null,
    footer: `Gesture Lab · 022 Hand Runner · ${date.getFullYear()}.${pad2(date.getMonth() + 1)}.${pad2(date.getDate())}`,
  };
}

const FONT = '"Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif';
const GOLD = "#ffd166";
const MARGIN = 96;

/** 가운데 정렬로 한 줄을 쓴다. 너비를 넘으면 들어갈 때까지 글자를 줄인다 (잘리지 않게) */
function fitText(ctx: CanvasRenderingContext2D, text: string, y: number, sizePx: number, weight: number, color: string): void {
  const max = SHARE_SIZE.width - MARGIN * 2;
  let size = sizePx;
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (size > 18 && ctx.measureText(text).width > max) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${FONT}`;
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
  fitText(ctx, card.title.toUpperCase(), 190, 44, 600, "#9a9a9a");
  fitText(ctx, card.mode, 300, 64, 500, "#ffffff");

  if (card.badge) {
    ctx.font = `700 40px ${FONT}`;
    const w = ctx.measureText(card.badge).width + 72;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.roundRect(width / 2 - w / 2, 372, w, 72, 36);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.fillText(card.badge, width / 2, 422);
  }

  fitText(ctx, card.record, 660, 220, 700, card.badge ? GOLD : "#ffffff");

  let y = 800;
  for (const line of card.lines) {
    fitText(ctx, line, y, 46, 400, "#c4c4c4");
    y += 78;
  }

  fitText(ctx, card.footer, height - 90, 30, 400, "#8a8a8a");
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
