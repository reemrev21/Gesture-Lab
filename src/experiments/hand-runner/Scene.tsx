"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { Component, Suspense, useRef, type ReactNode, type RefObject } from "react";
import type { Group, Object3D } from "three";
import { bumpOffset } from "@/lib/runner/fx";
import type { LiveRow } from "@/lib/runner/game";
import type { RunnerLook } from "@/lib/runner/look";
import { LANES } from "@/lib/runner/types";
import { AsphaltRoad, BarrierModel, Bloom, LampModel, NightSky, RobotRunner } from "./SceneModels";
import {
  City,
  ClosedGate,
  LANE_W,
  LampRow,
  LaneMarks,
  OpenGate,
  PlainBlock,
  PlainLamp,
  PlainRoad,
  PlainRunner,
  SKY,
  Sidewalks,
  VIEW,
} from "./SceneParts";

/**
 * 러너 뒤 위쪽에서 내려다보는 3레인 밤 도로. 매 프레임 source(뮤터블)를 읽어 메시에 직접 쓴다 (React 리렌더 0회).
 * 러너는 z = 0 에 서 있고 줄이 −z 쪽에서 다가온다.
 *
 * 그래픽 단계(look): basic 은 코드로만, model 은 러너·방호벽을 3D 모델로, real 은 거기에 실사 도로·야경 조명·빛 번짐.
 * 어느 단계든 신호는 같다: 밝은 방호벽은 피하고, 노란 차단판은 내려쳐 열면 초록 문틀이 된다.
 * 모델을 불러오는 동안과 불러오지 못했을 때는 basic 으로 보여 준다.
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

interface SceneProps {
  source: SceneSource;
  hidden?: RefObject<boolean>;
  fx?: RefObject<SceneFx>;
  look?: RunnerLook;
}

/** 한 화면에 그릴 수 있는 줄 수 (가장 촘촘할 때도 60m 안에 8줄을 넘지 않는다) */
const POOL = 12;

const laneToX = (lane: number) => (lane - 1) * LANE_W;

export function Scene({ source, hidden, fx, look = "basic" }: SceneProps) {
  const basic = <Stage look="basic" source={source} hidden={hidden} fx={fx} />;
  return (
    <Canvas
      shadows
      dpr={look === "real" ? [1, 1.5] : [1, 2]}
      camera={{ position: [0, 4.6, 6.2], fov: 52, near: 0.1, far: VIEW + 60 }}
      gl={{ antialias: true }}
      onCreated={({ camera }) => camera.lookAt(0, 0.4, -9)}
      style={{ position: "absolute", inset: 0 }}
    >
      {look === "basic" ? (
        basic
      ) : (
        <LoadGuard key={look} fallback={basic}>
          <Suspense fallback={basic}>
            <Stage look={look} source={source} hidden={hidden} fx={fx} />
          </Suspense>
        </LoadGuard>
      )}
    </Canvas>
  );
}

/** 에셋을 불러오지 못하면 코드로 그린 장면으로 계속 간다 */
class LoadGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Stage({ look, source, hidden, fx }: Required<Pick<SceneProps, "look" | "source">> & Pick<SceneProps, "hidden" | "fx">) {
  const real = look === "real";
  const model = look !== "basic";
  return (
    <>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, VIEW * 0.5, VIEW + 10]} />
      {real && <NightSky />}
      <hemisphereLight args={["#8fa6d8", "#141821", real ? 0.35 : 0.9]} />
      <directionalLight
        position={[7, 14, 5]}
        intensity={real ? 1.5 : 1.9}
        color="#cfdcff"
        castShadow
        shadow-mapSize={real ? [2048, 2048] : [1024, 1024]}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={34}
        shadow-camera-bottom={-12}
        shadow-camera-far={70}
        shadow-bias={-0.0004}
      />

      {real ? <AsphaltRoad source={source} /> : <PlainRoad />}
      <LaneMarks source={source} />
      <Sidewalks />
      <City source={source} />
      <LampRow source={source}>{(side) => (real ? <LampModel /> : <PlainLamp side={side} />)}</LampRow>

      <Rig source={source} hidden={hidden} fx={fx} block={model ? <BarrierModel /> : <PlainBlock />}>
        {model ? <RobotRunner source={source} /> : <PlainRunner source={source} />}
      </Rig>
      {real && <Bloom />}
    </>
  );
}

/** 러너와 장애물 줄을 source 에 맞춰 움직인다. 생김새(block, children = 러너 몸)는 단계가 정한다 */
function Rig({ source, hidden, fx, block, children }: Pick<SceneProps, "source" | "hidden" | "fx"> & { block: ReactNode; children: ReactNode }) {
  const runner = useRef<Group>(null);
  const rowRefs = useRef<(Group | null)[]>([]);
  // [줄][레인] → 블록, 닫힌 장벽, 열린 장벽
  const cellRefs = useRef<(Record<Part, Object3D | null> | undefined)[][]>([]);

  useFrame(({ clock }) => {
    const distance = source.distanceM;

    if (runner.current) {
      const x = source.laneX;
      const bump = fx?.current.bump;
      const nudge = bump ? bumpOffset((performance.now() - bump.atMs) / 1000, bump.dir) : 0;
      runner.current.position.x = laneToX(x + nudge);
      runner.current.position.y = Math.abs(Math.sin(distance * 1.2)) * 0.06;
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

  const cell = (i: number, lane: number, part: Part) => (value: Object3D | null) => {
    const row = (cellRefs.current[i] ??= []);
    (row[lane] ??= { block: null, closed: null, opened: null })[part] = value;
  };

  return (
    <>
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
              <group ref={cell(i, lane, "block")}>{block}</group>
              <group ref={cell(i, lane, "closed")}>
                <ClosedGate />
              </group>
              <group ref={cell(i, lane, "opened")}>
                <OpenGate />
              </group>
            </group>
          ))}
        </group>
      ))}

      <group ref={runner}>
        {children}
        {/* 발밑 표시: 판정 레인이 어디인지 */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[0.42, 0.5, 28]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.5} />
        </mesh>
      </group>
    </>
  );
}

type Part = "block" | "closed" | "opened";
