// Índice de motores (#/motores) y ficha de cada uno (#/motores/:id).
import { fmt, t } from '../i18n';
import { ENGINE_CONTENT, contentFor, type EngineContent } from '../data/engines';
import { explainerSection } from '../explainers/studio';
import evolution from '../data/evolution.json';
import { MAX_ELO, RESULTS, resultFor } from '../data/results';
import { metaFor } from '../engine/meta';
import { renderEvolution } from '../ui/charts';
import { diagramSvg } from '../ui/diagram';
import { pseudoHtml } from '../ui/pseudo';
import { DIAGRAMS } from '../data/diagrams';

export const countWord = (n: number) => t.engines.numbers[n] ?? String(n);


export function renderEnginesIndex(root: HTMLElement) {
  root.innerHTML = `
    <section class="page-head container">
      <span class="eyebrow">${t.engines.indexEyebrow}</span>
      <h1 class="page-title display">${t.engines.indexTitle}</h1>
      <p class="section-lead">${t.engines.indexLead}</p>
    </section>
    <section class="container engine-index">
      ${standingsTable()}
      <p class="footnote">${TOURNAMENT_NOTE()}</p>
    </section>`;
}

export function renderEnginePage(root: HTMLElement, id: string): boolean {
  const e = contentFor(id);
  if (!e) return false;
  const m = metaFor(id);
  const i = ENGINE_CONTENT.indexOf(e);
  const prev = ENGINE_CONTENT[i - 1];
  const next = ENGINE_CONTENT[i + 1];
  const diagram = DIAGRAMS[id];
  const caption = t.engines.diagrams[id] ?? '';
  root.innerHTML = `
    <article class="engine-page" style="--engine-accent:${m.accent}">
      <header class="engine-hero container">
        <div class="engine-hero-text">
          <a class="crumb" href="#/motores">${t.engines.all}</a>
          <span class="engine-family"><abbr title="${t.engines.standings.rankTitle}">${t.engines.standings.rank}</abbr> ${i + 1} · ${m.family}</span>
          <h1 class="engine-title display">${e.name}</h1>
          <p class="engine-tagline">${e.tagline}</p>
          <div class="hero-actions">
            <a class="btn primary large" href="#/jugar?rival=${e.id}">${t.engines.playAgainst(e.name)} <span class="arrow-right">→</span></a>
            <a class="text-link" href="#/jugar?modo=eve&blancas=${e.id}">${t.engines.compete} <span class="arrow-right">→</span></a>
          </div>
        </div>
        ${diagram ? `<figure class="engine-diagram">${diagramSvg(diagram.fen, diagram.arrows, `${e.name}: ${caption}`)}<figcaption>${caption}</figcaption></figure>` : ''}
      </header>

      <section class="container engine-body">
        <div class="engine-prose">
          ${e.body.map((p) => `<p>${p}</p>`).join('')}
          <figure class="algo" aria-labelledby="algo-title">
            <figcaption id="algo-title" class="algo-head"><b>${t.engines.algorithmLabel} ${i + 1}</b> ${t.engines.algorithm(e.name)}</figcaption>
            ${pseudoHtml(e.pseudo)}
          </figure>
          ${id === 'evolved' ? `<figure class="engine-figure"><h2>${t.engines.evoTitle}</h2>
            <p>${t.engines.evoNote(evolution.generations[1]?.gen ?? 1, evolution.settings.anchorGames, evolution.settings.nodes)}</p>
            <div id="evo-chart"></div></figure>` : ''}
          <div class="verdict">
            <div><span class="verdict-label"><b class="mark good" aria-hidden="true">!</b>${t.engines.strong}</span><p>${e.strong}</p></div>
            <div><span class="verdict-label"><b class="mark bad" aria-hidden="true">?</b>${t.engines.weak}</span><p>${e.weak}</p></div>
          </div>
        </div>
        <aside class="engine-side">
          <dl class="spec engine-spec" aria-label="${t.landing.specLabel}">
            ${resultFor(id) ? `<div><dt>${t.engines.tournamentElo}</dt><dd class="num">${resultFor(id)!.elo} <small>${t.engines.of(MAX_ELO)}</small></dd></div>` : ''}
            ${e.facts.map((f) => `<div><dt>${f.label}</dt><dd class="num">${f.value}</dd></div>`).join('')}
          </dl>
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

/**
 * Catálogo de motores en orden de fuerza, al estilo de un libro de ajedrez: cada fila lleva un diagrama con
 * la posición que mejor retrata al motor y su jugada, el nombre con su idea, la familia, los puntos y el Elo
 * con una barra fina del color del motor. Toda la fila lleva a la ficha.
 */
export function standingsTable(): string {
  const sorted = [...RESULTS.engines].sort((a, b) => b.elo - a.elo);
  const rows = sorted
    .map((r, i) => {
      const e = contentFor(r.id);
      if (!e) return '';
      const m = metaFor(r.id);
      const d = DIAGRAMS[r.id];
      const caption = t.engines.diagrams[r.id] ?? '';
      const points = r.points % 1 ? fmt(r.points, 1) : String(r.points);
      return `<tr style="--engine-accent:${m.accent}; --elo:${Math.max(0.8, (r.elo / MAX_ELO) * 100).toFixed(1)}%">
          <td class="st-rank">${i + 1}</td>
          <td class="st-diagram">${d ? diagramSvg(d.fen, d.arrows, `${e.name}: ${caption}`) : ''}</td>
          <th scope="row" class="st-engine"><a class="st-name display" href="#/motores/${r.id}">${e.name}</a><span class="st-idea">${e.tagline}</span>${caption ? `<span class="st-move">${caption}</span>` : ''}</th>
          <td class="st-family">${m.family}</td>
          <td class="st-points num">${points}<small>/${r.games}</small></td>
          <td class="st-elo num"><span class="st-bar" aria-hidden="true"><i></i></span>${r.elo}</td>
        </tr>`;
    })
    .join('');
  const s = t.engines.standings;
  return `<table class="standings">
      <caption class="visually-hidden">${s.caption}</caption>
      <thead><tr>
        <th scope="col" class="st-rank"><abbr title="${s.rankTitle}">${s.rank}</abbr></th>
        <th scope="col" class="st-diagram"><span class="visually-hidden">${s.diagram}</span></th>
        <th scope="col">${t.common.engine}</th>
        <th scope="col" class="st-family">${s.family}</th>
        <th scope="col" class="st-points">${t.common.points}</th>
        <th scope="col" class="st-elo">Elo</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

export const TOURNAMENT_NOTE = () => t.engines.tournamentNote(RESULTS.gamesPerPair, RESULTS.movetimeMs);
