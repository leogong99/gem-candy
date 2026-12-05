import * as THREE from 'three';
import type { Tweens } from './tween';

// ───────── 共享的发光粒子池(加色混合,一次绘制),碎片和光晕也在这里统一推进 ─────────
const MAXP = 3000;
const pPos = new Float32Array(MAXP * 3);
const pCol = new Float32Array(MAXP * 4);
const pSz = new Float32Array(MAXP);
const pVel = new Float32Array(MAXP * 3);
const pLife = new Float32Array(MAXP);
const pMax = new Float32Array(MAXP);
const pGrav = new Float32Array(MAXP);
const pDrag = new Float32Array(MAXP);
const pBase = new Float32Array(MAXP);
const pRGB = new Float32Array(MAXP * 3);
let pCur = 0;
let pScale = 600;
let pointsObj: THREE.Points | null = null;
const WHITE = new THREE.Color(1, 1, 1);

function getPoints(): THREE.Points {
  if (pointsObj) return pointsObj;
  for (let i = 0; i < MAXP; i++) pPos[i * 3 + 2] = -999;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(pCol, 4));
  geo.setAttribute('aSize', new THREE.BufferAttribute(pSz, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uScale: { value: 600 } },
    vertexShader:
      'attribute float aSize;attribute vec4 aColor;varying vec4 vC;uniform float uScale;void main(){vC=aColor;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*uScale/(-mv.z);gl_Position=projectionMatrix*mv;}',
    fragmentShader:
      'varying vec4 vC;void main(){vec2 d=gl_PointCoord-.5;float r=length(d)*2.;if(r>1.)discard;float a=1.-r;a=a*a;float core=smoothstep(.35,0.,r);gl_FragColor=vec4(vC.rgb*(a*.9+core),(a+core)*vC.a);}',
  });
  pointsObj = new THREE.Points(geo, mat);
  pointsObj.frustumCulled = false;
  pointsObj.renderOrder = 10;
  return pointsObj;
}

function emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, c: THREE.Color, grav = 0, drag = 1.5) {
  const i = pCur;
  pCur = (pCur + 1) % MAXP;
  pPos[i * 3] = x;
  pPos[i * 3 + 1] = y;
  pPos[i * 3 + 2] = z;
  pVel[i * 3] = vx;
  pVel[i * 3 + 1] = vy;
  pVel[i * 3 + 2] = vz;
  pLife[i] = life;
  pMax[i] = life;
  pGrav[i] = grav;
  pDrag[i] = drag;
  pBase[i] = size;
  pRGB[i * 3] = c.r;
  pRGB[i * 3 + 1] = c.g;
  pRGB[i * 3 + 2] = c.b;
}

interface Shard {
  m: THREE.Mesh;
  s0: number;
  v: THREE.Vector3;
  r: THREE.Vector3;
  life: number;
}
const shards: Shard[] = [];
const SHARD_GEO = new THREE.TetrahedronGeometry(0.12, 0);
const shardMats = new Map<number, THREE.MeshStandardMaterial>();
function shardMat(color: number) {
  let m = shardMats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.15, metalness: 0.1, emissive: color, emissiveIntensity: 0.4, flatShading: true });
    shardMats.set(color, m);
  }
  return m;
}

/** 每帧推进粒子与碎片;视口高度变化时顺带更新点的大小系数。 */
export function updateEffects(dtMs: number, scale?: number) {
  if (scale) {
    pScale = scale;
    if (pointsObj) (pointsObj.material as THREE.ShaderMaterial).uniforms.uScale.value = scale;
  }
  if (!pointsObj) return;
  const dt = Math.min(0.05, dtMs / 1000);
  for (let i = 0; i < MAXP; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt;
    if (pLife[i] <= 0) {
      pCol[i * 4 + 3] = 0;
      pSz[i] = 0;
      pPos[i * 3 + 2] = -999;
      continue;
    }
    const k = Math.max(0, 1 - dt * pDrag[i]);
    pVel[i * 3] *= k;
    pVel[i * 3 + 1] = pVel[i * 3 + 1] * k - pGrav[i] * dt;
    pVel[i * 3 + 2] *= k;
    pPos[i * 3] += pVel[i * 3] * dt;
    pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt;
    pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
    const a = pLife[i] / pMax[i];
    pCol[i * 4] = pRGB[i * 3];
    pCol[i * 4 + 1] = pRGB[i * 3 + 1];
    pCol[i * 4 + 2] = pRGB[i * 3 + 2];
    pCol[i * 4 + 3] = Math.min(1, a * 1.6);
    pSz[i] = pBase[i] * (0.35 + 0.65 * a);
  }
  const g = pointsObj.geometry;
  g.attributes.position.needsUpdate = true;
  g.attributes.aColor.needsUpdate = true;
  g.attributes.aSize.needsUpdate = true;
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i];
    s.life -= dt;
    if (s.life <= 0) {
      s.m.removeFromParent();
      shards.splice(i, 1);
      continue;
    }
    s.v.y -= 9 * dt;
    s.m.position.addScaledVector(s.v, dt);
    s.m.rotation.x += s.r.x * dt;
    s.m.rotation.y += s.r.y * dt;
    s.m.rotation.z += s.r.z * dt;
    s.m.scale.setScalar(Math.max(0.001, s.s0 * Math.min(1, s.life / 0.35)));
  }
}

/** 宝石碎裂:发光粒子 + 飞溅的小碎片 + 一团柔光,和演示页同一套。 */
export function burst(parent: THREE.Object3D, tweens: Tweens, at: THREE.Vector3, color: number, count = 16, power = 1) {
  const pts = getPoints();
  if (pts.parent !== parent) parent.add(pts);
  (pts.material as THREE.ShaderMaterial).uniforms.uScale.value = pScale;
  const base = new THREE.Color(color);
  for (let i = 0; i < count * 1.4; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = (Math.random() - 0.5) * 2;
    const sp = (1.4 + Math.random() * 2.6) * power;
    const c = base.clone().lerp(WHITE, Math.random() * 0.6);
    emit(at.x, at.y, at.z + 0.3, Math.cos(a) * sp, Math.sin(a) * sp, e * sp * 0.6 + 1, (0.5 + Math.random() * 0.5) * (0.8 + power * 0.2), (0.28 + Math.random() * 0.25), c, 2.5, 1.8);
  }
  // 碎片(每次最多 8 片,避免大连消卡顿)
  const n = Math.min(8, Math.ceil(count / 3));
  for (let i = 0; i < n && shards.length < 120; i++) {
    const m = new THREE.Mesh(SHARD_GEO, shardMat(color));
    m.position.set(at.x, at.y, at.z + 0.3);
    m.scale.setScalar(0.6 + Math.random() * 1.1);
    parent.add(m);
    const a = Math.random() * Math.PI * 2;
    const s = (2 + Math.random() * 2.2) * power;
    shards.push({ m, s0: m.scale.x, v: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s + 1.2, (Math.random() - 0.2) * s * 0.9), r: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9), life: 0.7 + Math.random() * 0.5 });
  }
  if (count >= 12) glow(parent, tweens, at, color, 1.6 + Math.min(1.5, power), 320);
}

let glowTex: THREE.Texture | null = null;
function getGlow() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** 一团向外扩散并淡去的柔光(加色混合)。 */
export function glow(parent: THREE.Object3D, tweens: Tweens, at: THREE.Vector3, color: number, size = 3, dur = 420) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlow(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
  sp.position.set(at.x, at.y, at.z + 0.5);
  sp.renderOrder = 9;
  parent.add(sp);
  void tweens
    .add(dur, (t) => {
      const k = 0.4 + t * size;
      sp.scale.set(k, k, 1);
      sp.material.opacity = (1 - t) * (1 - t);
    })
    .then(() => {
      sp.removeFromParent();
      sp.material.dispose();
    });
}

/** 一束闪电(彩色球用):多条抖动的亮线 + 两端光晕 + 沿途火花。 */
export function bolt(parent: THREE.Object3D, tweens: Tweens, from: THREE.Vector3, to: THREE.Vector3, color: number, dur = 420) {
  const pts = getPoints();
  if (pts.parent !== parent) parent.add(pts);
  const d = new THREE.Vector3().subVectors(to, from);
  const len = d.length() || 1;
  d.normalize();
  const perp = new THREE.Vector3(-d.y, d.x, 0);
  const cols = [0xffffff, color, 0xc9a7ff];
  const lines = cols.map((c) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18 * 3), 3));
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: c, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    l.frustumCulled = false;
    l.renderOrder = 11;
    parent.add(l);
    return l;
  });
  // 加粗的底光(管子,线条在手机上只有 1 像素,太细)
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.LineCurve3(from.clone().setZ(0.5), to.clone().setZ(0.5)), 1, 0.09, 6),
    new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, opacity: 0.6 }),
  );
  tube.renderOrder = 8;
  parent.add(tube);
  glow(parent, tweens, to, color, 2.2, dur);
  const cc = new THREE.Color(color);
  void tweens
    .add(dur, (t) => {
      lines.forEach((l, i) => {
        const arr = (l.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
        for (let j = 0; j < 18; j++) {
          const f = j / 17;
          const amp = Math.sin(f * Math.PI) * (0.3 + i * 0.12) * (1 - t * 0.4);
          const o = (Math.random() - 0.5) * 2 * amp;
          arr[j * 3] = from.x + d.x * len * f + perp.x * o;
          arr[j * 3 + 1] = from.y + d.y * len * f + perp.y * o;
          arr[j * 3 + 2] = 0.6 + (Math.random() - 0.5) * 0.2 * amp;
        }
        l.geometry.attributes.position.needsUpdate = true;
        (l.material as THREE.LineBasicMaterial).opacity = (1 - t) * (0.55 + 0.45 * Math.random());
      });
      (tube.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.6;
      if (Math.random() < 0.7) {
        const f = Math.random();
        emit(from.x + d.x * len * f, from.y + d.y * len * f, 0.6, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, Math.random(), 0.35, 0.3, cc.clone().lerp(WHITE, 0.5), 0, 2);
      }
    })
    .then(() => {
      lines.forEach((l) => {
        l.removeFromParent();
        l.geometry.dispose();
        (l.material as THREE.Material).dispose();
      });
      tube.removeFromParent();
      tube.geometry.dispose();
      (tube.material as THREE.Material).dispose();
    });
}

/** 飘起来的字(得分、"+1 步"之类):从 at 升起并淡出。 */
export function floatText(parent: THREE.Object3D, tweens: Tweens, at: THREE.Vector3, text: string, color = '#7c5cff', size = 0.9) {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 128;
  const g = cv.getContext('2d')!;
  g.font = '900 78px -apple-system, "PingFang SC", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 16;
  g.strokeStyle = '#ffffff';
  g.strokeText(text, 128, 66);
  g.fillStyle = color;
  g.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.renderOrder = 20;
  sp.position.set(at.x, at.y, at.z + 0.8);
  sp.scale.set(size * 2, size, 1);
  parent.add(sp);
  return tweens
    .add(900, (t) => {
      sp.position.y = at.y + t * 1.1;
      const pop = t < 0.15 ? t / 0.15 : 1;
      sp.scale.set(size * 2 * (0.6 + pop * 0.5), size * (0.6 + pop * 0.5), 1);
      sp.material.opacity = t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4;
    })
    .then(() => {
      parent.remove(sp);
      tex.dispose();
      sp.material.dispose();
    });
}

/** 扩散的冲击波圆环。 */
export function ring(parent: THREE.Object3D, tweens: Tweens, at: THREE.Vector3, color: number, radius = 1.6) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), mat);
  m.position.set(at.x, at.y, at.z + 0.3);
  parent.add(m);
  void tweens.add(520, (t) => {
    const s = 0.2 + radius * (1 - (1 - t) * (1 - t));
    m.scale.set(s, s, 1);
    mat.opacity = 0.9 * (1 - t);
    if (t >= 1) {
      parent.remove(m);
      m.geometry.dispose();
      mat.dispose();
    }
  });
}
