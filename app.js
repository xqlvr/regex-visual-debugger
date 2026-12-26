/* ==========================================================================
   Regex Visual Debugger — Tokenizer, SVG Railroad Builder & Match Telemetry
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEY = 'rvd_workspace_v1';
  const THEME_KEY = 'rvd_theme_v1';
  const SOUND_KEY = 'rvd_sound_v1';

  const PATTERN_LIBRARY = [
    {
      id: 'semantic-log',
      name: 'Structured Server Log Line',
      pattern: '^(?<timestamp>\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z)\\s+\\[(?<level>INFO|WARN|ERROR)\\]\\s+(?<service>[a-z-]+):\\s+(?<msg>.+)$',
      flags: 'gm',
      replace: '[$<level>] $<service> -> $<msg>',
      testText: [
        '2026-12-26T08:14:22Z [INFO] auth-gateway: Token issued for tenant_92',
        '2026-12-26T08:15:01Z [WARN] billing-worker: Retry 2/5 on invoice #4491',
        '2026-12-26T08:16:40Z [ERROR] payment-router: Upstream timeout after 3000ms'
      ].join('\n')
    },
    {
      id: 'semver',
      name: 'Semantic Versioning (SemVer 2.0)',
      pattern: 'v?(?<major>0|[1-9]\\d*)\\.(?<minor>0|[1-9]\\d*)\\.(?<patch>0|[1-9]\\d*)(?:-(?<prerelease>[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*))?',
      flags: 'gm',
      replace: 'Major=$<major> Minor=$<minor> Patch=$<patch>',
      testText: 'v2.4.18\n1.0.0-alpha.1\n14.22.0-rc.3\n0.9.4'
    },
    {
      id: 'email-extract',
      name: 'Email Address & Domain Extractor',
      pattern: '(?<local>[a-zA-Z0-9._%+-]+)@(?<domain>[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
      flags: 'g',
      replace: '$<local> [at] $<domain>',
      testText: 'Contact support@acme-labs.io, nadia.putri@studio.id, or ops+alerts@cloud.dev for escalation.'
    },
    {
      id: 'url-parser',
      name: 'HTTP/HTTPS URL Breakdown',
      pattern: '(?<protocol>https?):\\/\\/(?<host>[\\w.-]+)(?::(?<port>\\d+))?(?<path>\\/[^\\s?#]*)?',
      flags: 'g',
      replace: '$<protocol> -> $<host>',
      testText: 'https://api.example.com:8443/v2/webhooks\nhttp://localhost:3000/health\nhttps://docs.studio.dev/guides'
    }
  ];

  const Sound = {
    ctx: null,
    enabled: true,
    init() {
      try {
        const s = localStorage.getItem(SOUND_KEY);
        if (s !== null) this.enabled = s === 'true';
      } catch (_) {}
      this.sync();
    },
    play(kind) {
      if (!this.enabled) return;
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      if (kind === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(190, now);
        gain.gain.setValueAtTime(0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.13);
      } else {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(kind === 'ok' ? 620 : 480, now);
        gain.gain.setValueAtTime(0.045, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.065);
      }
    },
    toggle() {
      this.enabled = !this.enabled;
      try { localStorage.setItem(SOUND_KEY, String(this.enabled)); } catch (_) {}
      this.sync();
      if (this.enabled) this.play('click');
    },
    sync() {
      const btn = document.getElementById('btn-sound');
      const icon = document.getElementById('sound-icon');
      if (btn) btn.setAttribute('aria-pressed', String(this.enabled));
      if (icon) icon.setAttribute('data-lucide', this.enabled ? 'volume-2' : 'volume-x');
      refreshIcons();
    }
  };

  const state = {
    pattern: PATTERN_LIBRARY[0].pattern,
    flags: new Set(['g', 'm']),
    testText: PATTERN_LIBRARY[0].testText,
    replaceText: PATTERN_LIBRARY[0].replace,
    matches: [],
    tableView: false
  };

  let matchChart = null;
  let debounceTimer = null;

  const els = {
    regexInput: document.getElementById('regex-input'),
    testInput: document.getElementById('test-input'),
    replaceInput: document.getElementById('replace-input'),
    replacePreview: document.getElementById('replace-preview'),
    highlightedOutput: document.getElementById('highlighted-output'),
    matchesContainer: document.getElementById('matches-container'),
    tokenList: document.getElementById('token-list'),
    railroadSvg: document.getElementById('railroad-svg'),
    matchBadge: document.getElementById('match-badge'),
    riskBadge: document.getElementById('risk-badge'),
    execTime: document.getElementById('exec-time'),
    errorBanner: document.getElementById('regex-error-banner'),
    groupCountStat: document.getElementById('group-count-stat'),
    tokenCountStat: document.getElementById('token-count-stat'),
    chartWrap: document.getElementById('chart-wrap'),
    chartTable: document.getElementById('chart-table'),
    btnToggleTable: document.getElementById('btn-toggle-table'),
    paletteModal: document.getElementById('palette-modal'),
    paletteSearch: document.getElementById('palette-search'),
    paletteList: document.getElementById('palette-list'),
    confirmModal: document.getElementById('confirm-modal'),
    toastBox: document.getElementById('toast-box')
  };

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function showToast(msg) {
    const d = document.createElement('div');
    d.className = 'toast-msg';
    d.textContent = msg;
    els.toastBox.appendChild(d);
    setTimeout(() => d.remove(), 2600);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* ---------- Theme ---------- */
  function getEffectiveTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function applyTheme(theme) {
    if (theme === 'dark' || theme === 'light') {
      document.documentElement.setAttribute('data-theme', theme);
      try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    const eff = getEffectiveTheme();
    document.getElementById('btn-theme').setAttribute('aria-pressed', String(eff === 'dark'));
    document.getElementById('theme-icon').setAttribute('data-lucide', eff === 'dark' ? 'sun' : 'moon');
    refreshIcons();
    renderRailroad(tokenizeRegex(state.pattern));
    renderChart();
  }

  /* ---------- Regex Tokenizer & Complexity Heuristic ---------- */
  function tokenizeRegex(pattern) {
    const tokens = [];
    let i = 0;
    while (i < pattern.length) {
      const ch = pattern[i];
      if (ch === '\\' && i + 1 < pattern.length) {
        const seq = pattern.slice(i, i + 2);
        const map = {
          '\\d': 'Digit (0-9)',
          '\\D': 'Non-digit',
          '\\w': 'Word char (A-Z, a-z, 0-9, _)',
          '\\W': 'Non-word char',
          '\\s': 'Whitespace',
          '\\S': 'Non-whitespace',
          '\\b': 'Word boundary',
          '\\B': 'Non-word boundary'
        };
        tokens.push({ raw: seq, kind: 'Escape', desc: map[seq] || `Escaped literal "${pattern[i + 1]}"` });
        i += 2;
      } else if (ch === '[') {
        let j = i + 1;
        if (pattern[j] === '^') j++;
        while (j < pattern.length && pattern[j] !== ']') {
          if (pattern[j] === '\\' && j + 1 < pattern.length) j += 2;
          else j++;
        }
        const raw = pattern.slice(i, Math.min(j + 1, pattern.length));
        const neg = raw.startsWith('[^');
        tokens.push({ raw, kind: 'Char Class', desc: `${neg ? 'Negated character' : 'Character'} set ${raw}` });
        i = j + 1;
      } else if (ch === '(') {
        if (pattern.slice(i, i + 3) === '(?:') {
          tokens.push({ raw: '(?:', kind: 'Group', desc: 'Start non-capturing group' });
          i += 3;
        } else if (pattern.slice(i, i + 3) === '(?<') {
          const close = pattern.indexOf('>', i + 3);
          const gName = close > -1 ? pattern.slice(i + 3, close) : 'named';
          tokens.push({ raw: pattern.slice(i, close > -1 ? close + 1 : i + 3), kind: 'Named Group', desc: `Start named capture group "${gName}"` });
          i = close > -1 ? close + 1 : i + 3;
        } else if (pattern.slice(i, i + 3) === '(?=') {
          tokens.push({ raw: '(?=', kind: 'Lookahead', desc: 'Positive lookahead assertion' });
          i += 3;
        } else if (pattern.slice(i, i + 3) === '(?!') {
          tokens.push({ raw: '(?!', kind: 'Lookahead', desc: 'Negative lookahead assertion' });
          i += 3;
        } else {
          tokens.push({ raw: '(', kind: 'Group', desc: 'Start capturing group' });
          i++;
        }
      } else if (ch === ')') {
        tokens.push({ raw: ')', kind: 'Group End', desc: 'Close group' });
        i++;
      } else if (ch === '^' || ch === '$') {
        tokens.push({ raw: ch, kind: 'Anchor', desc: ch === '^' ? 'Start of string / line' : 'End of string / line' });
        i++;
      } else if (ch === '|' ) {
        tokens.push({ raw: '|', kind: 'Alternation', desc: 'Boolean OR branch' });
        i++;
      } else if (ch === '*' || ch === '+' || ch === '?') {
        const lazy = pattern[i + 1] === '?';
        const raw = lazy ? ch + '?' : ch;
        const labels = { '*': '0 or more times', '+': '1 or more times', '?': '0 or 1 time (optional)' };
        tokens.push({ raw, kind: 'Quantifier', desc: `${labels[ch]}${lazy ? ' (lazy)' : ' (greedy)'}` });
        i += lazy ? 2 : 1;
      } else if (ch === '{') {
        const end = pattern.indexOf('}', i);
        if (end > -1 && /^\{\d+(,\d*)?\}$/.test(pattern.slice(i, end + 1))) {
          const raw = pattern.slice(i, end + 1);
          tokens.push({ raw, kind: 'Quantifier', desc: `Repeat ${raw.slice(1, -1)} times` });
          i = end + 1;
        } else {
          tokens.push({ raw: ch, kind: 'Literal', desc: `Literal "${ch}"` });
          i++;
        }
      } else if (ch === '.') {
        tokens.push({ raw: '.', kind: 'Wildcard', desc: 'Any character (except newline unless /s)' });
        i++;
      } else {
        let j = i + 1;
        while (j < pattern.length && !'\\[]()^$|*+?{}.'.includes(pattern[j])) j++;
        const raw = pattern.slice(i, j);
        tokens.push({ raw, kind: 'Literal', desc: `Literal sequence "${raw}"` });
        i = j;
      }
    }
    return tokens;
  }

  function assessBacktrackingRisk(pattern) {
    if (/(\([^)]*[+*][^)]*\)[+*])/.test(pattern)) return { level: 'High (Nested Quantifiers)', cls: 'pill-bad' };
    if (/([+*]|\{\d+,\}).*([+*]|\{\d+,\})/.test(pattern)) return { level: 'Complexity: Medium', cls: 'pill-warn' };
    return { level: 'Complexity: Low', cls: 'pill-safe' };
  }

  /* ---------- SVG Railroad Diagram Renderer ---------- */
  function renderRailroad(tokens) {
    const svg = els.railroadSvg;
    svg.innerHTML = '';

    const nodes = tokens.filter((t) => t.kind !== 'Group End').slice(0, 26);
    if (nodes.length === 0) {
      svg.setAttribute('width', '260');
      svg.setAttribute('height', '64');
      svg.innerHTML = '<text x="16" y="36" fill="currentColor" font-size="12" font-family="Fira Code, monospace">Enter a pattern to draw its railroad flow</text>';
      return;
    }

    const styles = getComputedStyle(document.documentElement);
    const surface = styles.getPropertyValue('--surface').trim() || '#ffffff';
    const textCol = styles.getPropertyValue('--text').trim() || '#111111';
    const accentCol = styles.getPropertyValue('--accent').trim() || '#c2410c';
    const borderCol = styles.getPropertyValue('--border-strong').trim() || '#c7bba6';

    let x = 28;
    const y = 38;
    const height = 82;
    const parts = [];

    // Start cap
    parts.push(`<circle cx="14" cy="${y}" r="5" fill="${accentCol}" />`);

    nodes.forEach((tok) => {
      const label = tok.raw.length > 14 ? tok.raw.slice(0, 13) + '…' : tok.raw;
      const boxW = Math.max(46, label.length * 8.2 + 20);
      const isQuant = tok.kind === 'Quantifier';
      const fill = isQuant ? accentCol : surface;
      const stroke = tok.kind === 'Named Group' || tok.kind === 'Group' ? accentCol : borderCol;
      const fg = isQuant ? '#ffffff' : textCol;

      parts.push(`<line x1="${x - 14}" y1="${y}" x2="${x}" y2="${y}" stroke="${borderCol}" stroke-width="2" />`);
      parts.push(`<rect x="${x}" y="${y - 16}" width="${boxW}" height="32" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="1.5" />`);
      parts.push(`<text x="${x + boxW / 2}" y="${y + 4}" text-anchor="middle" fill="${fg}" font-family="Fira Code, monospace" font-size="11.5" font-weight="600">${escapeHtml(label)}</text>`);
      parts.push(`<text x="${x + boxW / 2}" y="${y + 29}" text-anchor="middle" fill="${borderCol}" font-family="Inter, sans-serif" font-size="9.5">${escapeHtml(tok.kind)}</text>`);
      x += boxW + 14;
    });

    parts.push(`<line x1="${x - 14}" y1="${y}" x2="${x}" y2="${y}" stroke="${borderCol}" stroke-width="2" />`);
    parts.push(`<circle cx="${x + 5}" cy="${y}" r="5" fill="none" stroke="${accentCol}" stroke-width="2.5" />`);

    const totalW = Math.max(300, x + 24);
    svg.setAttribute('width', String(totalW));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${totalW} ${height}`);
    svg.innerHTML = parts.join('');
  }

  /* ---------- Evaluate Regex & Render All Views ---------- */
  function evaluate() {
    state.pattern = els.regexInput.value;
    state.testText = els.testInput.value;
    state.replaceText = els.replaceInput.value;

    const flagsStr = Array.from(state.flags).join('');
    const tokens = tokenizeRegex(state.pattern);
    renderTokens(tokens);
    renderRailroad(tokens);

    const risk = assessBacktrackingRisk(state.pattern);
    els.riskBadge.textContent = risk.level;
    els.riskBadge.className = `telemetry-pill ${risk.cls}`;

    let re = null;
    try {
      re = new RegExp(state.pattern, flagsStr);
      els.errorBanner.hidden = true;
    } catch (err) {
      els.errorBanner.textContent = `Regex Syntax Error: ${err.message}`;
      els.errorBanner.hidden = false;
      els.matchBadge.textContent = 'Invalid Regex';
      els.matchBadge.className = 'telemetry-pill pill-bad';
      els.highlightedOutput.textContent = state.testText;
      els.matchesContainer.innerHTML = '';
      state.matches = [];
      renderChart();
      saveWorkspace();
      return;
    }

    const t0 = performance.now();
    const matches = [];
    if (state.pattern.length > 0) {
      if (flagsStr.includes('g')) {
        let m;
        let guard = 0;
        while ((m = re.exec(state.testText)) !== null && guard < 500) {
          guard++;
          matches.push({
            index: m.index,
            end: m.index + m[0].length,
            text: m[0],
            groups: m.slice(1),
            namedGroups: m.groups || null
          });
          if (m[0].length === 0) re.lastIndex++;
        }
      } else {
        const m = re.exec(state.testText);
        if (m) {
          matches.push({
            index: m.index,
            end: m.index + m[0].length,
            text: m[0],
            groups: m.slice(1),
            namedGroups: m.groups || null
          });
        }
      }
    }
    const elapsed = performance.now() - t0;
    state.matches = matches;

    els.execTime.textContent = `${elapsed.toFixed(2)} ms`;
    els.matchBadge.textContent = `${matches.length} ${matches.length === 1 ? 'match' : 'matches'}`;
    els.matchBadge.className = `telemetry-pill ${matches.length > 0 ? 'pill-ok' : 'pill-warn'}`;

    const maxGroups = matches.reduce((acc, m) => Math.max(acc, m.groups.length), 0);
    els.groupCountStat.textContent = `${maxGroups} capture ${maxGroups === 1 ? 'group' : 'groups'}`;

    renderHighlighted(matches);
    renderMatchCards(matches);
    renderReplacement(re);
    renderChart();
    saveWorkspace();
  }

  function renderHighlighted(matches) {
    if (matches.length === 0) {
      els.highlightedOutput.textContent = state.testText || '(Empty test string)';
      return;
    }
    let html = '';
    let cursor = 0;
    matches.forEach((m, idx) => {
      if (m.index > cursor) {
        html += escapeHtml(state.testText.slice(cursor, m.index));
      }
      const cls = `match-hl match-hl-${idx % 4}`;
      const title = `Match #${idx + 1} [${m.index}:${m.end}] (${m.text.length} chars)`;
      html += `<mark class="${cls}" title="${escapeHtml(title)}">${escapeHtml(m.text || '∅')}</mark>`;
      cursor = Math.max(cursor, m.end);
    });
    if (cursor < state.testText.length) {
      html += escapeHtml(state.testText.slice(cursor));
    }
    els.highlightedOutput.innerHTML = html;
  }

  function renderMatchCards(matches) {
    els.matchesContainer.innerHTML = '';
    if (matches.length === 0) {
      els.matchesContainer.innerHTML = '<p style="color:var(--text-muted);font-size:0.82rem;margin:6px 0;">No matches found for the current pattern and flags.</p>';
      return;
    }
    matches.slice(0, 60).forEach((m, idx) => {
      const card = document.createElement('div');
      card.className = 'match-card';

      let groupsHtml = '';
      if (m.namedGroups && Object.keys(m.namedGroups).length > 0) {
        groupsHtml = '<div class="group-chips">' + Object.entries(m.namedGroups).map(([k, v]) =>
          `<span class="group-chip"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v ?? 'undefined')}</span>`
        ).join('') + '</div>';
      } else if (m.groups.length > 0) {
        groupsHtml = '<div class="group-chips">' + m.groups.map((g, gi) =>
          `<span class="group-chip"><strong>$${gi + 1}:</strong> ${escapeHtml(g ?? 'undefined')}</span>`
        ).join('') + '</div>';
      }

      card.innerHTML = `
        <div class="match-card-head">
          <span>Match #${idx + 1}</span>
          <span>index ${m.index}..${m.end} (${m.text.length}c)</span>
        </div>
        <div class="match-value">${escapeHtml(m.text)}</div>
        ${groupsHtml}`;
      els.matchesContainer.appendChild(card);
    });
  }

  function renderReplacement(re) {
    try {
      const replaced = state.testText.replace(re, state.replaceText);
      els.replacePreview.textContent = replaced;
    } catch (_) {
      els.replacePreview.textContent = state.testText;
    }
  }

  function renderTokens(tokens) {
    els.tokenCountStat.textContent = `${tokens.length} tokens`;
    els.tokenList.innerHTML = '';
    if (tokens.length === 0) {
      els.tokenList.innerHTML = '<p style="color:var(--text-muted);font-size:0.82rem;">Type a regex expression to inspect its AST tokens.</p>';
      return;
    }
    tokens.forEach((t) => {
      const row = document.createElement('div');
      row.className = 'token-row';
      row.innerHTML = `
        <code class="token-code">${escapeHtml(t.raw)}</code>
        <div class="token-desc">
          <span class="token-kind">${escapeHtml(t.kind)}</span>
          ${escapeHtml(t.desc)}
        </div>`;
      els.tokenList.appendChild(row);
    });
  }

  function renderChart() {
    const slice = state.matches.slice(0, 12);
    const labels = slice.length ? slice.map((_, i) => `#${i + 1}`) : ['#1', '#2', '#3'];
    const data = slice.length ? slice.map((m) => m.text.length) : [0, 0, 0];

    const tbl = document.createElement('table');
    tbl.className = 'data-table';
    tbl.innerHTML = '<thead><tr><th>Match</th><th>Span</th><th>Length (chars)</th></tr></thead><tbody></tbody>';
    const tbody = tbl.querySelector('tbody');
    slice.forEach((m, i) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>#${i + 1}</td><td>${m.index}..${m.end}</td><td>${m.text.length}</td>`;
      tbody.appendChild(tr);
    });
    els.chartTable.innerHTML = '';
    els.chartTable.appendChild(tbl);

    const canvas = document.getElementById('match-chart');
    if (!canvas || !window.Chart) return;
    if (matchChart) { matchChart.destroy(); matchChart = null; }

    const st = getComputedStyle(document.documentElement);
    const barColor = st.getPropertyValue('--series-1').trim() || '#257de0';
    const textCol = st.getPropertyValue('--text-secondary').trim() || '#57534e';
    const gridCol = st.getPropertyValue('--border').trim() || '#dfd6c7';

    matchChart = new window.Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Chars Matched',
          data,
          backgroundColor: barColor,
          borderRadius: 4,
          maxBarThickness: 24
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: textCol, font: { size: 11 } } },
          y: { beginAtZero: true, ticks: { precision: 0, color: textCol, font: { size: 11 } }, grid: { color: gridCol } }
        }
      }
    });
  }

  /* ---------- Persistence & Exports ---------- */
  function saveWorkspace() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        pattern: state.pattern,
        flags: Array.from(state.flags),
        testText: state.testText,
        replaceText: state.replaceText
      }));
    } catch (_) {}
  }

  function loadWorkspace() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (typeof d.pattern === 'string') {
        state.pattern = d.pattern;
        state.flags = new Set(Array.isArray(d.flags) ? d.flags : ['g', 'm']);
        state.testText = typeof d.testText === 'string' ? d.testText : '';
        state.replaceText = typeof d.replaceText === 'string' ? d.replaceText : '';
        return true;
      }
    } catch (_) {}
    return false;
  }

  function applyPreset(item) {
    state.pattern = item.pattern;
    state.flags = new Set(item.flags.split(''));
    state.testText = item.testText;
    state.replaceText = item.replace;
    syncInputsFromState();
    evaluate();
  }

  function syncInputsFromState() {
    els.regexInput.value = state.pattern;
    els.testInput.value = state.testText;
    els.replaceInput.value = state.replaceText;
    document.querySelectorAll('.flag-btn').forEach((btn) => {
      const on = state.flags.has(btn.dataset.flag);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }

  function downloadBlob(name, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* ---------- Command Palette ---------- */
  function openPalette() {
    renderPaletteItems('');
    els.paletteSearch.value = '';
    els.paletteModal.hidden = false;
    els.paletteSearch.focus();
  }
  function renderPaletteItems(query) {
    const q = query.trim().toLowerCase();
    els.paletteList.innerHTML = '';
    PATTERN_LIBRARY.filter((p) => p.name.toLowerCase().includes(q) || p.pattern.toLowerCase().includes(q)).forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'palette-item';
      btn.innerHTML = `<span class="palette-item-title">${escapeHtml(item.name)}</span><span class="palette-item-regex">/${escapeHtml(item.pattern)}/${escapeHtml(item.flags)}</span>`;
      btn.addEventListener('click', () => {
        applyPreset(item);
        els.paletteModal.hidden = true;
        Sound.play('ok');
        showToast(`Loaded "${item.name}"`);
      });
      els.paletteList.appendChild(btn);
    });
  }

  /* ---------- Bindings ---------- */
  function bindEvents() {
    const onInput = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(evaluate, 120);
    };
    els.regexInput.addEventListener('input', onInput);
    els.testInput.addEventListener('input', onInput);
    els.replaceInput.addEventListener('input', onInput);

    document.querySelectorAll('.flag-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.flag;
        if (state.flags.has(f)) state.flags.delete(f);
        else state.flags.add(f);
        btn.classList.toggle('active', state.flags.has(f));
        btn.setAttribute('aria-pressed', String(state.flags.has(f)));
        Sound.play('click');
        evaluate();
      });
    });

    document.getElementById('btn-palette').addEventListener('click', () => { Sound.play('click'); openPalette(); });
    document.getElementById('palette-close').addEventListener('click', () => { els.paletteModal.hidden = true; });
    els.paletteSearch.addEventListener('input', () => renderPaletteItems(els.paletteSearch.value));

    document.getElementById('btn-demo').addEventListener('click', () => {
      applyPreset(PATTERN_LIBRARY[0]);
      Sound.play('ok');
      showToast('Demo expression & log corpus loaded');
    });

    document.getElementById('btn-copy-regex').addEventListener('click', () => {
      const lit = `/${state.pattern}/${Array.from(state.flags).join('')}`;
      navigator.clipboard?.writeText(lit).then(() => {
        Sound.play('click');
        showToast('Copied regex literal');
      }).catch(() => showToast('Copy unavailable'));
    });

    els.btnToggleTable.addEventListener('click', () => {
      state.tableView = !state.tableView;
      els.btnToggleTable.setAttribute('aria-pressed', String(state.tableView));
      els.chartWrap.hidden = state.tableView;
      els.chartTable.hidden = !state.tableView;
      Sound.play('click');
    });

    document.getElementById('btn-export-csv').addEventListener('click', () => {
      const rows = [['MatchIndex', 'Start', 'End', 'Length', 'Value', 'Groups']];
      state.matches.forEach((m, i) => {
        rows.push([String(i + 1), String(m.index), String(m.end), String(m.text.length), m.text, JSON.stringify(m.namedGroups || m.groups)]);
      });
      const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      downloadBlob('regex-matches.csv', csv, 'text/csv;charset=utf-8;');
      Sound.play('ok');
      showToast('Matches exported to CSV');
    });

    document.getElementById('btn-export-json').addEventListener('click', () => {
      downloadBlob('regex-workspace.json', JSON.stringify({
        pattern: state.pattern,
        flags: Array.from(state.flags),
        testText: state.testText,
        replaceText: state.replaceText,
        matches: state.matches
      }, null, 2), 'application/json');
      Sound.play('ok');
      showToast('Workspace JSON exported');
    });

    const importFile = document.getElementById('import-file');
    document.getElementById('btn-import-json').addEventListener('click', () => importFile.click());
    importFile.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const d = JSON.parse(String(reader.result));
          if (typeof d.pattern === 'string') {
            state.pattern = d.pattern;
            state.flags = new Set(Array.isArray(d.flags) ? d.flags : ['g']);
            state.testText = d.testText || '';
            state.replaceText = d.replaceText || '';
            syncInputsFromState();
            evaluate();
            Sound.play('ok');
            showToast('Workspace imported');
          }
        } catch (_) {
          Sound.play('error');
          showToast('Invalid JSON file');
        }
        importFile.value = '';
      };
      reader.readAsText(file);
    });

    document.getElementById('btn-print').addEventListener('click', () => { Sound.play('click'); window.print(); });
    document.getElementById('btn-sound').addEventListener('click', () => Sound.toggle());
    document.getElementById('btn-theme').addEventListener('click', () => {
      applyTheme(getEffectiveTheme() === 'dark' ? 'light' : 'dark');
      Sound.play('click');
    });

    document.getElementById('btn-reset').addEventListener('click', () => { els.confirmModal.hidden = false; });
    document.getElementById('confirm-cancel').addEventListener('click', () => { els.confirmModal.hidden = true; });
    document.getElementById('confirm-ok').addEventListener('click', () => {
      els.confirmModal.hidden = true;
      try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
      applyPreset(PATTERN_LIBRARY[0]);
      Sound.play('click');
      showToast('Workspace reset');
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openPalette();
      } else if (e.key === 'Escape') {
        els.paletteModal.hidden = true;
        els.confirmModal.hidden = true;
      }
    });
  }

  function init() {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem(THEME_KEY); } catch (_) {}
    applyTheme(savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : null);
    Sound.init();
    loadWorkspace();
    syncInputsFromState();
    bindEvents();
    evaluate();
    refreshIcons();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
