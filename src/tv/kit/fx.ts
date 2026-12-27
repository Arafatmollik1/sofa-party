import * as THREE from 'three';
import { rng } from './math';
interface P {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  g: number;
  spin: number;
  drag: number;
  floor: number;
}
const MAX = 700;
export interface BurstOptions {
  count?: number;
  speed?: number;
  up?: number;
  size?: number;
  life?: number;
  gravity?: number;
  drag?: number;
  spread?: number;
  colors?: number[];
  floor?: number;
}
/** Particles, ground rings and camera shake. Cosmetic only. */
export class Fx {
  private mesh: THREE.InstancedMesh;
  private ps: (P | null)[] = Array(MAX).fill(null);
  private next = 0;
  private m = new THREE.Object3D();
  private col = new THREE.Color();
  private rings: { mesh: THREE.Mesh; t: number; life: number; r: number }[] = [];
  private shakeAmt = 0;
  private shakeT = 0;
  private rand = rng(7);
  quiet = false;
  constructor(private scene: THREE.Scene) {
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      MAX,
    );
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.mesh.setMatrixAt(i, z);
      this.mesh.setColorAt(i, this.col.set(0xffffff));
    }
    scene.add(this.mesh);
  }
  burst(at: { x: number; y: number; z: number }, o: BurstOptions = {}) {
    if (this.quiet) return;
    const {
      count = 14,
      speed = 3,
      up = 3,
      size = 0.12,
      life = 0.7,
      gravity = 9,
      drag = 1,
      spread = 0.1,
      colors = [0xffffff],
      floor = -1e9,
    } = o;
    for (let i = 0; i < count; i++) {
      const a = this.rand() * 6.283,
        s = speed * (0.35 + this.rand() * 0.65),
        k = this.next;
      this.next = (this.next + 1) % MAX;
      const l = life * (0.6 + this.rand() * 0.6);
      this.ps[k] = {
        x: at.x + Math.cos(a) * spread,
        y: at.y,
        z: at.z + Math.sin(a) * spread,
        vx: Math.cos(a) * s,
        vy: up * (0.4 + this.rand() * 0.8),
        vz: Math.sin(a) * s,
        life: l,
        max: l,
        size: size * (0.6 + this.rand() * 0.8),
        g: gravity,
        spin: this.rand() * 6,
        drag,
        floor,
      };
      this.mesh.setColorAt(k, this.col.set(colors[(this.rand() * colors.length) | 0]!));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  confetti(at: { x: number; y: number; z: number }, count = 90) {
    this.burst(at, {
      count,
      speed: 6,
      up: 9,
      size: 0.13,
      life: 2.4,
      gravity: 7,
      drag: 1.6,
      colors: [0xe02a31, 0x1f69f0, 0x2dbe5b, 0xffd11a, 0xff7ac6, 0x8a3df2, 0xff8a1f, 0x35d6e8],
    });
  }
  ring(at: { x: number; y: number; z: number }, color: number, radius = 1.5, life = 0.45) {
    if (this.quiet) return;
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(at.x, at.y + 0.04, at.z);
    this.scene.add(mesh);
    this.rings.push({ mesh, t: 0, life, r: radius });
  }
  /** 0.15 is a nudge, 0.6 is a big hit. */
  shake(v: number) {
    if (!this.quiet) this.shakeAmt = Math.min(0.8, Math.max(this.shakeAmt, v));
  }
  /** Called by the shell. Returns the camera offset for this frame. */
  update(dt: number): { x: number; y: number } {
    for (let i = 0; i < MAX; i++) {
      const p = this.ps[i];
      if (!p) continue;
      p.life -= dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vz *= d;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor) {
        p.y = p.floor;
        p.vy *= -0.3;
      }
      const s = p.life <= 0 ? 0 : p.size * Math.min(1, (p.life / p.max) * 2.2);
      this.m.position.set(p.x, p.y, p.z);
      this.m.rotation.set(p.spin + p.life * 5, p.spin, 0);
      this.m.scale.setScalar(s);
      this.m.updateMatrix();
      this.mesh.setMatrixAt(i, this.m.matrix);
      if (p.life <= 0) this.ps[i] = null;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.rings = this.rings.filter(r => {
      r.t += dt;
      const k = r.t / r.life;
      r.mesh.scale.setScalar(0.2 + r.r * (1 - (1 - k) ** 3));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k);
      if (k < 1) return true;
      this.scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
      return false;
    });
    this.shakeAmt *= Math.exp(-6 * dt);
    this.shakeT += dt * 38;
    return {
      x: Math.sin(this.shakeT) * this.shakeAmt * 0.5,
      y: Math.sin(this.shakeT * 1.31 + 1) * this.shakeAmt * 0.5,
    };
  }
}
