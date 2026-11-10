import { describe, expect, it } from "vitest";
import { analyzeFist } from "./fist";
import { OpenPalmDetector, openScore } from "./open-palm";
import type { Curls } from "./point";
import { fistHand, openHand, pointHand } from "./test-hands";

const DT = 1 / 30;
const OPEN = analyzeFist(openHand()).curls;
const FIST = analyzeFist(fistHand()).curls;
const POINT = analyzeFist(pointHand()).curls;
const curls = (index: number, rest = 0): Curls => ({ index, middle: rest, ring: rest, pinky: rest });

function turnOn(det: OpenPalmDetector): number {
  let t = 0;
  for (let i = 0; i < 3; i++, t += DT) det.update(OPEN, t);
  expect(det.open).toBe(true);
  return t;
}

describe("openScore", () => {
  it("openScore is 1 - the most curled finger", () => {
    expect(openScore({ index: 0.1, middle: 0.3, ring: 0.2, pinky: 0 })).toBeCloseTo(0.7);
  });

  it("synthetic open hand scores high, fist and point low", () => {
    expect(openScore(OPEN)).toBeGreaterThan(0.8);
    expect(openScore(FIST)).toBeLessThan(0.3);
    expect(openScore(POINT)).toBeLessThan(0.3);
  });
});

describe("OpenPalmDetector", () => {
  it("open hand turns on after enterHoldS", () => {
    const det = new OpenPalmDetector();
    expect(det.update(OPEN, 0).open).toBe(false);
    expect(det.update(OPEN, DT).open).toBe(false);
    const u = det.update(OPEN, 2 * DT);
    expect(u.open).toBe(true);
    expect(u.started).toBe(true);
  });

  it("fist and point hands stay off", () => {
    for (const c of [FIST, POINT]) {
      const det = new OpenPalmDetector();
      for (let i = 0; i < 10; i++) expect(det.update(c, i * DT).open).toBe(false);
    }
  });

  it("keeps state between exit and enter (hysteresis)", () => {
    const det = new OpenPalmDetector();
    let t = turnOn(det);
    for (let i = 0; i < 10; i++, t += DT) expect(det.update(curls(0.5), t).open).toBe(true);
  });

  it("turns off after exitHoldS when score <= exit", () => {
    const det = new OpenPalmDetector();
    let t = turnOn(det);
    expect(det.update(curls(0.7), t).ended).toBe(false);
    t += DT;
    expect(det.update(curls(0.7), t).ended).toBe(false);
    t += DT;
    const u = det.update(curls(0.7), t + DT);
    expect(u.ended).toBe(true);
    expect(u.open).toBe(false);
  });

  it("null input turns off immediately", () => {
    const det = new OpenPalmDetector();
    const t = turnOn(det);
    const u = det.update(null, t);
    expect(u).toEqual({ open: false, started: false, ended: true, score: 0 });
  });

  it("gap longer than maxGapS resets", () => {
    const det = new OpenPalmDetector();
    let t = turnOn(det);
    t += 0.3;
    expect(det.update(OPEN, t).open).toBe(false);
    expect(det.update(OPEN, t + DT).open).toBe(false);
    expect(det.update(OPEN, t + 2 * DT).open).toBe(true);
  });
});
