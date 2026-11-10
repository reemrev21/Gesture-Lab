import { describe, expect, it } from "vitest";
import { RelativeDepth } from "./depth";

const BASE = 100;
function after(width: number): number {
  const d = new RelativeDepth();
  for (let i = 0; i < 6; i++) d.update(BASE);
  return d.update(width);
}

describe("RelativeDepth", () => {
  it("is 0 while the baseline is being taken", () => {
    const d = new RelativeDepth();
    for (const w of [100, 120, 90, 100, 110, 100]) expect(d.update(w)).toBe(0);
  });

  it("goes negative when the palm gets wider", () => {
    expect(after(BASE * 1.5)).toBeCloseTo(-1.6 * Math.log(1.5));
    expect(after(BASE / 1.3)).toBeCloseTo(1.6 * Math.log(1.3));
  });

  it("uses the median of the first samples as the baseline", () => {
    const d = new RelativeDepth();
    for (const w of [100, 100, 500, 100, 100, 100]) d.update(w);
    expect(d.update(100)).toBeCloseTo(0);
  });

  it("clamps depth", () => {
    expect(after(BASE * 10)).toBe(-1.2);
    expect(after(BASE / 10)).toBe(0.8);
  });

  it("zero width keeps last depth", () => {
    const d = new RelativeDepth();
    for (let i = 0; i < 6; i++) d.update(BASE);
    const z = d.update(BASE * 1.2);
    expect(d.update(0)).toBe(z);
    expect(d.update(Number.NaN)).toBe(z);
    expect(d.update(-5)).toBe(z);
    expect(Number.isFinite(d.update(Number.POSITIVE_INFINITY))).toBe(true);
  });

  it("reset takes a new baseline", () => {
    const d = new RelativeDepth();
    for (let i = 0; i < 6; i++) d.update(BASE);
    d.reset();
    for (let i = 0; i < 6; i++) expect(d.update(200)).toBe(0);
    expect(d.update(200)).toBeCloseTo(0);
  });
});
