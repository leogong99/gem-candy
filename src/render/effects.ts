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
    const sp = (1.2 + Math.random() * 2.2) * power;
    vel.push(new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp + 0.8, (Math.random() - 0.3) * sp));
    pos.set([at.x, at.y, at.z + 0.2], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color,
    size: 0.16,
    map: getSprite(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  parent.add(pts);
  let last = 0;
  tweens
    .add(650, (t) => {
      const dt = (t - last) * 0.65;
      last = t;
      for (let i = 0; i < count; i++) {
        vel[i].y -= 6 * dt;
        pos[i * 3] += vel[i].x * dt;
        pos[i * 3 + 1] += vel[i].y * dt;
        pos[i * 3 + 2] += vel[i].z * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = 1 - t;
      mat.size = 0.16 * (1 - t * 0.6);
    })
    .then(() => {
      parent.remove(pts);
      geo.dispose();
      mat.dispose();
    });
}
