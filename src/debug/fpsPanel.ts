import type * as THREE from 'three';

/** 帧率面板:URL 带 ?fps 时显示。M0 门槛看"低端安卓 ≥30 fps"。 */
export class FpsPanel {
  private el = document.createElement('pre');
  private frames: number[] = [];
  private lastShow = 0;

  constructor() {
    Object.assign(this.el.style, {
      position: 'fixed', left: '8px', bottom: 'calc(env(safe-area-inset-bottom) + 8px)', margin: '0',
      padding: '6px 8px', background: 'rgba(20,20,50,.75)', color: '#9ff', font: '11px/1.4 ui-monospace,monospace',
      borderRadius: '8px', pointerEvents: 'none', zIndex: '10', whiteSpace: 'pre',
    });
    document.body.appendChild(this.el);
  }

  tick(dtMs: number, time: number, renderer: THREE.WebGLRenderer) {
    this.frames.push(dtMs);
    if (this.frames.length > 600) this.frames.shift();
    if (time - this.lastShow < 500) return;
    this.lastShow = time;
    const s = [...this.frames].sort((a, b) => a - b);
    const avg = s.reduce((x, y) => x + y, 0) / s.length;
    const p95 = s[Math.floor(s.length * 0.95)];
    const worst = s[s.length - 1];
    const info = renderer.info;
    this.el.textContent =
      `FPS 平均 ${(1000 / avg).toFixed(0)}  低位(95%) ${(1000 / p95).toFixed(0)}  最差 ${(1000 / worst).toFixed(0)}\n` +
      `绘制调用 ${info.render.calls}  三角形 ${(info.render.triangles / 1000).toFixed(1)}k\n` +
      `分辨率 ${renderer.domElement.width}×${renderer.domElement.height}  DPR ${renderer.getPixelRatio()}`;
  }
}
