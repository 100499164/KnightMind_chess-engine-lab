// Presentación inicial: una secuencia cinematográfica dibujada en un canvas que sirve de excusa para
// explicar la web. Unos láseres trazan un tablero en 3D (el núcleo en C++), caen las piezas, tras el tablero se alza
// la escalera Elo de los diez motores, se juegan unas jugadas con estelas (los modos de juego), sale un «árbol de
// búsqueda» de luz (el análisis en directo) y la cámara se lanza contra el caballo, de cuyo destello sale
// KnightMind. Cada momento lleva un rótulo. Se puede saltar y solo sale una vez por sesión.
import { mascotSvg } from '../brand/mascot';
import { ENGINE_CONTENT } from '../data/engines';
import { metaFor } from '../engine/meta';
import { eloOf } from '../data/results';
import { reducedMotion } from './motion';

const SEEN_KEY = 'intro-seen';
const PIECE_BASE = `${import.meta.env.BASE_URL}pieces/cburnett/`;

// Momentos clave de la secuencia (segundos)
const T = {
  grid: 0.3, // los láseres empiezan a trazar el tablero
  squares: 1.6, // las casillas se encienden en onda
  drop: 2.5, // caen las piezas
  tags: 3.4, // se alza la escalera de motores
  play: 5.9, // jugadas rápidas
  search: 7.9, // árbol de búsqueda desde el caballo
  dive: 9.6, // la cámara se lanza contra el caballo
  flash: 10.3, // destello: aparece KnightMind
  end: 13.4, // se abre la portada
};

// Rótulos: cada uno explica lo que se está viendo
const CAPTIONS: { from: number; to: number; kicker: string; text: string }[] = [
  { from: 0.5, to: 2.9, kicker: '01 · El núcleo', text: 'Reglas de ajedrez escritas desde cero en <em>C++</em>, compiladas para tu navegador.' },
  { from: 3.2, to: 5.7, kicker: '02 · Los motores', text: '<em>Diez motores</em>, del que juega al azar a redes neuronales.' },
  { from: 5.9, to: 7.7, kicker: '03 · Juega', text: 'Desafíalos, ponlos a competir <em>o juega a ciegas</em>.' },
  { from: 7.9, to: 9.6, kicker: '04 · Entiende', text: 'Mira en directo <em>lo que calculan</em>.' },
];

// Escalera: los motores ordenados por su Elo medido
const LADDER = ENGINE_CONTENT.map((e) => ({ name: e.name, elo: eloOf(e.id), accent: metaFor(e.id).accent })).sort(
  (a, b) => a.elo - b.elo,
);

const MOVES: [string, string][] = [
  ['e2', 'e4'],
  ['e7', 'e5'],
  ['g1', 'f3'],
  ['b8', 'c6'],
  ['f1', 'c4'],
  ['g8', 'f6'],
];
const MOVE_MS = 0.3;

type Vec = [number, number, number];

interface Piece {
  img: HTMLImageElement;
  file: number;
  rank: number;
  fromFile: number;
  fromRank: number;
  moveStart: number; // instante en que empezó su última jugada (−1: ninguna)
  dropDelay: number;
  landed: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  hue: number;
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sq = (name: string): [number, number] => [name.charCodeAt(0) - 97, Number(name[1]) - 1];
// Generador pseudoaleatorio fijo: la secuencia es siempre la misma
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

export function introSeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function loadPieces(): Promise<Record<string, HTMLImageElement>> {
  const names = ['wP', 'wN', 'wB', 'wR', 'wQ', 'wK', 'bP', 'bN', 'bB', 'bR', 'bQ', 'bK'];
  return Promise.all(
    names.map(
      (n) =>
        new Promise<[string, HTMLImageElement]>((resolve) => {
          const img = new Image();
          img.onload = img.onerror = () => resolve([n, img]);
          img.src = `${PIECE_BASE}${n}.svg`;
        }),
    ),
  ).then((list) => Object.fromEntries(list));
}

// ------------------------------------------------------------------ Cámara

interface Camera {
  theta: number; // giro alrededor del tablero
  phi: number; // elevación
  dist: number;
  target: Vec;
}

// Fotogramas clave de la cámara; entre ellos se interpola con suavizado
const CAM_KEYS: [number, Camera][] = [
  [0, { theta: -1.2, phi: 1.38, dist: 17, target: [0, 0, 0] }],
  [2.4, { theta: -0.7, phi: 1.02, dist: 13.5, target: [0, 0, 0] }],
  [5.0, { theta: -0.15, phi: 0.66, dist: 14, target: [0, 0.6, -0.8] }],
  [7.8, { theta: 0.25, phi: 0.7, dist: 12, target: [0.3, 0, -0.6] }],
  [9.6, { theta: 0.5, phi: 0.58, dist: 9, target: [0.8, 0, 0.8] }],
  [10.4, { theta: 0.62, phi: 0.32, dist: 0.9, target: [1.5, 0.45, 1.5] }],
];

function cameraAt(t: number): Camera {
  let i = 0;
  while (i < CAM_KEYS.length - 2 && t > CAM_KEYS[i + 1][0]) i++;
  const [t0, a] = CAM_KEYS[i];
  const [t1, b] = CAM_KEYS[i + 1];
  const k = i === CAM_KEYS.length - 2 ? Math.pow(clamp((t - t0) / (t1 - t0)), 2.2) : ease(clamp((t - t0) / (t1 - t0)));
  return {
    theta: lerp(a.theta, b.theta, k),
    phi: lerp(a.phi, b.phi, k),
    dist: lerp(a.dist, b.dist, k),
    target: [lerp(a.target[0], b.target[0], k), lerp(a.target[1], b.target[1], k), lerp(a.target[2], b.target[2], k)],
  };
}

class Projector {
  private c: Vec = [0, 0, 0];
  private r: Vec = [1, 0, 0];
  private u: Vec = [0, 1, 0];
  private f: Vec = [0, 0, 1];
  constructor(
    private cx: number,
    private cy: number,
    private focal: number,
  ) {}

  set(cam: Camera) {
    const { theta, phi, dist, target } = cam;
    this.c = [
      target[0] + dist * Math.cos(phi) * Math.sin(theta),
      target[1] + dist * Math.sin(phi),
      target[2] + dist * Math.cos(phi) * Math.cos(theta),
    ];
    const f = norm(sub(target, this.c));
    const r = norm(cross(f, [0, 1, 0]));
    this.f = f;
    this.r = r;
    this.u = cross(r, f);
  }

  /** Coordenadas de pantalla y profundidad; null si el punto queda detrás de la cámara. */
  project(p: Vec): [number, number, number] | null {
    const v = sub(p, this.c);
    const z = dot(v, this.f);
    if (z < 0.05) return null;
    return [this.cx + (dot(v, this.r) * this.focal) / z, this.cy - (dot(v, this.u) * this.focal) / z, z];
  }

  get scale() {
    return this.focal;
  }
}

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
// Casilla (columna, fila) → punto del mundo: blancas hacia la cámara
const world = (file: number, rank: number, y = 0): Vec => [file - 3.5, y, 3.5 - rank];

// ------------------------------------------------------------------ Escena

class Scene {
  private readonly ctx: CanvasRenderingContext2D;
  private proj!: Projector;
  private w = 0;
  private h = 0;
  private pieces: Piece[] = [];
  private particles: Particle[] = [];
  private ripples: { file: number; rank: number; t: number }[] = [];
  private branches: { from: [number, number]; to: [number, number]; t: number; depth: number }[] = [];
  private movesDone = 0;
  private burstDone = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    imgs: Record<string, HTMLImageElement>,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.resize();
    const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    for (let f = 0; f < 8; f++) {
      const add = (color: string, kind: string, rank: number) =>
        this.pieces.push({
          img: imgs[color + kind],
          file: f,
          rank,
          fromFile: f,
          fromRank: rank,
          moveStart: -1,
          // Caen por filas desde los extremos hacia el centro, con algo de azar
          dropDelay: (rank === 0 || rank === 7 ? 0 : 0.22) + Math.abs(f - 3.5) * 0.05 + rand() * 0.12 + (color === 'b' ? 0.1 : 0),
          landed: false,
        });
      add('w', back[f], 0);
      add('w', 'P', 1);
      add('b', 'P', 6);
      add('b', back[f], 7);
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // En pantallas anchas el tablero se desplaza a la derecha para dejar sitio a los rótulos
    const wide = this.w > this.h * 1.2;
    this.proj = new Projector(this.w * (wide ? 0.6 : 0.5), this.h * (wide ? 0.5 : 0.42), Math.min(this.w, this.h) * (wide ? 1.15 : 0.95));
  }

  draw(t: number) {
    const { ctx, w, h } = this;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = '#04070f';
    ctx.fillRect(0, 0, w, h);
    this.proj.set(cameraAt(t));

    this.drawSquares(t);
    this.drawLadder(t);
    this.drawGrid(t);
    this.updateMoves(t);
    this.drawRipples(t);
    this.drawBranches(t);
    this.drawPieces(t);
    this.updateParticles(t);
  }

  // Escalera de motores: diez columnas de luz se alzan tras el tablero, de la más débil a la más fuerte,
  // con la altura de su Elo real y su nombre encima
  private drawLadder(t: number) {
    const { ctx } = this;
    const out = clamp((T.play + 0.5 - t) / 0.5);
    if (t < T.tags || out <= 0) return;
    const n = LADDER.length;
    const top = LADDER[n - 1].elo;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const small = this.w < 700;
    LADDER.forEach((e, i) => {
      const k = easeOut(clamp((t - T.tags - i * 0.13) / 0.6));
      if (k <= 0) return;
      const x = -4.2 + (8.4 * i) / (n - 1);
      const z = -5.1;
      const hgt = (0.3 + 2.4 * Math.max(0, e.elo) / top) * k * out;
      const half = 0.17;
      const b0 = this.proj.project([x - half, 0, z]);
      const b1 = this.proj.project([x + half, 0, z]);
      const t0 = this.proj.project([x - half, hgt, z]);
      const t1 = this.proj.project([x + half, hgt, z]);
      if (!b0 || !b1 || !t0 || !t1) return;
      // Columna: degradado del color del motor, más intenso arriba
      const g = ctx.createLinearGradient(0, b0[1], 0, t0[1]);
      g.addColorStop(0, e.accent + '10');
      g.addColorStop(1, e.accent + 'cc');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(b0[0], b0[1]);
      ctx.lineTo(b1[0], b1[1]);
      ctx.lineTo(t1[0], t1[1]);
      ctx.lineTo(t0[0], t0[1]);
      ctx.closePath();
      ctx.fill();
      // Tapa brillante
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.shadowColor = e.accent;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(t0[0], t0[1]);
      ctx.lineTo(t1[0], t1[1]);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Nombre y Elo (que cuenta hacia arriba mientras sube)
      ctx.globalCompositeOperation = 'source-over';
      const lk = clamp((k - 0.5) / 0.5) * out;
      if (lk <= 0) return;
      ctx.globalAlpha = lk;
      const cx = (t0[0] + t1[0]) / 2;
      const cy = Math.min(t0[1], t1[1]);
      ctx.fillStyle = '#ffffff';
      if (small) {
        // En móvil las columnas están juntas: cifra corta encima y el nombre en vertical
        ctx.font = `700 9px 'JetBrains Mono Variable', ui-monospace, monospace`;
        ctx.fillText(String(Math.round(e.elo * k)), cx, cy - 6);
        ctx.save();
        ctx.translate(cx + 3, cy - 18);
        ctx.rotate(-Math.PI / 2);
        ctx.textAlign = 'left';
        ctx.font = `600 10px 'Sora Variable', system-ui, sans-serif`;
        ctx.fillStyle = e.accent;
        ctx.fillText(e.name, 0, 0);
        ctx.restore();
      } else {
        ctx.font = `700 15px 'JetBrains Mono Variable', ui-monospace, monospace`;
        ctx.fillText(String(Math.round(e.elo * k)), cx, cy - 10);
        // Nombre en diagonal, como en una gráfica de barras con etiquetas inclinadas
        ctx.save();
        ctx.translate(cx - 4, cy - 32);
        ctx.rotate(-1.05);
        ctx.textAlign = 'left';
        ctx.font = `600 13px 'Sora Variable', system-ui, sans-serif`;
        ctx.fillStyle = e.accent;
        ctx.fillText(e.name, 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    });
    ctx.restore();
  }

  // Láseres: cada línea crece desde el centro hacia fuera, con un punto brillante en la punta
  private drawGrid(t: number) {
    const { ctx } = this;
    const fade = t > T.dive ? clamp(1 - (t - T.dive) / 0.6) : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i <= 8; i++) {
      for (const dir of [0, 1]) {
        const start = T.grid + Math.abs(i - 4) * 0.08 + dir * 0.18;
        const p = easeOut(clamp((t - start) / 0.7));
        if (p <= 0) continue;
        const c = i - 4;
        const a: Vec = dir ? [c, 0, -4 * p] : [-4 * p, 0, c];
        const b: Vec = dir ? [c, 0, 4 * p] : [4 * p, 0, c];
        const pa = this.proj.project(a);
        const pb = this.proj.project(b);
        if (!pa || !pb) continue;
        const glowAfter = clamp(1 - (t - start - 0.7) / 1.2);
        const alpha = (0.18 + 0.62 * glowAfter) * fade;
        ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
        ctx.lineWidth = 1 + glowAfter * 1.5;
        ctx.shadowColor = 'rgba(34, 211, 238, 0.9)';
        ctx.shadowBlur = 12 * glowAfter;
        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(pb[0], pb[1]);
        ctx.stroke();
        if (p < 1) {
          for (const q of [pa, pb]) {
            ctx.fillStyle = 'rgba(220, 252, 255, 0.95)';
            ctx.beginPath();
            ctx.arc(q[0], q[1], 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
    ctx.restore();
  }

  // Casillas que se encienden en una onda desde el centro
  private drawSquares(t: number) {
    const { ctx } = this;
    for (let f = 0; f < 8; f++) {
      for (let r = 0; r < 8; r++) {
        const d = Math.hypot(f - 3.5, r - 3.5);
        const k = clamp((t - T.squares - d * 0.07) / 0.45);
        if (k <= 0) continue;
        const corners = [
          this.proj.project(world(f - 0.5, r - 0.5)),
          this.proj.project(world(f + 0.5, r - 0.5)),
          this.proj.project(world(f + 0.5, r + 0.5)),
          this.proj.project(world(f - 0.5, r + 0.5)),
        ];
        if (corners.some((c) => !c)) continue;
        const dark = (f + r) % 2 === 0;
        const after = t > T.flash ? 0.25 : 1; // tras el destello el tablero queda como un eco
        const pulse = clamp(1 - (t - T.squares - d * 0.07) / 0.5);
        ctx.fillStyle = dark
          ? `rgba(${47 + pulse * 120}, ${107 + pulse * 120}, 255, ${(0.42 + pulse * 0.4) * k * after})`
          : `rgba(214, 230, 250, ${(0.16 + pulse * 0.5) * k * after * after})`;
        ctx.beginPath();
        corners.forEach((c, i) => (i ? ctx.lineTo(c![0], c![1]) : ctx.moveTo(c![0], c![1])));
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private updateMoves(t: number) {
    while (this.movesDone < MOVES.length && t >= T.play + this.movesDone * MOVE_MS) {
      const [from, to] = MOVES[this.movesDone];
      const [ff, fr] = sq(from);
      const [tf, tr] = sq(to);
      const p = this.pieces.find((x) => x.file === ff && x.rank === fr);
      if (p) {
        p.fromFile = ff;
        p.fromRank = fr;
        p.file = tf;
        p.rank = tr;
        p.moveStart = T.play + this.movesDone * MOVE_MS;
      }
      this.movesDone++;
    }
    // Árbol de búsqueda: desde el caballo de f3 salen ramas de luz a casillas candidatas y de ahí otras
    if (!this.burstDone && t >= T.search) {
      this.burstDone = true;
      const root: [number, number] = [5, 2];
      for (let i = 0; i < 9; i++) {
        const a: [number, number] = [Math.floor(rand() * 8), Math.floor(rand() * 8)];
        this.branches.push({ from: root, to: a, t: T.search + i * 0.04, depth: 0 });
        for (let j = 0; j < 3; j++) {
          const b: [number, number] = [clamp(a[0] + Math.round((rand() - 0.5) * 5), 0, 7), clamp(a[1] + Math.round((rand() - 0.5) * 5), 0, 7)];
          this.branches.push({ from: a, to: b, t: T.search + 0.18 + i * 0.04 + j * 0.03, depth: 1 });
        }
      }
    }
  }

  private piecePos(p: Piece, t: number): Vec {
    // Caída desde lo alto con rebote
    const dropStart = T.drop + p.dropDelay;
    const dk = clamp((t - dropStart) / 0.55);
    let y = 0;
    if (dk < 1) {
      const fall = 1 - dk;
      y = 9 * fall * fall;
      if (dk > 0.82) y = Math.sin(((dk - 0.82) / 0.18) * Math.PI) * 0.25;
    } else if (!p.landed) {
      p.landed = true;
      this.ripples.push({ file: p.file, rank: p.rank, t });
    }
    // Jugada: arco con algo de altura
    if (p.moveStart >= 0) {
      const mk = ease(clamp((t - p.moveStart) / MOVE_MS));
      const f = lerp(p.fromFile, p.file, mk);
      const r = lerp(p.fromRank, p.rank, mk);
      const lift = Math.sin(mk * Math.PI) * 0.8;
      if (mk > 0 && mk < 1) this.spark(world(f, r, lift + 0.3), 2, 190);
      if (mk >= 1 && p.moveStart + MOVE_MS + 0.02 > t) this.ripples.push({ file: p.file, rank: p.rank, t });
      return world(f, r, y + lift);
    }
    return world(p.file, p.rank, y);
  }

  private drawPieces(t: number) {
    const { ctx } = this;
    if (t < T.drop) return;
    const visible: { p: Piece; s: [number, number, number] }[] = [];
    for (const p of this.pieces) {
      if (t < T.drop + p.dropDelay) continue;
      const s = this.proj.project(this.piecePos(p, t));
      if (s) visible.push({ p, s });
    }
    visible.sort((a, b) => b.s[2] - a.s[2]);
    const fade = t > T.flash ? clamp(1 - (t - T.flash) / 0.2) : 1;
    ctx.save();
    ctx.globalAlpha = fade;
    for (const { p, s } of visible) {
      const size = (0.95 * this.proj.scale) / s[2];
      if (size > this.h * 3) continue;
      ctx.shadowColor = 'rgba(34, 211, 238, 0.85)';
      ctx.shadowBlur = Math.min(24, size * 0.18);
      ctx.drawImage(p.img, s[0] - size / 2, s[1] - size * 0.88, size, size);
    }
    ctx.restore();
  }

  // Ondas expansivas sobre el tablero al aterrizar una pieza
  private drawRipples(t: number) {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.ripples = this.ripples.filter((r) => t - r.t < 0.6);
    for (const r of this.ripples) {
      const k = (t - r.t) / 0.6;
      const rad = 0.15 + k * 0.9;
      ctx.strokeStyle = `rgba(125, 243, 255, ${0.8 * (1 - k)})`;
      ctx.lineWidth = 2 * (1 - k) + 0.5;
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const s = this.proj.project(world(r.file + Math.cos(a) * rad, r.rank + Math.sin(a) * rad));
        if (!s) continue;
        if (i) ctx.lineTo(s[0], s[1]);
        else ctx.moveTo(s[0], s[1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBranches(t: number) {
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of this.branches) {
      const k = clamp((t - b.t) / 0.22);
      const life = clamp(1 - (t - b.t - 0.25) / 0.55);
      if (k <= 0 || life <= 0) continue;
      const a = world(b.from[0], b.from[1], 0.05);
      const e = world(b.to[0], b.to[1], 0.05);
      const m: Vec = [lerp(a[0], e[0], 0.5), 0.9 - b.depth * 0.4, lerp(a[2], e[2], 0.5)];
      ctx.strokeStyle = b.depth ? `rgba(47, 140, 255, ${0.7 * life})` : `rgba(125, 243, 255, ${0.95 * life})`;
      ctx.lineWidth = b.depth ? 1.2 : 2.2;
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      // Curva cuadrática muestreada para poder proyectarla
      let started = false;
      for (let i = 0; i <= 16 * k; i++) {
        const u = i / 16;
        const p: Vec = [
          (1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * m[0] + u * u * e[0],
          (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * m[1] + u * u * e[1],
          (1 - u) * (1 - u) * a[2] + 2 * (1 - u) * u * m[2] + u * u * e[2],
        ];
        const s = this.proj.project(p);
        if (!s) continue;
        if (started) ctx.lineTo(s[0], s[1]);
        else ctx.moveTo(s[0], s[1]);
        started = true;
      }
      ctx.stroke();
      if (k >= 1 && life > 0.6) {
        const s = this.proj.project(e);
        if (s) {
          ctx.fillStyle = `rgba(230, 253, 255, ${life})`;
          ctx.beginPath();
          ctx.arc(s[0], s[1], 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  private spark(p: Vec, n: number, hue: number) {
    const s = this.proj.project(p);
    if (!s) return;
    for (let i = 0; i < n; i++) {
      this.particles.push({
        x: s[0],
        y: s[1],
        vx: (rand() - 0.5) * 90,
        vy: (rand() - 0.5) * 90 - 20,
        life: 0,
        max: 0.5 + rand() * 0.4,
        size: 1 + rand() * 2,
        hue,
      });
    }
  }

  /** Estallido de partículas desde el centro en el destello. */
  burst() {
    for (let i = 0; i < 260; i++) {
      const a = rand() * Math.PI * 2;
      const v = 120 + rand() * 700;
      this.particles.push({
        x: this.w / 2,
        y: this.h * 0.42,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0,
        max: 0.8 + rand() * 1.1,
        size: 1 + rand() * 2.6,
        hue: 180 + rand() * 40,
      });
    }
  }

  private lastT = 0;
  private updateParticles(t: number) {
    const dt = Math.min(0.05, Math.max(0, t - this.lastT));
    this.lastT = t;
    const { ctx } = this;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    this.particles = this.particles.filter((p) => (p.life += dt) < p.max);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.97;
      p.vy = p.vy * 0.97 + 30 * dt;
      const k = 1 - p.life / p.max;
      ctx.fillStyle = `hsla(${p.hue}, 100%, 72%, ${k})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ Reproducción

/** Reproduce la presentación. La promesa se resuelve cuando la portada queda a la vista. */
export function playIntro(): Promise<void> {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* sin almacenamiento: se verá en cada visita */
  }
  if (reducedMotion()) return Promise.resolve();

  const root = document.createElement('div');
  root.className = 'intro';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Presentación de KnightMind');
  root.innerHTML = `
    <canvas class="intro-canvas" aria-hidden="true"></canvas>
    <div class="intro-flash" aria-hidden="true"></div>
    <div class="intro-hero">
      <div class="intro-mascot">${mascotSvg({ mood: 'focus', className: 'alive' })}<span class="intro-eye" aria-hidden="true"></span></div>
      <h2 class="intro-word" aria-label="KnightMind">${[...'Knight'].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}${[...'Mind'].map((c, i) => `<span class="m" style="--i:${i + 6}">${c}</span>`).join('')}</h2>
      <p class="intro-tag"><span>Soy tu guía en el laboratorio</span></p>
    </div>
    <div class="intro-captions" aria-live="polite">
      ${CAPTIONS.map((c) => `<p class="intro-caption"><span class="intro-kicker">${c.kicker}</span><span class="intro-line">${c.text}</span></p>`).join('')}
    </div>
    <div class="intro-vignette" aria-hidden="true"></div>
    <div class="intro-bar" aria-hidden="true"><i></i></div>
    <button type="button" class="intro-skip">Saltar <span aria-hidden="true">→</span></button>`;
  document.body.appendChild(root);
  document.body.classList.add('intro-on');
  const skip = root.querySelector<HTMLButtonElement>('.intro-skip')!;
  skip.focus({ preventScroll: true, focusVisible: false } as FocusOptions);

  return new Promise((resolve) => {
    let done = false;
    let raf = 0;
    let scene: Scene | null = null;
    let start = 0;
    let flashed = false;
    const captions = [...root.querySelectorAll<HTMLElement>('.intro-caption')];
    const bar = root.querySelector<HTMLElement>('.intro-bar i')!;

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      root.classList.add('leaving');
      document.body.classList.remove('intro-on');
      resolve();
      setTimeout(() => root.remove(), 1000);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        finish();
      }
    };
    const onResize = () => scene?.resize();
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    skip.addEventListener('click', finish);

    const frame = (now: number) => {
      if (done) return;
      if (!start) start = now;
      const t = (now - start) / 1000;
      scene!.draw(t);
      CAPTIONS.forEach((c, i) => captions[i].classList.toggle('active', t >= c.from && t < c.to));
      bar.style.transform = `scaleX(${Math.min(1, t / T.end)})`;
      if (!flashed && t >= T.flash) {
        flashed = true;
        scene!.burst();
        root.classList.add('flash');
      }
      if (t >= T.end) {
        finish();
        return;
      }
      raf = requestAnimationFrame(frame);
    };

    void loadPieces().then((imgs) => {
      if (done) return;
      scene = new Scene(root.querySelector('canvas')!, imgs);
      raf = requestAnimationFrame(frame);
    });
  });
}
