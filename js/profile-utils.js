/**
 * Shared utility functions for profile pages (staff, postdocs, students)
 * This module provides common functionality for loading and rendering profiles
 */

const ProfileUtils = (function() {
    'use strict';

    // Default image path
    const DEFAULT_IMG = '/staff/images/cta-default.jpg';

    /**
     * Creates an anchor element with target="_blank" and proper accessibility
     * @param {string} href - The URL
     * @param {string} text - Link text
     * @returns {HTMLAnchorElement}
     */
    function createExternalLink(href, text) {
        const anchor = document.createElement('a');
        anchor.href = href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.textContent = text;
        anchor.setAttribute('aria-label', `${text} (opens in new tab)`);
        return anchor;
    }

    /**
     * Fetches and parses a YAML file
     * @param {string} path - Path to YAML file
     * @returns {Promise<Object|Array>}
     */
    async function fetchYAML(path) {
        try {
            const response = await fetch(path);
            if (!response.ok) {
                throw new Error(`Failed to fetch ${path}: ${response.statusText}`);
            }
            const text = await response.text();
            return jsyaml.load(text) || {};
        } catch (error) {
            console.error('Error fetching YAML:', error);
            return {};
        }
    }

    /**
     * Formats a slug into a display name (e.g., "john-doe" -> "John Doe")
     * @param {string} str - The slug string
     * @returns {string}
     */
    function formatNameFromSlug(str) {
        if (!str) return '';
        return String(str)
            .split('-')
            .map(word => {
                if (!word) return '';
                const lower = word.toLowerCase();
                return lower.charAt(0).toUpperCase() + lower.slice(1);
            })
            .join(' ');
    }

    /**
     * Generates an array of candidate image URLs to try
     * @param {string} slug - Person's slug identifier
     * @param {Object} person - Person object from roster
     * @param {Array<string>} years - Array of years to check (optional)
     * @param {string} imgRoster - Path to roster images folder
     * @param {string} imgYears - Path to year images folder (optional)
     * @param {string} defaultImg - Default image path
     * @returns {Array<string>}
     */
    function imageCandidates(slug, person, years = [], imgRoster, imgYears = null, defaultImg = DEFAULT_IMG) {
        const exts = ['.jpg', '.png', '.jpeg'];
        const candidates = [];

        // 1) Explicit photo from roster
        if (person && person.photo) {
            candidates.push(person.photo);
        }

        // 2) Canonical roster folder
        for (const ext of exts) {
            candidates.push(`${imgRoster}/${slug}${ext}`);
        }

        // 3) Year folders (if provided)
        if (imgYears && years.length > 0) {
            for (const year of years) {
                for (const ext of exts) {
                    candidates.push(`${imgYears}/${year}/${slug}${ext}`);
                }
            }
        }

        // 4) Default image
        candidates.push(defaultImg);

        // Remove duplicates
        return Array.from(new Set(candidates.filter(Boolean)));
    }

    /**
     * Tries to load images in sequence and returns the first one that loads successfully
     * @param {Array<string>} urls - Array of image URLs to try
     * @returns {Promise<string>}
     */
    function firstReachableImage(urls) {
        return new Promise(resolve => {
            let index = 0;
            const img = new Image();

            const tryNext = () => {
                if (index >= urls.length) {
                    return resolve(urls[urls.length - 1] || DEFAULT_IMG);
                }
                const url = urls[index++];
                img.onload = () => resolve(url);
                img.onerror = tryNext;
                img.src = url;
            };

            tryNext();
        });
    }

    /**
     * Parses interests/focus field into array of unique items
     * @param {string|Array} value - The interests value (string, array, or null)
     * @returns {Array<string>}
     */
    function parseInterests(value) {
        if (!value) return [];

        let items;
        if (Array.isArray(value)) {
            items = value.map(s => String(s).trim()).filter(Boolean);
        } else {
            items = String(value)
                .split(/[,;|\n]/)
                .map(s => s.trim())
                .filter(Boolean);
        }

        // Remove duplicates (case-insensitive)
        const seen = new Set();
        return items.filter(item => {
            const key = item.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    /**
     * Renders contact information
     * @param {Object} person - Person object with contact fields
     * @param {HTMLElement} listElement - The UL element to populate
     */
    function renderContactInfo(person, listElement) {
        listElement.innerHTML = '';

        if (person.email) {
            const li = document.createElement('li');
            li.appendChild(createExternalLink(`mailto:${person.email}`, person.email));
            listElement.appendChild(li);
        }

        if (person.phone) {
            const li = document.createElement('li');
            li.textContent = person.phone;
            listElement.appendChild(li);
        }

        // Check both 'lanl' and 'lanl_profile' for compatibility
        const lanlUrl = person.lanl || person.lanl_profile;
        if (lanlUrl) {
            const li = document.createElement('li');
            li.appendChild(createExternalLink(lanlUrl, 'LANL Profile'));
            listElement.appendChild(li);
        }

        if (person.scholar) {
            const li = document.createElement('li');
            li.appendChild(createExternalLink(person.scholar, 'Google Scholar'));
            listElement.appendChild(li);
        }

        if (person.ads) {
            const li = document.createElement('li');
            li.appendChild(createExternalLink(person.ads, 'NASA ADS'));
            listElement.appendChild(li);
        }
    }

    /**
     * Loads HTML content from a URL into a DOM element
     * @param {string} selector - CSS selector for target element
     * @param {string} url - URL of the HTML partial to load
     */
    async function loadPartial(selector, url) {
        try {
            const response = await fetch(url);
            if (!response.ok) {
                throw new Error(`Failed to load ${url}: ${response.statusText}`);
            }
            const html = await response.text();
            const element = document.querySelector(selector);
            if (element) {
                element.innerHTML = html;
            }
        } catch (error) {
            console.error('Error loading partial:', error);
        }
    }

    /**
     * Synchronizes strap background height with top bar
     */
    function syncStrapHeight() {
        const topBar = document.querySelector('.page-strap .top-bar');
        const strapBg = document.querySelector('.page-strap .strap-bg');
        if (topBar && strapBg) {
            strapBg.style.height = topBar.offsetHeight + 'px';
        }
    }

    /**
     * Initializes strap height syncing on load and resize
     */
    function initStrapSync() {
        window.addEventListener('load', syncStrapHeight);
        window.addEventListener('resize', syncStrapHeight);
    }

    /**
     * Shows an error message when a profile is not found
     * @param {string} backUrl - URL to navigate back to
     * @param {string} backText - Text for the back link
     */
    function showProfileNotFound(backUrl, backText = 'Go Back') {
        const container = document.querySelector('.container');
        if (container) {
            container.innerHTML = `
                <h2>Profile Not Found</h2>
                <p>The requested profile could not be found.</p>
                <p><a href="${backUrl}">&larr; ${backText}</a></p>
            `;
        }
    }

    /**
     * Show whichever container we were handed. Supports the redesigned
     * <section hidden> wrapper (Slice 2.5) and the legacy <h3>+<ul>
     * pair where each gets style.display toggled.
     */
    function _showContainer(rootEl, listEl) {
        if (!rootEl) return;
        if (rootEl.tagName && rootEl.tagName.toLowerCase() === 'section') {
            rootEl.hidden = false;
        } else {
            rootEl.style.display = '';
            if (listEl) listEl.style.display = '';
        }
    }

    const TEX_SYMBOLS = {
        alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
        zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
        nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
        phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
        Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
        Sigma: 'Σ', Upsilon: 'Υ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
        sim: '∼', approx: '≈', simeq: '≃', lesssim: '≲', gtrsim: '≳', propto: '∝',
        le: '≤', leq: '≤', ge: '≥', geq: '≥', ll: '≪', gg: '≫', neq: '≠', ne: '≠',
        pm: '±', mp: '∓', times: '×', cdot: '·', to: '→', rightarrow: '→',
        leftarrow: '←', leftrightarrow: '↔', infty: '∞', prime: '′', circ: '°',
        odot: '⊙', sun: '☉', star: '⋆', ell: 'ℓ', hbar: 'ħ', partial: '∂',
        nabla: '∇', degree: '°', AA: 'Å', langle: '⟨', rangle: '⟩',
        ',': '\u2009', ';': ' ', ':': ' ', ' ': ' ', '!': '', '%': '%', '&': '&',
        '#': '#', _: '_', '{': '{', '}': '}', '$': '$'
    };
    const TEX_TEXT_COMMANDS = new Set([
        'text', 'mathrm', 'rm', 'mathit', 'it', 'mathbf', 'bf', 'mathsf', 'mathcal',
        'textrm', 'textit', 'textbf', 'operatorname', 'mbox', 'boldsymbol', 'bm'
    ]);
    const ACCENTS = {
        '\\oline': '\u0304', '\\overline': '\u0304', '\\bar': '\u0304',
        '\u0304': '\u0304', '¯': '\u0304', '‾': '\u0304', '_': '\u0304', '\u0305': '\u0304',
        '→': '\u20D7', '->': '\u20D7', '⃗': '\u20D7',
        '^': '\u0302', 'ˆ': '\u0302', '~': '\u0303', '˜': '\u0303',
        '.': '\u0307', '˙': '\u0307', '..': '\u0308', '¨': '\u0308'
    };

    function _el(tag, children) {
        const node = document.createElement(tag);
        children.forEach(c => node.appendChild(c));
        return node;
    }

    function _radical(children) {
        const wrap = document.createElement('span');
        wrap.appendChild(document.createTextNode('√'));
        wrap.appendChild(_el('span', children)).className = 'paper-radicand';
        return wrap;
    }

    // Mini LaTeX-to-DOM converter for the math found in ADS titles.
    function _texToNodes(tex) {
        let i = 0;
        const src = String(tex);

        function readGroup() {
            // Assumes src[i] === '{'
            i++;
            const nodes = parseUntil('}');
            i++;
            return nodes;
        }

        function readArg() {
            while (src[i] === ' ') i++;
            if (src[i] === '{') return readGroup();
            if (src[i] === '\\') return readCommand();
            if (i < src.length) return [document.createTextNode(src[i++])];
            return [];
        }

        function readCommand() {
            i++; // skip backslash
            let name = '';
            if (/[A-Za-z]/.test(src[i] || '')) {
                while (/[A-Za-z]/.test(src[i] || '')) name += src[i++];
            } else if (i < src.length) {
                name = src[i++];
            }
            if (TEX_TEXT_COMMANDS.has(name)) return src[i] === '{' || src[i] === ' ' ? readArg() : [];
            if (name === 'sqrt') return [_radical(readArg())];
            if (name === 'frac') {
                const num = readArg();
                const den = readArg();
                return [...num, document.createTextNode('/'), ...den];
            }
            if (name === 'bar' || name === 'overline') {
                const nodes = readArg();
                return [document.createTextNode(_flatText(nodes).replace(/(.)/gu, '$1\u0304'))];
            }
            if (name === 'vec') {
                return [document.createTextNode(_flatText(readArg()) + '\u20D7')];
            }
            if (name === 'left' || name === 'right' || name === 'big' || name === 'Big') return [];
            if (Object.prototype.hasOwnProperty.call(TEX_SYMBOLS, name)) {
                return [document.createTextNode(TEX_SYMBOLS[name])];
            }
            return [document.createTextNode(name)];
        }

        function parseUntil(stop) {
            const out = [];
            while (i < src.length && src[i] !== stop) {
                const ch = src[i];
                if (ch === '\\') out.push(...readCommand());
                else if (ch === '{') out.push(...readGroup());
                else if (ch === '^' || ch === '_') {
                    i++;
                    out.push(_el(ch === '^' ? 'sup' : 'sub', readArg()));
                } else if (ch === '~') { out.push(document.createTextNode('\u00A0')); i++; }
                else if (ch === '$') i++;
                else { out.push(document.createTextNode(ch)); i++; }
            }
            return out;
        }

        return parseUntil(null);
    }

    function _flatText(nodes) {
        return nodes.map(n => n.textContent).join('');
    }

    // Plain text: $...$ segments are LaTeX; bare \commands outside them map to symbols.
    function _textToNodes(text) {
        const out = [];
        String(text).split('$').forEach((segment, index) => {
            if (!segment) return;
            if (index % 2 === 1) {
                out.push(..._texToNodes(segment));
            } else {
                const plain = segment.replace(/\\([A-Za-z]+)/g, (m, name) =>
                    Object.prototype.hasOwnProperty.call(TEX_SYMBOLS, name) ? TEX_SYMBOLS[name] : name)
                    .replace(/\s?->\s?/g, ' → ').replace(/\( → /g, '(→ ');
                out.push(document.createTextNode(plain));
            }
        });
        return out;
    }

    function _mathOperator(text) {
        const t = text.trim();
        if (t === '->' || t === '-&gt;') return '→';
        if (t === '-') return '−';
        return text;
    }

    // Convert one parsed title node (HTML/MathML/JATS markup) into safe DOM nodes.
    function _convertTitleNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return _textToNodes(node.nodeValue);
        if (node.nodeType !== Node.ELEMENT_NODE) return [];

        const name = node.localName.toLowerCase().replace(/^(mml|m|jats):/, '');
        const kids = Array.from(node.childNodes).filter(c =>
            c.nodeType === Node.ELEMENT_NODE || (c.nodeType === Node.TEXT_NODE));
        const elems = Array.from(node.children);
        const conv = n => (n ? _convertTitleNode(n) : []);
        const all = () => kids.flatMap(_convertTitleNode);

        switch (name) {
            case 'sup': case 'sub': case 'i': case 'em': case 'b': case 'strong':
                return [_el(name, all())];
            case 'annotation': case 'annotation-xml': case 'none': case 'mprescripts':
                return [];
            case 'br':
                return [document.createTextNode(' ')];
            case 'tex-math':
                return _texToNodes(node.textContent);
            case 'mi': case 'mn': case 'mtext': case 'ms':
                return [document.createTextNode(node.textContent)];
            case 'mo':
                return [document.createTextNode(_mathOperator(node.textContent))];
            case 'mspace':
                return [document.createTextNode('\u2009')];
            case 'msup':
                return [...conv(elems[0]), _el('sup', conv(elems[1]))];
            case 'msub': case 'munder':
                return [...conv(elems[0]), _el('sub', conv(elems[1]))];
            case 'msubsup': case 'munderover':
                return [...conv(elems[0]), _el('sub', conv(elems[1])), _el('sup', conv(elems[2]))];
            case 'mover': {
                const accent = (elems[1] ? elems[1].textContent : '').trim();
                const mark = ACCENTS[accent];
                if (mark) {
                    const base = conv(elems[0]);
                    const text = _flatText(base);
                    if ([...text].length <= 1) return [document.createTextNode(text + mark)];
                    const last = base[base.length - 1];
                    if (last && last.nodeType === Node.TEXT_NODE) last.nodeValue += mark;
                    return base;
                }
                return [...conv(elems[0]), _el('sup', conv(elems[1]))];
            }
            case 'msqrt':
                return [_radical(all())];
            case 'mroot':
                return [_el('sup', conv(elems[1])), _radical(conv(elems[0]))];
            case 'mfrac':
                return [...conv(elems[0]), document.createTextNode('/'), ...conv(elems[1])];
            case 'mmultiscripts': {
                const split = elems.findIndex(e => /mprescripts$/i.test(e.localName));
                // ADS often drops <mprescripts/> for isotopes (e.g. Sn + 132); treat a lone
                // numeric script as a mass number placed before the symbol.
                if (split === -1 && elems.length === 2 && /^\s*\d+\s*$/.test(elems[1].textContent)) {
                    return [_el('sup', conv(elems[1])), ...conv(elems[0])];
                }
                const post = split === -1 ? elems.slice(1) : elems.slice(1, split);
                const pre = split === -1 ? [] : elems.slice(split + 1);
                const scripts = list => {
                    const out = [];
                    for (let k = 0; k < list.length; k += 2) {
                        const sub = conv(list[k]);
                        const sup = conv(list[k + 1]);
                        if (_flatText(sub).trim()) out.push(_el('sub', sub));
                        if (_flatText(sup).trim()) out.push(_el('sup', sup));
                    }
                    return out;
                };
                return [...scripts(pre), ...conv(elems[0]), ...scripts(post)];
            }
            default:
                // inline-formula, math, mrow, mstyle, semantics, unknown tags: keep content only
                return all();
        }
    }

    /**
     * Turn an ADS title (may contain <SUP>/<SUB>, MathML, JATS <inline-formula>,
     * or $LaTeX$) into a DocumentFragment of plain text plus <sup>/<sub>/<i>/<b>.
     * Never injects raw markup: every node is created from an allowlist.
     */
    function formatTitle(raw) {
        const frag = document.createDocumentFragment();
        if (raw === null || raw === undefined) return frag;
        const doc = new DOMParser().parseFromString(`<div>${String(raw)}</div>`, 'text/html');
        const root = doc.body.firstChild;
        if (!root) return frag;
        Array.from(root.childNodes).flatMap(_convertTitleNode).forEach(n => frag.appendChild(n));
        frag.normalize();
        return frag;
    }

    /**
     * Render a single paper as <li class="paper-item"> using the same
     * DOM shape for ADS-fetched papers and form-curated selected pubs.
     * Accepts a string (renders as title only) or a dict with any of:
     *   title, url, bibcode, authors (list or "; "-joined string),
     *   author_count, year, journal.
     */
    function _renderPaperItem(paper, listEl) {
        const li = document.createElement('li');
        li.className = 'paper-item';

        if (typeof paper === 'string') {
            const span = document.createElement('span');
            span.className = 'paper-title';
            span.appendChild(formatTitle(paper));
            li.appendChild(span);
            listEl.appendChild(li);
            return;
        }
        if (!paper || typeof paper !== 'object') return;

        const title = paper.title || paper.bibcode || '(untitled)';
        const url = paper.url
            || (paper.bibcode ? `https://ui.adsabs.harvard.edu/abs/${paper.bibcode}/abstract` : null);

        let titleNode;
        if (url) {
            titleNode = document.createElement('a');
            titleNode.href = url;
            titleNode.target = '_blank';
            titleNode.rel = 'noopener';
        } else {
            titleNode = document.createElement('span');
        }
        titleNode.className = 'paper-title';
        titleNode.appendChild(formatTitle(title));
        li.appendChild(titleNode);

        const meta = document.createElement('div');
        meta.className = 'paper-meta';
        const parts = [];
        if (paper.authors) {
            const arr = Array.isArray(paper.authors)
                ? paper.authors
                : String(paper.authors).split(/\s*;\s*/).filter(Boolean);
            const cap = arr.slice(0, 3).join('; ');
            const total = paper.author_count || arr.length;
            parts.push(total > 3 ? `${cap} et al.` : cap);
        }
        if (paper.year) parts.push(String(paper.year));
        if (paper.journal) parts.push(paper.journal);
        if (parts.length) {
            meta.textContent = parts.join(' · ');
            li.appendChild(meta);
        }

        if (Array.isArray(paper.member_names) && paper.member_names.length) {
            const members = document.createElement('div');
            members.className = 'paper-members';
            members.textContent = `CTA members: ${paper.member_names.join(', ')}`;
            li.appendChild(members);
        }

        listEl.appendChild(li);
    }

    /**
     * Render a list of paper dicts into listEl with the shared paper-item shape.
     */
    function renderPaperList(papers, listEl) {
        if (!listEl) return;
        listEl.innerHTML = '';
        (Array.isArray(papers) ? papers : []).forEach(p => _renderPaperItem(p, listEl));
    }

    /**
     * Fetch and render the per-person Recent Papers list (auto-built by
     * scripts/fetch_ads_papers.py + .github/workflows/ads-papers.yml).
     * Silently no-ops if the file doesn't exist or is empty.
     *
     * @param {string} section - "staff" | "postdocs" | "emeritus"
     * @param {string} slug
     * @param {Element} rootEl - <section hidden> (new) or <h3> heading (legacy)
     * @param {Element} listEl - <ul> element to populate
     */
    async function renderRecentPapers(section, slug, rootEl, listEl) {
        if (!section || !slug || !rootEl || !listEl) return;
        let papers = null;
        try {
            const res = await fetch(`/data/${section}/papers/${slug}.yml`);
            if (!res.ok) return;
            const text = await res.text();
            papers = jsyaml.load(text);
        } catch (e) {
            return;
        }
        if (!Array.isArray(papers) || !papers.length) return;

        listEl.innerHTML = '';
        papers.forEach(p => _renderPaperItem(p, listEl));
        _showContainer(rootEl, listEl);
    }

    /**
     * Sanitize bio text into HTML using a small allowlist:
     *   <i>, <em>, <b>, <strong>, <a href>, <br>
     * Everything else is escaped to plain text. Tolerates the common
     * `<\i>` typo (invalid HTML) by rewriting it to `</i>`.
     *
     * Anchor tags are forced to target=_blank rel=noopener to avoid
     * window.opener leaks. Only http(s) and mailto schemes are kept.
     */
    function safeBioHtml(text) {
        if (!text) return '';
        const allowedTags = new Set(['I', 'EM', 'B', 'STRONG', 'A', 'BR']);
        const allowedAttrs = { A: new Set(['href']) };
        const allowedSchemes = /^(?:https?:|mailto:)/i;

        // Repair `<\i>` → `</i>` and similar `<\tag>` typos before parsing.
        const repaired = String(text).replace(/<\\([a-zA-Z]+)>/g, '</$1>');

        const parser = new DOMParser();
        const doc = parser.parseFromString(`<div>${repaired}</div>`, 'text/html');
        const root = doc.body.firstChild;

        function walk(node) {
            // Snapshot children first; walking may mutate the live list.
            const children = Array.from(node.children);
            children.forEach(walk);
            if (!allowedTags.has(node.tagName)) {
                // Replace the disallowed element with its text content.
                node.replaceWith(document.createTextNode(node.textContent));
                return;
            }
            const ok = allowedAttrs[node.tagName] || new Set();
            Array.from(node.attributes).forEach(a => {
                if (!ok.has(a.name.toLowerCase())) node.removeAttribute(a.name);
            });
            if (node.tagName === 'A') {
                const href = node.getAttribute('href') || '';
                if (!allowedSchemes.test(href)) {
                    // Reject unsafe URL schemes; collapse to text.
                    node.replaceWith(document.createTextNode(node.textContent));
                    return;
                }
                node.setAttribute('rel', 'noopener');
                node.setAttribute('target', '_blank');
            }
        }
        Array.from(root.children).forEach(walk);
        return root.innerHTML;
    }

    /**
     * Render the member-curated "Selected publications" list from the
     * roster YAML's `papers` field. Visually identical to renderRecentPapers.
     * Accepts the same per-entry shapes (string or dict).
     */
    function renderSelectedPublications(papers, rootEl, listEl) {
        if (!rootEl || !listEl) return;
        let items = [];
        if (Array.isArray(papers)) {
            items = papers;
        } else if (typeof papers === 'string' && papers.trim()) {
            items = papers.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        }
        if (!items.length) return;

        listEl.innerHTML = '';
        items.forEach(p => _renderPaperItem(p, listEl));
        _showContainer(rootEl, listEl);
    }

    // Public API
    return {
        createExternalLink,
        fetchYAML,
        formatNameFromSlug,
        imageCandidates,
        firstReachableImage,
        parseInterests,
        renderContactInfo,
        loadPartial,
        syncStrapHeight,
        initStrapSync,
        showProfileNotFound,
        renderRecentPapers,
        renderSelectedPublications,
        renderPaperList,
        formatTitle,
        safeBioHtml
    };
})();
