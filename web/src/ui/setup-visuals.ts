// Dibujos del diálogo de nueva partida: el rival en escaparate, la esfera de cada ritmo de reloj, el tablero
// de muestra de las ayudas y la vista previa de la posición inicial. Todo es SVG estático, con las piezas
// y los diagramas del resto de la web.
import { fmt, t } from '../i18n';
import { parsePlacement, pieceUrl } from '../board/board';
import { contentFor } from '../data/engines';
import { DIAGRAMS } from '../data/diagrams';
import { OPERA, PLAY } from '../data/modes';
import { MAX_ELO, eloOf } from '../data/results';
import { metaFor } from '../engine/meta';
import type { Aids, ClockPreset } from '../game/settings';
import { diagramSvg } from './diagram';

/** El rival elegido en grande: su diagrama con su jugada, el nombre, la idea, el Elo y el pie del diagrama. */
export function rivalShowcase(id: string, rank: number | undefined): string {
  const e = contentFor(id);
  const m = metaFor(id);
  const d = DIAGRAMS[id];
  const caption = t.engines.diagrams[id] ?? '';
  const elo = eloOf(id);
  return `<div class="rival-show-inner" style="--engine-accent:${m.accent}">
    ${d ? `<figure class="rival-diagram">${diagramSvg(d.fen, d.arrows, `${e?.name ?? id}: ${caption}`)}<figcaption>${caption}</figcaption></figure>` : ''}
    <div class="rival-text">
      <span class="rival-family">${rank ? `${t.engines.standings.rank} ${rank} · ` : ''}${m.family}</span>
      <span class="rival-name">${e?.name ?? id}</span>
      <span class="rival-idea">${e?.tagline ?? ''}</span>
      ${elo >= 0 ? `<span class="rival-elo"><span class="rival-bar"><i style="width:${Math.max(2, (elo / MAX_ELO) * 100)}%"></i></span><b>${elo}</b> Elo</span>` : ''}
    </div>
  </div>`;
}

/** Esfera de reloj: el arco llena la esfera según los minutos (raíz de min/30, para que la bala se vea). */
export function clockDial(p: ClockPreset): string {
  const R = 17;
  const C = 2 * Math.PI * R;
  let inner: string;
  if (!p.clock) {
    inner = `<text class="dial-inf" x="22" y="29">∞</text>`;
  } else {
    const f = p.id === 'custom' ? 0.6 : Math.min(1, Math.sqrt(p.clock.baseMs / 60_000 / 30));
    const dash = p.id === 'custom' ? 'stroke-dasharray="3 3"' : `stroke-dasharray="${(f * C).toFixed(1)} ${C.toFixed(1)}"`;
    inner = `<circle class="dial-arc" cx="22" cy="22" r="${R}" ${dash} transform="rotate(-90 22 22)"/>
      <line class="dial-hand" x1="22" y1="22" x2="22" y2="9"/><circle class="dial-pin" cx="22" cy="22" r="2"/>`;
  }
  return `<svg class="dial" viewBox="0 0 44 44" aria-hidden="true"><circle class="dial-face" cx="22" cy="22" r="${R}"/>${inner}</svg>`;
}

/** Botones de color: rey blanco, rey negro y los dos a medias para «al azar». */
export function colorIcon(c: 'white' | 'black' | 'random'): string {
  if (c === 'random')
    return `<span class="color-icon random" aria-hidden="true"><img src="${pieceUrl('wK')}" alt=""/><img src="${pieceUrl('bK')}" alt=""/></span>`;
  return `<span class="color-icon" aria-hidden="true"><img src="${pieceUrl(c === 'white' ? 'wK' : 'bK')}" alt=""/></span>`;
}

const SQ = (name: string) => ({ x: name.charCodeAt(0) - 97, y: 8 - Number(name[1]) });

/**
 * Tablero de muestra de las ayudas: la Italiana con la última jugada (…Bc5), las casillas del caballo de f3,
 * la flecha del motor (O-O, la jugada de NNUE), la barra de evaluación, las coordenadas, el panel de
 * análisis con la evaluación y la jugada de NNUE, y la gráfica (la curva de la Ópera), cada cosa visible solo si su ayuda está activa.
 */
export function aidsPreview(a: Aids): string {
  let sq = '';
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) if ((r + f) % 2) sq += `M${f} ${r}h1v1h-1z`;
  const last = a.lastMove
    ? ['f8', 'c5'].map((s) => `<rect class="ap-last" x="${SQ(s).x}" y="${SQ(s).y}" width="1" height="1"/>`).join('')
    : '';
  const sel = a.legalDots ? `<rect class="ap-sel" x="${SQ('f3').x}" y="${SQ('f3').y}" width="1" height="1"/>` : '';
  let pieces = '';
  for (const [i, code] of parsePlacement(PLAY.fen))
    pieces += `<image href="${pieceUrl(code)}" x="${i % 8}" y="${7 - Math.floor(i / 8)}" width="1" height="1"/>`;
  const dots = a.legalDots
    ? ['g5', 'h4', 'd4', 'g1'].map((s) => `<circle class="ap-dot" cx="${SQ(s).x + 0.5}" cy="${SQ(s).y + 0.5}" r="0.15"/>`).join('') +
      `<circle class="ap-ring" cx="${SQ('e5').x + 0.5}" cy="${SQ('e5').y + 0.5}" r="0.44"/>`
    : '';
  const arrow = a.arrows
    ? `<line class="ap-arrow" x1="4.5" y1="7.5" x2="6.05" y2="7.5"/><polygon class="ap-head" points="6.4,7.5 5.95,7.2 5.95,7.8"/>`
    : '';
  const coords = a.coords
    ? [...'abcdefgh'].map((c, i) => `<text class="ap-coord ${i % 2 ? 'on-dk' : 'on-lt'}" transform="translate(${i + 0.9} 7.93) scale(0.01)" text-anchor="end">${c}</text>`).join('') +
      [...'87654321'].map((n, i) => `<text class="ap-coord ${i % 2 ? 'on-lt' : 'on-dk'}" transform="translate(0.06 ${i + 0.24}) scale(0.01)">${n}</text>`).join('')
    : '';
  const board = `<svg class="ap-board" viewBox="0 0 8 8" aria-hidden="true"><rect width="8" height="8" class="ap-lt"/><path d="${sq}" class="ap-dk"/>${last}${sel}${pieces}${dots}${arrow}${coords}</svg>`;
  const white = Math.min(96, Math.max(4, 50 + (PLAY.evalCp / 400) * 50));
  const bar = `<span class="ap-evalbar${a.evalBar ? '' : ' off'}"><i style="height:${white}%"></i></span>`;
  // Gráfica: la curva de la Partida de la Ópera, como en el análisis
  const n = OPERA.evals.length - 1;
  const pts = OPERA.evals
    .map((v, i) => `${((i / n) * 100).toFixed(1)},${(20 - (Math.min(1000, v === 'M' ? 1000 : v) / 1000) * 18).toFixed(1)}`)
    .join(' ');
  return `<div class="ap" aria-hidden="true">
    <div class="ap-row">${bar}${board}</div>
    <p class="ap-analysis${a.analysis ? '' : ' off'}"><b>+${fmt(PLAY.evalCp / 100, 2)}</b> ${PLAY.hintSan}</p>
    <svg class="ap-graph${a.graph ? '' : ' off'}" viewBox="0 0 100 22" preserveAspectRatio="none"><line x1="0" y1="20" x2="100" y2="20"/><polyline points="${pts}"/></svg>
  </div>`;
}

/** Vista previa de la posición inicial elegida. */
export function positionPreview(fen: string, label: string): string {
  return `<figure class="start-preview">${diagramSvg(fen, [], label)}<figcaption>${label}</figcaption></figure>`;
}
