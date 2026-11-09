import { describe, expect, it } from "vitest";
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
