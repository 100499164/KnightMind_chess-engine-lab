// Índice de motores (#/motores) y ficha de cada uno (#/motores/:id).
import { fmt, t } from '../i18n';
import { ENGINE_CONTENT, contentFor, type EngineContent } from '../data/engines';
import { explainerSection } from '../explainers/studio';
import evolution from '../data/evolution.json';
import { MAX_ELO, RESULTS, resultFor } from '../data/results';
import { metaFor } from '../engine/meta';
import { renderEvolution } from '../ui/charts';

export const countWord = (n: number) => t.engines.numbers[n] ?? String(n);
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
        <span class="tile-more">${t.common.readMore} <span class="arrow-right">→</span></span>
      </a>`;
  }).join('');

  root.innerHTML = `
    <section class="page-head container">
      <span class="eyebrow">${t.engines.indexEyebrow}</span>
      <h1 class="page-title display">${t.engines.indexTitle(cap(countWord(ENGINE_CONTENT.length)))}</h1>
      <p class="section-lead">${t.engines.indexLead}</p>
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
        <a class="crumb" href="#/motores">${t.engines.all}</a>
        <span class="engine-family">${String(i + 1).padStart(2, '0')} · ${m.family}</span>
        <h1 class="engine-title display">${e.name}</h1>
        <p class="engine-tagline display">${e.tagline}</p>
        <div class="hero-actions">
          <a class="btn primary large" href="#/jugar?rival=${e.id}">${t.engines.playAgainst(e.name)} <span class="arrow-right">→</span></a>
          <a class="btn large" href="#/jugar?modo=eve&blancas=${e.id}">${t.engines.compete}</a>
        </div>
      </header>

      <section class="container facts-row">
        ${resultFor(id) ? `<div><span>${t.engines.tournamentElo}</span><b>${resultFor(id)!.elo} <small>${t.engines.of(MAX_ELO)}</small></b></div>` : ''}
        ${e.facts.map((f) => `<div><span>${f.label}</span><b>${f.value}</b></div>`).join('')}
      </section>

      <section class="container engine-body">
        <div class="engine-prose">
          ${e.body.map((p) => `<p>${p}</p>`).join('')}
          ${id === 'evolved' ? `<figure class="engine-figure"><h2>${t.engines.evoTitle}</h2>
            <p>${t.engines.evoNote(evolution.generations[1]?.gen ?? 1, evolution.settings.anchorGames, evolution.settings.nodes)}</p>
            <div id="evo-chart"></div></figure>` : ''}
          <div class="verdict">
            <div><span class="verdict-label">${t.engines.strong}</span><p>${e.strong}</p></div>
            <div><span class="verdict-label">${t.engines.weak}</span><p>${e.weak}</p></div>
          </div>
        </div>
        <aside class="engine-code">
          <span class="panel-title">${t.engines.algorithm}</span>
          <pre><code>${escape(e.pseudo)}</code></pre>
        </aside>
      </section>

      ${explainerSection(id)}

      <nav class="container engine-pager">
        ${prev ? pagerLink(prev, t.common.prev, 'prev') : '<span></span>'}
        ${next ? pagerLink(next, t.common.next, 'next') : '<span></span>'}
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

/**
 * Clasificación del torneo como una tabla de verdad, al estilo de las de un libro de ajedrez: puesto, motor
 * con su idea en una línea, familia, puntos y Elo con una barra fina del color del motor. Cada fila lleva a
 * la ficha. Con `fact` añade la cifra clave de cada motor (índice de motores).
 */
export function standingsTable({ fact = false } = {}): string {
  const sorted = [...RESULTS.engines].sort((a, b) => b.elo - a.elo);
  const rows = sorted
    .map((r, i) => {
      const e = contentFor(r.id);
      if (!e) return '';
      const m = metaFor(r.id);
      const key = e.facts[0];
      const points = r.points % 1 ? fmt(r.points, 1) : String(r.points);
      return `<tr style="--engine-accent:${m.accent}; --elo:${Math.max(0.8, (r.elo / MAX_ELO) * 100).toFixed(1)}%">
          <td class="st-rank">${i + 1}</td>
          <th scope="row" class="st-engine"><a class="st-name display" href="#/motores/${r.id}">${e.name}</a><span class="st-idea">${e.tagline}</span></th>
          <td class="st-family">${m.family}</td>
          ${fact ? `<td class="st-fact">${key ? `<small>${key.label}</small>${key.value}` : ''}</td>` : ''}
          <td class="st-points num">${points}<small>/${r.games}</small></td>
          <td class="st-elo num"><span class="st-bar" aria-hidden="true"><i></i></span>${r.elo}</td>
        </tr>`;
    })
    .join('');
  const s = t.engines.standings;
  return `<table class="standings${fact ? ' with-fact' : ''}">
      <caption class="visually-hidden">${s.caption}</caption>
      <thead><tr>
        <th scope="col" class="st-rank"><abbr title="${s.rankTitle}">${s.rank}</abbr></th>
        <th scope="col">${t.common.engine}</th>
        <th scope="col" class="st-family">${s.family}</th>
        ${fact ? `<th scope="col" class="st-fact">${s.fact}</th>` : ''}
        <th scope="col" class="st-points">${t.common.points}</th>
        <th scope="col" class="st-elo">Elo</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

export const TOURNAMENT_NOTE = () => t.engines.tournamentNote(RESULTS.gamesPerPair, RESULTS.movetimeMs);
