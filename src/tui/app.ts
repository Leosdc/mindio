/**
 * TUI interativa cross-platform no shell para o `@leosdc/mindio`.
 * Funciona em Windows, macOS e Linux sem dependências nativas C++.
 * Pode rodar standalone (abrindo arquivos no `exploreio`) ou embutida in-process no `exploreio`.
 */

import {
  resolveTheme,
  stripUnsafeAnsi,
  visibleLength,
  type RgbColor,
  type TermaidTheme,
  type ThemeName,
} from '@leosdc/termaid';
import { openInExploreio } from '../bridge/exploreio.js';
import { extractImpactSubgraph } from '../graph/builder.js';
import type { CodebaseGraph, GraphNode } from '../graph/types.js';
import { exportContextMarkdown } from '../render/context.js';
import { renderGraphToTerminal } from '../render/mermaid.js';
import { openBrowserUrl, startMindioWebServer, type MindioWebServerHandle } from '../web/server.js';

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const INVERSE = '\x1b[7m';
const ALT_SCREEN_ON = '\x1b[?1049h';
const ALT_SCREEN_OFF = '\x1b[?1049l';
const CURSOR_HIDE = '\x1b[?25l';
const CURSOR_SHOW = '\x1b[?25h';
const HOME_CLEAR = '\x1b[H\x1b[2J';

const THEME_CYCLE: readonly ThemeName[] = ['midnight', 'parchment', 'nord'];

function fgRgb(rgb: RgbColor): string {
  return `\x1b[38;2;${rgb.r};${rgb.g};${rgb.b}m`;
}

/**
 * Fatia uma linha contendo códigos SGR ANSI mantendo intactas as sequências de cor,
 * retornando exatamente `maxWidth` colunas visíveis a partir de `offsetX`.
 */
export function sliceAnsiLine(line: string, offsetX: number, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  let out = '';
  let activeCodes = '';
  let visible = 0;
  let emitted = 0;
  let i = 0;

  while (i < line.length && emitted < maxWidth) {
    if (line[i] === '\x1b' && line[i + 1] === '[') {
      const end = line.indexOf('m', i);
      if (end !== -1) {
        const seq = line.slice(i, end + 1);
        if (seq === RESET) {
          activeCodes = '';
        } else {
          activeCodes += seq;
        }
        if (visible >= offsetX) {
          out += seq;
        }
        i = end + 1;
        continue;
      }
    }

    const ch = line[i] ?? '';
    if (visible >= offsetX) {
      if (emitted === 0 && activeCodes) {
        out += activeCodes;
      }
      out += ch;
      emitted++;
    }
    visible++;
    i++;
  }

  const pad = Math.max(0, maxWidth - emitted);
  return `${out}${RESET}${' '.repeat(pad)}`;
}

function fitPlain(text: string, width: number): string {
  const safe = stripUnsafeAnsi(text).replace(/[\r\n\t]+/g, ' ');
  if (width <= 0) return '';
  if (safe.length <= width) return safe + ' '.repeat(width - safe.length);
  if (width === 1) return '…';
  return safe.slice(0, width - 1) + '…';
}

export interface MindioTuiOptions {
  readonly graph: CodebaseGraph;
  readonly theme?: ThemeName;
  readonly initialFocusNodeId?: string;
  /**
   * Quando `true` (modo embutido dentro do `@leosdc/exploreio`), reutiliza o alternate screen
   * e raw mode já ativos no processo pai, evitando alternâncias de TTY/stdin.pause() no Windows.
   */
  readonly embedded?: boolean;
  /**
   * Callback opcional quando o `mindio` é embutido diretamente dentro do `@leosdc/exploreio`.
   * Se definido, `Enter`/`e` encerra a TUI do grafo e entrega o caminho selecionado ao `exploreio`.
   */
  readonly onOpenFile?: (absPath: string, node: GraphNode) => void | Promise<void>;
}

interface TuiState {
  themeName: ThemeName;
  paneFocus: 'list' | 'canvas';
  graphMode: 'impact' | 'global';
  canvasContent: 'termaid' | 'context';
  impactDepth: 1 | 2;
  gitOnly: boolean;
  searchActive: boolean;
  searchQuery: string;
  selectedIndex: number;
  listScroll: number;
  canvasScrollX: number;
  canvasScrollY: number;
  statusMessage: string;
}

export async function runMindioTui(options: MindioTuiOptions): Promise<GraphNode | null> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    const rendered = renderGraphToTerminal(options.graph, {
      theme: options.theme ?? 'midnight',
      focusNodeId: options.initialFocusNodeId,
    });
    process.stdout.write(`${rendered.text}\n`);
    return null;
  }

  const graph = options.graph;
  const allNodes = [...graph.nodes].sort(
    (a, b) => a.domain.localeCompare(b.domain) || b.centrality - a.centrality || a.name.localeCompare(b.name),
  );

  const initialIdx = options.initialFocusNodeId
    ? Math.max(0, allNodes.findIndex((n) => n.id === options.initialFocusNodeId))
    : 0;

  const state: TuiState = {
    themeName: options.theme ?? 'midnight',
    paneFocus: 'list',
    graphMode: 'impact',
    canvasContent: 'termaid',
    impactDepth: 1,
    gitOnly: false,
    searchActive: false,
    searchQuery: '',
    selectedIndex: initialIdx,
    listScroll: 0,
    canvasScrollX: 0,
    canvasScrollY: 0,
    statusMessage: 'Pronto · Enter/e abre no exploreio · Tab foca grafo',
  };

  let cachedCanvasKey = '';
  let cachedCanvasLines: string[] = [];
  let openedNode: GraphNode | null = null;
  let webServer: MindioWebServerHandle | null = null;

  function getFilteredNodes(): GraphNode[] {
    const q = state.searchQuery.trim().toLowerCase();
    return allNodes.filter((n) => {
      if (state.gitOnly && n.gitStatus === 'clean') return false;
      if (!q) return true;
      if (n.relPath.toLowerCase().includes(q)) return true;
      if (n.domain.toLowerCase().includes(q)) return true;
      if (n.layer.toLowerCase().includes(q)) return true;
      return n.exports.some((e) => e.name.toLowerCase().includes(q));
    });
  }

  function getSelectedNode(filtered: readonly GraphNode[]): GraphNode | undefined {
    if (filtered.length === 0) return undefined;
    if (state.selectedIndex >= filtered.length) state.selectedIndex = filtered.length - 1;
    if (state.selectedIndex < 0) state.selectedIndex = 0;
    return filtered[state.selectedIndex];
  }

  function getCanvasLines(selected: GraphNode | undefined, rightWidth: number): string[] {
    const key = [
      selected?.id ?? '',
      state.graphMode,
      state.canvasContent,
      state.impactDepth,
      state.themeName,
      rightWidth,
    ].join('|');

    if (key === cachedCanvasKey) return cachedCanvasLines;
    cachedCanvasKey = key;

    if (state.canvasContent === 'context') {
      const md = exportContextMarkdown(graph, selected?.id, state.impactDepth);
      cachedCanvasLines = md.split('\n');
      return cachedCanvasLines;
    }

    const targetGraph =
      state.graphMode === 'impact' && selected
        ? extractImpactSubgraph(graph, selected.id, { depth: state.impactDepth })
        : graph;

    const rendered = renderGraphToTerminal(targetGraph, {
      theme: state.themeName,
      focusNodeId: selected?.id,
      view: state.graphMode === 'impact' ? 'files' : 'auto',
      maxWidth: Math.max(40, rightWidth),
      maxNodeLabelWidth: 24,
    });

    cachedCanvasLines = rendered.ok
      ? rendered.lines
      : [`Erro ao renderizar grafo: ${rendered.error ?? 'desconhecido'}`];
    return cachedCanvasLines;
  }

  function renderScreen(): void {
    const cols = Math.max(60, process.stdout.columns || 100);
    const rows = Math.max(18, process.stdout.rows || 30);
    const theme: TermaidTheme = resolveTheme(state.themeName);
    const accent = fgRgb(theme.nodeRect);
    const borderCol = fgRgb(theme.border);
    const muted = fgRgb(theme.muted);
    const textCol = fgRgb(theme.text);
    const titleCol = fgRgb(theme.subgraphTitle);

    const filtered = getFilteredNodes();
    const selected = getSelectedNode(filtered);

    const leftWidth = Math.max(24, Math.min(38, Math.floor(cols * 0.34)));
    const rightWidth = Math.max(30, cols - leftWidth - 3);
    const bodyHeight = Math.max(10, rows - 3);
    const detailsHeight = Math.min(7, Math.max(5, Math.floor(bodyHeight * 0.28)));
    const canvasHeight = Math.max(5, bodyHeight - detailsHeight - 1);

    // Ajusta scroll da lista
    if (state.selectedIndex < state.listScroll) {
      state.listScroll = state.selectedIndex;
    } else if (state.selectedIndex >= state.listScroll + bodyHeight - 1) {
      state.listScroll = state.selectedIndex - (bodyHeight - 2);
    }

    const canvasLines = getCanvasLines(selected, rightWidth);
    const maxCanvasY = Math.max(0, canvasLines.length - (canvasHeight - 1));
    if (state.canvasScrollY > maxCanvasY) state.canvasScrollY = maxCanvasY;
    const maxCanvasLineLen = canvasLines.reduce((m, l) => Math.max(m, visibleLength(l)), 0);
    const maxCanvasX = Math.max(0, maxCanvasLineLen - rightWidth);
    if (state.canvasScrollX > maxCanvasX) state.canvasScrollX = maxCanvasX;

    const frame: string[] = [];

    // Header
    const headerLeft = ` ◆ mindio · ${graph.repoName} · ${graph.stats.totalFiles} arq · ${graph.stats.totalEdges} arestas · ${graph.durationMs}ms · $0 tokens`;
    const headerRight = `tema:${state.themeName} · ${state.graphMode === 'impact' ? `impacto(d=${state.impactDepth})` : 'global'} `;
    const gap = Math.max(1, cols - headerLeft.length - headerRight.length);
    frame.push(
      `${BOLD}${accent}${fitPlain(headerLeft + ' '.repeat(gap) + headerRight, cols)}${RESET}`,
    );

    // Sub-header dos painéis
    const listTitle =
      state.paneFocus === 'list'
        ? `${BOLD}${accent}${fitPlain(`▸ Nós (${filtered.length}/${allNodes.length})${state.gitOnly ? ' [git]' : ''}`, leftWidth)}${RESET}`
        : `${muted}${fitPlain(`  Nós (${filtered.length}/${allNodes.length})${state.gitOnly ? ' [git]' : ''}`, leftWidth)}${RESET}`;

    const canvasModeLabel =
      state.canvasContent === 'context'
        ? 'Contexto Markdown (Agente)'
        : state.graphMode === 'impact'
          ? `Grafo Termaid · Impacto d=${state.impactDepth}`
          : 'Grafo Termaid · Visão Global';
    const panHint =
      maxCanvasX > 0 || maxCanvasY > 0
        ? ` [x:${state.canvasScrollX} y:${state.canvasScrollY}]`
        : '';
    const canvasTitle =
      state.paneFocus === 'canvas'
        ? `${BOLD}${accent}${fitPlain(`▸ ${canvasModeLabel}${panHint}`, rightWidth)}${RESET}`
        : `${titleCol}${fitPlain(`  ${canvasModeLabel}${panHint}`, rightWidth)}${RESET}`;

    frame.push(`${listTitle} ${borderCol}│${RESET} ${canvasTitle}`);

    // Linhas do inspetor (painel direito base)
    const detailLines: string[] = [];
    if (selected) {
      const incoming = graph.edges.filter((e) => e.target === selected.id).map((e) => e.source);
      const outgoing = graph.edges.filter((e) => e.source === selected.id).map((e) => e.target);
      detailLines.push(
        `${BOLD}${textCol}${fitPlain(`Arquivo: ${selected.relPath}`, rightWidth)}${RESET}`,
      );
      detailLines.push(
        `${muted}${fitPlain(`Domínio: ${selected.domain} · Camada: ${selected.layer} · Linhas: ${selected.lines} · Risco: ${selected.riskScore} · Git: ${selected.gitStatus}`, rightWidth)}${RESET}`,
      );
      const expStr =
        selected.exports.length > 0
          ? selected.exports.slice(0, 6).map((s) => `${s.name}:${s.line}`).join(', ')
          : 'nenhum export detectado';
      detailLines.push(`${textCol}${fitPlain(`Exports (${selected.exports.length}): ${expStr}`, rightWidth)}${RESET}`);
      detailLines.push(
        `${muted}${fitPlain(`Importa (${outgoing.length}): ${outgoing.slice(0, 4).join(', ') || '—'}`, rightWidth)}${RESET}`,
      );
      detailLines.push(
        `${muted}${fitPlain(`Usado por (${incoming.length}): ${incoming.slice(0, 4).join(', ') || '—'}`, rightWidth)}${RESET}`,
      );
    } else {
      detailLines.push(`${muted}${fitPlain('Nenhum arquivo corresponde ao filtro atual.', rightWidth)}${RESET}`);
    }

    // Corpo linha a linha
    const contentRows = bodyHeight - 1;
    for (let r = 0; r < contentRows; r++) {
      // Coluna esquerda (lista)
      const nodeIdx = state.listScroll + r;
      let leftCell = ' '.repeat(leftWidth);
      const node = filtered[nodeIdx];
      if (node) {
        const isSel = nodeIdx === state.selectedIndex;
        const gitBadge =
          node.gitStatus === 'modified'
            ? 'M '
            : node.gitStatus === 'added'
              ? 'A '
              : node.gitStatus === 'untracked'
                ? '? '
                : '  ';
        const label = `${isSel ? '▸ ' : '  '}${gitBadge}${node.domain}/${node.name}`;
        if (isSel) {
          leftCell = `${INVERSE}${BOLD}${accent}${fitPlain(label, leftWidth)}${RESET}`;
        } else {
          leftCell = `${textCol}${fitPlain(label, leftWidth)}${RESET}`;
        }
      }

      // Coluna direita (canvas + divisor + inspetor)
      let rightCell: string;
      const canvasBodyRows = canvasHeight - 1;
      if (r < canvasBodyRows) {
        const rawLine = canvasLines[state.canvasScrollY + r] ?? '';
        rightCell = sliceAnsiLine(rawLine, state.canvasScrollX, rightWidth);
      } else if (r === canvasBodyRows) {
        rightCell = `${borderCol}${'─'.repeat(rightWidth)}${RESET}`;
      } else {
        const detailIdx = r - canvasBodyRows - 1;
        rightCell = detailLines[detailIdx] ?? ' '.repeat(rightWidth);
      }

      frame.push(`${leftCell} ${borderCol}│${RESET} ${rightCell}`);
    }

    // Footer / busca
    if (state.searchActive) {
      frame.push(
        `${BOLD}${accent}${fitPlain(` / Buscar: ${state.searchQuery}█   (Enter confirma · Esc limpa)`, cols)}${RESET}`,
      );
    } else {
      const keys = ' ↑↓/jk navegar · ←→/hl pan · Tab foco · f impacto/global · d prof · / busca · g git · m ctx · b browser · t tema · Enter/e exploreio · q sair';
      const footerLine = state.statusMessage ? ` ${state.statusMessage} │${keys}` : keys;
      frame.push(`${DIM}${muted}${fitPlain(footerLine, cols)}${RESET}`);
    }

    process.stdout.write(`${HOME_CLEAR}${frame.join('\n')}`);
  }

  return await new Promise<GraphNode | null>((resolve) => {
    let cleaned = false;
    const isEmbedded = Boolean(options.embedded);

    const enterTui = (): void => {
      if (isEmbedded) {
        process.stdout.write(HOME_CLEAR);
        return;
      }
      process.stdout.write(`${ALT_SCREEN_ON}${CURSOR_HIDE}`);
      if (process.stdin.isTTY) {
        process.stdin.setRawMode(true);
      }
      process.stdin.resume();
    };

    const leaveTui = (): void => {
      if (isEmbedded) return;
      if (process.stdin.isTTY) {
        try {
          process.stdin.setRawMode(false);
        } catch {
          // Ignora se stdin já foi fechado
        }
      }
      process.stdout.write(`${CURSOR_SHOW}${ALT_SCREEN_OFF}`);
    };

    const finish = (node: GraphNode | null): void => {
      if (cleaned) return;
      cleaned = true;
      process.stdin.off('data', onKey);
      process.stdout.off('resize', onResize);
      process.off('SIGINT', onSignal);
      process.off('SIGTERM', onSignal);
      leaveTui();
      if (!isEmbedded) {
        process.stdin.pause();
      }
      if (webServer) {
        void webServer.close();
        webServer = null;
      }
      resolve(node);
    };

    const onSignal = (): void => finish(null);
    const onResize = (): void => renderScreen();

    const handleOpen = (node: GraphNode): void => {
      if (options.onOpenFile) {
        openedNode = node;
        finish(node);
        void options.onOpenFile(node.absPath, node);
        return;
      }

      // Modo standalone: suspende TUI, abre exploreio e volta ao grafo ao sair
      process.stdin.off('data', onKey);
      leaveTui();
      const res = openInExploreio(node.absPath, { theme: state.themeName });
      enterTui();
      process.stdin.on('data', onKey);
      state.statusMessage = res.ok
        ? `Voltou do exploreio (${node.name})`
        : res.error ?? 'Falha ao abrir exploreio';
      renderScreen();
    };

    const onKey = (buf: Buffer): void => {
      const str = buf.toString('utf8');
      const filtered = getFilteredNodes();
      const selected = getSelectedNode(filtered);

      // Ctrl+C sempre sai
      if (str === '\x03') {
        finish(openedNode);
        return;
      }

      // Modo busca interativa
      if (state.searchActive) {
        if (str === '\r' || str === '\n') {
          state.searchActive = false;
          state.selectedIndex = 0;
          state.listScroll = 0;
          state.canvasScrollX = 0;
          state.canvasScrollY = 0;
        } else if (str === '\x1b') {
          state.searchActive = false;
          state.searchQuery = '';
          state.selectedIndex = 0;
          state.listScroll = 0;
        } else if (str === '\x7f' || str === '\b') {
          state.searchQuery = state.searchQuery.slice(0, -1);
          state.selectedIndex = 0;
        } else if (str.length === 1 && str >= ' ' && str <= '~') {
          state.searchQuery += str;
          state.selectedIndex = 0;
        }
        renderScreen();
        return;
      }

      // Teclas de navegação / ação
      if (str === 'q' || str === 'Q' || str === '\x1b') {
        finish(openedNode);
        return;
      }
      if (str === '\t') {
        state.paneFocus = state.paneFocus === 'list' ? 'canvas' : 'list';
      } else if (str === '/') {
        state.searchActive = true;
      } else if (str === 'f' || str === 'F') {
        state.graphMode = state.graphMode === 'impact' ? 'global' : 'impact';
        state.canvasScrollX = 0;
        state.canvasScrollY = 0;
      } else if (str === 'd' || str === 'D') {
        state.impactDepth = state.impactDepth === 1 ? 2 : 1;
        state.canvasScrollX = 0;
        state.canvasScrollY = 0;
      } else if (str === 'g' || str === 'G') {
        state.gitOnly = !state.gitOnly;
        state.selectedIndex = 0;
        state.listScroll = 0;
      } else if (str === 'm' || str === 'M') {
        state.canvasContent = state.canvasContent === 'termaid' ? 'context' : 'termaid';
        state.canvasScrollX = 0;
        state.canvasScrollY = 0;
      } else if (str === 'b' || str === 'B') {
        void (async () => {
          try {
            if (!webServer) {
              webServer = await startMindioWebServer({
                graph,
                theme: state.themeName,
                focusNodeId: selected?.id,
                openBrowser: true,
              });
            } else {
              const focusQs = selected
                ? `&focus=${encodeURIComponent(selected.id)}`
                : '';
              openBrowserUrl(`http://127.0.0.1:${webServer.port}/?token=${webServer.token}${focusQs}`);
            }
            state.statusMessage = `Grafo aberto no browser (127.0.0.1:${webServer.port})`;
          } catch (err: unknown) {
            state.statusMessage = `Erro ao abrir browser: ${err instanceof Error ? err.message : String(err)}`;
          }
          if (!cleaned) renderScreen();
        })();
      } else if (str === 't' || str === 'T') {
        const nextIdx = (THEME_CYCLE.indexOf(state.themeName) + 1) % THEME_CYCLE.length;
        state.themeName = THEME_CYCLE[nextIdx] ?? 'midnight';
      } else if (str === '\r' || str === '\n' || str === 'e' || str === 'E') {
        if (selected) {
          handleOpen(selected);
          return;
        }
      } else if (str === '\x1b[A' || str === 'k') {
        if (state.paneFocus === 'canvas') {
          state.canvasScrollY = Math.max(0, state.canvasScrollY - 2);
        } else if (filtered.length > 0) {
          state.selectedIndex = Math.max(0, state.selectedIndex - 1);
          state.canvasScrollX = 0;
          state.canvasScrollY = 0;
        }
      } else if (str === '\x1b[B' || str === 'j') {
        if (state.paneFocus === 'canvas') {
          state.canvasScrollY += 2;
        } else if (filtered.length > 0) {
          state.selectedIndex = Math.min(filtered.length - 1, state.selectedIndex + 1);
          state.canvasScrollX = 0;
          state.canvasScrollY = 0;
        }
      } else if (str === '\x1b[D' || str === 'h') {
        state.canvasScrollX = Math.max(0, state.canvasScrollX - 6);
      } else if (str === '\x1b[C' || str === 'l') {
        state.canvasScrollX += 6;
      }

      renderScreen();
    };

    enterTui();
    process.stdin.on('data', onKey);
    process.stdout.on('resize', onResize);
    process.on('SIGINT', onSignal);
    process.on('SIGTERM', onSignal);
    renderScreen();
  });
}
