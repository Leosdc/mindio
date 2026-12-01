#!/usr/bin/env node
/**
 * `@leosdc/mindio` — CLI Entrypoint (SPEC-001).
 *
 * Uso:
 *   mindio [dir]                      Abre o grafo interativo no shell
 *   mindio [dir] --print              Renderiza o grafo 2D direto no stdout
 *   mindio [dir] --mermaid            Imprime o código Mermaid bruto
 *   mindio [dir] --json               Imprime o CodebaseGraph em JSON
 *   mindio [dir] --context [arquivo]  Exporta subgrafo de contexto em Markdown
 *   mindio [dir] --focus <arquivo>    Foca no subgrafo de impacto de um arquivo
 *   mindio [dir] --depth <1|2>        Profundidade do subgrafo de impacto
 *   mindio [dir] --theme <midnight|parchment|nord>
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ThemeName } from '@leosdc/termaid';
import {
  analyzeCodebase,
  exportContextMarkdown,
  extractImpactSubgraph,
  graphToMermaid,
  MINDIO_VERSION,
  normalizeRelPath,
  renderGraphToTerminal,
  runMindioTui,
  startMindioWebServer,
} from './index.js';

export interface ParsedMindioArgs {
  readonly targetDir: string;
  readonly printMode: boolean;
  readonly mermaidMode: boolean;
  readonly jsonMode: boolean;
  readonly contextMode: boolean;
  readonly webMode: boolean;
  readonly focus?: string;
  readonly depth: number;
  readonly theme: ThemeName;
  readonly showHelp: boolean;
  readonly showVersion: boolean;
}

const VALID_THEMES = new Set<ThemeName>(['midnight', 'parchment', 'nord']);

export function parseMindioArgs(argv: readonly string[]): ParsedMindioArgs {
  let targetDir = process.cwd();
  let hasTarget = false;
  let printMode = false;
  let mermaidMode = false;
  let jsonMode = false;
  let contextMode = false;
  let webMode = false;
  let focus: string | undefined;
  let depth = 1;
  let theme: ThemeName = 'midnight';
  let showHelp = false;
  let showVersion = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? '';
    if (arg === '-h' || arg === '--help') {
      showHelp = true;
    } else if (arg === '-v' || arg === '--version') {
      showVersion = true;
    } else if (arg === '-p' || arg === '--print') {
      printMode = true;
    } else if (arg === '--mermaid') {
      mermaidMode = true;
    } else if (arg === '--json') {
      jsonMode = true;
    } else if (arg === '--web' || arg === '--browser' || arg === '-b') {
      webMode = true;
    } else if (arg === '--context') {
      contextMode = true;
      const next = argv[i + 1];
      if (next && !next.startsWith('-')) {
        focus = next;
        i++;
      }
    } else if ((arg === '-f' || arg === '--focus') && argv[i + 1]) {
      focus = argv[++i];
    } else if ((arg === '-d' || arg === '--depth') && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i] ?? '1', 10);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 4) depth = parsed;
    } else if ((arg === '-t' || arg === '--theme') && argv[i + 1]) {
      const candidate = (argv[++i] ?? '').toLowerCase() as ThemeName;
      if (VALID_THEMES.has(candidate)) theme = candidate;
    } else if (!arg.startsWith('-') && !hasTarget) {
      targetDir = arg;
      hasTarget = true;
    }
  }

  return {
    targetDir,
    printMode,
    mermaidMode,
    jsonMode,
    contextMode,
    webMode,
    focus,
    depth,
    theme,
    showHelp,
    showVersion,
  };
}

function resolveFocusNodeId(focus: string | undefined, knownIds: readonly string[]): string | undefined {
  if (!focus) return undefined;
  const norm = normalizeRelPath(focus);
  if (knownIds.includes(norm)) return norm;
  return knownIds.find((id) => id === norm || id.endsWith(`/${norm}`) || id.endsWith(norm));
}

function printHelp(): void {
  process.stdout.write(
    [
      `mindio v${MINDIO_VERSION} — Terminal-Native Codebase Knowledge Graph (@leosdc/mindio)`,
      '',
      'Uso:',
      '  mindio [dir]                      Abre a TUI interativa no shell',
      '  mindio [dir] --print              Imprime o grafo 2D (@leosdc/termaid) no stdout',
      '  mindio [dir] --web, -b            Abre o grafo interativo no navegador (localhost)',
      '  mindio [dir] --mermaid            Imprime o código Mermaid bruto',
      '  mindio [dir] --json               Imprime o grafo completo em JSON',
      '  mindio [dir] --context [arquivo]  Exporta contexto Markdown enxuto para agentes',
      '  mindio [dir] --focus <arquivo>    Foca no subgrafo de impacto do arquivo',
      '  mindio [dir] --depth <1..4>       Profundidade do subgrafo de impacto (padrão: 1)',
      '  mindio [dir] --theme <nome>       midnight | parchment | nord',
      '  mindio -v, --version              Exibe a versão',
      '  mindio -h, --help                 Exibe esta ajuda',
      '',
    ].join('\n'),
  );
}

async function main(): Promise<void> {
  const args = parseMindioArgs(process.argv.slice(2));

  if (args.showHelp) {
    printHelp();
    return;
  }
  if (args.showVersion) {
    process.stdout.write(`${MINDIO_VERSION}\n`);
    return;
  }

  const rootDir = path.resolve(args.targetDir);
  const graph = await analyzeCodebase(rootDir);
  const focusNodeId = resolveFocusNodeId(
    args.focus,
    graph.nodes.map((n) => n.id),
  );

  if (args.jsonMode) {
    const out = focusNodeId
      ? extractImpactSubgraph(graph, focusNodeId, { depth: args.depth })
      : graph;
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    return;
  }

  if (args.contextMode) {
    process.stdout.write(`${exportContextMarkdown(graph, focusNodeId, args.depth)}\n`);
    return;
  }

  if (args.mermaidMode) {
    const target = focusNodeId
      ? extractImpactSubgraph(graph, focusNodeId, { depth: args.depth })
      : graph;
    process.stdout.write(`${graphToMermaid(target, { focusNodeId })}\n`);
    return;
  }

  if (args.webMode) {
    const handle = await startMindioWebServer({
      graph,
      theme: args.theme,
      focusNodeId,
      openBrowser: true,
    });
    process.stdout.write(
      `◆ mindio web ativo em ${handle.url}\nPressione Ctrl+C para encerrar o servidor local.\n`,
    );
    await new Promise<void>((resolve) => {
      const shutdown = (): void => {
        void handle.close().finally(resolve);
      };
      process.once('SIGINT', shutdown);
      process.once('SIGTERM', shutdown);
    });
    return;
  }

  if (args.printMode || !process.stdin.isTTY || !process.stdout.isTTY) {
    const target = focusNodeId
      ? extractImpactSubgraph(graph, focusNodeId, { depth: args.depth })
      : graph;
    const rendered = renderGraphToTerminal(target, {
      theme: args.theme,
      focusNodeId,
      view: focusNodeId ? 'files' : 'auto',
    });
    process.stdout.write(`${rendered.text}\n`);
    return;
  }

  await runMindioTui({
    graph,
    theme: args.theme,
    initialFocusNodeId: focusNodeId,
  });
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  main().catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`mindio erro: ${msg}\n`);
    process.exitCode = 1;
  });
}
