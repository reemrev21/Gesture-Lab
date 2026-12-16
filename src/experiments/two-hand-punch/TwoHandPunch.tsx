"use client";

import { useEffect, useRef, useState } from "react";
import { shortcutKey } from "@/components/lab/keys";
import { frame } from "@/lib/frame";
import {
  EFFECTIVE_MASS_KG,
  IMPACT_TIME_S,
  RANK_THRESHOLDS_N,
  type PunchEvent,
  type PunchRank,
} from "@/lib/gesture/punch";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import { defineText, INTL_LOCALE } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { onHandPunch } from "@/lib/punch-events";
import styles from "./two-hand-punch.module.css";

const GAUGE_MAX_MS = 10;


/** 등급 경계 파워에 해당하는 손 속도 (좌우 게이지 눈금) */
const TICKS = (["GOOD", "GREAT", "CRITICAL"] as const).map((rank) => ({
  rank,
  speed: (RANK_THRESHOLDS_N[rank] * IMPACT_TIME_S) / EFFECTIVE_MASS_KG,
}));

const FMT = {
  ko: new Intl.NumberFormat(INTL_LOCALE.ko),
  en: new Intl.NumberFormat(INTL_LOCALE.en),
};

interface HandRecord {
  last: PunchEvent | null;
  best: PunchEvent | null;
  count: number;
}

const emptyRecord = (): HandRecord => ({ last: null, best: null, count: 0 });
const emptyRecords = (): Record<Hand, HandRecord> => ({ Left: emptyRecord(), Right: emptyRecord() });

/** 손 인식 상태: 이름표 표시와 아래쪽 안내 문구에 쓴다 */
type Seen = "none" | "left" | "right" | "both" | "duplicate";

const TEXT = defineText({
  ko: {
    hand: { Left: "왼손", Right: "오른손" } as Record<Hand, string>,
    meter: (hand: string) => `${hand} 측정기`,
    rank: { WEAK: "가벼움", GOOD: "묵직함", GREAT: "강력함", CRITICAL: "치명타" } as Record<PunchRank, string>,
    seen: {
      none: "손이 보이지 않아요",
      left: "오른손이 보이지 않아요",
      right: "왼손이 보이지 않아요",
      both: "두 손 모두 잡혔어요",
      duplicate: "두 손이 같은 손으로 잡혔어요. 손을 조금 벌려 보세요",
    } as Record<Seen, string>,
    fist: "주먹",
    open: "편 손",
    noPunch: "아직 펀치 없음",
    count: "횟수",
    best: "최고",
    last: "마지막",
    reset: "기록 지우기",
  },
  en: {
    hand: { Left: "Left", Right: "Right" },
    meter: (hand: string) => `${hand} hand meter`,
    rank: { WEAK: "Light", GOOD: "Solid", GREAT: "Strong", CRITICAL: "Critical" },
    seen: {
      none: "No hands in view",
      left: "Can't see your right hand",
      right: "Can't see your left hand",
      both: "Both hands detected",
      duplicate: "Both hands were read as the same hand. Spread them apart a little",
    },
    fist: "Fist",
    open: "Open",
    noPunch: "No punches yet",
    count: "Punches",
    best: "Best",
    last: "Last",
    reset: "Clear records",
  },
});

function seenNow(): Seen {
  const { Left, Right, duplicate } = frame.byHand;
  if (duplicate) return "duplicate";
  if (Left.visible && Right.visible) return "both";
  if (Left.visible) return "left";
  if (Right.visible) return "right";
  return "none";
}

/** 이름표가 화면 밖으로 나가지 않도록 손바닥 위치를 가둔다 (이름표는 손 위쪽에 뜬다) */
const CHIP_MARGIN_X = 96;
const CHIP_MIN_Y = 220;

/** 002 양손 측정기: 주먹마다 이름표가 따라다니며 손별 속도·펀치를 보여 준다 */
export default function TwoHandPunch() {
  const locale = useLocale();
  const t = TEXT[locale];
  const fmt = FMT[locale];
  const [records, setRecords] = useState(emptyRecords);
  const [seen, setSeen] = useState<Seen>("none");
  const [fists, setFists] = useState<Record<Hand, boolean>>({ Left: false, Right: false });

  const chipRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const speedRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const fillRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });
  const sideFillRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });
  const sideSpeedRefs = useRef<Record<Hand, HTMLSpanElement | null>>({ Left: null, Right: null });

  useEffect(
    () =>
      onHandPunch((hand, p) => {
        setRecords((r) => {
          const cur = r[hand];
          return {
            ...r,
            [hand]: { last: p, best: !cur.best || p.power > cur.best.power ? p : cur.best, count: cur.count + 1 },
          };
        });
      }),
    [],
  );

  // 이름표 위치·속도는 매 프레임 DOM 을 직접 고친다. 인식·주먹 상태는 바뀔 때만 React 로 넘긴다.
  useEffect(() => {
    let raf = 0;
    let shownSeen: Seen = "none";
    const shownFist: Record<Hand, boolean> = { Left: false, Right: false };
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const vw = window.innerWidth;
      for (const hand of HANDS) {
        const m = frame.byHand[hand];
        const chip = chipRefs.current[hand];
        if (chip) {
          const x = Math.min(Math.max(m.screen.x, CHIP_MARGIN_X), vw - CHIP_MARGIN_X);
          const y = Math.max(m.screen.y, CHIP_MIN_Y);
          chip.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          chip.toggleAttribute("data-visible", m.visible);
          chip.toggleAttribute("data-swing", m.swinging);
        }
        const speed = speedRefs.current[hand];
        if (speed) speed.textContent = m.speed.toFixed(1);
        const fill = fillRefs.current[hand];
        const k = Math.min(m.speed / GAUGE_MAX_MS, 1);
        if (fill) fill.style.transform = `scaleX(${k.toFixed(3)})`;
        const sideFill = sideFillRefs.current[hand];
        if (sideFill) {
          sideFill.style.clipPath = `inset(${((1 - k) * 100).toFixed(2)}% 0 0 0)`;
          sideFill.toggleAttribute("data-swing", m.swinging);
        }
        const sideSpeed = sideSpeedRefs.current[hand];
        if (sideSpeed) sideSpeed.textContent = m.speed.toFixed(1);
        if (m.fist !== shownFist[hand]) {
          shownFist[hand] = m.fist;
          setFists({ ...shownFist });
        }
      }
      const next = seenNow();
      if (next !== shownSeen) {
        shownSeen = next;
        setSeen(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const reset = () => setRecords(emptyRecords());
  const hasRecord = records.Left.count + records.Right.count > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (shortcutKey(e) === "r") setRecords(emptyRecords());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={styles.root}>
      {/* 좌우 측정기: 거울 화면이라 왼손이 화면 왼쪽에 보인다 */}
      {HANDS.map((hand) => {
        const last = records[hand].last;
        return (
          <section key={hand} className={styles.side} data-hand={hand} aria-label={t.meter(t.hand[hand])}>
            <div className={styles.gauge} aria-hidden="true">
              <div className={styles.track}>
                <div
                  ref={(el) => {
                    sideFillRefs.current[hand] = el;
                  }}
                  className={styles.fill}
                />
                {TICKS.map((tick) => (
                  <div key={tick.rank} className={styles.tick} style={{ bottom: `${(tick.speed / GAUGE_MAX_MS) * 100}%` }}>
                    <span>{t.rank[tick.rank]}</span>
                  </div>
                ))}
              </div>
              <p className={styles.gaugeSpeed}>
                <span
                  ref={(el) => {
                    sideSpeedRefs.current[hand] = el;
                  }}
                >
                  0.0
                </span>
                <small>m/s</small>
              </p>
            </div>

            <div className={styles.readout}>
              <p className={styles.sideHead}>
                <span className={styles.sideName}>{t.hand[hand]}</span>
                <span className={styles.fistState} data-fist={fists[hand] || undefined}>
                  {fists[hand] ? t.fist : t.open}
                </span>
              </p>
              {last ? (
                <div key={last.t} className={styles.result} data-rank={last.rank}>
                  <p className={styles.power}>
                    {fmt.format(last.power)}
                    <span className={styles.unit}>N</span>
                  </p>
                  <p className={styles.detail}>
                    <span className={styles.rank}>{t.rank[last.rank]}</span>
                    <span>{last.kmh.toFixed(0)} km/h</span>
                    <span>{last.peakSpeed.toFixed(1)} m/s</span>
                  </p>
                </div>
              ) : (
                <p className={styles.empty}>{t.noPunch}</p>
              )}
            </div>
          </section>
        );
      })}

      {HANDS.map((hand) => {
        const last = records[hand].last;
        return (
          <div
            key={hand}
            ref={(el) => {
              chipRefs.current[hand] = el;
            }}
            className={styles.anchor}
            aria-hidden="true"
          >
            <div className={styles.chip} data-rank={last?.rank}>
              {last && <span key={last.t} className={styles.flash} />}
              <p className={styles.chipHead}>
                <span className={styles.chipName}>{t.hand[hand]}</span>
                <span className={styles.fistState} data-fist={fists[hand] || undefined}>
                  {fists[hand] ? t.fist : t.open}
                </span>
              </p>
              <p className={styles.chipSpeed}>
                <span
                  ref={(el) => {
                    speedRefs.current[hand] = el;
                  }}
                >
                  0.0
                </span>
                <small>m/s</small>
              </p>
              <span className={styles.meter}>
                <span
                  ref={(el) => {
                    fillRefs.current[hand] = el;
                  }}
                />
              </span>
              <p className={styles.chipPunch}>
                {last ? (
                  <>
                    <b>{fmt.format(last.power)} N</b> {t.rank[last.rank]}
                  </>
                ) : (
                  t.noPunch
                )}
              </p>
            </div>
          </div>
        );
      })}

      <footer className={styles.panel}>
        <p className={styles.seen} data-seen={seen} aria-live="polite">
          {t.seen[seen]}
        </p>
        <div className={styles.stats}>
          {HANDS.map((hand) => {
            const r = records[hand];
            return (
              <dl key={hand} className={styles.stat}>
                <dt>{t.hand[hand]}</dt>
                <dd>
                  <span className={styles.statLabel}>{t.count}</span>
                  <span className={styles.statValue}>{r.count}</span>
                </dd>
                <dd>
                  <span className={styles.statLabel}>{t.best}</span>
                  <span className={styles.statValue}>{r.best ? `${fmt.format(r.best.power)} N` : "-"}</span>
                </dd>
                <dd>
                  <span className={styles.statLabel}>{t.last}</span>
                  <span className={styles.statValue}>{r.last ? `${fmt.format(r.last.power)} N` : "-"}</span>
                </dd>
              </dl>
            );
          })}
          <button type="button" className={styles.reset} onClick={reset} disabled={!hasRecord}>
            <kbd>R</kbd> {t.reset}
          </button>
        </div>
      </footer>
    </div>
  );
}
