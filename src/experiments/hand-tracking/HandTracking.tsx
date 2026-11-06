"use client";

import { Hud } from "@/components/lab/Hud";
import { Scene } from "./Scene";

/** 001 손 추적 기초: 집게 커서로 3D 카드를 가리키고, 인식 성능을 수치판으로 본다. */
export default function HandTracking() {
  return (
    <>
      <Scene />
      <Hud />
    </>
  );
}
