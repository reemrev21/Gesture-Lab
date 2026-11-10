/** 핸드 러너 공용 타입 */

/** 레인. 0 = 화면 왼쪽 */
export type Lane = 0 | 1 | 2;

export const LANES: readonly Lane[] = [0, 1, 2];

/** 한 줄의 레인 하나: 빈 칸 / 블록(피해야 함) / 장벽(뒤집어 열거나 피함) */
export type Cell = "empty" | "block" | "barrier";

/** block = 블록 줄, barrier = 장벽 줄(빈 레인 있음), compound = 빈 레인 없는 줄(뒤집기 필수) */
export type RowKind = "block" | "barrier" | "compound";

export interface Row {
  /** 0부터 1씩 */
  id: number;
  /** 러너가 이 줄에 닿는 명목 플레이 시간(초). 일시 정지·감속을 뺀 시간 */
  atS: number;
  /** 출발점에서의 거리(m) = distanceAt(atS) */
  z: number;
  kind: RowKind;
  cells: [Cell, Cell, Cell];
}
