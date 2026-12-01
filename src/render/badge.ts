import * as THREE from 'three';

export interface Badge {
  sprite: THREE.Sprite;
  set(n: number): void;
}

const mk = (draw: (g: CanvasRenderingContext2D) => void) => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.renderOrder = 12;
  sprite.scale.setScalar(0.5);
  sprite.position.set(0.3, 0.3, 0.5);
  const redraw = () => {
    g.clearRect(0, 0, 128, 128);
    draw(g);
    tex.needsUpdate = true;
  };
  redraw();
  return { sprite, redraw };
};

/** 奖励宝石的小金星。 */
export function starBadge(): Badge {
  const { sprite } = mk((g) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 58 : 26;
      g.lineTo(64 + Math.cos(a) * r, 66 + Math.sin(a) * r);
    }
    g.closePath();
    g.fillStyle = '#ffd34d';
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = '#ff9f1c';
    g.lineJoin = 'round';
    g.stroke();
  });
  return { sprite, set() {} };
}

/** 炸弹:黑色圆球 + 引线 + 倒计时数字,快爆炸时变红。 */
export function bombBadge(left: number): Badge {
  let n = left;
  const { sprite, redraw } = mk((g) => {
    const hot = n <= 2;
    g.beginPath();
    g.arc(64, 72, 48, 0, Math.PI * 2);
    g.fillStyle = hot ? '#ff3b6b' : '#2b2a5c';
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.beginPath();
    g.moveTo(88, 34);
    g.quadraticCurveTo(100, 14, 118, 18);
    g.lineWidth = 8;
    g.strokeStyle = '#ffa94d';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = 'bold 68px -apple-system, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 64, 78);
  });
  return {
    sprite,
    set(v: number) {
      n = v;
      redraw();
    },
  };
}

/** 被冰牢笼住的闪糖精灵:粉色光球 + 翅膀 + 笑脸。 */
export function fairyBadge(): Badge {
  const { sprite } = mk((g) => {
    g.fillStyle = 'rgba(255,255,255,.95)';
    for (const sx of [-1, 1]) {
      g.beginPath();
      g.ellipse(64 + sx * 38, 46, 22, 34, sx * 0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(64, 70, 36, 0, Math.PI * 2);
    g.fillStyle = '#ff8fc8';
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#5b2a86';
    g.beginPath();
    g.arc(52, 66, 5, 0, Math.PI * 2);
    g.arc(76, 66, 5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(64, 78, 11, 0.15 * Math.PI, 0.85 * Math.PI);
    g.lineWidth = 5;
    g.strokeStyle = '#5b2a86';
    g.stroke();
    g.fillStyle = '#ffd34d';
    g.beginPath();
    g.arc(64, 30, 8, 0, Math.PI * 2);
    g.fill();
  });
  sprite.scale.setScalar(0.78);
  sprite.position.set(0, 0, 0.5);
  return { sprite, set() {} };
}

/** 冰封球的剩余冰层:左上角蓝色小圆牌 + 白色数字,一眼看出还要再消几次。 */
export function iceBadge(layers: number): Badge {
  let n = layers;
  const { sprite, redraw } = mk((g) => {
    g.beginPath();
    g.arc(64, 64, 52, 0, Math.PI * 2);
    g.fillStyle = n >= 3 ? '#1f5fbf' : n === 2 ? '#2f86e0' : '#59b3f0';
    g.fill();
    g.lineWidth = 9;
    g.strokeStyle = '#ffffff';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = 'bold 74px -apple-system, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 64, 70);
  });
  sprite.position.set(-0.3, 0.3, 0.55);
  sprite.scale.setScalar(0.46);
  return {
    sprite,
    set(v: number) {
      n = v;
      redraw();
    },
  };
}
