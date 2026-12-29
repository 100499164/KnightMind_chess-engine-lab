// Widgets de análisis: barra de evaluación, gráfica de la partida y formato de puntuaciones.

/** Evaluación desde el punto de vista de las blancas (mate 0: ya hay mate y el signo de cp dice quién lo dio). */
export interface WhiteEval {
  cp: number;
  mate: number | null;
}

/** Fracción de la barra para las blancas (0..1), con una sigmoide para comprimir ventajas grandes. */
export function whiteShare(e: WhiteEval): number {
  if (e.mate !== null) return e.mate > 0 || (e.mate === 0 && e.cp > 0) ? 1 : 0;
  return 1 / (1 + Math.exp(-e.cp / 280));
}

export function formatEval(e: WhiteEval): string {
  if (e.mate === 0) return e.cp > 0 ? '1-0' : '0-1';
  if (e.mate !== null) return `${e.mate > 0 ? '' : '-'}M${Math.abs(e.mate)}`;
  const v = e.cp / 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
}

export function formatNumber(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} G`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} k`;
  return String(n);
}

export class EvalBar {
  private readonly fill: HTMLElement;
  private readonly label: HTMLElement;

  constructor(private readonly root: HTMLElement) {
    root.classList.add('evalbar');
    root.innerHTML = '<div class="evalbar-fill"></div><span class="evalbar-label">0.0</span>';
    this.fill = root.querySelector('.evalbar-fill')!;
    this.label = root.querySelector('.evalbar-label')!;
  }

  set(e: WhiteEval | null, flipped: boolean) {
    this.root.classList.toggle('flipped', flipped);
    const share = e ? whiteShare(e) : 0.5;
    this.fill.style.height = `${share * 100}%`;
    const text = e ? formatEval(e).replace('+', '') : '0.0';
    this.label.textContent = e && e.mate === null ? (Math.abs(e.cp) >= 1000 ? (e.cp / 100).toFixed(0) : (e.cp / 100).toFixed(1)) : text;
    // La etiqueta va en el extremo del bando que va ganando
    const whiteAhead = share >= 0.5;
    this.label.classList.toggle('at-white', whiteAhead);
    this.label.classList.toggle('at-black', !whiteAhead);
  }
}

let graphCount = 0;

/** Gráfica de evaluación por jugada (SVG). Haz clic en un punto para ir a esa jugada. */
export interface GraphMark {
  index: number;
  className: string;
  label: string;
}

export class EvalGraph {
  private readonly svg: SVGSVGElement;
  private readonly uid = `g${++graphCount}`; // ids de los recortes únicos aunque haya varias gráficas
  private values: (WhiteEval | null)[] = [];
  private cursor = -1;
  private marks: GraphMark[] = [];
  private readonly marksEl: HTMLElement;

  constructor(root: HTMLElement, private readonly onSelect: (ply: number) => void) {
    root.classList.add('evalgraph-wrap');
    this.marksEl = document.createElement('div');
    this.marksEl.className = 'graph-marks';
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 300 100');
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.svg.classList.add('evalgraph');
    root.append(this.svg, this.marksEl);
    this.svg.addEventListener('click', (e) => {
      if (this.values.length < 1) return;
      const rect = this.svg.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const ply = Math.round(x * Math.max(this.values.length - 1, 1));
      this.onSelect(Math.min(Math.max(ply, 0), this.values.length - 1));
    });
  }

  /**
   * values[i] = evaluación tras la jugada i (null si no se conoce: se arrastra la anterior). `marks` pinta
   * puntos en jugadas concretas (p. ej. los momentos clave del análisis, con la clase CSS de su tipo).
   */
  set(values: (WhiteEval | null)[], cursor: number, marks: GraphMark[] = []) {
    this.values = values;
    this.cursor = cursor;
    this.marks = marks;
    this.render();
  }

  private render() {
    const n = this.values.length;
    const W = 300;
    const H = 100;
    let path = '';
    let last: WhiteEval = { cp: 0, mate: null };
    const points: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      last = this.values[i] ?? last;
      const x = n > 1 ? (i / (n - 1)) * W : W / 2;
      const y = (1 - whiteShare(last)) * H;
      points.push([x, y]);
    }
    if (points.length) {
      path = `M0,${H / 2} ` + points.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ` L${W},${H / 2}`;
    }
    const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    const cx = this.cursor >= 0 && this.cursor < points.length ? points[this.cursor][0] : -10;

    this.svg.innerHTML = `
      <defs>
        <clipPath id="${this.uid}-top"><rect x="0" y="0" width="${W}" height="${H / 2}" /></clipPath>
        <clipPath id="${this.uid}-bottom"><rect x="0" y="${H / 2}" width="${W}" height="${H / 2}" /></clipPath>
      </defs>
      <rect class="graph-bg" x="0" y="0" width="${W}" height="${H}" />
      ${path ? `<path class="graph-area white" d="${path} Z" clip-path="url(#${this.uid}-top)" />
      <path class="graph-area black" d="${path} Z" clip-path="url(#${this.uid}-bottom)" />` : ''}
      <line class="graph-mid" x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" />
      ${line ? `<path class="graph-line" d="${line}" vector-effect="non-scaling-stroke" />` : ''}
      <line class="graph-cursor" x1="${cx}" y1="0" x2="${cx}" y2="${H}" vector-effect="non-scaling-stroke" />`;
    // Los puntos van en HTML encima del SVG para que no se deformen con el escalado de la gráfica
    this.marksEl.innerHTML = this.marks
      .filter((m) => m.index < points.length)
      .map((m) => {
        const [x, y] = points[m.index];
        return `<span class="graph-mark ${m.className}" style="left:${(x / W) * 100}%;top:${(y / H) * 100}%" title="${m.label}"></span>`;
      })
      .join('');
  }
}
