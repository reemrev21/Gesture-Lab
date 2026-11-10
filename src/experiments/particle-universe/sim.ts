import {
  DataTexture,
  FloatType,
  NearestFilter,
  RGBAFormat,
  Vector2,
  Vector3,
  Vector4,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from "three";
import { GPUComputationRenderer, type Variable } from "three/examples/jsm/misc/GPUComputationRenderer.js";
import { universe } from "./config";
import { makeGalaxy } from "./galaxy";
import type { Burst, Source, SourceKind } from "./interact";
import { fillHome } from "./orbit";
import { MAX_BURSTS, MAX_SEEDS, MAX_SOURCES, POSITION_FRAG, VELOCITY_FRAG } from "./shaders";
import type { Seed } from "./vortex";

export interface SimUniforms {
  timeS: number;
  dt: number;
  scale: number;
  sources: readonly [Source, Source];
  bursts: readonly Burst[];
  seeds: readonly Seed[];
}

export const KIND_CODE: Record<SourceKind, number> = { none: 0, repel: 1, attract: 2, collapse: 3, merged: 4 };

/** 속도 상한 (단위/초). 가장 큰 폭발(mergedPower × speed)보다 넉넉히 크게 */
const MAX_SPEED = 14;

/** WebGL2 이고 부동소수 텍스처에 그릴 수 있어야 한다 */
export function isSupported(gl: WebGLRenderer): boolean {
  return gl.capabilities.isWebGL2 && gl.extensions.has("EXT_color_buffer_float");
}

/** 제 궤도 유니폼 (계산 셰이더와 점 셰이더가 같은 객체를 쓴다) */
export function homeUniforms(home: Texture): Record<string, IUniform> {
  const t = (universe.tiltDeg * Math.PI) / 180;
  return {
    uHome: { value: home },
    uTime: { value: 0 },
    uScale: { value: 1 },
    uTilt: { value: new Vector2(Math.cos(t), Math.sin(t)) },
    uOrbit: { value: new Vector2(universe.physics.omega, universe.physics.omegaSoft) },
  };
}

/**
 * GPU 입자 시뮬레이션. size × size 개의 입자의 위치·속도를 텍스처 두 장에 두고 매 프레임 갱신한다.
 * 만들다 실패하면 던진다 (부르는 쪽이 미지원 안내로 바꾼다).
 */
export class UniverseSim {
  readonly size: number;
  /** [r, phase, height, rand] */
  readonly home: DataTexture;
  /** 점 셰이더와 나눠 쓰는 제 궤도 유니폼 */
  readonly shared: Record<string, IUniform>;
  private readonly homeData: Float32Array;
  private readonly gpu: GPUComputationRenderer;
  private readonly pos: Variable;
  private readonly vel: Variable;
  private readonly dt = { value: 0 };
  private readonly srcPos = Array.from({ length: MAX_SOURCES }, () => new Vector4());
  private readonly srcVel = Array.from({ length: MAX_SOURCES }, () => new Vector4());
  private readonly burst = Array.from({ length: MAX_BURSTS }, () => new Vector4());
  private readonly seedPos = Array.from({ length: MAX_SEEDS }, () => new Vector4());
  private readonly seedAxis = Array.from({ length: MAX_SEEDS }, () => new Vector3(0, 0, 1));

  constructor(gl: WebGLRenderer, size: number, seed: number) {
    this.size = size;
    this.homeData = makeGalaxy(size * size, seed);
    this.home = new DataTexture(this.homeData, size, size, RGBAFormat, FloatType);
    this.home.minFilter = this.home.magFilter = NearestFilter;
    this.home.needsUpdate = true;
    this.shared = homeUniforms(this.home);

    const gpu = (this.gpu = new GPUComputationRenderer(size, size, gl));
    const pos0 = gpu.createTexture();
    const vel0 = gpu.createTexture();
    fillHome(this.homeData, 0, 1, pos0.image.data as Float32Array, vel0.image.data as Float32Array);
    this.vel = gpu.addVariable("textureVelocity", VELOCITY_FRAG, vel0);
    this.pos = gpu.addVariable("texturePosition", POSITION_FRAG, pos0);
    gpu.setVariableDependencies(this.vel, [this.pos, this.vel]);
    gpu.setVariableDependencies(this.pos, [this.pos, this.vel]);

    const P = universe.physics;
    const F = universe.force;
    Object.assign(this.vel.material.uniforms, this.shared, {
      uDt: this.dt,
      uHomeForce: { value: new Vector3(P.homeK, P.homeSat, P.homeDamp) },
      uSrcPos: { value: this.srcPos },
      uSrcVel: { value: this.srcVel },
      uBurst: { value: this.burst },
      uSeedPos: { value: this.seedPos },
      uSeedAxis: { value: this.seedAxis },
      uRepel: { value: new Vector4(F.repel.radius, F.repel.strength, F.repel.deflect, F.repel.drag) },
      uRepelFullSpeed: { value: F.repel.dragFullSpeed },
      uAttract: { value: new Vector4(F.attract.radius, F.attract.strength, F.attract.soft, F.attract.swirl) },
      uAttractCore: { value: new Vector2(F.attract.core, F.attract.damp) },
      uCollapse: { value: new Vector4(F.collapse.strength, F.collapse.soft, F.collapse.core, F.collapse.coreDamp) },
      uCollapseSwirl: { value: new Vector2(F.collapse.swirl, F.collapse.dampZone) },
      uMerged: { value: new Vector3(F.merged.strengthMul, F.merged.coreMul, F.merged.swirlMul) },
      uBurstForce: { value: new Vector3(F.burst.speed, F.burst.radius, F.burst.jitter) },
      uVortex: { value: new Vector2(F.vortex.radius, F.vortex.strength) },
      uMaxSpeed: { value: MAX_SPEED },
    });
    Object.assign(this.pos.material.uniforms, this.shared, { uDt: this.dt });

    const error = gpu.init();
    if (error !== null) {
      this.dispose();
      throw new Error(error);
    }
  }

  get positions(): Texture {
    return this.gpu.getCurrentRenderTarget(this.pos).texture;
  }

  get velocities(): Texture {
    return this.gpu.getCurrentRenderTarget(this.vel).texture;
  }

  /** dt 는 maxDt 로 자른다 (탭을 가렸다 돌아와도 입자가 튀지 않는다). dt 가 0 이하·NaN 이면 아무것도 하지 않고 false */
  step(u: SimUniforms): boolean {
    if (!(u.dt > 0)) return false;
    this.dt.value = Math.min(u.dt, universe.physics.maxDt);
    this.shared.uTime.value = u.timeS;
    this.shared.uScale.value = u.scale;
    for (let i = 0; i < MAX_SOURCES; i++) {
      const s = u.sources[i];
      this.srcPos[i].set(s.pos.x, s.pos.y, s.pos.z, KIND_CODE[s.kind]);
      this.srcVel[i].set(s.vel.x, s.vel.y, s.vel.z, s.charge);
    }
    for (let i = 0; i < MAX_BURSTS; i++) {
      const b = u.bursts[i];
      if (b) this.burst[i].set(b.pos.x, b.pos.y, b.pos.z, b.power);
      else this.burst[i].set(0, 0, 0, 0);
    }
    for (let i = 0; i < MAX_SEEDS; i++) {
      const s = u.seeds[i];
      if (s) {
        this.seedPos[i].set(s.pos.x, s.pos.y, s.pos.z, s.strength);
        this.seedAxis[i].set(s.axis.x, s.axis.y, s.axis.z);
      } else this.seedPos[i].set(0, 0, 0, 0);
    }
    this.gpu.compute();
    return true;
  }

  /** 모든 입자를 timeS 시각의 제자리·제 속도로 되돌린다 */
  reset(timeS: number, scale: number): void {
    const pos = this.gpu.createTexture();
    const vel = this.gpu.createTexture();
    fillHome(this.homeData, timeS, scale, pos.image.data as Float32Array, vel.image.data as Float32Array);
    for (const [variable, tex] of [[this.pos, pos], [this.vel, vel]] as const) {
      for (const target of variable.renderTargets) this.gpu.renderTexture(tex, target);
      tex.dispose();
    }
  }

  dispose(): void {
    this.gpu.dispose();
    this.home.dispose();
  }
}
