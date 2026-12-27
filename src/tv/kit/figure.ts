import * as THREE from 'three';
import { SEATS, drawFace, shapePoints, type Mood } from '../../shared/look';
import { damp } from './math';

/** Toy figure. Origin at the feet, faces +Z, about 1.75 tall with the topper, body radius 0.45. */
export class Figure {
  readonly group = new THREE.Group();
  /** Tilt, spin or scale this one for poses; `group` is for position and heading. */
  readonly body = new THREE.Group();
  private feet: THREE.Mesh[] = [];
  private hands: THREE.Mesh[] = [];
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private mood: Mood = 'happy';
  private moodLeft = 0;
  private base: Mood = 'happy';
  private blinkIn = 1 + Math.random() * 4;
  private blinking = false;
  private sq = 0;
  private sqV = 0;
  private walkT = 0;
  private walkAmt = 0;
  private walkTarget = 0;
  private armsUp = 0;
  private armsTarget = 0;
  private sitting = false;
  private topper: THREE.Group;

  constructor(
    readonly seat: number,
    readonly face: number,
  ) {
    const col = new THREE.Color(SEATS[seat % 8]!.hex);
    const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.42 });
    const dark = new THREE.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.62), roughness: 0.5 });
    const pts = [
      [0, 0.12],
      [0.3, 0.12],
      [0.43, 0.24],
      [0.46, 0.45],
      [0.43, 0.75],
      [0.385, 1.0],
      [0.29, 1.2],
      [0.15, 1.31],
      [0, 1.34],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const torso = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(28), 32), mat);
    const footG = new THREE.SphereGeometry(0.17, 16, 10),
      handG = new THREE.SphereGeometry(0.115, 14, 10);
    for (const s of [-1, 1]) {
      const f = new THREE.Mesh(footG, dark);
      f.scale.set(0.95, 0.62, 1.35);
      f.position.set(0.2 * s, 0.1, 0.06);
      this.feet.push(f);
      const h = new THREE.Mesh(handG, mat);
      h.position.set(0.5 * s, 0.62, 0.1);
      this.hands.push(h);
    }
    this.canvas.width = 256;
    this.canvas.height = 160;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const faceMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.405, 0.462, 0.56, 24, 1, true, -0.98, 1.96),
      new THREE.MeshStandardMaterial({
        map: this.tex,
        transparent: true,
        roughness: 0.35,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    faceMesh.position.y = 0.83;
    faceMesh.renderOrder = 1;
    this.topper = new THREE.Group();
    this.topper.position.y = 1.32;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.16, 8), dark);
    stick.position.y = 0.06;
    const sh = new THREE.Shape(shapePoints(seat).map(([x, y]) => new THREE.Vector2(x * 0.17, y * 0.17)));
    const icon = new THREE.Mesh(
      new THREE.ExtrudeGeometry(sh, {
        depth: 0.07,
        bevelEnabled: true,
        bevelSize: 0.025,
        bevelThickness: 0.025,
        bevelSegments: 3,
      }),
      new THREE.MeshStandardMaterial({ color: 0xfffbea, roughness: 0.3 }),
    );
    icon.position.set(0, 0.3, -0.035);
    this.topper.add(stick, icon);
    this.body.add(torso, faceMesh, this.topper, ...this.feet, ...this.hands);
    this.group.add(this.body);
    this.group.traverse(o => {
      if (o instanceof THREE.Mesh && o !== faceMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.redraw();
  }
  private redraw() {
    drawFace(this.canvas.getContext('2d')!, this.face, this.mood, this.blinking);
    this.tex.needsUpdate = true;
  }
  /** With `seconds` the face returns to the last permanent mood afterwards. */
  setMood(m: Mood, seconds = 0) {
    if (!seconds) this.base = m;
    this.moodLeft = seconds;
    if (m !== this.mood) {
      this.mood = m;
      this.redraw();
    }
  }
  /** Springy squash: positive flattens, negative stretches. 0.2 is gentle, 0.6 is big. */
  squash(v: number) {
    this.sqV += v * 14;
  }
  /** 0 stands still, 1 is a brisk run. */
  walk(speed: number) {
    this.walkTarget = Math.min(1.4, speed);
  }
  arms(up: boolean) {
    this.armsTarget = up ? 1 : 0;
  }
  sit(on: boolean) {
    this.sitting = on;
  }
  update(dt: number) {
    if (this.moodLeft > 0 && (this.moodLeft -= dt) <= 0) {
      this.mood = this.base;
      this.redraw();
    }
    if ((this.blinkIn -= dt) <= 0) {
      this.blinking = !this.blinking;
      this.blinkIn = this.blinking ? 0.11 : 2 + Math.random() * 4;
      this.redraw();
    }
    const step = Math.min(dt, 1 / 30);
    this.sqV += (-this.sq * 260 - this.sqV * 15) * step;
    this.sq = Math.max(-0.45, Math.min(0.5, this.sq + this.sqV * step));
    this.body.scale.set(1 + this.sq * 0.55, 1 - this.sq, 1 + this.sq * 0.55);
    this.walkAmt = damp(this.walkAmt, this.walkTarget, 12, dt);
    this.walkT += dt * (6 + 10 * this.walkAmt);
    this.armsUp = damp(this.armsUp, this.armsTarget, 14, dt);
    const s = Math.sin(this.walkT),
      w = this.walkAmt;
    this.feet.forEach((f, i) => {
      const k = i ? 1 : -1;
      f.position.set(
        0.2 * k,
        this.sitting ? 0.2 : 0.1 + Math.max(0, s * k) * 0.16 * w,
        this.sitting ? 0.42 : 0.06 + s * k * 0.2 * w,
      );
    });
    this.hands.forEach((h, i) => {
      const k = i ? 1 : -1;
      h.position.set(
        (0.5 + this.armsUp * 0.06) * k,
        0.62 + this.armsUp * 0.62 + (this.armsUp > 0.5 ? Math.sin(this.walkT * 1.4 + i) * 0.06 : 0),
        0.1 - s * k * 0.2 * w,
      );
    });
    this.body.position.y = Math.abs(s) * 0.07 * w;
    this.topper.rotation.z = Math.sin(this.walkT * 0.5) * (0.05 + 0.15 * w) - this.sqV * 0.02;
  }
}

/** Name label that always faces the camera. `height` is in world units. */
export function nameTag(text: string, cssColor: string, height = 0.42): THREE.Sprite {
  const c = document.createElement('canvas'),
    x = c.getContext('2d')!,
    font = '64px "Bagel Fat One", sans-serif';
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + 44;
  c.width = w;
  c.height = 96;
  x.font = font;
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.lineWidth = 18;
  x.strokeStyle = '#2B1740';
  x.strokeText(text, 22, 50);
  x.fillStyle = cssColor;
  x.fillText(text, 22, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set((w / 96) * height, height, 1);
  s.renderOrder = 20;
  return s;
}
