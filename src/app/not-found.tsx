import Link from "next/link";
import { HandGlyph } from "@/components/archive/HandGlyph";
import styles from "@/components/archive/archive.module.css";

export default function NotFound() {
  return (
    <main className={styles.page}>
      <section className={styles.missing}>
        <HandGlyph glyph={{ pose: "open", rotate: -12 }} className={styles.missingGlyph} />
        <h1 className={styles.missingTitle}>열 수 없는 실험입니다</h1>
        <p className={styles.missingText}>
          주소가 잘못됐거나 아직 준비 중인 실험입니다. Archive에서 지금 해 볼 수 있는 실험을 고르세요.
        </p>
        <Link href="/" className={styles.missingLink}>
          Archive로 가기
        </Link>
      </section>
    </main>
  );
}
