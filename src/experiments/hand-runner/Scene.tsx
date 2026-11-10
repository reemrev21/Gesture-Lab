"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, type RefObject } from "react";
import type { Group, Mesh } from "three";
import { config } from "@/lib/config";
import { bumpOffset } from "@/lib/runner/fx";
import type { LiveRow } from "@/lib/runner/game";
import { LANES } from "@/lib/runner/types";

/**
 * 러너 뒤 위쪽에서 내려다보는 3레인 트랙. 매 프레임 source(뮤터블)를 읽어 메시에 직접 쓴다 (React 리렌더 0회).
 * 러너는 z = 0 에 서 있고 줄이 −z 쪽에서 다가온다.
 */

/** 장면이 읽는 값. RunnerGame 이 그대로 맞고, 튜토리얼은 같은 모양의 객체를 넘긴다 */
export interface SceneSource {
  readonly distanceM: number;
  readonly laneX: number;
  readonly invulnerable: boolean;
  readonly rows: readonly LiveRow[];
}

/** 끝 레인 튕김. 이벤트를 받은 쪽이 dir 과 시각(performance.now())을 써 넣는다 */
export interface SceneFx {
  bump: { dir: -1 | 1; atMs: number } | null;
}

const LANE_W = 1.7;
const TRACK_W = LANE_W * 3;
const VIEW = config.runner.viewDistanceM;
const TRACK_LEN = VIEW + 12;
const STRIPE_GAP = 4;
const STRIPE_N = Math.ceil(TRACK_LEN / STRIPE_GAP) + 1;
/** 한 화면에 그릴 수 있는 줄 수 (가장 촘촘할 때도 60m 안에 8줄을 넘지 않는다) */
const POOL = 12;

const BG = "#07080b";
const TRACK = "#14161c";
const RULE = "#3a3e49";
const STRIPE = "#1d2029";
const BLOCK = "#e8e8e8";
const BARRIER = "#ffb020";
const OPENED = "#4fe08f";
const RUNNER = "#ffffff";

const laneToX = (lane: number) => (lane - 1) * LANE_W;

export function Scene({ source, hidden, fx }: { source: SceneSource; hidden?: RefObject<boolean>; fx?: RefObject<SceneFx> }) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 4.6, 6.2], fov: 52, near: 0.1, far: VIEW + 30 }}
      gl={{ antialias: true }}
      onCreated={({ camera }) => camera.lookAt(0, 0.4, -9)}
      style={{ position: "absolute", inset: 0 }}
    >
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, VIEW * 0.45, VIEW]} />
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 8, 5]} intensity={1.6} />
      <Track />
      <Rig source={source} hidden={hidden} fx={fx} />
    </Canvas>
  );
}

function Track() {
  const z = 6 - TRACK_LEN / 2;
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, z]}>
        <planeGeometry args={[TRACK_W, TRACK_LEN]} />
        <meshStandardMaterial color={TRACK} roughness={0.9} />
      </mesh>
      {/* 레인 경계선과 바깥 테두리 */}
      {[-1.5, -0.5, 0.5, 1.5].map((k) => (
        <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} position={[k * LANE_W, 0.01, z]}>
          <planeGeometry args={[Math.abs(k) > 1 ? 0.1 : 0.05, TRACK_LEN]} />
          <meshBasicMaterial color={RULE} />
        </mesh>
      ))}
    </group>
  );
}

function Rig({ source, hidden, fx }: { source: SceneSource; hidden?: RefObject<boolean>; fx?: RefObject<SceneFx> }) {
  const runner = useRef<Group>(null);
  const stripes = useRef<Group>(null);
  const rowRefs = useRef<(Group | null)[]>([]);
  // [줄][레인] → 블록, 닫힌 장벽, 열린 장벽
  const cellRefs = useRef<({ block: Mesh | null; closed: Mesh | null; opened: Group | null } | undefined)[][]>([]);

  useFrame(({ clock }) => {
    const distance = source.distanceM;

    // 바닥 무늬가 달린 거리만큼 다가온다
    if (stripes.current) stripes.current.position.z = distance % STRIPE_GAP;

    if (runner.current) {
      const x = source.laneX;
      const bump = fx?.current.bump;
      const nudge = bump ? bumpOffset((performance.now() - bump.atMs) / 1000, bump.dir) : 0;
      runner.current.position.x = laneToX(x + nudge);
      runner.current.position.y = Math.abs(Math.sin(distance * 1.3)) * 0.14;
      // 옮겨 가는 쪽으로 살짝 기운다
      runner.current.rotation.z = (x - Math.round(x)) * 0.5;
      runner.current.visible = !source.invulnerable || Math.floor(clock.elapsedTime * 12) % 2 === 0;
    }

    const rows = hidden?.current ? [] : source.rows;
    for (let i = 0; i < POOL; i++) {
      const group = rowRefs.current[i];
      if (!group) continue;
      const row = rows[i];
      group.visible = row !== undefined;
      if (!row) continue;
      group.position.z = -(row.z - distance);
      for (const lane of LANES) {
        const cell = cellRefs.current[i]?.[lane];
        if (!cell) continue;
        const kind = row.cells[lane];
        if (cell.block) cell.block.visible = kind === "block";
        if (cell.closed) cell.closed.visible = kind === "barrier" && !row.opened;
        if (cell.opened) cell.opened.visible = kind === "barrier" && row.opened;
      }
    }
  });

  const setCell = (i: number, lane: number, part: "block" | "closed" | "opened", value: Mesh | Group | null) => {
    const row = (cellRefs.current[i] ??= []);
    const cell = (row[lane] ??= { block: null, closed: null, opened: null });
    if (part === "opened") cell.opened = value as Group | null;
    else cell[part] = value as Mesh | null;
  };

  return (
    <>
      <group ref={stripes}>
        {Array.from({ length: STRIPE_N }, (_, k) => (
          <mesh key={k} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 6 - k * STRIPE_GAP]}>
            <planeGeometry args={[TRACK_W, 0.5]} />
            <meshBasicMaterial color={STRIPE} />
          </mesh>
        ))}
      </group>

      {Array.from({ length: POOL }, (_, i) => (
        <group
          key={i}
          visible={false}
          ref={(el) => {
            rowRefs.current[i] = el;
          }}
        >
          {LANES.map((lane) => (
            <group key={lane} position={[laneToX(lane), 0, 0]}>
              {/* 블록: 밝은 상자. 뒤집어도 열리지 않는다 */}
              <mesh ref={(el) => setCell(i, lane, "block", el)} position={[0, 0.6, 0]}>
                <boxGeometry args={[LANE_W * 0.82, 1.2, 0.9]} />
                <meshStandardMaterial color={BLOCK} roughness={0.6} />
              </mesh>
              {/* 닫힌 장벽: 레인을 막는 높고 얇은 주황 판 */}
              <mesh ref={(el) => setCell(i, lane, "closed", el)} position={[0, 1.05, 0]}>
                <boxGeometry args={[LANE_W * 0.94, 2.1, 0.14]} />
                <meshStandardMaterial color={BARRIER} emissive={BARRIER} emissiveIntensity={0.35} roughness={0.4} />
              </mesh>
              {/* 열린 장벽: 판이 사라지고 양옆 기둥과 위 가로대만 남은 초록 문틀 */}
              <group ref={(el) => setCell(i, lane, "opened", el)}>
                {[-1, 1].map((side) => (
                  <mesh key={side} position={[side * LANE_W * 0.45, 1.05, 0]}>
                    <boxGeometry args={[0.1, 2.1, 0.1]} />
                    <meshStandardMaterial color={OPENED} emissive={OPENED} emissiveIntensity={0.5} />
                  </mesh>
                ))}
                <mesh position={[0, 2.1, 0]}>
                  <boxGeometry args={[LANE_W * 0.94, 0.1, 0.1]} />
                  <meshStandardMaterial color={OPENED} emissive={OPENED} emissiveIntensity={0.5} />
                </mesh>
              </group>
            </group>
          ))}
        </group>
      ))}

      <group ref={runner}>
        <mesh position={[0, 0.55, 0]}>
          <capsuleGeometry args={[0.28, 0.5, 6, 14]} />
          <meshStandardMaterial color={RUNNER} roughness={0.5} />
        </mesh>
        <mesh position={[0, 1.28, 0]}>
          <sphereGeometry args={[0.22, 18, 14]} />
          <meshStandardMaterial color={RUNNER} roughness={0.5} />
        </mesh>
        {/* 발밑 표시: 판정 레인이 어디인지 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[0.42, 0.5, 28]} />
          <meshBasicMaterial color={RUNNER} transparent opacity={0.5} />
        </mesh>
      </group>
    </>
  );
}
