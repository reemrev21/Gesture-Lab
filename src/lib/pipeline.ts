import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { config } from "./config";
import { cursorAnchor, pinchRatio2D } from "./gesture/features";
import { analyzeFist } from "./gesture/fist";
import { videoToScreen, zoneToViewport } from "./gesture/mapping";
import { OneEuroFilter2D } from "./gesture/one-euro";
import { PinchTracker } from "./gesture/pinch";
import { PunchTracker, depthFromPalmWidth, focalLengthPx, palmWidthPx } from "./gesture/punch";
import { TwoHandPunchTracker, type HandMeasure } from "./gesture/two-hand";
import { TwoPenTracker, type PenHandInput } from "./gesture/two-pen";
import { TwoPinchPoints } from "./gesture/two-pinch";
import type { Size } from "./gesture/types";
import { ZoomTracker, type ZoomHandInput } from "./gesture/zoom";
import { frame, type HandSample } from "./frame";
import { emitHandPunch, emitPunch } from "./punch-events";
import type { DetectionInfo } from "./vision/hand-tracker";
import { takeZoomReset } from "./zoom-reset";
import { CardsTracker, type CardHandInput } from "./gesture/cards";
import { takeCardReset } from "./card-reset";

/**
 * 인식 결과 → frame 갱신.
 * 손 목록 정리 → 주 사용 손 선택 → 커서 매핑 + 필터 → pinch 비율·집기 지점·잡기 상태 → 주먹·속도·펀치
 */
export class HandPipeline {
  private cursorFilter = new OneEuroFilter2D(config.cursorFilter);
  private pinchFilter = new OneEuroFilter2D(config.pinchFilter);
  private pinch = new PinchTracker(config.pinch);
  private punch = new PunchTracker();
  private twoHand = new TwoHandPunchTracker();
  private zoom = new ZoomTracker({ ...config.zoom, pinch: config.pinch });
  private pens = new TwoPenTracker({ filter: config.penFilter, point: config.point, poke: config.poke });
  private cards = new CardsTracker({ ...config.cards, pinch: config.pinch });
  private pinches = new TwoPinchPoints(config.pinchFilter);

  update(result: HandLandmarkerResult, info: DetectionInfo, video: Size, viewport: Size): void {
    const hands: HandSample[] = result.landmarks.map((landmarks, i) => {
      const category = result.handedness[i]?.[0];
      return {
        landmarks,
        world: result.worldLandmarks[i],
        handedness: category?.categoryName === "Left" ? "Left" : "Right",
        score: category?.score ?? 0,
      };
    });

    frame.hands = hands;
    frame.videoSize = video;
    frame.timestampMs = info.timestampMs;
    frame.detectMs = info.detectMs;
    frame.detectCount += 1;
    frame.detectMsTotal += info.detectMs;
    frame.frameTimeS = info.frameTimeS;

    const preferred = hands.findIndex((h) => h.handedness === config.primaryHand);
    const primaryIndex = preferred !== -1 ? preferred : hands.length > 0 ? 0 : -1;
    frame.primaryIndex = primaryIndex;
    const hand = primaryIndex === -1 ? null : hands[primaryIndex];

    if (hand) {
      const anchor = cursorAnchor(hand.landmarks, config.cursorAnchor);
      const raw =
        config.cursorMapping === "video"
          ? videoToScreen(anchor, video, viewport)
          : zoneToViewport(anchor, config.activeZone, viewport);
      frame.cursor.visible = true;
      frame.cursor.raw = raw;
      frame.cursor.filtered = this.cursorFilter.filter(raw, info.timestampMs);
      frame.pinchRatio = pinchRatio2D(hand.landmarks, video);
      frame.pinch.visible = true;
      frame.pinch.point = this.pinchFilter.filter(
        videoToScreen(cursorAnchor(hand.landmarks, "pinchMid"), video, viewport),
        info.timestampMs,
      );
    } else {
      frame.cursor.visible = false;
      frame.pinchRatio = null;
      // 손이 다시 나타났을 때 이전 위치에서 미끄러져 오지 않도록 필터를 초기화
      this.cursorFilter.reset();
      frame.pinch.visible = false;
      this.pinchFilter.reset();
    }

    // 집게 잡기/놓기. 손이 없으면(null) 유지 시간을 지나야 놓는다
    const pinch = this.pinch.update(frame.pinchRatio, info.timestampMs);
    frame.pinch.held = pinch.held;
    if (pinch.grabbed) frame.pinch.grabs += 1;
    if (pinch.released) {
      frame.pinch.releases += 1;
      frame.pinch.lastRelease = pinch.released;
    }

    // 펀치는 필터 전 좌표와 촬영 시각을 쓴다 (필터 지연이 속도를 깎아 먹지 않도록)
    const p = this.punch.update(
      hand && hand.world ? { landmarks: hand.landmarks, world: hand.world, handedness: hand.handedness } : null,
      video,
      frame.cursor.raw,
      info.frameTimeS,
    );
    frame.fist = p.fist;
    frame.fistScore = p.fistScore;
    frame.fistAnalysis = p.fistAnalysis;
    frame.speed = p.speed;
    frame.lastRejection = p.lastRejection;
    frame.swinging = p.swinging;
    if (p.punch) {
      frame.lastPunch = p.punch;
      emitPunch(p.punch);
    }

    // 허공 그림판(008) 펜: 손마다 검지 끝·가리키기·찌르기. 찌르기는 펀치처럼 필터 전 좌표와 촬영 시각을 쓴다
    const penInputs: PenHandInput[] = hands.filter((h) => h.world).map((h) => {
      const widthPx = palmWidthPx(h.landmarks, video);
      return {
        handedness: h.handedness, score: h.score,
        tip: videoToScreen(cursorAnchor(h.landmarks, "indexTip"), video, viewport),
        curls: analyzeFist(h.world).curls,
        depth: widthPx > 0 ? depthFromPalmWidth(widthPx, focalLengthPx(video.width)) : 0,
        palmWidthPx: widthPx,
      };
    });
    this.pens.update(penInputs, frame.pens, info.frameTimeS, info.timestampMs);

    // 손별 집기 지점(명화 퍼즐): 월드 좌표가 없는 손도 집게 판정은 영상 좌표만으로 된다
    this.pinches.update(
      hands.map((h) => ({
        handedness: h.handedness,
        score: h.score,
        point: videoToScreen(cursorAnchor(h.landmarks, "pinchMid"), video, viewport),
        ratio: pinchRatio2D(h.landmarks, video),
      })),
      frame.pinches,
      info.timestampMs,
    );

    // 양손 측정: 주 사용 손과 별개로 왼손·오른손을 각각 잰다. 위치는 화면에 보이는 손바닥 중심.
    const both = this.twoHand.update(
      hands
        .filter((h) => h.world)
        .map((h) => ({
          landmarks: h.landmarks,
          world: h.world,
          handedness: h.handedness,
          score: h.score,
          screen: videoToScreen(cursorAnchor(h.landmarks, "palmCenter"), video, viewport),
        })),
      video,
      info.frameTimeS,
    );
    frame.byHand = { Left: both.Left, Right: both.Right, duplicate: both.duplicate };
    for (const { hand: side, punch } of both.punches) emitHandPunch(side, punch);

    // 두 손 확대: 손별 집게·정규화 위치로 배율과 흔들림 기록을 갱신한다. 초기화 요청은 여기서 꺼내 간다.
    if (takeZoomReset()) this.zoom.reset();
    const zoomHand = (m: HandMeasure): ZoomHandInput => ({
      visible: m.visible,
      norm: m.visible ? m.norm : null,
      pinchRatio: m.visible ? m.pinchRatio : null,
    });
    frame.zoom = this.zoom.update(
      { Left: zoomHand(both.Left), Right: zoomHand(both.Right), duplicate: both.duplicate },
      video,
      info.timestampMs,
    );

    // 쓸기와 뒤집기(006): 손마다 편 손·손바닥 방향·속도·집게로 쓸기와 뒤집기를 판정한다. 초기화 요청은 여기서 꺼내 간다.
    if (takeCardReset()) this.cards.reset();
    frame.cards = this.cards.update(
      hands.filter((h) => h.world).map((h): CardHandInput => ({
        handedness: h.handedness,
        score: h.score,
        landmarks: h.landmarks,
        world: h.world,
        screen: videoToScreen(cursorAnchor(h.landmarks, "palmCenter"), video, viewport),
        pinchRatio: pinchRatio2D(h.landmarks, video),
      })),
      video,
      info.frameTimeS,
      info.timestampMs,
    );
  }
}
