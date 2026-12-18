import { describe, expect, it } from "vitest";
import type { PunchRejection } from "@/lib/gesture/punch";
import { REJECTION_SHOW_S, formatRejection } from "./rejection-label";

const slow: PunchRejection = { reason: "slow", peakSpeed: 2.31, accel: 9.4, t: 10, entry: false };

describe("formatRejection", () => {
  it("방금 무시된 스윙은 이유·최고 속도·가속도와 함께 '방금'으로 표시한다", () => {
    expect(formatRejection(slow, 0.3, "ko")).toBe("느림 2.3 m/s · 9 m/s² · 방금");
  });

  it("1초가 지나면 몇 초 전인지 보여 준다", () => {
    expect(formatRejection(slow, 2.6, "ko")).toBe("느림 2.3 m/s · 9 m/s² · 2초 전");
  });

  it("막 들어온 손이면 이유 옆에 '진입'을 붙인다", () => {
    expect(formatRejection({ ...slow, entry: true }, 0, "ko")).toBe("느림·진입 2.3 m/s · 9 m/s² · 방금");
  });

  it("완만함도 같은 형식이다", () => {
    expect(formatRejection({ ...slow, reason: "gradual", accel: 12.6 }, 0, "ko")).toBe("완만함 2.3 m/s · 13 m/s² · 방금");
  });

  it("표시 시간이 지나면 숨긴다", () => {
    expect(formatRejection(slow, REJECTION_SHOW_S - 0.1)).not.toBeNull();
    expect(formatRejection(slow, REJECTION_SHOW_S)).toBeNull();
  });

  it("거두기는 펀치 뒤에 팔을 되돌리는 정상 동작이므로 보여 주지 않는다", () => {
    expect(formatRejection({ ...slow, reason: "retract" }, 0)).toBeNull();
  });

  it("영어로도 같은 형식이다", () => {
    expect(formatRejection({ ...slow, entry: true }, 2.6, "en")).toBe("slow·entry 2.3 m/s · 9 m/s² · 2s ago");
    expect(formatRejection(slow, 0, "en")).toBe("slow 2.3 m/s · 9 m/s² · just now");
  });

  it("무시된 스윙이 없으면 null", () => {
    expect(formatRejection(null, 0)).toBeNull();
  });
});
