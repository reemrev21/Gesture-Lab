/**
 * 화면 효과의 상태(즙 알갱이·얼룩·연기·불꽃·점수 팝업·번쩍임·흔들림·일섬 줄).
 * 상태만 들고 update(dt) 로 늙힌다. 그리기는 renderer.ts 가 한다.
 * 크기는 모두 뷰포트 짧은 변(short) 비율로 잡는다.
 */

export type ParticleKind = "drop" | "smoke" | "spark" | "ember";

export interface Particle {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 반지름(px) */
  r: number;
  color: string;
  age: number;
  life: number;
  /** 중력 배수 (연기는 음수로 떠오른다) */
  grav: number;
}

export interface Splat {
  x: number;
  y: number;
  color: string;
  age: number;
  /** 얼룩을 이루는 방울들 (중심 기준 dx, dy, r) */
  blobs: [number, number, number][];
}

export interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  /** 글자 크기(px) */
  size: number;
  age: number;
  life: number;
}

export interface SlashLine {
  x: number;
  y: number;
  angle: number;
  age: number;
  life: number;
}

const SPLAT_LIFE = 4;
const SPLAT_MAX = 40;
const PARTICLE_MAX = 900;
const POPUP_LIFE = 0.9;

const rand = (a: number, b: number): number => a + Math.random() * (b - a);

export class Effects {
  readonly particles: Particle[] = [];
  readonly splats: Splat[] = [];
  readonly popups: Popup[] = [];
  readonly slashes: SlashLine[] = [];
  /** 번쩍임: 남은 세기 0~1 과 색 */
  flash = 0;
  flashColor = "255,255,255";
  private shakeLeft = 0;
  private shakeDur = 0;
  private shakeAmp = 0;
  /** 화면 아래로 떨어지는 가속 (px/s²) */
  private gravity: number;

  constructor(
    private short: number,
    height: number,
  ) {
    this.gravity = height * 1.4;
  }

  resize(short: number, height: number): void {
    this.short = short;
    this.gravity = height * 1.4;
  }

  /** 베인 선(angle)에서 양옆으로 즙이 튄다. 많을수록 (피버) n 을 키운다 */
  juice(x: number, y: number, color: string, angle: number, n: number, size: number): void {
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const tx = Math.cos(angle);
    const ty = Math.sin(angle);
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const along = rand(-0.6, 0.6);
      const sp = this.short * rand(0.25, 0.9);
      const spread = rand(0.15, 1);
      this.push({
        kind: "drop",
        x: x + tx * along * size,
        y: y + ty * along * size,
        vx: (nx * side * spread + tx * rand(-0.5, 0.5)) * sp,
        vy: (ny * side * spread + ty * rand(-0.5, 0.5)) * sp - this.short * rand(0.1, 0.4),
        r: this.short * rand(0.004, 0.011),
        color,
        age: 0,
        life: rand(0.35, 0.75),
        grav: 1,
      });
    }
  }

  /** 배경에 남는 즙 얼룩 */
  splat(x: number, y: number, color: string, size: number): void {
    const blobs: [number, number, number][] = [[0, 0, size * rand(0.45, 0.6)]];
    const n = 7 + Math.floor(Math.random() * 6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = size * rand(0.35, 1.25);
      blobs.push([Math.cos(a) * d, Math.sin(a) * d, size * rand(0.05, 0.2)]);
    }
    this.splats.push({ x, y, color, age: 0, blobs });
    while (this.splats.length > SPLAT_MAX) this.splats.shift();
  }

  /** 폭탄 폭발: 불티와 검은 연기 */
  explode(x: number, y: number): void {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = this.short * rand(0.4, 1.6);
      this.push({
        kind: "ember",
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: this.short * rand(0.003, 0.008),
        color: Math.random() < 0.5 ? "255,200,90" : "255,120,40",
        age: 0,
        life: rand(0.3, 0.8),
        grav: 0.6,
      });
    }
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = this.short * rand(0.05, 0.45);
      this.push({
        kind: "smoke",
        x: x + Math.cos(a) * this.short * 0.02,
        y: y + Math.sin(a) * this.short * 0.02,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: this.short * rand(0.03, 0.07),
        color: Math.random() < 0.5 ? "20,20,22" : "50,48,46",
        age: 0,
        life: rand(0.8, 1.6),
        grav: -0.08,
      });
    }
  }

  /** 폭탄 심지 끝의 불꽃 (매 프레임 조금씩) */
  fuse(x: number, y: number): void {
    for (let i = 0; i < 2; i++) {
      const a = -Math.PI / 2 + rand(-1.4, 1.4);
      const sp = this.short * rand(0.1, 0.35);
      this.push({
        kind: "spark",
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: this.short * rand(0.002, 0.004),
        color: Math.random() < 0.6 ? "255,230,140" : "255,150,60",
        age: 0,
        life: rand(0.12, 0.3),
        grav: 0.4,
      });
    }
  }

  popup(x: number, y: number, text: string, color: string, scale = 1): void {
    this.popups.push({ x, y, text, color, size: this.short * 0.045 * scale, age: 0, life: POPUP_LIFE * (scale > 1 ? 1.4 : 1) });
  }

  doFlash(alpha: number, color = "255,255,255"): void {
    this.flash = Math.max(this.flash, alpha);
    this.flashColor = color;
  }

  shake(amp: number, dur: number): void {
    this.shakeAmp = Math.max(this.shakeAmp * (this.shakeLeft > 0 ? 1 : 0), amp);
    this.shakeDur = dur;
    this.shakeLeft = dur;
  }

  slash(x: number, y: number, angle: number): void {
    this.slashes.push({ x, y, angle, age: 0, life: 0.45 });
  }

  /** 지금 화면 흔들림 (px) */
  shakeOffset(): { x: number; y: number } {
    if (this.shakeLeft <= 0) return { x: 0, y: 0 };
    const k = this.shakeLeft / this.shakeDur;
    const a = this.shakeAmp * k;
    return { x: rand(-a, a), y: rand(-a, a) };
  }

  update(dt: number): void {
    const d = Math.min(Math.max(dt, 0), 0.05);
    this.shakeLeft = Math.max(0, this.shakeLeft - d);
    this.flash = Math.max(0, this.flash - d * 3);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += d;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += this.gravity * p.grav * d;
      if (p.kind === "smoke") {
        p.vx *= 1 - 1.8 * d;
        p.vy *= 1 - 1.8 * d;
        p.r *= 1 + 0.9 * d;
      }
      p.x += p.vx * d;
      p.y += p.vy * d;
    }
    for (let i = this.splats.length - 1; i >= 0; i--) {
      this.splats[i].age += d;
      if (this.splats[i].age >= SPLAT_LIFE) this.splats.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += d;
      p.y -= this.short * 0.12 * d;
      if (p.age >= p.life) this.popups.splice(i, 1);
    }
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      this.slashes[i].age += d;
      if (this.slashes[i].age >= this.slashes[i].life) this.slashes.splice(i, 1);
    }
  }

  /** 얼룩의 지금 불투명도 (처음엔 진하고 4초에 걸쳐 사라진다) */
  static splatAlpha(s: Splat): number {
    const k = s.age / SPLAT_LIFE;
    return 0.55 * (1 - k * k);
  }

  private push(p: Particle): void {
    if (this.particles.length >= PARTICLE_MAX) this.particles.shift();
    this.particles.push(p);
  }
}
