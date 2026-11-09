import { describe, expect, it } from "vitest";
import { requestZoomReset, takeZoomReset } from "./zoom-reset";

describe("zoom-reset", () => {
  it("요청이 없으면 false", () => {
    expect(takeZoomReset()).toBe(false);
  });

  it("요청은 한 번만 꺼내진다", () => {
    requestZoomReset();
    requestZoomReset();
    expect(takeZoomReset()).toBe(true);
    expect(takeZoomReset()).toBe(false);
  });
});
