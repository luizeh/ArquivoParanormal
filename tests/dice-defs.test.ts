import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { PHYSICAL_DICE, dieDef, readDirections, symmetryRotation, upIndex } from "@/lib/dice/defs";

describe("geometria dos dados", () => {
  const expected = { d4: [4, 4], d6: [8, 6], d8: [6, 8], d10: [12, 10], d10t: [12, 10], d12: [20, 12], d20: [12, 20] } as const;

  it.each(PHYSICAL_DICE)("%s tem vértices, faces planas e rótulos únicos", (type) => {
    const d = dieDef(type);
    expect(d.vertices.length).toBe(expected[type][0]);
    expect(d.faces.length).toBe(expected[type][1]);
    expect(new Set(d.labels).size).toBe(d.labels.length);
    d.faces.forEach((f, i) => {
      for (const id of f) expect(Math.abs(d.vertices[id].clone().sub(d.centroids[i]).dot(d.normals[i]))).toBeLessThan(1e-9);
      expect(d.normals[i].dot(d.centroids[i])).toBeGreaterThan(0);
    });
  });

  it("faces opostas somam como nos dados reais", () => {
    for (const [type, sum] of [["d6", 7], ["d8", 9], ["d12", 13], ["d20", 21], ["d10", 9]] as const) {
      const d = dieDef(type);
      d.normals.forEach((n, i) => {
        const opp = d.normals.findIndex((m) => m.dot(n) < -0.999);
        expect(Number(d.labels[i]) + Number(d.labels[opp])).toBe(sum);
      });
    }
  });

  it.each(PHYSICAL_DICE)("%s tem simetria levando qualquer face a qualquer outra", (type) => {
    const d = dieDef(type);
    const dirs = readDirections(d);
    for (let from = 0; from < dirs.length; from++)
      for (let to = 0; to < dirs.length; to++) {
        const q = symmetryRotation(d, from, to);
        expect(dirs[from].clone().applyQuaternion(q).distanceTo(dirs[to])).toBeLessThan(1e-6);
      }
  });

  it("identifica a face de cima", () => {
    const d = dieDef("d20");
    const target = 7;
    const q = new Quaternion().setFromUnitVectors(d.normals[target], new Vector3(0, 1, 0));
    expect(upIndex(d, q)).toMatchObject({ index: target });
    expect(upIndex(d, q).alignment).toBeCloseTo(1);
  });
});
