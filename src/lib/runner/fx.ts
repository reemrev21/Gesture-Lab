import { config } from "../config";

/**
 * 맨 끝 레인에서 바깥으로 쳐냈을 때의 튕김: 쳐낸 쪽으로 살짝 나갔다가 돌아오는 가로 치우침(레인 단위).
 * elapsedS 는 튕긴 뒤 지난 시간.
 */
export function bumpOffset(elapsedS: number, dir: -1 | 1): number {
  const { amount, durationS } = config.runner.bump;
  if (!(elapsedS >= 0) || elapsedS > durationS) return 0;
  return dir * amount * Math.sin((Math.PI * elapsedS) / durationS);
}
