// Router mínimo por hash (#/ruta?param=valor): funciona en GitHub Pages sin configurar el servidor.

export type Route =
  | { view: 'home' }
  | { view: 'engines' }
  | { view: 'engine'; id: string }
  | { view: 'play'; params: URLSearchParams }
  | { view: 'review' }
  | { view: 'puzzles' };

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(query);
  if (parts[0] === 'motores' && parts[1]) return { view: 'engine', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'motores') return { view: 'engines' };
  if (parts[0] === 'jugar') return { view: 'play', params };
  if (parts[0] === 'analisis') return { view: 'review' };
  if (parts[0] === 'puzles') return { view: 'puzzles' };
  return { view: 'home' };
}

export function onRouteChange(handler: (route: Route) => void) {
  const fire = () => handler(parseRoute(location.hash));
  window.addEventListener('hashchange', fire);
  fire();
}

export function navigate(hash: string) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
