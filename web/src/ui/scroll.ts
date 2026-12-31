// Desplazamiento dentro de una lista con su propia barra de scroll.

/**
 * Deja `el` a la vista dentro de `list` moviendo solo la lista: scrollIntoView también movería la
 * página, y en móvil eso hace saltar la vista con cada jugada.
 */
export function scrollListTo(list: HTMLElement, el: HTMLElement | null) {
  if (!el) return;
  const top = el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
  if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = top - list.clientHeight / 2;
  }
}
