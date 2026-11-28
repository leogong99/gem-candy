import * as THREE from 'three';

/**
 * 棋盘后面的立体糖果世界:棒棒糖、甜甜圈、包装糖、果冻、云朵、星星、气泡,
 * 摆在不同的景深上,慢慢漂浮旋转。位置用"屏幕比例坐标"描述,窗口/棋盘变化时重新铺。
 */
interface Item {
  obj: THREE.Object3D;
  nx: number; // 屏幕横向 -1..1
  ny: number; // 屏幕纵向 -1..1
  depth: number; // 在棋盘平面后方多远
  size: number;
  bob: number;
  spin: THREE.Vector3;
  phase: number;
  tilt: THREE.Euler;
}

const pastel = (color: number, extra: Partial<THREE.MeshPhysicalMaterialParameters> = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15, ...extra });

export class Backdrop {
  readonly group = new THREE.Group();
  private items: Item[] = [];

  constructor() {
    const pink = pastel(0xff8fc7);
    const mint = pastel(0x7fe7c4);
    const sky = pastel(0x8cc8ff);
    const lemon = pastel(0xffe27a);
    const grape = pastel(0xb69cff);
    const peach = pastel(0xffb08a);
    const white = pastel(0xffffff, { roughness: 0.6 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.28, clearcoat: 1 });

    const add = (obj: THREE.Object3D, nx: number, ny: number, depth: number, size: number, tilt = [0, 0, 0]) => {
      const rnd = Math.random;
      this.items.push({
        obj,
        nx,
        ny,
        depth,
        size,
        bob: 0.12 + rnd() * 0.14,
        spin: new THREE.Vector3((rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.15),
        phase: rnd() * 6.28,
        tilt: new THREE.Euler(tilt[0], tilt[1], tilt[2]),
      });
      this.group.add(obj);
    };

    // 棒棒糖
    const lolli = (head: THREE.Material, swirl: THREE.Material) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.5, 32, 24), head));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 12, 40), swirl);
      ring.position.z = 0.34;
      ring.scale.set(1, 1, 0.8);
      g.add(ring);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 12), white);
      stick.position.y = -1.1;
      g.add(stick);
      return g;
    };
    // 甜甜圈
    const donut = (dough: THREE.Material, icing: THREE.Material) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.27, 20, 40), dough));
      const top = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.285, 20, 40, Math.PI * 2), icing);
      top.scale.set(1, 1, 0.55);
      top.position.z = 0.1;
      g.add(top);
      const dots = [lemon, white, mint, sky];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.1, 4, 8), dots[i % 4]);
        s.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.2);
        s.rotation.z = a + Math.PI / 2 + (i % 3);
        g.add(s);
      }
      return g;
    };
    // 包装糖
    const wrapped = (body: THREE.Material, wrap: THREE.Material) => {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 28, 20), body);
      b.scale.set(1.3, 1, 1);
      g.add(b);
      for (const s of [-1, 1]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 20), wrap);
        cone.rotation.z = (s * Math.PI) / 2;
        cone.position.x = s * 0.82;
        g.add(cone);
      }
      return g;
    };
    // 果冻方块
    const jelly = (m: THREE.Material) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.85, 0.85, 1, 1, 1), m));
      return g;
    };
    // 云朵
    const cloud = () => {
      const g = new THREE.Group();
      for (const [x, y, r] of [[-0.55, 0, 0.38], [-0.1, 0.18, 0.5], [0.4, 0.05, 0.42], [0.75, -0.08, 0.3], [-0.9, -0.1, 0.28]] as const) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 16), white);
        s.position.set(x, y, 0);
        g.add(s);
      }
      return g;
    };
    // 星星
    const star = (m: THREE.Material) => {
      const sh = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? 0.5 : 0.24;
        i === 0 ? sh.moveTo(Math.cos(a) * r, Math.sin(a) * r) : sh.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.18, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 3 });
      geo.center();
      return new THREE.Mesh(geo, m);
    };
    const bubble = () => new THREE.Mesh(new THREE.SphereGeometry(0.4, 20, 16), glass);
    const gumdrop = (m: THREE.Material) => {
      const g = new THREE.Group();
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), m);
      g.add(d);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.12, 24), m);
      base.position.y = -0.06;
      g.add(base);
      return g;
    };

    // 铺在屏幕四周和棋盘后面,近大远小
    add(lolli(pink, white), -0.82, 0.78, 3.5, 1.15, [0, 0, 0.5]);
    add(lolli(mint, lemon), 0.86, 0.5, 5, 1.05, [0, 0, -0.45]);
    add(donut(peach, pink), 0.72, 0.9, 4.5, 1.1, [1.0, 0.3, 0]);
    add(donut(grape, sky), -0.85, -0.62, 6, 1.3, [0.9, -0.4, 0]);
    add(wrapped(pink, lemon), -0.62, -0.92, 3.2, 0.95, [0.2, 0, 0.5]);
    add(wrapped(sky, mint), 0.8, -0.78, 4, 1.1, [0.2, 0, -0.4]);
    add(jelly(pastel(0x8cf0c8, { transmission: 0.35, thickness: 0.6 })), 0.18, 0.93, 7, 1.5, [0.5, 0.6, 0.2]);
    add(jelly(pastel(0xffa8d8, { transmission: 0.35, thickness: 0.6 })), -0.95, 0.05, 6.5, 1.4, [0.4, 0.5, 0.1]);
    add(gumdrop(lemon), 0.95, -0.15, 5.5, 1.3, [0.1, 0, 0.3]);
    add(gumdrop(grape), -0.28, -0.97, 8, 1.7, [0.1, 0, -0.2]);
    add(cloud(), -0.35, 0.95, 9, 1.6);
    add(cloud(), 0.55, -0.6, 11, 1.9);
    add(star(lemon), -0.7, 0.45, 5, 0.9, [0, 0, 0.3]);
    add(star(pink), 0.9, -0.45, 7, 0.8, [0, 0, -0.3]);
    for (const [x, y, d, s] of [[-0.45, 0.62, 4, 0.7], [0.45, 0.7, 6, 0.9], [-0.92, 0.3, 8, 0.8], [0.62, -0.95, 5, 0.6], [0.05, -0.8, 9, 0.8], [0.98, 0.15, 6, 0.7]] as const) add(bubble(), x, y, d, s);
  }

  /** 按相机把每个物体放到对应的屏幕位置和景深上。 */
  layout(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    const camPos = camera.position;
    for (const it of this.items) {
      const dir = new THREE.Vector3(it.nx, it.ny, 0.5).unproject(camera).sub(camPos).normalize();
      const s = (-it.depth - camPos.z) / dir.z;
      const p = camPos.clone().addScaledVector(dir, s);
      it.obj.userData.base = p;
      it.obj.position.copy(p);
      // 抵消透视缩小,让物体在屏幕上的大小只跟 size 有关(约 size 格宽)
      it.obj.scale.setScalar(it.size * 0.85 * ((camPos.z + it.depth) / camPos.z));
    }
  }

  update(timeMs: number) {
    const t = timeMs / 1000;
    for (const it of this.items) {
      const base = it.obj.userData.base as THREE.Vector3 | undefined;
      if (!base) continue;
      it.obj.position.set(base.x + Math.sin(t * 0.4 + it.phase) * 0.15, base.y + Math.sin(t * 0.7 + it.phase) * it.bob, base.z);
      it.obj.rotation.set(it.tilt.x + t * it.spin.x, it.tilt.y + t * it.spin.y, it.tilt.z + Math.sin(t * 0.5 + it.phase) * 0.15);
    }
  }
}
