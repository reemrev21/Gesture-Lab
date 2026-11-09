/**
 * 회전체 메시 (011). three.js 의 LatheGeometry 를 매 프레임 새로 만들지 않고, 인덱스·uv 는 한 번 만들고
 * 위치 배열만 고리 반지름에 맞춰 다시 쓴다.
 *
 * 꼭짓점 순서: 고리 j, 둘레 i (i = segments 는 i = 0 과 같은 자리, uv 이음새용) → j·(segments+1) + i.
 * 그 뒤에 아래 중심(원점), 위 중심(0, height, 0).
 * 삼각형은 바깥을 향한다 (three.js 앞면 = 반시계).
 */

export function latheVertexCount(rings: number, segments: number): number {
  return rings * (segments + 1) + 2;
}

export interface LatheLayout {
  indices: Uint16Array | Uint32Array;
  uvs: Float32Array;
}

export function latheLayout(rings: number, segments: number): LatheLayout {
  const cols = segments + 1;
  const n = latheVertexCount(rings, segments);
  const bottom = n - 2;
  const top = n - 1;
  const v = (j: number, i: number) => j * cols + i;

  const triangles = (rings - 1) * segments * 2 + segments * 2;
  const indices = n > 65535 ? new Uint32Array(triangles * 3) : new Uint16Array(triangles * 3);
  let k = 0;
  // 옆면
  for (let j = 0; j + 1 < rings; j++) {
    for (let i = 0; i < segments; i++) {
      const a = v(j, i);
      const b = v(j, i + 1);
      const c = v(j + 1, i);
      const d = v(j + 1, i + 1);
      indices[k++] = a; indices[k++] = c; indices[k++] = d;
      indices[k++] = a; indices[k++] = d; indices[k++] = b;
    }
  }
  // 아래 뚜껑 (-y)
  for (let i = 0; i < segments; i++) {
    indices[k++] = bottom; indices[k++] = v(0, i); indices[k++] = v(0, i + 1);
  }
  // 위 뚜껑 (+y)
  for (let i = 0; i < segments; i++) {
    indices[k++] = top; indices[k++] = v(rings - 1, i + 1); indices[k++] = v(rings - 1, i);
  }

  const uvs = new Float32Array(n * 2);
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < cols; i++) {
      const idx = v(j, i) * 2;
      uvs[idx] = i / segments;
      uvs[idx + 1] = j / (rings - 1);
    }
  }
  uvs[bottom * 2] = 0.5; uvs[bottom * 2 + 1] = 0;
  uvs[top * 2] = 0.5; uvs[top * 2 + 1] = 1;

  return { indices, uvs };
}

/** out 은 latheVertexCount(radii.length, segments) × 3 크기 */
export function writeLathePositions(out: Float32Array, radii: readonly number[], height: number, segments: number): void {
  const rings = radii.length;
  const cols = segments + 1;
  const dh = height / (rings - 1);
  let k = 0;
  for (let j = 0; j < rings; j++) {
    const r = radii[j];
    const y = j * dh;
    for (let i = 0; i < cols; i++) {
      const theta = (i % segments) * ((Math.PI * 2) / segments);
      out[k++] = r * Math.cos(theta);
      out[k++] = y;
      out[k++] = r * Math.sin(theta);
    }
  }
  out[k++] = 0; out[k++] = 0; out[k++] = 0;
  out[k++] = 0; out[k++] = height; out[k++] = 0;
}
