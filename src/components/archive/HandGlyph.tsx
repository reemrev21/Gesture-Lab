import type { ExperimentGlyph } from "@/lib/archive/experiments";
import { FINGERTIPS, HAND_CONNECTIONS, POSES, POSE_VIEWBOX } from "@/lib/archive/poses";
import type { Vec2 } from "@/lib/gesture/types";

const TIPS = new Set<number>(FINGERTIPS);
const PIVOT = "50 66";

/** 실험 썸네일용 손 모양. 색은 currentColor 를 따른다. */
export function HandGlyph({ glyph, className }: { glyph: ExperimentGlyph; className?: string }) {
  const { width, height } = POSE_VIEWBOX;
  const pts = POSES[glyph.pose];
  const rotate = glyph.rotate ?? 0;

  if (glyph.pair) {
    return (
      <svg className={className} viewBox={`0 0 ${width * 2} ${height}`} aria-hidden="true">
        {/* 왼손: 오른손 포즈를 좌우 반전 */}
        <g transform={`translate(${width} 0) scale(-1 1) rotate(${12 + rotate} ${PIVOT})`}>
          <Skeleton pts={pts} />
        </g>
        <g transform={`translate(${width} 0) rotate(${12 + rotate} ${PIVOT})`}>
          <Skeleton pts={pts} />
        </g>
      </svg>
    );
  }

  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <g transform={`rotate(${rotate} ${PIVOT})`}>
        <Skeleton pts={pts} />
      </g>
    </svg>
  );
}

function Skeleton({ pts }: { pts: Vec2[] }) {
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      {HAND_CONNECTIONS.map(([a, b]) => (
        <line key={`${a}-${b}`} x1={pts[a].x} y1={pts[a].y} x2={pts[b].x} y2={pts[b].y} strokeWidth={1.4} />
      ))}
      {pts.map((p, i) => (
        <circle
          key={i}
          cx={p.x}
          cy={p.y}
          r={TIPS.has(i) ? 2.4 : 1.7}
          fill={TIPS.has(i) ? "currentColor" : "var(--ink)"}
          strokeWidth={1.1}
        />
      ))}
    </g>
  );
}
