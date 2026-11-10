import styles from "./air-gallery.module.css";
import type { Artwork } from "./artworks";

/** 맨 아래 제스처 힌트 (설계 6.3) */
const GESTURE_HINT = "한 손으로 끌기 · 두 손으로 벌려 확대 · 아래로 끌어 내리거나 작게 오므리면 돌아가기";

/**
 * 단독 보기 층. 그림은 화면 전체 캔버스에 rAF 루프가 그리고, 오른쪽 36% 에 정보 패널을 둔다.
 * 열림(data-open)·바탕 불투명도·패널 불투명도·흐려짐(data-dim)은 루프가 직접 고친다. 작품이 바뀔 때만 다시 렌더한다.
 */
export function SingleView({
  artwork,
  layerRef,
  canvasRef,
  panelWrapRef,
  panelRef,
}: {
  artwork: Artwork | null;
  layerRef: (el: HTMLDivElement | null) => void;
  canvasRef: (el: HTMLCanvasElement | null) => void;
  panelWrapRef: (el: HTMLDivElement | null) => void;
  panelRef: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div ref={layerRef} className={styles.single}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
      <div ref={panelWrapRef} className={styles.panelWrap}>
        <div ref={panelRef} className={styles.panel} aria-live="polite">
          {artwork && (
            <>
              <h2 className={styles.title}>{artwork.koTitle}</h2>
              <p className={styles.original}>{artwork.title}</p>
              <p className={styles.meta}>
                <span>
                  {artwork.koArtist} · {artwork.date}
                </span>
                <span>{artwork.medium}</span>
                <span>{artwork.museumKo}</span>
              </p>
              <p className={styles.description}>{artwork.description}</p>
              <p className={styles.foot}>
                {artwork.sourceLabel}
                <br />
                {GESTURE_HINT}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
