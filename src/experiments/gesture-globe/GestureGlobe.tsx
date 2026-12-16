"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { HandGlyph } from "@/components/archive/HandGlyph";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import type { PoseName } from "@/lib/archive/poses";
import { useStatus } from "@/lib/status-store";
import { parseBorders } from "./borders";
import { countryByCode, POPULATION_YEAR } from "./countries";
import { flagEmoji, supportsFlagEmoji } from "./flag";
import { formatPopulation, religionLabel } from "./format";
import {
  closeCard,
  createSim,
  createUi,
  DEBUG_ROWS,
  GlobeScene,
  resetView,
  type GuideAction,
  type Sim,
  type Ui,
} from "./GlobeScene";
import styles from "./gesture-globe.module.css";

type TextureState = "loading" | "ready" | "error";

/** 왼쪽 사용법 카드. 지금 판정된 손 모양의 줄이 밝아진다 */
const GUIDE: { action: GuideAction; pose: PoseName; text: string }[] = [
  { action: "rotate", pose: "open", text: "편 손으로 쓸어 돌리기" },
  { action: "zoom", pose: "pinch", text: "엄지·검지를 벌려 확대" },
  { action: "point", pose: "point", text: "검지로 멈추거나 찔러 고르기" },
];

const STATUS_TEXT: Record<Exclude<TextureState, "ready">, string> = {
  loading: "지구본을 불러오는 중",
  error: "지구본 데이터를 불러오지 못했어요",
};

const noSubscribe = () => () => {};

/** 손짓 지구본: 편 손으로 돌리고, 엄지·검지로 확대하고, 검지로 나라를 찍어 정보 카드를 본다 */
export default function GestureGlobe() {
  const showDebug = useStatus((s) => s.showDebug);
  // 국기 이모지를 글자("KR")로 그리는 브라우저에서는 국기를 빼고 이름만 보인다. 서버 렌더에서는 빼 둔다
  const showFlag = useSyncExternalStore(noSubscribe, supportsFlagEmoji, () => false);
  const [selected, setSelected] = useState<string | null>(null);
  const [guideHidden, setGuideHidden] = useState(false);
  const [textureState, setTextureState] = useState<TextureState>("loading");
  // 렌더마다 Orbit·손 읽기를 새로 만들지 않도록 처음 한 번만 (ref 모양 객체)
  const [simRef] = useState<RefObject<Sim>>(() => ({ current: createSim() }));
  const [uiRef] = useState<RefObject<Ui>>(() => ({ current: createUi() }));

  // 국경(borders.json)과 위성 사진이 둘 다 준비되면 ready
  const onTexture = useCallback((ok: boolean) => {
    const sim = simRef.current;
    if (!ok) {
      setTextureState("error");
      return;
    }
    sim.textureReady = true;
    if (sim.borders) setTextureState("ready");
  }, [simRef]);

  useEffect(() => {
    const sim = simRef.current;
    let alive = true;
    fetch("/globe/borders.json")
      .then((r) => {
        if (!r.ok) throw new Error(`borders.json ${r.status}`);
        return r.json() as Promise<unknown>;
      })
      .then((json) => {
        if (!alive) return;
        sim.borders = parseBorders(json);
        if (sim.textureReady) setTextureState("ready");
      })
      .catch(() => {
        if (alive) setTextureState("error");
      });
    return () => {
      alive = false;
    };
  }, [simRef]);

  useEffect(() => {
    const sim = simRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "r") resetView(sim, setSelected);
      else if (key === "escape") closeCard(sim, setSelected);
      else if (key === "h") setGuideHidden((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [simRef]);

  const country = selected ? countryByCode(selected) : undefined;

  return (
    <div className={styles.root}>
      <GlobeScene
        simRef={simRef}
        uiRef={uiRef}
        ready={textureState === "ready"}
        setSelected={setSelected}
        onTexture={onTexture}
      />

      {textureState !== "ready" && (
        <p className={styles.status} data-state={textureState} aria-live="polite">
          {STATUS_TEXT[textureState]}
        </p>
      )}

      {/* 커서: 편 손은 손바닥 고리, 핀치는 엄지·검지를 잇는 선, 가리키기는 손끝 점과 머무르기 고리 */}
      <div
        ref={(el) => {
          uiRef.current.palm = el;
        }}
        className={styles.palm}
        aria-hidden="true"
      />
      <div
        ref={(el) => {
          uiRef.current.pinch = el;
        }}
        className={styles.pinch}
        aria-hidden="true"
      />
      <div
        ref={(el) => {
          uiRef.current.point = el;
        }}
        className={styles.point}
        aria-hidden="true"
      >
        <span className={styles.dwell} />
        <span className={styles.dot} />
      </div>
      <p
        ref={(el) => {
          uiRef.current.label = el;
        }}
        className={styles.label}
        aria-hidden="true"
      />

      {guideHidden ? (
        <button type="button" className={styles.guideButton} onClick={() => setGuideHidden(false)}>
          <kbd>H</kbd>사용법
        </button>
      ) : (
        <section className={styles.guide} aria-label="사용법">
          <ul className={styles.guideSteps}>
            {GUIDE.map((g) => (
              <li
                key={g.action}
                ref={(el) => {
                  uiRef.current.guide[g.action] = el;
                }}
                className={styles.guideStep}
              >
                <HandGlyph glyph={{ pose: g.pose }} className={styles.guideGlyph} />
                <span>{g.text}</span>
              </li>
            ))}
          </ul>
          <p className={styles.guideKeys}>
            <span>
              <kbd>R</kbd>처음 시점
            </span>
            <span>
              <kbd>Esc</kbd>카드 닫기
            </span>
            <span>
              <kbd>H</kbd>사용법 숨기기
            </span>
          </p>
        </section>
      )}

      {country && (
        <section className={styles.card} aria-label="나라 정보" aria-live="polite">
          <h2 className={styles.cardTitle}>
            {showFlag && flagEmoji(country.code) && (
              <span className={styles.flag} aria-hidden="true">
                {flagEmoji(country.code)}
              </span>
            )}
            {country.name}
          </h2>
          <dl className={styles.facts}>
            <dt>수도</dt>
            <dd>{country.capital}</dd>
            <dt>인구</dt>
            <dd>{formatPopulation(country.population)}</dd>
            <dt>국교</dt>
            <dd>{religionLabel(country.religion)}</dd>
            <dt>랜드마크</dt>
            <dd>{country.landmark.name}</dd>
          </dl>
          <p className={styles.notes}>
            <span>인구: {POPULATION_YEAR}년 추정치</span>
            <span>정보는 직접 정리한 것이라 틀린 내용이 있을 수 있어요.</span>
          </p>
        </section>
      )}

      {showDebug && (
        <section className={styles.debug} aria-label="지구본 수치">
          {DEBUG_ROWS.map((row) => (
            <p key={row.key} className={styles.debugRow}>
              <span>{row.label}</span>
              <span
                ref={(el) => {
                  uiRef.current.debug[row.key] = el;
                }}
              >
                -
              </span>
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
