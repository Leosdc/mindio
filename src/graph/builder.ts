/**
 * Construtor do grafo de conhecimento (Camada 1) + provedor heurístico local ($0 tokens)
 * compatível com o contrato `DecisionTriageProvider` (Camada 2 / Gemini Decisions).
 */

import path from 'node:path';
import { DefaultMultiLangExtractor, resolveInternalImport } from './extractor.js';
import { readGitStatusMap } from './git.js';
import { scanRepositoryFiles } from './scanner.js';
import type {
  AnalyzeOptions,
  ArchitecturalLayer,
  CodebaseGraph,
  DecisionTriageProvider,
  DomainGroup,
  GraphEdge,
  GraphNode,
  SubgraphOptions,
} from './types.js';

export const GRAPH_SCHEMA_VERSION = '1.0.0';

/**
 * Provedor determinístico local (0ms, $0 tokens) que implementa a mesma interface
 * da Camada 2 (Gemini Decisions API), servindo como padrão offline e fallback seguro.
 */
export class HeuristicDecisionProvider implements DecisionTriageProvider {
  readonly name = 'heuristic-local-zero-token';

  classifyLayer(node: { relPath: string; domain: string }): ArchitecturalLayer {
    const p = node.relPath.toLowerCase();
    const d = node.domain.toLowerCase();
    if (p.includes('.test.') || p.includes('.spec.') || d === 'test' || d === 'tests' || d === '__tests__') {
      return 'test';
    }
    if (p.endsWith('cli.ts') || p.endsWith('cli.js') || d === 'cli' || d === 'bin') {
      return 'cli';
    }
    if (d === 'tui' || d === 'ui' || d === 'renderers' || d === 'render' || d === 'themes' || d === 'components') {
      return 'ui';
    }
    if (d === 'config' || p.includes('config') || p.includes('settings')) {
      return 'config';
    }
    if (d === 'fs' || d === 'bridge' || d === 'infra' || d === 'git' || d === 'io' || d === 'scripts') {
      return 'infra';
    }
    if (d === 'data' || d === 'db' || d === 'models' || d === 'store' || d === 'schema') {
      return 'data';
    }
    if (d === 'docs') return 'docs';
    return 'core';
  }

  scoreImpactRisk(node: { gitStatus: string; inDegree: number; centrality: number }): number {
    let score = node.centrality * 0.65;
    if (node.gitStatus === 'modified') score += 0.25;
    else if (node.gitStatus === 'added' || node.gitStatus === 'untracked') score += 0.15;
    if (node.inDegree >= 5) score += 0.1;
    return Math.min(1, Number(score.toFixed(2)));
  }
}

export function inferDomain(relPath: string): string {
  const parts = relPath.split('/');
  if (parts.length <= 1) return 'root';
  if (parts[0] === 'src' || parts[0] === 'lib' || parts[0] === 'packages') {
    return parts.length >= 3 ? (parts[1] ?? 'root') : 'root';
  }
  return parts[0] ?? 'root';
}

function detectCycles(nodeIds: readonly string[], edges: readonly GraphEdge[], maxCycles = 25): string[][] {
  const adj = new Map<string, string[]>();
  for (const edge of edges) {
    const list = adj.get(edge.source) ?? [];
    list.push(edge.target);
    adj.set(edge.source, list);
  }

  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  function dfs(u: string): void {
    if (cycles.length >= maxCycles) return;
    state.set(u, 1);
    stack.push(u);

    for (const v of adj.get(u) ?? []) {
      if (cycles.length >= maxCycles) break;
      const st = state.get(v) ?? 0;
      if (st === 1) {
        const idx = stack.indexOf(v);
        if (idx !== -1) {
          const cycle = [...stack.slice(idx), v];
          const sig = [...cycle.slice(0, -1)].sort().join('|');
          if (!seenSignatures.has(sig)) {
            seenSignatures.add(sig);
            cycles.push(cycle);
          }
        }
      } else if (st === 0) {
        dfs(v);
      }
    }

    stack.pop();
    state.set(u, 2);
  }

  for (const id of nodeIds) {
    if (cycles.length >= maxCycles) break;
    if ((state.get(id) ?? 0) === 0) dfs(id);
  }

  return cycles;
}

/**
 * Analisa um repositório local e constrói o `CodebaseGraph` completo em memória.
 */
export async function analyzeCodebase(
  rootDir: string,
  options: AnalyzeOptions = {},
): Promise<CodebaseGraph> {
  const started = Date.now();
  const resolvedRoot = path.resolve(rootDir);
  const repoName = path.basename(resolvedRoot);
  const extractor = options.extractor ?? new DefaultMultiLangExtractor();
  const decisionProvider = options.decisionProvider ?? new HeuristicDecisionProvider();

  const [files, gitMap] = await Promise.all([
    scanRepositoryFiles(resolvedRoot, {
      maxFiles: options.maxFiles,
      maxFileBytes: options.maxFileBytes,
    }),
    options.includeGitStatus === false ? Promise.resolve(new Map()) : readGitStatusMap(resolvedRoot),
  ]);

  const knownFiles = new Set(files.map((f) => f.relPath));
  const rawEdges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const extractedByPath = new Map<
    string,
    {
      language: string;
      exports: ReturnType<typeof extractor.extract>['exports'];
    }
  >();

  let totalBytes = 0;

  for (const file of files) {
    totalBytes += file.sizeBytes;
    const info = extractor.extract(file.relPath, file.content);
    extractedByPath.set(file.relPath, { language: info.language, exports: info.exports });

    for (const imp of info.imports) {
      const resolved = resolveInternalImport(file.relPath, imp.specifier, knownFiles, info.language);
      if (!resolved || resolved === file.relPath) continue;
      const key = `${file.relPath}->${resolved}:${imp.kind}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      rawEdges.push({
        source: file.relPath,
        target: resolved,
        kind: imp.kind,
        specifier: imp.specifier,
        line: imp.line,
      });
    }
  }

  const inDegreeMap = new Map<string, number>();
  const outDegreeMap = new Map<string, number>();
  for (const edge of rawEdges) {
    outDegreeMap.set(edge.source, (outDegreeMap.get(edge.source) ?? 0) + 1);
    inDegreeMap.set(edge.target, (inDegreeMap.get(edge.target) ?? 0) + 1);
  }

  let maxDegree = 1;
  for (const file of files) {
    const deg = (inDegreeMap.get(file.relPath) ?? 0) * 2 + (outDegreeMap.get(file.relPath) ?? 0);
    if (deg > maxDegree) maxDegree = deg;
  }

  const nodes: GraphNode[] = [];
  for (const file of files) {
    const extracted = extractedByPath.get(file.relPath);
    const domain = inferDomain(file.relPath);
    const inDegree = inDegreeMap.get(file.relPath) ?? 0;
    const outDegree = outDegreeMap.get(file.relPath) ?? 0;
    const centrality = Number((((inDegree * 2 + outDegree) / maxDegree)).toFixed(2));
    const gitStatus = gitMap.get(file.relPath) ?? 'clean';
    const layer = await decisionProvider.classifyLayer({
      relPath: file.relPath,
      domain,
      language: extracted?.language ?? 'unknown',
      exports: extracted?.exports ?? [],
    });
    const riskScore = await decisionProvider.scoreImpactRisk({
      relPath: file.relPath,
      gitStatus,
      inDegree,
      outDegree,
      centrality,
    });

    nodes.push({
      id: file.relPath,
      relPath: file.relPath,
      absPath: file.absPath,
      name: file.name,
      ext: file.ext,
      language: extracted?.language ?? 'unknown',
      domain,
      layer,
      sizeBytes: file.sizeBytes,
      lines: file.lines,
      hash: file.hash,
      gitStatus,
      riskScore,
      exports: extracted?.exports ?? [],
      inDegree,
      outDegree,
      centrality,
    });
  }

  // Agrupa domínios ordenados por quantidade de arquivos
  const domainMap = new Map<string, GraphNode[]>();
  for (const node of nodes) {
    const list = domainMap.get(node.domain) ?? [];
    list.push(node);
    domainMap.set(node.domain, list);
  }

  const domains: DomainGroup[] = [...domainMap.entries()]
    .map(([name, groupNodes]) => {
      const layerCounts = new Map<ArchitecturalLayer, number>();
      for (const n of groupNodes) {
        layerCounts.set(n.layer, (layerCounts.get(n.layer) ?? 0) + 1);
      }
      const dominantLayer =
        [...layerCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'unknown';
      return {
        id: name,
        name,
        layer: dominantLayer,
        nodeIds: groupNodes.map((n) => n.id),
      };
    })
    .sort((a, b) => b.nodeIds.length - a.nodeIds.length || a.name.localeCompare(b.name));

  const cycles = detectCycles(
    nodes.map((n) => n.id),
    rawEdges,
  );

  const modifiedFiles = nodes.filter((n) => n.gitStatus !== 'clean').length;
  // ~4 bytes/token aproximação padrão de envio de código bruto
  const estimatedTokensSaved = Math.round(totalBytes / 4);

  return {
    version: GRAPH_SCHEMA_VERSION,
    rootDir: resolvedRoot,
    repoName,
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    nodes,
    edges: rawEdges,
    domains,
    cycles,
    stats: {
      totalFiles: nodes.length,
      totalEdges: rawEdges.length,
      totalDomains: domains.length,
      totalCycles: cycles.length,
      modifiedFiles,
      estimatedTokensSaved,
    },
  };
}

/**
 * Extrai o subgrafo de impacto ao redor de um nó alvo até profundidade `depth`.
 */
export function extractImpactSubgraph(
  graph: CodebaseGraph,
  focusNodeId: string,
  options: SubgraphOptions = {},
): CodebaseGraph {
  const depth = Math.max(1, options.depth ?? 1);
  const direction = options.direction ?? 'both';

  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  if (!nodeById.has(focusNodeId)) {
    return {
      ...graph,
      nodes: [],
      edges: [],
      domains: [],
      cycles: [],
      stats: { ...graph.stats, totalFiles: 0, totalEdges: 0, totalDomains: 0, totalCycles: 0 },
    };
  }

  const visited = new Set<string>([focusNodeId]);
  let frontier = [focusNodeId];

  for (let step = 0; step < depth && frontier.length > 0; step++) {
    const next: string[] = [];
    for (const current of frontier) {
      for (const edge of graph.edges) {
        if ((direction === 'both' || direction === 'outgoing') && edge.source === current) {
          if (!visited.has(edge.target)) {
            visited.add(edge.target);
            next.push(edge.target);
          }
        }
        if ((direction === 'both' || direction === 'incoming') && edge.target === current) {
          if (!visited.has(edge.source)) {
            visited.add(edge.source);
            next.push(edge.source);
          }
        }
      }
    }
    frontier = next;
  }

  const subNodes = graph.nodes.filter((n) => visited.has(n.id));
  const subEdges = graph.edges.filter((e) => visited.has(e.source) && visited.has(e.target));
  const subDomains = graph.domains
    .map((d) => ({ ...d, nodeIds: d.nodeIds.filter((id) => visited.has(id)) }))
    .filter((d) => d.nodeIds.length > 0);
  const subCycles = graph.cycles.filter((cycle) => cycle.every((id) => visited.has(id)));

  return {
    ...graph,
    nodes: subNodes,
    edges: subEdges,
    domains: subDomains,
    cycles: subCycles,
    stats: {
      totalFiles: subNodes.length,
      totalEdges: subEdges.length,
      totalDomains: subDomains.length,
      totalCycles: subCycles.length,
      modifiedFiles: subNodes.filter((n) => n.gitStatus !== 'clean').length,
      estimatedTokensSaved: graph.stats.estimatedTokensSaved,
    },
  };
}
