/**
 * Scanner cross-platform de repositório com suporte a `.gitignore` e `.mindioignore`
 * (inspirado no `.understandignore`, mantendo custo zero de tokens).
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeRelPath } from './git.js';

export const DEFAULT_MAX_FILE_BYTES = 512 * 1024;
export const DEFAULT_MAX_FILES = 1200;

const ALWAYS_IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-package',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.svelte-kit',
  '.venv',
  'venv',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.mindio',
  '.understand-anything',
  'target',
  '.idea',
  '.vscode',
]);

const SUPPORTED_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.kt',
  '.cs',
  '.rb',
  '.php',
  '.vue',
  '.svelte',
]);

export interface ScannedFile {
  readonly relPath: string;
  readonly absPath: string;
  readonly name: string;
  readonly ext: string;
  readonly sizeBytes: number;
  readonly lines: number;
  readonly hash: string;
  readonly content: string;
}

interface IgnoreRule {
  readonly pattern: string;
  readonly dirOnly: boolean;
  readonly regex: RegExp;
}

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DOUBLE_STAR::')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/::DOUBLE_STAR::/g, '.*');
  return new RegExp(`(^|/)${escaped}($|/)`);
}

async function loadIgnoreRules(rootDir: string): Promise<IgnoreRule[]> {
  const rules: IgnoreRule[] = [];
  for (const filename of ['.gitignore', '.mindioignore', '.understandignore']) {
    try {
      const raw = await fs.readFile(path.join(rootDir, filename), 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('!')) continue;
        const dirOnly = trimmed.endsWith('/');
        const clean = trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
        if (!clean) continue;
        rules.push({ pattern: clean, dirOnly, regex: globToRegex(clean) });
      }
    } catch {
      // Arquivo de ignore opcional
    }
  }
  return rules;
}

function isIgnored(relPath: string, isDir: boolean, rules: readonly IgnoreRule[]): boolean {
  for (const rule of rules) {
    if (rule.dirOnly && !isDir) continue;
    if (rule.regex.test(relPath)) return true;
  }
  return false;
}

function isBinaryBuffer(buf: Buffer): boolean {
  const limit = Math.min(buf.length, 4096);
  for (let i = 0; i < limit; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export async function scanRepositoryFiles(
  rootDir: string,
  options: { maxFiles?: number; maxFileBytes?: number } = {},
): Promise<ScannedFile[]> {
  const resolvedRoot = path.resolve(rootDir);
  const maxFiles = options.maxFiles ?? DEFAULT_MAX_FILES;
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const ignoreRules = await loadIgnoreRules(resolvedRoot);
  const results: ScannedFile[] = [];

  async function walk(currentDir: string): Promise<void> {
    if (results.length >= maxFiles) return;
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      const absPath = path.join(currentDir, entry.name);
      const relPath = normalizeRelPath(path.relative(resolvedRoot, absPath));

      if (entry.isDirectory()) {
        if (ALWAYS_IGNORED_DIRS.has(entry.name)) continue;
        if (isIgnored(relPath, true, ignoreRules)) continue;
        await walk(absPath);
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXTENSIONS.has(ext)) continue;
      if (isIgnored(relPath, false, ignoreRules)) continue;

      try {
        const stat = await fs.stat(absPath);
        if (stat.size > maxFileBytes) continue;
        const buf = await fs.readFile(absPath);
        if (isBinaryBuffer(buf)) continue;

        const content = buf.toString('utf8');
        const lines = content.length === 0 ? 0 : content.split(/\r?\n/).length;
        const hash = createHash('sha256').update(buf).digest('hex').slice(0, 12);

        results.push({
          relPath,
          absPath,
          name: entry.name,
          ext,
          sizeBytes: stat.size,
          lines,
          hash,
          content,
        });
      } catch {
        // Ignora arquivos sem permissão de leitura
      }
    }
  }

  await walk(resolvedRoot);
  return results;
}
