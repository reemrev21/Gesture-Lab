import type { Size } from "@/lib/gesture/types";
import { useLocale } from "@/lib/i18n/react";
import styles from "./air-gallery.module.css";
import { artworkText, type Artwork } from "./artworks";
import type { Rect } from "./view";

/**
 * 벽돌 쌓기 벽. 칸 위치는 벽 단위 px 로 한 번 정해져 바뀌지 않고, 이동·배율은 rAF 루프가 wallRef 의 transform 으로 쓴다.
 * 칸 강조(data-hot)도 루프가 직접 고친다.
 */
export function Wall({
  artworks,
  rects,
  size,
  wallRef,
  itemRef,
  imageRef,
}: {
  artworks: readonly Artwork[];
  rects: readonly Rect[];
  size: Size;
  wallRef: (el: HTMLDivElement | null) => void;
  itemRef: (index: number, el: HTMLDivElement | null) => void;
  imageRef: (index: number, el: HTMLImageElement | null) => void;
}) {
  const locale = useLocale();
  return (
    <div ref={wallRef} className={styles.wall} style={{ width: size.width, height: size.height }}>
      {artworks.map((a, i) => {
        const r = rects[i];
        const text = artworkText(a, locale);
        return (
          <div
            key={a.id}
            ref={(el) => itemRef(i, el)}
            className={styles.item}
            style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
          >
            {/* 단독 보기가 열릴 때 이 요소를 캔버스 drawImage 의 첫 이미지로 그대로 쓴다 (next/image 는 원본 픽셀 대신 최적화본을 준다) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={(el) => imageRef(i, el)}
              src={a.thumb}
              alt={`${text.title} · ${text.artist}`}
              width={a.thumbWidth}
              height={a.thumbHeight}
              draggable={false}
              decoding="async"
            />
          </div>
        );
      })}
    </div>
  );
}
