/**
 * Tipos canônicos do grafo de conhecimento do @leosdc/mindio (SPEC-001).
 * Projetado para zero custo de tokens na Camada 1 (topologia local) e
 * interface plugável para Camada 2 (Gemini Decisions API — zero output tokens).
 */

export type GitFileStatus = 'clean' | 'modified' | 'added' | 'untracked';

export type ArchitecturalLayer =
  | 'cli'
  | 'ui'
  | 'core'
  | 'data'
  | 'infra'
  | 'config'
  | 'test'
  | 'docs'
  | 'unknown';

export type SymbolKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'const'
  | 'enum'
  | 'module';

export interface ExportedSymbol {
  readonly name: string;
  readonly kind: SymbolKind;
  readonly line: number;
}

export interface RawImport {
  readonly specifier: string;
  readonly line: number;
  readonly kind: 'imports' | 'reexports' | 'dynamic';
}

export interface GraphNode {
  readonly id: string;
  readonly relPath: string;
  readonly absPath: string;
  readonly name: string;
  readonly ext: string;
  readonly language: string;
  readonly domain: string;
  readonly layer: ArchitecturalLayer;
  readonly sizeBytes: number;
  readonly lines: number;
  readonly hash: string;
  readonly gitStatus: GitFileStatus;
  readonly riskScore: number;
  readonly exports: readonly ExportedSymbol[];
  readonly inDegree: number;
  readonly outDegree: number;
  readonly centrality: number;
}

export interface GraphEdge {
  readonly source: string;
  readonly target: string;
  readonly kind: 'imports' | 'reexports' | 'dynamic';
  readonly specifier: string;
  readonly line: number;
}

export interface DomainGroup {
  readonly id: string;
  readonly name: string;
  readonly layer: ArchitecturalLayer;
  readonly nodeIds: readonly string[];
}

export interface CodebaseStats {
  readonly totalFiles: number;
  readonly totalEdges: number;
  readonly totalDomains: number;
  readonly totalCycles: number;
  readonly modifiedFiles: number;
  /** Estimativa aproximada de tokens economizados ao evitar envio bruto de código para LLMs generativos. */
  readonly estimatedTokensSaved: number;
}

export interface CodebaseGraph {
  readonly version: string;
  readonly rootDir: string;
  readonly repoName: string;
  readonly generatedAt: string;
  readonly durationMs: number;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly domains: readonly DomainGroup[];
  readonly cycles: readonly (readonly string[])[];
  readonly stats: CodebaseStats;
}

/**
 * Contrato plugável para extratores estruturais (permite plugar web-tree-sitter sem quebrar a API).
 */
export interface SymbolExtractor {
  readonly name: string;
  extract(relPath: string, content: string): {
    readonly language: string;
    readonly imports: readonly RawImport[];
    readonly exports: readonly ExportedSymbol[];
  };
}

/**
 * Contrato plugável para Camada 2 (Triagem IA via Gemini Decisions API — zero output tokens).
 * Por padrão, usa HeuristicDecisionProvider ($0, 0ms, 100% offline).
 */
export interface DecisionTriageProvider {
  readonly name: string;
  classifyLayer(node: {
    relPath: string;
    domain: string;
    language: string;
    exports: readonly ExportedSymbol[];
  }): Promise<ArchitecturalLayer> | ArchitecturalLayer;
  scoreImpactRisk(node: {
    relPath: string;
    gitStatus: GitFileStatus;
    inDegree: number;
    outDegree: number;
    centrality: number;
  }): Promise<number> | number;
}

export interface AnalyzeOptions {
  readonly maxFiles?: number;
  readonly maxFileBytes?: number;
  readonly includeGitStatus?: boolean;
  readonly extractor?: SymbolExtractor;
  readonly decisionProvider?: DecisionTriageProvider;
}

export interface SubgraphOptions {
  readonly depth?: number;
  readonly direction?: 'both' | 'incoming' | 'outgoing';
}
