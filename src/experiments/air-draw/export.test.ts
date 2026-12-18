import { afterEach, describe, expect, it, vi } from "vitest";
import { composeForExport, fileNameFor } from "./export";

describe("fileNameFor", () => {
  it("로컬 시각으로 이름을 만든다", () => {
    expect(fileNameFor(new Date(2026, 10, 6, 9, 5, 3), "ko")).toBe("허공그림판-20261106-090503.png");
  });

  it("영어 이름", () => {
    expect(fileNameFor(new Date(2026, 10, 6, 9, 5, 3), "en")).toBe("air-draw-20261106-090503.png");
  });

  it("자정 직전", () => {
    expect(fileNameFor(new Date(2026, 0, 1, 23, 59, 59), "ko")).toBe("허공그림판-20260101-235959.png");
  });
});

describe("composeForExport", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // DOM 이 없는 node 환경: 호출을 기록하는 가짜 캔버스·ctx
  function stubCanvas(withContext = true) {
    const calls: Array<[string, unknown]> = [];
    const ctx = {
      fillStyle: "",
      fillRect: () => calls.push(["fillRect", undefined]),
      drawImage: (img: unknown) => calls.push(["drawImage", img]),
    };
    const out = { width: 0, height: 0, getContext: () => (withContext ? ctx : null) };
    vi.stubGlobal("document", { createElement: () => out });
    return { calls, ctx, out };
  }
  const src = { width: 640, height: 480 } as HTMLCanvasElement;
  const overlay = { width: 640, height: 480 } as HTMLCanvasElement;

  it("overlay 없이: 배경 채우기 → src", () => {
    const { calls, ctx } = stubCanvas();
    const result = composeForExport(src, "#000");
    expect(calls).toEqual([
      ["fillRect", undefined],
      ["drawImage", src],
    ]);
    expect(ctx.fillStyle).toBe("#000");
    expect(result?.width).toBe(640);
    expect(result?.height).toBe(480);
  });

  it("overlay 가 있으면 src 위에 그린다", () => {
    const { calls } = stubCanvas();
    composeForExport(src, "#000", overlay);
    expect(calls).toEqual([
      ["fillRect", undefined],
      ["drawImage", src],
      ["drawImage", overlay],
    ]);
  });

  it("getContext 가 null 이면 null", () => {
    stubCanvas(false);
    expect(composeForExport(src, "#000")).toBeNull();
  });
});
