import type { Vec2 } from "@/lib/gesture/types";

/** 선분 ab 와 원(c, r)이 만나는지. 끝점이 원 안에 있어도 true. 길이 0 선분은 점으로 본다 */
export function segmentHitsCircle(a: Vec2, b: Vec2, c: Vec2, r: number): boolean {
  return distToSegment(c, a, b) <= r;
}

/** 점 p 와 선분 ab 사이의 가장 가까운 거리 */
export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** a → b 방향 각도(rad). 화면 좌표(y 아래)라 오른쪽 0, 아래 +π/2 */
export function segmentAngle(a: Vec2, b: Vec2): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}
