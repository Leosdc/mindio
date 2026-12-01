import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  analyzeCodebase,
  DefaultMultiLangExtractor,
  exportContextMarkdown,
  extractImpactSubgraph,
  graphToMermaid,
  renderGraphToTerminal,
  resolveInternalImport,
  sliceAnsiLine,
  startMindioWebServer,
} from '../index.js';
import { parseMindioArgs } from '../cli.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MINDIO_ROOT = path.resolve(__dirname, '..', '..');

test('DefaultMultiLangExtractor extrai imports, reexports e exports em TypeScript', () => {
  const extractor = new DefaultMultiLangExtractor();
  const sample = [
    "import { foo } from './foo.js';",
    "export { bar } from './bar/index.js';",
    'export interface MyContract { id: string; }',
    'export async function runTask() { return foo; }',
    'export class Engine {}',
  ].join('\n');

  const res = extractor.extract('src/sample.ts', sample);
  assert.equal(res.language, 'typescript');
  assert.equal(res.imports.length, 2);
  assert.equal(res.imports[0]?.kind, 'imports');
  assert.equal(res.imports[1]?.kind, 'reexports');
  assert.deepEqual(
    res.exports.map((e) => e.name).sort(),
    ['Engine', 'MyContract', 'runTask'],
  );
});

test('resolveInternalImport resolve .js para .ts em projetos ESM', () => {
  const known = new Set(['src/cli.ts', 'src/graph/builder.ts', 'src/render/index.ts']);
  assert.equal(
    resolveInternalImport('src/cli.ts', './graph/builder.js', known, 'typescript'),
    'src/graph/builder.ts',
  );
  assert.equal(
    resolveInternalImport('src/cli.ts', './render', known, 'typescript'),
    'src/render/index.ts',
  );
  assert.equal(
    resolveInternalImport('src/cli.ts', '@leosdc/termaid', known, 'typescript'),
    null,
  );
});

test('analyzeCodebase analisa o proprio repositorio mindio em < 500ms e gera grafo Termaid', async () => {
  const graph = await analyzeCodebase(MINDIO_ROOT, { includeGitStatus: false });
  assert.ok(graph.stats.totalFiles >= 8, `esperado >= 8 arquivos, recebeu ${graph.stats.totalFiles}`);
  assert.ok(graph.stats.totalEdges >= 5, `esperado >= 5 arestas, recebeu ${graph.stats.totalEdges}`);
  assert.ok(graph.durationMs < 500, `esperado < 500ms, levou ${graph.durationMs}ms`);

  const focusId = 'src/index.ts';
  const sub = extractImpactSubgraph(graph, focusId, { depth: 1 });
  assert.ok(sub.nodes.some((n) => n.id === focusId));
  assert.ok(sub.edges.length > 0);

  const mermaid = graphToMermaid(sub, { focusNodeId: focusId, view: 'files' });
  assert.ok(mermaid.startsWith('flowchart LR'));

  const rendered = renderGraphToTerminal(sub, { theme: 'midnight', focusNodeId: focusId });
  assert.equal(rendered.ok, true);
  assert.ok(rendered.lines.length > 0);

  const ctx = exportContextMarkdown(graph, focusId);
  assert.ok(ctx.includes('Mindio Architecture Context'));
  assert.ok(ctx.includes('```mermaid'));
});

test('sliceAnsiLine preserva sequencias SGR e aplica pan horizontal sem corromper largura', () => {
  const colored = '\x1b[38;2;96;205;255mHelloWorld\x1b[0m';
  const sliced = sliceAnsiLine(colored, 5, 5);
  assert.ok(sliced.includes('World'));
  assert.ok(sliced.startsWith('\x1b[38;2;96;205;255m'));
});

test('parseMindioArgs interpreta flags da CLI corretamente', () => {
  const parsed = parseMindioArgs([
    './repo',
    '--print',
    '--web',
    '--focus',
    'src/cli.ts',
    '--depth',
    '2',
    '--theme',
    'nord',
  ]);
  assert.equal(parsed.targetDir, './repo');
  assert.equal(parsed.printMode, true);
  assert.equal(parsed.webMode, true);
  assert.equal(parsed.focus, 'src/cli.ts');
  assert.equal(parsed.depth, 2);
  assert.equal(parsed.theme, 'nord');
});

test('startMindioWebServer exige token valido e serve HTML e JSON em 127.0.0.1', async () => {
  const graph = await analyzeCodebase(MINDIO_ROOT, { includeGitStatus: false });
  const srv = await startMindioWebServer({ graph, theme: 'midnight', openBrowser: false });
  try {
    const noToken = await fetch(`http://127.0.0.1:${srv.port}/api/graph`);
    assert.equal(noToken.status, 403);

    const htmlRes = await fetch(srv.url);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('id="graphSvg"'));

    const jsonRes = await fetch(`http://127.0.0.1:${srv.port}/api/graph?token=${srv.token}`);
    assert.equal(jsonRes.status, 200);
    const body = (await jsonRes.json()) as { stats: { totalFiles: number } };
    assert.equal(body.stats.totalFiles, graph.stats.totalFiles);
  } finally {
    await srv.close();
  }
});

test('startMindioWebServer encerra rapidamente mesmo com conexao HTTP keep-alive aberta', async () => {
  const graph = await analyzeCodebase(MINDIO_ROOT, { includeGitStatus: false });
  const srv = await startMindioWebServer({ graph, theme: 'midnight', openBrowser: false });
  const agent = new http.Agent({ keepAlive: true, keepAliveMsecs: 60_000 });
  try {
    await new Promise<void>((resolve, reject) => {
      const req = http.get(
        `http://127.0.0.1:${srv.port}/api/graph?token=${srv.token}`,
        { agent },
        (res) => {
          res.resume();
          res.once('end', () => resolve());
        },
      );
      req.once('error', reject);
    });

    const startedAt = Date.now();
    await srv.close();
    const elapsedMs = Date.now() - startedAt;
    assert.ok(elapsedMs < 500, `Esperado close() rapido, levou ${elapsedMs}ms`);
  } finally {
    agent.destroy();
    await srv.close();
  }
});
