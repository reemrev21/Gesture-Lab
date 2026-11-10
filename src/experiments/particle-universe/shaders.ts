/**
 * 입자 우주(016)의 셰이더.
 * 계산 셰이더(속도·위치)는 GPUComputationRenderer 가 `resolution` 과 texturePosition·textureVelocity 를 붙여 준다.
 * 수치는 모두 유니폼으로 받는다 (config.ts 의 universe 가 유일한 출처).
 */

/** 제 궤도. orbit.ts 의 homeState 와 같은 식 */
const HOME_GLSL = /* glsl */ `
uniform sampler2D uHome;
uniform float uTime;
uniform float uScale;
uniform vec2 uTilt; // (cos, sin)
uniform vec2 uOrbit; // (omega, omegaSoft)

void homeState(vec4 h, out vec3 pos, out vec3 vel) {
  float w = uOrbit.x / (h.x + uOrbit.y);
  float th = h.y + uTime * w;
  float x = uScale * h.x * cos(th);
  float y = uScale * h.x * sin(th);
  pos = vec3(x, y * uTilt.x - h.z * uTilt.y, y * uTilt.y + h.z * uTilt.x);
  vel = vec3(-y * w, x * w * uTilt.x, x * w * uTilt.y);
}
`;

/** 손 2개·폭발 2개·씨앗 8개의 고정 길이 */
export const MAX_SOURCES = 2;
export const MAX_BURSTS = 2;
export const MAX_SEEDS = 8;

export const VELOCITY_FRAG = /* glsl */ `
${HOME_GLSL}
uniform float uDt;
uniform vec3 uHomeForce; // (homeK, homeSat, homeDamp)

uniform vec4 uSrcPos[${MAX_SOURCES}]; // xyz, kind (0 없음 1 밀기 2 끌기 3 압축 4 합쳐진 블랙홀)
uniform vec4 uSrcVel[${MAX_SOURCES}]; // xyz, charge
uniform vec4 uBurst[${MAX_BURSTS}]; // xyz, power (0 이면 없음)
uniform vec4 uSeedPos[${MAX_SEEDS}]; // xyz, strength
uniform vec3 uSeedAxis[${MAX_SEEDS}];

uniform vec4 uRepel; // radius, strength, deflect, drag
uniform float uRepelFullSpeed;
uniform vec4 uAttract; // radius, strength, soft, swirl
uniform vec2 uAttractCore; // core, damp
uniform vec4 uCollapse; // strength, soft, core, coreDamp
uniform vec2 uCollapseSwirl; // swirl, dampZone (core 의 몇 배까지 감쇠가 닿는지)
uniform vec3 uMerged; // strengthMul, coreMul, swirlMul
uniform vec3 uBurstForce; // speed, radius, jitter
uniform vec2 uVortex; // radius, strength
uniform float uMaxSpeed;

float bump(float x) {
  float k = 1.0 - min(x, 1.0) * min(x, 1.0);
  return k * k;
}

vec3 hash3(vec2 p) {
  vec3 q = vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)));
  return fract(sin(q) * 43758.5453) * 2.0 - 1.0;
}

/** 카메라 축(z) 둘레 접선. n 이 축과 나란하면 0 */
vec3 tangent(vec3 n) {
  vec3 t = vec3(-n.y, n.x, 0.0);
  float l = length(t);
  return l > 1e-4 ? t / l : vec3(0.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec3 p = texture2D(texturePosition, uv).xyz;
  vec3 v = texture2D(textureVelocity, uv).xyz;
  vec4 h = texture2D(uHome, uv);

  vec3 hp;
  vec3 hv;
  homeState(h, hp, hv);

  // 제자리로: 멀리 간 입자일수록 힘이 덜 늘어 늦게 돌아온다
  vec3 toHome = hp - p;
  float dh = length(toHome);
  vec3 a = uHomeForce.x * toHome / (1.0 + dh / uHomeForce.y) + uHomeForce.z * (hv - v);

  for (int i = 0; i < ${MAX_SOURCES}; i++) {
    float kind = uSrcPos[i].w;
    if (kind < 0.5) continue;
    vec3 diff = p - uSrcPos[i].xyz;
    float d = length(diff);
    vec3 n = d > 1e-5 ? diff / d : vec3(0.0, 0.0, 1.0);
    vec3 vs = uSrcVel[i].xyz;

    if (kind < 1.5) {
      // 편 손: 벽이 아니라 기울기. 다가오는 입자는 옆으로 비켜 흐르고, 움직이는 손은 물처럼 끌고 간다
      float w = bump(d / uRepel.x);
      if (w > 0.0) {
        a += uRepel.y * w * n;
        float vn = dot(v - vs, n);
        if (vn < 0.0) v -= n * vn * (1.0 - exp(-uRepel.z * w * uDt * 30.0));
        a += uRepel.w * w * min(length(vs) / uRepelFullSpeed, 1.0) * (vs - v);
      }
    } else if (kind < 2.5) {
      // 집게손: 가까운 입자만 끌어 손끝 둘레를 도는 덩어리로
      float w = bump(d / uAttract.x);
      if (w > 0.0) {
        float g = uAttract.y * w * d / (d * d + uAttract.z * uAttract.z);
        a -= g * smoothstep(0.0, uAttractCore.x, d) * n;
        a += uAttract.w * w * tangent(n);
        // 응집: 손 가까이에서는 손의 속도에 맞춰져 덩어리로 머문다 (없으면 스쳐 지나가 버린다)
        a += uAttractCore.y * w * w * (vs - v);
      }
    } else {
      // 주먹·합쳐진 블랙홀: 거리 제한 없이 삼키고, 중심에서는 인력을 끄고 감쇠해 구체를 이룬다
      bool merged = kind > 3.5;
      float charge = uSrcVel[i].w;
      float strength = uCollapse.x * (merged ? uMerged.x : 1.0);
      float core = uCollapse.z * (1.6 - 0.6 * charge) * (merged ? uMerged.y : 1.0);
      float swirl = uCollapseSwirl.x * (merged ? uMerged.z : 1.0);
      float g = strength * (0.4 + 0.6 * charge) * d / (d * d + uCollapse.y * uCollapse.y);
      float outside = smoothstep(core * 0.6, core, d);
      a -= g * outside * n;
      // 감쇠는 구체보다 넓게 닿는다: 빨려 든 입자가 반대편으로 뚫고 나가지 않는다
      a += uCollapse.w * (1.0 - smoothstep(core, core * uCollapseSwirl.y, d)) * (vs - v);
      a += swirl / (1.0 + 4.0 * d * d) * tangent(n);
    }
  }

  for (int i = 0; i < ${MAX_SEEDS}; i++) {
    float s = uSeedPos[i].w;
    if (s <= 0.0) continue;
    vec3 diff = p - uSeedPos[i].xyz;
    float x = length(diff) / uVortex.x;
    a += s * uVortex.y * exp(-x * x) * cross(uSeedAxis[i], diff);
  }

  v += a * uDt;

  // 폭발: 가속이 아니라 한 번의 속도. 입자마다 빠르기가 달라 껍질이 아니라 구름으로 퍼진다
  vec3 rnd = hash3(uv + h.w);
  for (int i = 0; i < ${MAX_BURSTS}; i++) {
    float power = uBurst[i].w;
    if (power <= 0.0) continue;
    vec3 diff = p - uBurst[i].xyz;
    float d = length(diff);
    vec3 n = d > 1e-5 ? diff / d : normalize(rnd + vec3(0.0, 0.0, 1e-3));
    vec3 dir = normalize(n + uBurstForce.z * rnd);
    float w = bump(d / (uBurstForce.y * (1.0 + power)));
    v += power * uBurstForce.x * w * mix(0.25, 1.0, h.w) * dir;
  }

  float speed = length(v);
  if (speed > uMaxSpeed) v *= uMaxSpeed / speed;
  // 한 번이라도 NaN 이 생기면 그 입자는 영영 사라지므로 제 궤도로 되돌린다
  if (!(dot(v, v) < 1e12)) v = hv;

  gl_FragColor = vec4(v, 0.0);
}
`;

export const POSITION_FRAG = /* glsl */ `
${HOME_GLSL}
uniform float uDt;

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec3 p = texture2D(texturePosition, uv).xyz;
  vec3 v = texture2D(textureVelocity, uv).xyz;
  p += v * uDt;
  if (!(dot(p, p) < 1e8)) {
    vec3 hp;
    vec3 hv;
    homeState(texture2D(uHome, uv), hp, hv);
    p = hp;
  }
  gl_FragColor = vec4(p, 0.0);
}
`;

export const POINTS_VERT = /* glsl */ `
${HOME_GLSL}
attribute vec2 ref;

uniform sampler2D uPos;
uniform sampler2D uVel;
uniform vec3 uPoint; // pointPx × dpr, pointJitter, 카메라 거리
uniform float uExposure;
uniform float uSpeedBlue;
uniform vec3 uRamp[5]; // 중심 금빛 → 주황 → 청록 → 파랑 → 가장자리 보라
uniform vec3 uHotColor;
uniform vec2 uHot; // radius, gain
uniform vec4 uSrcPos[${MAX_SOURCES}]; // xyz, kind
uniform vec4 uHand[${MAX_SOURCES}]; // xyz, 보이면 1
uniform vec3 uFog; // near, far, minBrightness
uniform vec2 uShadow; // radius, dim

varying vec3 vColor;

float bump(float x) {
  float k = 1.0 - min(x, 1.0) * min(x, 1.0);
  return k * k;
}

vec3 ramp(float t) {
  float x = clamp(t, 0.0, 1.0) * 4.0;
  vec3 c = mix(uRamp[0], uRamp[1], clamp(x, 0.0, 1.0));
  c = mix(c, uRamp[2], clamp(x - 1.0, 0.0, 1.0));
  c = mix(c, uRamp[3], clamp(x - 2.0, 0.0, 1.0));
  return mix(c, uRamp[4], clamp(x - 3.0, 0.0, 1.0));
}

void main() {
  vec3 p = texture2D(uPos, ref).xyz;
  vec3 v = texture2D(uVel, ref).xyz;
  vec4 h = texture2D(uHome, ref);
  vec3 hp;
  vec3 hv;
  homeState(h, hp, hv);

  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.05);
  // 카메라 코앞까지 날아온 입자가 화면만 한 원반이 되지 않게 크기를 막는다
  gl_PointSize = min(uPoint.x * (1.0 + uPoint.y * h.w) * uPoint.z / dist, uPoint.x * 10.0);

  // 색: 제 반지름의 그라데이션에서, 제 궤도보다 빠를수록 파랑·보라로
  vec3 col = ramp(h.x);
  float fast = clamp(length(v - hv) / uSpeedBlue, 0.0, 1.0);
  col = mix(col, mix(uRamp[3], uRamp[4], fast), fast);
  // 촘촘한 중심이 하얗게 타지 않게 낱낱의 점은 어둡게
  float bright = (0.55 + 0.45 * h.w) * mix(0.45, 1.0, smoothstep(0.0, 0.35, h.x)) * (1.0 + 0.6 * fast);

  // 중력원 가까이는 금빛으로 달아오른다 (편 손 자리는 색이 변하지 않는다)
  for (int i = 0; i < ${MAX_SOURCES}; i++) {
    if (uSrcPos[i].w < 1.5) continue;
    float heat = bump(distance(p, uSrcPos[i].xyz) / uHot.x);
    col = mix(col, uHotColor, heat);
    bright *= 1.0 + uHot.y * heat;
  }

  // 깊이: 먼 입자는 어둡게
  float depthIn = dist - (uPoint.z - 1.2);
  bright *= mix(1.0, uFog.z, smoothstep(uFog.x, uFog.y, depthIn));

  // 손 뒤(카메라에서 더 먼 쪽)를 지나는 입자는 손에 가려 어두워진다
  vec3 ray = p - cameraPosition;
  float rayLen = length(ray);
  vec3 rd = ray / max(rayLen, 1e-4);
  for (int i = 0; i < ${MAX_SOURCES}; i++) {
    if (uHand[i].w < 0.5) continue;
    vec3 toHand = uHand[i].xyz - cameraPosition;
    float along = dot(toHand, rd);
    if (along <= 0.0 || along >= rayLen) continue;
    float off = length(toHand - rd * along);
    bright *= mix(1.0, uShadow.y, bump(off / uShadow.x) * smoothstep(0.0, 0.15, rayLen - along));
  }

  vColor = col * bright * uExposure;
}
`;

export const POINTS_FRAG = /* glsl */ `
varying vec3 vColor;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.35, 1.0, d);
  if (a <= 0.0) discard;
  gl_FragColor = vec4(vColor, a);
}
`;
