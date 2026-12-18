"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LOCALE, localePath, type Locale, type Localized } from "./index";

const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

/** 루트 레이아웃이 감싼다. 그 아래 클라이언트 컴포넌트는 useLocale·useText 로 언어를 읽는다 */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(LocaleContext);
}

/** defineText 로 만든 문구 묶음에서 지금 언어 것을 고른다 */
export function useText<T>(text: Localized<T>): T {
  return text[useContext(LocaleContext)];
}

/** 언어와 상관없는 경로("/lab/x") → 지금 언어의 주소 */
export function useLocalePath(): (path: string) => string {
  const locale = useContext(LocaleContext);
  return (path) => localePath(locale, path);
}
