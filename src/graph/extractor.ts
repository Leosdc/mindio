/**
 * Extrator estrutural multi-linguagem zero-native (cross-platform: Windows/macOS/Linux).
 * Implementa `SymbolExtractor`, permitindo plugar `web-tree-sitter` futuramente sem mudar a API.
 */

import path from 'node:path';
import type { ExportedSymbol, RawImport, SymbolExtractor } from './types.js';

const EXT_TO_LANGUAGE: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.java': 'java',
  '.kt': 'kotlin',
  '.cs': 'csharp',
  '.rb': 'ruby',
  '.php': 'php',
  '.vue': 'vue',
  '.svelte': 'svelte',
};

function detectLanguage(relPath: string): string {
  const ext = path.extname(relPath).toLowerCase();
  return EXT_TO_LANGUAGE[ext] ?? 'unknown';
}

function lineNumberAt(content: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < content.length; i++) {
    if (content.charCodeAt(i) === 10) line++;
  }
  return line;
}

function extractTsJs(content: string): { imports: RawImport[]; exports: ExportedSymbol[] } {
  const imports: RawImport[] = [];
  const exports: ExportedSymbol[] = [];
  const seenExports = new Set<string>();

  // Remove comentários de bloco preservando quebras de linha para manter números de linha exatos
  const sanitized = content
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/^\s*\/\/.*$/gm, '');

  const importPatterns: Array<{ regex: RegExp; kind: RawImport['kind'] }> = [
    { regex: /\bimport\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g, kind: 'imports' },
    { regex: /\bexport\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s+from\s+['"]([^'"]+)['"]/g, kind: 'reexports' },
    { regex: /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, kind: 'dynamic' },
    { regex: /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, kind: 'imports' },
  ];

  for (const { regex, kind } of importPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(sanitized)) !== null) {
      const specifier = match[1];
      if (!specifier) continue;
      imports.push({ specifier, line: lineNumberAt(sanitized, match.index), kind });
    }
  }

  const exportPatterns: Array<{ regex: RegExp; kind: ExportedSymbol['kind'] }> = [
    { regex: /\bexport\s+(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g, kind: 'function' },
    { regex: /\bexport\s+(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g, kind: 'class' },
    { regex: /\bexport\s+interface\s+([A-Za-z_$][\w$]*)/g, kind: 'interface' },
    { regex: /\bexport\s+type\s+([A-Za-z_$][\w$]*)/g, kind: 'type' },
    { regex: /\bexport\s+(?:const\s+)?enum\s+([A-Za-z_$][\w$]*)/g, kind: 'enum' },
    { regex: /\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g, kind: 'const' },
  ];

  for (const { regex, kind } of exportPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(sanitized)) !== null) {
      const name = match[1];
      if (!name || seenExports.has(`${kind}:${name}`)) continue;
      seenExports.add(`${kind}:${name}`);
      exports.push({ name, kind, line: lineNumberAt(sanitized, match.index) });
    }
  }

  return { imports, exports };
}

function extractPython(content: string): { imports: RawImport[]; exports: ExportedSymbol[] } {
  const imports: RawImport[] = [];
  const exports: ExportedSymbol[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;

    const fromMatch = /^\s*from\s+([.\w]+)\s+import\s+/.exec(line);
    if (fromMatch?.[1]) {
      imports.push({ specifier: fromMatch[1], line: lineNo, kind: 'imports' });
      continue;
    }

    const impMatch = /^\s*import\s+([\w.]+)/.exec(line);
    if (impMatch?.[1]) {
      imports.push({ specifier: impMatch[1], line: lineNo, kind: 'imports' });
      continue;
    }

    const defMatch = /^(?:async\s+)?def\s+([A-Za-z_]\w*)\s*\(/.exec(line);
    if (defMatch?.[1] && !defMatch[1].startsWith('_')) {
      exports.push({ name: defMatch[1], kind: 'function', line: lineNo });
      continue;
    }

    const clsMatch = /^class\s+([A-Za-z_]\w*)/.exec(line);
    if (clsMatch?.[1] && !clsMatch[1].startsWith('_')) {
      exports.push({ name: clsMatch[1], kind: 'class', line: lineNo });
    }
  }

  return { imports, exports };
}

function extractGoOrRust(content: string, language: string): { imports: RawImport[]; exports: ExportedSymbol[] } {
  const imports: RawImport[] = [];
  const exports: ExportedSymbol[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;
    if (language === 'go') {
      const imp = /^\s*(?:[\w.]+\s+)?"([^"]+)"/.exec(line);
      if (imp?.[1] && imp[1].includes('/')) {
        imports.push({ specifier: imp[1], line: lineNo, kind: 'imports' });
      }
      const fn = /^func\s+([A-Z]\w*)\s*\(/.exec(line);
      if (fn?.[1]) exports.push({ name: fn[1], kind: 'function', line: lineNo });
      const tp = /^type\s+([A-Z]\w*)\s+(struct|interface)/.exec(line);
      if (tp?.[1]) exports.push({ name: tp[1], kind: tp[2] === 'interface' ? 'interface' : 'type', line: lineNo });
    } else if (language === 'rust') {
      const useMatch = /^\s*(?:pub\s+)?use\s+([\w:]+)/.exec(line);
      if (useMatch?.[1]) imports.push({ specifier: useMatch[1], line: lineNo, kind: 'imports' });
      const fn = /^\s*pub\s+(?:async\s+)?fn\s+([a-zA-Z_]\w*)/.exec(line);
      if (fn?.[1]) exports.push({ name: fn[1], kind: 'function', line: lineNo });
      const st = /^\s*pub\s+(?:struct|enum|trait)\s+([A-Z]\w*)/.exec(line);
      if (st?.[1]) exports.push({ name: st[1], kind: 'type', line: lineNo });
    }
  }

  return { imports, exports };
}

export class DefaultMultiLangExtractor implements SymbolExtractor {
  readonly name = 'mindio-zero-native-extractor';

  extract(relPath: string, content: string): {
    readonly language: string;
    readonly imports: readonly RawImport[];
    readonly exports: readonly ExportedSymbol[];
  } {
    const language = detectLanguage(relPath);
    if (language === 'typescript' || language === 'javascript') {
      return { language, ...extractTsJs(content) };
    }
    if (language === 'python') {
      return { language, ...extractPython(content) };
    }
    if (language === 'go' || language === 'rust') {
      return { language, ...extractGoOrRust(content, language) };
    }
    return { language, imports: [], exports: [] };
  }
}

/**
 * Resolve um import relativo (TS/JS/Python) para um `relPath` conhecido no conjunto de arquivos do repo.
 */
export function resolveInternalImport(
  fromRelPath: string,
  specifier: string,
  knownFiles: ReadonlySet<string>,
  language: string,
): string | null {
  if (language === 'python') {
    const baseDir = path.posix.dirname(fromRelPath);
    const cleaned = specifier.replace(/^\.+/, '');
    const asPath = cleaned.replace(/\./g, '/');
    const candidates = specifier.startsWith('.')
      ? [
          path.posix.normalize(path.posix.join(baseDir, `${asPath}.py`)),
          path.posix.normalize(path.posix.join(baseDir, asPath, '__init__.py')),
        ]
      : [`${asPath}.py`, `${asPath}/__init__.py`];
    for (const c of candidates) {
      if (knownFiles.has(c)) return c;
    }
    return null;
  }

  if (!specifier.startsWith('.')) return null;

  const fromDir = path.posix.dirname(fromRelPath);
  const joined = path.posix.normalize(path.posix.join(fromDir, specifier));

  const candidates: string[] = [joined];
  // ESM TypeScript usa .js/.mjs/.cjs nos imports apontando para .ts/.tsx/.mts/.cts
  if (/\.(m|c)?js$/.test(joined)) {
    const stem = joined.replace(/\.(m|c)?js$/, '');
    candidates.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`);
  }

  const exts = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs', '.cjs'];
  for (const ext of exts) {
    candidates.push(`${joined}${ext}`);
    candidates.push(`${joined}/index${ext}`);
  }

  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) return candidate;
  }
  return null;
}
