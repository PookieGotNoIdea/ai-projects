(() => {
  const STORAGE_KEY = 'ai_tutor_workspace_v1';
  const TAB_SESSION_KEY = 'ai_tutor_ctx_tab_v1';

  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const workspace = $('workspace');
  const chatScroll = $('chat-scroll');
  const chatLog = $('chat-log');
  const emptyState = $('empty-state');
  const statusBanner = $('status-banner');
  const fileInput = $('file-input');
  const questionInput = $('question-input');
  const sendBtn = $('send-btn');
  const charCount = $('char-count');
  const drawerBackdrop = $('drawer-backdrop');
  const settingsDialog = $('settings-dialog');
  const renameDialog = $('rename-dialog');
  const confirmDeleteDialog = $('confirm-delete-dialog');

  const state = loadState();
  let activeTab = loadSessionTab();
  let inspectedTurnIdx = null;
  let selectedSourceIdx = null;
  let previewDiagramId = null;
  let pendingRenameId = null;
  let pendingDeleteChatId = null;
  let isUploading = false;
  let suggestionReqSeq = 0;
  const suggestionsByTopic = Object.create(null);
  for (const d of state.docs) {
    if (Array.isArray(d.suggestions) && d.suggestions.length > 0) {
      suggestionsByTopic[d.topicId] = { status: 'ready', questions: d.suggestions };
    }
  }

  function loadSessionTab() {
    try {
      const t = sessionStorage.getItem(TAB_SESSION_KEY);
      if (t === 'overview' || t === 'sources' || t === 'diagrams') return t;
    } catch {
      // Ignore sessionStorage errors
    }
    return 'overview';
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const docs = Array.isArray(parsed.docs) ? parsed.docs : [];
        // Never keep empty draft conversations in persisted history
        const chats = Array.isArray(parsed.chats)
          ? parsed.chats.filter((c) => c && Array.isArray(c.messages) && c.messages.length > 0)
          : [];
        const activeChatId = chats.some((c) => c.id === parsed.activeChatId)
          ? parsed.activeChatId
          : null;
        return {
          docs,
          chats,
          activeChatId,
          activeTopicId: parsed.activeTopicId || null,
          autoContext: parsed.autoContext !== false,
        };
      }
    } catch {
      // Ignore corrupted localStorage
    }
    return { docs: [], chats: [], activeChatId: null, activeTopicId: null, autoContext: true };
  }

  function saveState() {
    try {
      const cleanChats = state.chats.filter((c) => c.messages && c.messages.length > 0);
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...state,
          chats: cleanChats,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  function esc(str) {
    return String(str).replace(/[&<>"]/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
    }[c]));
  }

  function highlightCode(code) {
    const escaped = esc(code);
    return escaped
      .replace(/(\/\/.*$|#.*$)/gm, '<span class="tok-cmt">$1</span>')
      .replace(/(&quot;[^&]*?&quot;|'[^']*?')/g, '<span class="tok-str">$1</span>')
      .replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>')
      .replace(
        /\b(const|let|var|function|return|if|else|for|while|def|class|import|from|async|await|try|except|raise|true|false|null|None|True|False)\b/g,
        '<span class="tok-kw">$1</span>'
      );
  }

  function renderInlineMarkdown(text) {
    let s = esc(text);
    const codeSpans = [];
    s = s.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeSpans.push(`<code>${code}</code>`) - 1;
      return `\u0000CODE${idx}\u0000`;
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => codeSpans[Number(i)]);
    return s;
  }

  function renderMarkdown(raw) {
    const text = String(raw || '').replace(/\r\n/g, '\n');
    const blocks = [];
    let last = 0;
    const fenceRe = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    let m;
    while ((m = fenceRe.exec(text)) !== null) {
      if (m.index > last) {
        blocks.push({ type: 'text', content: text.slice(last, m.index) });
      }
      blocks.push({ type: 'code', lang: m[1] || 'text', content: m[2].replace(/\n$/, '') });
      last = fenceRe.lastIndex;
    }
    if (last < text.length) {
      blocks.push({ type: 'text', content: text.slice(last) });
    }

    return blocks
      .map((blk) => {
        if (blk.type === 'code') {
          const id = 'cb_' + Math.random().toString(36).slice(2, 9);
          return `<div class="code-block">
            <div class="code-block-header">
              <span>${esc(blk.lang)}</span>
              <button class="copy-btn" type="button" data-copy-code="${id}">Copy</button>
            </div>
            <pre><code id="${id}">${highlightCode(blk.content)}</code></pre>
          </div>`;
        }
        const lines = blk.content.split('\n');
        let html = '';
        let inUl = false;
        let inOl = false;
        const closeLists = () => {
          if (inUl) { html += '</ul>'; inUl = false; }
          if (inOl) { html += '</ol>'; inOl = false; }
        };
        for (const line of lines) {
          const t = line.trim();
          if (!t) {
            closeLists();
            continue;
          }
          const h = t.match(/^(#{1,4})\s+(.*)$/);
          if (h) {
            closeLists();
            const lvl = h[1].length;
            html += `<h${lvl}>${renderInlineMarkdown(h[2])}</h${lvl}>`;
            continue;
          }
          const bq = t.match(/^>\s?(.*)$/);
          if (bq) {
            closeLists();
            html += `<blockquote>${renderInlineMarkdown(bq[1])}</blockquote>`;
            continue;
          }
          const ul = t.match(/^[-*•]\s+(.*)$/);
          if (ul) {
            if (inOl) { html += '</ol>'; inOl = false; }
            if (!inUl) { html += '<ul>'; inUl = true; }
            html += `<li>${renderInlineMarkdown(ul[1])}</li>`;
            continue;
          }
          const ol = t.match(/^\d+\.\s+(.*)$/);
          if (ol) {
            if (inUl) { html += '</ul>'; inUl = false; }
            if (!inOl) { html += '<ol>'; inOl = true; }
            html += `<li>${renderInlineMarkdown(ol[1])}</li>`;
            continue;
          }
          closeLists();
          html += `<p>${renderInlineMarkdown(t)}</p>`;
        }
        closeLists();
        return html;
      })
      .join('');
  }

  function showStatus(msg, type = 'info') {
    if (!msg) {
      statusBanner.className = 'status-banner hidden';
      statusBanner.textContent = '';
      return;
    }
    statusBanner.className = `status-banner ${type}`;
    statusBanner.textContent = msg;
  }

  function activeDoc() {
    return state.docs.find((d) => d.topicId === state.activeTopicId) || null;
  }

  function activeChat() {
    return state.chats.find((c) => c.id === state.activeChatId) || null;
  }

  function makeChatTitle(question) {
    const clean = String(question || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'Untitled Conversation';
    return clean.length > 40 ? clean.slice(0, 40) + '…' : clean;
  }

  function setContextTab(tabName) {
    activeTab = tabName;
    try {
      sessionStorage.setItem(TAB_SESSION_KEY, tabName);
    } catch {
      // Ignore sessionStorage errors
    }
    document.querySelectorAll('[data-ctx-tab]').forEach((btn) => {
      const isSelected = btn.getAttribute('data-ctx-tab') === tabName;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });
    ['overview', 'sources', 'diagrams'].forEach((name) => {
      const panel = $(`tab-panel-${name}`);
      if (panel) panel.classList.toggle('hidden', name !== tabName);
    });
  }

  function setComposerEnabled(enabled) {
    questionInput.disabled = !enabled;
    sendBtn.disabled = !enabled || !questionInput.value.trim();
    questionInput.placeholder = enabled
      ? 'Ask a question about this chapter...'
      : 'Upload a PDF first to ask a question...';
    document.querySelectorAll('.prompt-chip').forEach((btn) => {
      btn.disabled = !enabled;
    });
  }

  function renderSuggestions() {
    const area = $('suggestions-area');
    const statusEl = $('suggestions-status');
    const grid = $('starter-prompts');
    const doc = activeDoc();

    if (isUploading) {
      area.classList.remove('hidden');
      statusEl.className = 'suggestions-status';
      statusEl.textContent = 'Uploading and indexing PDF...';
      grid.innerHTML = '';
      return;
    }

    if (!doc) {
      area.classList.add('hidden');
      statusEl.className = 'suggestions-status hidden';
      statusEl.textContent = '';
      grid.innerHTML = '';
      return;
    }

    const entry = suggestionsByTopic[doc.topicId];
    if (!entry) {
      area.classList.add('hidden');
      grid.innerHTML = '';
      return;
    }

    if (entry.status === 'loading') {
      area.classList.remove('hidden');
      statusEl.className = 'suggestions-status';
      statusEl.textContent = 'Generating questions from this document...';
      grid.innerHTML = '<div class="prompt-skeleton"></div><div class="prompt-skeleton"></div><div class="prompt-skeleton"></div>';
      return;
    }

    if (entry.status === 'error') {
      area.classList.remove('hidden');
      statusEl.className = 'suggestions-status error';
      statusEl.textContent = entry.error || 'Could not generate suggested questions.';
      grid.innerHTML = '';
      return;
    }

    if (entry.status === 'ready' && entry.questions.length > 0) {
      area.classList.remove('hidden');
      statusEl.className = 'suggestions-status hidden';
      statusEl.textContent = '';
      grid.innerHTML = entry.questions
        .map((q) => `<button class="prompt-chip" type="button" data-prompt="${esc(q)}">${esc(q)}</button>`)
        .join('');
      return;
    }

    area.classList.add('hidden');
    grid.innerHTML = '';
  }

  async function loadSuggestionsForDoc(topicId) {
    if (!topicId) {
      renderSuggestions();
      return;
    }
    const existing = suggestionsByTopic[topicId];
    if (existing && existing.status === 'ready' && existing.questions.length > 0) {
      renderSuggestions();
      return;
    }

    const reqId = ++suggestionReqSeq;
    suggestionsByTopic[topicId] = { status: 'loading', questions: [] };
    renderSuggestions();

    try {
      const r = await fetch(`/suggestions/${encodeURIComponent(topicId)}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(typeof j.detail === 'string' ? j.detail : `Failed to load suggestions (${r.status})`);
      }
      const questions = Array.isArray(j.questions) ? j.questions : [];
      // Prevent stale async responses from overwriting a different active document
      if (reqId !== suggestionReqSeq || state.activeTopicId !== topicId || isUploading) {
        return;
      }
      suggestionsByTopic[topicId] = { status: 'ready', questions };
      const doc = state.docs.find((d) => d.topicId === topicId);
      if (doc) {
        doc.suggestions = questions;
        saveState();
      }
      renderSuggestions();
    } catch (err) {
      if (reqId !== suggestionReqSeq || state.activeTopicId !== topicId || isUploading) {
        return;
      }
      suggestionsByTopic[topicId] = {
        status: 'error',
        questions: [],
        error: err.message || 'Could not generate suggested questions.',
      };
      renderSuggestions();
    }
  }

  function renderSidebar() {
    $('doc-count').textContent = String(state.docs.length);
    const docList = $('doc-list');
    if (state.docs.length === 0) {
      docList.innerHTML = '<div class="nav-empty">No documents uploaded yet</div>';
    } else {
      docList.innerHTML = state.docs
        .map(
          (d) => `<div class="nav-item ${d.topicId === state.activeTopicId ? 'active' : ''}" role="button" tabindex="0" data-doc-id="${esc(d.topicId)}" aria-current="${d.topicId === state.activeTopicId ? 'true' : 'false'}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            <span class="nav-item-label">${esc(d.name)}</span>
            <span class="nav-item-meta">${d.chunks}c</span>
            <button class="nav-item-act danger" type="button" data-del-doc="${esc(d.topicId)}" aria-label="Remove document" title="Remove from library">×</button>
          </div>`
        )
        .join('');
    }

    $('chat-count').textContent = String(state.chats.length);
    const chatList = $('chat-list');
    if (state.chats.length === 0) {
      chatList.innerHTML = '<div class="nav-empty">No saved conversations yet</div>';
    } else {
      chatList.innerHTML = state.chats
        .map(
          (c) => `<div class="nav-item ${c.id === state.activeChatId ? 'active' : ''}" role="button" tabindex="0" data-chat-id="${esc(c.id)}" aria-current="${c.id === state.activeChatId ? 'true' : 'false'}">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span class="nav-item-label">${esc(c.title)}</span>
            <div class="nav-item-actions">
              <button class="nav-item-act" type="button" data-rename-chat="${esc(c.id)}" aria-label="Rename conversation" title="Rename">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
              </button>
              <button class="nav-item-act danger" type="button" data-del-chat="${esc(c.id)}" aria-label="Delete conversation" title="Delete">×</button>
            </div>
          </div>`
        )
        .join('');
    }
  }

  function renderHeaderAndDocContext() {
    const doc = activeDoc();
    const pill = $('active-doc-pill');
    const label = $('active-doc-label');
    if (doc) {
      pill.classList.add('ready');
      label.textContent = `${doc.name} · ${doc.pages}p · ${doc.chunks} chunks`;
      $('ctx-doc-status').textContent = 'Indexed';
      $('ctx-doc-name').textContent = doc.name;
      $('ctx-doc-pages').textContent = String(doc.pages);
      $('ctx-doc-chunks').textContent = String(doc.chunks);
      setComposerEnabled(true);
    } else {
      pill.classList.remove('ready');
      label.textContent = 'No document selected';
      $('ctx-doc-status').textContent = 'Idle';
      $('ctx-doc-name').textContent = 'No document loaded';
      $('ctx-doc-pages').textContent = '—';
      $('ctx-doc-chunks').textContent = '—';
      setComposerEnabled(false);
    }
  }

  function currentInspectedTurn() {
    const chat = activeChat();
    if (!chat || !chat.messages.length) return { msg: null, idx: null, question: null };
    let idx = inspectedTurnIdx;
    if (idx === null || !chat.messages[idx] || chat.messages[idx].role !== 'ai' || chat.messages[idx].pending || chat.messages[idx].error) {
      idx = -1;
      for (let i = chat.messages.length - 1; i >= 0; i--) {
        const m = chat.messages[i];
        if (m.role === 'ai' && !m.pending && !m.error) {
          idx = i;
          break;
        }
      }
    }
    if (idx < 0) return { msg: null, idx: null, question: null };
    const prevUser = idx > 0 && chat.messages[idx - 1].role === 'user' ? chat.messages[idx - 1].text : null;
    return { msg: chat.messages[idx], idx, question: prevUser };
  }

  function renderSourceDetail(turnInfo) {
    const box = $('ctx-source-detail');
    const msg = turnInfo.msg;
    if (!msg || !msg.sources || selectedSourceIdx === null || !msg.sources[selectedSourceIdx]) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    const s = msg.sources[selectedSourceIdx];
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="ctx-card-title">
        <span>Source Details</span>
        <button class="ctx-link-btn" type="button" data-jump-turn="${turnInfo.idx}">Jump to answer</button>
      </div>
      <div class="ctx-kv">
        <div class="ctx-stat">
          <div class="ctx-stat-label">Chunk ID</div>
          <div class="ctx-stat-val">${esc(s.chunk)}</div>
        </div>
        <div class="ctx-stat">
          <div class="ctx-stat-label">Relevance</div>
          <div class="ctx-stat-val" style="color:var(--purple-primary)">${s.score}</div>
        </div>
      </div>
      <div class="ctx-stat">
        <div class="ctx-stat-label">Page(s) in PDF</div>
        <div class="ctx-stat-val">Page ${esc((s.pages || []).join(', '))}</div>
      </div>
      ${turnInfo.question ? `<div class="setting-desc">Retrieved for: "${esc(turnInfo.question)}"</div>` : ''}
    `;
  }

  function latestCompletedTurn() {
    const chat = activeChat();
    if (!chat || !chat.messages.length) return { msg: null, idx: null, question: null };
    for (let i = chat.messages.length - 1; i >= 0; i--) {
      const m = chat.messages[i];
      if (m.role === 'ai' && !m.pending && !m.error) {
        const prevUser = i > 0 && chat.messages[i - 1].role === 'user' ? chat.messages[i - 1].text : null;
        return { msg: m, idx: i, question: prevUser };
      }
    }
    return { msg: null, idx: null, question: null };
  }

  function renderGallery() {
    const gallery = $('ctx-gallery');
    const items = gallery._items || [];
    const previewEl = $('ctx-diagram-preview');
    const chat = activeChat();
    const pinnedId = chat && chat.pinnedDiagram ? chat.pinnedDiagram.image.id : null;

    $('ctx-gallery-count').textContent = String(items.length);
    $('tab-badge-diagrams').textContent = String(items.length);

    if (!activeDoc()) {
      previewEl.classList.add('hidden');
      gallery.innerHTML = '<div class="nav-empty" style="padding:2px 0; grid-column: 1 / -1;">Upload a PDF to browse chapter diagrams.</div>';
      return;
    }

    if (!items.length) {
      previewEl.classList.add('hidden');
      gallery.innerHTML = '<div class="nav-empty" style="padding:2px 0; grid-column: 1 / -1;">No diagrams registered.</div>';
      return;
    }

    if (previewDiagramId) {
      const found = items.find((it) => it.id === previewDiagramId);
      if (found) {
        const isPinned = pinnedId === found.id;
        previewEl.classList.remove('hidden');
        previewEl.innerHTML = `
          <div class="ctx-card-title">
            <span>Diagram Preview</span>
            <div class="ctx-card-actions">
              ${chat ? `<button class="ctx-link-btn" type="button" data-pin-preview="${esc(found.id)}">${isPinned ? 'Unpin' : 'Pin to Overview'}</button>` : ''}
              <button id="close-preview-btn" class="ctx-link-btn" type="button">Close</button>
            </div>
          </div>
          <img class="ctx-preview-img" src="${esc(found.url)}" alt="${esc(found.title)}">
          <div style="font-size:13px;font-weight:600;color:var(--text-primary)">${esc(found.title)}</div>
          <div style="font-size:12px;color:var(--text-secondary)">${esc(found.description || '')}</div>
        `;
      } else {
        previewEl.classList.add('hidden');
      }
    } else {
      previewEl.classList.add('hidden');
    }

    // Always keep the complete collection of chapter diagrams independent of Relevant Diagram
    gallery.innerHTML = items
      .map(
        (it) => `<button class="ctx-gallery-item ${previewDiagramId === it.id ? 'active' : ''}" type="button" data-preview-img="${esc(it.id)}" title="${esc(it.description)}">
          <img src="${esc(it.url)}" alt="${esc(it.title)}">
          <span>${esc(it.title)}</span>
        </button>`
      )
      .join('');
  }

  function renderRelevantDiagram() {
    const chat = activeChat();
    const pinned = chat ? chat.pinnedDiagram : null;
    const latest = latestCompletedTurn();
    const diagramBox = $('ctx-diagram-box');
    const imgScore = $('ctx-img-score');
    const pinBtn = $('ctx-pin-btn');
    const pinLabel = $('ctx-pin-label');

    const activeMatch = pinned
      ? { image: pinned.image, question: pinned.question, score: pinned.score, isPinned: true }
      : latest.msg && latest.msg.image
        ? { image: latest.msg.image, question: latest.question, score: latest.msg.image.score, isPinned: false }
        : null;

    if (!activeMatch) {
      pinBtn.classList.add('hidden');
      pinBtn.classList.remove('pinned');
      pinBtn.setAttribute('aria-pressed', 'false');
      imgScore.textContent = latest.msg ? 'none' : '—';
      diagramBox.className = 'ctx-diagram-transition nav-empty';
      diagramBox.textContent = latest.msg
        ? 'No diagram matched the latest answer above the confidence threshold.'
        : 'Ask a question to see a matching diagram when relevant.';
      return;
    }

    pinBtn.classList.remove('hidden');
    pinBtn.classList.toggle('pinned', activeMatch.isPinned);
    pinBtn.setAttribute('aria-pressed', String(activeMatch.isPinned));
    pinBtn.title = activeMatch.isPinned ? 'Unpin diagram (resume following latest answer)' : 'Pin diagram';
    pinLabel.textContent = activeMatch.isPinned ? 'Pinned' : 'Pin';
    imgScore.textContent = activeMatch.score != null ? `score ${activeMatch.score}` : 'manual';

    diagramBox.className = 'ctx-diagram-transition';
    diagramBox.innerHTML = `
      <img class="ctx-diagram-thumb" src="${esc(activeMatch.image.url)}" alt="${esc(activeMatch.image.title)}">
      <div class="ctx-diagram-meta">
        <div class="ctx-diagram-title">${esc(activeMatch.image.title)}</div>
        ${activeMatch.question ? `<div class="ctx-diagram-question">For: "${esc(activeMatch.question)}"</div>` : ''}
      </div>
    `;
  }

  function renderTurnContext() {
    renderRelevantDiagram();

    const turnInfo = currentInspectedTurn();
    const aiMsg = turnInfo.msg;
    const sourcesList = $('ctx-sources-list');
    const topScore = $('ctx-top-score');
    const srcBadge = $('tab-badge-sources');

    if (!aiMsg) {
      topScore.textContent = '—';
      srcBadge.textContent = '0';
      sourcesList.innerHTML = '<div class="nav-empty" style="padding:2px 0">No references retrieved yet.</div>';
      renderSourceDetail(turnInfo);
      renderGallery();
      return;
    }

    const sources = aiMsg.sources || [];
    srcBadge.textContent = String(sources.length);
    topScore.textContent = aiMsg.topScore != null ? `top ${aiMsg.topScore}` : '—';
    if (sources.length > 0) {
      sourcesList.innerHTML = sources
        .map((s, sIdx) => {
          const pct = Math.max(0, Math.min(100, Math.round(s.score * 100)));
          const isSel = selectedSourceIdx === sIdx;
          return `<button class="ctx-source-item ${isSel ? 'active' : ''}" type="button" data-select-source="${sIdx}">
            <div class="ctx-source-top">
              <span>${esc(s.chunk)} · p. ${esc((s.pages || []).join(', '))}</span>
              <span style="color:var(--purple-primary)">${s.score}</span>
            </div>
            <div class="ctx-score-bar"><div class="ctx-score-fill" style="width:${pct}%"></div></div>
          </button>`;
        })
        .join('');
    } else {
      sourcesList.innerHTML = '<div class="nav-empty" style="padding:2px 0">No chapter sources used (out of scope or refused).</div>';
    }

    renderSourceDetail(turnInfo);
    renderGallery();
  }

  async function refreshChapterGallery(topicId) {
    const gallery = $('ctx-gallery');
    if (!topicId) {
      gallery._items = [];
      renderGallery();
      return;
    }
    try {
      const r = await fetch(`/images/${encodeURIComponent(topicId)}`);
      if (!r.ok) {
        if (r.status === 404) {
          showStatus('Saved document is no longer on the server. Please upload the PDF again.', 'error');
        }
        return;
      }
      gallery._items = await r.json();
      renderGallery();
    } catch {
      // Ignore network hiccup
    }
  }

  function renderChat() {
    const chat = activeChat();
    const msgs = chat ? chat.messages : [];
    if (msgs.length === 0) {
      emptyState.classList.remove('hidden');
      chatLog.innerHTML = '';
      renderTurnContext();
      return;
    }
    emptyState.classList.add('hidden');
    chatLog.innerHTML = msgs
      .map((m, idx) => {
        if (m.role === 'user') {
          return `<div class="msg msg-user"><div class="msg-bubble">${esc(m.text)}</div></div>`;
        }
        if (m.pending) {
          return `<div class="msg msg-ai"><div class="msg-ai-card"><div class="typing-dots">Searching chapter and generating grounded answer...</div></div></div>`;
        }
        if (m.error) {
          return `<div class="msg msg-ai"><div class="msg-error">${esc(m.error)}</div></div>`;
        }
        const imgHtml = m.image
          ? `<div class="msg-diagram">
              <img src="${esc(m.image.url)}" alt="${esc(m.image.title)}">
              <div class="msg-diagram-caption">
                <span>${esc(m.image.title)}</span>
                <span>score ${m.image.score}</span>
              </div>
            </div>`
          : '';
        const srcHtml =
          m.sources && m.sources.length
            ? `<div class="msg-sources">
                <span class="sources-label">Sources:</span>
                ${m.sources
                  .map(
                    (s, sIdx) => `<button class="source-pill" type="button" data-inspect-turn="${idx}" data-inspect-source="${sIdx}">
                      <span>${esc(s.chunk)}</span>
                      <span>p.${esc((s.pages || []).join(','))}</span>
                      <span>(${s.score})</span>
                    </button>`
                  )
                  .join('')}
              </div>`
            : '';
        return `<div class="msg msg-ai" data-turn-idx="${idx}">
          <div class="msg-ai-card">
            <div class="msg-ai-header">
              <span class="msg-ai-role">AI Tutor</span>
              <div class="msg-actions">
                <button class="copy-btn" type="button" data-copy-msg="${idx}">Copy</button>
              </div>
            </div>
            <div class="md-body">${renderMarkdown(m.text)}</div>
            ${imgHtml}
            ${srcHtml}
          </div>
        </div>`;
      })
      .join('');

    renderTurnContext();
    chatScroll.scrollTop = chatScroll.scrollHeight;
  }

  async function uploadPdf(file) {
    if (!file) return;
    isUploading = true;
    suggestionReqSeq++;
    setComposerEnabled(false);
    renderSuggestions();
    showStatus(`Uploading and indexing "${file.name}"... (this may take a moment)`, 'info');
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await fetch('/upload', { method: 'POST', body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(typeof j.detail === 'string' ? j.detail : `Upload failed (${r.status})`);
      }
      const doc = {
        topicId: j.topicId,
        name: file.name,
        pages: j.pages,
        chunks: j.chunks,
        uploadedAt: Date.now(),
        suggestions: null,
      };
      isUploading = false;
      state.docs.unshift(doc);
      state.activeTopicId = doc.topicId;
      // Do NOT create a conversation entry on upload; keep My Library independent
      saveState();
      renderSidebar();
      renderHeaderAndDocContext();
      await refreshChapterGallery(doc.topicId);
      showStatus(`Ready: ${doc.name} (${doc.pages} pages, ${doc.chunks} chunks)`, 'success');
      questionInput.focus();
      await loadSuggestionsForDoc(doc.topicId);
    } catch (err) {
      isUploading = false;
      // Do not retain suggestions from a previous PDF on indexing failure
      state.activeTopicId = null;
      renderSidebar();
      renderHeaderAndDocContext();
      renderSuggestions();
      showStatus(err.message || 'Upload failed', 'error');
    } finally {
      fileInput.value = '';
    }
  }

  async function sendQuestion(rawText) {
    const q = (rawText ?? questionInput.value).trim();
    const doc = activeDoc();
    if (!q || !doc) return;

    // Commit draft conversation only on first meaningful interaction
    let chat = activeChat();
    if (!chat) {
      chat = {
        id: 'chat_' + Date.now().toString(36),
        title: makeChatTitle(q),
        topicId: doc.topicId,
        messages: [],
        updatedAt: Date.now(),
      };
      state.chats.unshift(chat);
      state.activeChatId = chat.id;
    } else {
      chat.topicId = doc.topicId;
      if (chat.messages.length === 0) {
        chat.title = makeChatTitle(q);
      }
    }

    chat.messages.push({ role: 'user', text: q });
    const pendingMsg = { role: 'ai', pending: true };
    chat.messages.push(pendingMsg);
    chat.updatedAt = Date.now();
    inspectedTurnIdx = null;
    selectedSourceIdx = null;
    previewDiagramId = null;

    if (rawText === undefined) {
      questionInput.value = '';
      questionInput.style.height = 'auto';
      charCount.textContent = '0 / 500';
    }
    sendBtn.disabled = true;
    showStatus('');
    saveState();
    renderSidebar();
    renderChat();

    try {
      const r = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId: doc.topicId, question: q }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(typeof j.detail === 'string' ? j.detail : `Request failed (${r.status})`);
      }
      Object.assign(pendingMsg, {
        pending: false,
        text: j.answer,
        image: j.image || null,
        sources: Array.isArray(j.sources) ? j.sources : [],
        topScore: j.debug && typeof j.debug.top_score === 'number' ? j.debug.top_score : null,
      });
      if (state.autoContext && (pendingMsg.image || pendingMsg.sources.length)) {
        if (window.innerWidth > 1120) {
          app.classList.remove('context-collapsed');
        }
      }
    } catch (err) {
      Object.assign(pendingMsg, {
        pending: false,
        error: err.message || 'Failed to get an answer from the server.',
      });
    }
    saveState();
    renderChat();
    sendBtn.disabled = !questionInput.value.trim();
  }

  // Responsive drawer & panel toggles
  function syncBackdrop() {
    const mobile = window.innerWidth <= 780;
    const tablet = window.innerWidth <= 1120;
    const leftOpen = mobile && !app.classList.contains('sidebar-collapsed');
    const rightOpen = tablet && !app.classList.contains('context-collapsed');
    drawerBackdrop.classList.toggle('visible', leftOpen || rightOpen);
  }

  function applyInitialResponsiveState() {
    if (window.innerWidth <= 1120) {
      app.classList.add('context-collapsed');
    }
    if (window.innerWidth <= 780) {
      app.classList.add('sidebar-collapsed');
    }
    syncBackdrop();
  }

  $('sidebar-open-btn').onclick = () => {
    app.classList.toggle('sidebar-collapsed');
    if (window.innerWidth <= 780 && !app.classList.contains('sidebar-collapsed')) {
      app.classList.add('context-collapsed');
    }
    syncBackdrop();
  };

  $('sidebar-close-btn').onclick = () => {
    app.classList.add('sidebar-collapsed');
    syncBackdrop();
  };

  $('context-toggle-btn').onclick = () => {
    app.classList.toggle('context-collapsed');
    if (window.innerWidth <= 780 && !app.classList.contains('context-collapsed')) {
      app.classList.add('sidebar-collapsed');
    }
    syncBackdrop();
  };

  $('context-close-btn').onclick = () => {
    app.classList.add('context-collapsed');
    syncBackdrop();
  };

  drawerBackdrop.onclick = () => {
    if (window.innerWidth <= 780) app.classList.add('sidebar-collapsed');
    if (window.innerWidth <= 1120) app.classList.add('context-collapsed');
    syncBackdrop();
  };

  window.addEventListener('resize', syncBackdrop);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (window.innerWidth <= 780) app.classList.add('sidebar-collapsed');
      if (window.innerWidth <= 1120) app.classList.add('context-collapsed');
      syncBackdrop();
    }
  });

  // Context Panel Tabs
  document.querySelectorAll('[data-ctx-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setContextTab(btn.getAttribute('data-ctx-tab'));
    });
  });

  // Pin / Unpin Relevant Diagram in Overview
  $('ctx-pin-btn').onclick = () => {
    const chat = activeChat();
    if (!chat) return;
    if (chat.pinnedDiagram) {
      chat.pinnedDiagram = null;
    } else {
      const latest = latestCompletedTurn();
      if (latest.msg && latest.msg.image) {
        chat.pinnedDiagram = {
          image: latest.msg.image,
          question: latest.question,
          score: latest.msg.image.score,
        };
      }
    }
    saveState();
    renderTurnContext();
  };

  // Upload triggers & drag-drop
  const triggerUpload = () => fileInput.click();
  $('sidebar-upload-btn').onclick = triggerUpload;
  $('empty-upload-btn').onclick = triggerUpload;
  $('attach-btn').onclick = triggerUpload;

  fileInput.onchange = () => {
    if (fileInput.files && fileInput.files[0]) {
      uploadPdf(fileInput.files[0]);
    }
  };

  ['dragenter', 'dragover'].forEach((ev) => {
    workspace.addEventListener(ev, (e) => {
      e.preventDefault();
      workspace.classList.add('dragover');
    });
  });
  ['dragleave', 'drop'].forEach((ev) => {
    workspace.addEventListener(ev, (e) => {
      e.preventDefault();
      workspace.classList.remove('dragover');
    });
  });
  workspace.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) uploadPdf(f);
  });

  // Composer
  questionInput.addEventListener('input', () => {
    questionInput.style.height = 'auto';
    questionInput.style.height = Math.min(questionInput.scrollHeight, 150) + 'px';
    charCount.textContent = `${questionInput.value.length} / 500`;
    sendBtn.disabled = !activeDoc() || !questionInput.value.trim();
  });

  questionInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sendBtn.disabled) sendQuestion();
    }
  });

  sendBtn.onclick = () => sendQuestion();

  // Starter prompts
  $('starter-prompts').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-prompt]');
    if (btn && !btn.disabled) {
      sendQuestion(btn.getAttribute('data-prompt'));
    }
  });

  // New chat: opens empty draft without adding to Chat History
  $('new-chat-btn').onclick = () => {
    state.activeChatId = null;
    inspectedTurnIdx = null;
    selectedSourceIdx = null;
    previewDiagramId = null;
    saveState();
    renderSidebar();
    renderChat();
    if (window.innerWidth <= 780) {
      app.classList.add('sidebar-collapsed');
      syncBackdrop();
    }
    if (activeDoc()) questionInput.focus();
  };

  // Document selection & removal
  function selectDoc(topicId) {
    suggestionReqSeq++;
    state.activeTopicId = topicId;
    saveState();
    renderSidebar();
    renderHeaderAndDocContext();
    refreshChapterGallery(state.activeTopicId);
    showStatus('');
    loadSuggestionsForDoc(topicId);
  }

  $('doc-list').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del-doc]');
    if (del) {
      const id = del.getAttribute('data-del-doc');
      delete suggestionsByTopic[id];
      suggestionReqSeq++;
      state.docs = state.docs.filter((d) => d.topicId !== id);
      if (state.activeTopicId === id) {
        state.activeTopicId = state.docs[0] ? state.docs[0].topicId : null;
      }
      saveState();
      renderSidebar();
      renderHeaderAndDocContext();
      refreshChapterGallery(state.activeTopicId);
      if (state.activeTopicId) {
        loadSuggestionsForDoc(state.activeTopicId);
      } else {
        renderSuggestions();
      }
      return;
    }
    const item = e.target.closest('[data-doc-id]');
    if (item) selectDoc(item.getAttribute('data-doc-id'));
  });

  $('doc-list').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      const item = e.target.closest('[data-doc-id]');
      if (item) {
        e.preventDefault();
        selectDoc(item.getAttribute('data-doc-id'));
      }
    }
  });

  // Chat selection, rename, delete (with confirmation)
  function selectChat(id) {
    state.activeChatId = id;
    inspectedTurnIdx = null;
    selectedSourceIdx = null;
    previewDiagramId = null;
    const chat = activeChat();
    if (chat && chat.topicId && state.docs.some((d) => d.topicId === chat.topicId)) {
      state.activeTopicId = chat.topicId;
    }
    saveState();
    renderSidebar();
    renderHeaderAndDocContext();
    refreshChapterGallery(state.activeTopicId);
    renderChat();
    if (state.activeTopicId) {
      loadSuggestionsForDoc(state.activeTopicId);
    } else {
      renderSuggestions();
    }
    if (window.innerWidth <= 780) {
      app.classList.add('sidebar-collapsed');
      syncBackdrop();
    }
  }

  $('chat-list').addEventListener('click', (e) => {
    const ren = e.target.closest('[data-rename-chat]');
    if (ren) {
      const id = ren.getAttribute('data-rename-chat');
      const chat = state.chats.find((c) => c.id === id);
      if (chat) {
        pendingRenameId = id;
        $('rename-input').value = chat.title;
        renameDialog.showModal();
        $('rename-input').select();
      }
      return;
    }
    const del = e.target.closest('[data-del-chat]');
    if (del) {
      const id = del.getAttribute('data-del-chat');
      const chat = state.chats.find((c) => c.id === id);
      if (chat) {
        pendingDeleteChatId = id;
        $('confirm-delete-msg').textContent = `Delete "${chat.title}"? Your uploaded PDF in My Library will not be affected.`;
        confirmDeleteDialog.showModal();
      }
      return;
    }
    const item = e.target.closest('[data-chat-id]');
    if (item) selectChat(item.getAttribute('data-chat-id'));
  });

  $('chat-list').addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-chat-id]')) {
      e.preventDefault();
      selectChat(e.target.getAttribute('data-chat-id'));
    }
  });

  // Rename dialog handlers
  $('rename-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const newTitle = $('rename-input').value.trim();
    if (newTitle && pendingRenameId) {
      const chat = state.chats.find((c) => c.id === pendingRenameId);
      if (chat) {
        chat.title = newTitle;
        saveState();
        renderSidebar();
      }
    }
    pendingRenameId = null;
    renameDialog.close();
  });
  $('rename-cancel-btn').onclick = () => { pendingRenameId = null; renameDialog.close(); };
  $('rename-close-btn').onclick = () => { pendingRenameId = null; renameDialog.close(); };

  // Delete confirmation dialog handlers (never deletes uploaded PDFs)
  $('confirm-delete-ok-btn').onclick = () => {
    if (pendingDeleteChatId) {
      state.chats = state.chats.filter((c) => c.id !== pendingDeleteChatId);
      if (state.activeChatId === pendingDeleteChatId) {
        state.activeChatId = null;
        inspectedTurnIdx = null;
        selectedSourceIdx = null;
      }
      saveState();
      renderSidebar();
      renderChat();
    }
    pendingDeleteChatId = null;
    confirmDeleteDialog.close();
  };
  $('confirm-delete-cancel-btn').onclick = () => { pendingDeleteChatId = null; confirmDeleteDialog.close(); };
  $('confirm-delete-close-btn').onclick = () => { pendingDeleteChatId = null; confirmDeleteDialog.close(); };

  // Copy & inspect actions in chat log
  chatLog.addEventListener('click', async (e) => {
    const copyMsgBtn = e.target.closest('[data-copy-msg]');
    if (copyMsgBtn) {
      const idx = Number(copyMsgBtn.getAttribute('data-copy-msg'));
      const chat = activeChat();
      const msg = chat && chat.messages[idx];
      if (msg && msg.text) {
        await navigator.clipboard.writeText(msg.text).catch(() => {});
        copyMsgBtn.textContent = 'Copied';
        setTimeout(() => { copyMsgBtn.textContent = 'Copy'; }, 1500);
      }
      return;
    }
    const copyCodeBtn = e.target.closest('[data-copy-code]');
    if (copyCodeBtn) {
      const el = document.getElementById(copyCodeBtn.getAttribute('data-copy-code'));
      if (el) {
        await navigator.clipboard.writeText(el.textContent || '').catch(() => {});
        copyCodeBtn.textContent = 'Copied';
        setTimeout(() => { copyCodeBtn.textContent = 'Copy'; }, 1500);
      }
      return;
    }
    const inspectBtn = e.target.closest('[data-inspect-turn]');
    if (inspectBtn) {
      inspectedTurnIdx = Number(inspectBtn.getAttribute('data-inspect-turn'));
      selectedSourceIdx = Number(inspectBtn.getAttribute('data-inspect-source'));
      setContextTab('sources');
      app.classList.remove('context-collapsed');
      syncBackdrop();
      renderTurnContext();
    }
  });

  // Sources tab interactions
  $('ctx-sources-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-select-source]');
    if (!btn) return;
    selectedSourceIdx = Number(btn.getAttribute('data-select-source'));
    renderTurnContext();
  });

  $('ctx-source-detail').addEventListener('click', (e) => {
    const jump = e.target.closest('[data-jump-turn]');
    if (!jump) return;
    const idx = jump.getAttribute('data-jump-turn');
    const target = chatLog.querySelector(`[data-turn-idx="${idx}"] .msg-ai-card`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('flash');
      setTimeout(() => target.classList.remove('flash'), 1200);
    }
  });

  // Diagrams tab preview interactions
  $('ctx-gallery').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preview-img]');
    if (!btn) return;
    previewDiagramId = btn.getAttribute('data-preview-img');
    renderGallery();
  });

  $('ctx-diagram-preview').addEventListener('click', (e) => {
    if (e.target.closest('#close-preview-btn')) {
      previewDiagramId = null;
      renderGallery();
      return;
    }
    const pinBtn = e.target.closest('[data-pin-preview]');
    if (pinBtn) {
      const chat = activeChat();
      if (!chat) return;
      const id = pinBtn.getAttribute('data-pin-preview');
      if (chat.pinnedDiagram && chat.pinnedDiagram.image.id === id) {
        chat.pinnedDiagram = null;
      } else {
        const items = $('ctx-gallery')._items || [];
        const found = items.find((it) => it.id === id);
        if (found) {
          chat.pinnedDiagram = {
            image: found,
            question: 'Pinned from Chapter Diagrams',
            score: null,
          };
        }
      }
      saveState();
      renderTurnContext();
    }
  });

  // Settings modal
  $('settings-btn').onclick = () => {
    $('opt-auto-context').checked = state.autoContext;
    settingsDialog.showModal();
  };
  $('settings-close-btn').onclick = () => settingsDialog.close();
  settingsDialog.addEventListener('click', (e) => {
    if (e.target === settingsDialog) settingsDialog.close();
  });
  $('opt-auto-context').onchange = (e) => {
    state.autoContext = e.target.checked;
    saveState();
  };
  $('clear-history-btn').onclick = () => {
    state.docs = [];
    state.chats = [];
    state.activeChatId = null;
    state.activeTopicId = null;
    inspectedTurnIdx = null;
    selectedSourceIdx = null;
    previewDiagramId = null;
    saveState();
    renderSidebar();
    renderHeaderAndDocContext();
    refreshChapterGallery(null);
    renderChat();
    settingsDialog.close();
  };

  // Boot
  applyInitialResponsiveState();
  setContextTab(activeTab);
  renderSidebar();
  renderHeaderAndDocContext();
  renderChat();
  if (state.activeTopicId) {
    refreshChapterGallery(state.activeTopicId);
  }
})();
