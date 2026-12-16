"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  CanvasTexture,
  Plane,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  Vector3,
  type BufferAttribute,
  type BufferGeometry,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import { isTypingTarget, shortcutKey } from "@/components/lab/keys";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { OneEuroFilter2D } from "@/lib/gesture/one-euro";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import type { Vec2 } from "@/lib/gesture/types";
import { DEFAULT_CLAY_OPTIONS, clayVolume, createClay, press, radiusAt, stretchTo, type Clay } from "@/lib/sculpt/clay";
import { elevationFromRoll, handRoll, sculptMode, touchFrom, type SculptMode, type Touch } from "@/lib/sculpt/hands";
import { writeLathePositions } from "@/lib/sculpt/lathe";
import { framing, type FramingOptions } from "@/lib/sculpt/view";
import { defineText, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { useStatus } from "@/lib/status-store";
import styles from "./air-sculptor.module.css";
import { createLiveGeometry, downloadBlob, exportGlb, fileNameFor } from "./export";

const CLAY = DEFAULT_CLAY_OPTIONS;
/** 화면용 회전체의 둘레 조각 수 */
const SEGMENTS = 64;
/** 물레 윗면 = 점토 바닥의 월드 높이 */
const BASE_Y = -0.7;
const FOV = 45;
/** 물레 아래 0.5 부터 꼭대기 위 0.9(손 올릴 자리)까지를 화면 세로의 65% 에 담는다. 키 16cm 면 거리 5.6 */
const FRAMING: FramingOptions = { base: BASE_Y, below: 0.5, above: 0.9, fill: 0.65, fovDeg: FOV };
const INITIAL_VIEW = framing(DEFAULT_CLAY_OPTIONS.height0, FRAMING);
/** GLB 는 1 월드 단위 = 10cm (glTF 는 미터) */
const EXPORT_SCALE = 0.1;
/** 화면 수치는 cm (1 월드 단위 = 10cm) */
const CM = 10;
const WHEEL_RADIUS = 1.9;
const WHEEL_TICKS = 12;
const NOTICE_MS = 1600;

type HintKey = SculptMode | "reach" | "unlevel" | "lift";

type GuideStep = "shape" | "lift" | "look";

/** 왼쪽 사용법 카드의 줄 순서. 지금 하고 있는 동작의 줄이 밝아진다 */
const GUIDE_STEPS: readonly GuideStep[] = ["shape", "lift", "look"];

/** 수치판 행. 값은 매 프레임 <span> 의 textContent 로 직접 고친다 */
const DEBUG_ROWS = ["mode", "band", "target", "reach", "roll", "elevation", "volume"] as const;

type DebugKey = (typeof DEBUG_ROWS)[number];

type GuideRow = { title: string; how: string; result: string };

const TEXT = defineText({
  ko: {
    /** 아래 안내 문구 */
    hint: {
      none: "두 손을 점토 양옆에 가져가 보세요",
      look: "손목을 기울이면 내려다볼 수 있어요 · 두 손이면 빚기",
      reach: "두 손을 점토 가까이 모아 보세요",
      shape: "오므리면 잘록, 펼치면 볼록 · 꼭대기를 감싸고 올리면 늘어나요",
      lift: "끌어올리는 중 · 손을 멈추면 그 키에서 멈춰요",
      unlevel: "두 손 높이를 맞춰 주세요",
      duplicate: "두 손이 같은 손으로 잡혔어요. 손을 조금 벌려 보세요",
    } as Record<HintKey, string>,
    guide: {
      shape: { title: "빚기", how: "두 손을 점토 양옆에", result: "오므리면 잘록 · 펼치면 볼록" },
      lift: { title: "키 키우기", how: "꼭대기를 감싸고 위로", result: "손을 떼면 화면이 물러나요" },
      look: { title: "둘러보기", how: "한 손만 남기고 손목 기울이기", result: "위에서 내려다봐요" },
    } as Record<GuideStep, GuideRow>,
    /** 수치판의 빚기 모드 이름 (랭킹 MODE_LABEL 과 다르다) */
    mode: {
      shape: "빚기",
      look: "살펴보기",
      none: "손 없음",
      duplicate: "같은 손 둘",
    } as Record<SculptMode, string>,
    debug: {
      mode: "모드",
      band: "띠 높이",
      target: "손 간격 굵기",
      reach: "닿음",
      roll: "손목 기울기",
      elevation: "카메라 고도",
      volume: "부피",
    } as Record<DebugKey, string>,
    reach: { lifting: "끌어올림", engaged: "닿음", far: "멂" },
    newClay: "새 점토를 올렸어요",
    savedGlb: "GLB 파일로 저장했어요",
    saveFailed: "저장하지 못했어요",
    howTo: "사용법",
    saveGlb: "GLB 저장",
    resetClay: "새 점토",
    hideHowTo: "사용법 숨기기",
    height: "키",
    widest: "가장 넓은 곳",
    saving: "저장 중…",
    debugPanel: "조각실 수치",
  },
  en: {
    hint: {
      none: "Bring both hands to either side of the clay",
      look: "Tilt your wrist to look down · Use both hands to shape",
      reach: "Bring both hands closer to the clay",
      shape: "Squeeze to narrow, open to widen · Cup the top and raise to stretch",
      lift: "Pulling up · Stop your hands to stop at this height",
      unlevel: "Keep both hands at the same height",
      duplicate: "Both hands were read as the same hand. Move them a little apart",
    },
    guide: {
      shape: { title: "Shape", how: "Hands on both sides of the clay", result: "Squeeze to narrow · open to widen" },
      lift: { title: "Grow taller", how: "Cup the top and raise", result: "Let go and the view pulls back" },
      look: { title: "Look around", how: "Keep one hand and tilt your wrist", result: "Look down from above" },
    },
    mode: {
      shape: "Shaping",
      look: "Looking",
      none: "No hands",
      duplicate: "Same hand twice",
    },
    debug: {
      mode: "Mode",
      band: "Band height",
      target: "Hand gap width",
      reach: "Contact",
      roll: "Wrist tilt",
      elevation: "Camera elevation",
      volume: "Volume",
    },
    reach: { lifting: "Lifting", engaged: "Touching", far: "Far" },
    newClay: "Fresh clay is on the wheel",
    savedGlb: "Saved as a GLB file",
    saveFailed: "Couldn't save",
    howTo: "How to",
    saveGlb: "Save GLB",
    resetClay: "New clay",
    hideHowTo: "Hide how-to",
    height: "Height",
    widest: "Widest",
    saving: "Saving…",
    debugPanel: "Sculptor values",
  },
});

type Text = (typeof TEXT)["ko"];

/** 화면과 버튼이 함께 보는 점토 상태. 매 프레임 바뀌므로 React state 가 아니라 ref 에 둔다 */
interface Sim {
  clay: Clay;
  /** 모양이 바뀌어 지오메트리를 다시 써야 함 */
  dirty: boolean;
  /** 카메라 고도 (도) */
  elevation: number;
  /** 카메라가 맞춰 둔 점토 키. 빚는 동안은 멈춰 두고, 손을 떼면 지금 키로 천천히 따라간다 */
  frameHeight: number;
  saving: boolean;
  notice: { text: string; until: number } | null;
}

/** 매 프레임 고치는 DOM 요소들 */
interface Ui {
  anchors: Record<Hand, HTMLDivElement | null>;
  hint: HTMLParagraphElement | null;
  guide: HTMLElement | null;
  height: HTMLSpanElement | null;
  width: HTMLSpanElement | null;
  debug: Partial<Record<DebugKey, HTMLSpanElement | null>>;
}

function createSim(): Sim {
  return {
    clay: createClay(CLAY),
    dirty: true,
    elevation: config.sculpt.elevation.min,
    frameHeight: CLAY.height0,
    saving: false,
    notice: null,
  };
}

function notify(sim: Sim, text: string) {
  sim.notice = { text, until: performance.now() + NOTICE_MS };
}

function resetClay(sim: Sim, locale: Locale) {
  sim.clay = createClay(CLAY);
  sim.dirty = true;
  notify(sim, TEXT[locale].newClay);
}

async function saveClay(sim: Sim, setSaving: (v: boolean) => void, locale: Locale) {
  if (sim.saving) return;
  sim.saving = true;
  setSaving(true);
  // 저장하는 동안에도 계속 빚을 수 있으니 지금 모양을 떠 둔다
  const snapshot: Clay = { radii: [...sim.clay.radii], height: sim.clay.height };
  try {
    const glb = await exportGlb(snapshot, EXPORT_SCALE);
    downloadBlob(new Blob([glb], { type: "model/gltf-binary" }), fileNameFor(new Date(), locale));
    notify(sim, TEXT[locale].savedGlb);
  } catch {
    notify(sim, TEXT[locale].saveFailed);
  } finally {
    sim.saving = false;
    setSaving(false);
  }
}

const put = (el: HTMLElement | null | undefined, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

/** 011 허공 조각실: 물레 위 점토를 두 손으로 감싸 빚고, 한 손 손목으로 둘러보고, GLB 로 저장한다 */
export default function AirSculptor() {
  const locale = useLocale();
  const t = TEXT[locale];
  const showDebug = useStatus((s) => s.showDebug);
  const [saving, setSaving] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const simRef = useRef<Sim>(createSim());
  const uiRef = useRef<Ui>({ anchors: { Left: null, Right: null }, hint: null, guide: null, height: null, width: null, debug: {} });

  useEffect(() => {
    const sim = simRef.current;
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = shortcutKey(e);
      if (key === "r") resetClay(sim, locale);
      else if (key === "s") void saveClay(sim, setSaving, locale);
      else if (key === "h") setShowGuide((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locale]);

  return (
    <div className={styles.root}>
      <Canvas
        camera={{ position: [0, INITIAL_VIEW.targetY, INITIAL_VIEW.distance], fov: FOV }}
        dpr={[1, 2]}
        gl={{ alpha: true, antialias: true }}
        style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
      >
        <ambientLight intensity={0.55} />
        <directionalLight position={[3, 5, 4]} intensity={1.6} />
        <directionalLight position={[-4, 2, -3]} intensity={0.5} />
        <Studio simRef={simRef} uiRef={uiRef} text={t} />
      </Canvas>

      {HANDS.map((hand) => (
        <div
          key={hand}
          ref={(el) => {
            uiRef.current.anchors[hand] = el;
          }}
          className={styles.anchor}
          aria-hidden="true"
        />
      ))}

      {showGuide && (
        <section
          ref={(el) => {
            uiRef.current.guide = el;
          }}
          className={styles.guide}
          aria-label={t.howTo}
        >
          <ol className={styles.guideSteps}>
            {GUIDE_STEPS.map((step) => (
              <li key={step} className={styles.guideStep} data-step={step}>
                <span className={styles.guideTitle}>{t.guide[step].title}</span>
                <span className={styles.guideHow}>{t.guide[step].how}</span>
                <span className={styles.guideResult}>{t.guide[step].result}</span>
              </li>
            ))}
          </ol>
          <p className={styles.guideKeys}>
            <span>
              <kbd>S</kbd>
              {t.saveGlb}
            </span>
            <span>
              <kbd>R</kbd>
              {t.resetClay}
            </span>
            <span>
              <kbd>H</kbd>
              {t.hideHowTo}
            </span>
          </p>
        </section>
      )}

      <footer className={styles.panel}>
        <p
          ref={(el) => {
            uiRef.current.hint = el;
          }}
          className={styles.hint}
          data-mode="none"
          aria-live="polite"
        >
          {t.hint.none}
        </p>
        <div className={styles.right}>
          <p className={styles.stat}>
            <span className={styles.statLabel}>{t.height}</span>
            <span
              ref={(el) => {
                uiRef.current.height = el;
              }}
              className={styles.statValue}
            >
              -
            </span>
          </p>
          <p className={styles.stat}>
            <span className={styles.statLabel}>{t.widest}</span>
            <span
              ref={(el) => {
                uiRef.current.width = el;
              }}
              className={styles.statValue}
            >
              -
            </span>
          </p>
          <div className={styles.actions}>
            {!showGuide && (
              <button type="button" className={styles.button} onClick={() => setShowGuide(true)}>
                <kbd>H</kbd>
                {t.howTo}
              </button>
            )}
            <button type="button" className={styles.button} onClick={() => resetClay(simRef.current, locale)}>
              <kbd>R</kbd>
              {t.resetClay}
            </button>
            <button
              type="button"
              className={styles.button}
              disabled={saving}
              onClick={() => void saveClay(simRef.current, setSaving, locale)}
            >
              <kbd>S</kbd>
              {saving ? t.saving : t.saveGlb}
            </button>
          </div>
        </div>
      </footer>

      {showDebug && (
        <section className={styles.debug} aria-label={t.debugPanel}>
          {DEBUG_ROWS.map((key) => (
            <p key={key} className={styles.debugRow}>
              <span>{t.debug[key]}</span>
              <span
                ref={(el) => {
                  uiRef.current.debug[key] = el;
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

/** 손 위치 추적 상태: 손별 필터·마지막 화면 위치·월드 위치, 그리고 부드럽게 만든 손목 기울기 */
interface HandTrack {
  raycaster: Raycaster;
  plane: Plane;
  ndc: Vector2;
  hit: Vector3;
  filters: Record<Hand, OneEuroFilter2D>;
  seen: Record<Hand, boolean>;
  screen: Record<Hand, Vec2>;
  world: Record<Hand, Vec2>;
  roll: number;
}

function createHandTrack(): HandTrack {
  return {
    raycaster: new Raycaster(),
    plane: new Plane(new Vector3(0, 0, 1), 0),
    ndc: new Vector2(),
    hit: new Vector3(),
    filters: { Left: new OneEuroFilter2D(config.cursorFilter), Right: new OneEuroFilter2D(config.cursorFilter) },
    seen: { Left: false, Right: false },
    screen: { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } },
    world: { Left: { x: 0, y: 0 }, Right: { x: 0, y: 0 } },
    roll: 0,
  };
}

/** 물레·점토·띠. 손 읽기와 화면 고치기도 여기 useFrame 하나에서 한다 */
function Studio({ simRef, uiRef, text }: { simRef: RefObject<Sim>; uiRef: RefObject<Ui>; text: Text }) {
  const clayRef = useRef<Group>(null);
  const wheelRef = useRef<Group>(null);
  const bandRef = useRef<Mesh>(null);

  const live = useMemo(() => createLiveGeometry(CLAY.rings, SEGMENTS), []);
  const texture = useMemo(() => makeClayTexture(), []);
  useEffect(
    () => () => {
      live.geometry.dispose();
      texture?.dispose();
    },
    [live, texture],
  );

  // 손바닥 화면 위치(필터) → z=0 평면(물레 축을 지나는 세로면)의 월드 좌표. 매 프레임 고치므로 ref 에 둔다
  const handsRef = useRef<HandTrack>(null);

  useFrame((state, delta) => {
    handsRef.current ??= createHandTrack();
    const hands = handsRef.current;
    const camera = state.camera;
    const sim = simRef.current;
    const ui = uiRef.current;
    const dt = Math.min(delta, 0.1);
    const { width: sw, height: sh } = state.size;
    const s = config.sculpt;

    for (const hand of HANDS) {
      const m = frame.byHand[hand];
      // 다시 나타난 손은 필터를 새로 시작해 사라진 자리에서 미끄러져 오지 않게 한다
      if (m.visible && !hands.seen[hand]) hands.filters[hand] = new OneEuroFilter2D(config.cursorFilter);
      hands.seen[hand] = m.visible;
      if (m.visible) hands.screen[hand] = hands.filters[hand].filter(m.screen, frame.timestampMs);
      const p = hands.screen[hand];
      hands.ndc.set((p.x / sw) * 2 - 1, -(p.y / sh) * 2 + 1);
      hands.raycaster.setFromCamera(hands.ndc, camera);
      if (hands.raycaster.ray.intersectPlane(hands.plane, hands.hit)) hands.world[hand] = { x: hands.hit.x, y: hands.hit.y };
    }

    // ---------- 빚기 ----------
    const L = frame.byHand.Left;
    const R = frame.byHand.Right;
    const mode = sculptMode(L.visible, R.visible, frame.byHand.duplicate);
    let hint: HintKey = mode;
    let touch: Touch | null = null;
    let engaged = false;
    let lifting = false;
    if (mode === "shape") {
      touch = touchFrom(hands.world.Left, hands.world.Right, BASE_Y, s.touch);
      if (!touch) hint = "unlevel";
      else {
        const top = sim.clay.height;
        // 꼭대기 위에서는 꼭대기 굵기와 비교한다 (radiusAt 이 범위 밖은 끝 고리를 준다)
        const near = Math.abs(touch.radius - radiusAt(sim.clay, touch.y)) <= s.reach;
        const k = 1 - Math.exp(-dt * s.pressRate);
        if (near && touch.y > top && touch.y < top + s.liftRange) {
          // 꼭대기를 감싼 두 손이 위로 가면 꼭대기가 손을 따라 올라온다 (모양은 비율 그대로 가늘어진다)
          stretchTo(sim.clay, top + (touch.y - top) * k, CLAY);
          lifting = true;
        } else if (near && touch.y > -CLAY.sigma && touch.y <= top) {
          press(sim.clay, touch.y, touch.radius, k, CLAY);
        }
        engaged = lifting || (near && touch.y > -CLAY.sigma && touch.y <= top);
        hint = lifting ? "lift" : engaged ? "shape" : "reach";
        if (engaged) sim.dirty = true;
      }
    }

    const clay = sim.clay;
    if (sim.dirty) {
      sim.dirty = false;
      writeLathePositions(live.positions, clay.radii, clay.height, SEGMENTS);
      live.geometry.getAttribute("position").needsUpdate = true;
      live.geometry.computeVertexNormals();
      weldSeamNormals(live.geometry, CLAY.rings, SEGMENTS);
      live.geometry.computeBoundingSphere();
    }

    // ---------- 물레 ----------
    const spin = s.wheelSpeed * dt;
    if (clayRef.current) clayRef.current.rotation.y += spin;
    if (wheelRef.current) wheelRef.current.rotation.y += spin;

    // 손이 만드는 띠: 닿으면 점토 표면에 흰 띠, 아직 멀면 손 간격 자리에 회색 띠
    const band = bandRef.current;
    if (band) {
      band.visible = touch !== null;
      if (touch) {
        const r = (engaged ? radiusAt(clay, touch.y) : touch.radius) + 0.03;
        band.position.y = BASE_Y + touch.y;
        band.scale.set(r, r, 1);
        const mat = band.material as MeshBasicMaterial;
        mat.color.set(engaged ? "#ffffff" : "#777777");
        mat.opacity = engaged ? 0.95 : 0.6;
      }
    }

    // ---------- 카메라: 한 손이면 손목 기울기만큼 위로 ----------
    let targetEl = s.elevation.min;
    let roll: number | null = null;
    if (mode === "look") {
      const side: Hand = L.visible ? "Left" : "Right";
      const sample = frame.hands.find((h) => h.handedness === side) ?? frame.hands[0];
      if (sample) {
        hands.roll += (handRoll(sample.landmarks, frame.videoSize) - hands.roll) * (1 - Math.exp(-dt * 12));
        roll = hands.roll;
        targetEl = elevationFromRoll(roll, s.elevation);
      }
    }
    sim.elevation += (targetEl - sim.elevation) * (1 - Math.exp(-dt * s.cameraRate));
    // 빚는 중에 카메라가 움직이면 손이 가리키는 높이가 바뀌므로, 손을 뗐을 때만 키에 맞춰 물러나거나 다가간다
    if (!engaged) sim.frameHeight += (clay.height - sim.frameHeight) * (1 - Math.exp(-dt * s.reframeRate));
    const view = framing(sim.frameHeight, FRAMING);
    const el = (sim.elevation * Math.PI) / 180;
    camera.position.set(0, view.targetY + view.distance * Math.sin(el), view.distance * Math.cos(el));
    camera.lookAt(0, view.targetY, 0);

    // ---------- 화면 글자 ----------
    for (const hand of HANDS) {
      const a = ui.anchors[hand];
      if (!a) continue;
      const p = hands.screen[hand];
      a.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      a.toggleAttribute("data-visible", frame.byHand[hand].visible);
      a.toggleAttribute("data-active", engaged);
    }

    const now = performance.now();
    if (sim.notice && now > sim.notice.until) sim.notice = null;
    if (ui.hint) {
      const hintMode = sim.notice ? "notice" : hint;
      if (ui.hint.dataset.mode !== hintMode) ui.hint.dataset.mode = hintMode;
      put(ui.hint, sim.notice ? sim.notice.text : text.hint[hint]);
    }
    if (ui.guide) {
      const step: GuideStep | "" = lifting ? "lift" : mode === "shape" ? "shape" : mode === "look" ? "look" : "";
      if (ui.guide.dataset.active !== step) ui.guide.dataset.active = step;
    }
    put(ui.height, `${(clay.height * CM).toFixed(1)}cm`);
    put(ui.width, `${(Math.max(...clay.radii) * 2 * CM).toFixed(1)}cm`);

    const d = ui.debug;
    put(d.mode, text.mode[mode]);
    put(d.band, touch ? `${(touch.y * CM).toFixed(1)}cm` : "-");
    put(d.target, touch ? `${(touch.radius * 2 * CM).toFixed(1)}cm` : "-");
    put(d.reach, touch ? (lifting ? text.reach.lifting : engaged ? text.reach.engaged : text.reach.far) : "-");
    put(d.roll, roll === null ? "-" : `${((roll * 180) / Math.PI).toFixed(0)}°`);
    put(d.elevation, `${sim.elevation.toFixed(0)}°`);
    put(d.volume, `${Math.round(clayVolume(clay) * CM * CM * CM)}cm³`);
  });

  return (
    <>
      <group ref={wheelRef} position={[0, BASE_Y, 0]}>
        <mesh position={[0, -0.07, 0]}>
          <cylinderGeometry args={[WHEEL_RADIUS, WHEEL_RADIUS * 1.04, 0.14, 64]} />
          <meshStandardMaterial color="#2a2a2a" roughness={0.6} />
        </mesh>
        {Array.from({ length: WHEEL_TICKS }, (_, i) => {
          const a = (i / WHEEL_TICKS) * Math.PI * 2;
          const r = WHEEL_RADIUS - 0.18;
          return (
            <mesh key={i} position={[Math.cos(a) * r, 0.005, Math.sin(a) * r]} rotation={[0, -a, 0]}>
              <boxGeometry args={[0.22, 0.01, 0.04]} />
              <meshBasicMaterial color="#9a9a9a" />
            </mesh>
          );
        })}
      </group>

      <group ref={clayRef} position={[0, BASE_Y, 0]}>
        <mesh geometry={live.geometry}>
          <meshStandardMaterial color="#d0d0d0" map={texture} roughness={0.85} />
        </mesh>
      </group>

      <mesh ref={bandRef} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <torusGeometry args={[1, 0.022, 10, 96]} />
        <meshBasicMaterial transparent depthWrite={false} />
      </mesh>
    </>
  );
}

/**
 * 이음매(첫 열 = 마지막 열) 법선을 합쳐 매끈하게 만든다.
 * 두 열은 위치가 같지만 따로 계산돼 각자 한쪽 면만 보고 있어, 그냥 두면 세로 줄이 비친다.
 */
function weldSeamNormals(geometry: BufferGeometry, rings: number, segments: number) {
  const attr = geometry.getAttribute("normal") as BufferAttribute;
  const n = attr.array as Float32Array;
  for (let j = 0; j < rings; j++) {
    const p = j * (segments + 1) * 3;
    const q = (j * (segments + 1) + segments) * 3;
    const x = n[p] + n[q];
    const y = n[p + 1] + n[q + 1];
    const z = n[p + 2] + n[q + 2];
    const len = Math.hypot(x, y, z) || 1;
    n[p] = n[q] = x / len;
    n[p + 1] = n[q + 1] = y / len;
    n[p + 2] = n[q + 2] = z / len;
  }
  attr.needsUpdate = true;
}

/** 물레가 도는 게 보이도록 세로 결이 있는 회색 점토 무늬. 매번 같은 무늬가 나오게 고정 씨앗을 쓴다 */
function makeClayTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#b8b8b8";
  g.fillRect(0, 0, 256, 64);
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    const shade = 140 + Math.floor(rand() * 80);
    g.fillStyle = `rgb(${shade},${shade},${shade})`;
    g.fillRect(rand() * 256, 0, 1 + rand() * 5, 64);
  }
  // 물레 자국: 가로로 옅은 줄
  g.fillStyle = "rgba(0,0,0,0.07)";
  for (let y = 0; y < 64; y += 4) g.fillRect(0, y, 256, 1);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  return texture;
}
