import * as THREE from 'three';

/** 6 种宝石:颜色 + 形状,与设计稿一致。下标对应规则层的 type。 */
export const GEM_COLORS = [0xff4d6d, 0x3b82f6, 0x34d399, 0xfbbf24, 0xa855f7, 0x22d3ee];

function polygon(n: number, radius: number, rotate = 0): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < n; i++) {
    const a = rotate + (i / n) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function roundedSquare(half: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-half + r, -half);
  s.lineTo(half - r, -half);
  s.quadraticCurveTo(half, -half, half, -half + r);
  s.lineTo(half, half - r);
  s.quadraticCurveTo(half, half, half - r, half);
  s.lineTo(-half + r, half);
  s.quadraticCurveTo(-half, half, -half, half - r);
  s.lineTo(-half, -half + r);
  s.quadraticCurveTo(-half, -half, -half + r, -half);
  return s;
}

function extrude(shape: THREE.Shape): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.13,
    bevelSize: 0.1,
    bevelSegments: 5,
    curveSegments: 16,
  });
  g.center();
  return g;
}

export function createGemGeometries(): THREE.BufferGeometry[] {
  return [
    new THREE.SphereGeometry(0.4, 40, 28), // 0 红:圆球
    extrude(polygon(4, 0.38, Math.PI / 2)), // 1 蓝:菱形
    extrude(polygon(6, 0.36, Math.PI / 6)), // 2 绿:六边形
    extrude(roundedSquare(0.28, 0.1)), // 3 金:圆角方块
    extrude(polygon(8, 0.36, Math.PI / 8)), // 4 紫:八边形
    extrude(polygon(3, 0.42, Math.PI / 2)), // 5 青:三角形
  ];
}

export function createGemMaterials(): THREE.MeshPhysicalMaterial[] {
  return GEM_COLORS.map(
    (color) =>
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.22,
        metalness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        envMapIntensity: 0.55,
      }),
  );
}

/** 彩色球:球面按角度上色成一圈彩虹,自转时颜色流动。 */
export function createRainbowGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.44, 48, 32);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const hue = (Math.atan2(pos.getY(i), pos.getX(i)) / (Math.PI * 2) + 0.5 + pos.getZ(i) * 0.5) % 1;
    c.setHSL(hue, 0.95, 0.58);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function createRainbowMaterial(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.12,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.9,
    emissive: 0xffffff,
    emissiveIntensity: 0.12,
  });
}

/** 条纹球:在宝石正面贴两条发亮的横(或竖)条,方向就是它清除的方向。 */
export function createStripeBars(vertical: boolean): THREE.Group {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  for (const off of [-0.13, 0.13]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(vertical ? 0.07 : 0.62, vertical ? 0.62 : 0.07, 0.04), mat);
    bar.position.set(vertical ? off : 0, vertical ? 0 : off, 0.3);
    grp.add(bar);
  }
  return grp;
}

/** 冰壳:一块圆角半透明冰,罩在宝石外面。冰层越多越厚实(越不透明)。 */
export function createIceAssets() {
  const h = 0.47;
  const r = 0.2;
  const s = new THREE.Shape();
  s.moveTo(-h + r, -h);
  s.lineTo(h - r, -h);
  s.quadraticCurveTo(h, -h, h, -h + r);
  s.lineTo(h, h - r);
  s.quadraticCurveTo(h, h, h - r, h);
  s.lineTo(-h + r, h);
  s.quadraticCurveTo(-h, h, -h, h - r);
  s.lineTo(-h, -h + r);
  s.quadraticCurveTo(-h, -h, -h + r, -h);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4 });
  geo.center();
  const mk = (opacity: number) =>
    new THREE.MeshPhysicalMaterial({
      color: 0x8fd4ff,
      roughness: 0.06,
      clearcoat: 1,
      transparent: true,
      opacity,
      depthWrite: false,
      emissive: 0x3aa6d8,
      emissiveIntensity: 0.3,
      envMapIntensity: 1.2,
    });
  const edges = new THREE.EdgesGeometry(geo, 35);
  return { geo, edges, mats: [mk(0), mk(0.46), mk(0.6), mk(0.72)] };
}

export const ICE_COLOR = 0xbfeaff;

/** 爆破球:宝石正面一圈发亮的白环,中间一颗四角星,表示"清周围一圈"。 */
export function createBurstMark(): THREE.Group {
  const grp = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 10, 36), mat);
  ring.position.z = 0.36;
  grp.add(ring);
  const star = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 4;
    const r = i % 2 === 0 ? 0.2 : 0.06;
    if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  star.closePath();
  const sm = new THREE.Mesh(new THREE.ShapeGeometry(star), mat);
  sm.position.z = 0.5;
  grp.add(sm);
  return grp;
}
