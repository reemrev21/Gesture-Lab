"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAudioContext } from "@/lib/audio/context";
import { defineText, INTL_LOCALE } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { frame } from "@/lib/frame";
import { rankFor, type PunchEvent, type PunchRejection } from "@/lib/gesture/punch";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { COLLAPSE_RATIO } from "@/lib/smash/damage";
import { EDGE_SLACK, SmashRun, impactPoint, toScreenPoint, type RunSummary } from "@/lib/smash/run";
import { useStatus } from "@/lib/status-store";
import { GlassAudio, safePan } from "./audio";
import { submitRecord, toRecordInput } from "./records-client";
import { GlassRenderer } from "./renderer";
import { ResultPanel, formatSeconds } from "./ResultPanel";
import { SmashHands } from "./smash-hands";
import styles from "./monitor-smash.module.css";

/** 화면 흐름(스펙 5.1). React state 로는 이 단계만 바꾼다. */
type Stage = "ready" | "playing" | "collapsing" | "result";

/** 붕괴 연출이 끝나고 결과 화면이 뜨기까지 */
const COLLAPSE_TO_RESULT_MS = 1300;
/** 등급·타격력 글자가 떠올랐다 사라지는 시간 (CSS pop-rise 와 맞춘다) */
const POP_LIFE_MS = 1000;
/** 한꺼번에 떠 있을 수 있는 글자 수 */
const POP_MAX = 8;

/** 디버그(D 키)에 남기는 최근 판정 줄 수 */
const JUDGE_LOG_MAX = 8;

const TEXT = defineText({
  ko: {
    hand: { Left: "왼손", Right: "오른손" } satisfies Record<Hand, string>,
    rejection: { slow: "느림", gradual: "완만함", retract: "거두기" } satisfies Record<PunchRejection["reason"], string>,
    hit: "맞음",
    debris: "부스러기",
    miss: "헛방(모니터 밖)",
    entry: "·진입",
    ignored: "무시",
    audio: (state: string, rebuilds: number) => `소리 ${state} · 복구 ${rebuilds}회`,
    noAudio: "소리 없음",
    noJudge: "판정 기록 없음",
    timer: "기록 시간",
    damage: "파손",
    screen: "부술 모니터 화면",
    hint: "주먹을 쥐고 첫 펀치로 시작",
    judgeLog: "최근 펀치 판정",
  },
  en: {
    hand: { Left: "Left", Right: "Right" },
    rejection: { slow: "slow", gradual: "gradual", retract: "retract" },
    hit: "hit",
    debris: "debris",
    miss: "miss (off monitor)",
    entry: "·entry",
    ignored: "ignored",
    audio: (state: string, rebuilds: number) => `Audio ${state} · ${rebuilds} ${rebuilds === 1 ? "rebuild" : "rebuilds"}`,
    noAudio: "No audio",
    noJudge: "No judgments yet",
    timer: "Time",
    damage: "Damage",
    screen: "Monitor screen to smash",
    hint: "Make a fist and punch to start",
    judgeLog: "Recent punch judgments",
  },
});

/** 004 모니터 부수기: 주먹으로 화면 속 모니터를 쳐서 다 부수기까지 걸린 시간을 잰다 */
export default function MonitorSmash() {
  const [stage, setStage] = useState<Stage>("ready");
  // 한 판에 한 번 정해지는 결과. 결과 화면에 넘기기 위해 단계와 함께 바꾼다.
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const showDebug = useStatus((s) => s.showDebug);
  const locale = useLocale();
  const t = TEXT[locale];

  const shakeRef = useRef<HTMLDivElement>(null);
  const screenBoxRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLCanvasElement>(null);
  const fxRef = useRef<HTMLCanvasElement>(null);
  const popsRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<HTMLParagraphElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const audioStatusRef = useRef<HTMLParagraphElement>(null);
  const judgeLogRef = useRef<HTMLPreElement>(null);
  const cursorRefs = useRef<Record<Hand, HTMLDivElement | null>>({ Left: null, Right: null });

  const runRef = useRef<SmashRun | null>(null);
  const rendererRef = useRef<GlassRenderer | null>(null);
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const screen = screenRef.current;
    const fx = fxRef.current;
    const shake = shakeRef.current;
    const screenBox = screenBoxRef.current;
    if (!screen || !fx || !shake || !screenBox) return;

    // 판 상태와 매 프레임 값은 React state 가 아니라 이 effect 안의 객체에 둔다.
    // 언어는 페이지가 살아 있는 동안 바뀌지 않는다 (바꾸면 새로 불러온다).
    const t = TEXT[locale];
    const numFmt = new Intl.NumberFormat(INTL_LOCALE[locale]);
    const renderer = new GlassRenderer({ screen, fx, shake, locale });
    renderer.setDebug(useStatus.getState().showDebug);
    const run = new SmashRun();
    rendererRef.current = renderer;
    runRef.current = run;

    let audio: GlassAudio | null = null;
    let audioCtx: AudioContext | null = null;
    /** 공용 AudioContext 가 닫혀 새로 만들어졌으면 GlassAudio 도 새 context 로 다시 만든다. */
    const ensureAudio = (): GlassAudio | null => {
      const ctx = getAudioContext();
      if (!ctx) return null;
      if (ctx !== audioCtx) {
        audio?.dispose();
        audio = new GlassAudio(ctx);
        audioCtx = ctx;
      }
      return audio;
    };
    // "카메라 켜기" 클릭에서 이미 잠금 해제됐다. 첫 펀치 전에 사슬을 미리 만들어 둔다.
    ensureAudio();

    const showPop = (at: Vec2, powerN: number) => {
      const layer = popsRef.current;
      if (!layer || !Number.isFinite(at.x) || !Number.isFinite(at.y)) return;
      while (layer.childElementCount >= POP_MAX) layer.firstElementChild?.remove();
      const rank = rankFor(powerN);
      const el = document.createElement("div");
      el.className = styles.pop;
      el.dataset.rank = rank;
      el.style.left = `${at.x.toFixed(1)}px`;
      el.style.top = `${at.y.toFixed(1)}px`;
      const rankEl = document.createElement("span");
      rankEl.className = styles.popRank;
      rankEl.textContent = rank;
      const powerEl = document.createElement("span");
      powerEl.className = styles.popPower;
      powerEl.textContent = `${numFmt.format(Math.round(powerN))} N`;
      el.append(rankEl, powerEl);
      layer.append(el);
      setTimeout(() => el.remove(), POP_LIFE_MS + 100);
    };

    // 펀치 판정은 공용 양손 측정기(frame.byHand) 대신 게임용 너그러운 판정으로 따로 한다 (smash-hands.ts)
    const hands = new SmashHands();
    let seenDetect = frame.detectCount;
    // 디버그용 최근 판정 기록: 펀치마다 맞음·헛방, 무시한 스윙마다 그 이유
    const judgeLog: string[] = [];
    let judgeLogDirty = true;
    const lastRejection: Record<Hand, PunchRejection | null> = { Left: null, Right: null };
    const logJudge = (line: string) => {
      judgeLog.push(line);
      if (judgeLog.length > JUDGE_LOG_MAX) judgeLog.shift();
      judgeLogDirty = true;
    };

    const handlePunch = (hand: Hand, p: PunchEvent) => {
      // 1~2. 스윙 경로의 마지막 점을 모니터 화면 좌표로 바꾼다. 테두리를 살짝 빗나간 것은 테두리에 맞은 것으로, 더 밖이면 null(헛방).
      const hitAt = impactPoint(p, hands.state[hand].screen);
      const at = toScreenPoint(hitAt, screen.getBoundingClientRect(), EDGE_SLACK);
      // 3~4. 판정하고 그린다.
      const outcome = run.punch(at, p.power, performance.now());
      const verdict = outcome.kind === "hit" ? t.hit : outcome.kind === "debris" ? t.debris : t.miss;
      logJudge(`${t.hand[hand]} ${verdict} ${p.peakSpeed.toFixed(1)} m/s`);
      const { shards } = renderer.apply(outcome, run.grid);
      // 5. 소리
      const sound = ensureAudio();
      const pan = safePan(hitAt.x, window.innerWidth);
      if (outcome.kind === "hit") {
        sound?.play("hit", { k: outcome.k, pan, shards, style: outcome.style });
        if (outcome.finale) sound?.play("finale");
        // 6. 맞은 자리에 등급과 타격력
        showPop(hitAt, outcome.powerN);
        if (outcome.finale) {
          setStage("collapsing");
          if (collapseTimerRef.current !== null) clearTimeout(collapseTimerRef.current);
          collapseTimerRef.current = setTimeout(() => {
            collapseTimerRef.current = null;
            setSummary(run.summary());
            setStage("result");
          }, COLLAPSE_TO_RESULT_MS);
        } else {
          setStage("playing");
        }
      } else if (outcome.kind === "debris") {
        // 다 깨진 뒤에도 반응이 있어야 한다: 남은 부스러기가 바스락거린다.
        sound?.play("debris", { pan });
      } else {
        sound?.play("miss", { pan });
      }
    };

    /** 새 인식 결과가 들어왔을 때만 손을 잰다 (인식은 카메라 프레임마다, 이 루프는 화면 프레임마다 돈다) */
    const measureHands = () => {
      if (frame.detectCount === seenDetect) return;
      seenDetect = frame.detectCount;
      const punches = hands.update(
        frame.hands.filter((h) => h.world),
        frame.videoSize,
        { width: window.innerWidth, height: window.innerHeight },
        frame.timestampMs / 1000,
      );
      for (const hand of HANDS) {
        const r = hands.state[hand].lastRejection;
        if (r && r !== lastRejection[hand]) {
          const entry = r.entry ? t.entry : "";
          logJudge(
            `${t.hand[hand]} ${t.ignored}: ${t.rejection[r.reason]}${entry} ${r.peakSpeed.toFixed(1)} m/s · ${r.accel.toFixed(0)} m/s²`,
          );
        }
        lastRejection[hand] = r;
      }
      for (const { hand, punch } of punches) handlePunch(hand, punch);
    };

    // 창 크기·전체 화면 변화 모두 여기로 온다. 캔버스 해상도만 맞추고 판은 그대로 둔다.
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(screenBox);
    ro.observe(fx);

    let raf = 0;
    let prev = performance.now();
    let shownTime = "";
    let shownRatio = -1;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      measureHands();
      renderer.tick((now - prev) / 1000);
      prev = now;

      const time = formatSeconds(run.elapsedMs(now), locale);
      if (time !== shownTime && timerRef.current) {
        timerRef.current.textContent = time;
        shownTime = time;
      }

      const ratio = Math.min(1, run.grid.brokenRatio / COLLAPSE_RATIO);
      if (ratio !== shownRatio && barRef.current) {
        barRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
        shownRatio = ratio;
      }

      const rect = screen.getBoundingClientRect();
      for (const hand of HANDS) {
        const el = cursorRefs.current[hand];
        if (!el) continue;
        const m = hands.state[hand];
        el.toggleAttribute("data-visible", m.visible);
        if (!m.visible) continue;
        el.style.transform = `translate3d(${m.screen.x.toFixed(1)}px, ${m.screen.y.toFixed(1)}px, 0)`;
        el.toggleAttribute("data-fist", m.fist);
        el.toggleAttribute("data-aim", toScreenPoint(m.screen, rect, EDGE_SLACK) !== null);
      }

      const statusEl = audioStatusRef.current;
      if (statusEl) {
        const s = audio?.status;
        const text = s ? t.audio(s.state, s.rebuilds) : t.noAudio;
        if (statusEl.textContent !== text) statusEl.textContent = text;
      }

      const logEl = judgeLogRef.current;
      if (logEl && (judgeLogDirty || logEl.textContent === "")) {
        logEl.textContent = judgeLog.length > 0 ? judgeLog.join("\n") : t.noJudge;
        judgeLogDirty = false;
      }
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      if (collapseTimerRef.current !== null) clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
      renderer.dispose();
      audio?.dispose();
      rendererRef.current = null;
      runRef.current = null;
    };
  }, [locale]);

  // D 키(디버그)로 판정 칸과 체력을 보여 준다.
  useEffect(() => {
    rendererRef.current?.setDebug(showDebug);
  }, [showDebug]);

  const replay = useCallback(() => {
    if (collapseTimerRef.current !== null) clearTimeout(collapseTimerRef.current);
    collapseTimerRef.current = null;
    runRef.current?.reset();
    rendererRef.current?.reset();
    popsRef.current?.replaceChildren();
    setSummary(null);
    setStage("ready");
  }, []);

  const broken = stage === "collapsing" || stage === "result";

  return (
    <div className={styles.root} data-stage={stage}>
      <div className={styles.hud}>
        <p ref={timerRef} className={styles.timer} aria-label={t.timer}>
          {formatSeconds(0, locale)}
        </p>
        <div className={styles.progress} aria-hidden="true">
          <span ref={barRef} className={styles.progressFill} />
        </div>
        <p className={styles.progressLabel}>{t.damage}</p>
      </div>

      <div className={styles.stageArea}>
        <div ref={shakeRef} className={styles.monitor}>
          <div className={styles.bezel}>
            <div ref={screenBoxRef} className={styles.screen}>
              <canvas ref={screenRef} className={styles.canvas} role="img" aria-label={t.screen} />
              {!broken && <div className={styles.sheen} />}
              {stage === "ready" && <p className={styles.hint}>{t.hint}</p>}
            </div>
            <span className={styles.led} />
          </div>
          <div className={styles.neck} />
          <div className={styles.foot} />
        </div>
      </div>

      <canvas ref={fxRef} className={styles.fx} />
      <div ref={popsRef} className={styles.pops} aria-hidden="true" />

      {HANDS.map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            cursorRefs.current[hand] = el;
          }}
          className={styles.cursor}
          aria-hidden="true"
        >
          <span className={styles.cursorRing} />
          <span className={styles.cursorLabel}>{t.hand[hand]}</span>
        </div>
      ))}

      {showDebug && <p ref={audioStatusRef} className={styles.audioStatus} />}
      {showDebug && <pre ref={judgeLogRef} className={styles.judgeLog} aria-label={t.judgeLog} />}

      {stage === "result" && summary && (
        <ResultPanel
          summary={summary}
          onSubmit={(nickname, submitId) => submitRecord(toRecordInput(nickname, summary), undefined, submitId, locale)}
          onReplay={replay}
        />
      )}
    </div>
  );
}
