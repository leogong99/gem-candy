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
