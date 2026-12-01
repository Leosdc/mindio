/**
 * Ponte segura e cross-platform entre `@leosdc/mindio` e `@leosdc/exploreio`.
 * Resolve o entrypoint JS do `exploreio` e executa via `process.execPath` (`node`),
 * evitando `EINVAL` de arquivos `.cmd` no Windows (CVE-2024-27980) e sem shell injection.
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ThemeName } from '@leosdc/termaid';

export interface OpenInExploreioOptions {
  readonly theme?: ThemeName;
  readonly singleFile?: boolean;
  readonly binary?: string;
}

export interface OpenInExploreioResult {
  readonly ok: boolean;
  readonly exitCode: number | null;
  readonly error?: string;
}

function resolveExploreioCliJs(): string | null {
  const candidates: string[] = [];

  // 1. Pacote instalado localmente no node_modules do mindio ou do projeto pai
  const here = path.dirname(fileURLToPath(import.meta.url));
  candidates.push(
    path.resolve(here, '..', '..', 'node_modules', '@leosdc', 'exploreio', 'dist', 'cli.js'),
    path.resolve(here, '..', '..', '..', 'exploreio', 'dist', 'cli.js'),
  );

  // 2. Instalação global do npm no Windows (%APPDATA%\npm\node_modules\...)
  if (process.env.APPDATA) {
    candidates.push(
      path.join(process.env.APPDATA, 'npm', 'node_modules', '@leosdc', 'exploreio', 'dist', 'cli.js'),
    );
  }

  // 3. Prefixo global padrão ao lado do binário node (Linux/macOS/nvm)
  const nodeBinDir = path.dirname(process.execPath);
  candidates.push(
    path.resolve(nodeBinDir, '..', 'lib', 'node_modules', '@leosdc', 'exploreio', 'dist', 'cli.js'),
    path.resolve(nodeBinDir, 'node_modules', '@leosdc', 'exploreio', 'dist', 'cli.js'),
  );

  // 4. Descoberta via PATH (diretório onde o shim `exploreio` reside)
  const pathEnv = process.env.PATH ?? '';
  for (const dir of pathEnv.split(path.delimiter)) {
    if (!dir) continue;
    candidates.push(
      path.join(dir, 'node_modules', '@leosdc', 'exploreio', 'dist', 'cli.js'),
      path.resolve(dir, '..', 'lib', 'node_modules', '@leosdc', 'exploreio', 'dist', 'cli.js'),
    );
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Abre um arquivo ou diretório diretamente no `@leosdc/exploreio` herdando o TTY atual.
 */
export function openInExploreio(
  targetPath: string,
  options: OpenInExploreioOptions = {},
): OpenInExploreioResult {
  const args: string[] = [targetPath];
  if (options.theme) {
    args.push('--theme', options.theme);
  }
  if (options.singleFile) {
    args.push('--single');
  }

  // Caminho explícito informado pelo chamador
  if (options.binary) {
    const isJs = options.binary.endsWith('.js') || options.binary.endsWith('.mjs');
    const cmd = isJs ? process.execPath : options.binary;
    const cmdArgs = isJs ? [options.binary, ...args] : args;
    const res = spawnSync(cmd, cmdArgs, { stdio: 'inherit', shell: false });
    if (!res.error) return { ok: (res.status ?? 0) === 0, exitCode: res.status };
    return { ok: false, exitCode: res.status, error: res.error.message };
  }

  // Preferencial: executa `node <exploreio/dist/cli.js> ...` (cross-platform e sem EINVAL no Windows)
  const cliJs = resolveExploreioCliJs();
  if (cliJs) {
    const res = spawnSync(process.execPath, [cliJs, ...args], {
      stdio: 'inherit',
      shell: false,
    });
    if (!res.error) {
      return { ok: (res.status ?? 0) === 0, exitCode: res.status };
    }
    return { ok: false, exitCode: res.status, error: res.error.message };
  }

  // Fallback POSIX (`exploreio` direto no PATH)
  if (process.platform !== 'win32') {
    const res = spawnSync('exploreio', args, { stdio: 'inherit', shell: false });
    if (!res.error) {
      return { ok: (res.status ?? 0) === 0, exitCode: res.status };
    }
  }

  return {
    ok: false,
    exitCode: null,
    error: 'Comando `exploreio` não encontrado. Instale com `npm i -g @leosdc/exploreio`.',
  };
}
