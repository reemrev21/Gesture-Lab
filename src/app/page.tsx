import { ArchiveIndex } from "@/components/archive/ArchiveIndex";
import { HeroHand } from "@/components/archive/HeroHand";
import styles from "@/components/archive/archive.module.css";
import { experiments } from "@/lib/archive/experiments";

export default function Page() {
  return (
    <main className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.title}>Gesture Lab</h1>
          <p className={styles.lede}>
            웹캠 앞에서 손을 움직여 화면을 다루는 방법을 하나씩 실험하고, 그 결과를 이곳에 보관합니다. 게임은 바로 해 볼 수
            있고, 체험은 점수 없이 손으로 만들고 둘러보며, 연구에는 측정 방법과 판정 기준을 함께 남깁니다.
          </p>
          <p className={styles.note}>카메라 영상은 브라우저 안에서만 처리되고 어디로도 보내지 않습니다.</p>
        </div>
        <HeroHand />
      </section>

      <ArchiveIndex experiments={experiments} />

      <footer className={styles.footer}>
        최신 크롬, 엣지, 사파리에서 동작합니다. 카메라가 있는 기기에서 열어 주세요.
      </footer>
    </main>
  );
}
