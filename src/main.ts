import * as THREE from 'three';

const app = document.getElementById('app') as HTMLElement;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe6ff);
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.set(0, 0, 8);

scene.add(new THREE.HemisphereLight(0xffffff, 0xb7a8ff, 1.2));
const light = new THREE.DirectionalLight(0xffffff, 1.5);
light.position.set(-3, 4, 6);
scene.add(light);

// 第一步只验证工程能跑:一颗转动的宝石
const gem = new THREE.Mesh(
  new THREE.SphereGeometry(1, 48, 32),
  new THREE.MeshPhysicalMaterial({ color: 0xff4d6d, roughness: 0.1, clearcoat: 1 }),
);
scene.add(gem);

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

renderer.setAnimationLoop((t) => {
  gem.rotation.y = t / 1000;
  renderer.render(scene, camera);
});
