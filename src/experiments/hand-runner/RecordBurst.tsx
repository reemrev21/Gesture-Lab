import type { CSSProperties } from "react";
import styles from "./hand-runner.module.css";

const SPARKS = 22;

/** 금빛 조각이 날아가는 방향·거리·늦춤. 렌더마다 같아야 하므로 난수 대신 번호에서 만든다 */
const sparks = Array.from({ length: SPARKS }, (_, i) => {
  const angle = (i / SPARKS) * Math.PI * 2 + ((i * 37) % 11) * 0.05;
  const radius = 80 + ((i * 53) % 70);
  return {
    "--dx": `${Math.round(Math.cos(angle) * radius)}px`,
    "--dy": `${Math.round(Math.sin(angle) * radius * 0.7)}px`,
    "--delay": `${((i * 29) % 9) * 0.02}s`,
    "--size": `${5 + ((i * 17) % 5)}px`,
  } as CSSProperties;
});

/**
 * 기록 경신 축하: 금빛 조각과 문구.
 * at="run" 은 화면 위쪽에 1.5초쯤 떴다 사라지고(트랙 가운데를 가리지 않는다), at="result" 는 결과 화면에 문구가 남는다.
 * prefers-reduced-motion 이면 조각 없이 문구만 (CSS).
 */
export function RecordBurst({ label, at }: { label: string; at: "run" | "result" }) {
  return (
    <div className={styles.burst} data-at={at} role="status">
      <p>{label}</p>
      {sparks.map((style, i) => (
        <span key={i} className={styles.spark} style={style} aria-hidden="true" />
      ))}
    </div>
  );
}
