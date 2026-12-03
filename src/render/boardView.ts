import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EMPTY, HOLE, Special, type Board, type GameEvent, type Pos } from '../core';
import { feedback } from '../feedback';
import { Backdrop } from './backdrop';
import { bombBadge, fairyBadge, iceBadge, starBadge, type Badge } from './badge';
import { MonsterView } from './monsterView';
import { burst, floatText, ring } from './effects';
import { createGemGeometries, createGemMaterials, createIceAssets, createRainbowGeometry, createRainbowMaterial, createBurstMark, createStripeBars, GEM_COLORS, ICE_COLOR } from './gems';
import { Tweens, ease } from './tween';
import { inArea, type Monster } from '../core/monster';


/** 3D 棋盘视图:负责场景、相机、灯光、托盘和宝石摆放。不含规则。 */
export class BoardView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  readonly root = new THREE.Group();
  readonly tweens = new Tweens();
  private raycaster = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private selected: Pos | null = null;
  private monsterView: MonsterView | null = null;
  private geos = createGemGeometries();
  private mats = createGemMaterials();
  private ice = createIceAssets();
  private rockGeo = new THREE.DodecahedronGeometry(0.4, 0);
  private iceLine = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  private rainbowGeo = createRainbowGeometry();
  private rainbowMat = createRainbowMaterial();
  private backdrop = new Backdrop();
  private meshes: (THREE.Mesh | null)[] = [];
  private rows = 0;
  private cols = 0;
  private playable: boolean[] = [];

  constructor(private host: HTMLElement) {
    // alpha:true 让页面的天空渐变做背景
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    host.appendChild(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(-4, 8, 10);
    this.scene.add(key, new THREE.HemisphereLight(0xdff3ff, 0xf3d9ff, 0.25));
    this.scene.add(this.root);
    if (!new URLSearchParams(location.search).has('nobg')) this.scene.add(this.backdrop.group);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** 格子 (r,c) 的世界坐标,第 0 行在最上面,棋盘居中。 */
  cellPos(r: number, c: number): THREE.Vector3 {
    return new THREE.Vector3(c - (this.cols - 1) / 2, (this.rows - 1) / 2 - r, 0);
  }

  build(board: Board) {
    this.rows = board.rows;
    this.cols = board.cols;
    this.playable = board.cells.map((v) => v !== HOLE);
    this.root.clear();
    this.monsterView = null;
    this.selected = null;
    this.meshes = new Array(board.cells.length).fill(null);
    this.root.add(this.makeTray());
    this.sync(board);
    this.resize();
  }

  private idx = (r: number, c: number) => r * this.cols + c;

  /** 清空棋盘(回到主页时用,只剩背景)。 */
  clear() {
    this.root.clear();
    this.meshes = [];
    this.monsterView = null;
    this.selected = null;
  }

  private makeGem(type: number, special: number = Special.None, ice = 0, star = 0, fuse = 0, rock = 0): THREE.Mesh {
    const m =
      rock > 0 && special === Special.None
        ? new THREE.Mesh(this.rockGeo, this.mats[type])
        : special === Special.Rainbow
        ? new THREE.Mesh(this.rainbowGeo, this.rainbowMat)
        : new THREE.Mesh(this.geos[type], this.mats[type]);
    m.rotation.set(-0.12, 0.18, 0);
    m.userData = { type, special, ice, rock, phase: Math.random() * 6 };
    if (ice > 0) {
      const shell = new THREE.Mesh(this.ice.geo, this.ice.mats[Math.min(3, ice)]);
      shell.renderOrder = 2;
      shell.add(new THREE.LineSegments(this.ice.edges, this.iceLine));
      m.add(shell);
      m.userData.shell = shell;
      this.setIceBadge(m, shell, ice);
    }
    if (star === 2) m.add(fairyBadge().sprite);
    else if (star > 0) m.add(starBadge().sprite);
    if (fuse > 0) {
      const bb = bombBadge(fuse);
      m.add(bb.sprite);
      m.userData.bomb = bb;
    }
    if (special === Special.StripeRow) m.add(createStripeBars(false));
    if (special === Special.StripeCol) m.add(createStripeBars(true));
    if (special === Special.Burst) m.add(createBurstMark());
    this.root.add(m);
    return m;
  }

  /** 放上怪物(没有怪物的关传 null)。要在 build 之后调用。 */
  setMonster(m: Monster | null) {
    this.monsterView = null;
    if (!m) return;
    const area = (p: Pos) => {
      const out: Pos[] = [];
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.playable[this.idx(r, c)] && inArea(p, { r, c }, m.radius)) out.push({ r, c });
      return out;
    };
    this.monsterView = new MonsterView(this.root, this.tweens, (r, c) => this.cellPos(r, c), area, m, (p) => {
      const t = this.meshes[this.idx(p.r, p.c)]?.userData.type;
      return typeof t === 'number' && t >= 0 ? GEM_COLORS[t] : null;
    });
  }

  /** 按棋盘内容整体重摆(开局、洗牌用)。 */
  sync(board: Board) {
    this.meshes.forEach((m) => m?.removeFromParent());
    this.meshes = board.cells.map((t, i) => {
      if (t === EMPTY || t === HOLE) return null;
      const m = this.makeGem(t, board.specials[i], board.ice[i], board.star[i], board.fuse[i], board.rock[i]);
      m.position.copy(this.cellPos(Math.floor(i / board.cols), i % board.cols));
      return m;
    });
  }

  meshAt(r: number, c: number) {
    if (r < 0 || c < 0 || r >= this.rows || c >= this.cols) return undefined; // 越界不要串到别的行
    return this.meshes[this.idx(r, c)];
  }

  /** 每帧调用:推进动画,宝石轻轻摇摆。 */
  update(dtMs: number, timeMs: number) {
    this.tweens.update(dtMs);
    this.monsterView?.update(timeMs);
    this.backdrop.update(timeMs);
    for (const m of this.meshes) {
      if (!m) continue;
      if (m.userData.special === Special.Rainbow) {
        m.rotation.z = timeMs / 650;
        m.rotation.y = 0;
      } else {
        m.rotation.y = 0.18 + Math.sin(timeMs / 900 + m.userData.phase) * 0.09;
        if (m.userData.special) m.scale.setScalar(1 + Math.sin(timeMs / 260 + m.userData.phase) * 0.04); // 特殊球呼吸
      }
    }
  }

  /** 格子 → 屏幕坐标(自动化测试用)。 */
  cellToClient(r: number, c: number): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = this.cellPos(r, c).clone().project(this.camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  /** 屏幕坐标 → 格子,点在棋盘外返回 null。 */
  pickCell(clientX: number, clientY: number): Pos | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1));
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.plane, hit)) return null;
    const c = Math.round(hit.x + (this.cols - 1) / 2);
    const r = Math.round((this.rows - 1) / 2 - hit.y);
    if (r < 0 || c < 0 || r >= this.rows || c >= this.cols || !this.playable[this.idx(r, c)]) return null;
    return { r, c };
  }

  /** 选中高亮;传 null 取消。 */
  select(p: Pos | null) {
    if (this.selected) {
      const m = this.meshAt(this.selected.r, this.selected.c);
      if (m) void this.tweens.add(120, (t) => m.scale.setScalar(1.18 - 0.18 * t), ease.outCubic);
    }
    this.selected = p;
    if (p) {
      const m = this.meshAt(p.r, p.c);
      if (m) void this.tweens.add(140, (t) => m.scale.setScalar(1 + 0.18 * t), ease.outBack);
    }
  }

  /** 按事件流播放动画;每个事件同时触发声音/触感(feedback 表)。 */
  async play(events: GameEvent[], board: Board, onEvent?: (e: GameEvent) => void) {
    let i = 0;
    while (i < events.length) {
      const e = events[i];
      const fire = (x: GameEvent) => {
        feedback(x);
        onEvent?.(x);
      };
      if (e.kind === 'swap') {
        fire(e);
        await this.animSwap(e.a, e.b);
        i++;
      } else if (e.kind === 'invalid-swap') {
        fire(e);
        await this.animInvalid(e.a, e.b);
        i++;
      } else if (e.kind === 'match') {
        const batch: Extract<GameEvent, { kind: 'match' }>[] = [];
        while (i < events.length && events[i].kind === 'match') batch.push(events[i++] as (typeof batch)[number]);
        batch.forEach(fire);
        await this.animMatch(batch);
      } else if (e.kind === 'blast') {
        while (i < events.length && events[i].kind === 'blast') {
          const bl = events[i++] as Extract<GameEvent, { kind: 'blast' }>;
          fire(bl);
          await this.animBlast(bl);
        }
      } else if (e.kind === 'fall') {
        const next = events[i + 1];
        const jobs = [this.animFall(e.moves)];
        i++;
        if (next?.kind === 'spawn') {
          jobs.push(this.animSpawn(next.items));
          i++;
        }
        await Promise.all(jobs);
        fire(e);
      } else if (e.kind === 'spawn') {
        await this.animSpawn(e.items);
        i++;
      } else if (e.kind === 'star-collect' || e.kind === 'bomb-defuse') {
        fire(e);
        const color = e.kind === 'star-collect' ? 0xffd34d : 0x6bff9e;
        for (const p of e.cells) burst(this.root, this.tweens, this.cellPos(p.r, p.c), color, 20, 1.5);
        await this.tweens.add(220, () => {});
        i++;
      } else if (e.kind === 'bomb-tick') {
        fire(e);
        await Promise.all(
          e.bombs.map(async (b) => {
            const m = this.meshes[this.idx(b.pos.r, b.pos.c)];
            const bb = m?.userData.bomb as Badge | undefined;
            if (!m || !bb) return;
            bb.set(b.left);
            await this.tweens.add(260, (t) => bb.sprite.scale.setScalar(0.5 + Math.sin(t * Math.PI) * (b.left <= 2 ? 0.3 : 0.12)));
            bb.sprite.scale.setScalar(0.5);
          }),
        );
        i++;
      } else if (e.kind === 'bomb-explode') {
        fire(e);
        const at = this.cellPos(e.pos.r, e.pos.c);
        for (let k = 0; k < 5; k++) burst(this.root, this.tweens, at, [0xff3b6b, 0xffa94d, 0xffd34d, 0xffffff, 0x6b6a8f][k], 26, 2.2);
        this.shake(0.5);
        await this.tweens.add(700, () => {});
        i++;
      } else if (e.kind === 'rock-break') {
        fire(e);
        i++;
      } else if (e.kind === 'monster-tick') {
        fire(e);
        await this.monsterView?.setLeft(e.left);
        i++;
      } else if (e.kind === 'monster-hit') {
        fire(e);
        await this.monsterView?.hit(e.left);
        i++;
      } else if (e.kind === 'monster-defeat') {
        fire(e);
        await this.monsterView?.defeat();
        this.monsterView = null;
        i++;
      } else if (e.kind === 'monster-act') {
        fire(e);
        await this.animMonsterAct(e);
        i++;
      } else if (e.kind === 'convert') {
        fire(e);
        await this.animConvert(e);
        i++;
      } else if (e.kind === 'boss') {
        fire(e);
        await this.animBoss(e);
        i++;
      } else if (e.kind === 'shuffle') {
        fire(e);
        await this.animShuffle(board);
        i++;
      } else {
        // level-end:只触发反馈,界面自己弹结算
        fire(e);
        i++;
      }
    }
  }

  private async animSwap(a: Pos, b: Pos) {
    const ia = this.idx(a.r, a.c);
    const ib = this.idx(b.r, b.c);
    const ma = this.meshes[ia]!;
    const mb = this.meshes[ib]!;
    ma.scale.setScalar(1);
    const pa = this.cellPos(a.r, a.c);
    const pb = this.cellPos(b.r, b.c);
    await this.tweens.add(
      200,
      (t) => {
        ma.position.lerpVectors(pa, pb, t);
        mb.position.lerpVectors(pb, pa, t);
        ma.position.z = Math.sin(Math.PI * t) * 0.5;
        mb.position.z = -Math.sin(Math.PI * t) * 0.2;
      },
      ease.inOutQuad,
    );
    this.meshes[ia] = mb;
    this.meshes[ib] = ma;
  }

  private async animInvalid(a: Pos, b: Pos) {
    const ma = this.meshAt(a.r, a.c);
    const mb = this.meshAt(b.r, b.c);
    if (!ma) return;
    ma.scale.setScalar(1);
    const pa = this.cellPos(a.r, a.c);
    const pb = mb ? this.cellPos(b.r, b.c) : pa;
    await this.tweens.add(
      260,
      (t) => {
        const k = Math.sin(Math.PI * t) * 0.35; // 去一小段再回来
        ma.position.lerpVectors(pa, pb, k);
        mb?.position.lerpVectors(pb, pa, k);
        ma.rotation.z = (mb ?? ma).rotation.z = Math.sin(t * Math.PI * 4) * 0.15 * (1 - t);
      },
      ease.linear,
    );
    ma.rotation.z = 0;
    if (mb) mb.rotation.z = 0;
  }

  private async animMatch(batch: Extract<GameEvent, { kind: 'match' }>[]) {
    const jobs: Promise<void>[] = [];
    let big = 0;
    for (const g of batch) {
      big = Math.max(big, g.cells.length);
      if (g.create) jobs.push(this.animCreate(g.create));
      for (const f of g.frozen ?? []) jobs.push(this.hitIce(f.pos, f.left));
      // 从中心向外一圈圈炸开(波纹),消得越多越有气势
      const cr = g.cells.reduce((a, p) => a + p.r, 0) / Math.max(1, g.cells.length);
      const cc = g.cells.reduce((a, p) => a + p.c, 0) / Math.max(1, g.cells.length);
      const ripple = g.cells.length >= 4 || g.combo >= 2 ? 40 : 0;
      for (const p of g.cells) {
        const i = this.idx(p.r, p.c);
        const m = this.meshes[i];
        if (!m) continue;
        this.meshes[i] = null;
        const delay = Math.hypot(p.r - cr, p.c - cc) * ripple;
        const power = 1.15 + g.combo * 0.25 + g.cells.length * 0.08;
        jobs.push(
          (async () => {
            if (delay) await this.tweens.wait(delay);
            if (m.userData.ice > 0) burst(this.root, this.tweens, m.position, ICE_COLOR, 18, 1.4); // 冰壳碎裂
            burst(this.root, this.tweens, m.position, GEM_COLORS[g.type], 14 + g.cells.length * 2 + g.combo * 3, power);
            if (g.cells.length >= 5 || g.combo >= 3) ring(this.root, this.tweens, m.position, GEM_COLORS[g.type], 1.0 + g.combo * 0.2);
            await this.tweens.add(300, (t) => {
              const s = t < 0.35 ? 1 + 0.45 * (t / 0.35) : 1.45 * (1 - ease.inBack((t - 0.35) / 0.65));
              m.scale.setScalar(Math.max(0, s));
              m.rotation.z = t * 1.6;
            });
            m.removeFromParent();
          })(),
        );
      }
      // 飘起来的得分
      const at = this.cellPos(cr, cc);
      const hot = g.combo >= 3 || g.cells.length >= 5;
      void floatText(this.root, this.tweens, at, `+${g.points}`, hot ? '#ff3b6b' : '#7c5cff', hot ? 1.3 : 1.0);
    }
    const strong = batch[0].combo + (big >= 5 ? 2 : big >= 4 ? 1 : 0);
    if (strong >= 2) {
      this.shake(0.08 * Math.min(5, strong));
      this.punch(1 + 0.016 * Math.min(6, strong));
      if (strong >= 3) this.flash(Math.min(0.6, 0.17 * strong));
    }
    await Promise.all(jobs);
  }

  /** 画面轻轻一鼓(放大再回弹),大消除时用。 */
  private punch(scale: number) {
    void this.tweens.add(260, (t) => {
      const k = 1 + (scale - 1) * Math.sin(t * Math.PI);
      this.root.scale.set(k, k, k);
      if (t >= 1) this.root.scale.set(1, 1, 1);
    });
  }

  /** 全屏闪光(白色径向光),盖在画面上。 */
  private flash(strength: number) {
    const el = document.getElementById('flash');
    if (!el) return;
    el.style.transition = 'none';
    el.style.opacity = String(strength);
    void el.offsetWidth;
    el.style.transition = 'opacity .45s ease-out';
    el.style.opacity = '0';
  }

  /** 4/5 连:被保留的那格变成特殊球,弹出来。 */
  private async animCreate(cr: { pos: Pos; type: number; special: number }) {
    const i = this.idx(cr.pos.r, cr.pos.c);
    const old = this.meshes[i];
    const at = this.cellPos(cr.pos.r, cr.pos.c);
    old?.removeFromParent();
    const m = this.makeGem(cr.type, cr.special);
    m.position.copy(at);
    this.meshes[i] = m;
    burst(this.root, this.tweens, at, cr.special === Special.Rainbow ? 0xffffff : GEM_COLORS[cr.type], 22, 1.3);
    await this.tweens.add(380, (t) => m.scale.setScalar(Math.max(0.001, t)), ease.outBack, 120);
  }

  private async animBlast(e: Extract<GameEvent, { kind: 'blast' }>) {
    const o = this.cellPos(e.origin.r, e.origin.c);
    const jobs: Promise<void>[] = [];

    const isStripe = e.special === Special.StripeRow || e.special === Special.StripeCol;
    const isBurst = e.special === Special.Burst;
    const CHARGE = isStripe ? 170 : 0; // 条纹球发动前先蓄力
    const TRAVEL = 340; // 光束从球心扫到两端的时间
    let cellDelay: (d: number) => number = (d) => (e.special === Special.Rainbow ? 160 : d * 35);
    if (isBurst) cellDelay = (d) => 170 + d * 70; // 爆破球:先蓄力,再一圈圈向外炸开
    if (isStripe) {
      const horiz = e.special === Special.StripeRow;
      const half = ((horiz ? this.cols : this.rows) + 1) / 2;
      cellDelay = (d) => CHARGE + (d / half) * TRAVEL;
      const root = this.root;
      // 1) 蓄力:原地一圈圈收拢的光环 + 球体鼓胀发亮
      const src = this.meshes[this.idx(e.origin.r, e.origin.c)];
      for (let k = 0; k < 2; k++) {
        const rm = new THREE.MeshBasicMaterial({ color: 0xfff3a0, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
        const rg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), rm);
        rg.position.set(o.x, o.y, 0.6);
        root.add(rg);
        jobs.push(
          this.tweens
            .add(CHARGE, (t) => {
              const sc = 2.2 - 1.7 * t;
              rg.scale.set(sc, sc, 1);
              rm.opacity = 0.9 * t;
            }, ease.linear, k * 50)
            .then(() => {
              rg.removeFromParent();
              rg.geometry.dispose();
              rm.dispose();
            }),
        );
      }
      if (src) {
        jobs.push(
          this.tweens.add(CHARGE, (t) => {
            const k = 1 + 0.28 * Math.sin(t * Math.PI * 3) * t + 0.15 * t;
            src.scale.setScalar(k);
          }),
        );
      }
      // 2) 光束:多层(外层橙光、中层金、内层白芯),从球心同时向两端推进,尾巴随后慢慢熄灭
      const layers: { h: number; color: number; op: number }[] = [
        { h: 1.25, color: 0xff8a00, op: 0.35 },
        { h: 0.8, color: 0xffc233, op: 0.85 },
        { h: 0.3, color: 0xffffff, op: 1 },
      ];
      const grp = new THREE.Group();
      grp.position.set(o.x, o.y, 0.5);
      if (!horiz) grp.rotation.z = Math.PI / 2;
      root.add(grp);
      const halves: THREE.Mesh[] = [];
      const mats: THREE.MeshBasicMaterial[] = [];
      for (const L of layers) {
        for (const dir of [1, -1]) {
          const g = new THREE.PlaneGeometry(half, L.h);
          g.translate(half / 2, 0, 0);
          const mt = new THREE.MeshBasicMaterial({ color: L.color, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
          const m = new THREE.Mesh(g, mt);
          if (dir < 0) m.rotation.z = Math.PI;
          m.scale.x = 0.001;
          grp.add(m);
          halves.push(m);
          mats.push(mt);
        }
      }
      // 光束头部的亮球
      const heads: THREE.Mesh[] = [];
      for (const dir of [1, -1]) {
        const hm = new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, depthWrite: false, depthTest: false });
        const h = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), hm);
        h.userData.dir = dir;
        grp.add(h);
        heads.push(h);
      }
      jobs.push(
        this.tweens
          .add(TRAVEL + 420, (t) => {
            const ms = TRAVEL + 420;
            const run = Math.min(1, (t * ms) / TRAVEL); // 光束推进进度
            const fade = t * ms < TRAVEL ? 0 : (t * ms - TRAVEL) / 420; // 熄灭进度
            halves.forEach((m, i) => {
              m.scale.x = Math.max(0.001, run);
              const L = layers[Math.floor(i / 2)];
              m.scale.y = 1 + 0.12 * Math.sin(t * 40 + i) - fade * 0.9;
              mats[i].opacity = L.op * (1 - fade);
            });
            heads.forEach((h) => {
              h.position.x = h.userData.dir * run * half;
              const hs = (1 - fade) * (1 + 0.2 * Math.sin(t * 50));
              h.scale.setScalar(Math.max(0.001, hs));
              (h.material as THREE.MeshBasicMaterial).opacity = 1 - fade;
            });
          }, ease.linear, CHARGE)
          .then(() => {
            grp.removeFromParent();
            grp.traverse((c) => {
              const m = c as THREE.Mesh;
              if (m.geometry) m.geometry.dispose();
              if (m.material) (m.material as THREE.Material).dispose();
            });
          }),
      );
      // 3) 发射瞬间:起点大冲击波 + 金色火花,全屏闪光
      void this.tweens.wait(CHARGE).then(() => {
        ring(root, this.tweens, o, 0xffd34d, 2.6);
        ring(root, this.tweens, o, 0xffffff, 1.6);
        burst(root, this.tweens, o, 0xffd34d, 40, 2.2);
        this.flash(0.5);
        this.punch(1.035);
        this.shake(0.32);
      });
    } else if (isBurst) {
      // 爆破球:原地蓄力(光环收拢、球体鼓胀),然后冲击波向外炸开
      const root = this.root;
      let reach = 1;
      for (const p of e.cells) reach = Math.max(reach, Math.hypot(p.r - e.origin.r, p.c - e.origin.c));
      const src = this.meshes[this.idx(e.origin.r, e.origin.c)];
      for (let k = 0; k < 2; k++) {
        const rm = new THREE.MeshBasicMaterial({ color: 0xffb36b, transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
        const rg = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40), rm);
        rg.position.set(o.x, o.y, 0.6);
        root.add(rg);
        jobs.push(
          this.tweens
            .add(170, (t) => {
              const sc = 1.8 - 1.3 * t;
              rg.scale.set(sc, sc, 1);
              rm.opacity = 0.9 * t;
            }, ease.linear, k * 50)
            .then(() => {
              rg.removeFromParent();
              rg.geometry.dispose();
              rm.dispose();
            }),
        );
      }
      if (src) jobs.push(this.tweens.add(170, (t) => src.scale.setScalar(1 + 0.3 * Math.sin(t * Math.PI * 2.5) * t + 0.2 * t)));
      void this.tweens.wait(170).then(() => {
        ring(root, this.tweens, o, 0xff8a3d, reach + 1.2);
        ring(root, this.tweens, o, 0xffe08a, reach + 0.4);
        ring(root, this.tweens, o, 0xffffff, 1.4);
        burst(root, this.tweens, o, 0xffb347, 36, 2);
        burst(root, this.tweens, o, 0xffffff, 14, 1.4);
        this.flash(0.45);
        this.punch(1.03);
        this.shake(0.3);
      });
    } else {
      // 彩色球:从球心向每个目标放出闪电
      const targets = e.cells.map((p) => ({ p, m: this.meshes[this.idx(p.r, p.c)] }));
      for (const tg of targets) {
        const to = this.cellPos(tg.p.r, tg.p.c);
        const color = tg.m && tg.m.userData.type >= 0 ? GEM_COLORS[tg.m.userData.type] : 0xffffff;
        const pts: THREE.Vector3[] = [];
        const n = 8;
        for (let k = 0; k <= n; k++) {
          const v = o.clone().lerp(to, k / n);
          if (k > 0 && k < n) v.add(new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.4));
          else v.z = 0.4;
          pts.push(v);
        }
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false });
        const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.07, 6), mat);
        this.root.add(line);
        jobs.push(
          this.tweens
            .add(420, (t) => (mat.opacity = 1 - t))
            .then(() => {
              line.removeFromParent();
              line.geometry.dispose();
              mat.dispose();
            }),
        );
      }
    }

    for (const f of e.frozen ?? []) jobs.push(this.hitIce(f.pos, f.left));

    // 被清掉的宝石:由近到远依次炸开
    for (const p of e.cells) {
      const i = this.idx(p.r, p.c);
      const m = this.meshes[i];
      if (!m) continue;
      this.meshes[i] = null;
      const to = this.cellPos(p.r, p.c);
      const delay = cellDelay(o.distanceTo(to));
      const color = m.userData.type >= 0 ? GEM_COLORS[m.userData.type] : 0xffffff;
      const iced = m.userData.ice > 0;
      jobs.push(
        this.tweens
          .add(
            260,
            (t) => {
              const s = t < 0.3 ? 1 + 0.35 * (t / 0.3) : 1.35 * (1 - ease.inBack((t - 0.3) / 0.7));
              m.scale.setScalar(Math.max(0, s));
              m.rotation.z = t * 1.5;
            },
            ease.linear,
            delay,
          )
          .then(() => {
            m.removeFromParent();
          }),
      );
      void this.tweens.wait(delay).then(() => {
        if (iced) burst(this.root, this.tweens, to, ICE_COLOR, 18, 1.4);
        burst(this.root, this.tweens, to, color, 12, 1.1);
        if (isStripe) {
          burst(this.root, this.tweens, to, 0xffd34d, 10, 1.6);
          ring(this.root, this.tweens, to, 0xfff0a0, 0.9);
        }
      });
    }
    if (!isStripe && !isBurst) this.shake(e.special === Special.Rainbow ? 0.22 : 0.14);
    await Promise.all(jobs);
  }

  /** 怪物发作:吼叫,范围内的球被搞成别的颜色,然后怪物跳走。 */
  private async animMonsterAct(e: Extract<GameEvent, { kind: 'monster-act' }>) {
    const mv = this.monsterView;
    if (!mv) return;
    await mv.rear();
    this.shake(0.2);
    await Promise.all(
      e.changed.map(async (c, k) => {
        const i = this.idx(c.pos.r, c.pos.c);
        const old = this.meshes[i];
        if (!old) return;
        const at = this.cellPos(c.pos.r, c.pos.c);
        await this.tweens.add(150, (t) => old.scale.setScalar(1 - t), ease.inBack, k * 25);
        old.removeFromParent();
        burst(this.root, this.tweens, at, 0xff6bd6, 6, 0.7);
        const m = this.makeGem(c.type, Special.None, 0, 0, 0, (old.userData.rock as number) ?? 0);
        m.position.copy(at);
        m.scale.setScalar(0);
        this.meshes[i] = m;
        await this.tweens.add(260, (t) => m.scale.setScalar(t), ease.outBack);
      }),
    );
    await mv.jump(e.to);
  }

  /** 彩色球把同色球一个个点成条纹球:彩光依次飞过去,球弹一下,长出条纹。 */
  private async animConvert(e: Extract<GameEvent, { kind: 'convert' }>) {
    const from = this.cellPos(e.origin.r, e.origin.c);
    ring(this.root, this.tweens, from, 0xffffff, 2);
    await Promise.all(
      e.cells.map(async (c, k) => {
        await this.tweens.wait(k * 90);
        const m = this.meshAt(c.pos.r, c.pos.c);
        if (!m) return;
        const to = m.position;
        burst(this.root, this.tweens, to, GEM_COLORS[m.userData.type] ?? 0xffffff, 12, 1.1);
        ring(this.root, this.tweens, to, 0xffffff, 1.2);
        m.add(c.special === Special.Burst ? createBurstMark() : createStripeBars(c.special === Special.StripeCol));
        m.userData.special = c.special;
        await this.tweens.add(260, (t) => m.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.35));
      }),
    );
    await this.tweens.wait(150);
  }

  /** 冰壳上的剩余层数小牌。 */
  private setIceBadge(m: THREE.Mesh, shell: THREE.Mesh, layers: number) {
    const bd = m.userData.iceBadge as Badge | undefined;
    if (bd) bd.set(layers);
    else {
      const nb = iceBadge(layers);
      shell.add(nb.sprite);
      m.userData.iceBadge = nb;
    }
  }

  /** 给某格罩上(或加厚)冰壳。 */
  private setIce(p: Pos, layers: number) {
    const m = this.meshAt(p.r, p.c);
    if (!m) return;
    m.userData.ice = layers;
    let shell = m.userData.shell as THREE.Mesh | undefined;
    if (!shell) {
      shell = new THREE.Mesh(this.ice.geo, this.ice.mats[Math.min(3, layers)]);
      shell.renderOrder = 2;
      shell.add(new THREE.LineSegments(this.ice.edges, this.iceLine));
      m.add(shell);
      m.userData.shell = shell;
    } else shell.material = this.ice.mats[Math.min(3, layers)];
    this.setIceBadge(m, shell, layers);
  }

  /** Boss 事件:砸冰(从棋盘上方飞来冰弹)、精灵获救;其余的由界面上的 Boss 自己表现。 */
  private async animBoss(e: Extract<GameEvent, { kind: 'boss' }>) {
    if (e.act === 'attack') {
      this.shake?.(0.25);
      await Promise.all(
        e.cells.map(async (a, k) => {
          const to = this.cellPos(a.pos.r, a.pos.c);
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), new THREE.MeshBasicMaterial({ color: ICE_COLOR }));
          ball.position.set(to.x, to.y + this.rows * 0.7 + 2, 1.2);
          this.root.add(ball);
          await this.tweens.wait(k * 70);
          await this.tweens.add(320, (t) => {
            ball.position.y = to.y + (this.rows * 0.7 + 2) * (1 - t * t);
            ball.rotation.z = t * 6;
          });
          ball.removeFromParent();
          this.setIce(a.pos, a.layers);
          burst(this.root, this.tweens, to, ICE_COLOR, 12, 1.1);
          ring(this.root, this.tweens, to, ICE_COLOR, 1.1);
        }),
      );
    } else if (e.act === 'free') {
      const at = this.cellPos(e.pos.r, e.pos.c);
      burst(this.root, this.tweens, at, 0xff8fc8, 28, 1.8);
      ring(this.root, this.tweens, at, 0xffd34d, 2.4);
      floatText(this.root, this.tweens, at, '🧚', '#ff5fa8', 1.2);
      await this.tweens.wait(250);
    } else if (e.act === 'hit') {
      this.flash?.(0.12);
    }
  }

  /** 冰封球被打到:冰壳变薄、抖一下、迸出冰屑,球留在原地。 */
  private async hitIce(p: Pos, left: number) {
    const m = this.meshAt(p.r, p.c);
    if (!m) return;
    m.userData.ice = left;
    const shell = m.userData.shell as THREE.Mesh | undefined;
    if (shell) {
      shell.material = this.ice.mats[Math.min(3, left)];
      this.setIceBadge(m, shell, left);
    }
    burst(this.root, this.tweens, m.position, ICE_COLOR, 12, 1.1);
    await this.tweens.add(300, (t) => {
      m.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.18);
      m.rotation.z = Math.sin(t * Math.PI * 5) * 0.2 * (1 - t);
    });
    m.rotation.z = 0;
    m.scale.setScalar(1);
  }

  /** 点到冻住的球:原地抖一下表示动不了。 */
  async wiggle(p: Pos) {
    const m = this.meshAt(p.r, p.c);
    if (!m) return;
    const x0 = m.position.x;
    await this.tweens.add(260, (t) => (m.position.x = x0 + Math.sin(t * Math.PI * 6) * 0.08 * (1 - t)));
    m.position.x = x0;
  }

  private async animFall(moves: { from: Pos; to: Pos }[]) {
    const jobs: Promise<void>[] = [];
    for (const mv of moves) {
      const m = this.meshes[this.idx(mv.from.r, mv.from.c)]!;
      this.meshes[this.idx(mv.from.r, mv.from.c)] = null;
      this.meshes[this.idx(mv.to.r, mv.to.c)] = m;
      const y0 = m.position.y;
      const y1 = this.cellPos(mv.to.r, mv.to.c).y;
      const dist = mv.to.r - mv.from.r;
      jobs.push(this.tweens.add(220 + dist * 70, (t) => (m.position.y = y0 + (y1 - y0) * t), ease.outBounce));
    }
    await Promise.all(jobs);
  }

  private async animSpawn(items: { pos: Pos; type: number; drop: number }[]) {
    const jobs: Promise<void>[] = [];
    for (const it of items) {
      const m = this.makeGem(it.type);
      this.meshes[this.idx(it.pos.r, it.pos.c)] = m;
      const end = this.cellPos(it.pos.r, it.pos.c);
      const y0 = end.y + it.drop + 0.5;
      m.position.set(end.x, y0, 0);
      jobs.push(this.tweens.add(260 + it.drop * 70, (t) => (m.position.y = y0 + (end.y - y0) * t), ease.outBounce, it.pos.c * 18));
    }
    await Promise.all(jobs);
  }

  private async animShuffle(board: Board) {
    const all = this.meshes.filter(Boolean) as THREE.Mesh[];
    await this.tweens.add(220, (t) => all.forEach((m) => m.scale.setScalar(1 - t)), ease.inBack);
    this.sync(board);
    const fresh = this.meshes.filter(Boolean) as THREE.Mesh[];
    fresh.forEach((m) => m.scale.setScalar(0));
    await this.tweens.add(300, (t) => fresh.forEach((m) => m.scale.setScalar(t)), ease.outBack);
  }

  /** 通关庆祝:满盘彩色光点。 */
  async celebrate() {
    for (let k = 0; k < 14; k++) {
      const r = Math.floor(Math.random() * this.rows);
      const c = Math.floor(Math.random() * this.cols);
      if (!this.playable[this.idx(r, c)]) continue;
      burst(this.root, this.tweens, this.cellPos(r, c), GEM_COLORS[k % GEM_COLORS.length], 26, 1.6);
      await this.tweens.wait(60);
    }
  }

  /** 画面轻微抖动,连消越多越明显。 */
  private shake(amp: number) {
    void this.tweens.add(260, (t) => {
      const k = (1 - t) * amp;
      this.root.position.set((Math.random() - 0.5) * k, (Math.random() - 0.5) * k, 0);
      if (t >= 1) this.root.position.set(0, 0, 0);
    });
  }

  /** 托盘:每个可玩格一块圆角底板,拼起来正好是棋盘的形状;格子底纹合并成两个网格,省绘制调用。 */
  private makeTray(): THREE.Group {
    const grp = new THREE.Group();
    const plate = new THREE.Shape();
    const h = 0.56;
    const r = 0.3;
    plate.moveTo(-h + r, -h);
    plate.lineTo(h - r, -h);
    plate.quadraticCurveTo(h, -h, h, -h + r);
    plate.lineTo(h, h - r);
    plate.quadraticCurveTo(h, h, h - r, h);
    plate.lineTo(-h + r, h);
    plate.quadraticCurveTo(-h, h, -h, h - r);
    plate.lineTo(-h, -h + r);
    plate.quadraticCurveTo(-h, -h, -h + r, -h);
    const plateGeo = new THREE.ExtrudeGeometry(plate, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 3 });
    const plates: THREE.BufferGeometry[] = [];
    const lights: THREE.BufferGeometry[] = [];
    const darks: THREE.BufferGeometry[] = [];
    const tile = new THREE.PlaneGeometry(0.94, 0.94);
    for (let r0 = 0; r0 < this.rows; r0++) {
      for (let c0 = 0; c0 < this.cols; c0++) {
        if (!this.playable[this.idx(r0, c0)]) continue;
        const p = this.cellPos(r0, c0);
        plates.push(plateGeo.clone().translate(p.x, p.y, -0.55));
        (((r0 + c0) % 2 ? darks : lights)).push(tile.clone().translate(p.x, p.y, -0.28));
      }
    }
    const trayMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, transparent: true, opacity: 0.7, clearcoat: 1 });
    grp.add(new THREE.Mesh(mergeGeometries(plates)!, trayMat));
    grp.add(new THREE.Mesh(mergeGeometries(lights)!, new THREE.MeshBasicMaterial({ color: 0xe3ecff, transparent: true, opacity: 0.9 })));
    grp.add(new THREE.Mesh(mergeGeometries(darks)!, new THREE.MeshBasicMaterial({ color: 0xc9d8ff, transparent: true, opacity: 0.9 })));
    return grp;
  }

  private topInset = 0;
  private leftInset = 0;
  private bottomInset = 0;
  /** 顶部留给 Boss 舞台,左/下留给道具栏,棋盘在剩下的区域里居中缩放。 */
  setTopInset(px: number) {
    this.topInset = px;
    this.resize();
  }
  setSideInsets(left: number, bottom: number) {
    this.leftInset = left;
    this.bottomInset = bottom;
    this.resize();
  }

  resize() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    const halfW = (this.cols || 8) / 2 + 0.6;
    const halfH = (this.rows || 8) / 2 + 0.6;
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const effH = Math.max(0.4, (h - this.topInset - this.bottomInset) / h);
    const effW = Math.max(0.4, (w - this.leftInset) / w);
    const dist = Math.max(halfH / (t * effH), halfW / (t * this.camera.aspect * effW));
    this.camera.position.set(0, -dist * 0.12, dist);
    this.camera.lookAt(0, 0, 0);
    const ox = this.leftInset / 2;
    const oy = (this.topInset - this.bottomInset) / 2;
    if (ox || oy) this.camera.setViewOffset(w, h, -ox, -oy, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.backdrop.layout(this.camera);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
