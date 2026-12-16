import { ArchiveIndex } from "@/components/archive/ArchiveIndex";
import { HeroHand } from "@/components/archive/HeroHand";
import styles from "@/components/archive/archive.module.css";
import { listExperiments } from "@/lib/archive/experiments";
import { defineText, type Locale } from "@/lib/i18n";
import { LocaleHint, LocaleSwitch } from "./LocaleSwitch";

const TEXT = defineText({
  ko: {
    lede: "웹캠 앞에서 손을 움직여 화면을 다루는 방법을 하나씩 실험하고, 그 결과를 이곳에 보관합니다. 게임은 바로 해 볼 수 있고, 체험은 점수 없이 손으로 만들고 둘러보며, 연구에는 측정 방법과 판정 기준을 함께 남깁니다.",
    privacy: "카메라 영상은 브라우저 안에서만 처리되고 어디로도 보내지 않습니다.",
    footer: "최신 크롬, 엣지, 사파리에서 동작합니다. 카메라가 있는 기기에서 열어 주세요.",
  },
  en: {
    lede: "Experiments in controlling the screen by moving your hands in front of a webcam, kept here one by one. The games are ready to play, the experiences let you make and explore by hand with no score, and the research keeps its measuring methods and decision rules alongside.",
    privacy: "The camera feed is processed only inside your browser and is never sent anywhere.",
    footer: "Works in the latest Chrome, Edge and Safari. Open it on a device with a camera.",
  },
});

/** 첫 화면: 소개와 Archive 목록 */
export function HomePage({ locale }: { locale: Locale }) {
  const t = TEXT[locale];
  return (
    <main className={styles.page}>
      <LocaleSwitch />
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.title}>Gesture Lab</h1>
          <p className={styles.lede}>{t.lede}</p>
          <p className={styles.note}>{t.privacy}</p>
        </div>
        <HeroHand />
      </section>

      <ArchiveIndex experiments={listExperiments(locale)} locale={locale} />

      <footer className={styles.footer}>{t.footer}</footer>
      <LocaleHint />
    </main>
  );
}
