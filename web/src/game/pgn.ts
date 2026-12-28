// Lectura y escritura de PGN. El lector se queda con la línea principal: ignora comentarios, variantes,
// NAG y números de jugada. Las jugadas se resuelven después contra las legales de cada posición.
import type { LegalMove } from '../engine/types';
import { matchMove } from './notation';

export interface PgnGame {
  headers: Record<string, string>;
  sans: string[];
  result: string;
}

export const RESULTS = ['1-0', '0-1', '1/2-1/2', '*'];

/** Separa cabeceras y jugadas de una partida en PGN (la primera si hay varias). */
export function parsePgn(text: string): PgnGame {
  const headers: Record<string, string> = {};
  const src = text.replace(/\r\n?/g, '\n');
  let body = '';
  let seenMoves = false;
  for (const line of src.split('\n')) {
    const tag = line.trim().match(/^\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]$/);
    if (tag && !seenMoves) {
      headers[tag[1]] = tag[2].replace(/\\(.)/g, '$1');
      continue;
    }
    if (tag && seenMoves) break; // empieza otra partida
    if (line.trim().startsWith('%')) continue; // línea de escape
    if (line.trim()) seenMoves = true;
    body += line + '\n';
  }

  // Quitar comentarios {…} y ;… y variantes (…) anidadas
  let clean = '';
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '{') {
      const end = body.indexOf('}', i);
      i = end < 0 ? body.length : end;
      continue;
    }
    if (c === ';') {
      const end = body.indexOf('\n', i);
      i = end < 0 ? body.length : end;
      continue;
    }
    if (c === '(') {
      depth++;
      continue;
    }
    if (c === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) clean += c;
  }

  const sans: string[] = [];
  let result = headers.Result ?? '*';
  for (let token of clean.split(/\s+/)) {
    if (!token) continue;
    if (RESULTS.includes(token)) {
      result = token;
      break;
    }
    token = token.replace(/^\d+\.+/, ''); // "12.e4" o "12...e5"
    if (!token || /^\$\d+$/.test(token) || /^\d+\.*$/.test(token)) continue;
    sans.push(token.replace(/[!?]+$/, ''));
  }
  return { headers, sans, result };
}

export type ResolveResult =
  | { ok: true; moves: LegalMove[] }
  | { ok: false; ply: number; san: string; reason: 'illegal' | 'ambiguous' };

/**
 * Convierte las jugadas SAN en jugadas legales. `legalAt` devuelve las jugadas legales tras aplicar las
 * anteriores (lo implementa quien tiene las reglas: el módulo WebAssembly).
 */
export function resolveSans(sans: string[], legalAt: (played: LegalMove[]) => LegalMove[]): ResolveResult {
  const moves: LegalMove[] = [];
  for (let ply = 0; ply < sans.length; ply++) {
    const r = matchMove(sans[ply], legalAt(moves), 'en');
    if (r.kind === 'move') moves.push(r.move);
    else return { ok: false, ply, san: sans[ply], reason: r.kind === 'ambiguous' ? 'ambiguous' : 'illegal' };
  }
  return { ok: true, moves };
}

export interface PgnWriteOptions {
  headers: [string, string][];
  startFen: string;
  sans: string[];
  result: string;
  /** Anotación tras cada jugada: sufijo (?!, ?, ??) y comentario. */
  notes?: ({ suffix?: string; comment?: string } | undefined)[];
}

/** Escribe una partida en PGN con líneas de 80 caracteres como mucho. */
export function writePgn(o: PgnWriteOptions): string {
  const fenParts = o.startFen.split(' ');
  const blackFirst = fenParts[1] === 'b';
  let n = Number(fenParts[5] ?? 1) || 1;
  const tokens: string[] = [];
  o.sans.forEach((san, i) => {
    const white = blackFirst ? i % 2 === 1 : i % 2 === 0;
    if (white) tokens.push(`${n}.`);
    else if (i === 0) tokens.push(`${n}...`);
    const note = o.notes?.[i];
    tokens.push(san + (note?.suffix ?? ''));
    if (note?.comment) tokens.push(`{ ${note.comment} }`);
    if (!white) n++;
  });
  tokens.push(o.result);

  const lines: string[] = [];
  let line = '';
  for (const t of tokens) {
    if (line && line.length + 1 + t.length > 80) {
      lines.push(line);
      line = t;
    } else line = line ? `${line} ${t}` : t;
  }
  if (line) lines.push(line);
  const head = o.headers.map(([k, v]) => `[${k} "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`).join('\n');
  return `${head}\n\n${lines.join('\n')}\n`;
}
