import * as THREE from 'three';
import type { GameContext } from '../../shared/types';
import { nameTag, type Figure } from '../../tv/kit/figure';
import { clamp, damp, dampAngle, easeOutBack, lerp } from '../../tv/kit/math';
import { addLights } from '../../tv/kit/stage';
import { blaster, buildSet, C, hearts, icon, TONES, type SetPieces } from './set';
import type { Events, Sim } from './sim';
import { GUNS, T, type Bonus, type Gun } from './tune';

const DUST = [0xffffff, 0xddd2ef],
  CHIPS = [0xee7a50, 0xffa06a, 0xd2603c],
  S = T.figure,
  PITCH = (T.camPitch * Math.PI) / 180,
  GUN_Y = 0.78;
const NAMES: Record<Gun | 'heart', string> = {
  pistol: 'Pistol',
  rapid: 'Rapid fire',
  triple: 'Triple shot',
  big: 'Big shot',
  bounce: 'Bouncy shot',
  heart: 'Full health',
};
const RATE: Record<Gun, number> = { pistol: 1, rapid: 1.35, triple: 0.85, big: 0.62, bounce: 1.15 };
interface Look {
  f: Figure;
  top: THREE.Object3D;
  gun: THREE.Mesh;
  has: Gun;
  tag: THREE.Sprite;
  life: THREE.Sprite;
  ammo: THREE.Sprite;
  pop: THREE.Sprite;
  popT: number;
  rot: number;
  dip: number;
  back: number;
  gone: number;
  step: number;
}
const O = new THREE.Object3D(),
  Q = new THREE.Color(),
  P = { x: 0, y: 0, z: 0 };
const at = (x: number, y: number, z: number) => {
  P.x = x;
  P.y = y;
  P.z = z;
  return P;
};

/** Draws the simulation. Nothing in here can change who wins. */
export class View implements Omit<Events, 'chip'> {
  private looks: Look[];
  private set: SetPieces;
  private t = 0;
  private drawn = 0;
  private stepped = 0;
  private ended = false;
  private champ = -1;
  private zoom = 0;
  private fx = 0;
  private fz = 0;
  private lastBanner = -99;
  private guns = {} as Record<Gun, THREE.BufferGeometry>;
  private lives = hearts();
  private pops = new Map<string, THREE.SpriteMaterial>();
  private jolt: number[];
  private turn: number[];
  private rings: THREE.InstancedMesh;
  private arrows: THREE.InstancedMesh;
  private domes: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  private rims: THREE.InstancedMesh;
  private marks: THREE.InstancedMesh;
  private star: THREE.Mesh;
  private items: { ball: THREE.Mesh; icon: THREE.Sprite }[];
  private icons = {} as Record<Bonus, THREE.Texture>;

  constructor(
    private ctx: GameContext,
    private sim: Sim,
  ) {
    const { scene, players } = ctx,
      n = players.length;
    scene.background = new THREE.Color(C.sky);
    const { hemi, sun } = addLights(scene, 13, { sky: 0xf6f0ff, ground: 0xa58fd8, sun: 0xfff0dc, intensity: 2.5 });
    hemi.intensity = 1.35;
    sun.position.set(-7, 15, 6);
    this.set = buildSet(scene, sim.a, sim.rocks);
    this.jolt = sim.rocks.map(() => 0);
    this.turn = sim.rocks.map((_, i) => i * 1.7);
    for (const g of Object.keys(GUNS) as Gun[]) this.guns[g] = blaster(g);
    for (const k of ['rapid', 'triple', 'big', 'bounce', 'heart', '+1'] as const) {
      const s = nameTag(k === '+1' ? k : NAMES[k], k === 'heart' ? '#FF6B84' : '#FFC83D', 1);
      s.material.userData.w = s.scale.x;
      this.pops.set(k, s.material);
    }
    const toy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
    this.looks = players.map((p, i) => {
      const f = ctx.figure(p),
        b = sim.p[i]!,
        rot = Math.atan2(b.hx, b.hz);
      f.group.scale.setScalar(S);
      f.group.position.set(b.x, 0, b.z);
      f.group.rotation.y = rot;
      const gun = new THREE.Mesh(this.guns.pistol, toy);
      gun.scale.setScalar(1.25);
      gun.position.set(0.47, 0.66, 0.36);
      gun.castShadow = true;
      f.body.add(gun);
      const sprite = (m: THREE.SpriteMaterialParameters, order: number) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, ...m }));
        s.renderOrder = order;
        scene.add(s);
        return s;
      };
      const tag = nameTag(p.name, p.css, 0.54);
      scene.add(tag);
      const life = sprite({ map: this.lives[T.life]! }, 21),
        ammo = sprite({ color: C.butter }, 21),
        pop = sprite({}, 24);
      life.scale.set(1.16, 0.42, 1);
      pop.material = this.pops.get('+1')!;
      pop.visible = false;
      const top = f.body.children.find(o => o instanceof THREE.Group)!;
      top.rotation.order = 'YXZ';
      ctx.hud.chip(p.id, { value: '0' });
      return {
        f,
        top,
        gun,
        has: 'pistol' as Gun,
        tag,
        life,
        ammo,
        pop,
        popT: 9,
        rot,
        dip: 0,
        back: 0,
        gone: 0,
        step: 0,
      };
    });
    const flat = (g: THREE.BufferGeometry) => {
        g.rotateX(-Math.PI / 2);
        return g;
      },
      many = (g: THREE.BufferGeometry, m: THREE.Material, count: number, order = 0) => {
        const q = new THREE.InstancedMesh(g, m, count);
        q.frustumCulled = false;
        q.renderOrder = order;
        scene.add(q);
        return q;
      },
      see = (o: THREE.MeshBasicMaterialParameters = {}) =>
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...o });
    this.rings = many(flat(new THREE.RingGeometry(0.72, 0.9, 40)), see({ opacity: 0.9 }), n, 1);
    const tri = new THREE.Shape([new THREE.Vector2(-0.24, 0), new THREE.Vector2(0.24, 0), new THREE.Vector2(0, 0.42)]);
    this.arrows = many(flat(new THREE.ShapeGeometry(tri)), see({ side: THREE.DoubleSide }), n, 1);
    this.domes = many(new THREE.SphereGeometry(1, 28, 20), see({ opacity: 0.46 }), n, 8);
    players.forEach((p, i) => {
      this.rings.setColorAt(i, Q.set(p.color));
      this.arrows.setColorAt(i, Q.set(p.color));
      this.domes.setColorAt(i, Q.set(p.color).lerp(new THREE.Color(0xffffff), 0.2));
    });
    const ball = new THREE.SphereGeometry(1, 14, 10);
    this.balls = many(ball, new THREE.MeshStandardMaterial({ roughness: 0.35 }), sim.shots.length, 3);
    this.rims = many(ball, new THREE.MeshBasicMaterial({ color: C.ink, side: THREE.BackSide }), sim.shots.length, 2);
    this.balls.setColorAt(0, Q.set(0xffffff));
    this.balls.castShadow = true;
    this.marks = many(flat(new THREE.RingGeometry(0.8, 1, 36)), see(), sim.items.length + sim.rocks.length, 1);
    this.marks.setColorAt(0, Q);
    const pts = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 0.16 : 0.34,
        a = i * 0.6283;
      return new THREE.Vector2(Math.sin(a) * r, Math.cos(a) * r);
    });
    this.star = new THREE.Mesh(
      new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
        depth: 0.1,
        bevelEnabled: true,
        bevelSize: 0.03,
        bevelThickness: 0.03,
        bevelSegments: 2,
      }),
      new THREE.MeshStandardMaterial({ color: C.butter, emissive: 0x8a4a00, emissiveIntensity: 0.6, roughness: 0.3 }),
    );
    this.star.visible = false;
    scene.add(this.star);
    for (const k of Object.keys(TONES) as Bonus[]) this.icons[k] = icon(k);
    this.items = sim.items.map(() => {
      const b = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 24, 16),
        new THREE.MeshStandardMaterial({ roughness: 0.25 }),
      );
      b.castShadow = true;
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.icons.heart, transparent: true, depthTest: false }),
      );
      s.renderOrder = 12;
      s.scale.setScalar(0.98);
      scene.add(b, s);
      return { ball: b, icon: s };
    });
    ctx.hud.timer(T.time);
  }
  private id(i: number) {
    return this.ctx.players[i]!.id;
  }
  private pos(i: number, y: number) {
    const b = this.sim.p[i]!;
    return at(b.x, y, b.z);
  }
  private pop(i: number, what: string) {
    const l = this.looks[i]!;
    l.pop.material = this.pops.get(what)!;
    l.popT = 0;
  }
  private chip(i: number) {
    this.ctx.hud.chip(this.id(i), {
      value: String(this.sim.p[i]!.kills),
      lead: this.sim.lead === i,
      dim: this.sim.p[i]!.out > 0,
    });
  }

  /* ---- what happened ---- */
  shoot(i: number, gun: Gun) {
    const { ctx } = this,
      b = this.sim.p[i]!,
      l = this.looks[i]!;
    l.back = gun === 'big' ? 0.3 : gun === 'rapid' ? 0.1 : 0.18;
    if (gun !== 'rapid') l.f.squash(gun === 'big' ? 0.3 : 0.12);
    ctx.fx.burst(at(b.x + b.hx * 0.95, GUN_Y, b.z + b.hz * 0.95), {
      count: gun === 'big' ? 7 : 3,
      speed: 1.6,
      up: 0.7,
      size: gun === 'big' ? 0.17 : 0.1,
      life: 0.2,
      gravity: 0,
      colors: [0xffffff, 0xffe27a],
    });
    ctx.sfx('shoot', { volume: gun === 'big' ? 0.6 : 0.36, rate: RATE[gun] * (0.96 + (i % 4) * 0.03) });
  }
  hit(i: number, by: number, dmg: number) {
    const { ctx } = this,
      l = this.looks[i]!;
    l.f.squash(0.2 + dmg * 0.13);
    l.f.setMood('ouch', 0.5);
    ctx.fx.burst(this.pos(i, 1), {
      count: 5 + dmg * 3,
      speed: 3.6,
      up: 2.6,
      size: 0.12,
      life: 0.35,
      colors: [0xffffff, ctx.players[by]!.color],
    });
    ctx.sfx('hit', { volume: 0.6, rate: 1.15 - dmg * 0.08 });
    ctx.tell(this.id(i), { buzz: 60 });
  }
  down(i: number, by: number) {
    const { ctx } = this,
      l = this.looks[i]!,
      p = ctx.players[i]!;
    l.gone = 1e-3;
    l.f.setMood('dizzy', 1);
    ctx.fx.burst(this.pos(i, 0.9), {
      count: 34,
      speed: 5,
      up: 6,
      size: 0.17,
      life: 0.85,
      gravity: 12,
      floor: 0.06,
      colors: [p.color, 0xffffff],
    });
    ctx.fx.ring(this.pos(i, 0), p.color, 2.6, 0.45);
    ctx.fx.shake(0.2);
    ctx.sfx('stun', { volume: 0.7 });
    ctx.sfx('bump_hard', { volume: 0.7 });
    this.pop(by, '+1');
    this.looks[by]!.f.setMood('cheer', 0.9);
    ctx.sfx('points_tick', { volume: 0.7 });
    ctx.tell(this.id(i), { mood: 'out', note: 'Back soon', buzz: 200 });
    ctx.tell(this.id(by), { buzz: 40 });
  }
  block(i: number) {
    this.ctx.fx.ring(this.pos(i, 0.6), 0xffffff, 1.5, 0.25);
    this.ctx.sfx('bump_soft', { volume: 0.45, rate: 1.5 });
  }
  back(i: number) {
    const { ctx } = this,
      l = this.looks[i]!;
    l.gone = 0;
    l.dip = 1;
    l.f.setMood('happy');
    l.rot = Math.atan2(this.sim.p[i]!.hx, this.sim.p[i]!.hz);
    ctx.fx.ring(this.pos(i, 0), ctx.players[i]!.color, 2);
    ctx.sfx('respawn', { volume: 0.5 });
    ctx.tell(this.id(i), { mood: 'play', note: '' });
  }
  hop(x: number, z: number) {
    this.ctx.fx.burst(at(x, GUN_Y, z), {
      count: 4,
      speed: 2,
      up: 1.5,
      size: 0.09,
      life: 0.25,
      colors: [0xff7ac6, 0xffffff],
    });
    this.ctx.sfx('bump_soft', { volume: 0.25, rate: 1.7 });
  }
  fizz(x: number, z: number, by: number) {
    this.ctx.fx.burst(at(x, GUN_Y, z), {
      count: 3,
      speed: 1.2,
      up: 1,
      size: 0.09,
      life: 0.25,
      colors: [0xffffff, this.ctx.players[by]!.color],
    });
  }
  chipped(k: number, x: number, z: number) {
    const o = this.sim.rocks[k]!;
    this.jolt[k] = 1;
    this.ctx.fx.burst(at(x, GUN_Y, z), {
      count: 5,
      speed: 2.4,
      up: 2,
      size: 0.11,
      life: 0.4,
      colors: o.fixed ? [0x9d87dc, 0x5f4aa6] : CHIPS,
    });
    this.ctx.sfx('bump_soft', { volume: 0.28, rate: 0.9 });
  }
  smash(k: number) {
    const { ctx } = this,
      o = this.sim.rocks[k]!;
    ctx.fx.burst(at(o.x, 0.8, o.z), {
      count: 36,
      speed: 4.8,
      up: 5,
      size: 0.26 * o.r,
      life: 0.9,
      gravity: 13,
      floor: 0.08,
      colors: CHIPS,
    });
    ctx.fx.shake(0.16);
    ctx.sfx('rock_break', { volume: 0.8 });
  }
  land(k: number) {
    const o = this.sim.rocks[k]!;
    this.jolt[k] = 1.6;
    this.ctx.fx.burst(at(o.x, 0.15, o.z), { count: 14, speed: 3.4, up: 1.2, size: 0.14, life: 0.4, colors: DUST });
    this.ctx.sfx('bump_hard', { volume: 0.4, rate: 0.7 });
  }
  bonus(_: number, first: boolean) {
    if (first && this.ctx.time - this.lastBanner > 1) {
      this.lastBanner = this.ctx.time;
      this.ctx.hud.banner('Bonus drop!', 1400);
      this.ctx.sfx('boost', { volume: 0.6 });
    }
  }
  take(i: number, kind: Bonus) {
    const { ctx } = this;
    this.pop(i, kind);
    this.looks[i]!.f.squash(-0.4);
    this.looks[i]!.f.setMood('cheer', 0.7);
    ctx.fx.burst(this.pos(i, 1), {
      count: 16,
      speed: 3,
      up: 3.6,
      size: 0.12,
      life: 0.5,
      colors: [TONES[kind]!, 0xffffff],
    });
    ctx.sfx('pickup', { volume: 0.8 });
    ctx.tell(this.id(i), kind === 'heart' ? { buzz: 40 } : { note: NAMES[kind], buzz: 40 });
  }
  empty(i: number) {
    this.ctx.tell(this.id(i), { note: '' });
  }
  lead(i: number) {
    const { ctx } = this;
    if (ctx.time - this.lastBanner < T.bannerGap || this.sim.left < T.last + 2) return;
    this.lastBanner = ctx.time;
    const p = ctx.players[i]!;
    ctx.hud.banner(`${p.name} leads`, 1200, p.seat);
    ctx.sfx('crowd_ooh', { volume: 0.3 });
  }
  second(left: number) {
    const { ctx } = this;
    ctx.hud.timer(left);
    if (left === T.last) {
      ctx.say('v_ten');
      for (const l of this.looks) l.f.setMood('focus');
    }
    if (left <= T.last && left > 0) ctx.sfx('count_tick', { volume: 0.5, rate: 1 + (T.last - left) * 0.05 });
  }
  extra() {
    const { ctx } = this;
    ctx.hud.timer(null);
    ctx.hud.banner('Next knockout wins!', 2200);
    ctx.sfx('crowd_ooh', { volume: 0.7 });
  }
  end() {
    const { ctx, sim } = this,
      top = sim.order()[0]!;
    this.ended = true;
    ctx.hud.timer(null);
    this.champ = top.length === 1 ? top[0]! : -1;
    sim.p.forEach((b, i) => {
      const won = top.includes(i),
        l = this.looks[i]!;
      this.chip(i);
      l.f.setMood(won ? 'cheer' : i % 2 ? 'happy' : 'ouch');
      l.f.arms(won);
      l.f.squash(0.4);
      if (won) l.gone = 0;
      ctx.tell(
        this.id(i),
        won
          ? { mood: 'win', note: 'Round won!', buzz: 200 }
          : { mood: 'play', note: `${b.kills} knockout${b.kills === 1 ? '' : 's'}` },
      );
    });
    for (const i of top) ctx.fx.confetti(this.pos(i, 2), 90);
    ctx.sfx('crowd_cheer', { volume: 0.8 });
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
    if (this.sim.over) return;
    for (let i = 0; i < this.looks.length; i++) this.chip(i);
  }

  frame(dt: number) {
    const { ctx, sim, set } = this;
    this.t += dt;
    const t = this.t,
      playing = ctx.phase === 'play' || ctx.phase === 'over';
    this.drawn += dt;
    if (this.drawn < this.stepped) this.drawn = this.stepped;
    else if (this.drawn > this.stepped + 1 / 60) this.drawn = this.stepped + 1 / 60;
    const mix = playing ? clamp((this.drawn - this.stepped) * 60, 0, 1) : 1;
    set.move(t);
    const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, s: number, ry = 0) => {
      O.position.set(x, y, z);
      O.rotation.set(0, ry, 0);
      O.scale.setScalar(s);
      O.updateMatrix();
      m.setMatrixAt(i, O.matrix);
    };
    this.star.visible = false;
    for (let i = 0; i < this.looks.length; i++) {
      const l = this.looks[i]!,
        b = sim.p[i]!,
        g = l.f.group,
        body = l.f.body,
        x = lerp(b.px, b.x, mix),
        z = lerp(b.pz, b.z, mix),
        v = Math.hypot(b.vx, b.vz),
        won = this.ended && i === this.champ,
        here = b.out <= 0 || (this.ended && !l.gone);
      let y = 0;
      if (l.dip > 0) {
        l.dip = Math.max(0, l.dip - dt * 3);
        y = l.dip * l.dip * 3.4;
        if (!l.dip) l.f.squash(0.6);
      }
      if (l.gone) {
        l.gone += dt;
        g.visible = l.gone < 0.16;
        g.scale.setScalar(S * (1 + l.gone * 2));
      } else {
        g.visible = true;
        g.scale.setScalar(S);
      }
      l.rot = dampAngle(l.rot, this.ended ? 0 : Math.atan2(b.hx, b.hz), this.ended ? 6 : 24, dt);
      g.rotation.y = l.rot;
      l.top.rotation.y = -l.rot;
      l.top.rotation.x = -0.62; // the seat shape always faces the sofa
      if (won) y = Math.abs(Math.sin(t * 7)) * 0.7;
      g.position.set(x, y, z);
      l.f.walk(here ? v / T.run : 0);
      body.rotation.x = damp(body.rotation.x, (v / T.run) * 0.14, 14, dt);
      if (v > 3 && playing && here && (l.step -= dt) < 0) {
        l.step = 0.2;
        ctx.fx.burst(at(x - b.vx * 0.07, 0.08, z - b.vz * 0.07), {
          count: 1,
          speed: 0.5,
          up: 0.8,
          size: 0.1,
          life: 0.35,
          gravity: 0.5,
          colors: DUST,
        });
      }
      if (l.has !== b.gun) {
        l.has = b.gun;
        l.gun.geometry = this.guns[b.gun];
      }
      l.back = damp(l.back, 0, 16, dt);
      l.gun.position.z = 0.36 - l.back;
      l.gun.rotation.x = -l.back * 1.6;
      l.gun.visible = !this.ended;
      l.tag.visible = here;
      l.tag.position.set(x, y + 3.12, z);
      l.life.visible = here && !this.ended;
      l.life.position.set(x, y + 2.56, z);
      (l.life.material as THREE.SpriteMaterial).map = this.lives[clamp(b.hp, 0, T.life)]!;
      const left = b.gun === 'pistol' ? 0 : Math.min(b.ammo / GUNS[b.gun].ammo, b.gunT / T.gunTime);
      l.ammo.visible = here && left > 0 && !this.ended;
      l.ammo.position.set(x, y + 2.26, z);
      l.ammo.scale.set(1.1 * left + 0.02, 0.11, 1);
      l.popT += dt;
      l.pop.visible = l.popT < 1.1;
      if (l.pop.visible) {
        const s = 0.62 * easeOutBack(clamp(l.popT * 6, 0, 1));
        l.pop.position.set(x, y + 3.72 + l.popT * 0.7, z);
        l.pop.scale.set(l.pop.material.userData.w * s, s, 1);
      }
      const on = here ? 1 : 0;
      put(this.rings, i, x, 0.022, z, on * 0.95);
      put(this.arrows, i, x + b.hx * 1.02, 0.024, z + b.hz * 1.02, on && !this.ended ? 1 : 0, Math.atan2(-b.hx, -b.hz));
      const sh = b.shield > 0 && here && !this.ended ? 1.28 + Math.sin(t * 14) * 0.05 : 0;
      put(this.domes, i, x, y + 0.95, z, b.shield < 0.4 && Math.sin(t * 40) < 0 ? 0 : sh);
      if (i === sim.lead && here && b.kills > 1 && !this.ended) {
        this.star.visible = true;
        this.star.position.set(x + 0.86, y + 2.52, z);
        this.star.rotation.y = t * 2.4;
      }
    }
    let k = 0;
    for (const o of sim.items) {
      const m = this.items[o.i]!,
        on = o.on,
        fall = Math.max(0, o.fall),
        y = 0.78 + fall * fall * 11 + (fall ? 0 : Math.sin(t * 3.4 + o.i) * 0.1),
        blink = o.on && !fall && o.left < 3 && Math.sin(t * 16) < -0.2;
      m.ball.visible = m.icon.visible = on && !blink;
      if (on) {
        m.ball.position.set(o.x, y, o.z);
        m.icon.position.set(o.x, y, o.z);
        (m.ball.material as THREE.MeshStandardMaterial).color.set(TONES[o.kind]!);
        (m.icon.material as THREE.SpriteMaterial).map = this.icons[o.kind];
      }
      this.marks.setColorAt(k, Q.set(C.butter));
      put(this.marks, k++, o.x, 0.02, o.z, on ? (fall ? 0.6 + fall : 0.82 + Math.sin(t * 5) * 0.06) : 0);
    }
    sim.rocks.forEach((r, i) => {
      const m = set.rocks[i]!,
        x = lerp(r.px, r.x, mix),
        z = lerp(r.pz, r.z, mix),
        fall = Math.max(0, r.fall);
      this.jolt[i] = damp(this.jolt[i]!, 0, 9, dt);
      this.turn[i]! += dt * (r.fixed ? 0 : 0.35 + r.speed * 0.25) * (i % 2 ? 1 : -1);
      m.visible = r.gone <= 0;
      m.position.set(
        x,
        r.r * (r.fixed ? 0.62 : 0.78) + (r.fixed ? 0 : 0.22 + Math.sin(t * 1.8 + i * 2) * 0.09) + fall * fall * 14,
        z,
      );
      m.rotation.set(
        r.fixed ? 0 : Math.sin(t * 0.7 + i) * 0.18,
        this.turn[i]!,
        r.fixed ? 0 : Math.cos(t * 0.6 + i) * 0.18,
      );
      const j = this.jolt[i]!;
      m.scale.set(r.r * (1 + j * 0.07), r.r * (1 - j * 0.12), r.r * (1 + j * 0.07));
      this.marks.setColorAt(k, Q.set(C.coral));
      put(this.marks, k++, r.x, 0.02, r.z, fall ? r.r * (1 + fall * 0.4) : 0);
    });
    sim.shots.forEach((s, i) => {
      if (!s.on) {
        put(this.balls, i, 0, -99, 0, 0);
        this.rims.setMatrixAt(i, O.matrix);
        return;
      }
      const x = lerp(s.px, s.x, mix),
        z = lerp(s.pz, s.z, mix);
      O.position.set(x, GUN_Y, z);
      O.rotation.set(0, Math.atan2(s.vx, s.vz), 0);
      O.scale.set(s.r, s.r, s.r * 1.5);
      O.updateMatrix();
      this.balls.setMatrixAt(i, O.matrix);
      this.balls.setColorAt(i, Q.set(ctx.players[s.by]!.color));
      O.scale.set(s.r + 0.055, s.r + 0.055, s.r * 1.5 + 0.055);
      O.updateMatrix();
      this.rims.setMatrixAt(i, O.matrix);
    });
    for (const m of [this.rings, this.arrows, this.domes, this.balls, this.rims, this.marks]) {
      m.instanceMatrix.needsUpdate = true;
      if (m === this.balls || m === this.marks) m.instanceColor!.needsUpdate = true;
    }
    this.film(dt);
  }
  private film(dt: number) {
    const { ctx } = this,
      cam = ctx.camera,
      play = ctx.phase === 'play',
      t = this.t;
    let x = 0,
      z = 0;
    if (this.ended && this.champ >= 0) {
      const g = this.looks[this.champ]!.f.group.position;
      x = g.x * 0.55;
      z = g.z * 0.55 - 1.5;
    }
    this.fx = damp(this.fx, x, 2.2, dt);
    this.fz = damp(this.fz, z, 2.2, dt);
    this.zoom = damp(this.zoom, this.ended ? 6 : play ? 0 : -0.6 + Math.sin(t * 0.5) * 0.35, this.ended ? 2 : 2.4, dt);
    const d = T.camDist - this.zoom,
      drift = play || this.ended ? 0 : Math.sin(t * 0.4) * 0.5;
    cam.position.set(this.fx + drift, Math.sin(PITCH) * d, this.fz - 0.35 + Math.cos(PITCH) * d);
    cam.lookAt(this.fx, 0, this.fz - 0.35);
  }
}
