/**
 * 점토 키에 맞춘 카메라 (011).
 * 물레 아래 여유(below)부터 꼭대기 위 손 올릴 자리(above)까지를 화면 세로의 fill 만큼에 담는다.
 * 점토가 자라면 카메라가 물러나 꼭대기 위에 손을 올릴 자리가 늘 남는다.
 */

export interface FramingOptions {
  /** 물레 윗면(점토 바닥)의 월드 높이 */
  base: number;
  /** 바닥 아래로 보일 여유 (물레) */
  below: number;
  /** 꼭대기 위로 비워 둘 높이 (손을 올려 끌어올릴 자리) */
  above: number;
  /** 그 구간이 화면 세로에서 차지할 비율 (0~1) */
  fill: number;
  /** 카메라 세로 화각 (도) */
  fovDeg: number;
}

export function framing(height: number, o: FramingOptions): { distance: number; targetY: number } {
  const lo = o.base - o.below;
  const hi = o.base + height + o.above;
  const visible = (hi - lo) / o.fill;
  return {
    distance: visible / (2 * Math.tan(((o.fovDeg / 2) * Math.PI) / 180)),
    targetY: (lo + hi) / 2,
  };
}
