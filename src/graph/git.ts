/**
 * Integração segura com Git local (sem shell interpolation, timeout curto e degradação fail-safe).
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { GitFileStatus } from './types.js';

const execFileAsync = promisify(execFile);

/**
 * Normaliza separadores para `/` para comparação consistente entre Windows, macOS e Linux.
 */
export function normalizeRelPath(relPath: string): string {
  return relPath.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Lê o status dos arquivos no repositório Git local.
 * Nunca lança exceção caso `git` não exista ou o diretório não seja um repositório Git.
 */
export async function readGitStatusMap(rootDir: string): Promise<Map<string, GitFileStatus>> {
  const result = new Map<string, GitFileStatus>();
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['status', '--porcelain', '-uall'],
      { cwd: rootDir, timeout: 2000, maxBuffer: 2 * 1024 * 1024 },
    );

    for (const rawLine of stdout.split(/\r?\n/)) {
      if (rawLine.length < 4) continue;
      const xy = rawLine.slice(0, 2);
      let filePath = rawLine.slice(3).trim();
      const arrowIdx = filePath.indexOf(' -> ');
      if (arrowIdx !== -1) {
        filePath = filePath.slice(arrowIdx + 4).trim();
      }
      if (filePath.startsWith('"') && filePath.endsWith('"')) {
        filePath = filePath.slice(1, -1);
      }

      const normalized = normalizeRelPath(filePath);
      if (xy === '??') {
        result.set(normalized, 'untracked');
      } else if (xy.includes('A')) {
        result.set(normalized, 'added');
      } else if (xy.includes('M') || xy.includes('R') || xy.includes('U')) {
        result.set(normalized, 'modified');
      }
    }
  } catch {
    // Diretório fora de Git ou git indisponível — degradação limpa para 'clean'.
  }
  return result;
}
