/** Estilos dos dados. Só mudam a aparência e o som; nunca o resultado. */
export type DiceStyle = {
  id: string;
  name: string;
  body: {
    color: string;
    roughness: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    transmission?: number;
    thickness?: number;
    ior?: number;
    attenuationColor?: string;
    attenuationDistance?: number;
    sheen?: number;
    sheenColor?: string;
    iridescence?: number;
  };
  numbers: { color: string; roughness: number; metalness?: number; emissive?: number };
  sound: "resin" | "metal" | "glass";
  /** Cores para o seletor. */
  swatch: [string, string];
};

export const DICE_STYLES: DiceStyle[] = [
  {
    id: "abissal",
    name: "Abissal",
    body: { color: "#0c0c10", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 },
    numbers: { color: "#e5183f", roughness: 0.45, emissive: 0.18 },
    sound: "resin",
    swatch: ["#0c0c10", "#e5183f"],
  },
  {
    id: "ritual",
    name: "Ritual",
    body: { color: "#3b1769", roughness: 0.28, clearcoat: 0.9, clearcoatRoughness: 0.15 },
    numbers: { color: "#e9bd6a", roughness: 0.28, metalness: 1 },
    sound: "resin",
    swatch: ["#3b1769", "#e9bd6a"],
  },
  {
    id: "mare",
    name: "Maré",
    body: { color: "#5b8ff5", roughness: 0.06, transmission: 0.93, thickness: 1.3, ior: 1.5, attenuationColor: "#1d3f9e", attenuationDistance: 1.4, clearcoat: 1, clearcoatRoughness: 0.05 },
    numbers: { color: "#f8fafc", roughness: 0.4 },
    sound: "glass",
    swatch: ["#3f74e6", "#f8fafc"],
  },
  {
    id: "sangue",
    name: "Sangue",
    body: { color: "#5e0d16", roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.18 },
    numbers: { color: "#f4f1ec", roughness: 0.5 },
    sound: "resin",
    swatch: ["#5e0d16", "#f4f1ec"],
  },
  {
    id: "perola",
    name: "Pérola",
    body: { color: "#efe9df", roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.2, sheen: 1, sheenColor: "#c9d3ff", iridescence: 0.35 },
    numbers: { color: "#1f1b2d", roughness: 0.5 },
    sound: "resin",
    swatch: ["#efe9df", "#1f1b2d"],
  },
  {
    id: "onix",
    name: "Ônix",
    body: { color: "#141418", roughness: 0.36, metalness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2 },
    numbers: { color: "#d4d9e1", roughness: 0.2, metalness: 1 },
    sound: "resin",
    swatch: ["#141418", "#d4d9e1"],
  },
  {
    id: "esmeralda",
    name: "Esmeralda",
    body: { color: "#13a06f", roughness: 0.1, transmission: 0.7, thickness: 1.2, ior: 1.57, attenuationColor: "#064e3b", attenuationDistance: 1.1, clearcoat: 1, clearcoatRoughness: 0.06 },
    numbers: { color: "#f2d48c", roughness: 0.3, metalness: 0.9 },
    sound: "glass",
    swatch: ["#0f7d57", "#f2d48c"],
  },
  {
    id: "cristal",
    name: "Cristal",
    body: { color: "#ffffff", roughness: 0.02, transmission: 1, thickness: 1.5, ior: 1.62, attenuationColor: "#e7defe", attenuationDistance: 3, clearcoat: 1, clearcoatRoughness: 0.02 },
    numbers: { color: "#c9b8ff", roughness: 0.3, emissive: 0.25 },
    sound: "glass",
    swatch: ["#e8e6f4", "#a78bfa"],
  },
  {
    id: "prata",
    name: "Prata",
    body: { color: "#b9bfc9", roughness: 0.26, metalness: 1 },
    numbers: { color: "#16171b", roughness: 0.6 },
    sound: "metal",
    swatch: ["#b9bfc9", "#16171b"],
  },
];

export const DEFAULT_STYLE = DICE_STYLES[0];
export const styleById = (id: string | undefined) => DICE_STYLES.find((s) => s.id === id) ?? DEFAULT_STYLE;

/** Lê "id" ou "id:#corpo:#números" (cores próprias sobre o material do modelo). */
export function resolveStyle(value: string | undefined): DiceStyle {
  const [id, body, numbers] = (value ?? "").split(":");
  const base = styleById(id);
  if (!body || !numbers) return base;
  return {
    ...base,
    id: value!,
    body: { ...base.body, color: body, ...(base.body.transmission ? { attenuationColor: body } : {}) },
    numbers: { ...base.numbers, color: numbers },
    swatch: [body, numbers],
  };
}
