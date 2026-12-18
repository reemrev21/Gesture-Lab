import { describe, expect, it } from "vitest";
import {
  cellAt,
  hoverScales,
  inStrip,
  PaletteModel,
  isMomentary,
  PALETTE,
  PALETTE_LABEL_EN,
  paletteLabel,
  type Rect,
} from "./palette";

const rect = (i: number): Rect => ({ x: 100 + i * 40, y: 60, width: 40, height: 40 });
const rects = Array.from({ length: 10 }, (_, i) => rect(i));

describe("cellAt", () => {
  it("칸 안이면 그 칸", () => {
    expect(cellAt(rects, { x: 185, y: 80 })).toBe(2);
  });
  it("경계는 포함", () => {
    expect(cellAt(rects, { x: 100, y: 60 })).toBe(0);
    expect(cellAt(rects, { x: 500, y: 100 })).toBe(9);
  });
  it("띠 밖이면 -1", () => {
    expect(cellAt(rects, { x: 185, y: 120 })).toBe(-1);
  });
});

describe("inStrip", () => {
  const strip: Rect = { x: 100, y: 60, width: 320, height: 40 };
  it("여백 안은 띠 안", () => {
    expect(inStrip(strip, { x: 90, y: 110 }, 24)).toBe(true);
  });
  it("여백 밖은 띠 밖", () => {
    expect(inStrip(strip, { x: 90, y: 130 }, 24)).toBe(false);
  });
});

describe("hoverScales", () => {
  it("아래 칸 1.5, 양옆 1.2, 나머지 1", () => {
    expect(hoverScales(rects, { x: 185, y: 80 })).toEqual([1, 1.2, 1.5, 1.2, 1, 1, 1, 1, 1, 1]);
  });
  it("첫 칸이면 왼쪽 이웃은 없다", () => {
    expect(hoverScales(rects, { x: 110, y: 80 })).toEqual([1.5, 1.2, 1, 1, 1, 1, 1, 1, 1, 1]);
  });
  it("null 이거나 밖이면 모두 1", () => {
    const ones = Array(10).fill(1);
    expect(hoverScales(rects, null)).toEqual(ones);
    expect(hoverScales(rects, { x: 0, y: 0 })).toEqual(ones);
  });
});

describe("PaletteModel", () => {
  it("처음은 흰색 펜", () => {
    const m = new PaletteModel();
    expect(m.tool).toBe("pen");
    expect(m.color).toBe("#ffffff");
    expect(m.selected).toBe(0);
  });
  it("색을 찌르면 선택된다", () => {
    const m = new PaletteModel({ locale: "ko" });
    expect(m.poke(2, 0)).toEqual({
      kind: "select",
      index: 2,
      tool: "pen",
      color: "#ffb400",
      label: "노랑 선택",
    });
  });
  it("지우개를 찌르면 도구가 바뀐다", () => {
    const m = new PaletteModel({ locale: "ko" });
    const a = m.poke(7, 0);
    expect(a).toMatchObject({ kind: "select", tool: "eraser", label: "지우개 선택" });
    expect(m.tool).toBe("eraser");
  });
  it("모두 지우기는 한 번 찌르면 대기", () => {
    const m = new PaletteModel();
    expect(m.poke(9, 0)).toEqual({ kind: "armClear" });
    expect(m.clearArmed).toBe(true);
  });
  it("2초 안에 다시 찌르면 지운다", () => {
    const m = new PaletteModel();
    m.poke(9, 0);
    expect(m.poke(9, 1.5)).toEqual({ kind: "clear" });
    expect(m.clearArmed).toBe(false);
    // 정확히 2초는 포함
    const m2 = new PaletteModel();
    m2.poke(9, 0);
    expect(m2.poke(9, 2)).toEqual({ kind: "clear" });
  });
  it("2초가 지나면 다시 대기부터", () => {
    const m = new PaletteModel();
    m.poke(9, 0);
    expect(m.poke(9, 2.5)).toEqual({ kind: "armClear" });
  });
  it("대기 중 다른 칸을 찌르면 취소하고 그 칸 선택", () => {
    const m = new PaletteModel();
    m.poke(9, 0);
    expect(m.poke(1, 1).kind).toBe("select");
    expect(m.clearArmed).toBe(false);
  });
  it("tick 이 만료를 알린다", () => {
    const m = new PaletteModel();
    m.poke(9, 0);
    expect(m.tick(1)).toBe(false);
    expect(m.tick(2.1)).toBe(true);
    expect(m.clearArmed).toBe(false);
  });
  it("키보드 C 는 확인 없이 지운다", () => {
    const m = new PaletteModel();
    expect(m.select(9, 0)).toEqual({ kind: "clear" });
  });
  it("키보드로 색을 고르면 대기가 풀린다", () => {
    const m = new PaletteModel();
    m.poke(9, 0);
    expect(m.select(3, 1).kind).toBe("select");
    expect(m.clearArmed).toBe(false);
  });
  it("되돌리기를 찌르면 undo 이고 선택은 그대로", () => {
    const m = new PaletteModel();
    expect(m.poke(6, 0)).toEqual({ kind: "undo" });
    expect(m.selected).toBe(0);
    expect(m.tool).toBe("pen");
  });
  it("저장을 찌르면 save", () => {
    const m = new PaletteModel();
    expect(m.poke(8, 0)).toEqual({ kind: "save" });
    expect(m.selected).toBe(0);
  });
  it("대기 중 되돌리기를 찌르면 대기가 풀린다", () => {
    const m = new PaletteModel();
    expect(m.poke(9, 0)).toEqual({ kind: "armClear" });
    expect(m.poke(6, 1)).toEqual({ kind: "undo" });
    expect(m.clearArmed).toBe(false);
  });
  it("키보드 Z·S 도 같다", () => {
    const m = new PaletteModel();
    expect(m.select(6, 0)).toEqual({ kind: "undo" });
    expect(m.select(8, 0)).toEqual({ kind: "save" });
    expect(m.selected).toBe(0);
  });
  it("지우개를 고른 뒤 되돌려도 도구는 지우개", () => {
    const m = new PaletteModel();
    m.poke(7, 0);
    expect(m.poke(6, 1)).toEqual({ kind: "undo" });
    expect(m.tool).toBe("eraser");
    expect(m.selected).toBe(7);
  });
});

describe("isMomentary", () => {
  it("undo·save·clear 는 누르는 칸, color·eraser 는 아니다", () => {
    expect(isMomentary("undo")).toBe(true);
    expect(isMomentary("save")).toBe(true);
    expect(isMomentary("clear")).toBe(true);
    expect(isMomentary("color")).toBe(false);
    expect(isMomentary("eraser")).toBe(false);
  });
});

describe("영어 칸 이름", () => {
  it("모든 칸에 영어 이름이 있고 남는 id 가 없으며 한글이 없다", () => {
    expect(Object.keys(PALETTE_LABEL_EN).sort()).toEqual(PALETTE.map((p) => p.id).sort());
    for (const v of Object.values(PALETTE_LABEL_EN)) expect(v).not.toMatch(/[가-힣]/);
  });

  it("paletteLabel·고른 칸 글자", () => {
    expect(paletteLabel(PALETTE[0], "ko")).toBe("흰색");
    expect(paletteLabel(PALETTE[0], "en")).toBe("White");
    const m = new PaletteModel({ locale: "en" });
    expect(m.poke(2, 0)).toMatchObject({ kind: "select", label: "Yellow" });
  });
});
