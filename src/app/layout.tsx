import type { Metadata } from "next";
import { Hahmlet, IBM_Plex_Sans_KR } from "next/font/google";
import { SITE_HOST } from "@/lib/site";
import "./globals.css";

// 한글 글리프는 subsets 목록에 없어서 preload 를 끄고, CSS 의 unicode-range 로 필요한 조각만 받는다.
const hahmlet = Hahmlet({
  variable: "--font-hahmlet",
  preload: false,
  display: "swap",
});

const plexKr = IBM_Plex_Sans_KR({
  variable: "--font-plex-kr",
  weight: ["400", "500", "600"],
  preload: false,
  display: "swap",
});

const DESCRIPTION = "웹캠 손짓으로 화면을 다루는 게임·체험·연구를 모아 둔 실험실";

export const metadata: Metadata = {
  // OG 이미지 같은 상대 주소를 절대 주소로 바꿀 기준. 미리보기(preview) 배포도 production 주소의 이미지를 가리킨다
  metadataBase: new URL(`https://${SITE_HOST}`),
  title: { default: "Gesture Lab", template: "%s | Gesture Lab" },
  description: DESCRIPTION,
  openGraph: {
    siteName: "Gesture Lab",
    locale: "ko_KR",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${hahmlet.variable} ${plexKr.variable}`}>
      <body>{children}</body>
    </html>
  );
}
