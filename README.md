# `@leosdc/mindio`

> Terminal-native codebase knowledge graph — mapa interativo de arquitetura, dependências e impacto no shell, integrado ao **`@leosdc/exploreio`** e renderizado com **`@leosdc/termaid`**.

## Ecossistema `@leosdc/*`

- **`@leosdc/termaid`** — Motor 2D de layout Sugiyama e renderização Unicode/ANSI de diagramas Mermaid no terminal.
- **`@leosdc/exploreio`** — Explorador e leitor rico de arquivos no terminal estilo Yazi.
- **`@leosdc/mindio`** — Grafo interativo de arquitetura, análise de impacto e exportação de contexto para agentes de código.

## Uso (CLI)

```bash
# Abrir grafo interativo no shell (repositório atual)
mindio

# Abrir em um diretório específico
mindio ./meu-projeto

# Imprimir o grafo 2D direto no terminal (sem TUI)
mindio --print

# Focar no subgrafo de impacto de um arquivo
mindio --focus src/cli.ts --print

# Exportar Mermaid bruto, JSON ou contexto Markdown para agentes
mindio --mermaid
mindio --json
mindio --context src/cli.ts

# Escolher tema (midnight | parchment | nord)
mindio --theme nord
```

## Atalhos na TUI Interativa

| Tecla | Ação |
| --- | --- |
| `↑` / `↓` ou `j` / `k` | Navegar nós na lista (ou rolar grafo quando o canvas estiver focado) |
| `←` / `→` ou `h` / `l` | Pan horizontal no grafo |
| `Tab` | Alternar foco entre Lista de Nós e Canvas do Grafo |
| `f` | Alternar entre **Subgrafo de Impacto** e **Visão Global** |
| `d` | Alternar profundidade do impacto (`1` ↔ `2`) |
| `/` | Buscar por arquivo, domínio ou símbolo |
| `g` | Filtrar apenas arquivos modificados no Git |
| `e` / `Enter` | Abrir arquivo selecionado diretamente no **`exploreio`** |
| `m` | Alternar entre Grafo 2D (`termaid`) e Resumo/Mermaid |
| `t` | Alternar tema (`midnight` → `parchment` → `nord`) |
| `q` / `Ctrl+C` | Sair |

## Uso como Biblioteca (Integração com `exploreio`)

```ts
import {
  analyzeCodebase,
  extractImpactSubgraph,
  graphToMermaid,
  renderGraphToTerminal,
  runMindioTui,
} from '@leosdc/mindio';

const graph = await analyzeCodebase(process.cwd());
const rendered = renderGraphToTerminal(graph, { theme: 'midnight' });
console.log(rendered.text);
```

## Licença

MIT © Leonardo da Cruz (`@Leosdc`)
