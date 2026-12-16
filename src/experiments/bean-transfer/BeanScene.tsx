"use client";

import { Canvas, useFrame, type RootState } from "@react-three/fiber";
import { useRef } from "react";
import type { Mesh, MeshStandardMaterial } from "three";
import { frame } from "@/lib/frame";
import type { Bean, BeanGame } from "./game";
import type { LoopState } from "./loop";

/**
 * 콩·그릇·집기 커서를 그리는 R3F 장면. 001 과 같은 카메라.
 * 모든 위치는 매 프레임 game(뮤터블)을 읽어 메시에 직접 쓴다 (React 리렌더 0회).
 */

const TABLE = "#C4C4C4";
const HELD = "#FFFFFF";
/** 바닥에 떨어진 뒤 튀는 시간(ms) */
const BOUNCE_MS = 350;
/** 그릇에 콩이 들어갔을 때 테두리가 커졌다 줄어드는 시간(ms) */
const PULSE_MS = 150;
/** 든 콩 아래 그림자 오프셋(px) */
const SHADOW_DX = 6;
const SHADOW_DY = 8;

export function BeanScene({ game, loop }: { game: BeanGame; loop: LoopState }) {
  return (
    <Canvas
      camera={{ position: [0, 0, 6], fov: 50 }}
      gl={{ alpha: true, antialias: true }}
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <Bowl game={game} />
      {game.beans.map((bean) => (
        <BeanMesh key={bean.id} bean={bean} game={game} />
      ))}
      <PinchCursor game={game} loop={loop} />
    </Canvas>
  );
}

/** 뷰포트 px → z=0 평면 월드 좌표 */
function toWorld(px: number, py: number, state: RootState): [number, number] {
  const { width, height } = state.viewport;
  const { width: sw, height: sh } = state.size;
  return [(px / sw - 0.5) * width, -(py / sh - 0.5) * height];
}

/** px 길이 → 월드 길이 */
function scaleOf(px: number, state: RootState): number {
  return (px * state.viewport.width) / state.size.width;
}

function BeanMesh({ bean, game }: { bean: Bean; game: BeanGame }) {
  const ref = useRef<Mesh>(null);
  const shadowRef = useRef<Mesh>(null);
  /** 화면에 보이는 위치(px). 게임 좌표를 향해 보간한다 */
  const shown = useRef({ x: bean.x, y: bean.y });

  useFrame((state, delta) => {
    const mesh = ref.current;
    const shadow = shadowRef.current;
    if (!mesh || !shadow) return;

    mesh.visible = true;

    const held = bean.state === "held";
    const p = shown.current;
    if (held) {
      p.x = bean.x;
      p.y = bean.y;
    } else {
      const k = 1 - Math.exp(-delta * 10);
      p.x += (bean.x - p.x) * k;
      p.y += (bean.y - p.y) * k;
    }

    const [wx, wy] = toWorld(p.x, p.y, state);
    const r = scaleOf(game.layout.beanR, state);

    // 바닥에 떨어졌거나 그릇에 들어간 직후 잠깐 튄다. 그릇 안 콩은 그 뒤 제자리에 보인 채 남는다
    let z = 0;
    const landedAt = bean.state === "bowl" ? bean.scoredAt : bean.droppedAt;
    if (held) z = 0.3;
    else if (landedAt !== null) {
      const t = performance.now() - landedAt;
      if (t < BOUNCE_MS) z = 0.25 * Math.abs(Math.sin((Math.PI * t) / BOUNCE_MS)) * (1 - t / BOUNCE_MS);
    }

    mesh.position.set(wx, wy, z);
    mesh.scale.setScalar(r * (held ? 1.25 : 1));
    (mesh.material as MeshStandardMaterial).color.set(held ? HELD : TABLE);

    shadow.visible = held;
    if (held) {
      const [sx, sy] = toWorld(p.x + SHADOW_DX, p.y + SHADOW_DY, state);
      shadow.position.set(sx, sy, 0.01);
      shadow.scale.setScalar(r * 1.1);
    }
  });

  return (
    <>
      <mesh ref={ref}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshStandardMaterial color={TABLE} roughness={0.5} metalness={0.05} />
      </mesh>
      <mesh ref={shadowRef} visible={false}>
        <circleGeometry args={[1, 32]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.45} />
      </mesh>
    </>
  );
}

function Bowl({ game }: { game: BeanGame }) {
  const baseRef = useRef<Mesh>(null);
  const rimRef = useRef<Mesh>(null);
  const seen = useRef(game.inBowl);
  const pulseAt = useRef(Number.NEGATIVE_INFINITY);

  useFrame((state) => {
    const base = baseRef.current;
    const rim = rimRef.current;
    if (!base || !rim) return;

    const { bowl } = game.layout;
    const [wx, wy] = toWorld(bowl.x, bowl.y, state);
    const r = scaleOf(bowl.r, state);

    if (game.inBowl !== seen.current) {
      seen.current = game.inBowl;
      pulseAt.current = performance.now();
    }
    const t = performance.now() - pulseAt.current;
    const pulse = t < PULSE_MS ? 1 + 0.08 * Math.sin((Math.PI * t) / PULSE_MS) : 1;

    base.position.set(wx, wy, -0.02);
    base.scale.setScalar(r);
    rim.position.set(wx, wy, 0);
    rim.scale.setScalar(r * pulse);
  });

  return (
    <>
      <mesh ref={baseRef}>
        <circleGeometry args={[1, 64]} />
        <meshStandardMaterial color="#161616" roughness={0.9} />
      </mesh>
      <mesh ref={rimRef}>
        <torusGeometry args={[1, 0.05, 12, 64]} />
        <meshStandardMaterial color="#555555" />
      </mesh>
    </>
  );
}

/**
 * 집기 지점에 그리는 링. 반지름은 집기 반경.
 * - 벌린 손: 회색, 콩이 반경 안에 들어오면 흰색 (지금 쥐면 집힌다는 신호)
 * - 쥔 손(게임 판정 기준): 작아진다. 콩을 들고 있으면 흰색, 빈손이면 회색
 */
function PinchCursor({ game, loop }: { game: BeanGame; loop: LoopState }) {
  const ref = useRef<Mesh>(null);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;
    const { pinch } = frame;
    mesh.visible = pinch.visible;
    if (!pinch.visible) return;

    const [wx, wy] = toWorld(pinch.point.x, pinch.point.y, state);
    mesh.position.set(wx, wy, 0.5);
    mesh.scale.setScalar(scaleOf(game.layout.grabR, state) * (loop.held ? 0.6 : 1));

    const d = game.nearestTableDistance(pinch.point);
    const inRange = d !== null && d <= game.layout.grabR;
    const bright = loop.held ? game.heldId !== null : inRange;
    (mesh.material as MeshStandardMaterial).color.set(bright ? HELD : "#8A8A8A");
  });

  return (
    <mesh ref={ref} visible={false}>
      <torusGeometry args={[1, 0.12, 12, 48]} />
      <meshStandardMaterial color="#8A8A8A" emissive="#222222" />
    </mesh>
  );
}
