"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  SRGBColorSpace,
  ShaderMaterial,
  TextureLoader,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
  type Sprite,
  type Texture,
} from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { defineText, type Locale } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/react";
import { LM } from "@/lib/gesture/features";
import { videoToScreen } from "@/lib/gesture/mapping";
import { OneEuroFilter2D } from "@/lib/gesture/one-euro";
import type { PokePhase, PokeRejectReason } from "@/lib/gesture/poke";
import type { Size, Vec2 } from "@/lib/gesture/types";
import type { Borders } from "./borders";
import { GlobeControls, type ControlsFrame, type GlobeAction } from "./controls";
import { countryByCode, focusOf, localizeCountry, localizeTerritory, territoryByCode } from "./countries";
import { territoryLabel } from "./format";
import { cameraDistance, deg, globeWorldX, latLonToUnit, rad, radPerPx } from "./geo";
import { HandReader, type GlobeHand } from "./hand";
import { Orbit } from "./orbit";
import { makePicker, type PickHit } from "./pick";
import {
  globeEuler,
  hoverGlowCode,
  markerPoly,
  ringPositions,
  selectTarget,
  sparkleScale,
  SPHERE_PHI_START,
  textureFor,
} from "./scene-helpers";
import type { HandShape } from "./shape";

/**
 * 손짓 지구본 R3F 장면과 매 프레임 루프.
 * 손 읽기 → 조작 → 보기 상태는 frame.detectCount 가 바뀐 프레임에만 돌리고, 보기 상태(관성·날아가기)는
 * 매 프레임 진행한다. 커서·이름표·사용법 강조·수치판은 React state 없이 DOM 을 직접 고친다.
 */

const O = config.globe.orbit;
const PICK_OPTS = {
  fovDeg: O.fovDeg,
  fill: O.fill,
  minPickPx: config.globe.pick.minPickPx,
  smallDeg: config.globe.pick.smallDeg,
  coastPx: config.globe.pick.coastPx,
};

/** 국경선을 띄우는 반지름 (지구 1) */
const BORDER_LIFT = 1.002;
/** 랜드마크 반짝임 반지름 */
const SPARKLE_LIFT = 1.01;
/** 대기 반지름 */
const ATMOSPHERE_R = 1.03;
/** 다각형이 없는 나라 표시 고리의 각반지름(도) */
const MARKER_DEG = 0.5;
/** 반짝임 기본 지름(px). 배율과 상관없이 화면에서 같은 크기로 보이게 한다 */
const SPARKLE_PX = 30;
/** 이름표를 손끝에서 띄우는 거리(px) */
const LABEL_DX = 18;
const LABEL_DY = -22;

/** 수치판 값 글자 (D 키) */
const SCENE_TEXT = defineText<{
  shape: Record<HandShape, string>;
  settling: string;
  phase: Record<PokePhase, string>;
  reject: Record<PokeRejectReason, string>;
}>({
  ko: {
    shape: { open: "편 손", pinch: "집게", point: "가리키기", rest: "쉼" },
    settling: " (바뀌는 중)",
    phase: { idle: "대기", pushing: "미는 중", cooldown: "쉬는 중" },
    reject: { drift: "손끝 이동", timeout: "시간 초과", "pointing-off": "가리키기 풀림", lost: "손 놓침" },
  },
  en: {
    shape: { open: "open", pinch: "pinch", point: "point", rest: "rest" },
    settling: " (changing)",
    phase: { idle: "idle", pushing: "pushing", cooldown: "cooldown" },
    reject: { drift: "tip drifted", timeout: "timed out", "pointing-off": "stopped pointing", lost: "hand lost" },
  },
});

/** 수치판 행. 값은 매 프레임 <span> 의 textContent 로 직접 고친다 */
export const DEBUG_ROWS = [
  { key: "shape", label: { ko: "손 모양", en: "Hand shape" } },
  { key: "curls", label: { ko: "접힘 검·중·약·새", en: "Curl I·M·R·P" } },
  { key: "thumbOut", label: { ko: "thumbOut", en: "thumbOut" } },
  { key: "pinchRatio", label: { ko: "pinchRatio", en: "pinchRatio" } },
  { key: "zoom", label: { ko: "배율", en: "Zoom" } },
  { key: "front", label: { ko: "정면 위경도", en: "Center lat/lon" } },
  { key: "poke", label: { ko: "찌르기", en: "Poke" } },
  { key: "reject", label: { ko: "마지막 거절", en: "Last rejection" } },
] as const satisfies readonly { key: string; label: Record<Locale, string> }[];
export type DebugKey = (typeof DEBUG_ROWS)[number]["key"];

/** 사용법 카드에서 밝힐 줄 */
export type GuideAction = Exclude<GlobeAction, "none">;

/** 화면과 단축키가 함께 보는 상태. 매 프레임 바뀌므로 React state 가 아니라 ref 에 둔다 */
export interface Sim {
  orbit: Orbit;
  controls: GlobeControls;
  reader: HandReader;
  borders: Borders | null;
  textureReady: boolean;
  /** React 의 selected 와 같은 값. 매 프레임 루프가 읽는다 */
  selected: string | null;
  lastDetect: number;
  hand: GlobeHand | null;
  cf: ControlsFrame | null;
  /** 엄지 끝(뷰포트 px, 필터 후). 핀치 커서용 */
  thumb: Vec2 | null;
  thumbFilter: OneEuroFilter2D;
}

/** 매 프레임 고치는 DOM 요소들 */
export interface Ui {
  palm: HTMLDivElement | null;
  pinch: HTMLDivElement | null;
  point: HTMLDivElement | null;
  label: HTMLParagraphElement | null;
  guide: Partial<Record<GuideAction, HTMLLIElement | null>>;
  debug: Partial<Record<DebugKey, HTMLSpanElement | null>>;
}

export function createSim(): Sim {
  const orbit = new Orbit(O);
  return {
    orbit,
    controls: new GlobeControls(orbit),
    reader: new HandReader(),
    borders: null,
    textureReady: false,
    selected: null,
    lastDetect: -1,
    hand: null,
    cf: null,
    thumb: null,
    thumbFilter: new OneEuroFilter2D(config.globe.filter),
  };
}

export function createUi(): Ui {
  return { palm: null, pinch: null, point: null, label: null, guide: {}, debug: {} };
}

type SetSelected = (code: string | null) => void;

/** 나라 선택: 카드를 바꾸고 그 나라로 날아간다. 찍기(가리키기) 중에만 불리므로 끌기·핀치와 겹치지 않는다. */
export function selectCountry(sim: Sim, code: string, viewportH: number, setSelected: SetSelected): void {
  const c = countryByCode(code);
  if (!c || !sim.borders) return;
  sim.selected = code;
  setSelected(code);
  sim.orbit.flyTo(selectTarget(c, sim.borders, sim.orbit.view, viewportH, O), frame.frameTimeS);
}

/** 카드 닫기: 카드는 바로 닫고, 지구는 가운데로 미끄러진다 (보던 곳·배율·관성·끌기는 그대로). */
export function closeCard(sim: Sim, setSelected: SetSelected): void {
  if (sim.selected === null) return;
  sim.selected = null;
  sim.orbit.setOffsetTarget(0);
  setSelected(null);
}

/** 처음 시점: 선택 해제, 배율·회전 초기화(한반도 정면). Orbit.reset 이 끌기·핀치도 지운다. */
export function resetView(sim: Sim, setSelected: SetSelected): void {
  sim.orbit.reset();
  sim.controls.reset();
  sim.selected = null;
  setSelected(null);
}

export function GlobeScene({
  simRef,
  uiRef,
  ready,
  setSelected,
  onTexture,
}: {
  simRef: RefObject<Sim>;
  uiRef: RefObject<Ui>;
  ready: boolean;
  setSelected: SetSelected;
  onTexture: (ok: boolean) => void;
}) {
  // Canvas 안은 다른 React 렌더러라 언어는 밖에서 읽어 넘긴다
  const locale = useLocale();
  return (
    <Canvas
      camera={{ position: [0, 0, cameraDistance(1, O)], fov: O.fovDeg, near: 0.01, far: 50 }}
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true }}
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
    >
      <Globe
        simRef={simRef}
        uiRef={uiRef}
        ready={ready}
        locale={locale}
        setSelected={setSelected}
        onTexture={onTexture}
      />
    </Canvas>
  );
}

/** 테두리 빛 한 벌: 가는 선(core)과, 선택한 나라에만 넓게 번지는 빛(halo) */
interface Glow {
  core: LineSegments2;
  halo: LineSegments2 | null;
  /** 아직 나라를 고르기 전에 끼워 두는 빈 선 */
  empty: LineSegmentsGeometry;
  code: string | null;
}

function createGlow(opacity: number, widthPx: number, halo: boolean): Glow {
  const empty = new LineSegmentsGeometry();
  const line = (color: number, linewidth: number, alpha: number, order: number) => {
    const m = new LineMaterial({
      color,
      linewidth,
      transparent: true,
      opacity: alpha,
      depthWrite: false,
      blending: AdditiveBlending,
      // 톤 매핑(ACES)을 거치면 흰 선이 회색으로 죽는다
      toneMapped: false,
    });
    const l = new LineSegments2(empty, m);
    l.visible = false;
    l.renderOrder = order;
    return l;
  };
  return {
    core: line(0xffffff, widthPx, opacity, 3),
    halo: halo ? line(0x8cc8ff, widthPx * 4, opacity * 0.35, 2) : null,
    empty,
    code: null,
  };
}

function showGlow(g: Glow, code: string | null, geometryFor: (code: string) => LineSegmentsGeometry): void {
  if (g.code === code) return;
  g.code = code;
  for (const l of [g.core, g.halo]) {
    if (!l) continue;
    l.visible = code !== null;
    if (code) l.geometry = geometryFor(code);
  }
}

/** 나라 테두리 선 좌표. 다각형이 없는 나라는 대표점에 작은 고리 */
function borderPositions(code: string, borders: Borders): Float32Array {
  const f = borders.byCode.get(code);
  if (!f) {
    const c = countryByCode(code);
    if (!c) return new Float32Array(0);
    const fo = focusOf(c);
    return ringPositions(markerPoly(fo.lat, fo.lon, MARKER_DEG), BORDER_LIFT);
  }
  const parts = f.polys.map((p) => ringPositions(p, BORDER_LIFT));
  const out = new Float32Array(parts.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of parts) {
    out.set(a, at);
    at += a.length;
  }
  return out;
}

/** 랜드마크 반짝임용 빛 텍스처: 둥근 빛 + 옅은 십자 */
function makeSparkleTexture(): CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const h = size / 2;
  const g = ctx.createRadialGradient(h, h, 0, h, h, h);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,244,214,0.85)");
  g.addColorStop(0.45, "rgba(255,220,150,0.25)");
  g.addColorStop(1, "rgba(255,220,150,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "lighter";
  for (const [w, hgt] of [
    [size, 3],
    [3, size],
  ]) {
    const lg = ctx.createRadialGradient(h, h, 0, h, h, h);
    lg.addColorStop(0, "rgba(255,255,255,0.7)");
    lg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(h - w / 2, h - hgt / 2, w, hgt);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** 반지름 1.03 구의 안쪽 면에 그리는 대기. 지구 가장자리 바로 밖이 가장 밝고 바깥으로 갈수록 옅어진다 */
function makeAtmosphere(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    // 안쪽 면(먼 쪽)에서 −n·v 는 지구 가장자리(충돌 거리 1)에서 약 0.24, 대기 바깥 끝에서 0 이다.
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float f = clamp(-dot(normalize(vNormal), normalize(vView)) * 4.0, 0.0, 1.0);
        float a = pow(f, 2.0);
        gl_FragColor = vec4(vec3(0.38, 0.62, 1.0) * a, a);
      }
    `,
  });
}

const put = (el: HTMLElement | null | undefined, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

const place = (el: HTMLElement, p: Vec2) => {
  el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
};

const hoverLabel = (hit: PickHit | null, locale: Locale): string | null => {
  if (!hit) return null;
  if (hit.kind === "country") {
    const c = countryByCode(hit.code);
    return c ? localizeCountry(c, locale).name : null;
  }
  if (hit.kind === "territory") {
    const t = territoryByCode(hit.code);
    return t ? territoryLabel(localizeTerritory(t, locale), locale) : null;
  }
  return null;
};

/** 손 읽기와 같은 손의 엄지 끝을 뷰포트 px 로 (필터 후) */
function thumbOf(sim: Sim, hand: GlobeHand | null, viewport: Size, tS: number): Vec2 | null {
  if (!hand) {
    sim.thumbFilter.reset();
    return null;
  }
  let best: (typeof frame.hands)[number] | null = null;
  for (const h of frame.hands) if (h.handedness === hand.handedness && (!best || h.score > best.score)) best = h;
  if (!best) {
    sim.thumbFilter.reset();
    return null;
  }
  const raw = videoToScreen(best.landmarks[LM.THUMB_TIP], frame.videoSize, viewport);
  return sim.thumbFilter.filter(raw, tS * 1000);
}

function Globe({
  simRef,
  uiRef,
  ready,
  locale,
  setSelected,
  onTexture,
}: {
  simRef: RefObject<Sim>;
  uiRef: RefObject<Ui>;
  ready: boolean;
  locale: Locale;
  setSelected: SetSelected;
  onTexture: (ok: boolean) => void;
}) {
  const gl = useThree((s) => s.gl);
  const groupRef = useRef<Group>(null);
  const earthRef = useRef<Mesh>(null);
  const sparkleRef = useRef<Sprite>(null);

  const atmosphere = useMemo(() => makeAtmosphere(), []);
  const sparkleTexture = useMemo(() => makeSparkleTexture(), []);
  const glows = useMemo(
    () => ({
      hover: createGlow(0.35, 1.5, false),
      selected: createGlow(1, 2, true),
      cache: new Map<string, LineSegmentsGeometry>(),
    }),
    [],
  );

  useEffect(
    () => () => {
      atmosphere.dispose();
      sparkleTexture.dispose();
      for (const g of [glows.hover, glows.selected]) {
        for (const l of [g.core, g.halo]) l?.material.dispose();
        g.empty.dispose();
      }
      for (const geo of glows.cache.values()) geo.dispose();
      glows.cache.clear();
    },
    [atmosphere, sparkleTexture, glows],
  );

  // 위성 사진: 8k 를 올릴 수 없는 GPU 는 4k. 8k 를 못 받으면 4k 로 한 번 더 시도한다
  useEffect(() => {
    let alive = true;
    let loaded: Texture | null = null;
    const sim = simRef.current;
    const earth = earthRef.current;
    const loader = new TextureLoader();
    const load = (url: string, fallback: string | null) => {
      loader.load(
        url,
        (t) => {
          if (!alive) {
            t.dispose();
            return;
          }
          t.colorSpace = SRGBColorSpace;
          t.anisotropy = gl.capabilities.getMaxAnisotropy();
          loaded = t;
          const mesh = earthRef.current;
          if (mesh) {
            const m = mesh.material as MeshBasicMaterial;
            m.map = t;
            m.needsUpdate = true;
          }
          onTexture(true);
        },
        undefined,
        () => {
          if (!alive) return;
          if (fallback) load(fallback, null);
          else onTexture(false);
        },
      );
    };
    const first = textureFor(gl.capabilities.maxTextureSize);
    load(first, first === "/globe/earth-4k.jpg" ? null : "/globe/earth-4k.jpg");
    return () => {
      alive = false;
      // StrictMode 의 두 번째 마운트가 다시 받을 때까지 버린 텍스처를 가리키지 않게
      const m = earth?.material as MeshBasicMaterial | undefined;
      if (m && loaded && m.map === loaded) m.map = null;
      sim.textureReady = false;
      loaded?.dispose();
    };
  }, [gl, onTexture, simRef]);

  useFrame((state, delta) => {
    const sim = simRef.current;
    const ui = uiRef.current;
    const { orbit } = sim;
    const viewport: Size = { width: state.size.width, height: state.size.height };
    const borders = sim.borders;

    // ---------- 손 → 조작 (지구가 보이고, 새 인식 결과가 있을 때만) ----------
    if (borders && sim.textureReady && frame.detectCount !== sim.lastDetect) {
      sim.lastDetect = frame.detectCount;
      const tS = frame.frameTimeS;
      const hand = sim.reader.update(frame.hands, frame.videoSize, viewport, tS);
      // 고르기는 가리킬 때만 필요하므로 처음 부를 때 만든다
      let picker: ((p: Vec2) => PickHit) | null = null;
      const pick = (p: Vec2) => (picker ??= makePicker(borders, orbit.view, viewport, PICK_OPTS))(p);
      const cf = sim.controls.update(hand, pick, viewport, tS);
      sim.hand = hand;
      sim.cf = cf;
      sim.thumb = thumbOf(sim, hand, viewport, tS);
      for (const e of cf.events) {
        if (e.type === "select") selectCountry(sim, e.code, viewport.height, setSelected);
        else closeCard(sim, setSelected);
      }
    }

    orbit.step(Math.min(delta, 0.1), frame.frameTimeS);

    // ---------- 카메라·지구 ----------
    const v = orbit.view;
    state.camera.position.set(0, 0, cameraDistance(v.zoom, O));
    const group = groupRef.current;
    if (group) {
      group.position.set(globeWorldX(v, viewport, O), 0, 0);
      group.rotation.set(...globeEuler(v));
    }

    // ---------- 테두리 빛 ----------
    if (borders) {
      const geometryFor = (code: string) => {
        let g = glows.cache.get(code);
        if (!g) {
          g = new LineSegmentsGeometry();
          g.setPositions(borderPositions(code, borders));
          glows.cache.set(code, g);
        }
        return g;
      };
      const hover = sim.cf?.hover;
      const hoverCode = hoverGlowCode(hover ?? null, sim.selected);
      showGlow(glows.hover, hoverCode, geometryFor);
      showGlow(glows.selected, sim.selected, geometryFor);
    }

    // ---------- 랜드마크 반짝임 ----------
    const sparkle = sparkleRef.current;
    if (sparkle) {
      const c = sim.selected ? countryByCode(sim.selected) : undefined;
      sparkle.visible = !!c;
      if (c) {
        const u = latLonToUnit(rad(c.landmark.lat), rad(c.landmark.lon));
        sparkle.position.set(u.x * SPARKLE_LIFT, u.y * SPARKLE_LIFT, u.z * SPARKLE_LIFT);
        const s = SPARKLE_PX * radPerPx(v.zoom, viewport.height, O) * sparkleScale(performance.now() / 1000);
        sparkle.scale.set(s, s, 1);
      }
    }

    paintOverlay(sim, ui, locale);
  });

  return (
    <group ref={groupRef} visible={ready}>
      <mesh ref={earthRef}>
        <sphereGeometry args={[1, 160, 80, SPHERE_PHI_START]} />
        {/* 빛을 받지 않는 재질: 앞면 어디서나 사진 밝기 그대로 */}
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      <mesh material={atmosphere}>
        <sphereGeometry args={[ATMOSPHERE_R, 96, 48]} />
      </mesh>
      <primitive object={glows.hover.core} />
      <primitive object={glows.selected.halo!} />
      <primitive object={glows.selected.core} />
      <sprite ref={sparkleRef} visible={false} renderOrder={4}>
        <spriteMaterial
          map={sparkleTexture}
          blending={AdditiveBlending}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
    </group>
  );
}

/** 커서·이름표·사용법 강조·수치판 */
function paintOverlay(sim: Sim, ui: Ui, locale: Locale): void {
  const t = SCENE_TEXT[locale];
  const hand = sim.hand;
  const cf = sim.cf;
  const shape = hand?.shape ?? "rest";

  if (ui.palm) {
    ui.palm.toggleAttribute("data-visible", shape === "open");
    if (hand && shape === "open") place(ui.palm, hand.palm);
    ui.palm.toggleAttribute("data-active", cf?.action === "rotate");
  }

  if (ui.pinch) {
    const show = shape === "pinch" && !!hand && !!sim.thumb;
    ui.pinch.toggleAttribute("data-visible", show);
    if (show) {
      const a = sim.thumb!;
      const b = hand!.tip;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ui.pinch.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0) rotate(${ang.toFixed(3)}rad)`;
      ui.pinch.style.width = `${len.toFixed(1)}px`;
      ui.pinch.toggleAttribute("data-active", cf?.action === "zoom");
    }
  }

  if (ui.point) {
    const show = shape === "point" && !!hand;
    ui.point.toggleAttribute("data-visible", show);
    if (show) {
      place(ui.point, hand!.tip);
      const onCountry = cf?.hover?.kind === "country";
      ui.point.toggleAttribute("data-target", onCountry);
      ui.point.toggleAttribute("data-pushing", cf?.pokePhase === "pushing");
      ui.point.style.setProperty("--p", (onCountry ? (cf?.dwellProgress ?? 0) : 0).toFixed(3));
    }
  }

  if (ui.label) {
    const text = hand && shape === "point" ? hoverLabel(cf?.hover ?? null, locale) : null;
    ui.label.toggleAttribute("data-visible", text !== null);
    if (text !== null && hand) {
      put(ui.label, text);
      place(ui.label, { x: hand.tip.x + LABEL_DX, y: hand.tip.y + LABEL_DY });
    }
  }

  const action = cf?.action ?? "none";
  for (const key of ["rotate", "zoom", "point"] as const) {
    ui.guide[key]?.toggleAttribute("data-active", action === key);
  }

  const d = ui.debug;
  if (d.shape) {
    const f = hand?.features;
    const v = sim.orbit.view;
    put(d.shape, hand ? `${t.shape[hand.shape]}${hand.settling ? t.settling : ""}` : "-");
    put(
      d.curls,
      f ? [f.curls.index, f.curls.middle, f.curls.ring, f.curls.pinky].map((c) => c.toFixed(2)).join(" ") : "-",
    );
    put(d.thumbOut, f ? f.thumbOut.toFixed(2) : "-");
    put(d.pinchRatio, f ? f.pinchRatio.toFixed(2) : "-");
    put(d.zoom, `×${v.zoom.toFixed(2)}`);
    put(d.front, `${deg(v.lat).toFixed(1)}°, ${deg(v.lon).toFixed(1)}°`);
    put(d.poke, cf ? t.phase[cf.pokePhase] : "-");
    put(d.reject, cf?.lastReject ? t.reject[cf.lastReject] : "-");
  }
}
