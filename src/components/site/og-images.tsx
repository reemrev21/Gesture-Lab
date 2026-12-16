import { ImageResponse } from "next/og";
import { getExperiment, KIND_LABEL, listExperiments, liveExperiments, type ExperimentKind } from "@/lib/archive/experiments";
import { defineText, type Locale } from "@/lib/i18n";
import { firstSentence, handGlyphAspect, handGlyphSrc, OG_COLORS, OG_SIZE, OgFrame, ogFonts } from "@/lib/og";

/**
 * 링크 미리보기 이미지. 언어마다 있는 opengraph-image.tsx 가 locale 만 넘겨 부른다.
 * 여기 한글이 바뀌면 scripts/build-og-fonts.py 를 다시 돌린다.
 */

export const OG_TEXT = defineText({
  ko: {
    homeAlt: "Gesture Lab — 웹캠 손짓만으로 다루는 게임·체험·연구",
    experimentAlt: "Gesture Lab 실험",
    tagline: "마우스 없이, 웹캠 앞의 손짓만으로",
    kind: { game: "게임", experience: "체험", research: "연구" } as Record<ExperimentKind, string>,
  },
  en: {
    homeAlt: "Gesture Lab — games, experiences and research controlled by webcam hand gestures",
    experimentAlt: "A Gesture Lab experiment",
    tagline: "No mouse. Just your hands.",
    kind: { game: "games", experience: "experiences", research: "research" },
  },
});

const HOME_HAND = { pose: "open", rotate: -10 } as const;
const HOME_HAND_H = 400;

/** 첫 화면(Archive): 사이트 이름과 실험 수, 편 손 뼈대 */
export async function homeOgImage(locale: Locale) {
  const t = OG_TEXT[locale];
  const count = (kind: ExperimentKind) => liveExperiments.filter((e) => e.kind === kind).length;
  const kinds: ExperimentKind[] = ["game", "experience", "research"];
  const tally =
    locale === "ko"
      ? kinds.map((k) => `${t.kind[k]} ${count(k)}`).join(" · ")
      : kinds.map((k) => `${count(k)} ${t.kind[k]}`).join(" · ");

  return new ImageResponse(
    (
      <OgFrame eyebrow={`ARCHIVE · ${listExperiments(locale).length}`} locale={locale}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 680 }}>
            <div style={{ fontFamily: "Hahmlet", fontSize: 120, lineHeight: 1.05, letterSpacing: -2 }}>Gesture Lab</div>
            <div style={{ marginTop: 28, fontSize: 38, lineHeight: 1.45, color: OG_COLORS.line }}>{t.tagline}</div>
            <div style={{ fontSize: 38, lineHeight: 1.45, color: OG_COLORS.muted }}>{tally}</div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- satori 가 그리는 그림이라 next/image 를 쓸 수 없다 */}
          <img src={handGlyphSrc(HOME_HAND)} width={HOME_HAND_H * handGlyphAspect(HOME_HAND)} height={HOME_HAND_H} alt="" />
        </div>
      </OgFrame>
    ),
    { ...OG_SIZE, fonts: await ogFonts() },
  );
}

/** 실험: 번호·분류, 제목, 요약 첫 문장, 실험의 손 뼈대 */
export async function experimentOgImage(slug: string, locale: Locale) {
  const experiment = getExperiment(slug, locale);
  const fonts = await ogFonts();

  if (!experiment) {
    return new ImageResponse(
      (
        <OgFrame eyebrow="ARCHIVE" locale={locale}>
          <div style={{ display: "flex", alignItems: "center", fontFamily: "Hahmlet", fontSize: 120 }}>Gesture Lab</div>
        </OgFrame>
      ),
      { ...OG_SIZE, fonts },
    );
  }

  const glyph = experiment.glyph;
  // 두 손 그림은 가로로 길어서 조금 낮게 그린다
  const handH = glyph.pair ? 300 : 400;
  // 영어 제목은 한글보다 훨씬 길어서 글자를 줄인다
  const titleSize = experiment.title.length > 14 ? 76 : experiment.title.length > 9 ? 88 : 104;

  return new ImageResponse(
    (
      <OgFrame eyebrow={`NO. ${experiment.no} · ${KIND_LABEL[experiment.kind].toUpperCase()}`} locale={locale}>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ fontFamily: "Hahmlet", fontSize: titleSize, lineHeight: 1.1, letterSpacing: -2 }}>{experiment.title}</div>
            <div
              style={{
                marginTop: 28,
                fontSize: 32,
                lineHeight: 1.5,
                color: OG_COLORS.muted,
                display: "block",
                lineClamp: 3,
              }}
            >
              {firstSentence(experiment.summary)}
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element -- satori 가 그리는 그림이라 next/image 를 쓸 수 없다 */}
          <img src={handGlyphSrc(glyph)} width={handH * handGlyphAspect(glyph)} height={handH} alt="" />
        </div>
      </OgFrame>
    ),
    { ...OG_SIZE, fonts },
  );
}
