import * as THREE from 'three';
/** One renderer for the whole app. Never draws more than about 1080p, whatever the display scaling. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  private list: THREE.PerspectiveCamera[] = [];
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    addEventListener('resize', () => this.fit());
    this.fit();
  }
  fit() {
    const w = innerWidth,
      h = innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, Math.sqrt((1920 * 1080) / (w * h))));
    this.renderer.setSize(w, h, false);
    for (const c of this.list) {
      c.aspect = w / h;
      c.updateProjectionMatrix();
    }
  }
  camera(fov = 38) {
    const c = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 400);
    this.list.push(c);
    return c;
  }
  release(c: THREE.PerspectiveCamera) {
    this.list = this.list.filter(x => x !== c);
  }
}
/** Sun with soft shadows covering `size` world units around the origin, plus sky light. */
export function addLights(
  scene: THREE.Scene,
  size = 16,
  o: { sky?: number; ground?: number; sun?: number; intensity?: number } = {},
) {
  const hemi = new THREE.HemisphereLight(o.sky ?? 0xffffff, o.ground ?? 0x8f7fb0, 1.7);
  const sun = new THREE.DirectionalLight(o.sun ?? 0xfff1d6, o.intensity ?? 2.4);
  sun.position.set(size * 0.45, size * 1.1, size * 0.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = c.bottom = -size;
  c.right = c.top = size;
  c.near = 0.5;
  c.far = size * 4;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  scene.add(hemi, sun, sun.target);
  return { hemi, sun };
}
export function disposeScene(scene: THREE.Scene) {
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    for (const x of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose();
      x.dispose();
    }
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (o instanceof THREE.DirectionalLight) o.shadow.dispose();
  });
  scene.clear();
}
