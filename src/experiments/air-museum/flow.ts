/**
 * 허공 박물관 장면 흐름: 입구 → 전시실(돔 홀 | 회랑) → 감상. 입력만 받는 순수 상태기계.
 *
 * - 장면이 바뀌면 transitionS 동안(카메라가 날아가는 동안) 손짓을 무시한다.
 * - 물러나기는 한 단계씩: 감상 → 전시실(방금 본 유물을 바라봄), 전시실 → 입구.
 * - 손짓 물러나기는 직전 물러나기 뒤 backCooldownS 동안 무시한다 (양손 쓸기 한 번에 두 단계 물러나지 않게).
 * - 키(Esc·M)는 전환 중에도, 쿨다운 중에도 받는다.
 */

export type Space = "dome" | "corridor";

export type Scene =
  | { kind: "entrance" }
  /** facing: 바라볼 유물 index */
  | { kind: "hall"; space: Space; section: number; facing: number }
  | { kind: "view"; space: Space; section: number; artifact: number };

export type InputSource = "gesture" | "key";

export interface FlowOptions {
  transitionS: number;
  backCooldownS: number;
}

export class MuseumFlow {
  private s: Scene = { kind: "entrance" };
  private changedAt = -Infinity;
  private lastBackAt = -Infinity;

  constructor(
    private readonly opts: FlowOptions,
    private readonly onChange?: (s: Scene, prev: Scene) => void,
  ) {}

  get scene(): Scene {
    return this.s;
  }

  /** 마지막 전환 뒤 transitionS 동안 true */
  busy(tS: number): boolean {
    return tS < this.readySince();
  }

  /** 마지막 전환이 끝난(끝날) 시각 */
  readySince(): number {
    return this.changedAt + this.opts.transitionS;
  }

  /** 입구 → 전시실 첫 구역 */
  enter(space: Space, tS: number): boolean {
    if (this.s.kind !== "entrance" || this.busy(tS)) return false;
    return this.go({ kind: "hall", space, section: 0, facing: 0 }, tS);
  }

  /** 전시실 → 그 유물 감상 */
  select(artifact: number, tS: number): boolean {
    const s = this.s;
    if (s.kind !== "hall" || this.busy(tS)) return false;
    return this.go({ kind: "view", space: s.space, section: s.section, artifact }, tS);
  }

  /** 회랑 전시실에서 다음 구역 (끝이면 처음으로) */
  advance(tS: number, sections: number): boolean {
    const s = this.s;
    if (s.kind !== "hall" || s.space !== "corridor" || sections < 1 || this.busy(tS)) return false;
    return this.go({ kind: "hall", space: s.space, section: (s.section + 1) % sections, facing: 0 }, tS);
  }

  /** 한 단계 물러나기 */
  back(tS: number, src: InputSource): boolean {
    const s = this.s;
    if (s.kind === "entrance") return false;
    if (src === "gesture" && (this.busy(tS) || tS < this.lastBackAt + this.opts.backCooldownS)) return false;
    const next: Scene =
      s.kind === "view"
        ? { kind: "hall", space: s.space, section: s.section, facing: s.artifact }
        : { kind: "entrance" };
    this.lastBackAt = tS;
    return this.go(next, tS);
  }

  /** M 키: 어느 장면에서든 입구로 */
  toEntrance(tS: number): boolean {
    if (this.s.kind === "entrance") return false;
    return this.go({ kind: "entrance" }, tS);
  }

  private go(next: Scene, tS: number): boolean {
    const prev = this.s;
    this.s = next;
    this.changedAt = tS;
    this.onChange?.(next, prev);
    return true;
  }
}
