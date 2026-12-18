import { Analytics } from "@vercel/analytics/next";
import type { ReactNode } from "react";
import "@/app/globals.css";
import type { Locale } from "@/lib/i18n";
import { LocaleProvider } from "@/lib/i18n/react";
import { fontVariables } from "./fonts";

/** 언어마다 따로 있는 루트 레이아웃(ko/layout.tsx, en/layout.tsx)이 함께 쓰는 문서 틀 */
export function RootDocument({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <html lang={locale} className={fontVariables}>
      <body>
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
        {/* Vercel Web Analytics: 배포 환경에서만 방문을 보낸다(로컬 개발 중엔 디버그 로그만) */}
        <Analytics />
      </body>
    </html>
  );
}
