/**
 * `@leosdc/mindio` — Public Library API (SPEC-001).
 * Exporta o motor de análise topológica ($0 tokens), renderização 2D via `@leosdc/termaid`,
 * exportação de contexto para agentes e TUI interativa embutível no `@leosdc/exploreio`.
 */

export const MINDIO_VERSION = '0.1.0';

export {
  analyzeCodebase,
  extractImpactSubgraph,
  GRAPH_SCHEMA_VERSION,
  HeuristicDecisionProvider,
  inferDomain,
} from './graph/builder.js';
export { DefaultMultiLangExtractor, resolveInternalImport } from './graph/extractor.js';
export { normalizeRelPath, readGitStatusMap } from './graph/git.js';
export { scanRepositoryFiles } from './graph/scanner.js';
export { exportContextMarkdown } from './render/context.js';
export {
  graphToMermaid,
  renderGraphToTerminal,
  type GraphMermaidOptions,
  type RenderGraphOptions,
} from './render/mermaid.js';
export { openInExploreio, type OpenInExploreioOptions, type OpenInExploreioResult } from './bridge/exploreio.js';
export { runMindioTui, sliceAnsiLine, type MindioTuiOptions } from './tui/app.js';
export {
  openBrowserUrl,
  startMindioWebServer,
  type MindioWebServerHandle,
  type StartMindioWebServerOptions,
} from './web/server.js';
export { buildMindioWebHtml } from './web/template.js';

export type {
  AnalyzeOptions,
  ArchitecturalLayer,
  CodebaseGraph,
  CodebaseStats,
  DecisionTriageProvider,
  DomainGroup,
  ExportedSymbol,
  GitFileStatus,
  GraphEdge,
  GraphNode,
  RawImport,
  SubgraphOptions,
  SymbolExtractor,
  SymbolKind,
} from './graph/types.js';
