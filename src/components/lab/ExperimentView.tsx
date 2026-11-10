"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";

/**
 * slug → 실험 화면. 실험마다 코드를 따로 나눠 받는다.
 * 새 실험을 공개할 때 여기에 한 줄 추가한다.
 */
const VIEWS: Record<string, ComponentType> = {
  "hand-tracking": dynamic(() => import("@/experiments/hand-tracking/HandTracking"), { ssr: false }),
  "two-hand-punch": dynamic(() => import("@/experiments/two-hand-punch/TwoHandPunch"), { ssr: false }),
  "punch-meter": dynamic(() => import("@/experiments/punch-meter/PunchMeter"), { ssr: false }),
  "monitor-smash": dynamic(() => import("@/experiments/monitor-smash/MonitorSmash"), { ssr: false }),
  "bean-transfer": dynamic(() => import("@/experiments/bean-transfer/BeanTransfer"), { ssr: false }),
  "two-hand-zoom": dynamic(() => import("@/experiments/two-hand-zoom/TwoHandZoom"), { ssr: false }),
  "air-draw": dynamic(() => import("@/experiments/air-draw/AirDraw"), { ssr: false }),
  "masterpiece-puzzle": dynamic(() => import("@/experiments/masterpiece-puzzle/MasterpiecePuzzle"), { ssr: false }),
  "air-sculptor": dynamic(() => import("@/experiments/air-sculptor/AirSculptor"), { ssr: false }),
  "swipe-flip": dynamic(() => import("@/experiments/swipe-flip/SwipeFlip"), { ssr: false }),
  "finger-blade": dynamic(() => import("@/experiments/finger-blade/FingerBlade"), { ssr: false }),
  "air-gallery": dynamic(() => import("@/experiments/air-gallery/AirGallery"), { ssr: false }),
  "table-tennis": dynamic(() => import("@/experiments/table-tennis/TableTennis"), { ssr: false }),
  "gesture-globe": dynamic(() => import("@/experiments/gesture-globe/GestureGlobe"), { ssr: false }),
  "hand-runner": dynamic(() => import("@/experiments/hand-runner/HandRunner"), { ssr: false }),
  "particle-universe": dynamic(() => import("@/experiments/particle-universe/ParticleUniverse"), { ssr: false }),
  "air-museum": dynamic(() => import("@/experiments/air-museum/AirMuseum"), { ssr: false }),
};

export function ExperimentView({ slug }: { slug: string }) {
  const View = VIEWS[slug];
  return View ? <View /> : null;
}
