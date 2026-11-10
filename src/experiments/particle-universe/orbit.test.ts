import { describe, expect, it } from "vitest";
import { universe } from "./config";
import { galaxyAxis } from "./galaxy";
import { fillHome, homeState } from "./orbit";
import { dot, len, sub } from "./vec";

describe("homeState", () => {
  it("lies in the tilted disc at radius scale·r", () => {
    const s = homeState(0.5, 1.2, 0, 3, 2);
    expect(len(s.pos)).toBeCloseTo(1, 9);
    expect(dot(s.pos, galaxyAxis(universe.tiltDeg))).toBeCloseTo(0, 9);
  });

  it("height moves the particle along the disc axis", () => {
    const a = homeState(0.5, 1.2, 0, 0, 1);
    const b = homeState(0.5, 1.2, 0.05, 0, 1);
    expect(dot(sub(b.pos, a.pos), galaxyAxis(universe.tiltDeg))).toBeCloseTo(0.05, 9);
  });

  it("velocity is the time derivative of position", () => {
    const h = 1e-5;
    const a = homeState(0.3, 0.4, 0.02, 1, 1.5);
    const b = homeState(0.3, 0.4, 0.02, 1 + h, 1.5);
    expect((b.pos.x - a.pos.x) / h).toBeCloseTo(a.vel.x, 4);
    expect((b.pos.y - a.pos.y) / h).toBeCloseTo(a.vel.y, 4);
    expect((b.pos.z - a.pos.z) / h).toBeCloseTo(a.vel.z, 4);
  });

  it("inner particles turn faster", () => {
    const w = (r: number) => len(homeState(r, 0, 0, 0, 1).vel) / r;
    expect(w(0.1)).toBeGreaterThan(w(0.9));
  });
});

describe("fillHome", () => {
  it("writes xyz for every particle and leaves no NaN", () => {
    const home = new Float32Array([0.5, 1.2, 0, 0.3, 0, 0, 0, 0.9]);
    const pos = new Float32Array(8);
    const vel = new Float32Array(8);
    fillHome(home, 0, 1, pos, vel);
    const s = homeState(0.5, 1.2, 0, 0, 1);
    expect(pos[0]).toBeCloseTo(s.pos.x, 6);
    expect(vel[1]).toBeCloseTo(s.vel.y, 6);
    expect(pos[4]).toBe(0);
    expect([...pos, ...vel].every(Number.isFinite)).toBe(true);
  });
});
