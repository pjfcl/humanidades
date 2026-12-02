# Scriptorium Digital — paulolopes.org

Investigação de Humanidades: linguagem e teoria crítica, estudos literários e culturais, auto-etnografia e soberania digital.

> *"Cozinhar é uma forma de pensar a matéria. Escrever é uma forma de cozinhar a ideia."*

---

## 1. O que Define e Caracteriza Este Site

O **Scriptorium Digital** (`humanidades.paulolopes.org`, secção de Humanidades do ecossistema `paulolopes.org`) é um jardim digital e arquivo estático de ensaios, cadernos académicos, ficção e notas de investigação.

A sua conceção técnica e editorial rege-se por quatro princípios fundamentais:

1. **Soberania Digital & Minimalismo:** Zero *frameworks* JavaScript pesadas (sem React, Vue ou Next.js), zero bases de dados, zero publicidade e zero rastreadores. Todo o código é legível, autónomo e servido diretamente como ficheiros estáticos no GitHub Pages.
2. **Separação Estrita entre Conteúdo e Motor:** Os textos vivem exclusivamente em ficheiros Markdown (`.md`) com metadados YAML (*Frontmatter*). A aplicação cliente (`app.js`) lê esses textos sob demanda e converte-os em HTML no browser.
3. **Pré-compilação Estática em Chez Scheme:** Em vez de um *bundler* Node.js, dois scripts nativos em **Chez Scheme** (`.ss`) varrem recursivamente o acervo em `md/` e pré-geram três ficheiros JSON especializados (`manifest.json`, `manifest-all.json` e `search-index.json`), automatizados via GitHub Actions.
4. **Legibilidade Editorial:** Tipografia desenhada para leitura longa (serifa *Cardo* para corpo de ensaio, *Inter/sans-serif* para navegação e *IBM Plex Mono* para metadados e código), largura ótima de `68ch` e suporte automático para modo claro e modo escuro.

---

## 2. Estrutura de Diretórios e Ficheiros

```text
novas-humanidades/
├── index.html                  # Shell HTML da SPA (cabeçalho, vistas, barra lateral, rodapé)
├── style.css                   # Folha de estilos editorial e tema claro/escuro
├── app.js                      # Motor SPA: roteamento, cache, pesquisa, renderização Markdown
├── generate_manifest.ss        # Script Chez Scheme: gera manifest.json e manifest-all.json
├── generate_index.ss           # Script Chez Scheme: gera search-index.json (pesquisa integral)
├── manifest.json               # Manifesto leve da capa (1 artigo mais recente por categoria)
├── manifest-all.json           # Manifesto global completo (todos os artigos e metadados)
├── search-index.json           # Índice completo de pesquisa textual (metadados + corpo do texto)
├── CNAME                       # Domínio personalizado GitHub Pages (humanidades.paulolopes.org)
├── .nojekyll                   # Desativa o Jekyll no GitHub Pages para servir .md diretamente
├── favicon.ico                 # Ícone do site
├── README.md                   # Documentação técnica e editorial do projeto
├── .github/
│   └── workflows/
│       └── update-index.yml    # Pipeline CI/CD que corre os scripts Chez Scheme no GitHub Actions
├── assets/
│   └── img/                    # Imagens de capa e ilustrações referenciadas nos artigos
└── md/                         # Acervo textual em Markdown organizado por secção e subpasta
    ├── corpus/
    │   ├── semente/            # Notas breves, aforismos e citações
    │   ├── colheita/           # Ensaios desenvolvidos e leituras críticas
    │   └── tintura/            # Ficção, micro-prosa, poesia e auto-etnografia
    ├── escola/                 # Cadernos académicos (Universidade Aberta)
    │   └── EstudosLiterarios/  # Apontamentos de Teoria e Estudos Literários
    ├── oficina/                # Humanidades Digitais e tecnologia
    │   ├── CCS/                # Critical Code Studies (Estudos Críticos do Código)
    │   └── HD/                 # Humanidades Digitais
    └── sobre/                  # Apresentação do Scriptorium e do autor
```

---

## 3. Como o Site Funciona (Arquitetura dos Três JSONs + SPA)

O site evita tanto o carregamento lento de dezenas de ficheiros `.md` na abertura como a necessidade de um servidor dinâmico. Para isso, cada tipo de pedido consulta **apenas o artefacto JSON certo**:

```text
  Utilizador abre o site
          │
          ├──► Home (index.html)
          │       └─► fetch('manifest.json') ──► Renderiza cartões da capa de imediato (0 .md fetches)
          │
          ├──► Categoria / Secção / Tag / Ano (?categoria=..., ?seccao=..., ?tag=..., ?ano=...)
          │       └─► fetch('manifest-all.json') ──► Filtra em memória e lista todos os cartões (0 .md fetches)
          │
          ├──► Pesquisa (?q=termo)
          │       └─► fetch('search-index.json') ──► Procura em títulos, tags, sumários e corpo completo (0 .md fetches)
          │
          └──► Leitura de Artigo (?artigo=slug)
                  └─► Localiza path na cache (ou manifest-all.json) ──► fetch(apenas 1 ficheiro .md) ──► marked.parse()
```

### Fluxo Típico de Navegação
1. **Abertura da Capa:** `app.js` carrega apenas `manifest.json` (~4,4 KB). Como este manifesto já traz `title`, `date`, `summary`, `image`, `category`, `section` e `slug`, os 6 blocos da capa são desenhados instantaneamente.
2. **Navegação por Secções ou Categorias:** Ao clicar em *As Sementes* (`?categoria=semente`) ou *Cadernos da UAb* (`?seccao=escola`), `app.js` lê `manifest-all.json` (~27 KB, com os 59 registos atuais), filtra em memória por `section`, `category` ou `subfolder` e apresenta a lista completa sem descarregar nenhum `.md`.
3. **Abertura de um Artigo:** Ao selecionar qualquer cartão (`?artigo=slug`), `app.js` já conhece o `path` exato (pela cache em memória ou via `manifest-all.json`) e faz `fetch` **exclusivamente do único `.md` escolhido**, guardando-o em cache de sessão em memória para reaberturas instantâneas.
4. **Pesquisa Global:** Ao introduzir um termo no campo de pesquisa e clicar no botão de lupa (ou premir *Enter*), `app.js` consulta exclusivamente `search-index.json`, ignora diferenças de maiúsculas e acentos (ex.: procurar `critica` encontra `crítica`), mostra um excerto contextual com o trecho encontrado e liga cada resultado diretamente ao respetivo `?artigo=slug`.
5. **Navegação SPA sem *Reload*:** Cliques internos em ligações `index.html?...` e submissões do formulário de pesquisa são intercetados com `history.pushState()` e `popstate`, evitando recarregar CSS, fontes e scripts entre vistas, mantendo URLs partilháveis e compatíveis com abertura em novo separador.

---

## 4. Descrição Detalhada de Cada Componente

### 4.1. `index.html` — Estrutura da Página e Dependências
Define a casca estática do portal, sem conteúdo de artigos embutido:
- **Dependências externas (CDN):**
  - `W3.CSS` (`w3css/4/w3.css`) para grelha responsiva (`w3-row-padding`, `w3-col m8 l9` / `m4 l3`).
  - `Google Fonts` (`Cardo`, `IBM Plex Mono`, `Inter`).
  - `marked.min.js` para converter Markdown em HTML no cliente.
  - `js-yaml.min.js` para interpretar o bloco YAML inicial (*Frontmatter*) de cada `.md`.
- **Áreas principais:**
  - `<nav class="breadcrumb">`: ligação ao portal principal (`paulolopes.org`) e ao subdomínio (`humanidades.paulolopes.org`).
  - `<header class="wiki-header">` e `<section class="warning-box">`: título institucional (*Scriptorium Digital*) e nota de enquadramento.
  - `#view-home` / `#entradas-recentes`: vista inicial com as últimas entradas por secção/categoria.
  - `#view-content`: contentor onde `app.js` injeta artigos completos, listagens filtradas e resultados de pesquisa.
  - `<aside>` (barra lateral direita):
    - Formulário de pesquisa `#search-form` (`<input id="search-input" name="q">` + botão `<button type="submit">` com ícone de lupa).
    - Menu de navegação textual para `Corpus`, `A Escola`, `A Oficina` e `Sobre`.
    - Bloco `.gastro-callout` com ligação para a vertente gastronómica.
  - `<footer class="site-footer">`: guia de navegação, botão de donativos, ligações transversais do ecossistema e contacto.

---

### 4.2. `style.css` — Sistema Visual e Modo de Leitura
Usa variáveis CSS em `:root` para garantir coerência cromática e tipográfica:
- **Paleta de ficheiro/arquivo (modo claro):** `--bg-color: #fcfbf9` (marfim), `--text-color: #0f1e2d` (azul-marinho profundo), `--accent-color: #8c2d19` (vermelho óxido/sanguínea), `--muted-color: #5c6b73`, `--card-bg: #ffffff`.
- **Modo escuro automático (`@media (prefers-color-scheme: dark)`):** adapta fundo (`#121820`), texto (`#e2e8f0`), cartões (`#1a2332`) e destaque (`#d94e35`).
- **Tipografia fluida:** tamanhos calculados com `clamp()` (`--text-base`, `--text-h1`, `--text-h2`, `--text-h3`), entrelinhamento `1.8` e texto justificado com hifenização automática (`hyphens: auto`) em desktop.
- **Componentes estilizados:** `.entry-card` (com elevação subtil no *hover*), `blockquote` para citações académicas, `pre`/`code` em `IBM Plex Mono`, `.wiki-sidebar` e `.footer-boxes-container`.

---

### 4.3. `app.js` — O Motor SPA
Está organizado em quatro camadas:

1. **Cache & Normalização (`_cache`, `normalizarData`, `normalizarTextoPesquisa`, `escapeHtml`):**
   - Cache em memória para `manifest.json`, `manifest-all.json`, `search-index.json` e artigos `.md` já abertos (`_cache.articles`).
   - `normalizarData(rawDate, slug)` unifica formatos `YYYY-MM-DD`, `YYYY-M-D` (ex.: `2026-11-6` → `2026-11-06`) e `DD-MM-YYYY` (ex.: `02-12-2026` → `2026-12-02`), usando o prefixo do nome do ficheiro como *fallback*, garantindo ordenação cronológica correta em `ordenarArtigos()`.
   - `escapeHtml()` sanitiza parâmetros da URL e metadados antes da inserção no DOM.

2. **Parser de Markdown & Frontmatter (`parseMarkdown`):**
   - Remove BOM (`\uFEFF`) e espaços/linhas em branco iniciais antes do primeiro `---`.
   - Usa `jsyaml.load()` (com *fallback* linha-a-linha caso algum YAML seja irregular), suportando chaves *case-insensitive* (`Title`/`title`, `Date`/`date`, `Category`/`category`, `Summary`/`summary`) e listas multilinhas (`tags:`, `category:`).

3. **Camada de Dados (`carregarManifesto`, `carregarIndicePesquisa`, `carregarArtigoIndividual`):**
   - `carregarManifesto('manifest.json')` para a Home; `carregarManifesto('manifest-all.json')` para filtros.
   - `carregarArtigoIndividual(slug)` resolve o `path` em memória (ou via `manifest-all.json`) e descarrega apenas o `.md` pedido.
   - `resolverUrl()` e `resolverImagemUrl()` garantem que caminhos relativos e absolutos (`/assets/img/...` ou `Artifice.jpg`) funcionam quer na raiz do domínio quer em subpastas locais.

4. **Roteamento (`router`, `navegarSpa`) e Renderização (`renderizarCapa`, `renderizarListaFiltrada`, `renderizarArtigo`, `executarPesquisa`):**

| Parâmetro de URL | Exemplo | Fonte de Dados | Comportamento |
| :--- | :--- | :--- | :--- |
| *(sem parâmetros)* | `index.html` | `manifest.json` | Mostra o artigo mais recente de cada eixo (`semente`, `colheita`, `tintura`, `escola`, `oficina`, `sobre`). |
| `?artigo=[slug]` | `index.html?artigo=20261202_Representacao` | Cache / `manifest-all.json` + **1 `.md`** | Faz *fetch* apenas do `.md` selecionado, converte com `marked.parse()` e mostra o ensaio integral. |
| `?seccao=[nome]` | `index.html?seccao=escola` | `manifest-all.json` | Lista todos os registos da secção (`corpus`, `escola`, `oficina`, `sobre`). |
| `?categoria=[nome]` | `index.html?categoria=semente` | `manifest-all.json` | Filtra por `category` ou `subfolder` (ex.: `semente`, `colheita`, `tintura`, `ccs`, `hd`). |
| `?tag=[termo]` | `index.html?tag=estudos%20culturais` | `manifest-all.json` | Filtra transversalmente por etiquetas (insensível a maiúsculas e acentos). |
| `?ano=[YYYY]` | `index.html?ano=2026` | `manifest-all.json` | Lista toda a produção publicada no ano indicado. |
| `?q=[termo]` | `index.html?q=gramsci` | `search-index.json` | Pesquisa em títulos, sumários, tags, categorias, secções e texto integral dos artigos, mostrando excerto contextual. |

---

### 4.4. `generate_manifest.ss` — Gerador dos Manifestos (Chez Scheme)
Script escrito em `(chezscheme)` que percorre recursivamente `md/corpus`, `md/oficina`, `md/escola` e `md/sobre` (ignorando `teste.md`):
- Extrai chaves exclusivamente do bloco YAML entre os delimitadores `--- ... ---`.
- Extrai `tags` tanto no formato *inline* (`tags: "aforismos"`) como em listas YAML multilinhas (`- "europa"`).
- Normaliza datas para ISO `YYYY-MM-DD`, resolve `category` (por `category`, `type`, `subfolder` ou secção) e preenche `summary` (com *fallback* para `description` ou excerto do corpo).
- Ordena cronologicamente do mais recente para o mais antigo.
- Gera:
  - **`manifest-all.json`** (todos os 59 registos).
  - **`manifest.json`** (o registo mais recente de cada categoria única).

**Exemplo de entrada em `manifest.json` / `manifest-all.json`:**
```json
{
  "path": "/md/corpus/colheita/20261016_Alguns problemas das redes sociais.md",
  "slug": "20261016_Alguns problemas das redes sociais",
  "section": "corpus",
  "subfolder": "colheita",
  "category": "colheita",
  "tags": "alienação, Estudos Culturais, indústria cultural, resistência, trabalho digital",
  "title": "Alguns problemas das redes sociais",
  "date": "2026-10-16",
  "summary": "Considerações acerca das redes sociais e da sua problemática.",
  "image": "redes1.jpg"
}
```

---

### 4.5. `generate_index.ss` — Gerador do Índice de Pesquisa (Chez Scheme)
Script escrito em `(chezscheme)` que varre **recursivamente todos os subdiretórios** de `md/` e produz `search-index.json`:
- Reaproveita a mesma extração rigorosa de frontmatter, normalização de datas e suporte a listas de `tags`.
- Compacta o corpo completo do Markdown em texto pesquisável (`content`) sem truncagem artificial.
- Ordena por data descendente e exporta cada documento com todos os metadados necessários para que `executarPesquisa()` construa os cartões de resultado sem pedidos adicionais.

**Exemplo de entrada em `search-index.json`:**
```json
{
  "slug": "20261001_A Viragem de Birmingham",
  "path": "/md/escola/20261001_A Viragem de Birmingham.md",
  "section": "escola",
  "subfolder": "",
  "category": "estudos culturais",
  "title": "A Viragem de Birmingham",
  "date": "2026-10-01",
  "summary": "Recepção da Mensagem na Cultura Ordinária...",
  "tags": "agência, Antonio Gramsci, autonomia, CCCS, ...",
  "image": "cccs-240x240.jpg",
  "content": "## Recepção da Mensagem na Cultura Ordinária. Fundada na década de 1960..."
}
```

---

### 4.6. `.github/workflows/update-index.yml` — Automação CI/CD
Sempre que é feito um *push* para a *branch* `main` com alterações em `md/**/*.md`, o workflow do GitHub Actions:
1. Faz *checkout* do repositório (`actions/checkout@v4`).
2. Instala o compilador/interpretador `chezscheme` em `ubuntu-latest`.
3. Executa `scheme --script generate_manifest.ss` e `scheme --script generate_index.ss`.
4. Faz *commit* e *push* automático de `manifest.json`, `manifest-all.json` e `search-index.json` (com `[skip ci]` para evitar ciclos).

---

## 5. Estrutura Editorial e Formato dos Ficheiros Markdown (`md/`)

Cada artigo é um ficheiro `.md` nomeado com prefixo de data (ex.: `20261202_Representacao.md`) e um bloco YAML inicial:

```markdown
---
title: "Título do Ensaio"
date: 2026-12-02
author: "Paulo"
category: "colheita"
summary: "Resumo breve apresentado nos cartões da capa e listagens."
image: "Artifice.jpg"
tags:
  - "Estudos Culturais"
  - "artífice"
---

Texto do ensaio em Markdown...
```

- **`image`:** pode ser apenas o nome do ficheiro em `assets/img/` (ex.: `"Artifice.jpg"`), um caminho absoluto (`/assets/img/...`) ou um URL externo (`https://...`).
- **`category` / `tags`:** aceita texto simples ou listas YAML com `-`. Se `category` for omitida, os scripts usam o nome da subpasta (ex.: `semente`, `colheita`, `tintura`) ou a secção principal (`escola`, `oficina`, `sobre`).

---

## 6. Como Testar e Regenerar Localmente

> **Nota:** Como o motor SPA usa `fetch()` para ler os JSONs e os ficheiros `.md`, o site **deve ser aberto através de um servidor HTTP** (os browsers bloqueiam `fetch()` sobre `file://`).

1. **Servir o site localmente (na raiz do projeto):**
   ```powershell
   python -m http.server 8000
   ```
   Abrir `http://localhost:8000/` no browser.

2. **Regenerar os manifestos e o índice de pesquisa após adicionar ou editar `.md`:**
   ```powershell
   scheme --script generate_manifest.ss
   scheme --script generate_index.ss
   ```
