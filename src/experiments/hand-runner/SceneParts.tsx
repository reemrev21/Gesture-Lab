"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Group } from "three";
import { config } from "@/lib/config";
import type { SceneSource } from "./Scene";

/**
 * 코드로만 그린 장면 조각: 밤의 도심 도로. 세 그래픽 단계가 모두 쓰고,
 * 모델 단계가 불러오는 동안·실패했을 때의 대역이기도 하다.
 */

export const LANE_W = 1.7;
export const TRACK_W = LANE_W * 3;
export const VIEW = config.runner.viewDistanceM;
export const TRACK_LEN = VIEW + 12;
/** 러너 뒤로 보이는 도로 길이 */
export const BEHIND = 8;

export const SKY = "#0a1020";
const ASPHALT = "#1b1e26";
const PAINT = "#c9ccd4";
const WALK = "#3a3f4b";
const CONCRETE = "#e2e2e2";
const HAZARD = "#ffb020";
const OPENED = "#4fe08f";
const RUNNER = "#ffffff";

/** 같은 배치가 매번 나오는 난수 (렌더 중 Math.random 을 쓰지 않는다) */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- 도로 ---------- */

const DASH_GAP = 4;
const DASH_N = Math.ceil(TRACK_LEN / DASH_GAP) + 2;

/** 차선: 달린 거리만큼 다가오는 점선과 바깥 실선 */
export function LaneMarks({ source }: { source: SceneSource }) {
  const dashes = useRef<Group>(null);
  useFrame(() => {
    if (dashes.current) dashes.current.position.z = source.distanceM % DASH_GAP;
  });
  const mid = BEHIND - TRACK_LEN / 2;
  return (
    <group>
      <group ref={dashes}>
        {Array.from({ length: DASH_N }, (_, k) =>
          [-0.5, 0.5].map((side) => (
            <mesh key={`${k}${side}`} rotation={[-Math.PI / 2, 0, 0]} position={[side * LANE_W, 0.012, BEHIND - k * DASH_GAP]}>
              <planeGeometry args={[0.09, 1.6]} />
              <meshBasicMaterial color={PAINT} transparent opacity={0.55} />
            </mesh>
          )),
        )}
      </group>
      {[-1.5, 1.5].map((side) => (
        <mesh key={side} rotation={[-Math.PI / 2, 0, 0]} position={[side * LANE_W, 0.012, mid]}>
          <planeGeometry args={[0.12, TRACK_LEN]} />
          <meshBasicMaterial color={PAINT} transparent opacity={0.8} />
        </mesh>
      ))}
    </group>
  );
}

/** 단색 아스팔트 */
export function PlainRoad() {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, BEHIND - TRACK_LEN / 2]} receiveShadow>
      <planeGeometry args={[TRACK_W + 60, TRACK_LEN + 40]} />
      <meshStandardMaterial color={ASPHALT} roughness={0.92} />
    </mesh>
  );
}

/** 양옆 보도 */
export function Sidewalks() {
  return (
    <group>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * (TRACK_W / 2 + 1.5), 0.08, BEHIND - TRACK_LEN / 2]} receiveShadow>
          <boxGeometry args={[2.6, 0.16, TRACK_LEN + 40]} />
          <meshStandardMaterial color={WALK} roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------- 건물 ---------- */

const PERIOD = 96;
const COPIES = Math.ceil((VIEW + 40 + PERIOD) / PERIOD);

interface Building {
  side: -1 | 1;
  z: number;
  w: number;
  h: number;
  d: number;
  skin: number;
}

/** 한 주기(PERIOD m) 분량. 이것을 이어 붙여 끝없이 지나가게 한다 */
const BUILDINGS: Building[] = (() => {
  const r = seeded(22);
  const out: Building[] = [];
  for (const side of [-1, 1] as const) {
    let z = 0;
    while (z < PERIOD - 4) {
      const w = Math.min(6 + r() * 7, PERIOD - z - 1);
      out.push({ side, z, w, h: 8 + r() * 18, d: 6 + r() * 4, skin: Math.floor(r() * 3) });
      z += w + 0.8 + r() * 1.6;
    }
  }
  return out;
})();

/** 불 켜진 창이 흩어진 외벽 */
function windowTexture(seed: number, warm: string): CanvasTexture {
  const cols = 8;
  const rows = 16;
  const cell = 16;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const r = seeded(seed);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const lit = r();
        if (lit < 0.55) continue;
        ctx.fillStyle = lit > 0.9 ? "#bcd4ff" : warm;
        ctx.globalAlpha = 0.45 + r() * 0.55;
        ctx.fillRect(x * cell + 4, y * cell + 4, cell - 8, cell - 7);
      }
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

export function City({ source }: { source: SceneSource }) {
  const group = useRef<Group>(null);
  const skins = useMemo(() => [windowTexture(1, "#ffcf7a"), windowTexture(2, "#ffe2a8"), windowTexture(3, "#ffb866")], []);
  useFrame(() => {
    if (group.current) group.current.position.z = source.distanceM % PERIOD;
  });
  return (
    <group ref={group}>
      {Array.from({ length: COPIES }, (_, c) =>
        BUILDINGS.map((b, i) => (
          <mesh
            key={`${c}-${i}`}
            position={[b.side * (TRACK_W / 2 + 3 + b.d / 2), b.h / 2, BEHIND + 6 - (c * PERIOD + b.z + b.w / 2)]}
            scale={[b.d, b.h, b.w]}
          >
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#10131b" roughness={0.8} emissive="#ffffff" emissiveMap={skins[b.skin]} emissiveIntensity={0.9} />
          </mesh>
        )),
      )}
    </group>
  );
}

/* ---------- 가로등 ---------- */

export const LAMP_GAP = 24;
export const LAMP_N = Math.ceil((VIEW + 30) / LAMP_GAP) + 1;

/** 가로등 자리: 양옆에 엇갈려 선다. 달린 거리만큼 다가온다 */
export function LampRow({ source, children }: { source: SceneSource; children: (side: -1 | 1) => React.ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    if (group.current) group.current.position.z = source.distanceM % LAMP_GAP;
  });
  return (
    <group ref={group}>
      {Array.from({ length: LAMP_N }, (_, k) =>
        ([-1, 1] as const).map((side) => (
          <group key={`${k}${side}`} position={[side * (TRACK_W / 2 + 0.9), 0.16, BEHIND - k * LAMP_GAP - (side === 1 ? LAMP_GAP / 2 : 0)]}>
            {children(side)}
          </group>
        )),
      )}
    </group>
  );
}

export function PlainLamp({ side }: { side: -1 | 1 }) {
  return (
    <group>
      <mesh position={[0, 2.1, 0]} castShadow>
        <cylinderGeometry args={[0.05, 0.07, 4.2, 8]} />
        <meshStandardMaterial color="#2a2e38" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[-side * 0.45, 4.2, 0]}>
        <boxGeometry args={[1, 0.06, 0.08]} />
        <meshStandardMaterial color="#2a2e38" roughness={0.6} metalness={0.4} />
      </mesh>
      <mesh position={[-side * 0.9, 4.12, 0]}>
        <sphereGeometry args={[0.13, 12, 10]} />
        <meshStandardMaterial color="#fff1c9" emissive="#ffd98a" emissiveIntensity={2.4} />
      </mesh>
    </group>
  );
}

/* ---------- 장애물 ---------- */

/** 블록: 밝은 콘크리트 방호벽. 내려쳐도 열리지 않으니 옆으로 피한다 */
export function PlainBlock() {
  return (
    <group>
      <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[LANE_W * 0.86, 0.4, 0.8]} />
        <meshStandardMaterial color={CONCRETE} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.78, 0]} castShadow receiveShadow>
        <boxGeometry args={[LANE_W * 0.82, 0.78, 0.4]} />
        <meshStandardMaterial color={CONCRETE} roughness={0.7} />
      </mesh>
    </group>
  );
}

function hazardTexture(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = HAZARD;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#17130a";
    for (let k = -1; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(k * 64, size);
      ctx.lineTo(k * 64 + 32, size);
      ctx.lineTo(k * 64 + 32 + size, 0);
      ctx.lineTo(k * 64 + size, 0);
      ctx.fill();
    }
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(2, 0.5);
  return tex;
}

/** 닫힌 장벽: 레인을 막는 높은 노란 차단판. 위아래 띠는 검은 빗금 */
export function ClosedGate() {
  const stripes = useMemo(() => hazardTexture(), []);
  return (
    <group>
      <mesh position={[0, 1.05, 0]} castShadow>
        <boxGeometry args={[LANE_W * 0.94, 1.5, 0.12]} />
        <meshStandardMaterial color={HAZARD} emissive={HAZARD} emissiveIntensity={0.45} roughness={0.4} />
      </mesh>
      {[0.15, 1.95].map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow>
          <boxGeometry args={[LANE_W * 0.96, 0.3, 0.16]} />
          <meshStandardMaterial map={stripes} emissive="#ffffff" emissiveMap={stripes} emissiveIntensity={0.35} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/** 열린 장벽: 판이 사라지고 양옆 기둥과 위 가로대만 남은 초록 문틀 */
export function OpenGate() {
  return (
    <group>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * LANE_W * 0.45, 1.05, 0]}>
          <boxGeometry args={[0.1, 2.1, 0.1]} />
          <meshStandardMaterial color={OPENED} emissive={OPENED} emissiveIntensity={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 2.1, 0]}>
        <boxGeometry args={[LANE_W * 0.94, 0.1, 0.1]} />
        <meshStandardMaterial color={OPENED} emissive={OPENED} emissiveIntensity={0.8} />
      </mesh>
    </group>
  );
}

/* ---------- 러너 ---------- */

/** 달린 거리에 맞춰 팔다리를 흔드는 사람 모양 */
export function PlainRunner({ source }: { source: SceneSource }) {
  const limbs = useRef<(Group | null)[]>([]);
  const body = useRef<Group>(null);
  useFrame(() => {
    const phase = source.distanceM * 2.4;
    const swing = Math.sin(phase);
    // 왼팔·오른다리, 오른팔·왼다리가 함께 간다
    const [armL, armR, legL, legR] = limbs.current;
    if (armL) armL.rotation.x = swing * 0.9;
    if (armR) armR.rotation.x = -swing * 0.9;
    if (legL) legL.rotation.x = -swing * 0.8;
    if (legR) legR.rotation.x = swing * 0.8;
    if (body.current) body.current.rotation.x = -0.16;
  });
  const limb = (i: number, x: number, y: number, len: number, r: number) => (
    <group
      key={i}
      position={[x, y, 0]}
      ref={(el) => {
        limbs.current[i] = el;
      }}
    >
      <mesh position={[0, -len / 2, 0]} castShadow>
        <capsuleGeometry args={[r, len - r * 2, 4, 10]} />
        <meshStandardMaterial color={RUNNER} roughness={0.5} />
      </mesh>
    </group>
  );
  return (
    <group ref={body}>
      <mesh position={[0, 1.08, 0]} castShadow>
        <capsuleGeometry args={[0.2, 0.36, 6, 14]} />
        <meshStandardMaterial color={RUNNER} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.62, 0]} castShadow>
        <sphereGeometry args={[0.17, 18, 14]} />
        <meshStandardMaterial color={RUNNER} roughness={0.5} />
      </mesh>
      {limb(0, -0.29, 1.34, 0.62, 0.07)}
      {limb(1, 0.29, 1.34, 0.62, 0.07)}
      {limb(2, -0.11, 0.78, 0.78, 0.09)}
      {limb(3, 0.11, 0.78, 0.78, 0.09)}
    </group>
  );
}
