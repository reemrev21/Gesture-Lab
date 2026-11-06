export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 extends Vec2 {
  z: number;
}

export interface Size {
  width: number;
  height: number;
}

/** 정규화 좌표(0~1) 사각형. 좌우 반전된(거울) 화면 기준. */
export interface NormRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
