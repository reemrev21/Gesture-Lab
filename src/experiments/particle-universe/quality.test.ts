import { describe, expect, it } from "vitest";
import { QualityGovernor, TIERS } from "./quality";

/** seconds 동안 같은 프레임 시간을 넣고, 그동안 바뀐 단계들을 모은다 */
function run(q: QualityGovernor, seconds: number, frameMs: number): number[] {
  const changes: number[] = [];
  for (let t = 0; t < seconds; t += frameMs / 1000) {
    const c = q.sample(frameMs / 1000);
    if (c !== null) changes.push(c);
  }
  return changes;
}

describe("QualityGovernor", () => {
  it("has three tiers from about 20k to 100k particles", () => {
    expect(TIERS.map((s) => s * s)).toEqual([20736, 50176, 99856]);
  });

  it("starts at tier 1", () => {
    expect(new QualityGovernor().tier).toBe(1);
  });

  it("goes up once after the probe when frames keep up with a 60Hz display", () => {
    const q = new QualityGovernor();
    expect(run(q, 2.4, 16.7)).toEqual([]);
    expect(run(q, 0.3, 16.7)).toEqual([2]);
    expect(q.tier).toBe(2);
    expect(run(new QualityGovernor(), 3, 8)).toEqual([2]);
  });

  it("goes down after the probe if the median frame is over 20ms", () => {
    const q = new QualityGovernor();
    expect(run(q, 3, 30)).toEqual([0]);
  });

  it("stays put after the probe when frames are a little slow", () => {
    const q = new QualityGovernor();
    expect(run(q, 20, 19)).toEqual([]);
    expect(q.tier).toBe(1);
  });

  it("after the probe, drops one tier only after 3s above 20ms", () => {
    const q = new QualityGovernor();
    run(q, 3, 19);
    expect(run(q, 2.5, 30)).toEqual([]);
    expect(run(q, 1, 16.7)).toEqual([]); // 잠깐 느렸다 돌아오면 다시 센다
    expect(run(q, 2.5, 30)).toEqual([]);
    expect(run(q, 1, 30)).toEqual([0]);
  });

  it("never goes up again after the probe", () => {
    const q = new QualityGovernor();
    run(q, 3, 30);
    expect(q.tier).toBe(0);
    expect(run(q, 30, 5)).toEqual([]);
    expect(q.tier).toBe(0);
  });

  it("ignores stalls", () => {
    const q = new QualityGovernor();
    run(q, 3, 19);
    for (let i = 0; i < 20; i++) expect(q.sample(1.5)).toBeNull();
    expect(q.sample(Number.NaN)).toBeNull();
    expect(q.sample(0)).toBeNull();
    expect(q.tier).toBe(1);
  });

  it("stays within 0..2", () => {
    const up = new QualityGovernor(2);
    expect(run(up, 5, 5)).toEqual([]);
    expect(up.tier).toBe(2);
    const down = new QualityGovernor(0);
    expect(run(down, 20, 40)).toEqual([]);
    expect(down.tier).toBe(0);
    expect(new QualityGovernor(9).tier).toBe(2);
  });
});
