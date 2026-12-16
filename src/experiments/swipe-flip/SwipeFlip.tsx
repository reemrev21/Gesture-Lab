"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HandGlyph } from "@/components/archive/HandGlyph";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { requestCardReset } from "@/lib/card-reset";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { emptyCardsFrame, type CardsFrame, type CountKey } from "@/lib/gesture/cards";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import { defineText } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import styles from "./swipe-flip.module.css";
import { DECK, SWIPE_STEP, consumeCounter, faceOf, frontAngle, localizeCard, stepIndex, type DeckCard } from "./deck";
import { COMMIT_DEG, START_DEG, countGroups, handState, hintFor, recordLine, stateLabel, type HandState } from "./labels";

const TEXT = defineText({
  ko: {
    hand: { Left: "왼손", Right: "오른손" } as Record<Hand, string>,
    gauges: (hand: string) => `${hand} 측정기`,
    tick: { accept: "인정 경계", flip: "뒤집기" },
    speed: "속도",
    tilt: "기울기",
    speedUnit: "속도 m/s",
    palm: "손바닥",
    backOfHand: "손등",
    reset: "처음으로",
    ruler: "손 속도 자",
    rulerTitle: "손 속도",
    rulerNote: "위 ▼ 넘김 · 아래 △ 무시",
  },
  en: {
    hand: { Left: "Left hand", Right: "Right hand" },
    gauges: (hand: string) => `${hand} gauges`,
    tick: { accept: "Threshold", flip: "Flip" },
    speed: "Speed",
    tilt: "Tilt",
    speedUnit: "Speed m/s",
    palm: "Palm",
    backOfHand: "Back",
    reset: "Start over",
    ruler: "Hand speed ruler",
    rulerTitle: "Hand speed",
    rulerNote: "▼ above: swiped · △ below: ignored",
  },
});

/** 판정 표시줄을 띄워 두는 시간 */
const LINE_HOLD_MS = 1500;
/** 카드 각도 지수 보간 속도 (k = 1 − exp(−dt × 14)) */
const ANGLE_RATE = 14;
/** 측정기 게이지 상한 */
const GAUGE_SPEED_MAX = 3;
const GAUGE_ANGLE_MAX = 180;
/** 아래 손 속도 자 상한 m/s */
const RULER_MAX = 4;

const SPEED_TICKS = [
  { value: config.cards.swipe.startSpeed, label: null, strong: false },
  { value: config.cards.swipe.minPeakSpeed, label: "accept", strong: true },
] as const;
const ANGLE_TICKS = [
  { value: START_DEG, label: null, strong: false },
  { value: COMMIT_DEG, label: "flip", strong: true },
] as const;

/** 칩이 화면 밖으로 나가지 않도록 손바닥 위치를 가둔다 (007 과 같은 여백) */
const CHIP_MARGIN_X = 96;
const CHIP_MIN_Y = 220;

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
/** 0~1 을 게이지 채움으로: 아래에서 위로 */
const fillClip = (ratio: number) => `inset(${((1 - clamp01(ratio)) * 100).toFixed(2)}% 0 0 0)`;
const rulerPct = (speed: number) => `${(clamp01(speed / RULER_MAX) * 100).toFixed(2)}%`;

/** 속도 자의 눈금 하나 = 쓸기 기록 하나 */
interface Tick {
  key: string;
  speed: number;
  accepted: boolean;
}

interface Summary {
  counts: Record<CountKey, number>;
  ticks: Tick[];
}

const emptySummary = (): Summary => ({ counts: emptyCardsFrame().counts, ticks: [] });

function summarize(c: CardsFrame): Summary {
  const ticks: Tick[] = [];
  c.records.forEach((r, i) => {
    if (r.kind === "stroke") ticks.push({ key: `${r.t}-${i}`, speed: r.peakSpeed, accepted: r.verdict === "swipe" });
  });
  return { counts: { ...c.counts }, ticks };
}

/** 넘겨서 날아가는 카드. 애니메이션이 끝나면 지운다 */
interface Flying {
  id: number;
  card: DeckCard;
  angle: number;
  dir: "left" | "right";
}

function CardFaces({ card: source }: { card: DeckCard }) {
  const card = localizeCard(source, useLocale());
  return (
    <>
      <div className={styles.front}>
        <HandGlyph glyph={card.glyph} className={styles.glyph} />
        <p className={styles.title}>{card.title}</p>
      </div>
      <div className={styles.back}>
        <p className={styles.backText}>{card.back}</p>
        <p className={styles.refs}>{card.refs}</p>
      </div>
    </>
  );
}

/** 006 쓸기와 뒤집기: 편 손을 쓸어 넘기고, 손바닥을 뒤집거나 집게를 놓아 뒤집는다. 넘기지 못한 움직임은 이유와 함께 기록한다 */
export default function SwipeFlip() {
  const [index, setIndex] = useState(0);
  const [flying, setFlying] = useState<Flying[]>([]);
  const [summary, setSummary] = useState<Summary>(emptySummary);
  const locale = useLocale();
  const t = TEXT[locale];
  const [hint, setHint] = useState(() => hintFor(emptyCardsFrame(), locale));

  /** 덱 상태는 rAF 가 읽고 쓰므로 ref 에 둔다. index 만 그리기 위해 state 로도 넘긴다 */
  const indexRef = useRef(0);
  const baseRef = useRef(0);
  const shownAngleRef = useRef(0);
  const flyIdRef = useRef(0);
  const lineAtRef = useRef(-Infinity);

  const cardRef = useRef<HTMLDivElement>(null);
  const faceRef = useRef<HTMLParagraphElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const markerRef = useRef<HTMLDivElement>(null);
  const anchorRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const chipStateRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const sideRefs = useRef<Record<Hand, HTMLElement | null>>({ Left: null, Right: null });
  const sideStateRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const facingRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const speedFillRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const angleFillRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const speedRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const angleRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });

  // 카드 각도·칩·게이지·판정 표시줄은 매 프레임 DOM 을 직접 고친다. 덱 번호·날아가는 카드·기록 요약·안내만 React 로 넘긴다
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let seenSwipes = frame.cards.swipes;
    let seenFlips = frame.cards.flips;
    let shownSeq = -1;
    let shownFace = "";
    let shownHint = "";
    let shownTransform = "";
    const everSeen: Record<Hand, boolean> = { Left: false, Right: false };
    const shownState: Record<Hand, HandState | null> = { Left: null, Right: null };
    const tt = TEXT[locale];

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      const c = frame.cards;
      const n = DECK.length;

      // 넘김: 지금 카드를 쓴 방향으로 날려 보내고, 새 카드는 앞면으로 바로 세운다
      const swipe = consumeCounter(seenSwipes, c.swipes);
      seenSwipes = swipe.seen;
      if (swipe.fire > 0 && c.lastSwipe) {
        const dir = c.lastSwipe.dir;
        const from = indexRef.current;
        let next = from;
        for (let i = 0; i < swipe.fire; i++) next = stepIndex(next, n, SWIPE_STEP[dir]);
        const id = ++flyIdRef.current;
        const angle = shownAngleRef.current;
        setFlying((list) => [...list, { id, card: DECK[from], angle, dir }]);
        indexRef.current = next;
        setIndex(next);
        baseRef.current = frontAngle(baseRef.current);
        shownAngleRef.current = baseRef.current;
      }

      // 뒤집기: 180° 를 쌓는다. 되감지 않고 돌던 방향으로 마저 돈다
      const flip = consumeCounter(seenFlips, c.flips);
      seenFlips = flip.seen;
      if (flip.fire > 0 && c.lastFlip) baseRef.current += 180 * c.lastFlip.dir * flip.fire;

      const target = baseRef.current + c.turn.angle;
      let shown = shownAngleRef.current;
      shown += (target - shown) * (1 - Math.exp(-dt * ANGLE_RATE));
      if (Math.abs(target - shown) < 0.05) shown = target;
      shownAngleRef.current = shown;
      const transform = `rotateY(${shown.toFixed(2)}deg)`;
      if (transform !== shownTransform) {
        shownTransform = transform;
        if (cardRef.current) cardRef.current.style.transform = transform;
      }
      const face = `${indexRef.current + 1} / ${n} · ${faceOf(shown, locale)}`;
      if (face !== shownFace) {
        shownFace = face;
        if (faceRef.current) faceRef.current.textContent = face;
      }

      // 새 기록: 판정 표시줄과 아래 요약. seq 가 줄면(초기화) 표시줄을 지운다
      if (c.seq !== shownSeq) {
        const line = lineRef.current;
        if (shownSeq >= 0 && c.seq > shownSeq && c.records.length > 0) {
          const { text, accepted } = recordLine(c.records[c.records.length - 1], locale);
          if (line) {
            line.textContent = text;
            line.toggleAttribute("data-accepted", accepted);
            line.toggleAttribute("data-visible", true);
          }
          lineAtRef.current = now;
        } else if (c.seq < shownSeq && line) {
          line.toggleAttribute("data-visible", false);
        }
        shownSeq = c.seq;
        setSummary(summarize(c));
      }
      if (now - lineAtRef.current > LINE_HOLD_MS) lineRef.current?.toggleAttribute("data-visible", false);

      const nextHint = hintFor(c, locale);
      if (nextHint !== shownHint) {
        shownHint = nextHint;
        setHint(nextHint);
      }

      const vw = window.innerWidth;
      let fastest: number | null = null;
      for (const hand of HANDS) {
        const h = c[hand];
        if (h.visible) {
          everSeen[hand] = true;
          fastest = Math.max(fastest ?? 0, h.speed);
        }
        const state = handState(h);

        const anchor = anchorRefs.current[hand];
        if (anchor) {
          const x = Math.min(Math.max(h.screen.x, CHIP_MARGIN_X), vw - CHIP_MARGIN_X);
          const y = Math.max(h.screen.y, CHIP_MIN_Y);
          anchor.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          anchor.toggleAttribute("data-visible", everSeen[hand]);
        }
        if (state !== shownState[hand]) {
          shownState[hand] = state;
          const label = stateLabel(state, locale);
          if (anchor) anchor.dataset.state = state;
          const chipState = chipStateRefs.current[hand];
          if (chipState) chipState.textContent = label;
          const sideState = sideStateRefs.current[hand];
          if (sideState) {
            sideState.textContent = label;
            sideState.dataset.state = state;
          }
        }

        sideRefs.current[hand]?.toggleAttribute("data-turning", c.turn.hand === hand);
        const facing = facingRefs.current[hand];
        if (facing) facing.textContent = h.visible ? (h.facing >= 0 ? tt.palm : tt.backOfHand) : "-";
        const speedFill = speedFillRefs.current[hand];
        if (speedFill) speedFill.style.clipPath = fillClip(h.visible ? h.speed / GAUGE_SPEED_MAX : 0);
        const angleFill = angleFillRefs.current[hand];
        if (angleFill) angleFill.style.clipPath = fillClip(h.visible ? h.angleDeg / GAUGE_ANGLE_MAX : 0);
        const speed = speedRefs.current[hand];
        if (speed) speed.textContent = h.visible ? h.speed.toFixed(1) : "-";
        const angle = angleRefs.current[hand];
        if (angle) angle.textContent = h.visible ? `${Math.round(h.angleDeg)}°` : "-";
      }

      const marker = markerRef.current;
      if (marker) {
        if (fastest !== null) marker.style.left = rulerPct(fastest);
        marker.style.visibility = fastest === null ? "hidden" : "visible";
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [locale]);

  // 추적기 초기화는 파이프라인이 다음 프레임에 처리한다. 덱과 화면의 요약은 기다리지 않고 바로 처음으로 돌린다
  const reset = useCallback(() => {
    requestCardReset();
    indexRef.current = 0;
    baseRef.current = 0;
    shownAngleRef.current = 0;
    lineAtRef.current = -Infinity;
    lineRef.current?.toggleAttribute("data-visible", false);
    setIndex(0);
    setFlying([]);
    setSummary(emptySummary());
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (shortcutKey(e) === "r") reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reset]);

  const groups = countGroups(summary.counts, locale);
  const lastTick = summary.ticks.length - 1;

  return (
    <div className={styles.root}>
      <div className={styles.shade} aria-hidden="true" />

      {/* 가운데 무대: 판정 표시줄 · 카드 · 번호와 면 */}
      <div className={styles.stage}>
        <p ref={lineRef} className={styles.line} aria-live="polite" />
        <div className={styles.deck}>
          <div className={styles.under} data-depth="2" aria-hidden="true" />
          <div className={styles.under} data-depth="1" aria-hidden="true" />
          <div ref={cardRef} className={styles.card}>
            <CardFaces card={DECK[index]} />
          </div>
          {flying.map((f) => (
            <div
              key={f.id}
              className={styles.flyer}
              data-dir={f.dir}
              aria-hidden="true"
              onAnimationEnd={() => setFlying((list) => list.filter((x) => x.id !== f.id))}
            >
              <div className={styles.card} style={{ transform: `rotateY(${f.angle.toFixed(2)}deg)` }}>
                <CardFaces card={f.card} />
              </div>
            </div>
          ))}
        </div>
        <p ref={faceRef} className={styles.face}>
          {`1 / ${DECK.length} · ${faceOf(0, locale)}`}
        </p>
      </div>

      {/* 좌우 측정기: 거울 화면이라 왼손이 화면 왼쪽에 보인다 */}
      {HANDS.map((hand) => (
        <section
          key={hand}
          ref={(el) => {
            sideRefs.current[hand] = el;
          }}
          className={styles.side}
          data-hand={hand}
          aria-label={t.gauges(t.hand[hand])}
        >
          <div className={styles.gauges} aria-hidden="true">
            {(
              [
                { kind: "speed", name: t.speed, ticks: SPEED_TICKS, max: GAUGE_SPEED_MAX, fills: speedFillRefs },
                { kind: "angle", name: t.tilt, ticks: ANGLE_TICKS, max: GAUGE_ANGLE_MAX, fills: angleFillRefs },
              ] as const
            ).map((g) => (
              <div key={g.kind} className={styles.track}>
                <div
                  ref={(el) => {
                    g.fills.current[hand] = el;
                  }}
                  className={styles.fill}
                />
                {g.ticks.map((tk) => (
                  <div
                    key={tk.value}
                    className={styles.gaugeTick}
                    data-strong={tk.strong || undefined}
                    style={{ bottom: `${clamp01(tk.value / g.max) * 100}%` }}
                  >
                    {tk.label && <span className={styles.tickLabel}>{t.tick[tk.label]}</span>}
                  </div>
                ))}
                <span className={styles.trackName}>{g.name}</span>
              </div>
            ))}
          </div>

          <div className={styles.readout}>
            <p className={styles.sideHead}>
              <span className={styles.sideName}>{t.hand[hand]}</span>
              <span
                ref={(el) => {
                  sideStateRefs.current[hand] = el;
                }}
                className={styles.sideState}
                data-state="lost"
              >
                {stateLabel("lost", locale)}
              </span>
            </p>
            <p className={styles.facing}>
              <span
                ref={(el) => {
                  facingRefs.current[hand] = el;
                }}
              >
                -
              </span>
            </p>
            <dl className={styles.values}>
              <div className={styles.value}>
                <dt className={styles.valueLabel}>{t.speedUnit}</dt>
                <dd>
                  <span
                    ref={(el) => {
                      speedRefs.current[hand] = el;
                    }}
                    className={styles.number}
                  >
                    -
                  </span>
                </dd>
              </div>
              <div className={styles.value}>
                <dt className={styles.valueLabel}>{t.tilt}</dt>
                <dd>
                  <span
                    ref={(el) => {
                      angleRefs.current[hand] = el;
                    }}
                    className={styles.number}
                  >
                    -
                  </span>
                </dd>
              </div>
            </dl>
          </div>
        </section>
      ))}

      {HANDS.map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            anchorRefs.current[hand] = el;
          }}
          className={styles.anchor}
          data-state="lost"
          aria-hidden="true"
        >
          <span className={styles.ring} />
          <div className={styles.chip}>
            <span className={styles.chipName}>{t.hand[hand]}</span>
            <span
              ref={(el) => {
                chipStateRefs.current[hand] = el;
              }}
              className={styles.chipState}
            >
              {stateLabel("lost", locale)}
            </span>
          </div>
        </div>
      ))}

      <footer className={styles.panel}>
        <div className={styles.hintRow}>
          <p className={styles.hint} aria-live="polite">
            {hint}
          </p>
          <button type="button" className={styles.reset} onClick={reset}>
            <kbd>R</kbd> {t.reset}
          </button>
        </div>

        <div className={styles.panelBody}>
          <div className={styles.ruler} aria-label={t.ruler}>
            <div className={styles.rulerHead}>
              <span className={styles.rulerTitle}>{t.rulerTitle}</span>
              <span className={styles.rulerNote}>{t.rulerNote}</span>
            </div>
            <div className={styles.rulerTrack}>
              {SPEED_TICKS.map((tk) => (
                <div key={tk.value} className={styles.rulerLine} data-strong={tk.strong || undefined} style={{ left: rulerPct(tk.value) }}>
                  <span className={styles.rulerLineLabel}>{tk.value.toFixed(1)}</span>
                </div>
              ))}
              {summary.ticks.map((tk, i) => (
                <svg
                  key={tk.key}
                  className={styles.tick}
                  data-accepted={tk.accepted || undefined}
                  data-latest={i === lastTick || undefined}
                  style={{ left: rulerPct(tk.speed) }}
                  viewBox="0 0 10 9"
                  aria-hidden="true"
                >
                  <path d={tk.accepted ? "M1 1 L9 1 L5 8 Z" : "M1 8 L9 8 L5 1 Z"} />
                </svg>
              ))}
              <div ref={markerRef} className={styles.marker} />
            </div>
            <div className={styles.rulerEnds} aria-hidden="true">
              <span>0</span>
              <span>{RULER_MAX} m/s</span>
            </div>
          </div>

          <div className={styles.counts}>
            {groups.map((g) => (
              <dl key={g.title} className={styles.countRow}>
                <dt className={styles.countTitle}>{g.title}</dt>
                {g.items.map((item) => (
                  <dd key={item.label} className={styles.countItem} data-zero={item.value === 0 || undefined}>
                    <span className={styles.countLabel}>{item.label}</span>
                    <span className={styles.countValue}>{item.value}</span>
                  </dd>
                ))}
              </dl>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
