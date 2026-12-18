import { formatJudgment, GalleryGestures, type GestureOutput } from "@/experiments/air-gallery/gestures";
import type { HandReadings } from "@/experiments/air-gallery/hands";
import { config } from "@/lib/config";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n";
import { HANDS } from "@/lib/gesture/two-hand";
import type { Size, Vec2 } from "@/lib/gesture/types";
import { ARTIFACTS } from "./artifacts";
import type { MuseumFlow, Scene, Space } from "./flow";
import { domeYawOf, selectable, type Spot } from "./layout";
import { hitTarget, type ScreenTarget } from "./targets";
import { quatFromEulerDeg, type Trackball } from "./trackball";

/**
 * 허공 박물관 조작 묶음 — 허공 미술관처럼 집게(엄지·검지) 하나로 다 한다. 편 손은 커서만 움직인다.
 *
 * - 짧게 집었다 놓기(탭) = 문·진열대·"안으로" 고르기. 집는 지점이 대상을 벗어났으면 잡기 직전(hoverMemoryS)
 *   커서가 올라가 있던 대상을 고른다 (손가락을 모으는 동안 커서가 밀리므로).
 * - 집어서 끌기 = 감상에서는 유물 돌리기(놓으면 관성), 돔 홀에서는 좌우로 둘러보기(놓으면 미끄러짐).
 * - 두 손으로 집어 벌리기·오므리기 = 감상 확대. backBelow 아래로 작게 오므렸다 놓으면 한 단계 물러난다
 *   (감상은 1× 에서 더 오므린 배율로, 전시실·입구는 오므린 비율로 잰다).
 * - 장면 전환(transitionS) 중에 시작했거나 전환을 넘긴 접촉은 아무것도 하지 않는다. 새로 집어야 한다.
 */

export interface ControlInput {
  /** GalleryHands 결과 (화면 픽셀) */
  readings: HandReadings;
  viewport: Size;
  /** 이번 프레임에 화면에 투영된, 지금 고를 수 있는 대상 */
  targets: readonly ScreenTarget[];
  tS: number;
}

/** 사용법 카드에서 밝힐 줄 */
export type Action = "pick" | "look" | "rotate" | "zoom" | "back" | null;

export interface ControlOutput {
  /** 커서 아래 대상 (입구·전시실에서만) */
  hover: ScreenTarget | null;
  action: Action;
  cursors: GestureOutput["cursors"];
  /** 지금 놓으면 물러난다 */
  backArmed: boolean;
  /** 한 줄 (집게 상태·비율·마지막 탭 판정) */
  debug: string;
}

/** rad/s. 둘러보기 미끄러짐이 이보다 느려지면 선다 */
const LOOK_STOP_RAD_S = 0.01;

const fmtRatio = (r: number | null) => (r === null ? "—" : r.toFixed(2).replace(/^0(?=\.)/, ""));

export class MuseumControls {
  /** 돔 둘러보기 각 (카메라 yaw) */
  yaw = 0;
  /** 디버그 줄의 언어 */
  locale: Locale = DEFAULT_LOCALE;

  private readonly gestures: GalleryGestures;
  /** 지금 접촉이 전환이 끝난 뒤 이 장면에서 시작했는가 */
  private contactValid = false;
  /** 이번 접촉에서 끌기(돌리기·둘러보기)를 했는가 */
  private dragging = false;
  /** 트랙볼에 넘기는 가상 손 위치 (화면 높이 단위) */
  private virt: Vec2 = { x: 0, y: 0 };
  private yawVel = 0;
  private zooming = false;
  private zoomFrom = 1;
  private backArmed = false;
  /** 커서가 마지막으로 올라가 있던 대상과 그 시각 */
  private recentHover: { tS: number; target: ScreenTarget } | null = null;
  /** 이번 접촉을 잡을 때 커서가 막 올라가 있던 대상 */
  private pressTarget: ScreenTarget | null = null;

  constructor(
    private readonly flow: MuseumFlow,
    private readonly ball: Trackball,
    private readonly spotsFor: (space: Space) => Spot[],
    private readonly opts: typeof config.museum = config.museum,
  ) {
    this.gestures = new GalleryGestures(opts.gesture);
  }

  update(input: ControlInput): ControlOutput {
    const { readings, viewport, tS } = input;
    const o = this.opts;
    const h = viewport.height;
    const busy = this.flow.busy(tS);
    const moving = this.ball.spinning || Math.abs(this.yawVel) > o.look.movingRadS;
    const g = this.gestures.update(readings, tS * 1000, moving);

    for (const op of g.ops) {
      const scene = this.flow.scene;
      switch (op.kind) {
        case "stop":
          this.ball.halt();
          this.yawVel = 0;
          this.contactValid = !busy;
          this.dragging = false;
          this.pressTarget =
            this.recentHover && tS - this.recentHover.tS <= o.pick.hoverMemoryS ? this.recentHover.target : null;
          break;
        case "pan":
          if (!this.contactValid) break;
          if (scene.kind === "view") {
            if (!this.dragging) {
              this.virt = { x: 0, y: 0 };
              this.ball.beginDrag(this.virt, tS);
            }
            this.virt = { x: this.virt.x + op.dx / h, y: this.virt.y + op.dy / h };
            this.ball.drag(this.virt, tS);
            this.dragging = true;
          } else if (scene.kind === "hall" && scene.space === "dome") {
            // 세상을 잡아 끄는 느낌: 오른쪽으로 끌면 시선은 왼쪽으로
            this.yaw -= (op.dx / h) * o.look.radPerUnit;
            this.dragging = true;
          }
          break;
        case "zoomStart":
          if (!this.contactValid) break;
          this.endDrag(null);
          this.zooming = true;
          this.backArmed = false;
          if (scene.kind === "view") {
            this.zoomFrom = this.ball.zoom;
            this.ball.beginPinch(1, tS);
          }
          break;
        case "zoom":
          if (!this.contactValid || !this.zooming) break;
          if (scene.kind === "view") {
            this.ball.pinch(op.factor, tS);
            this.backArmed = this.zoomFrom * op.factor < o.gesture.backBelow;
          } else {
            this.backArmed = op.factor < o.gesture.backBelow;
          }
          break;
        case "release":
          this.endZoom(tS);
          this.endDrag(op.velocity, h);
          break;
        case "tap":
          if (!this.contactValid || busy || scene.kind === "view") break;
          {
            const pressed = this.pressTarget;
            const t =
              hitTarget(op.point, input.targets, o.pick.minPickPx) ??
              (pressed ? input.targets.find((x) => x.id === pressed.id) : undefined);
            if (t) this.act(t, tS);
          }
          break;
      }
    }
    // 두 손 줌에서 한 손을 놓으면 줌이 끝난다 (남은 손은 끌기로 이어짐)
    if (this.zooming && g.mode !== "zoom") this.endZoom(tS);

    const scene = this.flow.scene;
    let hover: ScreenTarget | null = null;
    if (!busy && scene.kind !== "view") {
      const hand = HANDS.find((k) => g.cursors[k].state === "held") ?? (["Right", "Left"] as const).find((k) => g.cursors[k].state === "open");
      if (hand) hover = hitTarget(g.cursors[hand].point, input.targets, o.pick.minPickPx);
    }
    if (hover) this.recentHover = { tS, target: hover };

    let action: Action = hover ? "pick" : null;
    if (this.contactValid && !busy) {
      if (this.zooming) action = this.backArmed ? "back" : scene.kind === "view" ? "zoom" : null;
      else if (g.mode === "drag" && scene.kind === "view") action = "rotate";
      else if (g.mode === "drag" && scene.kind === "hall" && scene.space === "dome") action = "look";
    }

    return {
      hover,
      action,
      cursors: g.cursors,
      backArmed: this.zooming && this.backArmed,
      debug: [
        `${g.mode}${this.contactValid ? "" : this.locale === "en" ? " (invalid)" : " (무효)"}`,
        `L ${fmtRatio(g.cursors.Left.ratio)}`,
        `R ${fmtRatio(g.cursors.Right.ratio)}`,
        ...(this.zooming ? [`back ${this.backArmed ? "on" : "off"}`] : []),
        ...(this.gestures.lastJudgment ? [formatJudgment(this.gestures.lastJudgment, this.locale)] : []),
      ].join(" · "),
    };
  }

  step(dtS: number): void {
    this.ball.step(dtS);
    if (this.yawVel !== 0 && dtS > 0) {
      this.yaw += this.yawVel * dtS;
      this.yawVel *= Math.exp(-dtS / this.opts.look.frictionS);
      if (Math.abs(this.yawVel) < LOOK_STOP_RAD_S) this.yawVel = 0;
    }
  }

  onSceneChange(s: Scene): void {
    this.contactValid = false;
    this.dragging = false;
    this.zooming = false;
    this.backArmed = false;
    this.recentHover = null;
    this.pressTarget = null;
    this.yawVel = 0;
    this.ball.halt();
    if (s.kind === "hall") {
      const spot = s.space === "dome" ? this.spotsFor("dome").find((sp) => sp.artifact === s.facing) : undefined;
      this.yaw = spot ? domeYawOf(spot) : 0;
    } else if (s.kind === "view") {
      this.ball.reset(quatFromEulerDeg(ARTIFACTS[s.artifact].initialRotationDeg));
    }
  }

  /** 끌기를 끝낸다. velocity(px/s)가 있으면 관성 */
  private endDrag(velocity: Vec2 | null, h = 1): void {
    if (!this.dragging) return;
    this.dragging = false;
    const scene = this.flow.scene;
    if (scene.kind === "view") {
      this.ball.release();
      if (velocity) this.ball.fling({ x: velocity.x / h, y: velocity.y / h });
    } else if (velocity && scene.kind === "hall" && scene.space === "dome") {
      this.yawVel = -(velocity.x / h) * this.opts.look.radPerUnit;
    }
  }

  /** 줌을 끝낸다. 작게 오므린 채 끝났으면 물러난다 */
  private endZoom(tS: number): void {
    if (!this.zooming) return;
    this.zooming = false;
    if (this.flow.scene.kind === "view") this.ball.release();
    const back = this.backArmed;
    this.backArmed = false;
    if (back) this.flow.back(tS, "gesture");
  }

  /** 고른 대상에 맞는 장면 전환. 실제로 바뀌었으면 true */
  private act(t: ScreenTarget, tS: number): boolean {
    const s = this.flow.scene;
    if (t.id === "door:dome") return this.flow.enter("dome", tS);
    if (t.id === "door:corridor") return this.flow.enter("corridor", tS);
    if (t.id === "advance") return this.flow.advance(tS, this.opts.layout.corridorSections);
    if (s.kind !== "hall") return false;
    const artifact = Number(t.id.slice("pedestal:".length));
    if (!selectable(s.space, s.section, this.spotsFor(s.space)).includes(artifact)) return false;
    return this.flow.select(artifact, tS);
  }
}
