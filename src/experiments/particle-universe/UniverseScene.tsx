"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, type RefObject } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Points,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Group,
} from "three";
import { AfterimagePass } from "three/examples/jsm/postprocessing/AfterimagePass.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { frame } from "@/lib/frame";
import type { Vec3 } from "@/lib/gesture/types";
import { defineText, INTL_LOCALE, type Locale } from "@/lib/i18n";
import { universe } from "./config";
import { cameraDistance, predict, UniverseHands, type UHand } from "./hand";
import { Interactions, type Burst, type GuideAction, type Interaction, type Source } from "./interact";
import { QualityGovernor, TIERS } from "./quality";
import { MAX_SOURCES, POINTS_FRAG, POINTS_VERT } from "./shaders";
import { isSupported, KIND_CODE, UniverseSim } from "./sim";
import { add, clamp, mul } from "./vec";
import { VortexSeeds } from "./vortex";

/**
 * 입자 우주의 화면. 손 읽기 → 힘 → 씨앗은 frame.detectCount 가 바뀐 프레임에만 돌리고,
 * 손 위치 내다보기·시뮬레이션·그리기는 매 프레임 한다. 사용법 강조·수치판은 React state 없이 DOM 을 직접 고친다.
 */

const GALAXY_SEED = 16;
/** 인식이 이만큼(초) 멈추면 손이 없는 것으로 본다 (카메라가 멎었을 때 마지막 힘이 남지 않게) */
const STALE_S = 0.5;
const PARALLAX_TAU_S = 0.25;
const UI_EVERY_S = 0.1;
const GLOW_SIZE = 0.55;

export type GuideKey = Exclude<GuideAction, null>;

export const DEBUG_ROWS = ["handA", "handB", "charge", "depth", "scale", "seeds", "count", "fps"] as const;

type DebugKey = (typeof DEBUG_ROWS)[number];

/** 수치판 행 이름 */
export const DEBUG_LABEL = defineText<Record<DebugKey, string>>({
  ko: { handA: "손 1", handB: "손 2", charge: "충전", depth: "상대 깊이", scale: "배율", seeds: "소용돌이", count: "입자", fps: "fps" },
  en: { handA: "Hand 1", handB: "Hand 2", charge: "Charge", depth: "Relative depth", scale: "Scale", seeds: "Vortices", count: "Particles", fps: "fps" },
});

export interface Ui {
  guide: Partial<Record<GuideKey, HTMLLIElement | null>>;
  debug: Partial<Record<DebugKey, HTMLSpanElement | null>>;
}

export const createUi = (): Ui => ({ guide: {}, debug: {} });

export interface Runtime {
  hands: UniverseHands;
  interact: Interactions;
  vortex: VortexSeeds;
  last: Interaction | null;
  lastDetect: number;
  /** 지금 돌고 있는 시뮬레이션. 화면이 만들고 없앤다 */
  sim: UniverseSim | null;
  governor: QualityGovernor;
  /** 시뮬레이션 시각 (초). 자른 dt 를 쌓은 값 */
  timeS: number;
  /** 마지막으로 읽은 손과 그 촬영 시각, 그것을 본 순간의 렌더 시계 */
  uHands: readonly [UHand, UHand] | null;
  lastFrameS: number | null;
  detectClockS: number;
  /** 아직 시뮬레이션에 넘기지 않은 폭발 */
  pending: Burst[];
  fps: number;
  uiClockS: number;
}

export function createRuntime(): Runtime {
  return {
    hands: new UniverseHands(),
    interact: new Interactions(),
    vortex: new VortexSeeds(),
    last: null,
    lastDetect: -1,
    sim: null,
    governor: new QualityGovernor(),
    timeS: 0,
    uHands: null,
    lastFrameS: null,
    detectClockS: -Infinity,
    pending: [],
    fps: 0,
    uiClockS: 0,
  };
}

/** 은하를 처음 상태로: 입자를 제자리에, 배율 1, 씨앗·충전 비움. 손 읽기(깊이 기준)는 그대로 둔다 */
export function resetUniverse(rt: Runtime, sim: UniverseSim | null): void {
  rt.interact.reset();
  rt.vortex.reset();
  rt.last = null;
  rt.pending.length = 0;
  sim?.reset(rt.timeS, 1);
}

const NONE: Source = { kind: "none", pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, charge: 0 };

/** 화면이 쥐고 있는 three 객체 */
export interface View {
  points: Points<BufferGeometry, ShaderMaterial> | null;
  glowTexture: CanvasTexture;
  glows: [Sprite, Sprite];
  srcPos: Vector4[];
  handPos: Vector4[];
  failed: boolean;
}

function makeGlowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new CanvasTexture(c);
}

export function createView(): View {
  const glowTexture = makeGlowTexture();
  const glow = () => {
    const s = new Sprite(
      new SpriteMaterial({
        map: glowTexture,
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: universe.look.handGlow,
      }),
    );
    s.scale.setScalar(GLOW_SIZE);
    s.visible = false;
    return s;
  };
  return {
    points: null,
    glowTexture,
    glows: [glow(), glow()],
    srcPos: Array.from({ length: MAX_SOURCES }, () => new Vector4()),
    handPos: Array.from({ length: MAX_SOURCES }, () => new Vector4()),
    failed: false,
  };
}

const RAMP = ["#ffd27a", "#ff8a3c", "#2fd0c0", "#3c7bff", "#7a4dff"];
const HOT = "#ffe2a8";
const GLOW_COLOR: Record<UHand["shape"], string> = { open: "#9fc4ff", pinch: "#ffd27a", fist: "#ff9a4a" };

export function makePoints(sim: UniverseSim, view: View): Points<BufferGeometry, ShaderMaterial> {
  const L = universe.look;
  const n = sim.size * sim.size;
  const ref = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    ref[i * 2] = ((i % sim.size) + 0.5) / sim.size;
    ref[i * 2 + 1] = (Math.floor(i / sim.size) + 0.5) / sim.size;
  }
  const geometry = new BufferGeometry();
  // 위치는 정점 셰이더가 텍스처에서 읽는다. position 은 개수만 알린다
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(n * 3), 3));
  geometry.setAttribute("ref", new BufferAttribute(ref, 2));
  const toVec = (hex: string) => {
    const c = new Color(hex);
    return new Vector3(c.r, c.g, c.b);
  };
  const material = new ShaderMaterial({
    vertexShader: POINTS_VERT,
    fragmentShader: POINTS_FRAG,
    uniforms: {
      ...sim.shared,
      uPos: { value: sim.positions },
      uVel: { value: sim.velocities },
      uPoint: { value: new Vector3(L.pointPx, L.pointJitter, cameraDistance(universe.camera)) },
      uExposure: { value: L.exposure },
      uSpeedBlue: { value: L.speedBlue },
      uRamp: { value: RAMP.map(toVec) },
      uHotColor: { value: toVec(HOT) },
      uHot: { value: new Vector2(L.hot.radius, L.hot.gain) },
      uSrcPos: { value: view.srcPos },
      uHand: { value: view.handPos },
      uFog: { value: new Vector3(L.fog.near, L.fog.far, L.fog.minBrightness) },
      uShadow: { value: new Vector2(L.shadow.radius, L.shadow.dim) },
    },
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return points;
}

function disposePoints(view: View): void {
  if (!view.points) return;
  view.points.removeFromParent();
  view.points.geometry.dispose();
  view.points.material.dispose();
  view.points = null;
}

const SHAPE_LABEL = defineText<Record<UHand["shape"], string>>({
  ko: { open: "편 손", pinch: "집게", fist: "주먹" },
  en: { open: "Open", pinch: "Pinch", fist: "Fist" },
});

function Universe({
  rtRef,
  uiRef,
  onUnsupported,
  locale,
}: {
  rtRef: RefObject<Runtime>;
  uiRef: RefObject<Ui>;
  onUnsupported: () => void;
  locale: Locale;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const groupRef = useRef<Group>(null);
  const viewRef = useRef<View | null>(null);
  const composerRef = useRef<EffectComposer | null>(null);

  // 후처리: 그리기 → 잔상 → 번짐 → 출력
  useEffect(() => {
    const L = universe.look;
    const composer = new EffectComposer(gl);
    const passes = [
      new RenderPass(scene, camera),
      new AfterimagePass(L.afterimageDamp),
      new UnrealBloomPass(new Vector2(1, 1), L.bloom.strength, L.bloom.radius, L.bloom.threshold),
      new OutputPass(),
    ];
    for (const p of passes) composer.addPass(p);
    composerRef.current = composer;
    return () => {
      composerRef.current = null;
      for (const p of passes) p.dispose();
      composer.dispose();
    };
  }, [gl, scene, camera]);

  // 창 크기·화소 밀도가 바뀌면 후처리 버퍼도 맞춘다 (만든 직후에도 한 번)
  useEffect(() => {
    const composer = composerRef.current;
    if (!composer) return;
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);
  }, [gl, scene, camera, size.width, size.height, dpr]);

  useEffect(() => {
    if (!isSupported(gl)) onUnsupported();
  }, [gl, onUnsupported]);

  useEffect(() => {
    const rt = rtRef.current;
    return () => {
      const view = viewRef.current;
      if (view) {
        disposePoints(view);
        for (const g of view.glows) {
          g.removeFromParent();
          g.material.dispose();
        }
        view.glowTexture.dispose();
        viewRef.current = null;
      }
      rt.sim?.dispose();
      rt.sim = null;
    };
  }, [rtRef]);

  useFrame((state, delta) => {
    const rt = rtRef.current;
    const group = groupRef.current;
    if (!group) return;
    const view = (viewRef.current ??= createView());
    if (view.failed) return;
    for (const g of view.glows) if (!g.parent) group.add(g);

    // ---------- 품질: 단계가 바뀌면 시뮬레이션과 점을 새 크기로 다시 만든다 ----------
    rt.governor.sample(delta);
    const wanted = TIERS[rt.governor.tier];
    if (!rt.sim || rt.sim.size !== wanted || !view.points) {
      try {
        if (!isSupported(gl)) throw new Error("unsupported");
        disposePoints(view);
        rt.sim?.dispose();
        rt.sim = null;
        rt.sim = new UniverseSim(gl, wanted, GALAXY_SEED);
        rt.sim.reset(rt.timeS, rt.last?.scale ?? 1);
        view.points = makePoints(rt.sim, view);
        group.add(view.points);
      } catch {
        view.failed = true;
        onUnsupported();
        return;
      }
    }
    const sim = rt.sim;
    const points = view.points;

    // ---------- 손 읽기 (새 인식 결과가 왔을 때만) ----------
    const clock = state.clock.elapsedTime;
    if (frame.detectCount !== rt.lastDetect) {
      rt.lastDetect = frame.detectCount;
      if (frame.videoSize.width > 0 && frame.videoSize.height > 0) {
        const tS = frame.frameTimeS;
        const dt = rt.lastFrameS === null ? 0 : tS - rt.lastFrameS;
        rt.lastFrameS = tS;
        rt.detectClockS = clock;
        const viewport = { width: state.size.width, height: state.size.height };
        const hands = rt.hands.update(frame.hands, frame.videoSize, viewport, tS);
        rt.uHands = hands;
        const it = rt.interact.update(hands, dt);
        rt.vortex.update(hands, it.sources, dt);
        rt.last = it;
        for (const b of it.bursts) rt.pending.push(b);
      }
    }

    // ---------- 매 프레임: 손 위치를 지금 시각으로 내다본다 ----------
    const sinceDetect = clock - rt.detectClockS;
    const live = sinceDetect <= STALE_S && rt.last !== null && rt.uHands !== null;
    const nowS = (rt.lastFrameS ?? 0) + Math.max(0, sinceDetect);
    const ahead = clamp(sinceDetect, 0, universe.hand.maxAheadS);
    const handAt: (Vec3 | null)[] = [null, null];
    const sources: [Source, Source] = [NONE, NONE];
    if (live) {
      for (let i = 0; i < 2; i++) {
        const h = rt.uHands![i];
        if (h.visible) handAt[i] = predict(h, nowS, universe.hand.maxAheadS);
        const s = rt.last!.sources[i];
        if (s.kind === "none") continue;
        // 합쳐진 블랙홀은 두 손의 가운데라 제 속도로, 나머지는 그 손이 내다본 자리로
        const pos = s.kind !== "merged" && handAt[i] ? handAt[i]! : add(s.pos, mul(s.vel, ahead));
        sources[i] = { ...s, pos };
      }
    }
    const scale = rt.last?.scale ?? 1;

    // ---------- 시뮬레이션 ----------
    const dt = Math.min(delta, universe.physics.maxDt);
    if (dt > 0) {
      rt.timeS += dt;
      // 폭발은 생긴 뒤 첫 step 한 번에만 넘긴다
      if (sim.step({ timeS: rt.timeS, dt, scale, sources, bursts: rt.pending, seeds: rt.vortex.seeds })) {
        rt.pending.length = 0;
      }
    }

    // ---------- 그리기 ----------
    const u = points.material.uniforms;
    u.uPos.value = sim.positions;
    u.uVel.value = sim.velocities;
    (u.uPoint.value as Vector3).x = universe.look.pointPx * state.viewport.dpr;
    let px = 0;
    let py = 0;
    let seen = 0;
    for (let i = 0; i < 2; i++) {
      const s = sources[i];
      view.srcPos[i].set(s.pos.x, s.pos.y, s.pos.z, KIND_CODE[s.kind]);
      const p = handAt[i];
      const glow = view.glows[i];
      glow.visible = p !== null;
      if (p) {
        view.handPos[i].set(p.x, p.y, p.z, 1);
        glow.position.set(p.x, p.y, p.z);
        glow.material.color.set(GLOW_COLOR[rt.uHands![i].shape]);
        px += p.x;
        py += p.y;
        seen++;
      } else view.handPos[i].set(0, 0, 0, 0);
    }

    // 손이 있는 쪽 반대로 카메라가 살짝 움직여 앞뒤 입자가 어긋나 보인다
    const D = cameraDistance(universe.camera);
    const tx = seen ? -clamp(px / seen, -1.5, 1.5) * universe.look.parallax : 0;
    const ty = seen ? -clamp(py / seen, -1.5, 1.5) * universe.look.parallax : 0;
    const k = 1 - Math.exp(-Math.min(delta, 0.1) / PARALLAX_TAU_S);
    const cam = state.camera;
    cam.position.x += (tx - cam.position.x) * k;
    cam.position.y += (ty - cam.position.y) * k;
    cam.position.z = D;
    cam.lookAt(0, 0, 0);

    const composer = composerRef.current;
    if (composer) composer.render(delta);
    else state.gl.render(state.scene, cam);

    // ---------- 사용법 강조·수치판 (0.1초마다, DOM 직접) ----------
    if (delta > 0 && delta < 1) rt.fps += (1 / delta - rt.fps) * 0.1;
    if (clock - rt.uiClockS < UI_EVERY_S) return;
    rt.uiClockS = clock;
    const ui = uiRef.current;
    const guide = live ? rt.last!.guide : null;
    for (const key of Object.keys(ui.guide) as GuideKey[]) ui.guide[key]?.toggleAttribute("data-active", guide === key);
    const d = ui.debug;
    if (d.fps) {
      const hand = (i: number) => {
        const h = live ? rt.uHands![i] : null;
        return h?.visible ? SHAPE_LABEL[locale][h.shape] : "-";
      };
      const set = (key: DebugKey, text: string) => {
        const el = d[key];
        if (el && el.textContent !== text) el.textContent = text;
      };
      set("handA", hand(0));
      set("handB", hand(1));
      set("charge", Math.max(sources[0].charge, sources[1].charge).toFixed(2));
      set("depth", handAt.map((p) => (p ? p.z.toFixed(2) : "-")).join(" / "));
      set("scale", scale.toFixed(2));
      set("seeds", String(rt.vortex.seeds.filter((s) => s.strength > 0).length));
      set("count", (sim.size * sim.size).toLocaleString(INTL_LOCALE[locale]));
      set("fps", rt.fps.toFixed(0));
    }
  }, 1);

  return <group ref={groupRef} />;
}

export function UniverseScene(props: {
  rtRef: RefObject<Runtime>;
  uiRef: RefObject<Ui>;
  onUnsupported: () => void;
  /** Canvas 안은 별도 렌더러라 언어를 속성으로 넘긴다 */
  locale: Locale;
}) {
  return (
    <Canvas
      flat
      camera={{ position: [0, 0, cameraDistance(universe.camera)], fov: universe.camera.fovDeg, near: 0.01, far: 50 }}
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: false }}
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
    >
      <Universe {...props} />
    </Canvas>
  );
}
