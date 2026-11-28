import * as THREE from 'three';
import type { Tweens } from './tween';

let sprite: THREE.Texture | null = null;
function getSprite() {
  if (sprite) return sprite;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  sprite = new THREE.CanvasTexture(c);
  return sprite;
}

/** 宝石碎裂迸发的小光点。 */
export function burst(parent: THREE.Object3D, tweens: Tweens, at: THREE.Vector3, color: number, count = 16, power = 1) {
  const pos = new Float32Array(count * 3);
  const vel: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (1.5 + Math.random() * 2.6) * power;
    vel.push(new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp + 0.8, (Math.random() - 0.3) * sp));
    pos.set([at.x, at.y, at.z + 0.2], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size: 0.36,
    map: getSprite(),
    transparent: true,
    depthWrite: false,
    depthTest: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  parent.add(pts);
  let last = 0;
  tweens
    .add(750, (t) => {
      const dt = (t - last) * 0.75;
      last = t;
      for (let i = 0; i < count; i++) {
        vel[i].y -= 6 * dt;
        pos[i * 3] += vel[i].x * dt;
        pos[i * 3 + 1] += vel[i].y * dt;
        pos[i * 3 + 2] += vel[i].z * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 1 - t;
      mat.size = 0.36 * (1 - t * 0.5);
    })
    .then(() => {
      parent.remove(pts);
      geo.dispose();
      mat.dispose();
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
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), mat);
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
