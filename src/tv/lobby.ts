import * as THREE from 'three';
import type { SeatInfo } from '../shared/types';
import { css, SEATS } from '../shared/look';
import { Figure, nameTag } from './kit/figure';
import { Fx } from './kit/fx';
import { addLights, disposeScene, type Stage } from './kit/stage';
import { sound } from './kit/audio';
import { damp } from './kit/math';
const box = (w: number, h: number, d: number, r: number, mat: THREE.Material) => {
  const s = new THREE.Shape(),
    x = w / 2 - r,
    y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2);
  s.absarc(-x, y, r, Math.PI / 2, Math.PI);
  s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const b = Math.min(0.12, d / 4),
    g = new THREE.ExtrudeGeometry(s, {
      depth: d - b * 2,
      bevelEnabled: true,
      bevelSize: b,
      bevelThickness: b,
      bevelOffset: -b,
      bevelSegments: 4,
      curveSegments: 8,
    });
  g.translate(0, 0, -(d - b * 2) / 2);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = m.receiveShadow = true;
  return m;
};
export const seatX = (i: number) => (i - 3.5) * 1.42;
interface Sitter {
  fig: Figure;
  tag: THREE.Sprite;
  y: number;
  v: number;
  landed: boolean;
  key: string;
  cushion: THREE.Mesh;
}
/** The living room: a long sofa, one cushion per seat. */
export class Lobby {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private fx: Fx;
  private sit = new Map<string, Sitter>();
  private cushions: THREE.Mesh[] = [];
  private t = 0;
  constructor(private stage: Stage) {
    const s = this.scene;
    s.background = new THREE.Color(0xffc83d);
    this.camera = stage.camera(30);
    this.camera.position.set(0, 3.9, 17.6);
    this.camera.lookAt(0, 3.62, 0);
    this.fx = new Fx(s);
    addLights(s, 13, { ground: 0xffb347, intensity: 2.1 });
    const plum = new THREE.MeshStandardMaterial({ color: 0x4a2c6b, roughness: 0.85 }),
      light = new THREE.MeshStandardMaterial({ color: 0x5e3b85, roughness: 0.85 });
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 30),
      new THREE.MeshStandardMaterial({ color: 0xffc83d, roughness: 1 }),
    );
    wall.position.set(0, 12, -2.2);
    wall.receiveShadow = true;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 30),
      new THREE.MeshStandardMaterial({ color: 0xe9973e, roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 10;
    floor.receiveShadow = true;
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(60, 0.35, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xfff4d2 }),
    );
    skirt.position.set(0, 0.17, -2.12);
    const rug = new THREE.Mesh(
      new THREE.CylinderGeometry(7.4, 7.4, 0.06, 64),
      new THREE.MeshStandardMaterial({ color: 0x17a398, roughness: 1 }),
    );
    rug.scale.z = 0.42;
    rug.position.set(0, 0.03, 3.1);
    rug.receiveShadow = true;
    const base = box(12.3, 0.72, 2.1, 0.25, plum);
    base.position.set(0, 0.55, 0);
    const back = box(12.3, 2.1, 0.7, 0.5, plum);
    back.position.set(0, 1.75, -1.05);
    s.add(wall, floor, skirt, rug, base, back);
    for (const k of [-1, 1]) {
      const arm = box(0.85, 1.55, 2.3, 0.4, light);
      arm.position.set(6.35 * k, 0.95, 0.05);
      s.add(arm);
      for (const z of [-0.7, 0.8]) {
        const leg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.12, 0.08, 0.3, 12),
          new THREE.MeshStandardMaterial({ color: 0xfff4d2 }),
        );
        leg.position.set(5.9 * k, 0.12, z);
        s.add(leg);
      }
    }
    for (let i = 0; i < 8; i++) {
      const c = box(1.36, 0.36, 1.75, 0.12, light);
      c.position.set(seatX(i), 1.02, 0.12);
      this.cushions.push(c);
      s.add(c);
    }
  }
  setSeats(list: SeatInfo[]) {
    const keep = new Set<string>();
    for (const p of list) {
      keep.add(p.id);
      const key = `${p.seat}|${p.face}|${p.name}`,
        old = this.sit.get(p.id);
      if (old && old.key === key) continue;
      if (old) this.drop(p.id);
      const fig = new Figure(p.seat, p.face),
        tag = nameTag(p.name, css(SEATS[p.seat]!.hex), 0.4);
      this.scene.add(fig.group, tag);
      fig.sit(true);
      this.sit.set(p.id, { fig, tag, y: old ? 1.1 : 8, v: 0, landed: !!old, key, cushion: this.cushions[p.seat]! });
    }
    for (const id of [...this.sit.keys()])
      if (!keep.has(id)) {
        this.drop(id);
        sound.sfx('leave');
      }
    for (const p of list) {
      const s = this.sit.get(p.id)!;
      s.tag.material.opacity = p.connected ? 1 : 0.35;
    }
  }
  private drop(id: string) {
    const s = this.sit.get(id);
    if (!s) return;
    this.scene.remove(s.fig.group, s.tag);
    s.tag.material.map?.dispose();
    s.tag.material.dispose();
    s.cushion.scale.y = 1;
    this.sit.delete(id);
  }
  cheer(id: string) {
    const s = this.sit.get(id);
    if (s) {
      s.fig.setMood('cheer', 1);
      s.v = 3.4;
      s.landed = false;
    }
  }
  frame(dt: number) {
    this.t += dt;
    for (const s of this.sit.values()) {
      const i = s.fig.seat,
        floor = 1.1;
      if (!s.landed) {
        s.v -= 22 * dt;
        s.y += s.v * dt;
        if (s.y <= floor && s.v < 0) {
          s.y = floor;
          if (s.v < -5) {
            s.fig.squash(0.7);
            s.cushion.scale.y = 0.45;
            sound.sfx('join');
            this.fx.burst(
              { x: seatX(i), y: 1.25, z: 0.6 },
              { count: 12, speed: 2.4, up: 2.6, colors: [0xffffff, SEATS[i]!.hex] },
            );
            s.v = 4;
          } else {
            s.landed = true;
            s.v = 0;
          }
        }
        s.fig.arms(s.y > floor + 0.5);
      }
      s.cushion.scale.y = damp(s.cushion.scale.y, 0.86, 9, dt);
      s.fig.group.position.set(seatX(i), s.y, 0.2);
      s.fig.body.rotation.z = Math.sin(this.t * 2.1 + i * 1.7) * 0.035;
      s.fig.body.rotation.y = Math.sin(this.t * 0.7 + i * 2.3) * 0.22;
      s.tag.position.set(seatX(i) * 0.93, -0.02, 2.5);
    }
    for (const [i, c] of this.cushions.entries())
      if (![...this.sit.values()].some(s => s.fig.seat === i)) c.scale.y = damp(c.scale.y, 1, 6, dt);
    for (const s of this.sit.values()) s.fig.update(dt);
    this.fx.update(dt);
    this.stage.renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.stage.release(this.camera);
    disposeScene(this.scene);
  }
}
/** Winner's podium after the last round. */
export class Podium {
  readonly scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private fx: Fx;
  private figs: { f: Figure; y: number; place: number; at: number }[] = [];
  private t = 0;
  private next = 0.7;
  constructor(
    private stage: Stage,
    rows: { seat: number; face: number; name: string; place: number }[],
  ) {
    const s = this.scene;
    s.background = new THREE.Color(0x17a398);
    this.camera = stage.camera(32);
    this.camera.position.set(0, 3.9, 16.4);
    this.camera.lookAt(0, 2.75, 0);
    this.fx = new Fx(s);
    addLights(s, 12, { ground: 0x0e6f68 });
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(40, 48),
      new THREE.MeshStandardMaterial({ color: 0x128a80, roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
    const xs = [0, -2.3, 2.3, -4.4, 4.4, -6.2, 6.2, 7.8],
      hs = [2.2, 1.5, 1.0, 0.45, 0.45, 0.45, 0.45, 0.45],
      cs = [0xffd11a, 0xe7eef5, 0xe08a4a, 0x3d2459];
    rows.slice(0, 8).forEach((r, i) => {
      const h = hs[Math.min(i, r.place - 1)] ?? 0.45,
        b = box(
          i < 3 ? 2 : 1.6,
          h,
          1.8,
          Math.min(0.15, h / 3),
          new THREE.MeshStandardMaterial({ color: cs[Math.min(r.place - 1, 3)]!, roughness: 0.5 }),
        );
      b.position.set(xs[i]!, h / 2, 0);
      s.add(b);
      const f = new Figure(r.seat, r.face);
      f.group.position.set(xs[i]!, h, 0);
      s.add(f.group);
      if (r.place === 1) {
        f.setMood('cheer');
        f.arms(true);
      }
      this.figs.push({ f, y: h, place: r.place, at: i * 0.7 });
      const tag = nameTag(r.name, css(SEATS[r.seat]!.hex), i < 3 ? 0.46 : 0.36);
      tag.position.set(xs[i]!, h + (r.place === 1 ? 2.75 : 2.15), 0);
      s.add(tag);
    });
  }
  frame(dt: number) {
    this.t += dt;
    if (this.t > this.next && this.t < 9) {
      this.next += 1.1;
      const w = this.figs[0];
      if (w) this.fx.confetti({ x: w.f.group.position.x + Math.sin(this.t * 3) * 3, y: 5, z: 0.5 }, 60);
    }
    for (const p of this.figs) {
      const j =
        p.place === 1
          ? Math.abs(Math.sin(this.t * 5)) * 0.55
          : p.place <= 3
            ? Math.abs(Math.sin(this.t * 3.4 + p.at)) * 0.14
            : 0;
      p.f.group.position.y = p.y + j;
      p.f.body.rotation.y = p.place === 1 ? Math.sin(this.t * 2.5) * 0.5 : Math.sin(this.t + p.at) * 0.2;
      p.f.update(dt);
    }
    this.fx.update(dt);
    this.stage.renderer.render(this.scene, this.camera);
  }
  dispose() {
    this.stage.release(this.camera);
    disposeScene(this.scene);
  }
}
