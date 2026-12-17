"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { defineText, isLocale, LOCALE_NAME, LOCALES, localePath, stripLocale, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./site.module.css";

/**
 * 같은 페이지의 다른 언어로 가는 링크.
 * 언어마다 루트 레이아웃이 달라 Link 로 옮겨도 페이지 전체를 다시 받으므로 그냥 <a> 를 쓴다.
 */
export function LocaleSwitch({ className }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const base = stripLocale(pathname ?? "/");
  const others = LOCALES.filter((l) => l !== locale);
  return (
    <nav className={`${styles.switch} ${className ?? ""}`} aria-label={SWITCH_TEXT[locale].label}>
      {others.map((l) => (
        <a key={l} href={localePath(l, base)} hrefLang={l} lang={l} className={styles.switchLink}>
          {LOCALE_NAME[l]}
        </a>
      ))}
    </nav>
  );
}

const SWITCH_TEXT = defineText({
  ko: { label: "언어" },
  en: { label: "Language" },
});

const HINT_TEXT = defineText({
  ko: { go: "이 페이지는 한국어로도 볼 수 있어요 →", close: "닫기" },
  en: { go: "This page is available in English →", close: "Dismiss" },
});

/** 브라우저가 고른 언어가 지금 페이지 언어가 아니고 그 언어 페이지가 있으면, 한 번 알린다 */
export function LocaleHint() {
  const locale = useLocale();
  const pathname = usePathname();
  const [suggest, setSuggest] = useState<Locale | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(HINT_KEY)) return;
    } catch {
      // 저장소를 못 쓰면 매번 보여 준다
    }
    // 브라우저 언어 목록에서 사이트가 가진 첫 언어. 브라우저 언어는 렌더 뒤에야 알 수 있다
    const preferred = (navigator.languages ?? [navigator.language])
      .map((l) => l?.toLowerCase().split("-")[0])
      .find((l): l is Locale => isLocale(l));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (preferred && preferred !== locale) setSuggest(preferred);
  }, [locale]);

  if (!suggest) return null;
  const t = HINT_TEXT[suggest];
  const dismiss = () => {
    setSuggest(null);
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {}
  };
  return (
    <div className={styles.hint} lang={suggest} role="note">
      <a href={localePath(suggest, stripLocale(pathname ?? "/"))} hrefLang={suggest} className={styles.hintLink} onClick={dismiss}>
        {t.go}
      </a>
      <button type="button" className={styles.hintClose} onClick={dismiss} aria-label={t.close}>
        ×
      </button>
    </div>
  );
}

const HINT_KEY = "gesture-lab:locale-hint-dismissed";
