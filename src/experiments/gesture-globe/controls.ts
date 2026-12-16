// 손 모양 → 조작. 편 손은 돌리기, 핀치는 확대, 검지는 가리키기(머무르기·찌르기 선택).
// three 를 모르는 순수 TS 이고, 보기 상태 변경은 전부 Orbit 을 거친다.

import { DwellTracker } from "@/experiments/air-draw/dwell";
import { config } from "@/lib/config";
import { PokeDetector, type PokePhase, type PokeRejectReason } from "@/lib/gesture/poke";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { countryIndex } from "./countries";
import type { GlobeHand } from "./hand";
import type { Orbit } from "./orbit";
import type { PickHit } from "./pick";

export type GlobeEvent = { type: "select"; code: string; via: "dwell" | "poke" } | { type: "close" };
export type GlobeAction = "rotate" | "zoom" | "point" | "none";

export interface ControlsFrame {
  action: GlobeAction;
  /** point 일 때만 */
  hover: PickHit | null;
  /** 0~1 */
  dwellProgress: number;
  pokePhase: PokePhase;
  lastReject: PokeRejectReason | null;
  events: GlobeEvent[];
}

interface HoverSample {
  tS: number;
  hit: PickHit;
}

/** 머무르기 칸 번호: 나라만 칸이 되고 바다·영토·우주는 −1. */
function cellOf(hit: PickHit | null): number {
  return hit && hit.kind === "country" ? countryIndex(hit.code) : -1;
}

export class GlobeControls {
  private readonly poke: PokeDetector;
  private readonly dwell = new DwellTracker();
  /** 지금 Orbit 에서 진행 중인 끌기/핀치 */
  private active: "rotate" | "zoom" | null = null;
  private history: HoverSample[] = [];
  private progress = 0;
  /** 날아가는 동안 커서 밑에 와서 막아 둔 칸. 손이 떠나면 null */
  private flyCell: number | null = null;
  private lastReject: PokeRejectReason | null = null;
  /** 가리키던 마지막 나라와 그 위를 떠난 시각 (아직 위에 있으면 null). 바다·우주로 잠깐 빠진 것을 잇는다 */
  private lastCountry: { hit: PickHit; leftS: number | null } | null = null;

  constructor(
    private readonly orbit: Orbit,
    private readonly o: typeof config.globe = config.globe,
    poke: ConstructorParameters<typeof PokeDetector>[0] = config.poke,
  ) {
    this.poke = new PokeDetector(poke);
  }

  update(hand: GlobeHand | null, pick: (p: Vec2) => PickHit, viewport: Size, tS: number): ControlsFrame {
    const events: GlobeEvent[] = [];

    if (!hand) {
      // 손이 사라지면 하던 동작을 lost 로 끝낸다 (끌던 중이면 관성이 남는다).
      this.endActive(tS, "lost");
      const pk = this.poke.update(null, tS);
      if (pk.rejected) this.lastReject = pk.rejected;
      this.dwell.update(-1, tS, this.o.pick.dwellS);
      this.history = [];
      this.progress = 0;
      this.flyCell = null;
      this.lastCountry = null;
      return this.frame("none", null, pk.phase, events);
    }

    const target: GlobeAction =
      hand.shape === "open" ? "rotate" : hand.shape === "pinch" ? "zoom" : hand.shape === "point" ? "point" : "none";

    // 모양이 바뀌면 하던 동작은 released 로 끝난다 — 손이 바뀌기 시작한 시각(sinceS)부터는 거두는 손짓으로 본다.
    if (this.active && target !== this.active) this.endActive(tS, "released", hand.sinceS ?? tS);

    // 모양이 막 바뀐 settling 프레임에서는 새 동작을 시작하지 않는다.
    if (!this.active && !hand.settling) {
      if (target === "rotate") {
        this.orbit.beginDrag(hand.palm, tS);
        this.active = "rotate";
      } else if (target === "zoom") {
        this.orbit.beginPinch(hand.pinchRatio, tS);
        this.active = "zoom";
      }
    }
    if (this.active === "rotate") this.orbit.drag(hand.palm, tS, viewport);
    else if (this.active === "zoom") this.orbit.pinch(hand.pinchRatio, tS);

    const pointing = target === "point" && !hand.settling;
    const pk = this.poke.update(
      hand.palmWidthPx > 0
        ? { pointing, tip: hand.tip, depth: hand.depth, palmWidthPx: hand.palmWidthPx }
        : null,
      tS,
    );
    if (pk.rejected) {
      this.lastReject = pk.rejected;
      // 버려진 찌르기의 밀기 시간이 머무르기 시간으로 세어지지 않게 다시 잰다.
      this.dwell.update(-1, tS, this.o.pick.dwellS);
      this.flyCell = null;
    }

    let hover: PickHit | null = null;
    if (pointing) {
      hover = this.withGrace(pick(hand.tip), tS);
      this.history.push({ tS, hit: hover });
    } else {
      this.lastCountry = null;
    }
    // 기록은 나이로만 지운다: 찌르기 판정기는 밀기 중 가리키기가 잠깐 꺼져도(유예) 확정할 수 있다.
    const horizon = tS - this.o.pick.historyS;
    while (this.history.length > 1 && this.history[0].tS < horizon) this.history.shift();

    if (pk.poke) {
      // 찌르기 시작 시점에 가장 가까운 기록의 hit 를 본다 (찌르는 동안 손끝이 흔들려도 시작 자리).
      const hit = this.hitAt(pk.poke.startS) ?? hover;
      if (hit?.kind === "country") {
        events.push({ type: "select", code: hit.code, via: "poke" });
        this.dwell.suppress(countryIndex(hit.code));
        this.progress = 1;
      } else if (hit?.kind === "ocean") {
        events.push({ type: "close" });
      }
    } else if (pk.phase === "pushing") {
      // 찌르는 중에는 머무르기를 재지 않고 진행도를 유지한다.
    } else if (this.orbit.flying) {
      // 선택 뒤 날아가는 동안에는 손이 아니라 지구가 움직여 커서 아래 나라가 바뀐다. 그 나라를 이미
      // 실행한 칸으로 표시해 두어, 날아가기가 끝난 뒤 손을 다른 나라로 옮겨야 다시 머무르기가 된다.
      this.flyCell = pointing ? cellOf(hover) : -1;
      this.dwell.suppress(this.flyCell);
      this.progress = 0;
    } else {
      const cell = pointing ? cellOf(hover) : -1;
      if (cell !== this.flyCell) this.flyCell = null;
      const d = this.dwell.update(cell, tS, this.o.pick.dwellS);
      // 날아와서 커서 밑에 온 칸은 고른 게 아니므로 진행 고리를 비워 둔다
      this.progress = this.flyCell === null ? d.progress : 0;
      if (d.fired && hover?.kind === "country") events.push({ type: "select", code: hover.code, via: "dwell" });
    }

    return this.frame(pointing ? "point" : (this.active ?? "none"), hover, pk.phase, events);
  }

  reset(): void {
    this.active = null;
    this.poke.reset();
    this.dwell.update(-1, 0, this.o.pick.dwellS);
    this.history = [];
    this.progress = 0;
    this.flyCell = null;
    this.lastReject = null;
    this.lastCountry = null;
  }

  /**
   * 섬나라 위에서 손끝이 바다·우주로 잠깐(graceS 안) 빠져도 직전 나라를 유지한다 — 머무르기·호버·찌르기 기록 모두.
   * 다른 나라나 영토로 옮기면 바로 바뀐다.
   */
  private withGrace(raw: PickHit, tS: number): PickHit {
    if (raw.kind === "country") {
      this.lastCountry = { hit: raw, leftS: null };
      return raw;
    }
    const last = this.lastCountry;
    if (!last || raw.kind === "territory") {
      this.lastCountry = null;
      return raw;
    }
    last.leftS ??= tS;
    if (tS - last.leftS <= this.o.pick.graceS + 1e-9) return last.hit;
    this.lastCountry = null;
    return raw;
  }

  private endActive(tS: number, reason: "released" | "lost", releaseS = tS): void {
    if (this.active === "rotate") this.orbit.endDrag(tS, reason, releaseS);
    else if (this.active === "zoom") this.orbit.endPinch(tS, releaseS);
    this.active = null;
  }

  private hitAt(startS: number): PickHit | null {
    let best: HoverSample | null = null;
    for (const s of this.history) {
      if (!best || Math.abs(s.tS - startS) < Math.abs(best.tS - startS)) best = s;
    }
    return best ? best.hit : null;
  }

  private frame(action: GlobeAction, hover: PickHit | null, phase: PokePhase, events: GlobeEvent[]): ControlsFrame {
    return { action, hover, dwellProgress: this.progress, pokePhase: phase, lastReject: this.lastReject, events };
  }
}
