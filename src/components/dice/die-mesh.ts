import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshPhysicalMaterial,
  NoColorSpace,
  Vector3,
  type Texture,
} from "three";
import { PHYSICAL_DICE, dieDef, type DieDef, type PhysicalDie } from "@/lib/dice/defs";
import type { DiceStyle } from "./styles";

/** Tamanho do chanfro das arestas, em fração do raio. */
const BEVEL: Record<PhysicalDie, number> = { d4: 0.075, d6: 0.11, d8: 0.08, d10: 0.075, d10t: 0.075, d12: 0.075, d20: 0.07 };
/** Tamanho do número em relação ao raio inscrito da face. */
const NUMBER_SIZE: Record<PhysicalDie, number> = { d4: 0.5, d6: 0.6, d8: 0.66, d10: 0.78, d10t: 0.82, d12: 0.62, d20: 0.7 };

// ---------------------------------------------------------------------------
// Corpo: poliedro chanfrado com normais suaves nas arestas (aspecto de dado de resina)
// ---------------------------------------------------------------------------

function bodyGeometry(def: DieDef): BufferGeometry {
  const V = def.vertices;
  const bevel = def.radius * BEVEL[def.type];
  const pos: number[] = [];
  const nor: number[] = [];

  const tri = (a: Vector3, na: Vector3, b: Vector3, nb: Vector3, c: Vector3, nc: Vector3) => {
    const n = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    if (n.dot(a.clone().add(b).add(c)) < 0) {
      [b, c] = [c, b];
      [nb, nc] = [nc, nb];
    }
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    nor.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
  };

  // Cada face encolhe para dentro do próprio plano, deixando espaço para o chanfro.
  const inset = def.faces.map((f) =>
    f.map((id, k) => {
      const p = V[id];
      const e1 = V[f[(k + f.length - 1) % f.length]].clone().sub(p).normalize();
      const e2 = V[f[(k + 1) % f.length]].clone().sub(p).normalize();
      const bisector = e1.clone().add(e2).normalize();
      return p.clone().addScaledVector(bisector, bevel / Math.sqrt((1 - e1.dot(e2)) / 2));
    }),
  );

  def.faces.forEach((f, i) => {
    const n = def.normals[i];
    const c = inset[i].reduce((s, p) => s.add(p), new Vector3()).divideScalar(f.length);
    for (let k = 0; k < f.length; k++) tri(c, n, inset[i][k], n, inset[i][(k + 1) % f.length], n);
  });

  // Faixas das arestas: normais interpoladas entre as duas faces dão o arredondado.
  const edgeOwner = new Map<string, [number, number]>();
  def.faces.forEach((f, i) => f.forEach((id, k) => edgeOwner.set(`${id}-${f[(k + 1) % f.length]}`, [i, k])));
  def.faces.forEach((f, i) =>
    f.forEach((a, k) => {
      const b = f[(k + 1) % f.length];
      const [g, kk] = edgeOwner.get(`${b}-${a}`)!;
      if (g < i) return;
      const fa = inset[i][k];
      const fb = inset[i][(k + 1) % f.length];
      const gb = inset[g][kk];
      const ga = inset[g][(kk + 1) % def.faces[g].length];
      const nf = def.normals[i];
      const ng = def.normals[g];
      tri(fa, nf, fb, nf, gb, ng);
      tri(fa, nf, gb, ng, ga, ng);
    }),
  );

  // Cantos.
  V.forEach((p, id) => {
    const around: { point: Vector3; normal: Vector3 }[] = [];
    def.faces.forEach((f, i) => f.forEach((v, k) => v === id && around.push({ point: inset[i][k], normal: def.normals[i] })));
    const axis = p.clone().normalize();
    const center = around.reduce((s, a) => s.add(a.point), new Vector3()).divideScalar(around.length);
    const u = around[0].point.clone().sub(center).normalize();
    const w = new Vector3().crossVectors(axis, u);
    around.sort((a, b) => {
      const da = a.point.clone().sub(center);
      const db = b.point.clone().sub(center);
      return Math.atan2(da.dot(w), da.dot(u)) - Math.atan2(db.dot(w), db.dot(u));
    });
    for (let k = 0; k < around.length; k++) {
      const a = around[k];
      const b = around[(k + 1) % around.length];
      tri(center, axis, a.point, a.normal, b.point, b.normal);
    }
  });

  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------
// Números: decalques sobre as faces, recortados de um atlas de glifos
// ---------------------------------------------------------------------------

export const ALL_LABELS = [...new Set(PHYSICAL_DICE.flatMap((t) => dieDef(t).labels))];
const ATLAS_COLS = 6;
const ATLAS_CELL = 176;

export async function createNumberAtlas(): Promise<Texture> {
  const family = getComputedStyle(document.body).getPropertyValue("--font-jakarta").trim() || "system-ui, sans-serif";
  try {
    await document.fonts.load(`800 100px ${family}`);
  } catch {
    // usa a fonte de reserva
  }
  const rows = Math.ceil(ALL_LABELS.length / ATLAS_COLS);
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLS * ATLAS_CELL;
  canvas.height = rows * ATLAS_CELL;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ALL_LABELS.forEach((label, i) => {
    const cx = (i % ATLAS_COLS) * ATLAS_CELL + ATLAS_CELL / 2;
    const cy = Math.floor(i / ATLAS_COLS) * ATLAS_CELL + ATLAS_CELL / 2;
    let size = ATLAS_CELL * 0.66;
    ctx.font = `800 ${size}px ${family}`;
    const width = ctx.measureText(label).width;
    if (width > ATLAS_CELL * 0.84) {
      size *= (ATLAS_CELL * 0.84) / width;
      ctx.font = `800 ${size}px ${family}`;
    }
    const m = ctx.measureText(label);
    const height = m.actualBoundingBoxAscent;
    ctx.fillText(label, cx, cy + height / 2);
    // 6 e 9 sublinhados, como nos dados reais.
    if (label === "6" || label === "9") {
      const w = m.width * 0.62;
      ctx.fillRect(cx - w / 2, cy + height / 2 + size * 0.1, w, size * 0.075);
    }
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;
  return texture;
}

function cellUv(label: string) {
  const i = ALL_LABELS.indexOf(label);
  const rows = Math.ceil(ALL_LABELS.length / ATLAS_COLS);
  const u0 = (i % ATLAS_COLS) / ATLAS_COLS;
  const v1 = 1 - Math.floor(i / ATLAS_COLS) / rows;
  return { u0, u1: u0 + 1 / ATLAS_COLS, v0: v1 - 1 / rows, v1 };
}

function inradius(def: DieDef, i: number) {
  const f = def.faces[i];
  const c = def.centroids[i];
  let r = Infinity;
  for (let k = 0; k < f.length; k++) {
    const a = def.vertices[f[k]];
    const b = def.vertices[f[(k + 1) % f.length]];
    const ab = b.clone().sub(a);
    r = Math.min(r, c.clone().sub(a).cross(ab).length() / ab.length());
  }
  return r;
}

function numberGeometry(def: DieDef): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const lift = def.radius * 0.004;

  const quad = (center: Vector3, up: Vector3, n: Vector3, half: number, label: string) => {
    const right = new Vector3().crossVectors(up, n).normalize();
    const c = center.clone().addScaledVector(n, lift);
    const p = [
      c.clone().addScaledVector(right, -half).addScaledVector(up, -half),
      c.clone().addScaledVector(right, half).addScaledVector(up, -half),
      c.clone().addScaledVector(right, half).addScaledVector(up, half),
      c.clone().addScaledVector(right, -half).addScaledVector(up, half),
    ];
    const { u0, u1, v0, v1 } = cellUv(label);
    const t = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(p[k].x, p[k].y, p[k].z);
      nor.push(n.x, n.y, n.z);
      uv.push(t[k][0], t[k][1]);
    }
  };

  def.faces.forEach((f, i) => {
    const n = def.normals[i];
    const r = inradius(def, i);
    if (def.readBy === "vertex") {
      // d4: cada face mostra, junto de cada canto, o número daquele vértice.
      for (const id of f) {
        const toCorner = def.vertices[id].clone().sub(def.centroids[i]);
        quad(def.centroids[i].clone().addScaledVector(toCorner, 0.5), toCorner.normalize(), n, r * NUMBER_SIZE[def.type], def.labels[id]);
      }
    } else {
      quad(def.centroids[i], def.textUp[i], n, r * NUMBER_SIZE[def.type], def.labels[i]);
    }
  });

  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------------------
// Fábrica com cache de geometrias e materiais
// ---------------------------------------------------------------------------

export class DieFactory {
  private geometries = new Map<PhysicalDie, { body: BufferGeometry; numbers: BufferGeometry }>();
  private materials = new Map<string, { body: MeshPhysicalMaterial; numbers: MeshPhysicalMaterial }>();

  constructor(private atlas: Texture) {}

  private geometry(type: PhysicalDie) {
    let g = this.geometries.get(type);
    if (!g) {
      const def = dieDef(type);
      g = { body: bodyGeometry(def), numbers: numberGeometry(def) };
      this.geometries.set(type, g);
    }
    return g;
  }

  material(style: DiceStyle) {
    let m = this.materials.get(style.id);
    if (!m) {
      const b = style.body;
      const body = new MeshPhysicalMaterial({
        color: b.color,
        roughness: b.roughness,
        metalness: b.metalness ?? 0,
        clearcoat: b.clearcoat ?? 0,
        clearcoatRoughness: b.clearcoatRoughness ?? 0,
        transmission: b.transmission ?? 0,
        thickness: b.thickness ?? 0,
        ior: b.ior ?? 1.5,
        attenuationColor: new Color(b.attenuationColor ?? "#ffffff"),
        attenuationDistance: b.attenuationDistance ?? Infinity,
        sheen: b.sheen ?? 0,
        sheenColor: new Color(b.sheenColor ?? "#000000"),
        iridescence: b.iridescence ?? 0,
        // Vidro e cristal precisam de mais reflexo para não sumirem na mesa escura.
        envMapIntensity: b.transmission ? 2.6 : b.metalness ? 1.6 : 1,
        specularIntensity: b.transmission ? 1 : 0.6,
      });
      const n = style.numbers;
      const numbers = new MeshPhysicalMaterial({
        color: n.color,
        roughness: n.roughness,
        metalness: n.metalness ?? 0,
        emissive: new Color(n.color).multiplyScalar(n.emissive ?? 0),
        envMapIntensity: n.metalness ? 2.2 : 1,
        alphaMap: this.atlas,
        alphaTest: 0.5,
        alphaToCoverage: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      m = { body, numbers };
      this.materials.set(style.id, m);
    }
    return m;
  }

  /** Grupo externo segue a física; o interno ("model") recebe a rotação de simetria do resultado. */
  create(type: PhysicalDie, style: DiceStyle): { root: Group; model: Group } {
    const g = this.geometry(type);
    const m = this.material(style);
    const body = new Mesh(g.body, m.body);
    body.castShadow = true;
    body.receiveShadow = !style.body.transmission;
    const numbers = new Mesh(g.numbers, m.numbers);
    const model = new Group();
    model.add(body, numbers);
    const root = new Group();
    root.add(model);
    return { root, model };
  }

  dispose() {
    for (const g of this.geometries.values()) {
      g.body.dispose();
      g.numbers.dispose();
    }
    for (const m of this.materials.values()) {
      m.body.dispose();
      m.numbers.dispose();
    }
    this.atlas.dispose();
  }
}
