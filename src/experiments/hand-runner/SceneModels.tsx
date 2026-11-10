"use client";

import { Clone, Environment, useGLTF, useTexture } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { AnimationMixer, Box3, RepeatWrapping, SRGBColorSpace, Vector2, Vector3, type AnimationAction, type Group, type Mesh, type MeshStandardMaterial, type Object3D } from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { SceneSource } from "./Scene";
import { BEHIND, TRACK_LEN, TRACK_W } from "./SceneParts";

/**
 * 내려받은 에셋으로 그리는 조각 (모두 CC0, public/runner/):
 * 로봇 = Quaternius "RobotExpressive"(three.js 예제), 방호벽·가로등·아스팔트·야경 HDRI = Poly Haven.
 * 불러오는 동안은 Suspense 로 멈추므로, 쓰는 쪽(Scene)이 코드로 그린 대역을 대신 보여 준다.
 */

const ROBOT = "/runner/robot.glb";
const BARRIER = "/runner/barrier/barrier.gltf";
const LAMP = "/runner/lamp/lamp.gltf";
const ROBOT_HEIGHT = 1.75;
/** 달리기 동작 한 바퀴가 자연스러워 보이는 속도 (m/s) */
const ROBOT_PACE = 9;

function castShadows(root: Object3D): void {
  root.traverse((o) => {
    if ((o as Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
}

/** 달리기 동작이 있는 로봇. 달리는 속도에 맞춰 발을 구른다 */
export function RobotRunner({ source }: { source: SceneSource }) {
  const gltf = useGLTF(ROBOT);
  const root = useRef<Group>(null);
  const { model, scale } = useMemo(() => {
    const copy = cloneSkinned(gltf.scene);
    castShadows(copy);
    // 뼈대의 월드 행렬이 서 있어야 스킨 메시의 크기가 제대로 재진다
    copy.updateMatrixWorld(true);
    const size = new Box3().setFromObject(copy).getSize(new Vector3());
    return { model: copy, scale: ROBOT_HEIGHT / Math.max(size.y, 1e-6) };
  }, [gltf.scene]);
  const anim = useRef<{ mixer: AnimationMixer; run: AnimationAction } | null>(null);
  const last = useRef<number | null>(null);

  useEffect(() => {
    const clip = gltf.animations.find((c) => c.name === "Running");
    if (!clip) return;
    const mixer = new AnimationMixer(model);
    const run = mixer.clipAction(clip);
    run.play();
    anim.current = { mixer, run };
    return () => {
      mixer.stopAllAction();
      anim.current = null;
    };
  }, [gltf.animations, model]);

  useFrame((_, dt) => {
    const a = anim.current;
    if (!a) return;
    const d = source.distanceM;
    const speed = last.current === null || dt <= 0 ? ROBOT_PACE : (d - last.current) / dt;
    last.current = d;
    // 멈추면(카운트다운·일시정지) 발도 멈춘다
    a.run.timeScale = Math.min(Math.max(speed / ROBOT_PACE, 0), 2);
    a.mixer.update(dt);
  });

  return (
    <group ref={root} rotation={[0, Math.PI, 0]} scale={scale}>
      <primitive object={model} />
    </group>
  );
}

/** 콘크리트 방호벽 (폭 1.55 m · 높이 0.82 m 모델을 레인에 맞게 키운다) */
export function BarrierModel() {
  const { scene } = useGLTF(BARRIER);
  return (
    <group>
      <Clone object={scene} scale={[0.94, 1.45, 1.2]} castShadow receiveShadow />
      {/* 밤길에서도 멀리서 읽히도록 윗면에 반사띠 */}
      <mesh position={[0, 1.2, 0]}>
        <boxGeometry args={[1.42, 0.04, 0.16]} />
        <meshStandardMaterial color="#f4f6fb" emissive="#dfe8ff" emissiveIntensity={0.9} />
      </mesh>
    </group>
  );
}

export function LampModel() {
  const { scene } = useGLTF(LAMP);
  return (
    <group>
      <Clone object={scene} scale={1.15} castShadow />
      {/* 등갓 자리에 빛 번짐을 낼 밝은 알 */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.3, 3.85, 0]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color="#fff1c9" emissive="#ffd98a" emissiveIntensity={3} />
        </mesh>
      ))}
    </group>
  );
}

const TILE_M = 3;

/** 실사 질감 아스팔트. 도로가 아니라 질감이 달린 거리만큼 흘러간다 */
export function AsphaltRoad({ source }: { source: SceneSource }) {
  const width = TRACK_W + 60;
  const length = TRACK_LEN + 40;
  const maps = useTexture(
    { map: "/runner/asphalt/diff.jpg", normalMap: "/runner/asphalt/nor_gl.jpg", roughnessMap: "/runner/asphalt/arm.jpg" },
    (loaded) => {
      loaded.map.colorSpace = SRGBColorSpace;
      for (const t of Object.values(loaded)) {
        t.wrapS = t.wrapT = RepeatWrapping;
        t.repeat.set(width / TILE_M, length / TILE_M);
        t.anisotropy = 8;
        t.needsUpdate = true;
      }
    },
  );
  const material = useRef<MeshStandardMaterial>(null);
  useFrame(() => {
    const m = material.current;
    if (!m) return;
    const y = (source.distanceM / TILE_M) % 1;
    for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.offset.y = y;
  });
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, BEHIND - TRACK_LEN / 2]} receiveShadow>
      <planeGeometry args={[width, length]} />
      <meshStandardMaterial ref={material} {...maps} color="#8d93a1" roughness={1} normalScale={new Vector2(1.2, 1.2)} />
    </mesh>
  );
}

/** 야경 HDRI: 배경이자 반사·주변광 */
export function NightSky() {
  return <Environment files="/runner/night.hdr" background backgroundBlurriness={0.35} backgroundIntensity={0.1} environmentIntensity={0.22} />;
}

/** 밝은 것(가로등·장벽·창)이 번지는 후처리. 이 컴포넌트가 있는 동안 화면 그리기를 맡는다 */
export function Bloom() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const composer = useMemo(() => {
    const c = new EffectComposer(gl);
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.3, 0.5, 1));
    c.addPass(new OutputPass());
    return c;
  }, [gl, scene, camera]);

  useEffect(() => {
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);
  }, [composer, size, dpr]);

  useEffect(() => () => composer.dispose(), [composer]);

  // 우선순위 1: R3F 의 기본 그리기를 끄고 이쪽에서 그린다
  useFrame((_, dt) => composer.render(dt), 1);
  return null;
}

