import { describe, expect, it } from "vitest";
import { config } from "./config";
import { useStatus } from "./status-store";

describe("useStatus.stream", () => {
  it("처음엔 null 이고 setStream 으로 바뀐다", () => {
    expect(useStatus.getState().stream).toBeNull();
    const fake = {} as MediaStream;
    useStatus.getState().setStream(fake);
    expect(useStatus.getState().stream).toBe(fake);
    useStatus.getState().setStream(null);
    expect(useStatus.getState().stream).toBeNull();
  });
});

describe("useStatus.cursorAnchor", () => {
  it("config 기본값으로 시작하고 setCursorAnchor 로 바뀐다", () => {
    expect(useStatus.getState().cursorAnchor).toBe(config.cursorAnchor);
    useStatus.getState().setCursorAnchor("indexTip");
    expect(useStatus.getState().cursorAnchor).toBe("indexTip");
    useStatus.getState().setCursorAnchor(config.cursorAnchor);
  });
});
