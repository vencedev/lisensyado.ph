"use client";

export function buildEmbeddedLessonHtml(
  doc: Record<string, unknown>,
  subtitle = "Lisensyado · Embedded Lesson Preview",
): string {
  const title =
    typeof doc.title === "string" && doc.title.trim()
      ? doc.title.trim()
      : "Embedded Lesson Document";
  const blocks = Array.isArray(doc.blocks) ? doc.blocks : [];
  const questions = Array.isArray(doc.questions) ? doc.questions : [];
  const flashcards = Array.isArray(doc.flashcards) ? doc.flashcards : [];
  const warnings = Array.isArray(doc.warnings) ? doc.warnings : [];

  const formulaCount = blocks.filter(
    (b) => b && typeof b === "object" && (b as { type?: string }).type === "math",
  ).length;
  const theoryDiagramCount = blocks.filter(
    (b) =>
      b && typeof b === "object" && (b as { type?: string }).type === "diagram",
  ).length;
  const pastBoardCount = questions.filter((q) => {
    if (!q || typeof q !== "object") return false;
    const tags = (q as { tags?: unknown }).tags;
    return (
      Array.isArray(tags) &&
      tags.some((t) => typeof t === "string" && /past board/i.test(t))
    );
  }).length;
  const questionDiagramCount = questions.filter((q) => {
    if (!q || typeof q !== "object") return false;
    const diag = (q as { diagram?: unknown }).diagram;
    return typeof diag === "string" && diag.trim().length > 0;
  }).length;

  const escapedTitle = title
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  const escapedSubtitle = subtitle
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  const safeDataJson = JSON.stringify({
    title,
    blocks,
    questions,
    flashcards,
    warnings,
  }).replace(/<\//g, "<\\/");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle} — Lisensyado</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" />
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"></script>
  <script>
    tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          fontFamily: {
            sans: ['Inter', 'system-ui', 'sans-serif'],
            mono: ['JetBrains Mono', 'monospace'],
          }
        }
      }
    };
  </script>
  <style>
    html { scroll-behavior: smooth; }
    [id^="sec-"], #section-practice-problems, #section-flashcards, #section-qa-warnings { scroll-margin-top: 5.5rem; }
    .perspective-1000 { perspective: 1000px; }
    .transform-style-3d { transform-style: preserve-3d; transition: transform 0.55s cubic-bezier(0.23, 1, 0.32, 1); }
    .rotate-y-180 { transform: rotateY(180deg); }
    .backface-hidden { backface-visibility: hidden; -webkit-backface-visibility: hidden; }
    .svg-container svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
    .dark .svg-container svg line,
    .dark .svg-container svg path:not([fill^='#7f']):not([fill='#d9d9d9']),
    .dark .svg-container svg rect:not([fill^='#7f']):not([fill='#fff']),
    .dark .svg-container svg circle:not([fill='#fff']) { stroke: #e2e8f0; }
    .dark .svg-container svg text { fill: #f1f5f9; }
    .dark .svg-container svg marker path { fill: #e2e8f0; }
    .katex-display { overflow-x: auto; overflow-y: hidden; padding: 0.35rem 0; }
    .toc-scroll::-webkit-scrollbar { width: 5px; }
    .toc-scroll::-webkit-scrollbar-thumb { background-color: rgba(148, 163, 184, 0.4); border-radius: 9999px; }
  </style>
</head>
<body class="bg-[#f8fafc] text-slate-900 dark:bg-slate-950 dark:text-slate-100 font-sans antialiased min-h-screen transition-colors duration-200">
  <header class="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-2xs">
    <div class="max-w-7xl mx-auto px-4 sm:px-6">
      <div class="flex flex-wrap items-center justify-between gap-3 py-3">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <div class="w-9 h-9 rounded-xl bg-[#1e3a8a] text-white flex items-center justify-center font-extrabold text-lg shrink-0 shadow-sm">L</div>
          <div class="min-w-0">
            <span class="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a] dark:text-indigo-400">${escapedSubtitle}</span>
            <h1 class="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white truncate">${escapedTitle}</h1>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <div class="hidden xl:flex items-center gap-1.5 text-[11px] font-semibold">
            <span class="px-2.5 py-1 rounded-lg bg-indigo-50 text-[#1e3a8a] border border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800">${formulaCount} Formulas</span>
            <span class="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 border border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800">${theoryDiagramCount} Theory Diagrams</span>
            <span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">${questions.length} MCQs</span>
            <span class="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-800 border border-purple-200/80 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800">${flashcards.length} Flashcards</span>
            <span class="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">${warnings.length} QA Warnings</span>
          </div>
          ${questions.length > 0 ? '<button id="btn-header-reveal" type="button" class="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-slate-700 transition cursor-pointer">Reveal All Answers</button>' : ""}
          <button id="btn-theme-toggle" type="button" aria-label="Toggle dark mode" class="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition cursor-pointer shrink-0">
            <svg class="w-4 h-4 hidden dark:block" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><path d="M12 1v2m0 18v2M4.22 4.22l1.42 1.42m12.72 12.72l1.42 1.42M1 12h2m18 0h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>
            <svg class="w-4 h-4 block dark:hidden" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>
          </button>
        </div>
      </div>
    </div>
  </header>

  <div class="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
    <div class="lg:hidden mb-5">
      <details id="mobile-toc-details" class="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs overflow-hidden">
        <summary class="list-none flex items-center justify-between px-4 py-3.5 cursor-pointer select-none font-bold text-sm text-slate-900 dark:text-white">
          <span class="flex items-center gap-2">
            <span>Table of Contents</span>
            <span id="mobile-active-label" class="text-xs font-medium text-slate-500 dark:text-slate-400 truncate max-w-[180px]"></span>
          </span>
          <svg class="w-4 h-4 text-slate-500 transition-transform duration-200 group-open:rotate-180" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
        </summary>
        <div class="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <input type="search" data-toc-search placeholder="Filter sections..." class="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
          <nav id="mobile-toc-list" class="max-h-72 overflow-y-auto space-y-1"></nav>
        </div>
      </details>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
      <aside class="hidden lg:block lg:col-span-4 xl:col-span-3 sticky top-20">
        <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-2xs space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-xs font-extrabold uppercase tracking-wider text-slate-800 dark:text-slate-200">Table of Contents</h2>
            <span id="toc-count-badge" class="text-[11px] font-semibold text-slate-400"></span>
          </div>
          <input id="desktop-toc-search" type="search" data-toc-search placeholder="Jump to section..." class="w-full px-3 py-2 rounded-xl text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700" />
          <nav id="desktop-toc-list" class="toc-scroll max-h-[calc(100vh-14rem)] overflow-y-auto pr-1 space-y-1"></nav>
        </div>
      </aside>

      <main class="lg:col-span-8 xl:col-span-9 space-y-8 min-w-0">
        <section aria-label="Formulas and Theory">
          <div id="blocks-container" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-2xs space-y-4"></div>
        </section>

        ${questions.length > 0 ? `
        <section id="section-practice-problems" class="space-y-5">
          <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xs space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <span class="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a] dark:text-indigo-400">Part II &middot; Assessment</span>
                <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">Practice Problems (${questions.length})</h2>
                <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">Select an option to check your answer or toggle individual step-by-step solutions.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button id="btn-reveal-all" type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1e3a8a] hover:bg-blue-900 text-white shadow-2xs transition cursor-pointer">Reveal All Answers</button>
                <button id="btn-reset-quiz" type="button" class="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 transition cursor-pointer">Reset</button>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button type="button" data-qfilter="all" class="q-filter-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[#1e3a8a] text-white cursor-pointer">All (${questions.length})</button>
              <button type="button" data-qfilter="board" class="q-filter-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer">Past Board Exam (${pastBoardCount})</button>
              <button type="button" data-qfilter="diagrams" class="q-filter-btn px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer">With Diagrams (${questionDiagramCount})</button>
            </div>
          </div>
          <div id="questions-container" class="space-y-5"></div>
        </section>` : ""}

        ${flashcards.length > 0 ? `
        <section id="section-flashcards" class="space-y-5">
          <div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <span class="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a] dark:text-indigo-400">Part III &middot; Active Recall</span>
              <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">Flashcards (${flashcards.length})</h2>
            </div>
            <div class="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 self-start">
              <button id="btn-fc-deck-mode" type="button" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1e3a8a] text-white cursor-pointer">Interactive Flip Deck</button>
              <button id="btn-fc-grid-mode" type="button" class="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">All ${flashcards.length} Cards Grid</button>
            </div>
          </div>
          <div id="flashcards-deck-view" class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-8 shadow-2xs">
            <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-4">
              <span id="fc-counter" class="font-bold text-slate-700 dark:text-slate-200"></span>
              <span id="fc-id-badge" class="font-mono bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-md"></span>
            </div>
            <div id="fc-card-stage" class="perspective-1000 w-full max-w-2xl mx-auto cursor-pointer select-none" role="button" tabindex="0">
              <div id="fc-card-inner" class="transform-style-3d relative w-full min-h-[240px]">
                <div class="backface-hidden absolute inset-0 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-6 flex flex-col justify-between">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-[#1e3a8a] dark:text-indigo-400">Prompt</span>
                  <div id="fc-front-text" class="text-base sm:text-lg font-semibold text-center my-auto py-4"></div>
                  <span class="text-[11px] text-center text-slate-400">Click card or press Spacebar to flip</span>
                </div>
                <div class="backface-hidden rotate-y-180 absolute inset-0 rounded-2xl border-2 border-[#1e3a8a] dark:border-indigo-500 bg-indigo-50/70 dark:bg-slate-900 p-6 flex flex-col justify-between">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Formula / Answer</span>
                  <div id="fc-back-text" class="text-base sm:text-lg font-medium text-center my-auto py-4"></div>
                  <span class="text-[11px] text-center text-slate-400">Click card or press Spacebar to flip back</span>
                </div>
              </div>
            </div>
            <div class="flex flex-wrap items-center justify-center gap-2.5 mt-6">
              <button id="btn-fc-prev" type="button" class="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer">&larr; Previous</button>
              <button id="btn-fc-flip" type="button" class="px-5 py-2 rounded-xl text-xs font-semibold bg-[#1e3a8a] text-white cursor-pointer">Flip Card</button>
              <button id="btn-fc-next" type="button" class="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer">Next &rarr;</button>
              <button id="btn-fc-shuffle" type="button" class="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer">Shuffle</button>
            </div>
          </div>
          <div id="flashcards-grid-view" class="hidden grid grid-cols-1 md:grid-cols-2 gap-4"></div>
        </section>` : ""}

        ${warnings.length > 0 ? `
        <section id="section-qa-warnings">
          <details open class="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200 dark:border-amber-900/70 p-5 sm:p-7 shadow-2xs">
            <summary class="list-none flex items-center justify-between cursor-pointer select-none">
              <div>
                <span class="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">Curriculum &amp; Source Audit</span>
                <h2 class="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">QA Warnings (${warnings.length})</h2>
              </div>
              <span class="text-xs font-semibold px-3 py-1 rounded-xl bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200">Toggle List</span>
            </summary>
            <div id="warnings-container" class="space-y-3 mt-4 pt-4 border-t border-amber-100 dark:border-amber-900/50"></div>
          </details>
        </section>` : ""}
      </main>
    </div>
  </div>

  <script>
    const LESSON_DATA = ${safeDataJson};
    const state = {
      questionFilter: 'all',
      revealAllAnswers: false,
      revealedQuestions: {},
      userSelections: {},
      fcMode: 'deck',
      fcDeckOrder: (LESSON_DATA.flashcards || []).map((_, idx) => idx),
      fcIndex: 0,
      fcFlipped: false,
      tocSearch: '',
      activeSectionId: ''
    };
    function escapeHtml(str) {
      if (typeof str !== 'string') return '';
      return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
    }
    function renderMathIn(el) {
      if (!el || typeof renderMathInElement !== 'function') return;
      try {
        renderMathInElement(el, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\\\[', right: '\\\\]', display: true },
            { left: '\\\\(', right: '\\\\)', display: false },
            { left: '$', right: '$', display: false }
          ],
          throwOnError: false
        });
      } catch {}
    }
    function getTocItems() {
      const items = (LESSON_DATA.blocks || []).filter(b => b && b.type === 'heading').map((h, i) => ({
        id: h.id || ('sec-' + i),
        label: h.text || 'Section',
        level: h.level || 2
      }));
      if ((LESSON_DATA.questions || []).length > 0) items.push({ id: 'section-practice-problems', label: 'Practice Problems (' + LESSON_DATA.questions.length + ')', level: 2 });
      if ((LESSON_DATA.flashcards || []).length > 0) items.push({ id: 'section-flashcards', label: 'Flashcards (' + LESSON_DATA.flashcards.length + ')', level: 2 });
      if ((LESSON_DATA.warnings || []).length > 0) items.push({ id: 'section-qa-warnings', label: 'QA Warnings (' + LESSON_DATA.warnings.length + ')', level: 2 });
      return items;
    }
    function renderToc() {
      const query = state.tocSearch.trim().toLowerCase();
      const allItems = getTocItems();
      const filtered = query ? allItems.filter(item => item.label.toLowerCase().includes(query)) : allItems;
      const badge = document.getElementById('toc-count-badge');
      if (badge) badge.textContent = filtered.length + (filtered.length === 1 ? ' section' : ' sections');
      const build = (isMobile) => filtered.length === 0 ? '<p class="text-xs text-slate-400 px-2 py-3 text-center">No matching sections.</p>' : filtered.map(item => {
        const active = state.activeSectionId === item.id;
        const indentCls = item.level >= 3 ? 'pl-6 text-xs' : 'pl-3 text-xs font-bold';
        const activeCls = active ? 'bg-indigo-50 dark:bg-indigo-950/70 text-[#1e3a8a] dark:text-indigo-300 border-l-2 border-[#1e3a8a]' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 border-l-2 border-transparent';
        return '<a href="#' + escapeHtml(item.id) + '" data-toc-target="' + escapeHtml(item.id) + '" data-mobile-link="' + (isMobile ? '1' : '0') + '" class="toc-link block py-1.5 pr-2.5 rounded-r-lg transition ' + indentCls + ' ' + activeCls + '">' + escapeHtml(item.label) + '</a>';
      }).join('');
      const d = document.getElementById('desktop-toc-list'); if (d) d.innerHTML = build(false);
      const m = document.getElementById('mobile-toc-list'); if (m) m.innerHTML = build(true);
      document.querySelectorAll('.toc-link').forEach(link => {
        link.addEventListener('click', () => {
          state.activeSectionId = link.getAttribute('data-toc-target');
          renderToc();
          if (link.getAttribute('data-mobile-link') === '1') {
            const det = document.getElementById('mobile-toc-details');
            if (det) det.open = false;
          }
        });
      });
    }
    function renderBlocks() {
      const container = document.getElementById('blocks-container');
      container.innerHTML = (LESSON_DATA.blocks || []).map((block, idx) => {
        const bid = block.id || ('sec-' + idx);
        switch (block.type) {
          case 'heading': return block.level === 2 ? '<h2 id="' + escapeHtml(bid) + '" class="text-xl sm:text-2xl font-extrabold border-b border-slate-200 dark:border-slate-800 pb-2.5 pt-1">' + escapeHtml(block.text) + '</h2>' : '<h3 id="' + escapeHtml(bid) + '" class="text-base sm:text-lg font-bold text-[#1e3a8a] dark:text-indigo-400 pt-6">' + escapeHtml(block.text) + '</h3>';
          case 'paragraph': return '<p class="text-sm sm:text-base font-medium text-slate-700 dark:text-slate-300 pt-1">' + escapeHtml(block.text) + '</p>';
          case 'list': { const tag = block.ordered ? 'ol' : 'ul'; const cls = block.ordered ? 'list-decimal' : 'list-disc'; return '<' + tag + ' class="' + cls + ' pl-6 space-y-1.5 text-sm sm:text-base text-slate-700 dark:text-slate-300">' + (block.items || []).map(i => '<li>' + escapeHtml(i) + '</li>').join('') + '</' + tag + '>'; }
          case 'table': return '<div class="overflow-x-auto"><table class="w-full text-xs sm:text-sm border-collapse"><thead><tr>' + (block.headers || []).map(h => '<th class="border-b border-slate-200 dark:border-slate-700 px-3 py-2 text-left font-bold">' + escapeHtml(h) + '</th>').join('') + '</tr></thead><tbody>' + (block.rows || []).map(r => '<tr>' + (r || []).map(c => '<td class="border-b border-slate-100 dark:border-slate-800 px-3 py-2">' + escapeHtml(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
          case 'math': return '<div class="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/90 dark:border-slate-700/80 px-4 py-3.5 my-2"><div class="katex-explicit text-center overflow-x-auto" data-latex="' + escapeHtml(block.latex) + '">\\\\[' + block.latex + '\\\\]</div></div>';
          case 'diagram': return '<figure class="my-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-4 sm:p-6 text-center"><div class="svg-container" role="img" aria-label="' + escapeHtml(block.alt || '') + '">' + (block.svg || '') + '</div>' + (block.caption ? '<figcaption class="mt-3 text-xs font-semibold text-slate-500">' + escapeHtml(block.caption) + '</figcaption>' : '') + '</figure>';
          case 'callout': return '<div class="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-sm">' + escapeHtml(block.text) + '</div>';
          case 'code': return '<pre class="rounded-xl bg-slate-900 text-slate-100 p-4 text-xs overflow-x-auto font-mono"><code>' + escapeHtml(block.text) + '</code></pre>';
          case 'image': return '<figure class="my-3 text-center"><img src="' + escapeHtml(block.url) + '" alt="' + escapeHtml(block.alt || '') + '" class="mx-auto rounded-xl max-h-96" />' + (block.caption ? '<figcaption class="mt-2 text-xs text-slate-500">' + escapeHtml(block.caption) + '</figcaption>' : '') + '</figure>';
          case 'columns': return '<div class="grid gap-4 sm:grid-cols-2">' + (block.columns || []).map(c => '<div class="rounded-xl border border-slate-200 dark:border-slate-700 p-4 text-sm">' + escapeHtml(c) + '</div>').join('') + '</div>';
          default: return '';
        }
      }).join('');
      if (typeof katex !== 'undefined' && typeof katex.render === 'function') {
        container.querySelectorAll('.katex-explicit').forEach(el => {
          try { katex.render(el.getAttribute('data-latex') || '', el, { displayMode: true, throwOnError: false }); } catch {}
        });
      }
      renderMathIn(container);
    }
    function syncRevealAllButtons() {
      const label = state.revealAllAnswers ? 'Hide All Answers' : 'Reveal All Answers';
      const b1 = document.getElementById('btn-reveal-all'); if (b1) b1.textContent = label;
      const b2 = document.getElementById('btn-header-reveal'); if (b2) b2.textContent = label;
    }
    function renderQuestions() {
      const container = document.getElementById('questions-container');
      if (!container) return;
      let questions = (LESSON_DATA.questions || []).map((q, idx) => ({ ...q, originalIndex: idx + 1 }));
      if (state.questionFilter === 'board') questions = questions.filter(q => q.tags && q.tags.some(t => /past board/i.test(t)));
      else if (state.questionFilter === 'diagrams') questions = questions.filter(q => typeof q.diagram === 'string' && q.diagram.trim().length > 0);
      container.innerHTML = questions.map(q => {
        const isPastBoard = q.tags && q.tags.some(t => /past board/i.test(t));
        const selectedChoice = state.userSelections[q.id] || null;
        const showAnswer = state.revealAllAnswers || Boolean(state.revealedQuestions[q.id]) || selectedChoice !== null;
        const hasDiagram = typeof q.diagram === 'string' && q.diagram.trim().length > 0;
        const tagsHtml = (q.tags || []).map(tag => '<span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-amber-100 text-amber-900 border-amber-300">' + escapeHtml(tag) + '</span>').join('');
        const choicesHtml = (q.choices || []).map(choice => {
          const isCorrect = choice.trim() === (q.answerKey || '').trim();
          const isSelected = selectedChoice === choice;
          let btnClass = 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60';
          let badge = '';
          if (showAnswer) {
            if (isCorrect) { btnClass = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60 ring-1 ring-emerald-500'; badge = '<span class="ml-auto text-xs font-bold text-emerald-600">✓ Correct</span>'; }
            else if (isSelected) { btnClass = 'border-rose-500 bg-rose-50 dark:bg-rose-950/60 ring-1 ring-rose-500'; badge = '<span class="ml-auto text-xs font-bold text-rose-600">✕ Incorrect</span>'; }
          }
          return '<button type="button" data-qid="' + escapeHtml(q.id) + '" data-choice="' + escapeHtml(choice) + '" class="choice-btn w-full text-left px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center gap-3 cursor-pointer ' + btnClass + '"><span class="flex-1">' + escapeHtml(choice) + '</span>' + badge + '</button>';
        }).join('');
        return '<article class="bg-white dark:bg-slate-900 rounded-2xl border ' + (isPastBoard ? 'border-amber-300' : 'border-slate-200 dark:border-slate-800') + ' p-5 sm:p-7 shadow-2xs space-y-4"><div class="flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap items-center gap-2"><span class="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-[#1e3a8a] text-white">#' + q.originalIndex + ' &middot; ' + escapeHtml(q.id) + '</span>' + tagsHtml + '</div><button type="button" data-toggle-sol="' + escapeHtml(q.id) + '" class="toggle-sol-btn px-3 py-1 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 cursor-pointer">' + (showAnswer ? 'Hide Solution' : 'Show Solution') + '</button></div><div class="text-sm sm:text-base font-medium">' + escapeHtml(q.prompt) + '</div>' + (hasDiagram ? '<div class="my-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4"><div class="svg-container">' + q.diagram + '</div></div>' : '') + '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">' + choicesHtml + '</div>' + (showAnswer ? '<div class="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-4"><div class="text-xs font-bold uppercase text-emerald-700">Answer Key: ' + escapeHtml(q.answerKey) + '</div><p class="text-xs sm:text-sm pt-1">' + escapeHtml(q.explanation) + '</p></div>' : '') + '</article>';
      }).join('');
      container.querySelectorAll('.choice-btn').forEach(btn => btn.addEventListener('click', () => { state.userSelections[btn.getAttribute('data-qid')] = btn.getAttribute('data-choice'); renderQuestions(); }));
      container.querySelectorAll('.toggle-sol-btn').forEach(btn => btn.addEventListener('click', () => { const qid = btn.getAttribute('data-toggle-sol'); state.revealedQuestions[qid] = !state.revealedQuestions[qid]; renderQuestions(); }));
      renderMathIn(container);
    }
    function renderFlashcards() {
      const cards = LESSON_DATA.flashcards || [];
      if (cards.length === 0) return;
      const deckView = document.getElementById('flashcards-deck-view');
      const gridView = document.getElementById('flashcards-grid-view');
      if (state.fcIndex >= cards.length) state.fcIndex = 0;
      if (state.fcIndex < 0) state.fcIndex = cards.length - 1;
      if (state.fcMode === 'deck') {
        deckView.classList.remove('hidden'); gridView.classList.add('hidden');
        const c = cards[state.fcDeckOrder[state.fcIndex]];
        document.getElementById('fc-counter').textContent = (state.fcIndex + 1) + ' / ' + cards.length;
        document.getElementById('fc-id-badge').textContent = c.id || '';
        document.getElementById('fc-front-text').textContent = c.front || '';
        document.getElementById('fc-back-text').textContent = c.back || '';
        document.getElementById('fc-card-inner').classList.toggle('rotate-y-180', state.fcFlipped);
        renderMathIn(deckView);
      } else {
        deckView.classList.add('hidden'); gridView.classList.remove('hidden');
        gridView.innerHTML = cards.map((card, i) => '<div class="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3"><div class="flex justify-between text-[11px] text-slate-400"><span class="font-bold text-[#1e3a8a]">CARD #' + (i + 1) + '</span><span class="font-mono">' + escapeHtml(card.id || '') + '</span></div><p class="text-sm font-semibold">' + escapeHtml(card.front || '') + '</p><p class="text-xs sm:text-sm text-emerald-700 pt-2 border-t border-slate-100">' + escapeHtml(card.back || '') + '</p></div>').join('');
        renderMathIn(gridView);
      }
    }
    function renderWarnings() {
      const container = document.getElementById('warnings-container');
      if (!container) return;
      container.innerHTML = (LESSON_DATA.warnings || []).map((w, i) => '<div class="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200 p-4 flex items-start gap-3"><span class="shrink-0 w-6 h-6 rounded-full bg-amber-200 text-amber-900 text-xs font-bold flex items-center justify-center">' + (i + 1) + '</span><p class="text-xs sm:text-sm">' + escapeHtml(w) + '</p></div>').join('');
      renderMathIn(container);
    }
    window.addEventListener('DOMContentLoaded', () => {
      document.getElementById('btn-theme-toggle').addEventListener('click', () => document.documentElement.classList.toggle('dark'));
      document.querySelectorAll('[data-toc-search]').forEach(input => input.addEventListener('input', (e) => { state.tocSearch = e.target.value; renderToc(); }));
      document.querySelectorAll('.q-filter-btn').forEach(btn => btn.addEventListener('click', () => { state.questionFilter = btn.getAttribute('data-qfilter'); renderQuestions(); }));
      const toggleAll = () => { state.revealAllAnswers = !state.revealAllAnswers; syncRevealAllButtons(); renderQuestions(); };
      const b1 = document.getElementById('btn-reveal-all'); if (b1) b1.addEventListener('click', toggleAll);
      const b2 = document.getElementById('btn-header-reveal'); if (b2) b2.addEventListener('click', toggleAll);
      const br = document.getElementById('btn-reset-quiz'); if (br) br.addEventListener('click', () => { state.userSelections = {}; state.revealedQuestions = {}; state.revealAllAnswers = false; syncRevealAllButtons(); renderQuestions(); });
      const flip = () => { state.fcFlipped = !state.fcFlipped; renderFlashcards(); };
      const st = document.getElementById('fc-card-stage'); if (st) st.addEventListener('click', flip);
      const bf = document.getElementById('btn-fc-flip'); if (bf) bf.addEventListener('click', flip);
      const bp = document.getElementById('btn-fc-prev'); if (bp) bp.addEventListener('click', () => { state.fcIndex -= 1; state.fcFlipped = false; renderFlashcards(); });
      const bn = document.getElementById('btn-fc-next'); if (bn) bn.addEventListener('click', () => { state.fcIndex += 1; state.fcFlipped = false; renderFlashcards(); });
      const bs = document.getElementById('btn-fc-shuffle'); if (bs) bs.addEventListener('click', () => { const a = [...state.fcDeckOrder]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } state.fcDeckOrder = a; state.fcIndex = 0; state.fcFlipped = false; renderFlashcards(); });
      const bd = document.getElementById('btn-fc-deck-mode'); if (bd) bd.addEventListener('click', () => { state.fcMode = 'deck'; renderFlashcards(); });
      const bg = document.getElementById('btn-fc-grid-mode'); if (bg) bg.addEventListener('click', () => { state.fcMode = 'grid'; renderFlashcards(); });
      const boot = () => { renderToc(); renderBlocks(); renderQuestions(); renderFlashcards(); renderWarnings(); };
      if (typeof renderMathInElement === 'function' && typeof katex !== 'undefined') boot();
      else window.addEventListener('load', boot);
    });
  </script>
</body>
</html>`;
}
