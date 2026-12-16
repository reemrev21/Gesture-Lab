"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  DoubleSide,
  MeshStandardMaterial,
  Object3D,
  PMREMGenerator,
  SRGBColorSpace,
  Shape,
  type Group,
  type MeshBasicMaterial,
  type SpotLight,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { config } from "@/lib/config";
import { defineText, type Locale } from "@/lib/i18n";
import { ArtifactModel, LoadingRing, ModelBoundary, toThreeQuat, useRestOffset } from "./ArtifactModel";
import { ARTIFACTS } from "./artifacts";
import type { ControlOutput } from "./controls";
import { artifactCenter, type Layout, type Spot, type V3 } from "./layout";
import { quatFromEulerDeg } from "./trackball";

/**
 * 전시실 세 곳. 좌표 규칙은 layout.ts 와 같다 (단위 m, +Y 위, 처음 바라보는 쪽 −Z).
 * 고를 수 있는 대상의 3D 앵커(문·회랑 끝 빛)도 여기서 정한다 — MuseumScene 이 화면에 투영한다.
 * 호버 발광은 React 를 거치지 않고 매 프레임 hover.last 를 읽어 재질에 바로 쓴다.
 */

const L: Layout = config.museum.layout;

/** 매 프레임 읽는 조작 결과 (MuseumSim) */
export interface HoverSource {
  readonly last: ControlOutput | null;
}

const hoveredId = (h: HoverSource) => h.last?.hover?.id ?? null;

// ── 치수 ─────────────────────────────────────────────────

/** 입구 문 벽 (카메라는 domeRadius + 8 에서 −Z 를 본다) */
const ENTRANCE_WALL_Z = L.domeRadius + 4;
const DOOR_X = 1.7;
const DOOR_HALF_W = 0.7;
const DOOR_RECT_H = 1.8;

const DOME_R = L.domeRadius + 2.5;
const DOME_WALL_H = 5;
const OCULUS_THETA = 0.12;

const CORRIDOR_W = L.corridorHalfWidth + 0.7;
const CORRIDOR_WALL_H = 2.6;
const CORRIDOR_START_Z = 4;
const CORRIDOR_END_Z = -L.corridorSections * L.sectionLength - 2;

/** 고를 수 있는 대상의 3D 앵커와 그 둘레 반지름 (m) */
export interface Anchor {
  position: V3;
  radius: number;
}

export const DOOR_ANCHORS: Record<"door:dome" | "door:corridor", Anchor> = {
  "door:dome": { position: [-DOOR_X, 1.3, ENTRANCE_WALL_Z], radius: 0.9 },
  "door:corridor": { position: [DOOR_X, 1.3, ENTRANCE_WALL_Z], radius: 0.9 },
};

export const ADVANCE_ANCHOR: Anchor = { position: [0, 2.2, CORRIDOR_END_Z], radius: 1.5 };

export const PEDESTAL_PICK_RADIUS = 0.5;

// ── 글자 ─────────────────────────────────────────────────

function makeLabel(text: string, px: number, color: string, weight = 600) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const font = `${weight} ${px}px "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width + px);
  const h = Math.ceil(px * 1.6);
  canvas.width = w;
  canvas.height = h;
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

/** 세로 height(m) 인 글자 판 */
function Label({ text, position, height, color = "#efe3cc", weight }: { text: string; position: V3; height: number; color?: string; weight?: number }) {
  const label = useMemo(() => makeLabel(text, 96, color, weight), [text, color, weight]);
  useEffect(() => () => label.texture.dispose(), [label]);
  return (
    <mesh position={position}>
      <planeGeometry args={[height * label.aspect, height]} />
      <meshBasicMaterial map={label.texture} transparent toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

// ── 환경 맵 ──────────────────────────────────────────────

/** 금속(금관·청동) 반사용. RoomEnvironment 를 PMREM 으로 한 번 굽는다 */
export function EnvironmentMap({ intensity = 0.25 }: { intensity?: number }) {
  const gl = useThree((st) => st.gl);
  const get = useThree((st) => st.get);
  useEffect(() => {
    const scene = get().scene;
    const pm = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pm.fromScene(room, 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = intensity;
    room.dispose();
    return () => {
      scene.environment = null;
      env.dispose();
      pm.dispose();
    };
  }, [gl, get, intensity]);
  return null;
}

// ── 입구 ─────────────────────────────────────────────────

function archShape(halfW: number, rectH: number) {
  const s = new Shape();
  s.moveTo(-halfW, 0);
  s.lineTo(halfW, 0);
  s.lineTo(halfW, rectH);
  s.absarc(0, rectH, halfW, 0, Math.PI, false);
  s.lineTo(-halfW, 0);
  return s;
}

function Door({ id, x, label, glow, hover }: { id: keyof typeof DOOR_ANCHORS; x: number; label: string; glow: string; hover: HoverSource }) {
  const shape = useMemo(() => archShape(DOOR_HALF_W, DOOR_RECT_H), []);
  const frame = useRef<(MeshStandardMaterial | null)[]>([]);
  useFrame(() => {
    const target = hoveredId(hover) === id ? 2.2 : 0.15;
    for (const m of frame.current) if (m) m.emissiveIntensity += (target - m.emissiveIntensity) * 0.25;
  });
  const frameMat = (i: number) => (
    <meshStandardMaterial
      ref={(m: MeshStandardMaterial | null) => {
        frame.current[i] = m;
      }}
      color="#3a3128"
      emissive={glow}
      emissiveIntensity={0.15}
      roughness={0.6}
    />
  );
  const r = DOOR_HALF_W + 0.08;
  return (
    <group position={[x, 0, ENTRANCE_WALL_Z]}>
      {/* 문 너머로 비치는 빛 */}
      <mesh position={[0, 0, 0.01]}>
        <shapeGeometry args={[shape, 24]} />
        <meshBasicMaterial color={glow} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0, 0.02]} scale={[0.82, 0.88, 1]}>
        <shapeGeometry args={[shape, 24]} />
        <meshBasicMaterial color="#fff6e6" transparent opacity={0.35} toneMapped={false} />
      </mesh>
      {/* 테두리 */}
      <mesh position={[0, DOOR_RECT_H, 0.05]}>
        <torusGeometry args={[r, 0.05, 8, 40, Math.PI]} />
        {frameMat(0)}
      </mesh>
      {[-r, r].map((px, i) => (
        <mesh key={px} position={[px, DOOR_RECT_H / 2, 0.05]}>
          <cylinderGeometry args={[0.05, 0.05, DOOR_RECT_H, 8]} />
          {frameMat(i + 1)}
        </mesh>
      ))}
      <pointLight position={[0, 1.2, 0.8]} color={glow} intensity={3} distance={6} decay={2} />
      <Label text={label} position={[0, DOOR_RECT_H + DOOR_HALF_W + 0.42, 0.03]} height={0.24} />
    </group>
  );
}

const ENTRANCE_TEXT = defineText({
  ko: { title: "허공 박물관", dome: "한눈에 둘러보기", corridor: "안쪽으로 걸어 들어가기" },
  en: { title: "Air Museum", dome: "See it all at once", corridor: "Walk on in" },
});

export function Entrance({ hover, locale }: { hover: HoverSource; locale: Locale }) {
  const t = ENTRANCE_TEXT[locale];
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, ENTRANCE_WALL_Z + 8]}>
        <planeGeometry args={[24, 16]} />
        <meshStandardMaterial color="#14110e" roughness={0.85} />
      </mesh>
      <mesh position={[0, 4, ENTRANCE_WALL_Z]}>
        <planeGeometry args={[24, 8]} />
        <meshStandardMaterial color="#1d1915" roughness={0.9} />
      </mesh>
      <Label text={t.title} position={[0, 3.6, ENTRANCE_WALL_Z + 0.03]} height={0.5} weight={700} />
      <Door id="door:dome" x={-DOOR_X} label={t.dome} glow="#ffd9a0" hover={hover} />
      <Door id="door:corridor" x={DOOR_X} label={t.corridor} glow="#ffb877" hover={hover} />
      <ambientLight intensity={0.15} />
    </group>
  );
}

// ── 진열대 ───────────────────────────────────────────────

const PLINTH = 0.62;

interface PedestalProps {
  spot: Spot;
  hover: HoverSource;
  /** 지금 고를 수 있으면 테두리가 옅게 빛난다 */
  selectable: boolean;
  /** 감상 중인 유물 — 모델을 감추고 스포트라이트를 끈다 (감상 화면이 카메라 조명으로 대신 그린다) */
  viewing: boolean;
  /** 다른 구역 (회랑): 조명을 낮춘다 */
  dim?: boolean;
}

function PedestalModel({ artifact }: { artifact: number }) {
  const initial = useMemo(() => quatFromEulerDeg(ARTIFACTS[artifact].initialRotationDeg), [artifact]);
  const rest = useRestOffset(artifact, initial);
  const q = useMemo(() => toThreeQuat(initial), [initial]);
  return (
    <group position={[0, rest, 0]}>
      <group quaternion={q}>
        <ArtifactModel artifact={artifact} lo />
      </group>
    </group>
  );
}

export function Pedestal({ spot, hover, selectable, viewing, dim = false }: PedestalProps) {
  const id = `pedestal:${spot.artifact}`;
  const rim = useRef<MeshStandardMaterial>(null);
  const light = useRef<SpotLight>(null);
  const model = useRef<Group>(null);
  const target = useMemo(() => new Object3D(), []);
  const c = artifactCenter(spot, L);
  const local: V3 = [0, c[1], 0];
  const spotIntensity = viewing ? 0 : dim ? 6 : 22;

  useFrame(() => {
    const want = hoveredId(hover) === id ? 2.4 : selectable ? 0.35 : 0;
    if (rim.current) rim.current.emissiveIntensity += (want - rim.current.emissiveIntensity) * 0.25;
    if (light.current) light.current.intensity += (spotIntensity - light.current.intensity) * 0.2;
    if (model.current) model.current.visible = !viewing;
  });

  return (
    <group position={spot.position} rotation={[0, spot.yaw, 0]}>
      <mesh position={[0, L.pedestalY / 2, 0]}>
        <boxGeometry args={[PLINTH, L.pedestalY, PLINTH]} />
        <meshStandardMaterial color="#262019" roughness={0.75} />
      </mesh>
      <mesh position={[0, L.pedestalY + 0.015, 0]}>
        <boxGeometry args={[PLINTH + 0.06, 0.03, PLINTH + 0.06]} />
        <meshStandardMaterial ref={rim} color="#2b241d" emissive="#ffd79a" emissiveIntensity={0} roughness={0.5} />
      </mesh>
      <primitive object={target} position={local} />
      {/* 늘 같은 수의 조명을 두고 세기만 바꾼다 (조명 수가 바뀌면 셰이더를 다시 짓느라 멈칫한다) */}
      <spotLight
        ref={light}
        position={[0, 4.4, 0.6]}
        target={target}
        angle={0.3}
        penumbra={0.7}
        intensity={spotIntensity}
        distance={9}
        decay={2}
        color="#fff1dc"
      />
      <group ref={model} position={local} scale={L.displaySize}>
        <ModelBoundary fallback={<LoadingRing />}>
          <Suspense fallback={<LoadingRing />}>
            <PedestalModel artifact={spot.artifact} />
          </Suspense>
        </ModelBoundary>
      </group>
    </group>
  );
}

// ── 돔 홀 ────────────────────────────────────────────────

interface HallProps {
  spots: Spot[];
  hover: HoverSource;
  /** 감상 중인 유물 index (없으면 null) */
  viewing: number | null;
  /** 고를 수 있는가 (전시실에 서 있을 때만) */
  picking: boolean;
}

export function DomeHall({ spots, hover, viewing, picking }: HallProps) {
  const columns = useMemo(
    () =>
      Array.from({ length: 12 }, (_, k) => {
        const th = ((k + 0.5) * Math.PI * 2) / 12;
        const r = L.domeRadius + 1.3;
        return [r * Math.sin(th), DOME_WALL_H / 2, -r * Math.cos(th)] as V3;
      }),
    [],
  );
  const beamTop = DOME_WALL_H + DOME_R * Math.cos(OCULUS_THETA);
  const beamTopR = DOME_R * Math.sin(OCULUS_THETA);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[DOME_R, 64]} />
        <meshStandardMaterial color="#1b1814" roughness={0.8} />
      </mesh>
      <mesh position={[0, DOME_WALL_H / 2, 0]}>
        <cylinderGeometry args={[DOME_R, DOME_R, DOME_WALL_H, 64, 1, true]} />
        <meshStandardMaterial color="#2a241e" roughness={0.9} side={BackSide} />
      </mesh>
      <mesh position={[0, DOME_WALL_H, 0]}>
        <sphereGeometry args={[DOME_R, 64, 24, 0, Math.PI * 2, OCULUS_THETA, Math.PI / 2 - OCULUS_THETA]} />
        <meshStandardMaterial color="#302921" roughness={0.95} side={BackSide} />
      </mesh>
      <mesh position={[0, DOME_WALL_H, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[DOME_R - 0.15, 0.15, 8, 96]} />
        <meshStandardMaterial color="#3a3229" roughness={0.8} />
      </mesh>
      {columns.map((p, k) => (
        <mesh key={k} position={p}>
          <cylinderGeometry args={[0.28, 0.34, DOME_WALL_H, 20]} />
          <meshStandardMaterial color="#3b332a" roughness={0.7} />
        </mesh>
      ))}
      {/* 천장 구멍에서 내려오는 빛 기둥 (가벼운 반투명 원뿔) */}
      <mesh position={[0, beamTop / 2, 0]}>
        <cylinderGeometry args={[beamTopR, 2.4, beamTop, 48, 1, true]} />
        <meshBasicMaterial color="#fff2d6" transparent opacity={0.06} blending={AdditiveBlending} depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[2.4, 48]} />
        <meshBasicMaterial color="#fff2d6" transparent opacity={0.12} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <ambientLight intensity={0.12} />
      <hemisphereLight args={["#ffe9c9", "#120f0c", 0.25]} />
      {spots.map((s) => (
        <Pedestal key={s.artifact} spot={s} hover={hover} selectable={picking} viewing={viewing === s.artifact} />
      ))}
    </group>
  );
}

// ── 회랑 ─────────────────────────────────────────────────

export function Corridor({ spots, hover, viewing, picking, section }: HallProps & { section: number }) {
  const len = CORRIDOR_START_Z - CORRIDOR_END_Z;
  const midZ = (CORRIDOR_START_Z + CORRIDOR_END_Z) / 2;
  const ribs = useMemo(() => {
    const out: number[] = [];
    for (let z = CORRIDOR_START_Z - 1; z > CORRIDOR_END_Z; z -= 2) out.push(z);
    return out;
  }, []);
  const glow = useRef<MeshBasicMaterial>(null);
  useFrame(() => {
    if (!glow.current) return;
    const want = hoveredId(hover) === "advance" ? 0.9 : 0.35;
    glow.current.opacity += (want - glow.current.opacity) * 0.2;
  });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, midZ]}>
        <planeGeometry args={[CORRIDOR_W * 2, len]} />
        <meshStandardMaterial color="#1b1814" roughness={0.75} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * CORRIDOR_W, CORRIDOR_WALL_H / 2, midZ]} rotation={[0, -side * (Math.PI / 2), 0]}>
          <planeGeometry args={[len, CORRIDOR_WALL_H]} />
          <meshStandardMaterial color="#2a241e" roughness={0.9} />
        </mesh>
      ))}
      {/* 반원통 볼트: 원기둥(축 Y)을 X 로 눕히면 theta ∈ [π/2, 3π/2] 가 위쪽 반 */}
      <mesh position={[0, CORRIDOR_WALL_H, midZ]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[CORRIDOR_W, CORRIDOR_W, len, 48, 1, true, Math.PI / 2, Math.PI]} />
        <meshStandardMaterial color="#302921" roughness={0.95} side={BackSide} />
      </mesh>
      {ribs.map((z) => (
        <group key={z} position={[0, 0, z]}>
          <mesh position={[0, CORRIDOR_WALL_H, 0]}>
            <torusGeometry args={[CORRIDOR_W - 0.05, 0.07, 6, 32, Math.PI]} />
            <meshStandardMaterial color="#3b332a" roughness={0.8} />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * (CORRIDOR_W - 0.08), CORRIDOR_WALL_H / 2, 0]}>
              <boxGeometry args={[0.16, CORRIDOR_WALL_H, 0.24]} />
              <meshStandardMaterial color="#3b332a" roughness={0.8} />
            </mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, CORRIDOR_WALL_H / 2, CORRIDOR_START_Z]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[CORRIDOR_W * 2, CORRIDOR_WALL_H + CORRIDOR_W]} />
        <meshStandardMaterial color="#201b16" roughness={0.9} />
      </mesh>
      {/* 끝의 빛 — 가리키면 한 구역 안쪽으로 */}
      <mesh position={[0, CORRIDOR_WALL_H, CORRIDOR_END_Z]}>
        <circleGeometry args={[CORRIDOR_W, 48, 0, Math.PI]} />
        <meshBasicMaterial color="#fff1d0" toneMapped={false} />
      </mesh>
      <mesh position={[0, CORRIDOR_WALL_H / 2, CORRIDOR_END_Z]}>
        <planeGeometry args={[CORRIDOR_W * 2, CORRIDOR_WALL_H]} />
        <meshBasicMaterial color="#fff1d0" toneMapped={false} />
      </mesh>
      <mesh position={[0, ADVANCE_ANCHOR.position[1], CORRIDOR_END_Z + 0.05]}>
        <circleGeometry args={[ADVANCE_ANCHOR.radius + 0.6, 48]} />
        <meshBasicMaterial ref={glow} color="#ffffff" transparent opacity={0.35} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <pointLight position={[0, 2.2, CORRIDOR_END_Z + 1.5]} color="#ffe6bf" intensity={14} distance={14} decay={2} />
      <ambientLight intensity={0.1} />
      <hemisphereLight args={["#ffe9c9", "#120f0c", 0.2]} />
      {spots.map((s) => (
        <Pedestal
          key={s.artifact}
          spot={s}
          hover={hover}
          selectable={picking && s.section === section}
          viewing={viewing === s.artifact}
          dim={s.section !== section}
        />
      ))}
    </group>
  );
}
