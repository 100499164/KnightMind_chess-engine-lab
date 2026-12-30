// Viñetas de «Cinco maneras de usarlo»: un dibujo pequeño y distinto para cada modo, hecho con los datos
// reales de data/modes.ts y con las mismas piezas del resto de la web (diagramas, iconos de clase). Son
// decorativas: el título y el texto de cada modo dicen lo mismo, así que van con aria-hidden.
import { fmt, t } from '../i18n';
import { EVE, OPERA, PLAY, PUZZLE } from '../data/modes';
import { metaFor } from '../engine/meta';
import { contentFor } from '../data/engines';
import { classIcon } from './class-icons';
import { diagramSvg } from './diagram';

/** Jugar contra un motor: el tablero con la barra de evaluación al lado y la pista en azul. */
function playVignette(): string {
  // La barra va de −4 a +4 peones, como la del tablero de juego
  const white = Math.min(96, Math.max(4, 50 + (PLAY.evalCp / 400) * 50));
  return `<div class="vg-play">
    <span class="vg-evalbar"><i style="height:${white}%"></i></span>
    ${diagramSvg(PLAY.fen, [{ uci: PLAY.hint, kind: 'any' }], '')}
  </div>`;
}

/** Motor contra motor: la planilla de la partida, como en un libro, con lo que calculaba el de negras. */
function eveVignette(): string {
  const name = (id: string) => contentFor(id)?.name ?? id;
  const rows: string[] = [];
  for (let i = 0; i < EVE.moves.length; i += 2)
    rows.push(`<li><b>${i / 2 + 1}.</b><span>${EVE.moves[i]}</span><span>${EVE.moves[i + 1] ?? ''}</span></li>`);
  const n = EVE.moves.length / 2 + 1;
  return `<div class="vg-eve">
    <p class="vg-players"><i style="--c:${metaFor(EVE.white).accent}"></i>${name(EVE.white)}<span>·</span><i style="--c:${metaFor(EVE.black).accent}"></i>${name(EVE.black)}</p>
    <ol>${rows.join('')}</ol>
    <p class="vg-thinks">${t.landing.vignettes.thinks(fmt(EVE.nodes, 0))} <b>${n}. ${EVE.line[0]} ${EVE.line[1]} ${n + 1}. ${EVE.line[2]}</b></p>
  </div>`;
}

/** A ciegas: sin tablero, solo la voz del motor y tu respuesta por escrito. */
function blindVignette(): string {
  return `<div class="vg-blind">
    <svg class="vg-speaker" viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="vg-wave" d="M16 8.5a5 5 0 0 1 0 7M18.6 6a8.5 8.5 0 0 1 0 12"/></svg>
    <p class="vg-voice">${t.landing.vignettes.voice}</p>
    <p class="vg-input"><span>${t.landing.vignettes.yourMove}</span> Nc6<i class="vg-caret"></i></p>
  </div>`;
}

/** Analizar una partida: la curva de evaluación de la Partida de la Ópera con su jugada brillante. */
function reviewVignette(): string {
  const W = 240;
  const H = 120;
  const n = OPERA.evals.length - 1;
  // Ventaja de las blancas acotada a ±10 peones; un mate cuenta como el tope
  const y = (v: number | 'M') => {
    const cp = v === 'M' ? 1000 : Math.max(-1000, Math.min(1000, v));
    return H / 2 - (cp / 1000) * (H / 2 - 6);
  };
  const pts = OPERA.evals.map((v, i) => [(i / n) * W, y(v)] as const);
  const line = pts.map(([x, yy], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${yy.toFixed(1)}`).join(' ');
  const [bx, by] = pts[OPERA.brilliantPly];
  return `<div class="vg-review">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path class="vg-area" d="${line} L${W} ${H / 2} L0 ${H / 2} Z"/>
      <line class="vg-mid" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}"/>
      <path class="vg-line" d="${line}"/>
    </svg>
    <span class="vg-brilliant" style="left:${((bx / W) * 100).toFixed(1)}%; top:${((by / H) * 100).toFixed(1)}%">${classIcon('brilliant')}</span>
    <span class="vg-label" style="left:${((bx / W) * 100).toFixed(1)}%">${OPERA.brilliantSan}!!</span>
  </div>`;
}

/** Problemas tácticos: una posición de los problemas, sin flecha: la jugada la tienes que encontrar tú. */
function puzzleVignette(): string {
  const toMove = PUZZLE.fen.split(' ')[1] === 'w' ? t.landing.vignettes.whiteToMove : t.landing.vignettes.blackToMove;
  return `<div class="vg-puzzle">
    ${diagramSvg(PUZZLE.fen, [], '')}
    <p><span class="vg-q">?</span>${toMove}</p>
  </div>`;
}

/** Una viñeta por modo, en el orden de t.landing.modes. */
export function modeVignettes(): string[] {
  return [playVignette(), eveVignette(), blindVignette(), reviewVignette(), puzzleVignette()];
}
