import Link from "next/link";
import { HandGlyph } from "@/components/archive/HandGlyph";
import styles from "@/components/archive/archive.module.css";
import { defineText, localePath, type Locale } from "@/lib/i18n";

export const NOT_FOUND_TEXT = defineText({
  ko: {
    title: "열 수 없는 실험입니다",
    body: "주소가 잘못됐거나 아직 준비 중인 실험입니다. Archive에서 지금 해 볼 수 있는 실험을 고르세요.",
    back: "Archive로 가기",
  },
  en: {
    title: "This experiment can't be opened",
    body: "The address is wrong or the experiment isn't ready yet. Pick one you can try now from the Archive.",
    back: "Go to the Archive",
  },
});

export function NotFoundPage({ locale }: { locale: Locale }) {
  const t = NOT_FOUND_TEXT[locale];
  return (
    <main className={styles.page}>
      <section className={styles.missing}>
        <HandGlyph glyph={{ pose: "open", rotate: -12 }} className={styles.missingGlyph} />
        <h1 className={styles.missingTitle}>{t.title}</h1>
        <p className={styles.missingText}>{t.body}</p>
        <Link href={localePath(locale, "/")} className={styles.missingLink}>
          {t.back}
        </Link>
      </section>
    </main>
  );
}
