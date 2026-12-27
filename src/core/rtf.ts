/**
 * Minimal Calibri RTF encoder and decoder for Schoolhouse Test (.tst) files.
 */

export interface PlainTextToRtfOptions {
  fontFamily?: string;
  fontSizePt?: number;
}

/**
 * Converts plain text into a minimal valid RTF string.
 * Escapes `\`, `{`, `}`, converts newlines to `\par`, and encodes non-ASCII
 * characters using RTF Unicode escapes (`\uN?`).
 * Defaults to Calibri 12pt (`\fs24`) when options are omitted.
 */
export function plainTextToRtf(text: string, options?: PlainTextToRtfOptions): string {
  if (!text) {
    return '';
  }

  const rawFontFamily = options?.fontFamily?.trim() || 'Calibri';
  const safeFontFamily = rawFontFamily.replace(/[\\{};]/g, '') || 'Calibri';
  const rawFontSize = options?.fontSizePt;
  const halfPoints =
    typeof rawFontSize === 'number' && Number.isFinite(rawFontSize) && rawFontSize > 0
      ? Math.max(2, Math.round(rawFontSize * 2))
      : 24;

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  let body = '';

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const code = normalized.charCodeAt(i);

    if (ch === '\\') {
      body += '\\\\';
    } else if (ch === '{') {
      body += '\\{';
    } else if (ch === '}') {
      body += '\\}';
    } else if (ch === '\n') {
      body += '\\par\r\n';
    } else if (ch === '\t') {
      body += '\\tab ';
    } else if (code > 127) {
      // RTF \uN takes a signed 16-bit integer
      const signed = code > 32767 ? code - 65536 : code;
      body += `\\u${signed}?`;
    } else {
      body += ch;
    }
  }

  return (
    '{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat\\deflang1033' +
    `{\\fonttbl{\\f0\\fnil ${safeFontFamily};}}\r\n` +
    '\\viewkind4\\uc1 \r\n' +
    `\\pard\\f0\\fs${halfPoints} ${body}\\par\r\n` +
    '}\r\n'
  );
}

const SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'footer',
  'headerl',
  'headerr',
  'headerf',
  'footerl',
  'footerr',
  'footerf',
  'footnote',
  'xe',
  'tc',
  'rxe',
  'bkmkstart',
  'bkmkend',
  'listtable',
  'listoverridetable',
  'generator',
]);

/**
 * Extracts plain text from an RTF string.
 */
export function rtfToPlainText(rtf: string): string {
  if (!rtf) {
    return '';
  }

  const trimmed = rtf.trim();
  if (!trimmed.startsWith('{')) {
    return rtf;
  }

  let result = '';
  let i = 0;
  const len = trimmed.length;
  const ucStack: number[] = [1];
  let uc = 1;
  let skipGroupDepth = 0;
  let depth = 0;

  while (i < len) {
    const ch = trimmed[i];

    if (ch === '{') {
      depth++;
      ucStack.push(uc);
      if (skipGroupDepth > 0) {
        skipGroupDepth++;
      } else {
        // Check for ignorable destination {\*\...} or known header group
        let lookahead = i + 1;
        while (lookahead < len && (trimmed[lookahead] === ' ' || trimmed[lookahead] === '\r' || trimmed[lookahead] === '\n')) {
          lookahead++;
        }
        if (trimmed[lookahead] === '\\') {
          if (trimmed[lookahead + 1] === '*') {
            skipGroupDepth = 1;
          } else {
            const match = trimmed.slice(lookahead + 1).match(/^([a-zA-Z]+)/);
            if (match && SKIP_DESTINATIONS.has(match[1])) {
              skipGroupDepth = 1;
            }
          }
        }
      }
      i++;
      continue;
    }

    if (ch === '}') {
      depth = Math.max(0, depth - 1);
      uc = ucStack.pop() ?? 1;
      if (skipGroupDepth > 0) {
        skipGroupDepth--;
      }
      i++;
      continue;
    }

    if (skipGroupDepth > 0) {
      if (ch === '\\' && i + 1 < len) {
        i += 2;
      } else {
        i++;
      }
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      i++;
      continue;
    }

    if (ch === '\\') {
      i++;
      if (i >= len) break;

      const next = trimmed[i];

      // Escaped literal characters
      if (next === '\\' || next === '{' || next === '}') {
        result += next;
        i++;
        continue;
      }

      if (next === '~') {
        result += '\u00A0';
        i++;
        continue;
      }

      if (next === '_') {
        result += '-';
        i++;
        continue;
      }

      if (next === '-') {
        i++;
        continue;
      }

      if (next === '\r' || next === '\n') {
        result += '\n';
        i++;
        continue;
      }

      // Hex escape \'hh
      if (next === "'") {
        const hex = trimmed.slice(i + 1, i + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          i += 3;
        } else {
          i++;
        }
        continue;
      }

      // Control word: letters followed by optional signed integer and optional space delimiter
      const wordMatch = trimmed.slice(i).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (wordMatch) {
        const word = wordMatch[1];
        const param = wordMatch[2] !== undefined ? parseInt(wordMatch[2], 10) : undefined;
        i += wordMatch[0].length;

        if (word === 'par' || word === 'line') {
          result += '\n';
        } else if (word === 'tab') {
          result += '\t';
        } else if (word === 'uc' && param !== undefined) {
          uc = Math.max(0, param);
        } else if (word === 'u' && param !== undefined) {
          const codeUnit = param < 0 ? param + 65536 : param;
          result += String.fromCharCode(codeUnit);
          // Skip `uc` replacement characters
          let skipped = 0;
          while (skipped < uc && i < len) {
            if (trimmed[i] === '\\' && trimmed[i + 1] === "'") {
              i += 4;
            } else if (trimmed[i] === '\\') {
              i += 2;
            } else if (trimmed[i] === '{' || trimmed[i] === '}') {
              break;
            } else {
              i++;
            }
            skipped++;
          }
        }
        continue;
      }

      // Unknown single-char control symbol
      i++;
      continue;
    }

    result += ch;
    i++;
  }

  // Strip the single trailing newline produced by the closing \par
  if (result.endsWith('\n')) {
    result = result.slice(0, -1);
  }

  return result;
}
