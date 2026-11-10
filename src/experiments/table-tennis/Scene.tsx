"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Line,
  LineBasicMaterial,
  Quaternion,
  Vector3,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import type { Hand } from "@/lib/gesture/two-hand";
import { TT } from "@/lib/table-tennis/constants";
import type { TableTennisGame } from "@/lib/table-tennis/game";
import type { PaddleTracker } from "@/lib/table-tennis/paddle";
import type { Ball } from "@/lib/table-tennis/physics";
import type { Vec3 } from "@/lib/table-tennis/vec";

/**
 * 1인칭 탁구 장면. 위치는 매 프레임 game(뮤터블)을 읽어 메시에 직접 쓴다 (React 리렌더 0회).
 * useFrame 은 Rig 한 곳뿐: 먼저 tick(경기 진행·소리·HUD)을 돌리고, 그 결과로 메시를 옮긴다.
 */

/** 타격 순간 라켓을 공 쪽으로 끌어당겨 그리는 연출 (Match 가 쓴다) */
export interface SceneFx {
  /** 남은 시간(초) */
  pull: number;
  pullTo: Vec3 | null;
}

export const PULL_S = 0.08;

const { table, net, ball: BALL } = TT;
const TOP = table.top;
const BLUE = "#1f4fa0";
const LINE = "#f4f4f4";
const BG = "#0b0c10";
const FLOOR = "#17191f";
const WOOD = "#b98a55";
/** 눈에 보이는 회전 속도 상한 (rad/s) */
const MAX_SPIN_VIS = 40;
const TRAIL_N = 8;
const PADDLE_R = 0.08;
const NET_W = table.width + 0.3;
/** 손잡이 기울기: 라켓 쥔 손 쪽 아래로 */
const HANDLE_TILT = 0.45;

interface RigProps {
  game: TableTennisGame;
  paddle: PaddleTracker;
  /** 지금 라켓인 손 (경기 중에 바뀔 수 있다). 아직 모르면 null */
  getHand: () => Hand | null;
  fx: SceneFx;
  tick: (dt: number) => number;
}

export function Scene(props: RigProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [...TT.camera.pos], fov: TT.camera.fov, near: 0.05, far: 60 }}
      gl={{ antialias: true }}
      onCreated={({ camera }) => camera.lookAt(...TT.camera.lookAt)}
      style={{ position: "absolute", inset: 0 }}
    >
      <color attach="background" args={[BG]} />
      <fog attach="fog" args={[BG, 6, 16]} />
      <ambientLight intensity={0.35} />
      <hemisphereLight args={["#cfd8ff", "#101014", 0.35]} />
      <directionalLight
        position={[0.6, 5, 0.8]}
        intensity={1.8}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-2}
        shadow-camera-right={2}
        shadow-camera-top={2}
        shadow-camera-bottom={-2}
      />
      <Arena />
      <Rig {...props} />
    </Canvas>
  );
}

/** 움직이지 않는 것들: 바닥, 탁구대, 선, 다리, 네트 */
function Arena() {
  const legs: [number, number][] = [
    [-0.62, -1.1],
    [0.62, -1.1],
    [-0.62, 1.1],
    [0.62, 1.1],
  ];
  const lineY = TOP + 0.0006;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color={FLOOR} roughness={0.95} />
      </mesh>

      <mesh position={[0, TOP - 0.0125, 0]} receiveShadow>
        <boxGeometry args={[table.width, 0.025, table.length]} />
        <meshStandardMaterial color={BLUE} roughness={0.55} />
      </mesh>
      {/* 옆선·끝선 2cm, 가운데 선 */}
      {[-1, 1].map((s) => (
        <mesh key={`side${s}`} position={[s * (table.halfW - 0.01), lineY, 0]} receiveShadow>
          <boxGeometry args={[0.02, 0.001, table.length]} />
          <meshStandardMaterial color={LINE} />
        </mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={`end${s}`} position={[0, lineY, s * (table.halfL - 0.01)]} receiveShadow>
          <boxGeometry args={[table.width, 0.001, 0.02]} />
          <meshStandardMaterial color={LINE} />
        </mesh>
      ))}
      <mesh position={[0, lineY, 0]} receiveShadow>
        <boxGeometry args={[0.006, 0.001, table.length]} />
        <meshStandardMaterial color={LINE} />
      </mesh>

      {legs.map(([x, z]) => (
        <mesh key={`${x},${z}`} position={[x, (TOP - 0.025) / 2, z]}>
          <boxGeometry args={[0.05, TOP - 0.025, 0.05]} />
          <meshStandardMaterial color="#2a2d33" />
        </mesh>
      ))}

      {/* 네트: 반투명 그물, 흰 테이프, 지지대 */}
      <mesh position={[0, TOP + net.height / 2, 0]} castShadow>
        <planeGeometry args={[NET_W, net.height]} />
        <meshStandardMaterial color="#0d0f14" transparent opacity={0.6} side={2} depthWrite={false} />
      </mesh>
      <mesh position={[0, TOP + net.height - 0.006, 0]}>
        <boxGeometry args={[NET_W, 0.012, 0.004]} />
        <meshStandardMaterial color={LINE} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`post${s}`} position={[s * (NET_W / 2 + 0.01), TOP + net.height / 2, 0]}>
          <boxGeometry args={[0.02, net.height + 0.02, 0.03]} />
          <meshStandardMaterial color="#30343c" />
        </mesh>
      ))}
    </group>
  );
}

/** 회전이 보이도록: 흰 바탕에 주황 띠와 점 */
function makeBallTexture(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#fbfbf6";
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = "#ff7a1a";
  g.fillRect(0, 58, 256, 12);
  g.fillStyle = "#1b1b1b";
  for (const [x, y] of [
    [64, 30],
    [192, 98],
  ]) {
    g.beginPath();
    g.arc(x, y, 12, 0, Math.PI * 2);
    g.fill();
  }
  return new CanvasTexture(c);
}

function Paddle({ face, opacity, tilt }: { face: string; opacity: number; tilt: number }) {
  const d = PADDLE_R + 0.045;
  return (
    <group>
      <mesh rotation-x={Math.PI / 2} castShadow>
        <cylinderGeometry args={[PADDLE_R, PADDLE_R, 0.012, 40]} />
        <meshStandardMaterial color={face} roughness={0.7} transparent={opacity < 1} opacity={opacity} />
      </mesh>
      <mesh position={[Math.sin(tilt) * d, -Math.cos(tilt) * d, 0]} rotation-z={tilt}>
        <boxGeometry args={[0.026, 0.1, 0.022]} />
        <meshStandardMaterial color={WOOD} roughness={0.8} transparent={opacity < 1} opacity={opacity} />
      </mesh>
    </group>
  );
}

const tmpQ = new Quaternion();
const tmpAxis = new Vector3();

function Rig({ game, paddle, getHand, fx, tick }: RigProps) {
  const ballRef = useRef<Mesh>(null);
  const shadowRef = useRef<Mesh>(null);
  const myRef = useRef<Group>(null);
  const oppRef = useRef<Group>(null);
  const oppPaddleRef = useRef<Group>(null);
  const bodyRef = useRef<Group>(null);

  const texture = useMemo(() => makeBallTexture(), []);
  const trailLine = useMemo(() => {
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(new Float32Array(TRAIL_N * 3), 3));
    const colors = new Float32Array(TRAIL_N * 4);
    for (let i = 0; i < TRAIL_N; i++) {
      colors.set([1, 1, 1, 0.55 * (1 - i / TRAIL_N)], i * 4);
    }
    geo.setAttribute("color", new BufferAttribute(colors, 4));
    geo.setDrawRange(0, 0);
    const line = new Line(geo, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    line.frustumCulled = false;
    return line;
  }, []);
  // 꼬리 점들. 공이 바뀌면(새 랠리) 비운다
  const trailRef = useRef<{ pts: Vec3[]; last: Ball | null }>({ pts: [], last: null });

  // 오른손이면 손잡이가 오른쪽 아래로 (화면은 거울). 손을 바꿔 쥐면 드물게 한 번 다시 그린다
  const [hand, setHand] = useState<Hand>(() => getHand() ?? "Right");
  const tilt = hand === "Right" ? HANDLE_TILT : -HANDLE_TILT;

  useFrame((_, rawDelta) => {
    // 일시정지면 tick 이 0 을 돌려준다: 공 회전·라켓 당김도 멈춘다
    const delta = tick(Math.min(0.1, rawDelta));
    const h = getHand();
    if (h && h !== hand) setHand(h);

    // 공
    const b = game.ball;
    const mesh = ballRef.current;
    const shadow = shadowRef.current;
    if (mesh && shadow) {
      mesh.visible = b !== null;
      shadow.visible = false;
      if (b) {
        mesh.position.set(b.p.x, b.p.y, b.p.z);
        const wl = Math.hypot(b.w.x, b.w.y, b.w.z);
        if (wl > 1e-6) {
          const ang = Math.min(wl, MAX_SPIN_VIS) * delta * game.slowFactor;
          tmpAxis.set(b.w.x / wl, b.w.y / wl, b.w.z / wl);
          mesh.quaternion.premultiply(tmpQ.setFromAxisAngle(tmpAxis, ang));
        }
        // 그림자: 대 위에 있을 때만. 높을수록 크고 옅게
        const over = Math.abs(b.p.x) <= table.halfW && Math.abs(b.p.z) <= table.halfL && b.p.y >= TOP;
        if (over) {
          const h = b.p.y - BALL.r - TOP;
          shadow.visible = true;
          shadow.position.set(b.p.x, TOP + 0.001, b.p.z);
          shadow.scale.setScalar(1 + h * 2.5);
          (shadow.material as MeshBasicMaterial).opacity = 0.55 / (1 + h * 5);
        }
      }
    }

    // 꼬리
    const trail = trailRef.current;
    if (b !== trail.last) {
      trail.pts = [];
      trail.last = b;
    }
    if (b && delta > 0) {
      trail.pts.unshift({ x: b.p.x, y: b.p.y, z: b.p.z });
      if (trail.pts.length > TRAIL_N) trail.pts.pop();
    }
    const geo = trailLine.geometry;
    const pos = geo.getAttribute("position") as BufferAttribute;
    trail.pts.forEach((p, i) => pos.setXYZ(i, p.x, p.y, p.z));
    pos.needsUpdate = true;
    geo.setDrawRange(0, trail.pts.length);

    // 내 라켓: 타격 순간 잠깐 공 쪽으로
    const my = myRef.current;
    if (my) {
      let x = paddle.pos.x;
      let y = paddle.pos.y;
      let z = table.halfL;
      if (fx.pull > 0 && fx.pullTo) {
        const k = 0.6 * (fx.pull / PULL_S);
        x += (fx.pullTo.x - x) * k;
        y += (fx.pullTo.y - y) * k;
        z += (fx.pullTo.z - z) * k;
      }
      my.position.set(x, y, z);
      my.visible = paddle.visible || game.phase === "ready";
    }

    // 상대: 라켓은 타격면, 몸은 뒤에서 따라온다
    const opp = game.opponent;
    oppRef.current?.position.set(opp.pos.x, opp.pos.y, -table.halfL - 0.03);
    if (oppPaddleRef.current) oppPaddleRef.current.rotation.x = -0.9 * opp.swingT;
    const body = bodyRef.current;
    if (body) {
      body.position.x += (opp.pos.x * 0.8 - body.position.x) * (1 - Math.exp(-delta * 6));
    }
  });

  return (
    <>
      <mesh ref={ballRef} visible={false}>
        <sphereGeometry args={[BALL.r, 24, 16]} />
        <meshStandardMaterial map={texture ?? undefined} color={texture ? "#ffffff" : "#fbfbf6"} roughness={0.4} />
      </mesh>
      <mesh ref={shadowRef} rotation-x={-Math.PI / 2} visible={false}>
        <circleGeometry args={[BALL.r, 24]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <primitive object={trailLine} />

      <group ref={myRef}>
        <Paddle face="#d8262b" opacity={0.75} tilt={tilt} />
      </group>

      <group ref={oppRef}>
        <group ref={oppPaddleRef}>
          <Paddle face="#141414" opacity={1} tilt={0.5} />
        </group>
      </group>
      <group ref={bodyRef} position={[0, 0, -table.halfL - 0.55]}>
        <mesh position={[0, 1.05, 0]} castShadow>
          <capsuleGeometry args={[0.2, 0.55, 6, 16]} />
          <meshStandardMaterial color="#3b4150" roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.6, 0]} castShadow>
          <sphereGeometry args={[0.12, 20, 16]} />
          <meshStandardMaterial color="#565d70" roughness={0.8} />
        </mesh>
      </group>
    </>
  );
}
