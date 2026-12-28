// Pequeñas utilidades de animación para las páginas editoriales: aparición al hacer scroll, contadores
// y foco que sigue al puntero. Todo respeta prefers-reduced-motion.
import { fmt } from '../i18n';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Añade la clase `in` a cada `.reveal` cuando entra en pantalla (una sola vez). */
export function observeReveals(root: ParentNode) {
  const items = [...root.querySelectorAll<HTMLElement>('.reveal:not(.in)')];
  if (reducedMotion() || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add('in');
        io.unobserve(e.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
  );
  items.forEach((el) => io.observe(el));
}

/** Cuenta hasta el valor de `data-count` cuando el número aparece. Respeta decimales con coma. */
export function observeCounters(root: ParentNode) {
  const items = [...root.querySelectorAll<HTMLElement>('[data-count]')];
  const render = (el: HTMLElement, v: number) => {
    const decimals = Number(el.dataset.decimals ?? 0);
    el.textContent = fmt(v, decimals) + (el.dataset.suffix ?? '');
  };
  if (reducedMotion() || !('IntersectionObserver' in window)) {
    items.forEach((el) => render(el, Number(el.dataset.count)));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const el = e.target as HTMLElement;
        const target = Number(el.dataset.count);
        const start = performance.now();
        const step = (t: number) => {
          const k = Math.min(1, (t - start) / 1400);
          render(el, target * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    },
    { threshold: 0.6 },
  );
  items.forEach((el) => {
    render(el, 0);
    io.observe(el);
  });
}

/** Expone la posición del puntero dentro de cada tarjeta como --mx/--my (para un halo que la sigue). */
export function spotlight(root: ParentNode, selector: string) {
  root.querySelectorAll<HTMLElement>(selector).forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`);
      card.style.setProperty('--my', `${e.clientY - r.top}px`);
    });
  });
}
