"use client";

import { RoundedBox } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useRef } from "react";
import { Color, type Mesh, type MeshStandardMaterial } from "three";
import { config } from "@/lib/config";
import { frame } from "@/lib/frame";

const CARD_COUNT = 5;
const CARD_W = 1.4;
const CARD_H = 2;
const CARD_GAP = 0.35;

/** 커서(뷰포트 픽셀)를 z=0 평면의 월드 좌표로 바꾼 값. 매 프레임 Cursor 가 갱신한다. */
const cursorWorld = { x: 0, y: 0, visible: false };

export function Scene() {
  return (
    <Canvas
      camera={{ position: [0, 0, 6], fov: 50 }}
      gl={{ alpha: true, antialias: true }}
      style={{ position: "fixed", inset: 0, pointerEvents: "none" }}
    >
      <ambientLight intensity={0.6} />
      <directionalLight position={[3, 4, 5]} intensity={1.4} />
      <Cursor />
      {Array.from({ length: CARD_COUNT }, (_, i) => (
        <Card key={i} x={(i - (CARD_COUNT - 1) / 2) * (CARD_W + CARD_GAP)} />
      ))}
    </Canvas>
  );
}

function Cursor() {
  const ref = useRef<Mesh>(null);

  useFrame((state) => {
    const mesh = ref.current;
    if (!mesh) return;

    const { cursor, pinchRatio } = frame;
    cursorWorld.visible = cursor.visible;
    mesh.visible = cursor.visible;
    if (!cursor.visible) return;

    const { width, height } = state.viewport;
    const { width: sw, height: sh } = state.size;
    cursorWorld.x = (cursor.filtered.x / sw - 0.5) * width;
    cursorWorld.y = -(cursor.filtered.y / sh - 0.5) * height;
    mesh.position.set(cursorWorld.x, cursorWorld.y, 0.5);

    // pinch 비율이 작을수록 링이 작아짐 (임계값 튜닝용 미리보기)
    const ratio = pinchRatio ?? 1;
    const s = 0.6 + Math.min(ratio, 1) * 0.6;
    mesh.scale.setScalar(s);
    const material = mesh.material as MeshStandardMaterial;
    material.color.set(ratio < config.pinchPreviewThreshold ? "#FFFFFF" : "#8A8A8A");
  });

  return (
    <mesh ref={ref} visible={false}>
      <torusGeometry args={[0.18, 0.035, 16, 48]} />
      <meshStandardMaterial emissive="#222" />
    </mesh>
  );
}

const BASE = new Color("#2A2A2A");
const HOVER = new Color("#FFFFFF");

function Card({ x }: { x: number }) {
  const ref = useRef<Mesh>(null);

  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;

    const hovered =
      cursorWorld.visible && Math.abs(cursorWorld.x - x) < CARD_W / 2 && Math.abs(cursorWorld.y) < CARD_H / 2;

    // React state 없이 직접 보간 (리렌더 0회)
    const k = 1 - Math.exp(-delta * 12);
    const targetZ = hovered ? 0.4 : 0;
    mesh.position.z += (targetZ - mesh.position.z) * k;
    mesh.rotation.y += ((hovered ? 0 : 0.15) - mesh.rotation.y) * k;
    (mesh.material as MeshStandardMaterial).color.lerp(hovered ? HOVER : BASE, k);
  });

  return (
    <RoundedBox ref={ref} args={[CARD_W, CARD_H, 0.08]} radius={0.06} position={[x, 0, 0]}>
      <meshStandardMaterial color={BASE} roughness={0.4} metalness={0.1} />
    </RoundedBox>
  );
}
