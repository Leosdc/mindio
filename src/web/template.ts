/**
 * Template HTML/CSS/SVG/JS 100% offline e zero-dependências para o visualizador
 * web interativo do `@leosdc/mindio` em localhost.
 *
 * Modos de visualização:
 * - `domains`: Mapa macro de Domínios/Projetos em grid 2D (padrão automático p/ > 80 arquivos)
 * - `files`: Grafo de arquivos em clusters 2D multi-coluna (nunca torre vertical)
 * - `impact`: Fluxo em 3 colunas (Usado por -> ★ Foco -> Importa)
 *
 * Usa DOM seguro (`textContent` / `createElement` / `createElementNS`) contra XSS.
 */

import type { ThemeName } from '@leosdc/termaid';

export function buildMindioWebHtml(options: {
  readonly repoName: string;
  readonly token: string;
  readonly initialTheme: ThemeName;
  readonly initialFocus?: string;
}): string {
  const safeRepo = options.repoName.replace(/[<>&"']/g, '');
  const initialConfig = JSON.stringify({
    token: options.token,
    theme: options.initialTheme,
    focus: options.initialFocus ?? null,
  });

  return `<!DOCTYPE html>
<html lang="pt-BR" data-theme="${options.initialTheme}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>mindio — ${safeRepo}</title>
<style>
  :root, [data-theme="midnight"] {
    --bg: #080d1a;
    --bg-panel: #0f172a;
    --bg-card: #16213a;
    --bg-hover: #1e2d4d;
    --border: #253658;
    --text: #e6edf8;
    --muted: #8ea1c2;
    --accent: #38bdf8;
    --accent-soft: rgba(56, 189, 248, 0.16);
    --incoming: #c084fc;
    --outgoing: #38bdf8;
    --git: #fbbf24;
    --danger: #f87171;
    --ok: #34d399;
    --grid: rgba(148, 163, 184, 0.055);
  }
  [data-theme="parchment"] {
    --bg: #f6f2e8;
    --bg-panel: #efe9da;
    --bg-card: #fffdf7;
    --bg-hover: #e7dec8;
    --border: #cfc4ab;
    --text: #221d14;
    --muted: #6c614d;
    --accent: #b45309;
    --accent-soft: rgba(180, 83, 9, 0.14);
    --incoming: #9d174d;
    --outgoing: #0369a1;
    --git: #d97706;
    --danger: #dc2626;
    --ok: #15803d;
    --grid: rgba(34, 29, 20, 0.06);
  }
  [data-theme="nord"] {
    --bg: #2e3440;
    --bg-panel: #3b4252;
    --bg-card: #434c5e;
    --bg-hover: #4c566a;
    --border: #556075;
    --text: #eceff4;
    --muted: #aeb8cc;
    --accent: #88c0d0;
    --accent-soft: rgba(136, 192, 208, 0.18);
    --incoming: #b48ead;
    --outgoing: #88c0d0;
    --git: #ebcb8b;
    --danger: #bf616a;
    --ok: #a3be8c;
    --grid: rgba(236, 239, 244, 0.05);
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%; height: 100%; overflow: hidden;
    background: var(--bg); color: var(--text);
    font-family: "Segoe UI Variable Text", "Inter", system-ui, -apple-system, sans-serif;
    font-size: 13px;
  }

  .app { display: grid; grid-template-rows: 54px 1fr; height: 100vh; }

  header {
    display: flex; align-items: center; gap: 10px; padding: 0 14px;
    background: var(--bg-panel); border-bottom: 1px solid var(--border);
    user-select: none;
  }
  .brand {
    display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px;
    color: var(--accent); letter-spacing: 0.3px; white-space: nowrap;
  }
  .brand-pill {
    font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px;
    background: var(--accent-soft); color: var(--accent); border: 1px solid var(--border);
  }
  .segmented {
    display: inline-flex; background: var(--bg); border: 1px solid var(--border);
    border-radius: 8px; padding: 2px; gap: 2px;
  }
  .segmented button {
    border: none; background: transparent; padding: 4px 10px; border-radius: 6px;
    font-size: 11.5px; color: var(--muted); font-weight: 600;
  }
  .segmented button.active {
    background: var(--accent-soft); color: var(--accent);
  }
  .stats { color: var(--muted); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .spacer { flex: 1; }

  .search-box {
    background: var(--bg); border: 1px solid var(--border); color: var(--text);
    padding: 5px 10px; border-radius: 8px; width: 195px; font-size: 12px; outline: none;
  }
  .search-box:focus { border-color: var(--accent); }

  button, select {
    background: var(--bg-card); color: var(--text); border: 1px solid var(--border);
    padding: 5px 10px; border-radius: 8px; font-size: 12px; cursor: pointer;
    transition: border-color 0.15s, background 0.15s;
  }
  button:hover, select:hover { border-color: var(--accent); background: var(--bg-hover); }
  button.active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent); }

  .workspace { display: grid; grid-template-columns: 1fr 330px; min-height: 0; }

  .stage-wrap {
    position: relative; overflow: hidden;
    background:
      radial-gradient(circle at 50% 40%, rgba(56, 189, 248, 0.05), transparent 60%),
      linear-gradient(var(--grid) 1px, transparent 1px),
      linear-gradient(90deg, var(--grid) 1px, transparent 1px);
    background-size: 100% 100%, 28px 28px, 28px 28px;
  }
  svg#graphSvg { width: 100%; height: 100%; cursor: grab; display: block; }
  svg#graphSvg.dragging { cursor: grabbing; }

  .topbar-float {
    position: absolute; left: 14px; top: 14px; right: 14px;
    display: flex; justify-content: space-between; align-items: center; pointer-events: none; gap: 10px;
  }
  .legend, .breadcrumb {
    pointer-events: auto; display: flex; gap: 10px; align-items: center;
    background: var(--bg-panel); padding: 6px 12px; border-radius: 10px;
    border: 1px solid var(--border); font-size: 11px; color: var(--muted);
    box-shadow: 0 6px 20px rgba(0,0,0,0.22);
  }
  .crumb-btn {
    background: transparent; border: none; padding: 0; color: var(--accent);
    font-size: 11.5px; font-weight: 600; cursor: pointer;
  }
  .crumb-btn:hover { text-decoration: underline; background: transparent; }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 4px; }

  .toolbar {
    position: absolute; left: 14px; bottom: 14px; display: flex; gap: 6px;
    background: var(--bg-panel); padding: 6px; border-radius: 10px;
    border: 1px solid var(--border); box-shadow: 0 8px 24px rgba(0,0,0,0.28);
  }

  aside {
    background: var(--bg-panel); border-left: 1px solid var(--border);
    display: flex; flex-direction: column; min-height: 0; overflow-y: auto;
    padding: 14px; gap: 12px;
  }
  .section-title {
    font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.7px;
    color: var(--muted); margin-bottom: 4px;
  }
  .card {
    background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px;
    padding: 12px; display: flex; flex-direction: column; gap: 8px;
  }
  .node-path {
    font-family: ui-monospace, Consolas, monospace; font-size: 12px;
    word-break: break-all; color: var(--accent); font-weight: 600;
  }
  .kv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 11.5px; }
  .kv { background: var(--bg); padding: 6px 8px; border-radius: 6px; border: 1px solid var(--border); }
  .kv span { display: block; font-size: 10px; color: var(--muted); }
  .kv strong { font-size: 12px; }

  .pill-list { display: flex; flex-wrap: wrap; gap: 5px; }
  .pill {
    font-family: ui-monospace, Consolas, monospace; font-size: 11px;
    padding: 4px 8px; border-radius: 6px; background: var(--bg);
    border: 1px solid var(--border); color: var(--text); cursor: pointer;
    max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .pill:hover { border-color: var(--accent); color: var(--accent); }
  .pill.in { border-left: 3px solid var(--incoming); }
  .pill.out { border-left: 3px solid var(--outgoing); }

  .toast {
    position: fixed; right: 18px; bottom: 18px; background: var(--accent); color: #06101c;
    font-weight: 700; padding: 8px 14px; border-radius: 8px; opacity: 0;
    transform: translateY(8px); transition: opacity 0.2s, transform 0.2s; pointer-events: none;
  }
  .toast.show { opacity: 1; transform: translateY(0); }

  .domain-box { fill: var(--bg-panel); fill-opacity: 0.65; stroke: var(--border); stroke-width: 1.2; stroke-dasharray: 6 4; rx: 14; }
  .domain-label { fill: var(--muted); font-size: 11px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase; }
  .col-header { fill: var(--muted); font-size: 12px; font-weight: 700; letter-spacing: 0.8px; text-transform: uppercase; }

  .edge-path { fill: none; stroke: var(--border); stroke-width: 1.5; opacity: 0.55; transition: opacity 0.15s, stroke 0.15s; }
  .edge-path.reexports { stroke-dasharray: 5 3; }
  .edge-path.dim { opacity: 0.08; }
  .edge-path.out { stroke: var(--outgoing); stroke-width: 2.4; opacity: 0.95; }
  .edge-path.in { stroke: var(--incoming); stroke-width: 2.4; opacity: 0.95; }
  .edge-badge-bg { fill: var(--bg-panel); stroke: var(--border); stroke-width: 1; rx: 6; }
  .edge-badge-txt { fill: var(--muted); font-size: 10px; font-weight: 700; text-anchor: middle; dominant-baseline: central; }

  .node-g { cursor: pointer; transition: opacity 0.15s; }
  .node-g.dim { opacity: 0.2; }
  .node-rect { fill: var(--bg-card); stroke: var(--border); stroke-width: 1.4; rx: 10; }
  .node-g:hover .node-rect { stroke: var(--accent); stroke-width: 2.2; fill: var(--bg-hover); }
  .node-g.selected .node-rect { stroke: var(--accent); stroke-width: 2.8; fill: var(--bg-hover); filter: url(#softGlow); }
  .node-g.rel-out .node-rect { stroke: var(--outgoing); stroke-width: 2; }
  .node-g.rel-in .node-rect { stroke: var(--incoming); stroke-width: 2; }
  .node-title { fill: var(--text); font-size: 12.5px; font-weight: 600; pointer-events: none; }
  .node-sub { fill: var(--muted); font-size: 10.5px; pointer-events: none; }
  .node-badge-bg { fill: var(--bg); stroke: var(--border); stroke-width: 1; rx: 5; }
  .node-badge-txt { fill: var(--accent); font-size: 9.5px; font-weight: 700; text-anchor: middle; dominant-baseline: central; pointer-events: none; }
</style>
</head>
<body>
<div class="app">
  <header>
    <div class="brand">◆ mindio <span class="brand-pill" id="repoPill">${safeRepo}</span></div>
    <div class="segmented" id="modeSwitch">
      <button data-mode="domains" title="Mapa macro de Domínios/Projetos">Domínios</button>
      <button data-mode="files" title="Grafo de Arquivos em clusters 2D">Arquivos</button>
      <button data-mode="impact" title="Fluxo de impacto do nó selecionado (3 colunas)">Impacto</button>
    </div>
    <select id="domainSelect" title="Filtrar por domínio/projeto">
      <option value="">Todos os domínios</option>
    </select>
    <div class="stats" id="statsBar">Carregando…</div>
    <div class="spacer"></div>
    <input id="searchInput" class="search-box" type="search" placeholder="Buscar arquivo ou símbolo..." />
    <button id="btnGitFilter" title="Apenas arquivos modificados no Git">Git</button>
    <button id="btnCopyCtx" title="Copiar contexto Markdown enxuto para agentes de IA">📋 Contexto</button>
    <select id="themeSelect" title="Tema @leosdc">
      <option value="midnight">Midnight</option>
      <option value="parchment">Parchment</option>
      <option value="nord">Nord</option>
    </select>
  </header>

  <div class="workspace">
    <div class="stage-wrap">
      <div class="topbar-float">
        <div class="breadcrumb" id="breadcrumb"></div>
        <div class="legend">
          <span><i class="dot" style="background:var(--accent)"></i>Foco</span>
          <span><i class="dot" style="background:var(--outgoing)"></i>Importa</span>
          <span><i class="dot" style="background:var(--incoming)"></i>Usado por</span>
          <span><i class="dot" style="background:var(--git)"></i>Git</span>
        </div>
      </div>
      <svg id="graphSvg">
        <defs>
          <filter id="softGlow" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <marker id="arrowDefault" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--border)" />
          </marker>
          <marker id="arrowOut" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--outgoing)" />
          </marker>
          <marker id="arrowIn" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--incoming)" />
          </marker>
        </defs>
        <g id="viewport">
          <g id="domainsLayer"></g>
          <g id="edgesLayer"></g>
          <g id="nodesLayer"></g>
        </g>
      </svg>
      <div class="toolbar">
        <button id="btnZoomIn" title="Aumentar zoom">+</button>
        <button id="btnZoomOut" title="Diminuir zoom">−</button>
        <button id="btnFit" title="Enquadrar grafo na tela">Ajustar</button>
        <button id="btnClearSel" title="Limpar foco">Limpar foco</button>
      </div>
    </div>

    <aside id="inspector"></aside>
  </div>
</div>
<div class="toast" id="toast"></div>

<script>
const BOOT = ${initialConfig};
const SVG_NS = 'http://www.w3.org/2000/svg';
const LAYER_COLORS = {
  cli: '#38bdf8', ui: '#a78bfa', core: '#34d399', data: '#f472b6',
  infra: '#fb923c', config: '#fbbf24', docs: '#94a3b8', test: '#60a5fa', unknown: '#94a3b8'
};

let graphData = null;
let viewMode = 'files'; // 'domains' | 'files' | 'impact'
let activeDomain = '';
let selectedId = BOOT.focus;
let gitOnly = false;
let query = '';
let transform = { x: 40, y: 40, k: 1 };

// Estado do layout atual
let renderNodes = []; // { id, x, y, w, h, title, sub, badge, color, isDomain, data }
let renderEdges = []; // { source, target, kind, label }
let renderBoxes = []; // { x, y, w, h, label }
let renderLabels = []; // { x, y, text }

const svg = document.getElementById('graphSvg');
const viewport = document.getElementById('viewport');
const domainsLayer = document.getElementById('domainsLayer');
const edgesLayer = document.getElementById('edgesLayer');
const nodesLayer = document.getElementById('nodesLayer');
const inspector = document.getElementById('inspector');
const statsBar = document.getElementById('statsBar');
const breadcrumb = document.getElementById('breadcrumb');
const themeSelect = document.getElementById('themeSelect');
const domainSelect = document.getElementById('domainSelect');
const searchInput = document.getElementById('searchInput');
const btnGitFilter = document.getElementById('btnGitFilter');
const modeSwitch = document.getElementById('modeSwitch');
const toastEl = document.getElementById('toast');

themeSelect.value = BOOT.theme;
themeSelect.addEventListener('change', () => {
  document.documentElement.setAttribute('data-theme', themeSelect.value);
});

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function el(tag, attrs = {}, text = null) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== null) node.textContent = text;
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function applyTransform() {
  viewport.setAttribute('transform', 'translate(' + transform.x + ',' + transform.y + ') scale(' + transform.k + ')');
}

function updateModeButtons() {
  modeSwitch.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === viewMode);
  });
}

function updateBreadcrumb() {
  breadcrumb.replaceChildren();
  const rootBtn = el('button', { class: 'crumb-btn' }, graphData.repoName);
  rootBtn.addEventListener('click', () => {
    activeDomain = '';
    domainSelect.value = '';
    selectedId = null;
    viewMode = graphData.nodes.length > 80 ? 'domains' : 'files';
    rebuildAndFit();
  });
  breadcrumb.appendChild(rootBtn);

  if (activeDomain) {
    breadcrumb.appendChild(el('span', {}, '›'));
    const domBtn = el('button', { class: 'crumb-btn' }, activeDomain);
    domBtn.addEventListener('click', () => {
      viewMode = 'files';
      rebuildAndFit();
    });
    breadcrumb.appendChild(domBtn);
  }
  if (selectedId) {
    breadcrumb.appendChild(el('span', {}, '›'));
    const shortName = selectedId.split('/').pop() || selectedId;
    breadcrumb.appendChild(el('span', { style: 'color:var(--text);font-weight:600' }, shortName));
  }
}

function filterFileNodes() {
  const q = query.trim().toLowerCase();
  return graphData.nodes.filter((n) => {
    if (activeDomain && n.domain !== activeDomain) return false;
    if (gitOnly && n.gitStatus === 'clean') return false;
    if (q) {
      return (
        n.relPath.toLowerCase().includes(q) ||
        n.domain.toLowerCase().includes(q) ||
        n.layer.toLowerCase().includes(q) ||
        n.exports.some((e) => e.name.toLowerCase().includes(q))
      );
    }
    return true;
  });
}

function computeDomainLayout() {
  const W = 230, H = 74, gapX = 76, gapY = 58;
  const doms = [...graphData.domains].sort((a, b) => b.nodeIds.length - a.nodeIds.length);
  const cols = Math.max(2, Math.min(5, Math.ceil(Math.sqrt(doms.length))));

  const nodeDomain = new Map(graphData.nodes.map((n) => [n.id, n.domain]));
  const inCount = new Map();
  const outCount = new Map();
  const pairCounts = new Map();

  for (const e of graphData.edges) {
    const s = nodeDomain.get(e.source);
    const t = nodeDomain.get(e.target);
    if (!s || !t || s === t) continue;
    outCount.set(s, (outCount.get(s) || 0) + 1);
    inCount.set(t, (inCount.get(t) || 0) + 1);
    const k = s + '=>' + t;
    pairCounts.set(k, (pairCounts.get(k) || 0) + 1);
  }

  doms.forEach((d, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = 40 + col * (W + gapX);
    const y = 40 + row * (H + gapY);
    renderNodes.push({
      id: 'domain:' + d.id,
      x, y, w: W, h: H,
      title: d.name,
      sub: d.nodeIds.length + ' arquivos · ↙' + (inCount.get(d.id) || 0) + ' ↗' + (outCount.get(d.id) || 0) + ' · clique p/ abrir',
      badge: d.layer.toUpperCase(),
      color: LAYER_COLORS[d.layer] || '#38bdf8',
      isDomain: true,
      data: d,
    });
  });

  for (const [k, count] of pairCounts.entries()) {
    const [s, t] = k.split('=>');
    renderEdges.push({
      source: 'domain:' + s,
      target: 'domain:' + t,
      kind: 'imports',
      label: String(count),
    });
  }
}

function computeImpactLayout() {
  const focus = graphData.nodes.find((n) => n.id === selectedId)
    || [...graphData.nodes].sort((a, b) => b.centrality - a.centrality)[0];
  if (!focus) return;
  selectedId = focus.id;

  const nodeById = new Map(graphData.nodes.map((n) => [n.id, n]));
  const inEdges = graphData.edges.filter((e) => e.target === focus.id);
  const outEdges = graphData.edges.filter((e) => e.source === focus.id);

  const incoming = [...new Set(inEdges.map((e) => e.source))].map((id) => nodeById.get(id)).filter(Boolean);
  const outgoing = [...new Set(outEdges.map((e) => e.target))].map((id) => nodeById.get(id)).filter(Boolean);

  const W = 215, H = 56, gapY = 16;
  const colInX = 40;
  const colCenterX = 390;
  const colOutX = 760;

  const maxSide = Math.max(incoming.length, outgoing.length, 1);
  const totalH = Math.max(240, maxSide * (H + gapY));

  renderLabels.push({ x: colInX, y: 24, text: 'USADO POR (' + incoming.length + ')' });
  renderLabels.push({ x: colCenterX, y: 24, text: 'NÓ EM FOCO' });
  renderLabels.push({ x: colOutX, y: 24, text: 'IMPORTA (' + outgoing.length + ')' });

  const makeFileNode = (n, x, y, w, h) => ({
    id: n.id, x, y, w, h,
    title: n.name,
    sub: n.domain + ' · ' + n.lines + 'L · ↙' + n.inDegree + ' ↗' + n.outDegree,
    badge: (n.ext || '').replace('.', '').toUpperCase() || n.layer.toUpperCase(),
    color: n.gitStatus !== 'clean' ? 'var(--git)' : (LAYER_COLORS[n.layer] || '#38bdf8'),
    isDomain: false,
    data: n,
  });

  // Centro
  const focusY = 48 + Math.max(0, (totalH - 72) / 2);
  renderNodes.push(makeFileNode(focus, colCenterX, focusY, 240, 72));

  // Esquerda (incoming)
  const inStartY = 48 + Math.max(0, (totalH - incoming.length * (H + gapY)) / 2);
  incoming.forEach((n, i) => {
    renderNodes.push(makeFileNode(n, colInX, inStartY + i * (H + gapY), W, H));
  });

  // Direita (outgoing)
  const outStartY = 48 + Math.max(0, (totalH - outgoing.length * (H + gapY)) / 2);
  outgoing.forEach((n, i) => {
    renderNodes.push(makeFileNode(n, colOutX, outStartY + i * (H + gapY), W, H));
  });

  for (const e of inEdges) renderEdges.push({ source: e.source, target: e.target, kind: e.kind });
  for (const e of outEdges) renderEdges.push({ source: e.source, target: e.target, kind: e.kind });
}

function computeFilesClusterLayout() {
  const nodes = filterFileNodes();
  const capped = nodes.length > 160
    ? [...nodes].sort((a, b) => (a.id === selectedId ? -1 : b.id === selectedId ? 1 : b.centrality - a.centrality)).slice(0, 160)
    : nodes;

  const byDomain = new Map();
  for (const n of capped) {
    const list = byDomain.get(n.domain) || [];
    list.push(n);
    byDomain.set(n.domain, list);
  }

  const clusters = [...byDomain.entries()].sort((a, b) => b[1].length - a[1].length);
  const NW = 190, NH = 54, cellGapX = 16, cellGapY = 14, padX = 18, padTop = 36, padBottom = 18;
  const clusterGapX = 48, clusterGapY = 42;
  const gridCols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(clusters.length))));

  // Calcula tamanho de cada cluster (sub-grid multi-coluna, NUNCA torre vertical!)
  const sized = clusters.map(([domName, domNodes]) => {
    domNodes.sort((a, b) => b.centrality - a.centrality || a.name.localeCompare(b.name));
    const subCols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(domNodes.length))));
    const subRows = Math.ceil(domNodes.length / subCols);
    const w = padX * 2 + subCols * NW + (subCols - 1) * cellGapX;
    const h = padTop + padBottom + subRows * NH + (subRows - 1) * cellGapY;
    return { domName, domNodes, subCols, w, h };
  });

  // Posiciona clusters em linhas balanceadas
  let curY = 30;
  for (let i = 0; i < sized.length; i += gridCols) {
    const rowItems = sized.slice(i, i + gridCols);
    let curX = 30;
    let rowMaxH = 0;

    for (const c of rowItems) {
      renderBoxes.push({
        x: curX, y: curY, w: c.w, h: c.h,
        label: c.domName + ' (' + c.domNodes.length + ')',
      });
      c.domNodes.forEach((n, idx) => {
        const sc = idx % c.subCols;
        const sr = Math.floor(idx / c.subCols);
        renderNodes.push({
          id: n.id,
          x: curX + padX + sc * (NW + cellGapX),
          y: curY + padTop + sr * (NH + cellGapY),
          w: NW, h: NH,
          title: n.name,
          sub: '↙' + n.inDegree + ' ↗' + n.outDegree + ' · ' + n.lines + 'L' + (n.gitStatus !== 'clean' ? ' · ' + n.gitStatus : ''),
          badge: (n.ext || '').replace('.', '').toUpperCase() || n.layer.toUpperCase(),
          color: n.gitStatus !== 'clean' ? 'var(--git)' : (LAYER_COLORS[n.layer] || '#38bdf8'),
          isDomain: false,
          data: n,
        });
      });
      curX += c.w + clusterGapX;
      rowMaxH = Math.max(rowMaxH, c.h);
    }
    curY += rowMaxH + clusterGapY;
  }

  const visibleIds = new Set(renderNodes.map((n) => n.id));
  for (const e of graphData.edges) {
    if (visibleIds.has(e.source) && visibleIds.has(e.target)) {
      renderEdges.push({ source: e.source, target: e.target, kind: e.kind });
    }
  }
}

function buildLayout() {
  renderNodes = [];
  renderEdges = [];
  renderBoxes = [];
  renderLabels = [];

  if (viewMode === 'domains') computeDomainLayout();
  else if (viewMode === 'impact') computeImpactLayout();
  else computeFilesClusterLayout();
}

function edgeCurve(src, tgt) {
  const sCx = src.x + src.w / 2, sCy = src.y + src.h / 2;
  const tCx = tgt.x + tgt.w / 2, tCy = tgt.y + tgt.h / 2;
  const dx = tCx - sCx;
  const dy = tCy - sCy;

  let x1, y1, x2, y2, cx1, cy1, cx2, cy2;
  if (Math.abs(dx) >= Math.abs(dy)) {
    x1 = dx >= 0 ? src.x + src.w : src.x;
    y1 = sCy;
    x2 = dx >= 0 ? tgt.x : tgt.x + tgt.w;
    y2 = tCy;
    const bend = Math.max(42, Math.abs(x2 - x1) * 0.42);
    cx1 = dx >= 0 ? x1 + bend : x1 - bend;
    cy1 = y1;
    cx2 = dx >= 0 ? x2 - bend : x2 + bend;
    cy2 = y2;
  } else {
    x1 = sCx;
    y1 = dy >= 0 ? src.y + src.h : src.y;
    x2 = tCx;
    y2 = dy >= 0 ? tgt.y : tgt.y + tgt.h;
    const bend = Math.max(36, Math.abs(y2 - y1) * 0.42);
    cx1 = x1;
    cy1 = dy >= 0 ? y1 + bend : y1 - bend;
    cx2 = x2;
    cy2 = dy >= 0 ? y2 - bend : y2 + bend;
  }
  return {
    d: 'M ' + x1 + ' ' + y1 + ' C ' + cx1 + ' ' + cy1 + ', ' + cx2 + ' ' + cy2 + ', ' + x2 + ' ' + y2,
    mx: (x1 + cx1 + cx2 + x2) / 4,
    my: (y1 + cy1 + cy2 + y2) / 4,
  };
}

function drawGraph() {
  domainsLayer.replaceChildren();
  edgesLayer.replaceChildren();
  nodesLayer.replaceChildren();

  const nodeMap = new Map(renderNodes.map((n) => [n.id, n]));
  const focusId = viewMode === 'domains' ? null : selectedId;
  const outSet = new Set();
  const inSet = new Set();
  if (focusId) {
    for (const e of renderEdges) {
      if (e.source === focusId) outSet.add(e.target);
      if (e.target === focusId) inSet.add(e.source);
    }
  }

  for (const box of renderBoxes) {
    domainsLayer.appendChild(svgEl('rect', { class: 'domain-box', x: box.x, y: box.y, width: box.w, height: box.h }));
    const lbl = svgEl('text', { class: 'domain-label', x: box.x + 14, y: box.y + 22 });
    lbl.textContent = box.label;
    domainsLayer.appendChild(lbl);
  }

  for (const l of renderLabels) {
    const lbl = svgEl('text', { class: 'col-header', x: l.x, y: l.y });
    lbl.textContent = l.text;
    domainsLayer.appendChild(lbl);
  }

  for (const edge of renderEdges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) continue;

    let cls = 'edge-path ' + (edge.kind || 'imports');
    let marker = 'url(#arrowDefault)';
    if (focusId) {
      if (edge.source === focusId) { cls += ' out'; marker = 'url(#arrowOut)'; }
      else if (edge.target === focusId) { cls += ' in'; marker = 'url(#arrowIn)'; }
      else { cls += ' dim'; }
    }

    const curve = edgeCurve(src, tgt);
    edgesLayer.appendChild(svgEl('path', { class: cls, d: curve.d, 'marker-end': marker }));
    if (edge.label) {
      edgesLayer.appendChild(svgEl('rect', { class: 'edge-badge-bg', x: curve.mx - 12, y: curve.my - 9, width: 24, height: 18 }));
      const txt = svgEl('text', { class: 'edge-badge-txt', x: curve.mx, y: curve.my });
      txt.textContent = edge.label;
      edgesLayer.appendChild(txt);
    }
  }

  for (const n of renderNodes) {
    let cls = 'node-g';
    if (focusId) {
      if (n.id === focusId) cls += ' selected';
      else if (outSet.has(n.id)) cls += ' rel-out';
      else if (inSet.has(n.id)) cls += ' rel-in';
      else cls += ' dim';
    }

    const g = svgEl('g', { class: cls, transform: 'translate(' + n.x + ',' + n.y + ')' });
    g.appendChild(svgEl('rect', { class: 'node-rect', width: n.w, height: n.h }));
    g.appendChild(svgEl('rect', { x: 0, y: 9, width: 4, height: n.h - 18, rx: 2, fill: n.color }));

    const maxChars = Math.max(14, Math.floor((n.w - 64) / 7.2));
    const title = svgEl('text', { class: 'node-title', x: 14, y: n.h > 60 ? 27 : 23 });
    title.textContent = n.title.length > maxChars ? n.title.slice(0, maxChars - 1) + '…' : n.title;
    g.appendChild(title);

    const sub = svgEl('text', { class: 'node-sub', x: 14, y: n.h > 60 ? 48 : 40 });
    const maxSub = Math.max(18, Math.floor((n.w - 22) / 6));
    sub.textContent = n.sub.length > maxSub ? n.sub.slice(0, maxSub - 1) + '…' : n.sub;
    g.appendChild(sub);

    if (n.badge) {
      const bw = Math.max(26, n.badge.length * 6.5 + 10);
      g.appendChild(svgEl('rect', { class: 'node-badge-bg', x: n.w - bw - 10, y: 10, width: bw, height: 18 }));
      const bt = svgEl('text', { class: 'node-badge-txt', x: n.w - bw / 2 - 10, y: 19 });
      bt.textContent = n.badge;
      g.appendChild(bt);
    }

    g.addEventListener('mousedown', (ev) => {
      ev.stopPropagation();
      const sx = ev.clientX, sy = ev.clientY, ox = n.x, oy = n.y;
      let moved = false;
      const onMove = (m) => {
        const dx = (m.clientX - sx) / transform.k;
        const dy = (m.clientY - sy) / transform.k;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        n.x = ox + dx;
        n.y = oy + dy;
        drawGraph();
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (!moved) {
          if (n.isDomain) {
            activeDomain = n.data.id;
            domainSelect.value = activeDomain;
            viewMode = 'files';
            selectedId = null;
            rebuildAndFit();
          } else {
            selectedId = selectedId === n.id ? null : n.id;
            updateBreadcrumb();
            drawGraph();
            renderInspector();
          }
        }
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    nodesLayer.appendChild(g);
  }
}

function fitToView() {
  const items = [...renderBoxes, ...renderNodes];
  if (items.length === 0) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of items) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.w);
    maxY = Math.max(maxY, b.y + b.h);
  }
  const rect = svg.getBoundingClientRect();
  const padTop = 58, pad = 48;
  const availW = Math.max(100, rect.width - pad * 2);
  const availH = Math.max(100, rect.height - padTop - pad);
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const k = Math.min(1.15, Math.max(0.28, Math.min(availW / w, availH / h)));
  transform.k = k;
  transform.x = pad + (availW - w * k) / 2 - minX * k;
  transform.y = padTop + (availH - h * k) / 2 - minY * k;
  applyTransform();
}

function rebuildAndFit() {
  updateModeButtons();
  updateBreadcrumb();
  buildLayout();
  drawGraph();
  renderInspector();
  fitToView();
}

function focusFileNode(id, switchToImpact = false) {
  const node = graphData.nodes.find((n) => n.id === id);
  if (!node) return;
  selectedId = id;
  if (switchToImpact) {
    viewMode = 'impact';
    rebuildAndFit();
    return;
  }
  if (viewMode === 'domains') {
    activeDomain = node.domain;
    domainSelect.value = activeDomain;
    viewMode = 'files';
    rebuildAndFit();
    return;
  }
  if (viewMode === 'impact') {
    rebuildAndFit();
    return;
  }
  updateBreadcrumb();
  drawGraph();
  renderInspector();
  const rn = renderNodes.find((x) => x.id === id);
  if (rn) {
    const rect = svg.getBoundingClientRect();
    transform.k = Math.max(transform.k, 0.85);
    transform.x = rect.width / 2 - (rn.x + rn.w / 2) * transform.k;
    transform.y = rect.height / 2 - (rn.y + rn.h / 2) * transform.k;
    applyTransform();
  }
}

function renderInspector() {
  inspector.replaceChildren();
  const node = selectedId ? graphData.nodes.find((n) => n.id === selectedId) : null;

  if (!node) {
    const overview = el('div', { class: 'card' });
    overview.appendChild(el('div', { class: 'section-title' }, viewMode === 'domains' ? 'Mapa Macro de Domínios' : 'Visão Geral'));
    overview.appendChild(el('p', { style: 'color:var(--muted);line-height:1.5' },
      viewMode === 'domains'
        ? 'Clique em qualquer card de Domínio/Projeto para mergulhar nos arquivos dele. Use o seletor no topo para alternar entre Domínios, Arquivos e Impacto.'
        : 'Clique em um arquivo para destacar dependências ou abra o modo Impacto (3 colunas).'
    ));
    inspector.appendChild(overview);

    const hubsCard = el('div', { class: 'card' });
    hubsCard.appendChild(el('div', { class: 'section-title' }, 'Principais Hubs'));
    const list = el('div', { class: 'pill-list' });
    const pool = activeDomain ? graphData.nodes.filter((n) => n.domain === activeDomain) : graphData.nodes;
    [...pool].sort((a, b) => b.centrality - a.centrality).slice(0, 12).forEach((h) => {
      const p = el('span', { class: 'pill' }, h.relPath + ' (' + h.inDegree + '↙)');
      p.addEventListener('click', () => focusFileNode(h.id, true));
      list.appendChild(p);
    });
    hubsCard.appendChild(list);
    inspector.appendChild(hubsCard);
    return;
  }

  const card = el('div', { class: 'card' });
  card.appendChild(el('div', { class: 'section-title' }, 'Nó Selecionado'));
  card.appendChild(el('div', { class: 'node-path' }, node.relPath));

  const actionRow = el('div', { style: 'display:flex;gap:6px' });
  const btnImpact = el('button', { class: viewMode === 'impact' ? 'active' : '' }, '🎯 Isolar Impacto');
  btnImpact.addEventListener('click', () => { viewMode = 'impact'; rebuildAndFit(); });
  const btnDom = el('button', {}, '📂 Ver Domínio');
  btnDom.addEventListener('click', () => {
    activeDomain = node.domain;
    domainSelect.value = activeDomain;
    viewMode = 'files';
    rebuildAndFit();
  });
  actionRow.appendChild(btnImpact);
  actionRow.appendChild(btnDom);
  card.appendChild(actionRow);

  const kvs = el('div', { class: 'kv-grid' });
  [
    ['Domínio', node.domain],
    ['Camada', node.layer],
    ['Centralidade', String(node.centrality)],
    ['Risco Impacto', String(node.riskScore)],
    ['Linhas / Lang', node.lines + 'L · ' + node.language],
    ['Git', node.gitStatus],
  ].forEach(([k, v]) => {
    const box = el('div', { class: 'kv' });
    box.appendChild(el('span', {}, k));
    box.appendChild(el('strong', {}, v));
    kvs.appendChild(box);
  });
  card.appendChild(kvs);
  inspector.appendChild(card);

  const outgoing = graphData.edges.filter((e) => e.source === node.id).map((e) => e.target);
  const incoming = graphData.edges.filter((e) => e.target === node.id).map((e) => e.source);

  const depsCard = el('div', { class: 'card' });
  depsCard.appendChild(el('div', { class: 'section-title' }, 'Importa (' + outgoing.length + ')'));
  const outList = el('div', { class: 'pill-list' });
  if (outgoing.length === 0) outList.appendChild(el('span', { style: 'color:var(--muted)' }, 'Nenhum import interno'));
  outgoing.forEach((id) => {
    const p = el('span', { class: 'pill out' }, id);
    p.addEventListener('click', () => focusFileNode(id));
    outList.appendChild(p);
  });
  depsCard.appendChild(outList);

  depsCard.appendChild(el('div', { class: 'section-title', style: 'margin-top:8px' }, 'Usado por (' + incoming.length + ')'));
  const inList = el('div', { class: 'pill-list' });
  if (incoming.length === 0) inList.appendChild(el('span', { style: 'color:var(--muted)' }, 'Nenhum dependente direto'));
  incoming.forEach((id) => {
    const p = el('span', { class: 'pill in' }, id);
    p.addEventListener('click', () => focusFileNode(id));
    inList.appendChild(p);
  });
  depsCard.appendChild(inList);
  inspector.appendChild(depsCard);

  const expCard = el('div', { class: 'card' });
  expCard.appendChild(el('div', { class: 'section-title' }, 'Símbolos Exportados (' + node.exports.length + ')'));
  const expList = el('div', { class: 'pill-list' });
  if (node.exports.length === 0) expList.appendChild(el('span', { style: 'color:var(--muted)' }, 'Nenhum export detectado'));
  node.exports.slice(0, 24).forEach((s) => {
    expList.appendChild(el('span', { class: 'pill' }, s.name + ' · ' + s.kind + ':' + s.line));
  });
  expCard.appendChild(expList);
  inspector.appendChild(expCard);
}

// Pan & Zoom
let panning = false;
let panStart = { x: 0, y: 0 };
svg.addEventListener('mousedown', (ev) => {
  panning = true;
  svg.classList.add('dragging');
  panStart = { x: ev.clientX - transform.x, y: ev.clientY - transform.y };
});
window.addEventListener('mousemove', (ev) => {
  if (!panning) return;
  transform.x = ev.clientX - panStart.x;
  transform.y = ev.clientY - panStart.y;
  applyTransform();
});
window.addEventListener('mouseup', () => {
  panning = false;
  svg.classList.remove('dragging');
});
svg.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const rect = svg.getBoundingClientRect();
  const mx = ev.clientX - rect.left;
  const my = ev.clientY - rect.top;
  const factor = ev.deltaY < 0 ? 1.12 : 0.89;
  const nextK = Math.min(2.6, Math.max(0.2, transform.k * factor));
  transform.x = mx - ((mx - transform.x) / transform.k) * nextK;
  transform.y = my - ((my - transform.y) / transform.k) * nextK;
  transform.k = nextK;
  applyTransform();
}, { passive: false });

modeSwitch.addEventListener('click', (ev) => {
  const btn = ev.target.closest('button[data-mode]');
  if (!btn) return;
  viewMode = btn.dataset.mode;
  rebuildAndFit();
});

domainSelect.addEventListener('change', () => {
  activeDomain = domainSelect.value;
  if (activeDomain && viewMode === 'domains') viewMode = 'files';
  rebuildAndFit();
});

document.getElementById('btnZoomIn').addEventListener('click', () => { transform.k = Math.min(2.6, transform.k * 1.2); applyTransform(); });
document.getElementById('btnZoomOut').addEventListener('click', () => { transform.k = Math.max(0.2, transform.k / 1.2); applyTransform(); });
document.getElementById('btnFit').addEventListener('click', fitToView);
document.getElementById('btnClearSel').addEventListener('click', () => {
  selectedId = null;
  if (viewMode === 'impact') viewMode = activeDomain ? 'files' : (graphData.nodes.length > 80 ? 'domains' : 'files');
  rebuildAndFit();
});

searchInput.addEventListener('input', () => {
  query = searchInput.value;
  if (query.trim() && viewMode === 'domains') viewMode = 'files';
  rebuildAndFit();
});
btnGitFilter.addEventListener('click', () => {
  gitOnly = !gitOnly;
  btnGitFilter.classList.toggle('active', gitOnly);
  if (gitOnly && viewMode === 'domains') viewMode = 'files';
  rebuildAndFit();
});

document.getElementById('btnCopyCtx').addEventListener('click', async () => {
  const qs = new URLSearchParams({ token: BOOT.token });
  if (selectedId) qs.set('focus', selectedId);
  const res = await fetch('/api/context?' + qs.toString());
  const text = await res.text();
  await navigator.clipboard.writeText(text);
  showToast('Contexto Markdown copiado!');
});

async function boot() {
  const res = await fetch('/api/graph?token=' + encodeURIComponent(BOOT.token));
  graphData = await res.json();
  statsBar.textContent =
    graphData.stats.totalFiles + ' arq · ' +
    graphData.stats.totalEdges + ' arestas · ' +
    graphData.stats.totalDomains + ' domínios · ' +
    graphData.durationMs + 'ms · $0 tokens';

  for (const d of graphData.domains) {
    domainSelect.appendChild(el('option', { value: d.id }, d.name + ' (' + d.nodeIds.length + ')'));
  }

  // Modo inicial inteligente: se há foco específico -> Impacto; se repo gigante (> 80 arq) -> Domínios; senão -> Arquivos 2D
  if (selectedId && graphData.nodes.some((n) => n.id === selectedId)) {
    const focusNode = graphData.nodes.find((n) => n.id === selectedId);
    if (focusNode) {
      activeDomain = focusNode.domain;
      domainSelect.value = activeDomain;
    }
    viewMode = graphData.nodes.length > 80 ? 'impact' : 'files';
  } else if (graphData.nodes.length > 80) {
    viewMode = 'domains';
  } else {
    viewMode = 'files';
  }

  rebuildAndFit();
}

boot().catch((err) => {
  statsBar.textContent = 'Erro ao carregar grafo: ' + String(err);
});
</script>
</body>
</html>`;
}
