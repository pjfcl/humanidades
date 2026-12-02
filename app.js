/* ==========================================================================
   PAULOLOPES.ORG / SCRIPTORIUM DIGITAL — Motor SPA Otimizado (app.js)
   Soberania Digital, Humanidades & Arquitetura Estática
   Autor: Paulo Furtado Lopes (mail@paulolopes.org)
   ========================================================================== */

const _cache = {
    manifests: {},     // { 'manifest.json': Promise<Array>, 'manifest-all.json': Promise<Array> }
    searchIndex: null, // Promise<Array>
    articles: {}       // { [slug]: Object }
};

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizarTextoPesquisa(str) {
    return String(str ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
}

function normalizarData(rawDate, slug = '') {
    const d = String(rawDate ?? '').trim();
    if (d) {
        // YYYY-MM-DD ou YYYY-M-D
        const isoMatch = d.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (isoMatch) {
            return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
        }
        // DD-MM-YYYY
        const ptMatch = d.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
        if (ptMatch) {
            return `${ptMatch[3]}-${ptMatch[2].padStart(2, '0')}-${ptMatch[1].padStart(2, '0')}`;
        }
        return d;
    }

    const slugIso = slug.match(/^(\d{4})-(\d{2})-(\d{2})_/);
    if (slugIso) return `${slugIso[1]}-${slugIso[2]}-${slugIso[3]}`;

    const slugCompact = slug.match(/^(\d{4})(\d{2})(\d{2})_/);
    if (slugCompact) return `${slugCompact[1]}-${slugCompact[2]}-${slugCompact[3]}`;

    return '';
}

function dataParaTimestamp(isoDate) {
    if (!isoDate) return 0;
    const t = Date.parse(isoDate);
    return Number.isNaN(t) ? 0 : t;
}

function formatarTagsTexto(rawTags) {
    if (Array.isArray(rawTags)) {
        return rawTags.map(t => String(t).trim()).filter(Boolean).join(', ');
    }
    return String(rawTags ?? '').trim();
}

function formatarTituloFallback(slug) {
    const clean = String(slug || '').replace(/^[0-9-]+_/, '').replace(/[-_]/g, ' ').trim();
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : slug;
}

function parseMarkdown(text) {
    const cleanText = String(text ?? '').replace(/^\uFEFF/, '');
    let meta = {};
    let content = cleanText.trim();

    const regex = /^\s*---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n([\s\S]*))?$/;
    const match = cleanText.match(regex);

    if (match) {
        const rawYaml = match[1];
        content = (match[2] || '').trim();

        let parsedYaml = null;
        if (typeof jsyaml !== 'undefined' && typeof jsyaml.load === 'function') {
            try {
                const candidate = jsyaml.load(rawYaml);
                if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
                    parsedYaml = candidate;
                }
            } catch (_err) {
                parsedYaml = null;
            }
        }

        if (parsedYaml) {
            for (const [k, v] of Object.entries(parsedYaml)) {
                const key = String(k).trim().toLowerCase();
                if (v === null || v === undefined) {
                    meta[key] = '';
                } else if (v instanceof Date) {
                    meta[key] = v.toISOString().slice(0, 10);
                } else if (Array.isArray(v)) {
                    meta[key] = v.map(x => String(x).trim()).filter(Boolean);
                } else {
                    meta[key] = String(v).trim();
                }
            }
        } else {
            const lines = rawYaml.split(/\r?\n/);
            for (const line of lines) {
                const colonIndex = line.indexOf(':');
                if (colonIndex !== -1 && !line.trim().startsWith('-')) {
                    const key = line.substring(0, colonIndex).trim().toLowerCase();
                    let val = line.substring(colonIndex + 1).trim();
                    val = val.replace(/^["'](.*)["']$/, '$1');
                    meta[key] = val;
                }
            }
        }
    }

    return { meta, content };
}

function resolverUrl(path) {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const clean = path.startsWith('/') ? path.substring(1) : path;
    const pathname = window.location.pathname;
    const baseDir = pathname.substring(0, pathname.lastIndexOf('/') + 1);
    return baseDir + clean;
}

function resolverImagemUrl(imagemMeta) {
    if (!imagemMeta) return '';
    if (imagemMeta.startsWith('http://') || imagemMeta.startsWith('https://') || imagemMeta.startsWith('/')) {
        return resolverUrl(imagemMeta);
    }
    return resolverUrl(`assets/img/${imagemMeta}`);
}

function normalizarEntradaManifesto(item) {
    const slug = item.slug || '';
    const section = String(item.section || '').toLowerCase();
    const subfolder = String(item.subfolder || '').toLowerCase();
    const categoryRaw = Array.isArray(item.category) ? item.category[0] : (item.category || item.section || '');
    const category = String(categoryRaw || '').toLowerCase();
    const tagsRaw = formatarTagsTexto(item.tags);
    const titleRaw = item.title || formatarTituloFallback(slug);
    const title = String(titleRaw).charAt(0).toUpperCase() + String(titleRaw).slice(1);
    const date = normalizarData(item.date, slug);
    const summary = String(item.summary || '').trim();
    const image = resolverImagemUrl(item.image || '');

    return {
        path: item.path,
        slug,
        section,
        subfolder,
        category,
        tags: tagsRaw.toLowerCase(),
        meta: {
            title,
            date,
            summary,
            image,
            category: categoryRaw,
            tags: tagsRaw
        }
    };
}

function ordenarArtigos(lista) {
    return [...lista].sort((a, b) => {
        const artA = a && a.artigo ? a.artigo : a;
        const artB = b && b.artigo ? b.artigo : b;
        const diff = dataParaTimestamp(artB?.meta?.date) - dataParaTimestamp(artA?.meta?.date);
        if (diff !== 0) return diff;
        return String(artB?.slug || '').localeCompare(String(artA?.slug || ''));
    });
}

async function carregarManifesto(manifestoAlvo = 'manifest.json') {
    if (_cache.manifests[manifestoAlvo]) {
        return _cache.manifests[manifestoAlvo];
    }

    _cache.manifests[manifestoAlvo] = (async () => {
        try {
            const res = await fetch(resolverUrl(manifestoAlvo));
            if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar ${manifestoAlvo}`);
            const data = await res.json();
            const entradas = Array.isArray(data.artigos) ? data.artigos : [];
            return ordenarArtigos(entradas.map(normalizarEntradaManifesto));
        } catch (err) {
            delete _cache.manifests[manifestoAlvo];
            console.error(`[Scriptorium] Erro ao carregar ${manifestoAlvo}:`, err);
            return [];
        }
    })();

    return _cache.manifests[manifestoAlvo];
}

async function carregarIndicePesquisa() {
    if (_cache.searchIndex) {
        return _cache.searchIndex;
    }

    _cache.searchIndex = (async () => {
        const res = await fetch(resolverUrl('search-index.json'), { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status} ao carregar search-index.json`);
        const data = await res.json();
        return Array.isArray(data) ? data : [];
    })().catch(err => {
        _cache.searchIndex = null;
        throw err;
    });

    return _cache.searchIndex;
}

async function carregarArtigoIndividual(slug, entradaConhecida = null) {
    if (_cache.articles[slug]) {
        return _cache.articles[slug];
    }

    let entrada = entradaConhecida;

    // 1. Procura na cache já em memória (manifest.json, manifest-all.json ou search-index.json)
    if (!entrada && _cache.manifests['manifest.json']) {
        const listaLeve = await _cache.manifests['manifest.json'];
        entrada = listaLeve.find(a => a.slug === slug) || null;
    }
    if (!entrada && _cache.manifests['manifest-all.json']) {
        const listaCompleta = await _cache.manifests['manifest-all.json'];
        entrada = listaCompleta.find(a => a.slug === slug) || null;
    }
    if (!entrada && _cache.searchIndex) {
        try {
            const idx = await _cache.searchIndex;
            const found = idx.find(i => i.slug === slug);
            if (found) entrada = normalizarEntradaManifesto(found);
        } catch (_e) { /* segue para manifesto */ }
    }

    // 2. Se ainda não foi encontrado (ex: acesso direto via URL ?artigo=...), consulta manifest-all.json
    if (!entrada) {
        const listaCompleta = await carregarManifesto('manifest-all.json');
        entrada = listaCompleta.find(a => a.slug === slug) || null;
    }

    if (!entrada || !entrada.path) {
        return null;
    }

    // 3. Faz fetch apenas do ficheiro .md selecionado
    const res = await fetch(resolverUrl(entrada.path));
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} ao carregar ${entrada.path}`);
    }

    const rawText = await res.text();
    const parsed = parseMarkdown(rawText);

    const metaCat = Array.isArray(parsed.meta.category)
        ? parsed.meta.category[0]
        : (parsed.meta.category || parsed.meta.type || entrada.meta.category || entrada.section);

    const tituloRaw = parsed.meta.title || entrada.meta.title || formatarTituloFallback(slug);
    const tituloFormatado = String(tituloRaw).charAt(0).toUpperCase() + String(tituloRaw).slice(1);
    const dataFormatada = normalizarData(parsed.meta.date || parsed.meta.published || parsed.meta.created || entrada.meta.date, slug);
    const sumarioRaw = parsed.meta.summary || parsed.meta.description || entrada.meta.summary || '';
    const imagemRaw = parsed.meta.image || parsed.meta.cover || parsed.meta.thumbnail || '';
    const imagemFormatada = imagemRaw ? resolverImagemUrl(imagemRaw) : entrada.meta.image;
    const tagsFormatadas = formatarTagsTexto(parsed.meta.tags || parsed.meta.tag || entrada.meta.tags);

    const artigoCompleto = {
        path: entrada.path,
        slug,
        section: entrada.section,
        subfolder: entrada.subfolder,
        category: String(metaCat || '').toLowerCase(),
        tags: tagsFormatadas.toLowerCase(),
        meta: {
            ...parsed.meta,
            title: tituloFormatado,
            date: dataFormatada,
            summary: sumarioRaw,
            image: imagemFormatada,
            category: metaCat,
            tags: tagsFormatadas
        },
        content: parsed.content
    };

    _cache.articles[slug] = artigoCompleto;
    return artigoCompleto;
}

function construirCardHtml(artigo, resumoOverride = null) {
    const linkUrl = `index.html?artigo=${encodeURIComponent(artigo.slug)}`;
    const catLabel = escapeHtml((artigo.meta.category || artigo.section).toUpperCase());
    const dataArtigo = escapeHtml(artigo.meta.date || '');
    const metaInfo = dataArtigo ? `${catLabel} • ${dataArtigo}` : catLabel;
    const tituloEsc = escapeHtml(artigo.meta.title);
    const resumo = resumoOverride !== null ? resumoOverride : escapeHtml(artigo.meta.summary || '');

    const thumbnailHtml = artigo.meta.image ? `
        <div style="margin-bottom: 12px; overflow: hidden; border-radius: 2px;">
            <img src="${escapeHtml(artigo.meta.image)}" alt="${tituloEsc}" loading="lazy" style="width: 100%; height: 160px; object-fit: cover; display: block;">
        </div>` : '';

    return `
        <a href="${linkUrl}" class="entry-card-link">
            <div class="entry-card">
                ${thumbnailHtml}
                <span class="entry-meta">${metaInfo}</span>
                <h3>${tituloEsc}</h3>
                <p>${resumo}</p>
            </div>
        </a>
    `;
}

function extrairExcertoContextual(texto, termo, raio = 90) {
    const clean = String(texto ?? '').trim();
    if (!clean) return '';

    const normTexto = normalizarTextoPesquisa(clean);
    const normTermo = normalizarTextoPesquisa(termo);
    const pos = normTexto.indexOf(normTermo);

    if (pos === -1) return '';

    const inicio = Math.max(0, pos - raio);
    const fim = Math.min(clean.length, pos + termo.length + raio);
    const prefixo = inicio > 0 ? '...' : '';
    const sufixo = fim < clean.length ? '...' : '';

    return escapeHtml(prefixo + clean.slice(inicio, fim).trim() + sufixo);
}

function renderizarCapa(artigos) {
    const container = document.getElementById('entradas-recentes');
    if (!container) return;

    if (artigos.length === 0) {
        container.innerHTML = `<p class="font-mono" style="font-size: 0.85rem; color: var(--accent-color);">Nenhum registo encontrado no Scriptorium.</p>`;
        return;
    }

    const sementes = artigos.filter(a => a.category.includes('semente'));
    const colheitas = artigos.filter(a => a.category.includes('colheita') || (a.section === 'corpus' && !a.category.includes('semente') && !a.category.includes('tintura')));
    const tinturas = artigos.filter(a => a.category.includes('tintura') || a.category.includes('ficcao'));
    const escola = artigos.filter(a => a.section === 'escola' || a.category.includes('escola'));
    const oficina = artigos.filter(a => a.section === 'oficina' || a.category.includes('oficina'));
    const sobre = artigos.filter(a => a.section === 'sobre' || a.category.includes('sobre'));

    const escolhidos = [];
    const slugsUsados = new Set();

    const adicionarMaisRecente = (lista) => {
        for (const art of lista) {
            if (art && !slugsUsados.has(art.slug)) {
                escolhidos.push(art);
                slugsUsados.add(art.slug);
                break;
            }
        }
    };

    adicionarMaisRecente(sementes);
    adicionarMaisRecente(colheitas);
    adicionarMaisRecente(tinturas);
    adicionarMaisRecente(escola);
    adicionarMaisRecente(oficina);
    adicionarMaisRecente(sobre);

    container.innerHTML = escolhidos.map(art => construirCardHtml(art)).join('');
}

function renderizarArtigo(artigo, artigoParam) {
    const viewContent = document.getElementById('view-content');
    if (!viewContent) return;

    if (!artigo) {
        viewContent.innerHTML = `
            <div style="padding: 30px 0;">
                <p class="font-mono" style="font-size: 0.85rem; color: var(--accent-color);">O artigo <code>${escapeHtml(artigoParam)}</code> não foi encontrado.</p>
                <a href="index.html" class="font-mono" style="font-size: 0.82rem; color: var(--text-color); text-decoration: underline;">&larr; Voltar ao Início</a>
            </div>
        `;
        return;
    }

    const dataArtigo = escapeHtml(artigo.meta.date || '');
    const catLabel = escapeHtml((artigo.meta.category || artigo.section).toUpperCase());
    const metaLinha = dataArtigo ? `${catLabel} • ${dataArtigo}` : catLabel;
    const tituloEsc = escapeHtml(artigo.meta.title);

    const imagemDestaqueHtml = artigo.meta.image ? `
        <div style="margin: 25px 0; border-radius: 4px; overflow: hidden;">
            <img src="${escapeHtml(artigo.meta.image)}" alt="${tituloEsc}" style="width: 100%; max-height: 450px; object-fit: cover; display: block;">
        </div>` : '';

    viewContent.innerHTML = `
        <article>
            <div class="breadcrumb" style="margin-bottom: 20px;">
                <a href="index.html">Início</a> / <span>${escapeHtml(artigo.section)}</span>
            </div>
            <span class="entry-meta font-mono">${metaLinha}</span>
            <h2 class="font-sans" style="font-size: 1.8rem; font-weight: 600; color: var(--text-color); margin-top: 0; border-bottom: 1px solid var(--border-color); padding-bottom: 10px;">
                ${tituloEsc}
            </h2>
            ${imagemDestaqueHtml}
            <div class="markdown-body" style="margin-top: 25px; font-size: 1.05rem;">
                ${marked.parse(artigo.content)}
            </div>
            <div style="margin-top: 45px; border-top: 1px solid var(--border-color); padding-top: 15px;">
                <a href="index.html" class="font-mono" style="font-size: 0.82rem; color: var(--accent-color); text-decoration: none; font-weight: 600;">&larr; Voltar ao Início</a>
            </div>
        </article>
    `;

    // Garante que imagens relativas/absolutas no corpo do Markdown funcionam em qualquer subpasta
    viewContent.querySelectorAll('.markdown-body img').forEach(img => {
        const src = img.getAttribute('src');
        if (src && !src.startsWith('http://') && !src.startsWith('https://') && !src.startsWith('data:')) {
            img.setAttribute('src', resolverUrl(src));
        }
    });
}

function renderizarListaFiltrada(artigos, tituloHeader, termoBusca) {
    const viewContent = document.getElementById('view-content');
    if (!viewContent) return;

    const tituloEsc = escapeHtml(tituloHeader);
    let htmlOutput = `
        <div class="breadcrumb" style="margin-bottom: 20px;">
            <a href="index.html">Início</a> / <span>${tituloEsc}</span>
        </div>
        <h2 class="font-sans" style="font-size: 1.25rem; font-weight: 600; text-transform: uppercase; letter-spacing: 1.5px; color: var(--text-color); margin-top: 0; margin-bottom: 25px; border-bottom: 1px solid var(--border-color); padding-bottom: 8px;">
            ${tituloEsc}
        </h2>`;

    if (artigos.length > 0) {
        htmlOutput += artigos.map(art => construirCardHtml(art)).join('');
    } else {
        htmlOutput += `<p class="font-mono" style="font-size: 0.85rem; color: var(--muted-color);">Nenhum registo encontrado para "<strong>${escapeHtml(termoBusca)}</strong>".</p>`;
    }

    htmlOutput += `
        <div style="margin-top: 45px; border-top: 1px solid var(--border-color); padding-top: 15px;">
            <a href="index.html" class="font-mono" style="font-size: 0.82rem; color: var(--accent-color); text-decoration: none; font-weight: 600;">&larr; Voltar ao Início</a>
        </div>
    `;

    viewContent.innerHTML = htmlOutput;
}

async function executarPesquisa(termo) {
    const viewHome = document.getElementById('view-home');
    const viewContent = document.getElementById('view-content');
    const termoEsc = escapeHtml(termo);

    viewHome.style.display = 'none';
    viewContent.style.display = 'block';

    viewContent.innerHTML = `
        <div class="breadcrumb" style="margin-bottom: 20px;">
            <a href="index.html">Início</a> / <span>Pesquisa</span>
        </div>
        <h2 class="font-sans" style="font-size: 1.25rem; font-weight: 600; text-transform: uppercase; letter-spacing: 1.5px; color: var(--text-color); margin-top: 0; margin-bottom: 25px; border-bottom: 1px solid var(--border-color); padding-bottom: 8px;">
            Resultados para: "${termoEsc}"
        </h2>
        <div id="resultados-pesquisa">
            <p class="font-mono" style="font-size: 0.85rem; color: var(--muted-color);">A consultar o índice de pesquisa do Scriptorium...</p>
        </div>
    `;

    try {
        const indexData = await carregarIndicePesquisa();
        const termoNorm = normalizarTextoPesquisa(termo);

        const filtrados = indexData.filter(item => {
            const titulo = normalizarTextoPesquisa(item.title);
            const conteudo = normalizarTextoPesquisa(item.content);
            const summary = normalizarTextoPesquisa(item.summary);
            const tags = normalizarTextoPesquisa(item.tags);
            const category = normalizarTextoPesquisa(item.category);
            const section = normalizarTextoPesquisa(item.section);

            return titulo.includes(termoNorm) ||
                   conteudo.includes(termoNorm) ||
                   summary.includes(termoNorm) ||
                   tags.includes(termoNorm) ||
                   category.includes(termoNorm) ||
                   section.includes(termoNorm);
        });

        const containerResultados = document.getElementById('resultados-pesquisa');
        if (!containerResultados) return;

        if (filtrados.length === 0) {
            containerResultados.innerHTML = `
                <p class="font-mono" style="font-size: 0.85rem; color: var(--accent-color);">Nenhum ensaio ou registo encontrado com o termo "<strong>${termoEsc}</strong>".</p>
                <div style="margin-top: 30px;">
                    <a href="index.html" class="font-mono" style="font-size: 0.82rem; color: var(--accent-color); text-decoration: none; font-weight: 600;">&larr; Voltar ao Início</a>
                </div>
            `;
            return;
        }

        const resultadosNormalizados = ordenarArtigos(filtrados.map(item => ({
            rawContent: item.content || '',
            artigo: normalizarEntradaManifesto({
                ...item,
                slug: item.slug || (item.url ? item.url.split('/').pop().replace('.html', '') : '')
            })
        })));

        let htmlOutput = resultadosNormalizados.map(({ artigo, rawContent }) => {
            const excerto = extrairExcertoContextual(rawContent, termo);
            const resumoFinal = excerto || escapeHtml(artigo.meta.summary || '');
            return construirCardHtml(artigo, resumoFinal);
        }).join('');

        htmlOutput += `
            <div style="margin-top: 45px; border-top: 1px solid var(--border-color); padding-top: 15px;">
                <a href="index.html" class="font-mono" style="font-size: 0.82rem; color: var(--accent-color); text-decoration: none; font-weight: 600;">&larr; Voltar ao Início</a>
            </div>
        `;

        containerResultados.innerHTML = htmlOutput;
    } catch (e) {
        console.error('[Scriptorium] Erro na pesquisa:', e);
        const containerResultados = document.getElementById('resultados-pesquisa');
        if (containerResultados) {
            const detalhe = e && e.message ? ` (${escapeHtml(e.message)})` : '';
            containerResultados.innerHTML = `
                <p class="font-mono" style="font-size: 0.85rem; color: var(--accent-color);">Erro ao processar o índice de pesquisa${detalhe}.</p>
            `;
        }
    }
}

async function router() {
    const urlParams = new URLSearchParams(window.location.search);
    const seccaoParam = urlParams.get('seccao');
    const artigoParam = urlParams.get('artigo');
    const qParam = urlParams.get('q');
    const categoriaParam = urlParams.get('categoria');
    const tagParam = urlParams.get('tag');
    const anoParam = urlParams.get('ano');

    const searchInput = document.getElementById('search-input');
    if (searchInput) {
        searchInput.value = qParam ? qParam.trim() : '';
    }

    const viewHome = document.getElementById('view-home');
    const viewContent = document.getElementById('view-content');
    if (!viewHome || !viewContent) return;

    if (qParam && qParam.trim()) {
        await executarPesquisa(qParam.trim());
        return;
    }

    if (artigoParam) {
        viewHome.style.display = 'none';
        viewContent.style.display = 'block';
        viewContent.innerHTML = `<p class="font-mono w3-small" style="color: var(--muted-color);">A carregar o registo...</p>`;

        try {
            const artigo = await carregarArtigoIndividual(artigoParam);
            renderizarArtigo(artigo, artigoParam);
        } catch (err) {
            console.error(`[Scriptorium] Erro ao abrir ${artigoParam}:`, err);
            renderizarArtigo(null, artigoParam);
        }
        return;
    }

    if (seccaoParam || categoriaParam || tagParam || anoParam) {
        viewHome.style.display = 'none';
        viewContent.style.display = 'block';
        viewContent.innerHTML = `<p class="font-mono w3-small" style="color: var(--muted-color);">A carregar o arquivo...</p>`;

        const todosArtigos = await carregarManifesto('manifest-all.json');

        if (seccaoParam) {
            const secLower = seccaoParam.toLowerCase();
            const filtrados = todosArtigos.filter(a => a.section === secLower);
            renderizarListaFiltrada(filtrados, `Secção: ${seccaoParam.toUpperCase()}`, seccaoParam);
            return;
        }

        if (categoriaParam) {
            const catLower = categoriaParam.toLowerCase();
            const filtrados = todosArtigos.filter(a =>
                a.category === catLower || a.subfolder === catLower
            );
            renderizarListaFiltrada(filtrados, `Categoria: ${categoriaParam.toUpperCase()}`, categoriaParam);
            return;
        }

        if (tagParam) {
            const tagNorm = normalizarTextoPesquisa(tagParam);
            const filtrados = todosArtigos.filter(a =>
                normalizarTextoPesquisa(a.tags).includes(tagNorm)
            );
            renderizarListaFiltrada(filtrados, `Tag: #${tagParam}`, tagParam);
            return;
        }

        if (anoParam) {
            const filtrados = todosArtigos.filter(a => a.meta.date && a.meta.date.startsWith(anoParam));
            renderizarListaFiltrada(filtrados, `Ano: ${anoParam}`, anoParam);
            return;
        }
    }

    // Vista inicial (Home) usa exclusivamente manifest.json leve
    viewHome.style.display = 'block';
    viewContent.style.display = 'none';
    const artigosCapa = await carregarManifesto('manifest.json');
    renderizarCapa(artigosCapa);
}

function navegarSpa(urlDestino) {
    window.history.pushState({}, '', urlDestino);
    window.scrollTo({ top: 0, behavior: 'instant' });
    router();
}

document.addEventListener('DOMContentLoaded', () => {
    const searchForm = document.getElementById('search-form');
    if (searchForm) {
        searchForm.addEventListener('submit', (e) => {
            const input = document.getElementById('search-input');
            const termo = input ? input.value.trim() : '';
            if (!termo) return;
            e.preventDefault();
            navegarSpa(`index.html?q=${encodeURIComponent(termo)}`);
        });
    }

    // Navegação SPA instantânea para links internos index.html?...
    document.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
            return;
        }
        const link = e.target.closest('a');
        if (!link || link.target === '_blank') return;

        const href = link.getAttribute('href');
        if (!href) return;

        if (href === 'index.html' || href.startsWith('index.html?')) {
            e.preventDefault();
            navegarSpa(href);
        }
    });

    window.addEventListener('popstate', () => {
        router();
    });

    router();
});
