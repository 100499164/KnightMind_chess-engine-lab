// Presentación inicial: unos segundos a pantalla completa en los que KnightMind cuenta qué es la página
// antes de abrir la portada. Se puede saltar (botón, Escape o Intro) y solo sale una vez por sesión.
import { mascotSvg, setMood, type Mood } from '../brand/mascot';
import { ENGINE_CONTENT } from '../data/engines';
import { metaFor } from '../engine/meta';
import { reducedMotion } from './motion';

const SEEN_KEY = 'intro-seen';

interface Scene {
  mood: Mood;
  title: string;
  /** HTML de apoyo bajo el titular. */
  extra: string;
  ms: number;
}

function scenes(): Scene[] {
  const chips = ENGINE_CONTENT.map(
    (e, i) => `<span class="intro-chip" style="--engine-accent:${metaFor(e.id).accent}; --i:${i}">${e.name}</span>`,
  ).join('');
  return [
    { mood: 'happy', title: 'Hola, soy <em>KnightMind</em>.', extra: '<p>Te enseño mi laboratorio de ajedrez en unos segundos.</p>', ms: 2600 },
    { mood: 'think', title: 'Aquí viven <em>diez motores</em> de ajedrez.', extra: `<div class="intro-chips">${chips}</div>`, ms: 3200 },
    {
      mood: 'idea',
      title: 'Escritos desde cero en <em>C++</em>…',
      extra: `<div class="intro-flow"><span>C++20</span><i></i><span>WebAssembly</span><i></i><span>tu navegador</span></div>
        <p>Sin servidores: piensan en tu propio ordenador.</p>`,
      ms: 3000,
    },
    {
      mood: 'focus',
      title: '…y algunos <em>aprendieron solos</em>.',
      extra: '<p>Redes neuronales entrenadas con <b>25,5 millones</b> de posiciones jugadas contra sí mismas, y una evaluación descubierta por evolución.</p>',
      ms: 3000,
    },
    {
      mood: 'smug',
      title: '¿Te atreves a <em>jugar contra ellos</em>?',
      extra: '<div class="intro-modes"><span>Contra un motor</span><span>Motor contra motor</span><span>A ciegas</span></div>',
      ms: 2800,
    },
  ];
}

export function introSeen(): boolean {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** Reproduce la presentación. La promesa se resuelve cuando la portada queda a la vista. */
export function playIntro(): Promise<void> {
  try {
    sessionStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* sin almacenamiento: se verá en cada visita */
  }
  if (reducedMotion()) return Promise.resolve();

  const list = scenes();
  const root = document.createElement('div');
  root.className = 'intro';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Presentación de KnightMind');
  root.innerHTML = `
    <div class="intro-board" aria-hidden="true">${Array.from({ length: 64 }, (_, i) => `<i style="--i:${(i % 8) + Math.floor(i / 8)}" class="${(i + Math.floor(i / 8)) % 2 ? 'dark' : ''}"></i>`).join('')}</div>
    <div class="intro-glow" aria-hidden="true"></div>
    <div class="intro-stage">
      <div class="intro-mascot">${mascotSvg({ mood: 'happy', className: 'alive' })}</div>
      <div class="intro-scenes" aria-live="polite">
        ${list.map((s, i) => `<section class="intro-scene" data-scene="${i}"><h2 class="display">${s.title}</h2>${s.extra}</section>`).join('')}
        <section class="intro-scene intro-logo" data-scene="${list.length}">
          <span class="wordmark">Knight<b>Mind</b></span><span class="intro-sub">Chess engine lab</span>
        </section>
      </div>
    </div>
    <button type="button" class="intro-skip">Saltar intro <span aria-hidden="true">→</span></button>
    <div class="intro-progress" aria-hidden="true">${list.map(() => '<span><i></i></span>').join('')}</div>`;
  document.body.appendChild(root);
  document.body.classList.add('intro-on');

  const svg = root.querySelector('.intro-mascot .mascot');
  const sceneEls = [...root.querySelectorAll<HTMLElement>('.intro-scene')];
  const bars = [...root.querySelectorAll<HTMLElement>('.intro-progress i')];
  const skip = root.querySelector<HTMLButtonElement>('.intro-skip')!;
  skip.focus({ preventScroll: true });

  return new Promise((resolve) => {
    let timer = 0;
    let done = false;

    const show = (i: number) => {
      sceneEls.forEach((el, k) => {
        el.classList.toggle('active', k === i);
        el.classList.toggle('past', k < i);
      });
      bars.forEach((b, k) => {
        b.style.transition = 'none';
        b.style.width = k < i ? '100%' : '0%';
        if (k === i) {
          void b.offsetWidth;
          b.style.transition = `width ${list[i].ms}ms linear`;
          b.style.width = '100%';
        }
      });
      if (i < list.length) {
        setMood(svg, list[i].mood);
        timer = window.setTimeout(() => show(i + 1), list[i].ms);
      } else {
        // Escena final: el logo, y la portada se abre detrás
        root.classList.add('logo');
        setMood(svg, 'happy');
        timer = window.setTimeout(finish, 1700);
      }
    };

    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      root.classList.add('leaving');
      document.body.classList.remove('intro-on');
      resolve();
      setTimeout(() => root.remove(), 900);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);
    skip.addEventListener('click', finish);
    // La primera escena espera a que el tablero termine de montarse
    timer = window.setTimeout(() => show(0), 900);
  });
}
