import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Board } from '../core';
import { createGemGeometries, createGemMaterials } from './gems';

const PAD = 0.7; // 棋盘托盘比格子多出的边

/** 3D 棋盘视图:负责场景、相机、灯光、托盘和宝石摆放。不含规则。 */
export class BoardView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  readonly root = new THREE.Group();
  private geos = createGemGeometries();
  private mats = createGemMaterials();
  private meshes: (THREE.Mesh | null)[] = [];
  private rows = 0;
  private cols = 0;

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
    this.root.clear();
    this.meshes = new Array(board.cells.length).fill(null);
    this.root.add(this.makeTray());
    this.sync(board);
    this.resize();
  }

  /** 按棋盘内容重新摆放所有宝石(步骤 4 之后由动画接管,这里只做整体同步)。 */
  sync(board: Board) {
    board.cells.forEach((t, i) => {
      this.meshes[i]?.removeFromParent();
      this.meshes[i] = null;
      if (t < 0) return;
      const m = new THREE.Mesh(this.geos[t], this.mats[t]);
      const r = Math.floor(i / board.cols);
      const c = i % board.cols;
      m.position.copy(this.cellPos(r, c));
      m.rotation.set(-0.12, 0.18, 0);
      this.root.add(m);
      this.meshes[i] = m;
    });
  }

  meshAt(r: number, c: number) {
    return this.meshes[r * this.cols + c];
  }

  private makeTray(): THREE.Mesh {
    const w = this.cols + PAD * 2;
    const h = this.rows + PAD * 2;
    const rad = 0.7;
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + rad, -h / 2);
    s.lineTo(w / 2 - rad, -h / 2);
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + rad);
    s.lineTo(w / 2, h / 2 - rad);
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - rad, h / 2);
    s.lineTo(-w / 2 + rad, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - rad);
    s.lineTo(-w / 2, -h / 2 + rad);
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + rad, -h / 2);
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 4 });
    const tray = new THREE.Mesh(
      g,
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, transmission: 0, transparent: true, opacity: 0.62, clearcoat: 1 }),
    );
    tray.position.z = -0.55;
    // 格子底纹:交错的浅色方块
    const cellGeo = new THREE.PlaneGeometry(0.94, 0.94);
    const light = new THREE.MeshBasicMaterial({ color: 0xe3ecff, transparent: true, opacity: 0.9 });
    const dark = new THREE.MeshBasicMaterial({ color: 0xc9d8ff, transparent: true, opacity: 0.9 });
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const p = new THREE.Mesh(cellGeo, (r + c) % 2 ? dark : light);
        p.position.set(c - (this.cols - 1) / 2, (this.rows - 1) / 2 - r, -0.28);
        this.root.add(p);
      }
    }
    return tray;
  }

  resize() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    const halfW = (this.cols || 8) / 2 + PAD + 0.3;
    const halfH = (this.rows || 8) / 2 + PAD + 0.3;
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max(halfH / t, halfW / (t * this.camera.aspect));
    this.camera.position.set(0, -dist * 0.12, dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
