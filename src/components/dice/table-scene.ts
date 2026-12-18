import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  Shape,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  AdditiveBlending,
  type Texture,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { dieDef } from "@/lib/dice/defs";
import { FRAME_STRIDE, POS_SCALE, TABLE, TICK_RATE, type Playback } from "@/lib/dice/roll";
import { DieFactory, createNumberAtlas } from "./die-mesh";
import { DiceSound } from "./sound";
import type { DiceStyle } from "./styles";

const RIM = 0.85;
const W = TABLE.width / 2;
const D = TABLE.depth / 2;

// ---------------------------------------------------------------------------
// Texturas procedurais (sem arquivos externos)
// ---------------------------------------------------------------------------

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function feltTexture(): Texture {
  const [c, ctx] = canvas(1600, 1000);
  ctx.fillStyle = "#111015";
  ctx.fillRect(0, 0, c.width, c.height);
  // Luz central suave e bordas mais escuras.
  const g = ctx.createRadialGradient(c.width / 2, c.height / 2, 60, c.width / 2, c.height / 2, c.width * 0.62);
  g.addColorStop(0, "rgba(255,255,255,0.05)");
  g.addColorStop(1, "rgba(0,0,0,0.32)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  // Fibras.
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const rand = seeded(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 14;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n * 1.1;
  }
  ctx.putImageData(img, 0, 0);
  // Círculo de conjuração discreto no centro.
  const cx = c.width / 2;
  const cy = c.height / 2;
  const R = c.height * 0.36;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  for (const r of [R, R * 0.94, R * 0.56]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(200,40,70,0.07)";
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.97, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2;
    const len = k % 5 === 0 ? 0.05 : 0.025;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * 0.94);
    ctx.lineTo(cx + Math.cos(a) * R * (0.94 - len), cy + Math.sin(a) * R * (0.94 - len));
    ctx.stroke();
  }
  ctx.beginPath();
  for (let k = 0; k <= 5; k++) {
    const a = -Math.PI / 2 + ((k * 2) / 5) * Math.PI * 2;
    const x = cx + Math.cos(a) * R * 0.56;
    const y = cy + Math.sin(a) * R * 0.56;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function woodTexture(): Texture {
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = "#2a1810";
  ctx.fillRect(0, 0, c.width, c.height);
  const rand = seeded(11);
  for (let i = 0; i < 220; i++) {
    const y0 = rand() * c.height;
    const amp = 2 + rand() * 6;
    const freq = 0.004 + rand() * 0.01;
    const phase = rand() * 10;
    ctx.beginPath();
    for (let x = 0; x <= c.width; x += 8) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1) * amp * 0.3;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const dark = rand() < 0.65;
    ctx.strokeStyle = dark ? `rgba(8,4,2,${0.12 + rand() * 0.3})` : `rgba(120,72,44,${0.05 + rand() * 0.1})`;
    ctx.lineWidth = 0.6 + rand() * 2.4;
    ctx.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(0.09, 0.16);
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------------------
// Cena
// ---------------------------------------------------------------------------

type ActiveDie = {
  root: Group;
  frames: number[];
  cursor: number;
  label: string;
  radius: number;
  el: HTMLDivElement;
  ring: Mesh;
};

type ActiveRoll = {
  id: string;
  start: number;
  ticks: number;
  dice: ActiveDie[];
  impacts: Playback["impacts"];
  nextImpact: number;
  style: DiceStyle;
  settled: boolean;
  onSettled?: () => void;
};

const tmpA = new Quaternion();
const tmpB = new Quaternion();
const tmpV = new Vector3();

export class DiceTableScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private controls: OrbitControls;
  private factory: DieFactory;
  private sound = new DiceSound();
  private roll: ActiveRoll | null = null;
  private dirty = 2;
  private resizeObserver: ResizeObserver;
  private home = { position: new Vector3(), target: new Vector3(0, 0, 0.4) };
  private flight: { from: Vector3; to: Vector3; fromT: Vector3; toT: Vector3; start: number } | null = null;
  private disposables: { dispose(): void }[] = [];

  static async create(container: HTMLElement, labels: HTMLElement) {
    const atlas = await createNumberAtlas();
    return new DiceTableScene(container, labels, atlas);
  }

  private constructor(
    private container: HTMLElement,
    private labels: HTMLElement,
    atlas: Texture,
  ) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.touchAction = "none";
    atlas.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.factory = new DieFactory(atlas);

    const pmrem = new PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.42;
    this.disposables.push(env);

    this.camera = new PerspectiveCamera(36, 1, 0.1, 200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = 1.08;
    this.controls.minAzimuthAngle = -0.75;
    this.controls.maxAzimuthAngle = 0.75;
    this.controls.screenSpacePanning = false;
    this.controls.zoomSpeed = 0.8;
    this.controls.rotateSpeed = 0.6;
    this.controls.addEventListener("change", () => {
      const t = this.controls.target;
      t.set(Math.max(-6, Math.min(6, t.x)), 0, Math.max(-4, Math.min(4, t.z)));
      this.dirty = 2;
    });

    this.buildTable();
    this.buildLights();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize(true);
    this.renderer.setAnimationLoop(this.loop);
  }

  private buildTable() {
    const felt = feltTexture();
    const wood = woodTexture();
    this.disposables.push(felt, wood);

    const feltMat = new MeshPhysicalMaterial({ map: felt, roughness: 0.95, sheen: 0.4, sheenRoughness: 0.9, sheenColor: new Color("#3a1b27") });
    const surface = new Mesh(new PlaneGeometry(TABLE.width, TABLE.depth), feltMat);
    surface.rotation.x = -Math.PI / 2;
    surface.receiveShadow = true;

    const woodMat = new MeshPhysicalMaterial({ map: wood, roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 });
    const outer = new Shape();
    const ow = W + RIM;
    const od = D + RIM;
    outer.moveTo(-ow, -od).lineTo(ow, -od).lineTo(ow, od).lineTo(-ow, od).lineTo(-ow, -od);
    const hole = new Shape();
    // O chanfro avança 0,1 para dentro: o buraco compensa, e a face interna fica onde está a parede física.
    const hw = W + 0.1;
    const hd = D + 0.1;
    hole.moveTo(-hw, -hd).lineTo(-hw, hd).lineTo(hw, hd).lineTo(hw, -hd).lineTo(-hw, -hd);
    outer.holes.push(hole);
    const rimGeo = new ExtrudeGeometry(outer, { depth: TABLE.rimHeight, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 4, curveSegments: 1 });
    const rim = new Mesh(rimGeo, woodMat);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = -0.1;
    rim.castShadow = true;
    rim.receiveShadow = true;

    const baseMat = new MeshStandardMaterial({ map: wood, color: "#8a7b74", roughness: 0.7 });
    const base = new Mesh(new BoxGeometry(TABLE.width + RIM * 2 + 0.2, 1.4, TABLE.depth + RIM * 2 + 0.2), baseMat);
    base.position.y = -0.8;
    base.receiveShadow = true;

    this.scene.add(surface, rim, base);
    this.disposables.push(feltMat, woodMat, baseMat, surface.geometry, rimGeo, base.geometry);
  }

  private buildLights() {
    this.scene.add(new HemisphereLight("#9aa3b8", "#1c1215", 0.45));

    const key = new DirectionalLight("#fff3e4", 2.2);
    key.position.set(-7, 16, 9);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const s = key.shadow.camera;
    s.left = -13;
    s.right = 13;
    s.top = 9;
    s.bottom = -9;
    s.near = 2;
    s.far = 45;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    this.scene.add(key);

    // Foco de luz sobre a mesa: cria a atmosfera sem iluminar o resto.
    const lamp = new SpotLight("#ffe7c9", 2.1, 0, 0.62, 0.85, 0);
    lamp.position.set(0, 19, 2);
    lamp.target.position.set(0, 0, 0);
    this.scene.add(lamp, lamp.target);

    // Contraluz carmesim discreto, só para desenhar as arestas.
    const rim = new DirectionalLight("#ff3355", 0.55);
    rim.position.set(2, 5, -14);
    this.scene.add(rim);
  }

  private resize(initial = false) {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.camera.aspect = w / h;
    // Enquadra a mesa inteira, em telas largas ou estreitas.
    const vHalf = Math.tan((this.camera.fov * Math.PI) / 360);
    const hHalf = vHalf * this.camera.aspect;
    const dist = Math.max((D + RIM + 0.6) / vHalf, (W + RIM + 0.4) / hHalf) * 1.02;
    const dir = new Vector3(0, 0.83, 0.56).normalize();
    this.home.position.copy(dir.multiplyScalar(dist)).add(this.home.target);
    this.controls.minDistance = dist * 0.38;
    this.controls.maxDistance = dist * 1.5;
    this.camera.updateProjectionMatrix();
    if (initial) {
      this.camera.position.copy(this.home.position);
      this.controls.target.copy(this.home.target);
      this.controls.update();
    }
    this.dirty = 2;
  }

  /** Volta a câmera ao enquadramento inicial, com uma transição suave. */
  resetCamera() {
    this.flight = { from: this.camera.position.clone(), to: this.home.position.clone(), fromT: this.controls.target.clone(), toT: this.home.target.clone(), start: performance.now() };
  }

  setSound(enabled: boolean) {
    this.sound.enabled = enabled;
  }

  /** Chamar dentro de um clique, para liberar o áudio no navegador. */
  unlockAudio() {
    this.sound.unlock();
  }

  /** Reproduz uma rolagem gravada pelo servidor. Uma nova rolagem limpa a mesa. */
  play(id: string, playback: Playback, style: DiceStyle, onSettled?: () => void) {
    this.clear();
    const dice = playback.dice.map((d) => {
      const { root, model } = this.factory.create(d.type, style);
      model.quaternion.set(...d.relabel);
      root.visible = false;
      this.scene.add(root);
      const def = dieDef(d.type);
      const el = document.createElement("div");
      el.className = "dice-label";
      el.textContent = d.display;
      this.labels.appendChild(el);
      const ring = new Mesh(
        new RingGeometry(def.radius * 1.02, def.radius * 1.16, 48),
        new MeshBasicMaterial({ color: new Color(style.numbers.color), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.scene.add(ring);
      return { root, frames: d.frames, cursor: 0, label: d.label, radius: def.radius, el, ring };
    });
    this.roll = { id, start: performance.now(), ticks: playback.ticks, dice, impacts: playback.impacts, nextImpact: 0, style, settled: false, onSettled };
  }

  /** Recolhe os dados da mesa. */
  clear() {
    if (!this.roll) return;
    for (const d of this.roll.dice) {
      this.scene.remove(d.root, d.ring);
      d.ring.geometry.dispose();
      (d.ring.material as MeshBasicMaterial).dispose();
      d.el.remove();
    }
    this.roll = null;
    this.dirty = 2;
  }

  private pose(d: ActiveDie, tick: number) {
    const f = d.frames;
    const count = f.length / FRAME_STRIDE;
    while (d.cursor < count - 1 && f[(d.cursor + 1) * FRAME_STRIDE] <= tick) d.cursor++;
    const a = d.cursor * FRAME_STRIDE;
    const b = Math.min(d.cursor + 1, count - 1) * FRAME_STRIDE;
    const span = f[b] - f[a];
    const t = span > 0 ? Math.min(1, Math.max(0, (tick - f[a]) / span)) : 0;
    d.root.position.set(
      (f[a + 1] + (f[b + 1] - f[a + 1]) * t) / POS_SCALE,
      (f[a + 2] + (f[b + 2] - f[a + 2]) * t) / POS_SCALE,
      (f[a + 3] + (f[b + 3] - f[a + 3]) * t) / POS_SCALE,
    );
    tmpA.set(f[a + 4], f[a + 5], f[a + 6], f[a + 7]).normalize();
    tmpB.set(f[b + 4], f[b + 5], f[b + 6], f[b + 7]).normalize();
    d.root.quaternion.slerpQuaternions(tmpA, tmpB, t);
  }

  private updateRoll(now: number): boolean {
    const r = this.roll;
    if (!r) return false;
    const elapsed = now - r.start;
    const tick = (elapsed / 1000) * TICK_RATE;
    if (!r.settled) {
      for (const d of r.dice) {
        d.root.visible = true;
        this.pose(d, tick);
        // Entrada: o dado "chega" na mesa vindo da mão.
        const s = Math.min(1, 0.6 + tick / 10);
        d.root.scale.setScalar(s);
      }
      while (r.nextImpact < r.impacts.length && r.impacts[r.nextImpact].t <= tick) this.sound.play(r.impacts[r.nextImpact++], r.style.sound);
      if (tick >= r.ticks) {
        r.settled = true;
        for (const d of r.dice) {
          d.ring.position.set(d.root.position.x, 0.012, d.root.position.z);
          d.ring.visible = true;
          d.el.classList.add("is-visible");
        }
        r.onSettled?.();
      }
      return true;
    }
    // Destaque do resultado: anel que acende e assenta.
    const since = elapsed - (r.ticks / TICK_RATE) * 1000;
    if (since < 900) {
      const k = since / 900;
      for (const d of r.dice) {
        (d.ring.material as MeshBasicMaterial).opacity = 0.26 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (1 - 0.6 * k);
        d.ring.scale.setScalar(0.92 + 0.1 * k);
      }
      return true;
    }
    return false;
  }

  private updateLabels() {
    const r = this.roll;
    if (!r || !r.settled) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    for (const d of r.dice) {
      tmpV.copy(d.root.position);
      tmpV.y += d.radius * 1.25;
      tmpV.project(this.camera);
      d.el.style.transform = `translate(${((tmpV.x + 1) / 2) * w}px, ${((1 - tmpV.y) / 2) * h}px) translate(-50%, -100%)`;
    }
  }

  private loop = () => {
    const now = performance.now();
    if (this.flight) {
      const k = Math.min(1, (now - this.flight.start) / 550);
      const e = 1 - (1 - k) ** 3;
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, e);
      this.controls.target.lerpVectors(this.flight.fromT, this.flight.toT, e);
      if (k >= 1) this.flight = null;
      this.dirty = 2;
    }
    const moved = this.controls.update();
    const animating = this.updateRoll(now);
    // Só desenha quando algo muda: economiza bateria e GPU com a mesa parada.
    if (moved || animating || this.dirty > 0) {
      this.renderer.render(this.scene, this.camera);
      this.updateLabels();
      this.dirty = Math.max(0, this.dirty - 1);
    }
  };

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.clear();
    this.controls.dispose();
    this.factory.dispose();
    this.sound.dispose();
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
