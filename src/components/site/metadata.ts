import type { Metadata } from "next";
import { defineText, languageAlternates, OG_LOCALE, type Locale } from "@/lib/i18n";
import { SITE_HOST } from "@/lib/site";

const TEXT = defineText({
  ko: { description: "웹캠 손짓으로 화면을 다루는 게임·체험·연구를 모아 둔 실험실" },
  en: { description: "A lab of games, experiences and research you control with hand gestures in front of your webcam" },
});

/** 루트 레이아웃의 metadata. 페이지가 title·description·alternates 를 덮어쓴다 */
export function siteMetadata(locale: Locale): Metadata {
  return {
    // OG 이미지 같은 상대 주소를 절대 주소로 바꿀 기준. 미리보기(preview) 배포도 production 주소의 이미지를 가리킨다
    metadataBase: new URL(`https://${SITE_HOST}`),
    title: { default: "Gesture Lab", template: "%s | Gesture Lab" },
    description: TEXT[locale].description,
    alternates: languageAlternates("/", locale),
    openGraph: {
      siteName: "Gesture Lab",
      locale: OG_LOCALE[locale],
      alternateLocale: Object.entries(OG_LOCALE)
        .filter(([l]) => l !== locale)
        .map(([, v]) => v),
      type: "website",
    },
    twitter: { card: "summary_large_image" },
  };
}
