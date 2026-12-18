// PNG 저장 보조. 캔버스를 검은 배경에 합성해 내려받는다.

import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";

export const EXPORT_BACKGROUND = "#000";

const pad2 = (n: number) => String(n).padStart(2, "0");

const FILE_PREFIX: Record<Locale, string> = { ko: "허공그림판", en: "air-draw" };

/** 허공그림판-YYYYMMDD-HHMMSS.png (로컬 시각, 0 채움). 영어는 air-draw-… */
export function fileNameFor(date: Date, locale: Locale = DEFAULT_LOCALE): string {
  const ymd = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
  const hms = `${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
  return `${FILE_PREFIX[locale]}-${ymd}-${hms}.png`;
}

/**
 * 같은 비트맵 크기의 새 캔버스에 background 를 채우고 src, overlay(있으면) 순서로 1:1 로 그린다
 * (DPR 변환 없이 drawImage). overlay 는 src 와 같은 비트맵 크기여야 한다. 2D 컨텍스트를 못 얻으면 null
 */
export function composeForExport(
  src: HTMLCanvasElement,
  background: string,
  overlay?: HTMLCanvasElement,
): HTMLCanvasElement | null {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, 0);
  if (overlay) ctx.drawImage(overlay, 0, 0);
  return out;
}

/** toBlob("image/png") → object URL → <a download> 클릭 → URL 해제. 내려받기를 시작하면 true, blob 이 null 이면 false */
export function downloadPng(canvas: HTMLCanvasElement, fileName: string): Promise<boolean> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      // Safari 는 바로 해제하면 내려받기가 실패할 수 있다.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      resolve(true);
    }, "image/png");
  });
}
