"use client";

import { Hud } from "@/components/lab/Hud";
import { AnchorMarkers } from "./AnchorMarkers";
import { AnchorPicker } from "./AnchorPicker";
import { Scene } from "./Scene";

/** 001 손 추적 기초: 커서로 3D 카드를 가리키고, 인식 성능을 수치판으로 본다. 커서 기준점을 바꿔 가며 비교할 수 있다. */
export default function HandTracking() {
  return (
    <>
      <Scene />
      <AnchorMarkers />
      <Hud />
      <AnchorPicker />
    </>
  );
}
