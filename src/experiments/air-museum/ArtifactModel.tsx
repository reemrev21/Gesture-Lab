"use client";

import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Box3, Group, MeshStandardMaterial, Quaternion, type Material, type Mesh } from "three";
import { ARTIFACTS } from "./artifacts";
import type { Quat } from "./trackball";

/**
 * 유물 모델 한 벌 (전시실용 lo / 감상용 hi). 모델은 museum-blender.py 가 가운데를 원점에, 가장 긴 변을 1 로 맞춰 두었다.
 * 크기(displaySize·배율)는 쓰는 쪽 그룹이 정한다.
 * 받은 장면은 캐시에 한 벌뿐이라 clone 해서 쓴다 (같은 유물이 전시실과 감상에 동시에 뜬다).
 */

export const DRACO_PATH = "/museum/draco/";

/** 텍스처 없는 석고 스캔을 따뜻한 대리석처럼 */
const CAST = { color: "#efe9df", roughness: 0.55, metalness: 0 } as const;
const castShared = new MeshStandardMaterial(CAST);

export const modelUrl = (artifact: number, lo: boolean) => (lo ? ARTIFACTS[artifact].modelLo : ARTIFACTS[artifact].model);

export function preloadModel(artifact: number, lo: boolean): void {
  useGLTF.preload(modelUrl(artifact, lo), DRACO_PATH);
}

export const toThreeQuat = (q: Quat) => new Quaternion(q.x, q.y, q.z, q.w);

interface ModelProps {
  artifact: number;
  lo: boolean;
  /** 재질을 이 인스턴스만의 것으로 복제하고 투명 처리를 켠다 (감상 화면에서 걷어 낼 때 투명도를 바꾼다) */
  unique?: boolean;
  onLoaded?: () => void;
}

export function ArtifactModel({ artifact, lo, unique = false, onLoaded }: ModelProps) {
  const a = ARTIFACTS[artifact];
  const { scene } = useGLTF(modelUrl(artifact, lo), DRACO_PATH);
  const object = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const own = (mat: Material) => {
        const next = a.cast ? (unique ? new MeshStandardMaterial(CAST) : castShared) : unique ? mat.clone() : mat;
        if (unique) next.transparent = true;
        return next;
      };
      m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material);
    });
    return c;
  }, [scene, a.cast, unique]);
  useEffect(() => {
    onLoaded?.();
  }, [object, onLoaded]);
  return <primitive object={object} />;
}

const restCache = new Map<string, number>();

/**
 * 진열대 위에 얹을 때 모델을 올릴 높이 (단위 길이 1 기준): 처음 자세로 돌린 모델의 바닥이 −0.5 에 오도록.
 * 전시실 lo 모델로 한 번 재서 캐시한다.
 */
export function useRestOffset(artifact: number, initial: Quat): number {
  const { scene } = useGLTF(modelUrl(artifact, true), DRACO_PATH);
  const key = `${artifact}:${initial.x},${initial.y},${initial.z},${initial.w}`;
  const cached = restCache.get(key);
  if (cached !== undefined) return cached;
  const holder = new Group();
  holder.quaternion.copy(toThreeQuat(initial));
  holder.add(scene.clone(true));
  holder.updateMatrixWorld(true);
  const box = new Box3().setFromObject(holder, true);
  const v = Number.isFinite(box.min.y) ? -0.5 - box.min.y : 0;
  restCache.set(key, v);
  return v;
}

/** 받는 중 표시: 천천히 도는 작은 고리 */
export function LoadingRing() {
  const ref = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.z += dt * 1.5;
  });
  return (
    <mesh ref={ref} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[0.18, 0.012, 8, 48, Math.PI * 1.5]} />
      <meshBasicMaterial color="#d8c6a4" transparent opacity={0.7} />
    </mesh>
  );
}

/** 모델을 못 받았을 때 장면 전체가 멈추지 않도록 */
export class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
