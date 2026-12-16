import { Hahmlet, IBM_Plex_Sans_KR } from "next/font/google";

// 한글 글리프는 subsets 목록에 없어서 preload 를 끄고, CSS 의 unicode-range 로 필요한 조각만 받는다.
export const hahmlet = Hahmlet({
  variable: "--font-hahmlet",
  preload: false,
  display: "swap",
});

export const plexKr = IBM_Plex_Sans_KR({
  variable: "--font-plex-kr",
  weight: ["400", "500", "600"],
  preload: false,
  display: "swap",
});

export const fontVariables = `${hahmlet.variable} ${plexKr.variable}`;
