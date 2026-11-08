import { describe, expect, it } from "vitest";
import { createSfx, scoreHz } from "./sfx";

describe("scoreHz", () => {
  it("첫 콩은 523Hz, 반음씩 올라가 13번째(한 옥타브)에서 멈춘다", () => {
    expect(scoreHz(1)).toBeCloseTo(523);
    expect(scoreHz(2)).toBeCloseTo(523 * 2 ** (1 / 12));
    expect(scoreHz(13)).toBeCloseTo(1046);
    expect(scoreHz(40)).toBeCloseTo(1046);
    expect(scoreHz(0)).toBeCloseTo(523);
  });
});

describe("createSfx (AudioContext·localStorage 가 없는 환경)", () => {
  it("모든 메서드가 조용히 아무 일도 하지 않는다", () => {
    const sfx = createSfx();
    expect(sfx.muted).toBe(false);
    expect(() => {
      sfx.unlock();
      sfx.grab();
      sfx.drop();
      sfx.score(3);
      sfx.finish();
      sfx.tick();
    }).not.toThrow();
  });

  it("setMuted 는 저장소가 없어도 상태를 바꾼다", () => {
    const sfx = createSfx();
    sfx.setMuted(true);
    expect(sfx.muted).toBe(true);
    sfx.setMuted(false);
    expect(sfx.muted).toBe(false);
  });
});
