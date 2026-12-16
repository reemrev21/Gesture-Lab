import type { Metadata } from "next";
import Link from "next/link";
import { HandGlyph } from "@/components/archive/HandGlyph";
import styles from "@/components/archive/archive.module.css";
import { NOT_FOUND_TEXT } from "@/components/site/NotFoundPage";
import { fontVariables } from "@/components/site/fonts";
import "./globals.css";

// 언어마다 루트 레이아웃이 따로 있어서, 어느 경로에도 맞지 않는 주소는 이 페이지가 받는다.
// 어느 언어로 왔는지 모르므로 두 언어를 함께 보여 준다.

export const metadata: Metadata = {
  title: "404 | Gesture Lab",
  robots: { index: false },
};

export default function GlobalNotFound() {
  const { ko, en } = NOT_FOUND_TEXT;
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <main className={styles.page}>
          <section className={styles.missing}>
            <HandGlyph glyph={{ pose: "open", rotate: -12 }} className={styles.missingGlyph} />
            <h1 className={styles.missingTitle}>{en.title}</h1>
            <p className={styles.missingText}>{en.body}</p>
            <Link href="/en" className={styles.missingLink}>
              {en.back}
            </Link>
            <p className={styles.missingText} lang="ko" style={{ marginTop: 40 }}>
              {ko.title}. {ko.body}
            </p>
            <Link href="/ko" className={styles.missingLink} lang="ko" hrefLang="ko">
              {ko.back}
            </Link>
          </section>
        </main>
      </body>
    </html>
  );
}
