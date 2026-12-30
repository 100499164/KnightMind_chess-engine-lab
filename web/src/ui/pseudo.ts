// Pseudocódigo compuesto como los algoritmos de un libro de texto: líneas numeradas, guías verticales en
// cada nivel de sangría, palabras clave en negrita y los comentarios (# …) en cursiva tras un ▷.
// La sangría se escribe en el texto con 4 espacios por nivel.

const KEYWORDS = new Set(['def', 'for', 'in', 'if', 'else', 'return', 'while', 'repeat', 'until', 'times', 'and', 'or', 'not']);

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function highlight(code: string): string {
  // Identificadores (con letras griegas y λ), números y el resto carácter a carácter
  return code.replace(/([A-Za-z_Ͱ-Ͽ][\wͰ-Ͽ]*)(\s*\()?|(\d+(?:[.,]\d+)?)|([^A-Za-z_Ͱ-Ͽ\d]+)/g, (m, id, call, num, other) => {
    if (id) {
      if (KEYWORDS.has(id)) return `<b class="kw">${id}</b>${call ? esc(call) : ''}`;
      if (call) return `<span class="fn">${esc(id)}</span>${esc(call)}`;
      return esc(id);
    }
    if (num) return `<span class="n">${num}</span>`;
    return esc(other ?? m);
  });
}

export function pseudoHtml(src: string): string {
  const lines = src.split('\n').map((raw) => {
    const spaces = raw.length - raw.trimStart().length;
    const level = Math.floor(spaces / 4);
    const text = raw.trim();
    const hash = text.indexOf('#');
    const code = hash < 0 ? text : text.slice(0, hash).trimEnd();
    const note = hash < 0 ? '' : text.slice(hash + 1).trim();
    const body = `${code ? `<span class="algo-code">${highlight(code)}</span>` : ''}${note ? `<span class="algo-note">${esc(note)}</span>` : ''}`;
    return `<li style="--lv:${level}">${body}</li>`;
  });
  return `<ol class="algo-lines">${lines.join('')}</ol>`;
}
