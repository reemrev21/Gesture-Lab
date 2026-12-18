"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Quaternion, Vector3, type Camera, type Group, type Material, type Mesh, type PerspectiveCamera, type PointLight } from "three";
import { GalleryHands } from "@/experiments/air-gallery/hands";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";
import { HANDS, type Hand } from "@/lib/gesture/two-hand";
import { DEFAULT_LOCALE, defineText, type Locale } from "@/lib/i18n";
import type { Size } from "@/lib/gesture/types";
import { ArtifactModel, ModelBoundary, preloadModel, toThreeQuat, useRestOffset } from "./ArtifactModel";
import { ARTIFACTS, localizeArtifact } from "./artifacts";
import { MuseumControls, type ControlOutput } from "./controls";
import { MuseumFlow, type Scene, type Space } from "./flow";
import {
  artifactCenter,
  blendPose,
  corridorSpots,
  domeSpots,
  entrancePose,
  hallOrder,
  hallPose,
  selectable,
  viewPose,
  type CameraPose,
  type Spot,
} from "./layout";
import { ADVANCE_ANCHOR, Corridor, DomeHall, DOOR_ANCHORS, EnvironmentMap, Entrance, PEDESTAL_PICK_RADIUS, type Anchor } from "./rooms";
import { targetKey, type ScreenTarget, type TargetId } from "./targets";
import { quatFromEulerDeg, Trackball } from "./trackball";

/**
 * 허공 박물관 3D 장면. 손 읽기 → 조작은 frame.detectCount 가 바뀐 프레임에만, 카메라·관성·연출은 매 프레임.
 * React 는 장면(Scene)이 바뀔 때만 다시 그린다. 손별 커서·이름표·디버그 줄은 ref 로 DOM 을 바로 고친다.
 */

const M = config.museum;
const L = M.layout;

/** 감상 화면을 걷어 내는 시간 */
const LEAVE_S = 0.4;
/** 회랑 끝에서 첫 구역으로 돌아올 때 하얗게 덮였다 걷히는 시간 */
const WRAP_FADE_S = 0.5;
/** 돌아올 때 카메라가 앞으로 미끄러지는 거리 (m) */
const WRAP_SLIDE_M = 3;

export const HALL_ORDER = hallOrder(ARTIFACTS);
export const SPOTS: Record<Space, Spot[]> = {
  dome: domeSpots(HALL_ORDER, L),
  corridor: corridorSpots(HALL_ORDER, L),
};
const spotOf = (space: Space, artifact: number) => SPOTS[space].find((s) => s.artifact === artifact)!;

export interface MuseumSim {
  flow: MuseumFlow;
  ball: Trackball;
  controls: MuseumControls;
  hands: GalleryHands;
  /** 매 프레임 다시 채우는 배열 */
  targets: ScreenTarget[];
  last: ControlOutput | null;
}

export interface MuseumUiRefs {
  /** 손별 커서 (편 손 = 빈 고리, 집으면 채움, 놓침 유예 = 점선) */
  cursors: Record<Hand, RefObject<HTMLDivElement | null>>;
  label: RefObject<HTMLDivElement | null>;
  debug: RefObject<HTMLDivElement | null>;
  fade: RefObject<HTMLDivElement | null>;
  /** 이름표 글의 언어 */
  locale: Locale;
  /** 사용법 카드 밝히기 (바뀔 때만) */
  onAction(a: ControlOutput["action"]): void;
  /** 감상용 고해상도 모델을 다 받았을 때 */
  onHiLoaded?(artifact: number): void;
}

/** AirMuseum 이 useState(() => createMuseumSim(...)) 로 한 번 만든다. 장면이 바뀌면 조작 묶음 → onScene 순으로 알린다 */
export function createMuseumSim(onScene: (s: Scene, prev: Scene) => void, locale: Locale = DEFAULT_LOCALE): MuseumSim {
  const ball = new Trackball(M.view, { x: 0, y: 0, z: 0, w: 1 });
  const hooks: { controls: MuseumControls | null } = { controls: null };
  const flow = new MuseumFlow({ transitionS: M.flow.transitionS, backCooldownS: M.flow.backCooldownS }, (s, prev) => {
    hooks.controls?.onSceneChange(s);
    onScene(s, prev);
  });
  const controls = new MuseumControls(flow, ball, (space) => SPOTS[space]);
  controls.locale = locale;
  hooks.controls = controls;
  return {
    flow,
    ball,
    controls,
    hands: new GalleryHands(M.gesture.filter),
    targets: [],
    last: null,
  };
}

// ── 카메라 ───────────────────────────────────────────────

function poseFor(s: Scene, yaw: number, aspect: number): CameraPose {
  if (s.kind === "entrance") return entrancePose(L);
  if (s.kind === "hall") return hallPose(s.space, s.section, s.space === "dome" ? yaw : 0, L);
  return viewPose(spotOf(s.space, s.artifact), M.view, L, aspect);
}

/** 회랑 마지막 구역 → 첫 구역 */
function isWrap(prev: Scene, s: Scene): boolean {
  return prev.kind === "hall" && s.kind === "hall" && prev.space === "corridor" && s.space === "corridor" && s.section < prev.section;
}

const shiftZ = (p: CameraPose, dz: number): CameraPose => ({
  position: [p.position[0], p.position[1], p.position[2] + dz],
  target: [p.target[0], p.target[1], p.target[2] + dz],
  fovDeg: p.fovDeg,
});

function applyPose(camera: Camera, p: CameraPose) {
  camera.position.set(...p.position);
  camera.lookAt(...p.target);
  const pc = camera as PerspectiveCamera;
  if (pc.isPerspectiveCamera && Math.abs(pc.fov - p.fovDeg) > 1e-4) {
    pc.fov = p.fovDeg;
    pc.updateProjectionMatrix();
  }
  camera.updateMatrixWorld();
}

// ── 대상 투영 ────────────────────────────────────────────

const v1 = new Vector3();
const v2 = new Vector3();
const right = new Vector3();

function anchorsFor(s: Scene): [TargetId, Anchor][] {
  if (s.kind === "entrance") return Object.entries(DOOR_ANCHORS) as [TargetId, Anchor][];
  if (s.kind !== "hall") return [];
  const out: [TargetId, Anchor][] = selectable(s.space, s.section, SPOTS[s.space]).map((a) => [
    `pedestal:${a}`,
    { position: artifactCenter(spotOf(s.space, a), L), radius: PEDESTAL_PICK_RADIUS },
  ]);
  if (s.space === "corridor") out.push(["advance", ADVANCE_ANCHOR]);
  return out;
}

/** 앵커를 뷰포트 px 로. 반지름은 앵커에서 카메라 오른쪽으로 radius 만큼 떨어진 점까지의 화면 거리. 카메라 뒤는 뺀다 */
function fillTargets(out: ScreenTarget[], s: Scene, camera: Camera, viewport: Size) {
  out.length = 0;
  right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  for (const [id, a] of anchorsFor(s)) {
    v1.set(...a.position).project(camera);
    if (v1.z > 1) continue;
    v2.set(...a.position).addScaledVector(right, a.radius).project(camera);
    const x = ((v1.x + 1) / 2) * viewport.width;
    const y = ((1 - v1.y) / 2) * viewport.height;
    const x2 = ((v2.x + 1) / 2) * viewport.width;
    const y2 = ((1 - v2.y) / 2) * viewport.height;
    out.push({ id, key: targetKey(id), x, y, r: Math.hypot(x2 - x, y2 - y) });
  }
}

// ── DOM ──────────────────────────────────────────────────

const TEXT = defineText({
  ko: { advance: "더 안쪽으로", releaseToBack: "놓으면 물러납니다" },
  en: { advance: "Go further in", releaseToBack: "Let go to step back" },
});

function hoverLabel(t: ScreenTarget | null, locale: Locale): string | null {
  if (!t) return null;
  if (t.id === "advance") return TEXT[locale].advance;
  if (t.id.startsWith("pedestal:")) return localizeArtifact(ARTIFACTS[Number(t.id.slice("pedestal:".length))], locale).name;
  return null;
}

function paintUi(ui: MuseumUiRefs, out: ControlOutput) {
  for (const hand of HANDS) {
    const el = ui.cursors[hand].current;
    if (!el) continue;
    const c = out.cursors[hand];
    if (el.dataset.state !== c.state) el.dataset.state = c.state;
    if (c.state !== "hidden") el.style.transform = `translate3d(${c.point.x}px, ${c.point.y}px, 0) translate(-50%, -50%)`;
  }
  const label = ui.label.current;
  if (label) {
    const text = out.backArmed ? TEXT[ui.locale].releaseToBack : hoverLabel(out.hover, ui.locale);
    let at: { x: number; y: number } | null = null;
    if (out.backArmed) {
      const shown = HANDS.filter((h) => out.cursors[h].state !== "hidden").map((h) => out.cursors[h].point);
      if (shown.length > 0) at = { x: shown.reduce((s, p) => s + p.x, 0) / shown.length, y: Math.min(...shown.map((p) => p.y)) - 24 };
    } else if (out.hover) {
      at = { x: out.hover.x, y: out.hover.y - out.hover.r - 10 };
    }
    if (text && at) {
      if (label.textContent !== text) label.textContent = text;
      label.style.transform = `translate3d(${at.x}px, ${at.y}px, 0) translate(-50%, -100%)`;
      label.style.opacity = "1";
    } else {
      label.style.opacity = "0";
    }
  }
  if (ui.debug.current) ui.debug.current.textContent = out.debug;
}

// ── 감상 ─────────────────────────────────────────────────

/** Rig 가 매 프레임 써 넣고 감상 그룹·조명이 읽는 값 */
interface SceneFx {
  /** 지금 전환(카메라 비행)의 진행 0..1 (전환이 없으면 1) */
  k: number;
}

const Y = new Vector3(0, 1, 0);

function ViewArtifact({ artifact, space, active, simRef, fxRef, onLoaded }: { artifact: number; space: Space; active: boolean; simRef: RefObject<MuseumSim>; fxRef: RefObject<SceneFx>; onLoaded: () => void }) {
  const spot = spotOf(space, artifact);
  const center = artifactCenter(spot, L);
  const initial = useMemo(() => quatFromEulerDeg(ARTIFACTS[artifact].initialRotationDeg), [artifact]);
  const rest = useRestOffset(artifact, initial);
  const hallQ = useMemo(() => new Quaternion().setFromAxisAngle(Y, spot.yaw), [spot.yaw]);
  const outer = useRef<Group>(null);
  const lift = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const leaveAt = useRef<number | null>(null);
  const opacity = useRef(1);

  useFrame((st) => {
    const o = outer.current;
    if (!o || !lift.current || !inner.current) return;
    const clock = st.clock.elapsedTime;
    if (active) leaveAt.current = null;
    else leaveAt.current ??= clock;
    const p = leaveAt.current === null ? 0 : Math.min((clock - leaveAt.current) / LEAVE_S, 1);
    o.visible = p < 1;
    if (!o.visible) return;
    // 들어오는 동안은 진열대 위 자세에서 카메라 기준 자세로 옮겨 간다
    const sim = simRef.current;
    const k = active ? fxRef.current.k : 1;
    o.quaternion.copy(hallQ).slerp(st.camera.quaternion, k);
    const s = L.displaySize * sim.ball.zoom;
    const ease = 1 - (1 - p) ** 2;
    o.scale.set(s * (1 + 0.3 * ease), s, s);
    lift.current.position.y = rest * (1 - k);
    inner.current.quaternion.copy(toThreeQuat(sim.ball.orientation));
    const op = 1 - ease;
    if (Math.abs(op - opacity.current) > 1e-3) {
      opacity.current = op;
      o.traverse((m) => {
        const mesh = m as Mesh;
        if (!mesh.isMesh) return;
        for (const mat of ([] as Material[]).concat(mesh.material)) mat.opacity = op;
      });
    }
  });

  const lo = <ArtifactModel artifact={artifact} lo unique />;
  return (
    <group ref={outer} position={center}>
      <group ref={lift}>
        <group ref={inner}>
          <ModelBoundary fallback={lo}>
            <Suspense fallback={lo}>
              <ArtifactModel artifact={artifact} lo={false} unique onLoaded={onLoaded} />
            </Suspense>
          </ModelBoundary>
        </group>
      </group>
    </group>
  );
}

/** 감상 중 카메라에 묶은 조명 (돌려도 어느 면이든 보이게). 늘 두고 세기만 바꾼다 */
const lightUp = new Vector3();
const lightBack = new Vector3();
const lightSide = new Vector3();
const lightCenter = new Vector3();

function ViewLights({ simRef }: { simRef: RefObject<MuseumSim> }) {
  const key = useRef<PointLight>(null);
  const fill = useRef<PointLight>(null);
  const rim = useRef<PointLight>(null);
  useFrame((st) => {
    const [up, back, side, c] = [lightUp, lightBack, lightSide, lightCenter];
    const s = simRef.current.flow.scene;
    const on = s.kind === "view";
    if (on) c.set(...artifactCenter(spotOf(s.space, s.artifact), L));
    const m = st.camera.matrixWorld;
    side.setFromMatrixColumn(m, 0).normalize();
    up.setFromMatrixColumn(m, 1).normalize();
    back.setFromMatrixColumn(m, 2).normalize();
    const place = (l: PointLight | null, r: number, u: number, b: number, want: number) => {
      if (!l) return;
      l.position.copy(c).addScaledVector(side, r).addScaledVector(up, u).addScaledVector(back, b);
      l.intensity += ((on ? want : 0) - l.intensity) * 0.15;
    };
    place(key.current, 1.0, 1.1, 1.5, 7);
    place(fill.current, -1.4, 0.2, 1.2, 2.5);
    place(rim.current, -0.4, 1.4, -1.3, 4);
  });
  return (
    <>
      <pointLight ref={key} intensity={0} decay={2} color="#fff4e6" />
      <pointLight ref={fill} intensity={0} decay={2} color="#dfe8ff" />
      <pointLight ref={rim} intensity={0} decay={2} color="#ffe2b8" />
    </>
  );
}

// ── 프레임 루프 ──────────────────────────────────────────

function Rig({ simRef, uiRef, fxRef }: { simRef: RefObject<MuseumSim>; uiRef: RefObject<MuseumUiRefs>; fxRef: RefObject<SceneFx> }) {
  const st = useRef({
    lastDetect: -1,
    scene: null as Scene | null,
    start: -Infinity,
    from: null as CameraPose | null,
    cur: null as CameraPose | null,
    wrap: false,
    action: undefined as ControlOutput["action"] | undefined,
    preloaded: new Set<number>(),
  });

  useFrame((state, dt) => {
    const r = st.current;
    const sim = simRef.current;
    const ui = uiRef.current;
    const fx = fxRef.current;
    r.scene ??= sim.flow.scene;
    const clock = state.clock.elapsedTime;
    const viewport: Size = { width: state.size.width, height: state.size.height };

    // 손 → 조작
    if (frame.detectCount !== r.lastDetect) {
      r.lastDetect = frame.detectCount;
      const tS = frame.frameTimeS;
      const readings = sim.hands.update(frame.hands, frame.videoSize, viewport, tS * 1000);
      fillTargets(sim.targets, sim.flow.scene, state.camera, viewport);
      const out = sim.controls.update({ readings, viewport, targets: sim.targets, tS });
      sim.last = out;
      paintUi(ui, out);
      if (out.action !== r.action) {
        r.action = out.action;
        ui.onAction(out.action);
      }
      const h = out.hover?.id;
      if (h?.startsWith("pedestal:")) {
        const a = Number(h.slice("pedestal:".length));
        if (!r.preloaded.has(a)) {
          r.preloaded.add(a);
          preloadModel(a, false);
        }
      }
    }
    sim.controls.step(dt);

    // 장면 전환 감지 (손짓·키 어느 쪽이든)
    const s = sim.flow.scene;
    if (s !== r.scene) {
      r.wrap = isWrap(r.scene, s);
      r.from = r.cur;
      r.start = clock;
      r.scene = s;
    }

    // 카메라
    const T = M.flow.transitionS;
    const e = clock - r.start;
    const target = poseFor(s, sim.controls.yaw, viewport.width / Math.max(viewport.height, 1));
    let pose: CameraPose;
    if (!r.from || e >= T) pose = target;
    else if (r.wrap) {
      // 앞으로 미끄러지다 하얀 막 뒤에서 끊어 첫 구역 뒤쪽으로 옮긴 뒤 다시 미끄러져 들어온다
      const half = WRAP_FADE_S / 2;
      pose = e < half ? blendPose(r.from, shiftZ(r.from, -WRAP_SLIDE_M), e / half) : blendPose(shiftZ(target, WRAP_SLIDE_M), target, (e - half) / (T - half));
    } else pose = blendPose(r.from, target, e / T);
    applyPose(state.camera, pose);
    r.cur = pose;
    fx.k = r.from ? Math.min(Math.max(e / T, 0), 1) : 1;

    const fade = ui.fade.current;
    if (fade) {
      const w = r.wrap && e < WRAP_FADE_S ? Math.sin((Math.PI * e) / WRAP_FADE_S) : 0;
      const next = w.toFixed(3);
      if (fade.style.opacity !== next) fade.style.opacity = next;
    }
  });
  return null;
}

// ── 장면 ─────────────────────────────────────────────────

type Room = "entrance" | Space;
const roomOf = (s: Scene): Room => (s.kind === "entrance" ? "entrance" : s.space);

export function MuseumScene({ sim, ui, scene }: { sim: MuseumSim; ui: MuseumUiRefs; scene: Scene }) {
  // 프레임 루프는 ref 로만 읽고 쓴다 (sim 은 AirMuseum 이 한 번 만든 것, ui 는 그릴 때마다 새로 올 수 있다)
  const simRef = useRef(sim);
  const uiRef = useRef(ui);
  const fxRef = useRef<SceneFx>({ k: 1 });
  useEffect(() => {
    uiRef.current = ui;
  });

  // 입구 ↔ 전시실 비행 동안은 떠나는 방도 그린다
  const [prev, setPrev] = useState(scene);
  const [trail, setTrail] = useState<Room | null>(null);
  // 감상 그룹은 물러난 뒤에도 걷어 내는 동안 남겨 둔다
  const [shown, setShown] = useState<{ artifact: number; space: Space } | null>(null);
  if (prev !== scene) {
    setPrev(scene);
    setTrail(roomOf(prev) !== roomOf(scene) ? roomOf(prev) : null);
    if (scene.kind === "view" && (shown?.artifact !== scene.artifact || shown.space !== scene.space)) {
      setShown({ artifact: scene.artifact, space: scene.space });
    }
  }
  useEffect(() => {
    if (!trail) return;
    const id = window.setTimeout(() => setTrail(null), M.flow.transitionS * 1000 + 100);
    return () => window.clearTimeout(id);
  }, [trail]);

  // 입구에 있는 동안 전시실용 모델을 미리 받는다
  useEffect(() => {
    ARTIFACTS.forEach((_, i) => preloadModel(i, true));
  }, []);

  const onHiLoaded = useCallback(() => {
    if (shown) ui.onHiLoaded?.(shown.artifact);
  }, [shown, ui]);

  const room = roomOf(scene);
  const rooms = new Set<Room>([room, ...(trail ? [trail] : [])]);
  const viewing = scene.kind === "view" ? scene.artifact : null;
  const picking = scene.kind === "hall";
  const section = scene.kind === "entrance" ? 0 : scene.section;

  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: true }}
      camera={{ fov: L.hallFovDeg, near: 0.05, far: 90, position: entrancePose(L).position }}
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
    >
      <color attach="background" args={["#0a0907"]} />
      <fog attach="fog" args={["#0a0907", 10, 36]} />
      <EnvironmentMap />
      <Rig simRef={simRef} uiRef={uiRef} fxRef={fxRef} />
      <ViewLights simRef={simRef} />
      {rooms.has("entrance") && <Entrance hover={sim} locale={ui.locale} />}
      {rooms.has("dome") && <DomeHall spots={SPOTS.dome} hover={sim} viewing={viewing} picking={picking} />}
      {rooms.has("corridor") && <Corridor spots={SPOTS.corridor} hover={sim} viewing={viewing} picking={picking} section={section} />}
      {shown && (
        <Suspense fallback={null}>
          <ViewArtifact
            key={`${shown.space}:${shown.artifact}`}
            artifact={shown.artifact}
            space={shown.space}
            active={viewing === shown.artifact}
            simRef={simRef}
            fxRef={fxRef}
            onLoaded={onHiLoaded}
          />
        </Suspense>
      )}
    </Canvas>
  );
}
