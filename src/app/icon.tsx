import { FINGERTIPS, HAND_CONNECTIONS, POSES } from "@/lib/archive/poses";

/** 파비콘: 아카이브 손 뼈대의 "엄지 척" 포즈. SVG 라 탭 크기에 상관없이 선명하다. */
export const contentType = "image/svg+xml";

// 포즈가 차지하는 영역(x 28–86, y 25–102)에 여백을 두른 정사각형
const BOX = { x: 11, y: 17, size: 90 };
// 16–32px 에서 뭉개지지 않도록 썸네일보다 선을 굵게, 관절 점은 손끝만 남긴다
const STROKE = 5;
const TIP_R = 4.4;

export default function Icon() {
  const pts = POSES.thumbsUp;
  const lines = HAND_CONNECTIONS.map(
    ([a, b]) => `<line x1="${pts[a].x}" y1="${pts[a].y}" x2="${pts[b].x}" y2="${pts[b].y}"/>`,
  ).join("");
  const tips = FINGERTIPS.map((i) => `<circle cx="${pts[i].x}" cy="${pts[i].y}" r="${TIP_R}"/>`).join("");

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BOX.x} ${BOX.y} ${BOX.size} ${BOX.size}">` +
    `<rect x="${BOX.x}" y="${BOX.y}" width="${BOX.size}" height="${BOX.size}" rx="18" fill="#000"/>` +
    `<g stroke="#fff" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${lines}</g>` +
    `<g fill="#fff">${tips}</g>` +
    `</svg>`;

  return new Response(svg, { headers: { "Content-Type": contentType } });
}
