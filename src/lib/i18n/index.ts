/**
 * 다국어 공통. 언어마다 주소 접두사가 있다 (/ko/lab/air-draw, /en/lab/air-draw).
 * "/" 는 ENTRY_LOCALE(영어)로, 접두사 없는 옛 한국어 주소(/lab/...)는 /ko 로 보낸다 (next.config.ts redirects).
 *
 * 문구는 쓰는 곳 가까이에 언어별로 둔다:
 *   const TEXT = defineText({ ko: { start: "시작" }, en: { start: "Start" } });
 *   const t = useText(TEXT);            // 클라이언트 컴포넌트 (src/lib/i18n/react.tsx)
 *   const t = TEXT[locale];             // 서버 컴포넌트·순수 함수 (locale 을 인자로 받는다)
 * defineText 는 en 이 ko 와 같은 모양(같은 키, 같은 함수 꼴)인지 타입으로 확인한다.
 */

export const LOCALES = ["ko", "en"] as const;
export type Locale = (typeof LOCALES)[number];
/** 문구의 원본 언어. 언어를 모를 때(인자를 안 줬을 때 등) 쓴다 */
export const DEFAULT_LOCALE: Locale = "ko";
/** "/" 로 들어온 방문자를 보내는 언어. hreflang x-default 도 이 언어다 */
export const ENTRY_LOCALE: Locale = "en";

export type Localized<T> = Record<Locale, T>;

export function defineText<T>(text: { ko: T; en: NoInfer<T> }): Localized<T> {
  return text;
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** 언어와 상관없는 사이트 안 경로(항상 "/" 로 시작)를 그 언어의 주소로 바꾼다 ("/lab/x" → "/en/lab/x") */
export function localePath(locale: Locale, path: string): string {
  return path === "/" ? `/${locale}` : `/${locale}${path}`;
}

/** 주소에서 언어 접두사를 뗀다 ("/en/lab/x" → "/lab/x", "/ko" → "/"). 접두사가 없으면 그대로 */
export function stripLocale(pathname: string): string {
  for (const locale of LOCALES) {
    if (pathname === `/${locale}`) return "/";
    if (pathname.startsWith(`/${locale}/`)) return pathname.slice(locale.length + 1);
  }
  return pathname;
}

/** 주소의 언어 접두사. 없으면 null */
export function localeFromPath(pathname: string): Locale | null {
  return LOCALES.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`)) ?? null;
}

/** toLocaleString·Intl 에 넘길 지역 */
export const INTL_LOCALE: Localized<string> = { ko: "ko-KR", en: "en-US" };
/** og:locale */
export const OG_LOCALE: Localized<string> = { ko: "ko_KR", en: "en_US" };
/** 언어 바꾸기 링크에 쓰는, 그 언어로 쓴 언어 이름 */
export const LOCALE_NAME: Localized<string> = { ko: "한국어", en: "English" };

/** metadata.alternates: 같은 페이지의 언어별 주소 (hreflang) */
export function languageAlternates(path: string, locale: Locale) {
  return {
    canonical: localePath(locale, path),
    languages: {
      ...Object.fromEntries(LOCALES.map((l) => [l, localePath(l, path)])),
      "x-default": localePath(ENTRY_LOCALE, path),
    },
  };
}
