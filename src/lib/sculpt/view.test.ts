import { describe, expect, it } from "vitest";
import { framing, type FramingOptions } from "./view";

const o: FramingOptions = { base: -0.7, below: 0.5, above: 0.9, fill: 0.65, fovDeg: 45 };
const visibleHalf = (distance: number) => distance * Math.tan(((o.fovDeg / 2) * Math.PI) / 180);

describe("framing (점토 키에 맞춘 카메라)", () => {
  it("물레 아래 여유부터 꼭대기 위 손 올릴 자리까지가 화면 가운데 fill 만큼을 차지한다", () => {
    const h = 1.6;
    const { distance, targetY } = framing(h, o);
    const lo = o.base - o.below;
    const hi = o.base + h + o.above;
    expect(targetY).toBeCloseTo((lo + hi) / 2);
    expect((hi - lo) / (2 * visibleHalf(distance))).toBeCloseTo(o.fill);
  });

  it("키가 클수록 카메라가 물러나고 시선이 올라간다", () => {
    const a = framing(1.6, o);
    const b = framing(3.2, o);
    expect(b.distance).toBeGreaterThan(a.distance);
    expect(b.targetY).toBeGreaterThan(a.targetY);
  });
});
