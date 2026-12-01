/**
 * Conversão de `CodebaseGraph` para Mermaid `flowchart` otimizado para renderização 2D
 * no terminal via `@leosdc/termaid`.
 */

import {
  renderMermaid,
  stripUnsafeAnsi,
  type RenderMermaidResult,
  type ThemeName,
} from '@leosdc/termaid';
import type { CodebaseGraph, GraphNode } from '../graph/types.js';

export interface GraphMermaidOptions {
  readonly direction?: 'LR' | 'TD';
  readonly focusNodeId?: string;
  readonly maxNodes?: number;
  readonly groupByDomain?: boolean;
  /** 'auto' usa visão de domínios quando há muitos nós e nenhum nó em foco. */
  readonly view?: 'auto' | 'files' | 'domains';
}

export interface RenderGraphOptions extends GraphMermaidOptions {
  readonly theme?: ThemeName;
  readonly maxWidth?: number;
  readonly maxNodeLabelWidth?: number;
}

function sanitizeMermaidLabel(raw: string, maxLen = 28): string {
  const clean = stripUnsafeAnsi(raw)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/["`[\](){}<>|;]/g, '')
    .trim();
  if (clean.length <= maxLen) return clean || 'node';
  return `${clean.slice(0, maxLen - 1)}…`;
}

function formatNodeShape(nodeId: string, label: string, isFocus: boolean): string {
  if (isFocus) {
    return `${nodeId}[["★ ${label}"]]`;
  }
  return `${nodeId}["${label}"]`;
}

function buildDomainOverviewMermaid(graph: CodebaseGraph, direction: 'LR' | 'TD'): string {
  const lines: string[] = [`flowchart ${direction}`];
  const nodeDomain = new Map(graph.nodes.map((n) => [n.id, n.domain]));
  const domainIdMap = new Map<string, string>();

  graph.domains.forEach((domain, idx) => {
    const id = `D${idx}`;
    domainIdMap.set(domain.id, id);
    const label = sanitizeMermaidLabel(`${domain.name} (${domain.nodeIds.length})`, 26);
    lines.push(`  ${id}["${label}"]`);
  });

  const edgeCounts = new Map<string, number>();
  for (const edge of graph.edges) {
    const srcDom = nodeDomain.get(edge.source);
    const tgtDom = nodeDomain.get(edge.target);
    if (!srcDom || !tgtDom || srcDom === tgtDom) continue;
    const key = `${srcDom}=>${tgtDom}`;
    edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
  }

  for (const [key, count] of edgeCounts.entries()) {
    const [srcDom, tgtDom] = key.split('=>');
    if (!srcDom || !tgtDom) continue;
    const srcId = domainIdMap.get(srcDom);
    const tgtId = domainIdMap.get(tgtDom);
    if (!srcId || !tgtId) continue;
    lines.push(`  ${srcId} -->|${count}| ${tgtId}`);
  }

  return lines.join('\n');
}

/**
 * Converte um `CodebaseGraph` (ou subgrafo de impacto) em código Mermaid `flowchart`.
 */
export function graphToMermaid(
  graph: CodebaseGraph,
  options: GraphMermaidOptions = {},
): string {
  const direction = options.direction ?? 'LR';
  const maxNodes = options.maxNodes ?? 18;
  const groupByDomain = options.groupByDomain ?? true;
  const view = options.view ?? 'auto';

  if (graph.nodes.length === 0) {
    return `flowchart ${direction}\n  EMPTY["Nenhum arquivo encontrado"]`;
  }

  if (view === 'domains' || (view === 'auto' && !options.focusNodeId && graph.nodes.length > maxNodes)) {
    return buildDomainOverviewMermaid(graph, direction);
  }

  // Seleciona os nós mais relevantes (priorizando foco, modificados no Git e maior centralidade)
  const prioritized = [...graph.nodes].sort((a, b) => {
    if (a.id === options.focusNodeId) return -1;
    if (b.id === options.focusNodeId) return 1;
    const aMod = a.gitStatus !== 'clean' ? 1 : 0;
    const bMod = b.gitStatus !== 'clean' ? 1 : 0;
    if (aMod !== bMod) return bMod - aMod;
    return b.centrality - a.centrality || a.relPath.localeCompare(b.relPath);
  });

  const selectedNodes = prioritized.slice(0, maxNodes);
  const selectedIds = new Set(selectedNodes.map((n) => n.id));
  const idMap = new Map<string, string>();
  selectedNodes.forEach((n, idx) => idMap.set(n.id, `N${idx}`));

  const lines: string[] = [`flowchart ${direction}`];

  const byDomain = new Map<string, GraphNode[]>();
  for (const node of selectedNodes) {
    const list = byDomain.get(node.domain) ?? [];
    list.push(node);
    byDomain.set(node.domain, list);
  }

  if (groupByDomain && byDomain.size > 1) {
    let sgIdx = 0;
    for (const [domain, nodes] of byDomain.entries()) {
      const sgLabel = sanitizeMermaidLabel(domain, 22);
      lines.push(`  subgraph SG${sgIdx++} ["${sgLabel}"]`);
      for (const node of nodes) {
        const nid = idMap.get(node.id)!;
        const gitPrefix = node.gitStatus !== 'clean' ? '* ' : '';
        const label = sanitizeMermaidLabel(`${gitPrefix}${node.name}`, 24);
        lines.push(`    ${formatNodeShape(nid, label, node.id === options.focusNodeId)}`);
      }
      lines.push('  end');
    }
  } else {
    for (const node of selectedNodes) {
      const nid = idMap.get(node.id)!;
      const gitPrefix = node.gitStatus !== 'clean' ? '* ' : '';
      const label = sanitizeMermaidLabel(`${gitPrefix}${node.name}`, 24);
      lines.push(`  ${formatNodeShape(nid, label, node.id === options.focusNodeId)}`);
    }
  }

  for (const edge of graph.edges) {
    if (!selectedIds.has(edge.source) || !selectedIds.has(edge.target)) continue;
    const src = idMap.get(edge.source);
    const tgt = idMap.get(edge.target);
    if (!src || !tgt) continue;
    const arrow = edge.kind === 'reexports' ? '-.->' : '-->';
    lines.push(`  ${src} ${arrow} ${tgt}`);
  }

  return lines.join('\n');
}

/**
 * Renderiza o grafo diretamente em linhas Unicode/ANSI 2D usando `@leosdc/termaid`.
 */
export function renderGraphToTerminal(
  graph: CodebaseGraph,
  options: RenderGraphOptions = {},
): RenderMermaidResult {
  const mermaid = graphToMermaid(graph, options);
  return renderMermaid(mermaid, {
    theme: options.theme ?? 'midnight',
    maxWidth: options.maxWidth,
    maxNodeLabelWidth: options.maxNodeLabelWidth ?? 26,
  });
}
