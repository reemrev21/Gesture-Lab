import type { Stroke } from "./strokes";

type Entry = { kind: "stroke" } | { kind: "clear"; strokes: Stroke[] };

/** 확정된 선 목록과 되돌리기 스택. 항목은 선 하나 또는 모두 지우기(지워진 선 목록을 품는다) */
export class History {
  private list: Stroke[] = [];
  private entries: Entry[] = [];

  /** 현재 선 목록 (그릴 순서). 바깥에서 바꾸지 않는다 */
  get strokes(): readonly Stroke[] {
    return this.list;
  }

  get canUndo(): boolean {
    return this.entries.length > 0;
  }

  push(stroke: Stroke): void {
    this.list.push(stroke);
    this.entries.push({ kind: "stroke" });
  }

  /** 선이 있으면 모두 지우고 true. 없으면 아무것도 안 하고 false (스택에도 안 쌓인다) */
  clear(): boolean {
    if (this.list.length === 0) return false;
    // 복사 없이 옛 배열을 항목이 품고, 목록은 새 배열로 바꾼다
    this.entries.push({ kind: "clear", strokes: this.list });
    this.list = [];
    return true;
  }

  /** 마지막 항목이 선이면 그 선 하나를 빼고, 모두 지우기면 지웠던 선을 통째로 되살린다. 되돌릴 게 없으면 false */
  undo(): boolean {
    const entry = this.entries.pop();
    if (!entry) return false;
    if (entry.kind === "stroke") this.list.pop();
    else this.list = entry.strokes;
    return true;
  }
}
