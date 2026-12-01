import * as THREE from 'three';
import type { Pos } from '../core';
import { burst } from './effects';
import { ease, type Tweens } from './tween';

interface Init {
  pos: Pos;
  hp: number;
  maxHp: number;
  every: number;
  countdown: number;
  radius?: number;
  boss?: boolean;
}

const HP_ON = 0xff3b6b;
const HP_OFF = 0x6b6a8f;

/** 怪物:一只带角的紫色小怪趴在棋盘上,头顶倒计时,脚下是 3×3 的红色警戒范围。 */
export class MonsterView {
  readonly group = new THREE.Group();
  private readonly area = new THREE.Group();
  private body: THREE.Mesh;
  private bodyMat: THREE.MeshPhysicalMaterial;
  private counter: THREE.Sprite;
  private counterCtx: CanvasRenderingContext2D;
  private counterTex: THREE.CanvasTexture;
  private pips: THREE.Mesh[] = [];
  private areaMat = new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.18, depthWrite: false });
  pos: Pos;
  hp: number;
  readonly maxHp: number;
  readonly every: number;
  left: number;
  private gone = false;
  private tint = new THREE.Color();
  /** 整体大小:Boss 比小怪大一圈 */
  private readonly size: number;
  private setScale(x: number, y: number, z: number) {
    this.group.scale.set(x * this.size, y * this.size, z * this.size);
  }
  private setScalar(k: number) {
    this.group.scale.setScalar(k * this.size);
  }

  constructor(
    private root: THREE.Group,
    private tweens: Tweens,
    private cellPos: (r: number, c: number) => THREE.Vector3,
    private areaCells: (p: Pos) => Pos[],
    init: Init,
    private colorAt: (p: Pos) => number | null = () => null,
  ) {
    this.size = init.boss ? 1.55 : 1;
    this.pos = init.pos;
    this.hp = init.hp;
    this.maxHp = init.maxHp;
    this.every = init.every;
    this.left = init.countdown;

    // 身体和脚下那颗球同色(所以能和同色球一起消),造型是圆滚滚的小怪,不是宝石
    this.bodyMat = new THREE.MeshPhysicalMaterial({ color: 0xa855f7, roughness: 0.3, clearcoat: 0.9, emissive: 0x000000, emissiveIntensity: 0.1 });
    this.body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 32, 24), this.bodyMat);
    this.body.scale.set(1, 0.92, 0.85);
    this.group.add(this.body);
    // 白色轮廓:和普通宝石区分开
    const outline = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide }));
    outline.scale.set(1, 0.92, 1);
    outline.position.z = 0.38;
    outline.renderOrder = 4;
    this.group.add(outline);
    this.setScale(1, 1, 1);

    const white = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const black = new THREE.MeshBasicMaterial({ color: 0x1a1030 });
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), white);
      eye.position.set(sx * 0.3, 0.2, 0.3);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), black);
      pupil.position.set(sx * 0.3, 0.19, 0.38);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.26, 12), new THREE.MeshPhysicalMaterial({ color: 0xffa94d, roughness: 0.3, clearcoat: 1 }));
      horn.position.set(sx * 0.24, 0.42, 0);
      horn.rotation.z = -sx * 0.45;
      this.group.add(eye, pupil, horn);
    }
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.05), black);
    mouth.position.set(0, 0.34, 0.4);
    this.group.add(mouth);

    // 倒计时牌
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    this.counterCtx = cv.getContext('2d')!;
    this.counterTex = new THREE.CanvasTexture(cv);
    this.counter = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.counterTex, depthTest: false, transparent: true }));
    this.counter.scale.setScalar(0.5);
    this.counter.position.set(0.42, 0.52, 0.5);
    this.counter.renderOrder = 10;
    this.group.add(this.counter);

    // 血条:一排小圆点
    for (let i = 0; i < this.maxHp; i++) {
      const pip = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: HP_ON }));
      pip.position.set((i - (this.maxHp - 1) / 2) * (this.maxHp > 8 ? 0.1 : 0.13), -0.58, 0.3);
      this.pips.push(pip);
      this.group.add(pip);
    }

    this.group.position.copy(this.cellPos(this.pos.r, this.pos.c));
    this.group.position.z = 0.6;
    this.root.add(this.area, this.group);
    this.buildArea();
    this.drawCounter();
    this.setHp(this.hp);
  }

  private buildArea() {
    this.area.clear();
    const geo = new THREE.PlaneGeometry(0.94, 0.94);
    for (const p of this.areaCells(this.pos)) {
      const m = new THREE.Mesh(geo, this.areaMat);
      const at = this.cellPos(p.r, p.c);
      m.position.set(at.x, at.y, -0.2);
      this.area.add(m);
    }
  }

  private drawCounter(text?: string) {
    const g = this.counterCtx;
    const danger = this.left <= 1 || text === '!';
    g.clearRect(0, 0, 128, 128);
    g.beginPath();
    g.arc(64, 64, 54, 0, Math.PI * 2);
    g.fillStyle = danger ? '#ff3b6b' : '#ffffff';
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = danger ? '#ffffff' : '#7c5cff';
    g.stroke();
    g.fillStyle = danger ? '#ffffff' : '#2b2a5c';
    g.font = 'bold 72px -apple-system, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text ?? String(this.left), 64, 70);
    this.counterTex.needsUpdate = true;
  }

  private setHp(hp: number) {
    this.hp = hp;
    this.pips.forEach((p, i) => (p.material as THREE.MeshBasicMaterial).color.setHex(i < hp ? HP_ON : HP_OFF));
  }

  /** 每帧:轻轻起伏;倒计时快到了就抖得更厉害,警戒范围闪烁。 */
  update(timeMs: number) {
    if (this.gone) return;
    const want = this.colorAt(this.pos);
    if (want !== null) this.bodyMat.color.lerp(this.tint.setHex(want), 0.25);
    const urgent = this.left <= 1;
    this.group.position.z = 0.6 + Math.sin(timeMs / (urgent ? 140 : 420)) * (urgent ? 0.08 : 0.05);
    this.body.rotation.z = urgent ? Math.sin(timeMs / 60) * 0.06 : 0;
    this.areaMat.opacity = 0.12 + (urgent ? 0.16 : 0.06) * (1 + Math.sin(timeMs / (urgent ? 150 : 500)));
  }

  /** 倒计时变化。 */
  async setLeft(left: number) {
    this.left = left;
    this.drawCounter();
    await this.tweens.add(220, (t) => this.counter.scale.setScalar(0.5 + Math.sin(t * Math.PI) * 0.22));
    this.counter.scale.setScalar(0.5);
  }

  /** 被打到:闪白、压扁、掉一格血。 */
  async hit(left: number) {
    this.setHp(left);
    burst(this.root, this.tweens, this.group.position, 0xff3b6b, 14, 1.2);
    const base = this.bodyMat.emissiveIntensity;
    await this.tweens.add(320, (t) => {
      const k = Math.sin(t * Math.PI);
      this.bodyMat.emissive.setHex(0xffffff);
      this.bodyMat.emissiveIntensity = base + k * 0.9;
      this.setScale(1 + k * 0.25, 1 - k * 0.22, 1);
      this.group.rotation.z = Math.sin(t * Math.PI * 4) * 0.18 * (1 - t);
    });
    this.bodyMat.emissive.setHex(0x000000);
    this.bodyMat.emissiveIntensity = base;
    this.setScale(1, 1, 1);
    this.group.rotation.z = 0;
  }

  /** 被击败:胀大一下,转着缩小消失,满天光点。 */
  async defeat() {
    this.drawCounter('');
    for (let k = 0; k < 4; k++) burst(this.root, this.tweens, this.group.position, [0xffd34d, 0xff6bd6, 0x6bd6ff, 0xffffff][k], 22, 1.6);
    await this.tweens.add(650, (t) => {
      const s = t < 0.25 ? 1 + t * 1.2 : 1.3 * (1 - ease.inBack((t - 0.25) / 0.75));
      this.setScalar(Math.max(0, s));
      this.group.rotation.z = t * 6;
      this.areaMat.opacity = 0.18 * (1 - t);
    });
    this.gone = true;
    this.root.remove(this.group, this.area);
  }

  /** 发作前:吼一声,胀大,放出一圈红色冲击波。 */
  async rear() {
    this.drawCounter('!');
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.58, 48),
      new THREE.MeshBasicMaterial({ color: 0xff4d6d, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    ring.position.copy(this.group.position);
    ring.position.z = 0.3;
    this.root.add(ring);
    void this.tweens
      .add(560, (t) => {
        ring.scale.setScalar(1 + t * 4.2);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
      })
      .then(() => this.root.remove(ring));
    await this.tweens.add(380, (t) => {
      const k = Math.sin(Math.min(1, t * 1.2) * Math.PI * 0.5);
      this.setScalar(1 + k * 0.4);
      this.group.rotation.z = Math.sin(t * Math.PI * 9) * 0.12;
    });
  }

  /** 发作后:跳到新位置,警戒范围跟着挪过去。 */
  async jump(to: Pos) {
    const a = this.group.position.clone();
    const b = this.cellPos(to.r, to.c);
    this.areaMat.opacity = 0;
    await this.tweens.add(560, (t) => {
      this.group.position.x = a.x + (b.x - a.x) * t;
      this.group.position.y = a.y + (b.y - a.y) * t + Math.sin(Math.PI * t) * 0.9;
      this.setScale(1.4 - 0.4 * t, 1.4 - 0.4 * t, 1.4 - 0.4 * t);
      this.group.rotation.z = Math.sin(t * Math.PI * 2) * 0.2;
    }, ease.inOutQuad);
    this.group.position.set(b.x, b.y, 0.6);
    this.setScale(1, 1, 1);
    this.group.rotation.z = 0;
    this.pos = to;
    this.buildArea();
    burst(this.root, this.tweens, b, 0xff6bd6, 10, 0.9);
    this.left = this.every;
    this.drawCounter();
  }
}
