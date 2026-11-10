import { expect, test } from "vitest";
import { hitTarget, targetKey, type ScreenTarget } from "./targets";

const T = (id: ScreenTarget["id"], x: number, y: number, r: number): ScreenTarget => ({ id, key: targetKey(id), x, y, r });

test("hit picks the nearest target whose radius (at least minPickPx) contains the tip", () => {
  const ts = [T("pedestal:1", 100, 100, 60), T("pedestal:2", 150, 100, 60)];
  expect(hitTarget({ x: 110, y: 100 }, ts, 24)?.id).toBe("pedestal:1");
  expect(hitTarget({ x: 140, y: 100 }, ts, 24)?.id).toBe("pedestal:2");
  // 반지름이 아주 작아도 minPickPx 안이면 맞는다
  const tiny = [T("advance", 500, 300, 4)];
  expect(hitTarget({ x: 520, y: 300 }, tiny, 24)?.id).toBe("advance");
  expect(hitTarget({ x: 530, y: 300 }, tiny, 24)).toBeNull();
});

test("no hit outside every radius", () => {
  const ts = [T("door:dome", 100, 100, 50), T("door:corridor", 400, 100, 50)];
  expect(hitTarget({ x: 250, y: 100 }, ts, 24)).toBeNull();
  expect(hitTarget({ x: 250, y: 100 }, [], 24)).toBeNull();
});

test("targetKey is stable and unique", () => {
  expect(targetKey("door:dome")).toBe(100);
  expect(targetKey("door:corridor")).toBe(101);
  expect(targetKey("advance")).toBe(200);
  expect(targetKey("pedestal:0")).toBe(0);
  expect(targetKey("pedestal:11")).toBe(11);
});
