// Índice de motores (#/motores) y ficha de cada uno (#/motores/:id).
import { ENGINE_CONTENT, contentFor, type EngineContent } from '../data/engines';
import { explainerSection } from './explainers';
import evolution from '../data/evolution.json';
import { MAX_ELO, RESULTS, resultFor } from '../data/results';
import { metaFor } from '../engine/meta';
import { renderEvolution } from '../ui/charts';

const NUMBERS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
export const countWord = (n: number) => NUMBERS[n] ?? String(n);
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function renderEnginesIndex(root: HTMLElement) {
  const cards = ENGINE_CONTENT.map((e, i) => {
    const m = metaFor(e.id);
    return `
      <a class="engine-tile" href="#/motores/${e.id}" style="--engine-accent:${m.accent}">
        <span class="tile-top"><span class="engine-family">${m.family}</span><span class="num tile-num">${String(i + 1).padStart(2, '0')}</span></span>
        <span class="tile-name display">${e.name}</span>
        <span class="tile-tagline">${e.tagline}</span>
        <span class="tile-facts">${eloFact(e.id)}${e.facts
          .slice(0, 1)
          .map((f) => `<span><small>${f.label}</small>${f.value}</span>`)
          .join('')}</span>
        <span class="tile-more">Leer la ficha <span class="arrow-right">→</span></span>
      </a>`;
  }).join('');

  root.innerHTML = `
    <section class="page-head container">
      <span class="eyebrow">Los motores</span>
      <h1 class="page-title display">${cap(countWord(ENGINE_CONTENT.length).replace('una', 'un'))} ideas, <em>un tablero</em>.</h1>
      <p class="section-lead">Cada ficha explica cómo piensa el motor, qué ve y qué no ve, con las cifras medidas en
        este mismo proyecto. Ordenados de más débil a más fuerte según un torneo todos contra todos.</p>
    </section>
    <section class="container engine-grid">${cards}</section>`;
}

export function renderEnginePage(root: HTMLElement, id: string): boolean {
  const e = contentFor(id);
  if (!e) return false;
  const m = metaFor(id);
  const i = ENGINE_CONTENT.indexOf(e);
  const prev = ENGINE_CONTENT[i - 1];
  const next = ENGINE_CONTENT[i + 1];
  root.innerHTML = `
    <article class="engine-page" style="--engine-accent:${m.accent}">
      <header class="engine-hero container">
        <a class="crumb" href="#/motores">← Todos los motores</a>
        <span class="engine-family">${String(i + 1).padStart(2, '0')} · ${m.family}</span>
        <h1 class="engine-title display">${e.name}</h1>
        <p class="engine-tagline display">${e.tagline}</p>
        <div class="hero-actions">
          <a class="btn primary large" href="#/jugar?rival=${e.id}">Jugar contra ${e.name} <span class="arrow-right">→</span></a>
          <a class="btn large" href="#/jugar?modo=eve&blancas=${e.id}">Ponerlo a competir</a>
        </div>
      </header>

      <section class="container facts-row">
        ${resultFor(id) ? `<div><span>Elo en el torneo</span><b>${resultFor(id)!.elo} <small>de ${MAX_ELO}</small></b></div>` : ''}
        ${e.facts.map((f) => `<div><span>${f.label}</span><b>${f.value}</b></div>`).join('')}
      </section>

      <section class="container engine-body">
        <div class="engine-prose">
          ${e.body.map((p) => `<p>${p}</p>`).join('')}
          ${id === 'evolved' ? `<figure class="engine-figure"><h2>Puntuación del mejor genoma contra la evaluación clásica, por generación</h2>
            <p>Medida cada ${evolution.generations[1]?.gen ?? 1} generaciones en ${evolution.settings.anchorGames} partidas a ${evolution.settings.nodes} nodos por jugada. El 50 % es empatar con ella.</p>
            <div id="evo-chart"></div></figure>` : ''}
          <div class="verdict">
            <div><span class="verdict-label">Lo que hace bien</span><p>${e.strong}</p></div>
            <div><span class="verdict-label">Lo que se le escapa</span><p>${e.weak}</p></div>
          </div>
        </div>
        <aside class="engine-code">
          <span class="panel-title">El algoritmo, en pocas líneas</span>
          <pre><code>${escape(e.pseudo)}</code></pre>
        </aside>
      </section>

      ${explainerSection(id)}

      <nav class="container engine-pager">
        ${prev ? pagerLink(prev, 'Anterior', 'prev') : '<span></span>'}
        ${next ? pagerLink(next, 'Siguiente', 'next') : '<span></span>'}
      </nav>
    </article>`;
  const chart = root.querySelector<HTMLElement>('#evo-chart');
  if (chart) renderEvolution(chart, evolution.generations);
  return true;
}

function pagerLink(e: EngineContent, label: string, cls: string): string {
  return `<a class="pager ${cls}" href="#/motores/${e.id}" style="--engine-accent:${metaFor(e.id).accent}">
      <span>${label}</span><b class="display">${e.name}</b></a>`;
}

function eloFact(id: string): string {
  const r = resultFor(id);
  return r ? `<span><small>Elo</small>${r.elo}</span>` : '';
}

export const TOURNAMENT_NOTE = () =>
  `Torneo todos contra todos: ${RESULTS.gamesPerPair} partidas por emparejamiento a ${RESULTS.movetimeMs} ms por jugada, desde aperturas aleatorias jugadas con ambos colores. Elo relativo estimado por máxima verosimilitud, con el motor aleatorio en 0.`;
