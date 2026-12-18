import RAPIER from "@dimforge/rapier3d-compat";
import { randomInt } from "node:crypto";
import { Quaternion } from "three";
import { dieDef, upIndex, type PhysicalDie } from "@/lib/dice/defs";
import { POS_SCALE, ROT_SCALE, TABLE, TICK_RATE, type Impact } from "@/lib/dice/roll";

/**
 * Simulação física oficial das rolagens. Roda só no servidor: o navegador apenas reproduz
 * a trajetória gravada, então todos veem exatamente a mesma animação e ninguém consegue
 * interferir no resultado pela física local.
 */

const STEPS_PER_SECOND = 120;
const STEPS_PER_TICK = STEPS_PER_SECOND / TICK_RATE;
const MAX_SECONDS = 9;
const GRAVITY = -34;
const COCKED_LIMIT = 0.985;

type Random = () => number;
/** Aleatoriedade criptográfica, também para os parâmetros do lançamento. */
export const secureRandom: Random = () => randomInt(0, 2 ** 30) / 2 ** 30;

let ready: Promise<void> | null = null;
async function physics(): Promise<typeof RAPIER> {
  if (!ready) {
    const warn = console.warn;
    console.warn = () => {}; // o wasm-bindgen avisa sobre a forma de inicialização; não é um problema
    ready = RAPIER.init().finally(() => {
      console.warn = warn;
    });
  }
  await ready;
  return RAPIER;
}

export type SimulatedDie = { type: PhysicalDie; up: number; alignment: number; frames: number[] };
export type Simulation = { ticks: number; dice: SimulatedDie[]; impacts: Impact[] };

function randomQuaternion(rand: Random): Quaternion {
  const [u1, u2, u3] = [rand(), rand(), rand()];
  const a = Math.sqrt(1 - u1);
  const b = Math.sqrt(u1);
  return new Quaternion(a * Math.sin(2 * Math.PI * u2), a * Math.cos(2 * Math.PI * u2), b * Math.sin(2 * Math.PI * u3), b * Math.cos(2 * Math.PI * u3));
}

function simulateOnce(R: typeof RAPIER, types: PhysicalDie[], rand: Random): Simulation {
  const world = new R.World({ x: 0, y: GRAVITY, z: 0 });
  world.timestep = 1 / STEPS_PER_SECOND;
  const W = TABLE.width / 2;
  const D = TABLE.depth / 2;
  const kindOf = new Map<number, Impact["kind"] | number>();

  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  const floor = world.createCollider(R.ColliderDesc.cuboid(W + 1, 0.5, D + 1).setTranslation(0, -0.5, 0).setFriction(0.6).setRestitution(0.3), fixed);
  kindOf.set(floor.handle, "table");
  const walls = [
    R.ColliderDesc.cuboid(0.5, 6, D + 1).setTranslation(W + 0.5, 6, 0),
    R.ColliderDesc.cuboid(0.5, 6, D + 1).setTranslation(-W - 0.5, 6, 0),
    R.ColliderDesc.cuboid(W + 1, 6, 0.5).setTranslation(0, 6, D + 0.5),
    R.ColliderDesc.cuboid(W + 1, 6, 0.5).setTranslation(0, 6, -D - 0.5),
    R.ColliderDesc.cuboid(W + 1, 0.5, D + 1).setTranslation(0, 12.5, 0),
  ];
  for (const w of walls) kindOf.set(world.createCollider(w.setFriction(0.3).setRestitution(0.45), fixed).handle, "wall");

  // Lançamento a partir da borda da frente, em direção ao fundo da mesa.
  const perRow = Math.min(types.length, 5);
  const cx = (rand() - 0.5) * 8;
  const target = { x: (rand() - 0.5) * 8, z: -2.8 + rand() * 3.6 };
  const bodies = types.map((type, i) => {
    const def = dieDef(type);
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const x = cx * (1 - Math.min(types.length, 10) / 14) + (col - (perRow - 1) / 2) * 1.35 + (rand() - 0.5) * 0.3;
    const z = D - 1.6 - row * 1.35;
    const y = 2.2 + rand() * 1.0 + row * 0.25;
    // Muitos dados se espalham mais, como uma mão cheia.
    const spread = Math.min(types.length - 1, 12) * 0.35;
    const dir = { x: target.x + (col - (perRow - 1) / 2) * spread * 0.6 - x, z: target.z + row * spread * 0.4 - z };
    const len = Math.hypot(dir.x, dir.z);
    const speed = 10 + rand() * 6;
    const spin = 14 + rand() * 16;
    const axis = randomQuaternion(rand);
    const q = randomQuaternion(rand);
    const body = world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setLinvel((dir.x / len) * speed + (rand() - 0.5) * 1.5, -1.5 + rand() * 2.5, (dir.z / len) * speed + (rand() - 0.5) * 1.5)
        .setAngvel({ x: axis.x * spin * 2, y: axis.y * spin * 2, z: axis.z * spin * 2 })
        .setLinearDamping(0.08)
        .setAngularDamping(0.35)
        .setCcdEnabled(true),
    );
    // Cantos levemente arredondados: rolam como dados de verdade.
    const round = def.radius * 0.06;
    const shrink = (def.radius - round * 1.4) / def.radius;
    const points = new Float32Array(def.vertices.flatMap((p) => [p.x * shrink, p.y * shrink, p.z * shrink]));
    const desc = R.ColliderDesc.roundConvexHull(points, round);
    if (!desc) throw new Error(`Falha ao criar o colisor do ${type}.`);
    const collider = world.createCollider(
      desc
        .setDensity(1.2)
        .setFriction(0.45)
        .setRestitution(0.35)
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(40),
      body,
    );
    kindOf.set(collider.handle, i);
    return body;
  });

  const events = new R.EventQueue(true);
  const frames: number[][] = types.map(() => []);
  const pending: (number[] | null)[] = types.map(() => null);
  const last: (number[] | null)[] = types.map(() => null);
  const still = types.map(() => 0);
  const lastImpact = new Map<string, number>();
  const impacts: Impact[] = [];
  let tick = 0;
  let nudges = 0;
  const maxSteps = MAX_SECONDS * STEPS_PER_SECOND;

  const record = (final: boolean) => {
    bodies.forEach((b, i) => {
      const p = b.translation();
      const r = b.rotation();
      const pose = [Math.round(p.x * POS_SCALE), Math.round(p.y * POS_SCALE), Math.round(p.z * POS_SCALE), Math.round(r.x * ROT_SCALE), Math.round(r.y * ROT_SCALE), Math.round(r.z * ROT_SCALE), Math.round(r.w * ROT_SCALE)];
      const prev = last[i];
      const same = prev && pose.every((n, k) => Math.abs(n - prev[k]) <= 1);
      if (same && !final) {
        pending[i] = [tick, ...pose]; // parado: só grava se voltar a se mexer
        return;
      }
      if (pending[i]) frames[i].push(...pending[i]!);
      pending[i] = null;
      frames[i].push(tick, ...pose);
      last[i] = pose;
    });
  };

  record(false);
  for (let step = 1; step <= maxSteps; step++) {
    world.step(events);
    events.drainContactForceEvents((e) => {
      const a = kindOf.get(e.collider1());
      const b = kindOf.get(e.collider2());
      const die = typeof a === "number" ? a : typeof b === "number" ? b : null;
      if (die === null) return;
      const other = die === a ? b : a;
      const kind: Impact["kind"] = typeof other === "number" ? "die" : (other ?? "table");
      const key = `${die}:${kind}`;
      const t = Math.round(step / STEPS_PER_TICK);
      if (t - (lastImpact.get(key) ?? -99) < 4) return;
      lastImpact.set(key, t);
      const strength = Math.min(1, Math.log10(e.totalForceMagnitude() / 40) / 2.2);
      if (strength > 0.04) impacts.push({ t, die, kind, strength: Math.round(strength * 100) / 100 });
    });
    bodies.forEach((b, i) => {
      const lv = b.linvel();
      const av = b.angvel();
      const moving = Math.hypot(lv.x, lv.y, lv.z) > 0.05 || Math.hypot(av.x, av.y, av.z) > 0.08;
      still[i] = moving && !b.isSleeping() ? 0 : still[i] + 1;
    });
    let settled = still.every((s) => s > 30);
    if (settled && nudges < 4) {
      // Dado apoiado em outro: um toque leve, como alguém ajeitando a mesa.
      const leaning = bodies.filter((b, i) => {
        const r = b.rotation();
        return upIndex(dieDef(types[i]), new Quaternion(r.x, r.y, r.z, r.w)).alignment < COCKED_LIMIT;
      });
      if (leaning.length) {
        nudges++;
        for (const b of leaning) {
          const m = b.mass();
          b.applyImpulse({ x: (rand() - 0.5) * m * 3, y: m * (3.5 + rand() * 2), z: (rand() - 0.5) * m * 3 }, true);
          b.applyTorqueImpulse({ x: (rand() - 0.5) * m * 0.6, y: (rand() - 0.5) * m * 0.6, z: (rand() - 0.5) * m * 0.6 }, true);
        }
        still.fill(0);
        settled = false;
      }
    }
    if (step % STEPS_PER_TICK === 0 || settled) {
      tick = Math.ceil(step / STEPS_PER_TICK);
      record(settled);
    }
    if (settled) break;
  }
  if (!still.every((s) => s > 30)) record(true);

  const dice = bodies.map((b, i) => {
    const r = b.rotation();
    const { index, alignment } = upIndex(dieDef(types[i]), new Quaternion(r.x, r.y, r.z, r.w));
    return { type: types[i], up: index, alignment, frames: frames[i] };
  });
  world.free();
  events.free();
  return { ticks: tick, dice, impacts };
}

/** Simula o lançamento; se algum dado ficar inclinado (apoiado em outro ou na borda), lança de novo. */
export async function simulateThrow(types: PhysicalDie[], rand: Random = secureRandom): Promise<Simulation> {
  const R = await physics();
  let best: Simulation | null = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const sim = simulateOnce(R, types, rand);
    const worst = Math.min(...sim.dice.map((d) => d.alignment));
    if (worst >= COCKED_LIMIT) return sim;
    if (!best || worst > Math.min(...best.dice.map((d) => d.alignment))) best = sim;
  }
  return best!;
}
