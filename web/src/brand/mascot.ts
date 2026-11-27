// KnightMind, la mascota: un caballo robot dibujado en SVG. Todas las expresiones viven en el mismo
// dibujo y se eligen con el atributo data-mood, así se puede cambiar de humor sin volver a pintar.

export type Mood = 'idle' | 'happy' | 'think' | 'idea' | 'smug' | 'focus' | 'sad' | 'wow';

let uid = 0;

export interface MascotOptions {
  mood?: Mood;
  className?: string;
  /** Texto alternativo; sin él la mascota es decorativa. */
  label?: string;
  /** Dibuja solo la cabeza, sin collar ni accesorios (iconos pequeños). */
  compact?: boolean;
}

export function mascotSvg({ mood = 'idle', className = '', label, compact = false }: MascotOptions = {}): string {
  // Los degradados necesitan ids únicos: si dos SVG comparten id y el primero está oculto, el segundo no se pinta
  const p = `km${++uid}`;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true" focusable="false"';
  return `
<svg class="mascot ${className}" data-mood="${mood}" viewBox="0 0 240 240" ${a11y}>
  <defs>
    <linearGradient id="${p}-shell" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#c6d1e6"/>
    </linearGradient>
    <linearGradient id="${p}-mane" x1="1" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2ee6ff"/><stop offset="1" stop-color="#1d4ed8"/>
    </linearGradient>
    <radialGradient id="${p}-eye" cx="0.5" cy="0.5" r="0.6">
      <stop offset="0" stop-color="#f0fdff"/><stop offset="0.45" stop-color="#5eeaff"/><stop offset="1" stop-color="#06b6d4"/>
    </radialGradient>
  </defs>
  <g class="km-body">
    <g class="km-mane">
      <path fill="url(#${p}-mane)" stroke="#0a1430" stroke-width="3" stroke-linejoin="round"
        d="M112 56 C92 40 66 38 44 50 C62 54 74 62 82 72 C60 68 38 76 24 94 C46 92 62 96 74 106 C52 108 34 122 26 142 C46 134 64 134 76 140 C58 150 48 166 46 186 C62 174 76 170 88 172 C80 182 78 192 80 200 L100 186 Z"/>
      <g fill="none" stroke="#8ff6ff" stroke-width="2.2" stroke-linecap="round" opacity=".7">
        <path d="M58 52 C72 54 84 62 92 72"/><path d="M40 90 C58 88 72 94 82 104"/><path d="M40 136 C56 132 70 134 82 142"/>
      </g>
    </g>
    <g stroke="#0a1430" stroke-width="3.5" stroke-linejoin="round">
      <path class="km-ear km-ear-back" fill="url(#${p}-shell)" d="M104 70 C100 50 100 30 106 14 C118 26 128 42 132 58 Z"/>
      <path fill="#16233f" stroke="none" d="M110 58 C108 46 108 36 110 28 C116 36 121 46 123 54 Z"/>
      <path fill="url(#${p}-shell)" d="M92 112 C92 82 104 60 124 54 L168 70 C188 80 204 98 210 116 C213 126 208 136 198 138 L160 140 C150 141 144 148 140 158 L136 192 L88 192 C82 162 84 134 92 112 Z"/>
      <path class="km-ear km-ear-front" fill="url(#${p}-shell)" d="M124 60 C128 40 136 22 148 8 C156 26 158 48 156 68 Z"/>
      <path fill="#16233f" stroke="none" d="M133 58 C135 46 140 34 146 24 C149 36 150 50 149 62 Z"/>
      <path fill="#a9b6cf" stroke="none" opacity=".55" d="M140 158 L136 190 L96 190 C104 176 120 166 140 158 Z"/>
      <path fill="none" stroke="#b9c4da" stroke-width="2" d="M128 62 C140 64 154 70 164 76"/>
      <path class="km-visor" fill="#0d1a33" d="M116 80 L176 82 C192 86 202 96 204 108 L132 110 C120 104 114 94 116 80 Z"/>
      <path fill="none" stroke="#9aa8c4" stroke-width="2" d="M170 116 C180 122 190 124 200 124"/>
      <circle cx="200" cy="129" r="2.6" fill="#16233f" stroke="none"/>
      ${compact ? '' : `<path fill="#1d4ed8" d="M86 176 L138 176 L136 194 L88 194 Z"/>
      <path fill="none" stroke="#2ee6ff" stroke-width="2.5" d="M90 184 L134 184"/>`}
      <g class="km-phone">
        <circle cx="112" cy="126" r="21" fill="#0d1a33"/>
        <circle cx="112" cy="126" r="14" fill="#13254a" stroke="#2ee6ff" stroke-width="2.5"/>
        <path fill="#5eeaff" stroke="none" d="M105 134 L119 134 L117 130 L116 123 L118 121 L118 116 L115.5 116 L115.5 118 L113.2 118 L113.2 116 L110.8 116 L110.8 118 L108.5 118 L108.5 116 L106 116 L106 121 L108 123 L107 130 Z"/>
      </g>
    </g>
    <g class="km-eyes" fill="url(#${p}-eye)" stroke="url(#${p}-eye)" stroke-linecap="round" stroke-linejoin="round">
      <path class="km-eye e-idle" stroke="none" d="M152 96 C158 88 172 88 180 94 C174 102 160 104 152 96 Z"/>
      <path class="km-eye e-focus" stroke="none" d="M150 88 L182 95 C174 102 158 101 150 88 Z"/>
      <path class="km-eye e-happy" fill="none" stroke-width="5" d="M154 99 Q166 84 179 97"/>
      <path class="km-eye e-smug" stroke="none" d="M151 95 L181 92 C174 101 160 102 151 95 Z"/>
      <path class="km-eye e-think" stroke="none" d="M158 92 C162 86 172 86 178 90 C174 96 164 97 158 92 Z"/>
      <ellipse class="km-eye e-wide" stroke="none" cx="166" cy="95" rx="10" ry="9"/>
      <path class="km-eye e-sad" stroke="none" d="M151 98 L180 89 C177 100 162 105 151 98 Z"/>
    </g>
  </g>
  ${compact ? '' : props()}
</svg>`;
}

function props(): string {
  return `
  <g class="km-prop km-question" fill="#5eeaff" font-family="system-ui, sans-serif" font-weight="800">
    <text x="196" y="58" font-size="40">?</text>
  </g>
  <g class="km-prop km-bulb">
    <g stroke="#fde68a" stroke-width="3" stroke-linecap="round">
      <path d="M206 14 V6"/><path d="M226 22 L232 16"/><path d="M186 22 L180 16"/><path d="M232 40 H240"/><path d="M180 40 H172"/>
    </g>
    <path fill="#fcd34d" stroke="#0a1430" stroke-width="2.5" d="M206 22 C196 22 190 30 190 38 C190 45 195 49 198 53 L198 58 L214 58 L214 53 C217 49 222 45 222 38 C222 30 216 22 206 22 Z"/>
    <path fill="#94a3b8" stroke="#0a1430" stroke-width="2.5" d="M199 58 H213 V64 C213 67 210 69 206 69 C202 69 199 67 199 64 Z"/>
  </g>
  <g class="km-prop km-spark" stroke="#fde047" stroke-width="4" stroke-linecap="round">
    <path d="M196 48 L204 30"/><path d="M210 56 L226 44"/><path d="M214 72 L232 70"/>
  </g>
  <g class="km-prop km-smugline" fill="none" stroke="#5eeaff" stroke-width="3" stroke-linecap="round">
    <path d="M216 88 C222 92 222 100 216 104"/><path d="M226 82 C236 90 236 102 226 110"/>
  </g>
  <g class="km-prop km-sweat">
    <path fill="#7dd3fc" stroke="#0a1430" stroke-width="2" d="M190 54 C184 64 182 70 186 74 C190 78 196 76 197 70 C198 66 194 60 190 54 Z"/>
  </g>
  <g class="km-prop km-dots" fill="#5eeaff">
    <circle class="d1" cx="196" cy="48" r="5"/><circle class="d2" cx="212" cy="40" r="5"/><circle class="d3" cx="228" cy="32" r="5"/>
  </g>`;
}

/** Cambia el humor de una mascota ya pintada. */
export function setMood(svg: Element | null, mood: Mood) {
  if (svg) svg.setAttribute('data-mood', mood);
}
