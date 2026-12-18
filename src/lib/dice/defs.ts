import { Matrix4, Quaternion, Vector3 } from "three";

/**
 * Geometria e numeração dos dados, compartilhada entre o servidor (física e resultado oficial)
 * e o navegador (modelos 3D). Tudo é calculado a partir dos poliedros, sem arquivos externos.
 *
 * "d10t" é o dado das dezenas do d100 (00, 10, …, 90).
 */
export const PHYSICAL_DICE = ["d4", "d6", "d8", "d10", "d10t", "d12", "d20"] as const;
export type PhysicalDie = (typeof PHYSICAL_DICE)[number];

export type DieDef = {
  type: PhysicalDie;
  /** Leitura pela face de cima ou, no d4, pelo vértice de cima. */
  readBy: "face" | "vertex";
  vertices: Vector3[];
  /** Faces com vértices em ordem anti-horária vistas de fora. */
  faces: number[][];
  normals: Vector3[];
  centroids: Vector3[];
  /** Texto de cada face (ou de cada vértice, no d4). */
  labels: string[];
  /** Direção "para cima" do texto em cada face. */
  textUp: Vector3[];
  /** Raio circunscrito (unidades da mesa). */
  radius: number;
};

const PHI = (1 + Math.sqrt(5)) / 2;
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

function signs(base: [number, number, number]): Vector3[] {
  const out: Vector3[] = [];
  for (const sx of base[0] ? [1, -1] : [0])
    for (const sy of base[1] ? [1, -1] : [0])
      for (const sz of base[2] ? [1, -1] : [0]) out.push(v(base[0] * sx, base[1] * sy, base[2] * sz));
  return out;
}
const cyclic = (x: number, y: number, z: number) => [...signs([x, y, z]), ...signs([y, z, x]), ...signs([z, x, y])];

/** Ordena os vértices de uma face em sentido anti-horário em torno da normal. */
function sortAround(verts: Vector3[], ids: number[], normal: Vector3): number[] {
  const c = ids.reduce((s, i) => s.add(verts[i]), new Vector3()).divideScalar(ids.length);
  const u = verts[ids[0]].clone().sub(c).normalize();
  const w = new Vector3().crossVectors(normal, u);
  const angle = (i: number) => {
    const d = verts[i].clone().sub(c);
    return Math.atan2(d.dot(w), d.dot(u));
  };
  return [...ids].sort((a, b) => angle(a) - angle(b));
}

/** Para cada normal, a face são os vértices mais distantes nessa direção (poliedros convexos). */
function facesFromNormals(verts: Vector3[], normals: Vector3[]): number[][] {
  return normals.map((n0) => {
    const n = n0.clone().normalize();
    const dots = verts.map((p) => p.dot(n));
    const max = Math.max(...dots);
    const ids = dots.flatMap((d, i) => (d > max - 1e-6 ? [i] : []));
    return sortAround(verts, ids, n);
  });
}

function pentagonalTrapezohedron(): { verts: Vector3[]; faces: number[][] } {
  const h = 0.92;
  const z = (h * (1 - Math.cos(Math.PI / 5))) / (1 + Math.cos(Math.PI / 5)); // mantém as faces planas
  const verts = [v(0, h, 0), v(0, -h, 0)];
  for (let k = 0; k < 5; k++) verts.push(v(Math.cos((2 * Math.PI * k) / 5), z, Math.sin((2 * Math.PI * k) / 5)));
  for (let k = 0; k < 5; k++) verts.push(v(Math.cos((2 * Math.PI * (k + 0.5)) / 5), -z, Math.sin((2 * Math.PI * (k + 0.5)) / 5)));
  const U = (k: number) => 2 + (k % 5);
  const L = (k: number) => 7 + (k % 5);
  const quads = [
    ...Array.from({ length: 5 }, (_, k) => [0, U(k), L(k), U(k + 1)]),
    ...Array.from({ length: 5 }, (_, k) => [1, L(k), U(k + 1), L(k + 1)]),
  ];
  const faces = quads.map((ids) => {
    const c = ids.reduce((s, i) => s.add(verts[i]), new Vector3()).divideScalar(4);
    const n = new Vector3().subVectors(verts[ids[1]], verts[ids[0]]).cross(new Vector3().subVectors(verts[ids[3]], verts[ids[0]])).normalize();
    if (n.dot(c) < 0) n.negate();
    return sortAround(verts, ids, n);
  });
  return { verts, faces };
}

const centroidOf = (verts: Vector3[], ids: number[]) => ids.reduce((s, i) => s.add(verts[i]), new Vector3()).divideScalar(ids.length);

function normalOf(verts: Vector3[], ids: number[]): Vector3 {
  const n = new Vector3();
  for (let i = 0; i < ids.length; i++) {
    const a = verts[ids[i]];
    const b = verts[ids[(i + 1) % ids.length]];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n.normalize();
}

/** Numeração com faces opostas somando o mesmo valor, como nos dados reais. */
function opposingLabels(normals: Vector3[], pairs: (k: number) => [string, string]): string[] {
  const labels: string[] = new Array(normals.length).fill("");
  const order = normals
    .map((n, i) => ({ i, y: Math.round(n.y * 1000), a: Math.atan2(n.z, n.x) }))
    .sort((a, b) => b.y - a.y || a.a - b.a)
    .map((x) => x.i);
  let k = 0;
  for (const f of order) {
    if (labels[f]) continue;
    const opp = normals.reduce((best, n, i) => (n.dot(normals[f]) < normals[best].dot(normals[f]) ? i : best), 0);
    const [a, b] = pairs(k++);
    labels[f] = a;
    labels[opp] = b;
  }
  return labels;
}

const RADIUS: Record<PhysicalDie, number> = { d4: 1.06, d6: 0.88, d8: 0.96, d10: 0.94, d10t: 0.94, d12: 0.96, d20: 0.99 };

function build(type: PhysicalDie): DieDef {
  let verts: Vector3[];
  let faces: number[][];
  switch (type) {
    case "d4":
      verts = [v(1, 1, 1), v(1, -1, -1), v(-1, 1, -1), v(-1, -1, 1)];
      faces = facesFromNormals(verts, verts.map((p) => p.clone().negate()));
      break;
    case "d6":
      verts = signs([1, 1, 1]);
      faces = facesFromNormals(verts, [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)]);
      break;
    case "d8":
      verts = [v(1, 0, 0), v(-1, 0, 0), v(0, 1, 0), v(0, -1, 0), v(0, 0, 1), v(0, 0, -1)];
      faces = facesFromNormals(verts, signs([1, 1, 1]));
      break;
    case "d12": {
      verts = [...signs([1, 1, 1]), ...cyclic(0, 1 / PHI, PHI)];
      faces = facesFromNormals(verts, cyclic(0, PHI, 1));
      break;
    }
    case "d20":
      verts = cyclic(0, 1, PHI);
      faces = facesFromNormals(verts, [...signs([1, 1, 1]), ...cyclic(0, PHI, 1 / PHI)]);
      break;
    case "d10":
    case "d10t":
      ({ verts, faces } = pentagonalTrapezohedron());
      break;
  }

  const scale = RADIUS[type] / Math.max(...verts.map((p) => p.length()));
  verts = verts.map((p) => p.clone().multiplyScalar(scale));
  const normals = faces.map((f) => normalOf(verts, f));
  const centroids = faces.map((f) => centroidOf(verts, f));

  let labels: string[];
  const n = faces.length;
  if (type === "d4") labels = ["1", "2", "3", "4"];
  else if (type === "d10") labels = opposingLabels(normals, (k) => [String(2 * k + 1), String(8 - 2 * k)]);
  else if (type === "d10t") labels = opposingLabels(normals, (k) => [`${2 * k + 1}0`, `${8 - 2 * k}0`]);
  else labels = opposingLabels(normals, (k) => [String(k + 1), String(n - k)]);

  const textUp = faces.map((f, i) => {
    const c = centroids[i];
    if (type === "d10" || type === "d10t") {
      // Nos d10 o número aponta para o polo da face.
      const apex = f.reduce((best, id) => (verts[id].distanceTo(c) > verts[best].distanceTo(c) ? id : best), f[0]);
      return verts[apex].clone().sub(c).normalize();
    }
    if (f.length === 4) return verts[f[0]].clone().add(verts[f[1]]).multiplyScalar(0.5).sub(c).normalize();
    return verts[f[0]].clone().sub(c).normalize();
  });

  return { type, readBy: type === "d4" ? "vertex" : "face", vertices: verts, faces, normals, centroids, labels, textUp, radius: RADIUS[type] };
}

const cache = new Map<PhysicalDie, DieDef>();
export function dieDef(type: PhysicalDie): DieDef {
  let d = cache.get(type);
  if (!d) cache.set(type, (d = build(type)));
  return d;
}

/** Direções que definem o resultado: normais das faces, ou vértices no d4. */
export function readDirections(def: DieDef): Vector3[] {
  return def.readBy === "vertex" ? def.vertices.map((p) => p.clone().normalize()) : def.normals;
}

/** Índice da face (ou vértice) voltado para cima e o quanto está alinhado com a vertical. */
export function upIndex(def: DieDef, rotation: Quaternion): { index: number; alignment: number } {
  const dirs = readDirections(def);
  let index = 0;
  let alignment = -Infinity;
  dirs.forEach((d, i) => {
    const y = d.clone().applyQuaternion(rotation).y;
    if (y > alignment) {
      alignment = y;
      index = i;
    }
  });
  return { index, alignment };
}

/**
 * Rotação de simetria do dado que leva a face `from` para a posição da face `to`.
 * Aplicada ao modelo (não ao corpo físico), faz a face sorteada aparecer onde a física parou,
 * sem mudar a silhueta do dado nem a animação.
 */
export function symmetryRotation(def: DieDef, from: number, to: number): Quaternion {
  const dirs = readDirections(def);
  const refFor = (i: number): Vector3[] =>
    def.readBy === "vertex"
      ? def.vertices.filter((_, j) => j !== i)
      : def.faces[i].map((id) => def.vertices[id].clone().sub(def.centroids[i]));
  const frame = (n: Vector3, a: Vector3) => {
    const x = a.clone().sub(n.clone().multiplyScalar(a.dot(n))).normalize();
    const y = new Vector3().crossVectors(n, x);
    return new Matrix4().makeBasis(x, y, n);
  };
  const tol = def.radius * 1e-3;
  const source = frame(dirs[from], refFor(from)[0]);
  const inverse = source.clone().transpose();
  for (const a of refFor(to)) {
    const m = frame(dirs[to], a).multiply(inverse);
    const ok = def.vertices.every((p) => {
      const q = p.clone().applyMatrix4(m);
      return def.vertices.some((w) => w.distanceTo(q) < tol);
    });
    if (ok) return new Quaternion().setFromRotationMatrix(m);
  }
  throw new Error(`Sem simetria entre ${from} e ${to} no ${def.type}.`);
}

/** Índice da face (ou vértice) que mostra um rótulo. */
export function indexOfLabel(def: DieDef, label: string): number {
  const i = def.labels.indexOf(label);
  if (i < 0) throw new Error(`Rótulo ${label} inexistente no ${def.type}.`);
  return i;
}
