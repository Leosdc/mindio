/**
 * Exportador de contexto enxuto (Markdown) para agentes de IA.
 * Entrega apenas a topologia, contratos exportados e raio de impacto — economizando tokens.
 */

import { extractImpactSubgraph } from '../graph/builder.js';
import type { CodebaseGraph } from '../graph/types.js';
import { graphToMermaid } from './mermaid.js';

export function exportContextMarkdown(
  graph: CodebaseGraph,
  focusNodeId?: string,
  depth = 1,
): string {
  const lines: string[] = [];
  lines.push(`# Mindio Architecture Context — \`${graph.repoName}\``);
  lines.push('');
  lines.push(
    `- **Arquivos:** ${graph.stats.totalFiles} | **Arestas:** ${graph.stats.totalEdges} | **Domínios:** ${graph.stats.totalDomains} | **Ciclos:** ${graph.stats.totalCycles} | **Git modificados:** ${graph.stats.modifiedFiles}`,
  );
  lines.push(
    `- **Análise local:** ${graph.durationMs}ms · **~${graph.stats.estimatedTokensSaved.toLocaleString('en-US')} tokens economizados** (Camada 1 offline)`,
  );
  lines.push('');

  if (focusNodeId) {
    const focus = graph.nodes.find((n) => n.id === focusNodeId);
    if (focus) {
      const sub = extractImpactSubgraph(graph, focusNodeId, { depth });
      const incoming = graph.edges.filter((e) => e.target === focusNodeId).map((e) => e.source);
      const outgoing = graph.edges.filter((e) => e.source === focusNodeId).map((e) => e.target);

      lines.push(`## Nó em Foco: \`${focus.relPath}\``);
      lines.push(
        `- **Domínio:** \`${focus.domain}\` · **Camada:** \`${focus.layer}\` · **Centralidade:** ${focus.centrality} · **Risco:** ${focus.riskScore} · **Git:** ${focus.gitStatus}`,
      );
      if (focus.exports.length > 0) {
        const syms = focus.exports.slice(0, 15).map((s) => `\`${s.name}\` (${s.kind}:${s.line})`);
        lines.push(`- **Exports:** ${syms.join(', ')}`);
      }
      lines.push(`- **Importa (${outgoing.length}):** ${outgoing.length ? outgoing.map((p) => `\`${p}\``).join(', ') : '_nenhum_'}`);
      lines.push(`- **Importado por (${incoming.length}):** ${incoming.length ? incoming.map((p) => `\`${p}\``).join(', ') : '_nenhum_'}`);
      lines.push('');
      lines.push('```mermaid');
      lines.push(graphToMermaid(sub, { focusNodeId, view: 'files' }));
      lines.push('```');
      return lines.join('\n');
    }
  }

  lines.push('## Domínios');
  for (const domain of graph.domains) {
    lines.push(`- **${domain.name}** (\`${domain.layer}\`) — ${domain.nodeIds.length} arquivo(s)`);
  }

  const hubs = [...graph.nodes]
    .sort((a, b) => b.centrality - a.centrality)
    .slice(0, 8);
  if (hubs.length > 0) {
    lines.push('');
    lines.push('## Hubs Estruturais (maior centralidade)');
    for (const hub of hubs) {
      lines.push(`- \`${hub.relPath}\` — in:${hub.inDegree} out:${hub.outDegree} · risco:${hub.riskScore}`);
    }
  }

  lines.push('');
  lines.push('```mermaid');
  lines.push(graphToMermaid(graph, { view: 'auto' }));
  lines.push('```');
  return lines.join('\n');
}
