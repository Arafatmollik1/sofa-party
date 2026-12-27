import * as THREE from 'three';
import type { GameContext } from '../../shared/types';
import { nameTag, type Figure } from '../../tv/kit/figure';
import { clamp, damp, dampAngle, easeOutBack, lerp } from '../../tv/kit/math';
import { addLights } from '../../tv/kit/stage';
import type { Body, Events, RingSet, SimApi, St } from './api';
import { beltGeometry, buildSet, chairGeometry, dropGeometry, gloveGeometry } from './set';
import { T, type Power } from './tune';

const S = T.figure,
  PITCH = (T.camPitch * Math.PI) / 180,
  FLAT = Math.PI / 2,
  BAR = 1.5,
  LOOK_Z = -0.95,
  HOP = 0.6,
  JAB = 0.18;
const INK = 0x2b1740,
  CREAM = 0xfff6e0,
  BUTTER = 0xffc83d,
  ORANGE = 0xff8a1f,
  DUST = [0xffffff, 0xf3e3c3],
  TONES: Record<Power, number> = { strong: ORANGE, speed: 0x35d6e8, heart: 0xff4766, chair: 0x9aa7b8 };
const WORDS = {
  smack: ['Smack!', '#FFFFFF'],
  slam: ['Slam!', '#FFC83D'],
  strong: ['Super strength', '#FF9E3D'],
  speed: ['Speed', '#5FE3F2'],
  heart: ['More life', '#FF6B84'],
  chair: ['Folding chair', '#FFFFFF'],
} as const;
type Word = keyof typeof WORDS;
/** Which way to face with your back in the ropes, per side. */
const INWARD = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
interface Look {
  f: Figure;
  top: THREE.Object3D;
  mat: THREE.MeshStandardMaterial;
  hands: THREE.Object3D[];
  tag: THREE.Sprite;
  tagW: number;
  tagH: number;
  pop: THREE.Sprite;
  popT: number;
  st: St;
  note: string;
  hp: number;
  bar: number;
  size: number;
  rot: number;
  rx: number;
  ry: number;
  rz: number;
  flat: number;
  flash: number;
  step: number;
  jab: number;
  hand: number;
  big: boolean;
  chair: boolean;
  g: Float32Array;
  x: number;
  y: number;
  z: number;
  gone: number;
  sat: boolean;
  fx: number;
  fy: number;
  fz: number;
  seat: { x: number; y: number; z: number; ry: number } | null;
}
const O = new THREE.Object3D(),
  M = new THREE.Matrix4(),
  V = new THREE.Vector3(),
  Q = new THREE.Color(),
  P = { x: 0, y: 0, z: 0 };
const at = (x: number, y: number, z: number) => {
  P.x = x;
  P.y = y;
  P.z = z;
  return P;
};
const ground = (x: number, z: number) => (Math.abs(x) > T.hw + 0.9 || Math.abs(z) > T.hd + 0.9 ? T.floor : 0);

/** Draws the simulation. Nothing in here can change who wins. */
export class View implements Events {
  private looks: Look[];
  private set: RingSet;
  private t = 0;
  private drawn = 0;
  private stepped = 0;
  private rung = false;
  private ended = false;
  private champ = -1;
  private outs = 0;
  private zoom = 0;
  private cx = 0;
  private cz = 0;
  private lastBanner = -99;
  private lastOut = -99;
  private words = new Map<Word, THREE.SpriteMaterial>();
  private models: Record<Power, THREE.BufferGeometry>;
  private items: THREE.Mesh[];
  private gloves: THREE.InstancedMesh;
  private belts: THREE.InstancedMesh;
  private chairs: THREE.InstancedMesh;
  private bars: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private arrows: THREE.InstancedMesh;
  private marks: THREE.InstancedMesh;
  private discs: THREE.InstancedMesh;
  private all: THREE.InstancedMesh[];

  constructor(
    private ctx: GameContext,
    private sim: SimApi,
  ) {
    const { scene, players } = ctx,
      n = players.length;
    this.set = buildSet(scene, ctx.round);
    const { hemi, sun } = addLights(scene, 13, { sky: 0xfffaf0, ground: 0xe0a468, sun: 0xfff0d8, intensity: 2.4 });
    hemi.intensity = 1.4;
    sun.position.set(-6, 15, 7);
    for (const k of Object.keys(WORDS) as Word[]) {
      const s = nameTag(WORDS[k][0], WORDS[k][1], 1);
      s.material.userData.w = s.scale.x;
      this.words.set(k, s.material);
    }
    this.looks = players.map((p, i) => {
      const f = ctx.figure(p),
        b = sim.p[i]!,
        rot = Math.atan2(b.hx, b.hz),
        kids = f.body.children,
        mat = (kids[0] as THREE.Mesh).material as THREE.MeshStandardMaterial,
        hands = kids.slice(-2);
      for (const h of hands) h.visible = false; // the big gloves take over from the small hands
      mat.emissive.set(0xffffff);
      mat.emissiveIntensity = 0;
      f.group.scale.setScalar(S);
      f.group.position.set(b.x, b.y, b.z);
      f.group.rotation.y = rot;
      const top = kids.find(o => o instanceof THREE.Group)!;
      top.rotation.order = 'YXZ';
      const tag = nameTag(p.name, p.css, 0.52),
        pop = new THREE.Sprite(this.words.get('smack')!);
      pop.renderOrder = 24;
      pop.visible = false;
      scene.add(tag, pop);
      ctx.hud.chip(p.id, { value: String(T.life) });
      const g = new Float32Array(8);
      hands.forEach((h, k) => {
        g[k * 4] = h.position.x;
        g[k * 4 + 1] = h.position.y;
        g[k * 4 + 2] = h.position.z;
      });
      return {
        f,
        top,
        mat,
        hands,
        tag,
        tagW: tag.scale.x,
        tagH: tag.scale.y,
        pop,
        popT: 9,
        st: b.st,
        note: '',
        hp: T.life,
        bar: T.life,
        size: S,
        rot,
        rx: 0,
        ry: 0,
        rz: 0,
        flat: -1,
        flash: 0,
        step: 0,
        jab: 0,
        hand: 1,
        big: false,
        chair: false,
        g,
        x: b.x,
        y: b.y,
        z: b.z,
        gone: 0,
        sat: false,
        fx: 0,
        fy: 0,
        fz: 0,
        seat: null,
      };
    });
    const flat = (g: THREE.BufferGeometry) => {
        g.rotateX(-FLAT);
        return g;
      },
      many = (g: THREE.BufferGeometry, m: THREE.Material, count: number, order = 0, shadow = false) => {
        const q = new THREE.InstancedMesh(g, m, count);
        q.frustumCulled = false;
        q.renderOrder = order;
        q.castShadow = shadow;
        scene.add(q);
        return q;
      },
      see = (o: THREE.MeshBasicMaterialParameters = {}) =>
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o }),
      toy = (r: number) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: r });
    this.gloves = many(gloveGeometry(), toy(0.4), n * 2, 0, true);
    this.belts = many(beltGeometry(), toy(0.35), n, 0);
    this.chairs = many(chairGeometry(), toy(0.4), n, 0, true);
    this.bars = many(new THREE.PlaneGeometry(1, 1), see({ depthTest: false, toneMapped: false }), n * 4, 21);
    const tri = new THREE.Shape([new THREE.Vector2(-0.24, 0), new THREE.Vector2(0.24, 0), new THREE.Vector2(0, 0.42)]),
      d = sim.drops.length;
    this.rings = many(flat(new THREE.RingGeometry(0.72, 0.9, 40)), see({ opacity: 0.9 }), n, 1);
    this.arrows = many(flat(new THREE.ShapeGeometry(tri)), see({ side: THREE.DoubleSide }), n, 1);
    this.marks = many(flat(new THREE.RingGeometry(0.9, 1, 48)), see(), n + d, 1);
    this.discs = many(flat(new THREE.CircleGeometry(1, 40)), see({ opacity: 0.34 }), n, 1);
    players.forEach((p, i) => {
      Q.set(p.color);
      for (const m of [this.rings, this.arrows, this.marks, this.discs]) m.setColorAt(i, Q);
      Q.lerp(new THREE.Color(0xffffff), 0.28);
      this.gloves.setColorAt(i * 2, Q);
      this.gloves.setColorAt(i * 2 + 1, Q);
      this.bars.setColorAt(i * 4, Q.set(INK));
      this.bars.setColorAt(i * 4 + 1, Q.set(CREAM));
      this.bars.setColorAt(i * 4 + 2, Q.set(0x35c75a));
      this.bars.setColorAt(i * 4 + 3, Q.set(INK));
    });
    for (let k = 0; k < d; k++) this.marks.setColorAt(n + k, Q.set(BUTTER));
    this.all = [this.gloves, this.belts, this.chairs, this.bars, this.rings, this.arrows, this.marks, this.discs];
    this.models = {
      strong: dropGeometry('strong'),
      speed: dropGeometry('speed'),
      heart: dropGeometry('heart'),
      chair: dropGeometry('chair'),
    };
    const shiny = toy(0.35);
    this.items = sim.drops.map(() => {
      const m = new THREE.Mesh(this.models.heart, shiny);
      m.castShadow = true;
      m.visible = false;
      scene.add(m);
      return m;
    });
    ctx.hud.timer(T.time);
  }
  private id(i: number) {
    return this.ctx.players[i]!.id;
  }
  private tone(i: number) {
    return this.ctx.players[i]!.color;
  }
  private pos(i: number, y: number) {
    const l = this.looks[i]!,
      b = this.sim.p[i]!;
    return b.st === 'held' ? at(l.x, l.y, l.z) : at(b.x, b.y + y, b.z);
  }
  private pop(i: number, what: Word) {
    const l = this.looks[i]!;
    l.pop.material = this.words.get(what)!;
    l.popT = 0;
  }
  private note(i: number, text: string) {
    const l = this.looks[i]!;
    if (l.note === text) return;
    l.note = text;
    this.ctx.tell(this.id(i), { note: text });
  }
  private minor(text: string, ms: number) {
    if (this.ctx.time - this.lastBanner < T.bannerGap) return;
    this.lastBanner = this.ctx.time;
    this.ctx.hud.banner(text, ms);
  }
  private dust(i: number, count: number, speed: number) {
    const b = this.sim.p[i]!;
    this.ctx.fx.burst(at(b.x, b.y + 0.15, b.z), {
      count,
      speed,
      up: 1.6,
      size: 0.16,
      life: 0.45,
      floor: ground(b.x, b.z) + 0.05,
      colors: DUST,
    });
  }

  /* ---- what happened ---- */
  smack(i: number, chair: boolean) {
    const l = this.looks[i]!,
      b = this.sim.p[i]!;
    l.jab = JAB;
    l.hand = chair ? 1 : 1 - l.hand;
    l.big = chair || b.combo === 2;
    l.chair = chair;
    l.f.squash(-0.12);
    this.ctx.sfx('dash', { volume: 0.2, rate: chair ? 1.1 : 1.6 });
  }
  hit(i: number, by: number, dmg: number, big: boolean) {
    const { ctx } = this,
      l = this.looks[i]!,
      chair = by >= 0 && this.looks[by]!.chair && this.looks[by]!.jab > 0;
    l.f.squash(big ? 0.55 : 0.28);
    l.flash = big ? 0.9 : 0.6;
    l.f.setMood(big ? 'dizzy' : 'ouch', big ? 1 : 0.5);
    if (by >= 0) this.looks[by]!.big ||= big;
    ctx.fx.burst(this.pos(i, 1.1), {
      count: 6 + dmg,
      speed: big ? 5 : 3.6,
      up: 2.8,
      size: big ? 0.16 : 0.12,
      life: 0.4,
      colors: [0xffffff, BUTTER, by >= 0 ? this.tone(by) : 0xffffff],
    });
    ctx.sfx(chair ? 'chair' : 'smack', { volume: big ? 0.8 : 0.55, rate: big ? 0.9 : 1.05 + (i % 3) * 0.05 });
    if (big) {
      this.pop(i, 'smack');
      this.set.cheer(0.35);
    }
    ctx.tell(this.id(i), { buzz: big ? 120 : 50 });
  }
  reach(i: number) {
    this.looks[i]!.f.squash(-0.15);
    this.ctx.sfx('dash', { volume: 0.14, rate: 0.9 });
  }
  grab(i: number, who: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(0.4);
    this.looks[i]!.f.setMood('focus', 1.4);
    this.looks[who]!.f.setMood('ouch', 1.2);
    ctx.sfx('crown_grab', { volume: 0.4, rate: 0.85 });
    ctx.sfx('crowd_ooh', { volume: 0.25 });
    ctx.tell(this.id(who), { buzz: 90 });
    ctx.tell(this.id(i), { buzz: 40 });
  }
  escape(i: number, from: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(-0.3);
    this.looks[i]!.f.setMood('happy');
    if (from >= 0) {
      this.looks[from]!.f.squash(0.4);
      this.looks[from]!.f.setMood('ouch', 0.6);
    }
    ctx.fx.burst(this.pos(i, 1), {
      count: 10,
      speed: 3,
      up: 2.5,
      size: 0.12,
      life: 0.4,
      colors: [this.tone(i), 0xffffff],
    });
    ctx.sfx('bump_soft', { volume: 0.5, rate: 1.3 });
  }
  toss(i: number, who: number, out: boolean) {
    const { ctx } = this,
      l = this.looks[i]!;
    l.f.squash(-0.45);
    l.f.setMood('cheer', 0.7);
    this.looks[who]!.f.setMood('ouch', 1.2);
    ctx.sfx('dash', { volume: 0.6, rate: 0.8 });
    if (out) {
      ctx.sfx('crowd_ooh', { volume: 0.6 });
      this.set.cheer(0.6);
    }
  }
  slam(i: number, by: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(0.6);
    this.looks[i]!.flash = 0.6;
    this.looks[i]!.f.setMood('dizzy', 1);
    this.dust(i, 16, 3.6);
    ctx.fx.ring(this.pos(i, 0), by >= 0 ? this.tone(by) : 0xffffff, 1.8, 0.35);
    ctx.fx.shake(0.2);
    ctx.sfx('slam', { volume: 0.8 });
    this.pop(i, 'slam');
    this.set.cheer(0.4);
    ctx.tell(this.id(i), { buzz: 140 });
  }
  splat(i: number) {
    const { ctx } = this;
    this.looks[i]!.f.squash(0.6);
    this.looks[i]!.flash = 0.6;
    this.looks[i]!.f.setMood('dizzy', 1.2);
    this.dust(i, 18, 3.8);
    ctx.fx.shake(0.2);
    ctx.sfx('slam', { volume: 0.7, rate: 0.85 });
    ctx.sfx('stun', { volume: 0.5 });
    this.set.cheer(0.5);
    ctx.tell(this.id(i), { buzz: 160 });
  }
  back(i: number) {
    this.looks[i]!.f.setMood('focus', 0.8);
    this.looks[i]!.f.squash(0.4);
    this.ctx.fx.ring(this.pos(i, 0), this.tone(i), 1.6);
    this.ctx.sfx('respawn', { volume: 0.45 });
  }
  rope(_: number, __: number, hops: number) {
    this.ctx.sfx('rope', { volume: 0.45, rate: 1 + Math.min(4, hops) * 0.1 });
  }
  fling(i: number, side: number, hops: number) {
    const b = this.sim.p[i]!;
    this.set.twang(side, side % 2 ? b.z : b.x, T.stretchDepth);
    this.looks[i]!.f.squash(-0.35);
    this.dust(i, 5, 2);
    if (hops > 1) this.ctx.sfx('boost', { volume: 0.3, rate: 1.1 });
    this.ctx.tell(this.id(i), { buzz: 30 });
  }
  tackle(i: number, by: number, hops: number) {
    const { ctx } = this,
      l = this.looks[i]!;
    l.f.squash(0.6);
    l.flash = 0.9;
    l.f.setMood('dizzy', 1.1);
    this.looks[by]!.f.squash(0.5);
    this.looks[by]!.f.setMood('cheer', 0.8);
    ctx.fx.burst(this.pos(i, 1), {
      count: 22,
      speed: 5.5,
      up: 3.6,
      size: 0.17,
      life: 0.5,
      colors: [0xffffff, BUTTER, this.tone(by)],
    });
    ctx.fx.ring(this.pos(i, 0), this.tone(by), 2, 0.35);
    ctx.fx.shake(hops > 1 ? 0.32 : 0.22);
    ctx.sfx('bump_hard', { volume: 0.8 });
    ctx.sfx('smack', { volume: 0.5, rate: 0.8 });
    this.pop(i, 'slam');
    this.set.cheer(0.55);
    ctx.tell(this.id(i), { buzz: 160 });
  }
  climb(i: number) {
    this.looks[i]!.f.squash(-0.3);
    this.looks[i]!.f.setMood('focus', 2);
    this.ctx.sfx('bump_soft', { volume: 0.4, rate: 1.2 });
    this.set.cheer(0.3);
  }
  leap(i: number) {
    this.looks[i]!.f.squash(-0.45);
    this.looks[i]!.f.setMood('cheer', 0.8);
    this.ctx.sfx('dash', { volume: 0.7, rate: 0.75 });
    this.ctx.sfx('crowd_ooh', { volume: 0.5 });
  }
  land(i: number, hits: number) {
    const { ctx } = this,
      l = this.looks[i]!;
    l.f.squash(0.6);
    this.dust(i, hits ? 26 : 14, 4.6);
    ctx.fx.ring(this.pos(i, 0), this.tone(i), T.leapHit * 1.15, 0.4);
    ctx.sfx('slam', { volume: 0.9, rate: hits ? 0.9 : 1.1 });
    if (hits) {
      ctx.fx.shake(0.28 + hits * 0.06);
      this.set.cheer(0.5 + hits * 0.2);
      ctx.sfx('crowd_cheer', { volume: 0.25 + hits * 0.1 });
      this.pop(i, 'slam');
    } else {
      l.f.setMood('dizzy', 1.1);
      ctx.sfx('stun', { volume: 0.4 });
    }
    ctx.tell(this.id(i), { buzz: hits ? 80 : 160 });
  }
  fall(i: number) {
    this.looks[i]!.f.setMood('dizzy', 1);
    this.ctx.sfx('crowd_ooh', { volume: 0.5 });
    this.set.cheer(0.4);
  }
  low(i: number) {
    const { ctx } = this;
    this.looks[i]!.f.setMood('ouch', 1);
    ctx.fx.ring(this.pos(i, 0), 0xee3b3a, 1.7, 0.5);
    ctx.sfx('stun', { volume: 0.45, rate: 1.2 });
    ctx.tell(this.id(i), { buzz: 220 });
  }
  gone(i: number, by: number, how: 'life' | 'over', left: number) {
    const { ctx } = this,
      l = this.looks[i]!,
      p = ctx.players[i]!;
    l.gone = 1e-3;
    l.seat = this.set.seat(this.outs++);
    l.fx = l.x;
    l.fy = ground(l.x, l.z);
    l.fz = l.z;
    l.f.setMood('dizzy', 1.4);
    l.f.squash(0.6);
    l.flash = 1;
    l.note = 'Watch the TV';
    ctx.hud.chip(p.id, { value: 'Out', dim: true });
    ctx.tell(p.id, { mood: 'out', note: 'Watch the TV', buzz: 300 });
    ctx.fx.burst(at(l.x, l.fy + 0.8, l.z), {
      count: 36,
      speed: 5,
      up: 6,
      size: 0.17,
      life: 0.9,
      gravity: 12,
      floor: l.fy + 0.06,
      colors: [p.color, 0xffffff],
    });
    ctx.fx.ring(at(l.x, l.fy, l.z), p.color, 2.8, 0.5);
    ctx.fx.shake(0.34);
    this.set.cheer(1);
    ctx.sfx(how === 'over' ? 'slam' : 'bump_hard', { volume: 0.9 });
    ctx.sfx('crowd_cheer', { volume: 0.45 });
    if (by >= 0) {
      this.looks[by]!.f.setMood('cheer', 1.2);
      ctx.tell(this.id(by), { buzz: 60 });
    }
    if (left < 2) return;
    this.lastBanner = ctx.time;
    ctx.hud.banner(`${p.name} is out!`, 1500, p.seat);
    if (ctx.time - this.lastOut > 4) {
      this.lastOut = ctx.time;
      ctx.say('v_and_out');
    }
  }
  drop(_: number, first: boolean) {
    if (first) {
      this.minor('Bonus drop!', 1300);
      this.ctx.sfx('boost', { volume: 0.5 });
    }
  }
  take(i: number, kind: Power) {
    const { ctx } = this,
      l = this.looks[i]!;
    this.pop(i, kind);
    l.f.squash(-0.4);
    l.f.setMood('cheer', 0.8);
    ctx.fx.burst(this.pos(i, 1), {
      count: 16,
      speed: 3,
      up: 3.6,
      size: 0.12,
      life: 0.5,
      colors: [TONES[kind], 0xffffff],
    });
    ctx.sfx('pickup', { volume: 0.8 });
    ctx.tell(this.id(i), { buzz: 40 });
  }
  fade(i: number) {
    this.ctx.fx.burst(this.pos(i, 1), { count: 6, speed: 1.6, up: 1.4, size: 0.1, life: 0.35, colors: DUST });
    this.ctx.sfx('bump_soft', { volume: 0.25, rate: 0.8 });
  }
  second(left: number) {
    const { ctx } = this;
    if (this.sim.tiring) return;
    ctx.hud.timer(left);
    if (left === T.last) ctx.say('v_ten');
    if (left <= T.last && left > 0) ctx.sfx('count_tick', { volume: 0.5, rate: 1 + (T.last - left) * 0.05 });
  }
  tired() {
    const { ctx } = this;
    this.lastBanner = ctx.time;
    ctx.hud.timer(null);
    ctx.hud.banner('Everyone is getting tired!', 2200);
    ctx.sfx('bell', { volume: 0.6 });
    ctx.sfx('crowd_ooh', { volume: 0.6 });
  }
  end() {
    const { ctx, sim } = this,
      top = sim.order()[0]!;
    this.ended = true;
    ctx.hud.timer(null);
    this.champ = top.length === 1 ? top[0]! : -1;
    this.set.cheer(1);
    ctx.sfx('bell', { volume: 0.9 });
    ctx.sfx('crowd_cheer', { volume: 0.8 });
    this.looks.forEach((l, i) => {
      const won = top.includes(i);
      l.f.setMood(won ? 'cheer' : 'happy');
      if (won) {
        l.f.squash(0.4);
        ctx.fx.confetti(at(l.x, l.y + 2.4, l.z), 90);
        ctx.tell(this.id(i), { mood: 'win', note: 'Round won!', buzz: 200 });
      }
    });
    const p = ctx.players[top[0]!]!;
    ctx.hud.banner(
      top.length > 1 ? "It's a tie" : `${p.name} wins the round`,
      2300,
      top.length > 1 ? undefined : p.seat,
    );
  }

  /** Called once per simulation step, so drawing can blend between the last two. */
  tick() {
    this.stepped += 1 / 60;
    if (!this.rung) {
      this.rung = true;
      this.ctx.sfx('bell', { volume: 0.8 });
      this.set.cheer(0.7);
    }
    if (this.sim.over) return;
    for (let i = 0; i < this.looks.length; i++) {
      const l = this.looks[i]!,
        b = this.sim.p[i]!;
      if (b.st === 'gone') continue;
      const hp = Math.max(1, Math.ceil(b.life));
      if (hp !== l.hp) {
        l.hp = hp;
        this.ctx.hud.chip(this.id(i), { value: String(hp) });
      }
      this.note(
        i,
        b.st === 'held'
          ? 'Tap to escape!'
          : b.st === 'perch'
            ? 'Tap to jump!'
            : b.st === 'outside'
              ? 'Climbing back'
              : b.life <= T.low
                ? 'Low life!'
                : '',
      );
    }
  }

  frame(dt: number) {
    const { ctx, sim } = this;
    this.t += dt;
    const playing = ctx.phase === 'play' || ctx.phase === 'over';
    this.drawn += dt;
    if (this.drawn < this.stepped) this.drawn = this.stepped;
    else if (this.drawn > this.stepped + 1 / 60) this.drawn = this.stepped + 1 / 60;
    const mix = playing ? clamp((this.drawn - this.stepped) * 60, 0, 1) : 1;
    this.set.move(this.t, dt);
    this.film(dt);
    for (let i = 0; i < this.looks.length; i++) if (sim.p[i]!.st !== 'held') this.pose(i, mix, dt);
    for (let i = 0; i < this.looks.length; i++) if (sim.p[i]!.st === 'held') this.pose(i, mix, dt); // carriers first, so whoever is overhead sits exactly on them
    const n = this.looks.length,
      t = this.t;
    for (const o of sim.drops) {
      const m = this.items[o.i]!,
        fall = Math.max(0, o.fall);
      m.visible = o.on && !(!fall && o.left < 3 && Math.sin(t * 16) < -0.2);
      if (o.on) {
        m.geometry = this.models[o.kind];
        m.position.set(o.x, 0.85 + fall * fall * 11 + (fall ? 0 : Math.sin(t * 3.4 + o.i) * 0.1), o.z);
        m.rotation.y = Math.sin(t * 1.6 + o.i) * 0.6;
      }
      this.put(this.marks, n + o.i, o.x, 0.024, o.z, o.on ? (fall ? 0.6 + fall : 0.8 + Math.sin(t * 5) * 0.06) : 0);
    }
    for (const m of this.all) m.instanceMatrix.needsUpdate = true;
    this.bars.instanceColor!.needsUpdate = true;
  }
  private put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, s: number, ry = 0) {
    O.position.set(x, y, z);
    O.rotation.set(0, ry, 0);
    O.scale.setScalar(s);
    O.updateMatrix();
    m.setMatrixAt(i, O.matrix);
  }

  private pose(i: number, mix: number, dt: number) {
    const { ctx, sim } = this,
      l = this.looks[i]!,
      b = sim.p[i]!,
      g = l.f.group,
      body = l.f.body,
      t = this.t,
      won = this.ended && i === this.champ,
      st: St = won ? 'free' : b.st,
      q = b.dur > 0 ? clamp(1 - b.t / b.dur, 0, 1) : 1,
      v = Math.hypot(b.vx, b.vz),
      fast = b.fast > 0 && st === 'free';
    let x = lerp(b.px, b.x, mix),
      y = lerp(b.py, b.y, mix),
      z = lerp(b.pz, b.z, mix),
      face = Math.atan2(b.hx, b.hz),
      rx = 0,
      ry = 0,
      rz = 0,
      walk = 0,
      arms = won,
      spin = false,
      turn = 22;
    if (st !== l.st) {
      if (st === 'down' || st === 'thrown' || st === 'gone') l.flat = l.st === 'leap' ? 1 : -1;
      l.st = st;
    }
    if (st === 'free') {
      walk = won ? 0 : fast ? 1.4 : v / T.run;
      rx = won ? 0 : fast ? 0.32 : Math.min(1.2, v / T.run) * 0.14;
      if (b.stag > 0) {
        rx = -0.22;
        rz = Math.sin(t * 30) * 0.08;
      }
      if (won) {
        face = 0;
        turn = 6;
        y += Math.abs(Math.sin(t * 7)) * 0.75;
      }
    } else if (st === 'reach') {
      rx = 0.24;
      walk = v / T.run;
    } else if (st === 'carry') {
      arms = true;
      walk = v / T.run;
      rz = Math.sin(t * 9) * 0.06;
    } else if (st === 'held') {
      const c = b.foe >= 0 ? this.looks[b.foe]! : null;
      if (c) {
        x = c.x;
        z = c.z;
        y = c.y + 1.35 * c.size;
        face = c.rot;
      }
      rz = FLAT;
      rx = Math.sin(t * 17 + i) * 0.28;
      ry = Math.sin(t * 11 + i) * 0.16;
      walk = 1.3;
      turn = 30;
    } else if (st === 'thrown') {
      spin = true;
      l.rx = -FLAT - (1 - q) * Math.PI * 2;
      walk = 1.2;
    } else if (st === 'down') {
      const up = b.t < 0.18;
      rx = up ? 0 : l.flat * FLAT;
      y += q < 0.4 ? Math.sin((q / 0.4) * Math.PI) * 0.35 : 0;
    } else if (st === 'rope') {
      face = INWARD[b.side]!;
      turn = 34;
      rx = -0.42;
      this.set.pull(b.side, b.side % 2 ? z : x, b.depth);
    } else if (st === 'climb') {
      rx = 0.2;
      arms = true;
    } else if (st === 'perch') {
      arms = true;
      y += Math.abs(Math.sin(t * 6)) * 0.12;
      face = Math.atan2(b.tx - x, b.tz - z);
      turn = 14;
    } else if (st === 'leap') {
      rx = FLAT * 0.92;
      face = Math.atan2(b.tx - b.px, b.tz - b.pz) || face;
      if (q > 0.7) face = l.rot;
    } else if (st === 'outside') {
      if (q < 0.4) rx = l.flat * FLAT;
      else {
        arms = true;
        walk = 1;
        rx = 0.18;
      }
    } else if (l.gone && l.seat) {
      l.gone += dt;
      const k = clamp((l.gone - HOP) / 1, 0, 1),
        s = l.seat;
      x = lerp(l.fx, s.x, k);
      z = lerp(l.fz, s.z, k);
      y = lerp(l.fy, s.y, k) + Math.sin(k * Math.PI) * 3.2;
      face = s.ry;
      if (l.gone < HOP) {
        rx = l.flat * FLAT;
        face = l.rot;
      } else if (k < 1) {
        spin = true;
        l.rx = l.flat * FLAT * (1 - k) - k * Math.PI * 2;
      } else {
        if (!l.sat) {
          l.sat = true;
          l.rx = 0;
          l.f.sit(true);
          l.f.squash(0.6);
          l.f.setMood('happy');
        }
        arms = this.ended || Math.sin(t * 0.9 + i * 2.1) > 0.75;
        if (arms) y += Math.abs(Math.sin(t * 6 + i)) * 0.16;
        ry = Math.sin(t * 1.1 + i * 1.7) * 0.25;
      }
    }
    if (l.jab > 0) l.jab = Math.max(0, l.jab - dt);
    const jab = l.jab > 0 ? Math.sin(Math.PI * (1 - l.jab / JAB)) : 0;
    ry += jab * (l.hand ? -0.55 : 0.55);
    if (!spin) l.rx = damp(l.rx, rx, 20, dt);
    l.ry = damp(l.ry, ry, 26, dt);
    l.rz = damp(l.rz, rz, 20, dt);
    l.rot = dampAngle(l.rot, face, turn, dt);
    l.size = damp(l.size, S * (b.power === 'strong' ? 1.18 : 1), 8, dt);
    // Tilts swing round the middle of the body, so lying flat rests on the ground and a somersault does not dig into it.
    const cx = Math.cos(l.rx),
      sx = Math.sin(l.rx),
      cz = Math.cos(l.rz),
      sz = Math.sin(l.rz),
      up = cx * cz,
      w = Math.min(1, 1 - up);
    body.rotation.set(l.rx, l.ry, l.rz);
    body.position.x = 0.65 * sz * w;
    body.position.z = -0.65 * cz * sx * w;
    const lift = l.size * (0.45 + 0.2 * Math.abs(up) - 0.65 * up);
    l.x = x;
    l.y = y;
    l.z = z;
    g.position.set(x, y + lift, z);
    g.rotation.y = l.rot;
    g.scale.setScalar(l.size);
    if (up > 0.7) {
      l.top.rotation.y = -l.rot;
      l.top.rotation.x = -0.6;
    } else l.top.rotation.x = l.top.rotation.y = 0;
    l.f.walk(walk);
    l.f.arms(arms);
    l.flash = damp(l.flash, 0, 9, dt);
    const strong = b.power === 'strong' && !l.gone;
    l.mat.emissive.set(strong && l.flash < 0.15 ? ORANGE : 0xffffff);
    l.mat.emissiveIntensity = Math.max(
      l.flash * 0.7,
      b.safe > 0 && !l.gone && st !== 'down' ? 0.2 + 0.2 * Math.sin(t * 18) : 0,
      strong ? 0.22 + 0.1 * Math.sin(t * 8) : 0,
    );
    if (playing(ctx.phase) && dt > 0 && !l.gone && (l.step -= dt) < 0) {
      if (fast) {
        l.step = 0.045;
        ctx.fx.burst(at(x - b.vx * 0.05, y + 0.3 + (i % 3) * 0.3, z - b.vz * 0.05), {
          count: 2,
          speed: 0.6,
          up: 0.6,
          size: 0.15,
          life: 0.35,
          gravity: 0,
          colors: [this.tone(i), 0xffffff],
        });
      } else if (strong || b.power === 'speed') {
        l.step = 0.11;
        ctx.fx.burst(at(x, y + 0.3, z), {
          count: 1,
          speed: 0.8,
          up: 1.6,
          size: 0.13,
          life: 0.45,
          gravity: 0,
          spread: 0.4,
          colors: [TONES[b.power!], 0xffffff],
        });
      } else if (v > 3 && (st === 'free' || st === 'carry')) {
        l.step = 0.2;
        ctx.fx.burst(at(x - b.vx * 0.07, y + 0.08, z - b.vz * 0.07), {
          count: 1,
          speed: 0.5,
          up: 0.8,
          size: 0.1,
          life: 0.35,
          gravity: 0.5,
          colors: DUST,
        });
      }
    }
    this.kit(i, l, b, st, jab, dt);
    this.labels(i, l, b, st, x, y, z, dt);
    this.floor(i, l, b, st, q, x, z);
  }
  /** Gloves, belt and folding chair, all placed in body space. */
  private kit(i: number, l: Look, b: Body, st: St, jab: number, dt: number) {
    const body = l.f.body,
      k = 1 - Math.exp(-24 * dt),
      chair = b.power === 'chair' && !l.gone,
      a = l.g;
    body.updateWorldMatrix(true, false);
    for (let h = 0; h < 2; h++) {
      const s = h ? 1 : -1,
        p = l.hands[h]!.position,
        o = h * 4;
      let x = p.x * 1.08,
        y = p.y,
        z = p.z + 0.04,
        r = p.y > 0.95 ? -1.4 : 0;
      if (st === 'reach') {
        x = 0.34 * s;
        y = 0.82;
        z = 0.8;
      } else if (st === 'carry') {
        x = 0.4 * s;
        y = 1.42;
        z = 0;
        r = -1.5;
      } else if (st === 'leap') {
        x = 0.98 * s;
        y = 1.08;
        z = 0.12;
        r = -0.9;
      } else if (st === 'rope') {
        x = 0.82 * s;
        y = 0.85;
        z = -0.22;
      } else if (st === 'down') {
        x = 0.74 * s;
        y = 0.85;
        z = -0.08;
      }
      a[o]! += (x - a[o]!) * k;
      a[o + 1]! += (y - a[o + 1]!) * k;
      a[o + 2]! += (z - a[o + 2]!) * k;
      a[o + 3]! += (r - a[o + 3]!) * k;
      const j = h === l.hand ? jab : 0;
      O.position.set(lerp(a[o]!, 0.08 * s, j), lerp(a[o + 1]!, 0.8, j), a[o + 2]! + j * (l.big ? 1.15 : 0.85));
      O.rotation.set(a[o + 3]! * (1 - j), 0, 0);
      O.scale.setScalar(1 + j * (l.big ? 0.95 : 0.5));
      O.updateMatrix();
      this.gloves.setMatrixAt(i * 2 + h, M.multiplyMatrices(body.matrixWorld, O.matrix));
      if (h) {
        O.rotation.set(j ? -2 + j * 2.4 : -1.9, 0, 0);
        O.scale.setScalar(chair || (l.chair && l.jab > 0) ? 1 : 0);
        O.updateMatrix();
        this.chairs.setMatrixAt(i, M.multiplyMatrices(body.matrixWorld, O.matrix));
      }
    }
    O.position.set(0, 0.42, 0);
    O.rotation.set(0, 0, 0);
    O.scale.setScalar(1);
    O.updateMatrix();
    this.belts.setMatrixAt(i, M.multiplyMatrices(body.matrixWorld, O.matrix));
  }
  private labels(i: number, l: Look, b: Body, st: St, x: number, y: number, z: number, dt: number) {
    const seated = l.gone > 0,
      high = seated
        ? 2.05 * S
        : st === 'held'
          ? 1.75
          : st === 'down' || st === 'thrown' || (st === 'outside' && b.t > b.dur * 0.6)
            ? 1.75
            : 2.55 * (l.size / S),
      s = seated ? 0.78 : 1;
    l.tag.position.set(x, y + high + (seated ? 0 : 0.42), z);
    l.tag.scale.set(l.tagW * s, l.tagH * s, 1);
    const life = clamp(b.life, 0, T.life),
      low = life <= T.low,
      show = !seated && !this.ended ? 1 : 0,
      pulse = low ? 1 + 0.12 * Math.sin(this.t * 11) : 1;
    l.bar = l.bar > life ? Math.max(life, l.bar - dt * 45) : life;
    const k = i * 4,
      f = life / T.life,
      g = l.bar / T.life;
    this.quad(k, x, y + high, z, 0, (BAR + 0.14) * pulse * show, 0.33 * pulse * show);
    this.quad(k + 1, x, y + high, z, (g - 1) * BAR * 0.5 * pulse, BAR * g * pulse * show, 0.19 * pulse * show);
    this.quad(k + 2, x, y + high, z, (f - 1) * BAR * 0.5 * pulse, BAR * f * pulse * show, 0.19 * pulse * show);
    this.quad(k + 3, x, y + high, z, (T.low / T.life - 0.5) * BAR * pulse, 0.05 * show, 0.19 * pulse * show);
    this.bars.setColorAt(k + 2, Q.set(low ? 0xf03a3a : life <= 60 ? BUTTER : 0x35c75a));
    l.popT += dt;
    l.pop.visible = l.popT < 1;
    if (l.pop.visible) {
      const q = 0.62 * easeOutBack(clamp(l.popT * 6, 0, 1));
      l.pop.position.set(x, y + high + 1 + l.popT * 0.7, z);
      l.pop.scale.set((l.pop.material.userData.w as number) * q, q, 1);
    }
  }
  /** One strip of a life bar, turned to the camera and shifted sideways by `dx`. */
  private quad(k: number, x: number, y: number, z: number, dx: number, w: number, h: number) {
    const c = this.ctx.camera.quaternion;
    V.set(dx, 0, 0).applyQuaternion(c);
    O.position.set(x + V.x, y + V.y, z + V.z);
    O.quaternion.copy(c);
    O.scale.set(Math.max(0, w), h, 1);
    O.updateMatrix();
    this.bars.setMatrixAt(k, O.matrix);
  }
  private floor(i: number, l: Look, b: Body, st: St, q: number, x: number, z: number) {
    const here = !l.gone && st !== 'held',
      y = ground(x, z),
      aim = (st === 'perch' || st === 'leap') && !this.ended,
      air = st === 'thrown',
      carry = st === 'carry',
      len = carry ? 1.7 : 1,
      gy = ground(b.tx, b.tz) + 0.03,
      R = T.leapHit;
    this.put(this.rings, i, x, y + 0.022, z, here ? (l.size / S) * 0.95 : 0);
    this.put(
      this.arrows,
      i,
      x + b.hx * 1.02,
      y + 0.024,
      z + b.hz * 1.02,
      here && !this.ended && (st === 'free' || st === 'reach' || carry) ? len : 0,
      Math.atan2(-b.hx, -b.hz),
    );
    this.put(
      this.marks,
      i,
      b.tx,
      gy,
      b.tz,
      aim ? R * (st === 'perch' ? 1 + Math.sin(this.t * 8) * 0.04 : 1) : air ? 0.75 : 0,
    );
    this.put(
      this.discs,
      i,
      b.tx,
      gy - 0.004,
      b.tz,
      st === 'leap' && aim
        ? R * (0.25 + 0.75 * q)
        : st === 'perch' && aim
          ? R * (0.35 + 0.1 * Math.sin(this.t * 8))
          : air
            ? 0.7 * q
            : 0,
    );
  }
  /** Slowly follows the last two, and closes in on the winner. */
  private film(dt: number) {
    const { ctx, sim } = this,
      cam = ctx.camera,
      play = ctx.phase === 'play',
      t = this.t;
    let x = 0,
      z = 0,
      zoom = play ? 0 : -0.6 + Math.sin(t * 0.5) * 0.35;
    if (this.ended) {
      if (this.champ >= 0) {
        const l = this.looks[this.champ]!;
        x = l.x * 0.6;
        z = l.z * 0.6 - 1.3;
      }
      zoom = 6;
    } else if (play && sim.alive === 2) {
      let k = 0;
      for (const b of sim.p)
        if (b.st !== 'gone') {
          x += b.x * 0.16;
          z += b.z * 0.12;
          k++;
        }
      if (k) zoom = 1.6;
    }
    this.cx = damp(this.cx, x, 2, dt);
    this.cz = damp(this.cz, z, 2, dt);
    this.zoom = damp(this.zoom, zoom, this.ended ? 2 : 1.8, dt);
    const d = T.camDist - this.zoom,
      drift = play || this.ended ? 0 : Math.sin(t * 0.4) * 0.5;
    cam.position.set(this.cx + drift, Math.sin(PITCH) * d, this.cz + LOOK_Z + Math.cos(PITCH) * d);
    cam.lookAt(this.cx, 0, this.cz + LOOK_Z);
  }
}
const playing = (p: GameContext['phase']) => p === 'play' || p === 'over';
