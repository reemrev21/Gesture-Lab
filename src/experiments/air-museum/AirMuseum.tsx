"use client";

import { useEffect, useRef, useState } from "react";
import { HandGlyph } from "@/components/archive/HandGlyph";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import type { ExperimentGlyph } from "@/lib/archive/experiments";
import { frame } from "@/lib/frame";
import { defineText } from "@/lib/i18n";
import { useLocale, useText } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import { ARTIFACTS, creditLine, DESCRIPTION_NOTE, GRADE_LABEL, localizeArtifact } from "./artifacts";
import type { ControlOutput } from "./controls";
import type { Scene } from "./flow";
import { createMuseumSim, MuseumScene, type MuseumUiRefs } from "./MuseumScene";
import { quatFromEulerDeg } from "./trackball";
import styles from "./air-museum.module.css";

type Action = ControlOutput["action"];
type GuideKey = "back" | "pick" | "rotate" | "zoom" | "look";
type GuideLine = { key: GuideKey; action: Action; glyph: ExperimentGlyph };

/** 왼쪽 아래 사용법 카드. 지금 하고 있는 손짓의 줄이 밝아진다 */
const BACK_LINE: GuideLine = { key: "back", action: "back", glyph: { pose: "pinch", pair: true } };
const PICK_LINE: GuideLine = { key: "pick", action: "pick", glyph: { pose: "pinch" } };
const GUIDE_VIEW: GuideLine[] = [
  { key: "rotate", action: "rotate", glyph: { pose: "pinch" } },
  { key: "zoom", action: "zoom", glyph: { pose: "pinch", pair: true } },
  BACK_LINE,
];
const GUIDE_DOME: GuideLine[] = [
  PICK_LINE,
  { key: "look", action: "look", glyph: { pose: "pinch" } },
  BACK_LINE,
];
const GUIDE_PICK: GuideLine[] = [PICK_LINE, BACK_LINE];

const TEXT = defineText({
  ko: {
    guide: {
      back: "두 손으로 집어 오므려 돌아가기",
      pick: "짧게 집었다 놓아 고르기",
      rotate: "집어서 끌어 돌리기",
      zoom: "두 손으로 집어 벌려 확대",
      look: "집어서 좌우로 끌어 둘러보기",
    },
    howTo: "사용법",
    back: "물러나기",
    entrance: "입구로",
    resetPose: "자세 초기화",
    hideHowTo: "사용법 숨기기",
    cardLabel: "유물 정보",
    artist: "작가",
    era: "시대·문화",
    material: "재질",
    holder: "소장처",
    description: "설명",
    loadingHi: "고해상도 불러오는 중…",
    debugLabel: "손 인식 수치",
  },
  en: {
    guide: {
      back: "Pinch with both hands and squeeze in to go back",
      pick: "Pinch and let go quickly to choose",
      rotate: "Pinch and drag to rotate",
      zoom: "Pinch with both hands and spread to zoom",
      look: "Pinch and drag sideways to look around",
    },
    howTo: "How to",
    back: "Back",
    entrance: "Entrance",
    resetPose: "Reset view",
    hideHowTo: "Hide guide",
    cardLabel: "Artifact info",
    artist: "Artist",
    era: "Period / culture",
    material: "Material",
    holder: "Collection",
    description: "About",
    loadingHi: "Loading high resolution…",
    debugLabel: "Hand tracking readings",
  },
});

/** 허공 박물관: 문·진열대를 짧게 집어 골라 들어가고, 집어 끌어 유물을 돌리고, 두 손으로 오므려 물러난다 */
export default function AirMuseum() {
  const locale = useLocale();
  const t = useText(TEXT);
  const showDebug = useStatus((s) => s.showDebug);
  const [scene, setScene] = useState<Scene>({ kind: "entrance" });
  const [guideHidden, setGuideHidden] = useState(false);
  const [action, setAction] = useState<Action>(null);
  // 감상용(고해상도) 모델을 받은 유물들. 지금 감상 중인 것이 여기 없으면 "불러오는 중"
  const [hiLoaded, setHiLoaded] = useState<ReadonlySet<number>>(() => new Set());

  // 렌더마다 새로 만들지 않도록 처음 한 번만
  const [sim] = useState(() => createMuseumSim((s) => setScene(s), locale));
  const cursorL = useRef<HTMLDivElement>(null);
  const cursorR = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const debug = useRef<HTMLDivElement>(null);
  const fade = useRef<HTMLDivElement>(null);
  const [ui] = useState<MuseumUiRefs>(() => ({
    cursors: { Left: cursorL, Right: cursorR },
    label,
    debug,
    fade,
    locale,
    onAction: (a) => setAction(a),
    onHiLoaded: (artifact) => setHiLoaded((prev) => (prev.has(artifact) ? prev : new Set(prev).add(artifact))),
  }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      const t = frame.frameTimeS;
      if (key === "escape") sim.flow.back(t, "key");
      else if (key === "m") sim.flow.toEntrance(t);
      else if (key === "r") {
        const s = sim.flow.scene;
        if (s.kind === "view") sim.ball.reset(quatFromEulerDeg(ARTIFACTS[s.artifact].initialRotationDeg));
      } else if (key === "h") setGuideHidden((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sim]);

  const viewing = scene.kind === "view" ? localizeArtifact(ARTIFACTS[scene.artifact], locale) : null;
  const hiLoading = scene.kind === "view" && !hiLoaded.has(scene.artifact);
  const guide = scene.kind === "view" ? GUIDE_VIEW : scene.kind === "hall" && scene.space === "dome" ? GUIDE_DOME : GUIDE_PICK;

  return (
    <div className={styles.root}>
      <MuseumScene sim={sim} ui={ui} scene={scene} />

      {/* 회랑 끝에서 처음으로 돌아올 때 잠깐 하얗게 덮는 막 (투명도는 장면이 정한다) */}
      <div ref={fade} className={styles.fade} aria-hidden="true" />

      {/* 손별 커서: 엄지·검지 사이. 편 손은 빈 고리, 집으면 채워진다 */}
      <div ref={cursorL} className={styles.cursor} data-state="hidden" aria-hidden="true" />
      <div ref={cursorR} className={styles.cursor} data-state="hidden" aria-hidden="true" />
      <div ref={label} className={styles.label} aria-hidden="true" />

      {guideHidden ? (
        <button type="button" className={styles.guideButton} onClick={() => setGuideHidden(false)}>
          <kbd>H</kbd>{t.howTo}
        </button>
      ) : (
        <section className={styles.guide} aria-label={t.howTo}>
          <ul className={styles.guideSteps}>
            {guide.map((g) => (
              <li key={g.key} className={styles.guideStep} data-active={g.action === action ? "" : undefined}>
                <HandGlyph glyph={g.glyph} className={styles.guideGlyph} />
                <span>{t.guide[g.key]}</span>
              </li>
            ))}
          </ul>
          <p className={styles.guideKeys}>
            <span>
              <kbd>Esc</kbd>{t.back}
            </span>
            <span>
              <kbd>M</kbd>{t.entrance}
            </span>
            {scene.kind === "view" && (
              <span>
                <kbd>R</kbd>{t.resetPose}
              </span>
            )}
            <span>
              <kbd>H</kbd>{t.hideHowTo}
            </span>
          </p>
        </section>
      )}

      {viewing && (
        <section className={styles.card} aria-label={t.cardLabel} aria-live="polite">
          <h2 className={styles.cardTitle}>
            <span>{viewing.name}</span>
            {viewing.korean && viewing.grade && <span className={styles.badge}>{GRADE_LABEL[locale][viewing.grade]}</span>}
          </h2>
          <dl className={styles.facts}>
            <dt>{t.artist}</dt>
            <dd>{viewing.artist}</dd>
            <dt>{t.era}</dt>
            <dd>{viewing.era}</dd>
            <dt>{t.material}</dt>
            <dd>{viewing.material}</dd>
            <dt>{t.holder}</dt>
            <dd>{viewing.holder}</dd>
            <dt>{t.description}</dt>
            <dd>{viewing.description}</dd>
          </dl>
          <p className={styles.credit}>
            <a href={viewing.source.url} target="_blank" rel="noreferrer">
              {creditLine(viewing, locale)}
            </a>
          </p>
          <p className={styles.note}>{DESCRIPTION_NOTE[locale]}</p>
          {hiLoading && (
            <p className={styles.loading} aria-live="polite">
              {t.loadingHi}
            </p>
          )}
        </section>
      )}

      {showDebug && <div ref={debug} className={styles.debug} aria-label={t.debugLabel} />}
    </div>
  );
}
