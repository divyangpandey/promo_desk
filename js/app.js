(function () {
  const E = Engine, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const st = { eps: [], by: {}, cands: {}, W: { ...E.DEFAULT_W }, perEp: 2, minLen: 20, maxLen: 60, tab: 'ranked', selEp: null, picks: [],
    verdict: {}, note: {}, cuts: [], showN: 25, hideBad: false, win: null, anchor: null, llmOn: false };

  // ---- tiny persistence: only decisions (never screenplay text) ----
  const KEY = 'promodesk.v1';
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ verdict: st.verdict, note: st.note, cuts: st.cuts })); } catch (e) {} }
  function load() { try { const j = JSON.parse(localStorage.getItem(KEY) || '{}'); st.verdict = j.verdict || {}; st.note = j.note || {}; st.cuts = j.cuts || []; } catch (e) {} }
  load();

  // ---- loading + analysis ----
  const yieldUI = () => new Promise(r => setTimeout(r, 0));
  async function ingest(files) {
    status('Reading ' + files.length + ' file(s)…');
    const eps = [];
    for (const f of files) { const t = typeof f.text === 'function' ? await f.text() : f.text; const ep = E.parseText(t, f.name); if (ep.events.length) eps.push(ep); }
    st.eps = eps.sort((a, b) => a.number - b.number);
    st.by = Object.fromEntries(st.eps.map(e => [e.number, e]));
    st.selEp = st.eps[0] ? st.eps[0].number : null; st.win = st.anchor = null; st.tab = 'ranked'; syncTabs(); st.showN = 25;
    await analyse();
  }
  async function analyse() {
    st.cands = {};
    for (let i = 0; i < st.eps.length; i++) {
      const ep = st.eps[i]; status(`Scoring episode ${ep.number} (${i + 1}/${st.eps.length})…`);
      st.cands[ep.number] = E.candidatesForEpisode(ep, st.by, st.minLen, st.maxLen);
      if (i % 3 === 2) await yieldUI();
    }
    rank(); render();
  }
  function rank() {
    const picks = [];
    for (const ep of st.eps) picks.push(...E.select(st.cands[ep.number] || [], st.perEp, st.W));
    picks.sort((a, b) => E.total(b, st.W) - E.total(a, st.W));
    st.picks = picks;
  }
  const nCands = () => Object.values(st.cands).reduce((a, c) => a + c.length, 0);
  function status(m) { $('status').textContent = m; }
  function summary() {
    if (!st.eps.length) return 'Load screenplays, or try the demo episodes.';
    const llm = st.picks.filter(p => p.llm).length;
    return `${st.eps.length} episodes · ${nCands().toLocaleString()} candidate clips · ${st.picks.length} promos selected · scorer: rules${llm ? ' + LLM on ' + llm : ''}`;
  }

  // ---- shared card renderer ----
  const total = c => E.total(c, st.W);
  function bars(c) {
    const h = c.s, e = E.effective(c).s;
    const one = (l, k) => `<div>${l} ${e[k].toFixed(1)}<i><b style="width:${e[k] * 10}%"></b>${c.llm && k !== 'pace' ? `<u style="left:${h[k] * 10}%" title="rules said ${h[k].toFixed(1)}"></u>` : ''}</i></div>`;
    return `<div class="bars">${one('hook', 'hook')}${one('cliffhanger', 'cliff')}${one('standalone', 'stand')}${one('pacing', 'pace')}</div>`;
  }
  function parts(c) {
    const col = (name, arr) => `<div><h4>${name}</h4><ul>${arr.map(([l, v]) => `<li><span>${esc(l)}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}</b></li>`).join('')}</ul></div>`;
    return `<div class="parts">${col('hook', c.parts.hook)}${col('cliffhanger', c.parts.cliff)}${col('standalone', c.parts.stand)}${col('pacing', c.parts.pace)}</div>`;
  }
  function tx(c) {
    const ep = st.by[c.ep];
    return `<div class="tx">${E.transcript(ep, c.start, c.end).map(e => {
      const z = e.t < c.start + 3.5 ? 'hz' : (e.t + 0.01 > c.end - 6 ? 'cz' : '');
      const who = e.kind === 'DIALOGUE' ? `<b>${esc(e.speaker)}</b> <span class="t">(${esc(e.tone)})</span> ` : `<span class="act-line">[${e.kind.toLowerCase()}]</span> `;
      return `<div class="${z}"><span class="t">${E.fmt(e.t)}</span> ${who}${esc(e.text.length > 200 ? e.text.slice(0, 199) + '…' : e.text)}</div>`;
    }).join('')}</div><div class="legend"><b style="background:color-mix(in srgb,var(--red) 18%,transparent)">first 3.5s: the hook</b> <b style="background:color-mix(in srgb,var(--blue) 18%,transparent)">last 6s: the cliffhanger</b></div>`;
  }
  function flagsHTML(c) {
    const { flags } = E.effective(c);
    let h = flags.map(f => `<span class="tag ${E.SEVERE.includes(f) ? 'sev' : ''}">${f.replace(/_/g, ' ')}</span>`).join('');
    if (c.llm) { const d = Math.max(Math.abs(c.llm.hook_score - c.s.hook), Math.abs(c.llm.cliffhanger_score - c.s.cliff)); h += `<span class="tag llm">LLM scored</span>`; if (d >= 3) h += `<span class="tag sev">rules &amp; LLM disagree</span>`; }
    return h;
  }
  function card(c, rank, opts = {}) {
    const v = st.verdict[c.id], t = total(c);
    const why = c.llm ? `${esc(c.llm.why)}${c.llm.problem && c.llm.problem !== 'none' ? ` <span style="color:var(--amber)">Weakness: ${esc(c.llm.problem)}</span>` : ''}` : esc(c.why);
    return `<div class="card ${v || ''}" data-id="${esc(c.id)}">
      <div class="top">${rank ? `<span class="rk">${rank}</span>` : ''}<span class="ep">Episode ${c.ep}</span><span class="tc">${E.fmt(c.start)} → ${E.fmt(c.end)} · ${c.dur}s</span><span class="sc">${t.toFixed(2)} <small>/ 10</small></span></div>
      ${bars(c)}
      <div class="q"><span>Hook</span><br>${esc(c.llm && c.llm.hook ? c.llm.hook : c.hook)}</div>
      <div class="q"><span>Cliffhanger</span><br>${esc(c.llm && c.llm.cliffhanger ? c.llm.cliffhanger : c.cliff)}</div>
      <div style="margin-top:6px">${why}</div><div>${flagsHTML(c)}</div>
      <div class="act">
        <button class="sm ${v === 'good' ? 'on' : 'g'}" data-a="good">✓ I'd post this</button><button class="sm ${v === 'bad' ? 'on' : 'g'}" data-a="bad">✗ I wouldn't</button>
        <input type="text" data-a="note" placeholder="why? (one line, your words)" value="${esc(st.note[c.id] || '')}">
        ${opts.noJump ? '' : '<button class="g sm" data-a="jump">timeline</button>'}${opts.extra || ''}
      </div>
      <details><summary>why this score</summary>${parts(c)}</details>
      <details><summary>transcript</summary>${tx(c)}</details></div>`;
  }
  function wireCards(root, lookup) {
    root.querySelectorAll('.card').forEach(el => {
      const c = lookup(el.dataset.id); if (!c) return;
      el.querySelectorAll('[data-a]').forEach(b => {
        if (b.tagName === 'INPUT') { b.oninput = () => { st.note[c.id] = b.value; save(); }; return; }
        b.onclick = () => {
          const a = b.dataset.a;
          if (a === 'good' || a === 'bad') { st.verdict[c.id] = st.verdict[c.id] === a ? undefined : a; if (!st.verdict[c.id]) delete st.verdict[c.id]; save(); render(); }
          else if (a === 'jump') { st.tab = 'episode'; st.selEp = c.ep; st.win = c; syncTabs(); render(); window.scrollTo(0, 0); }
          else if (a === 'cut') { addCut(c.ep, c.start, c.end); }
          else if (a === 'dismiss') { st.win = null; st.anchor = null; render(); }
        };
      });
    });
  }
  const findCand = id => st.picks.find(p => p.id === id) || (st.win && st.win.id === id ? st.win : null) || Object.values(st.cands).flat().find(c => c.id === id);

  // ---- views ----
  function viewRanked() {
    if (!st.eps.length) return empty();
    let list = st.picks.map((c, i) => [c, i + 1]);
    if (st.hideBad) list = list.filter(([c]) => st.verdict[c.id] !== 'bad');
    const shown = list.slice(0, st.showN);
    return `<div class="act" style="margin:0 0 6px"><span class="mono" style="font-size:12px;color:var(--mute)">${st.picks.length} promos · showing ${shown.length}</span>
      <button class="g sm" id="more">show 25 more</button><label class="mono" style="font-size:12px"><input type="checkbox" id="hb" ${st.hideBad ? 'checked' : ''}> hide the ones I rejected</label></div>
      ${shown.map(([c, r]) => card(c, r)).join('')}`;
  }
  const empty = () => `<div class="empty">Nothing loaded yet.<br><br>Load screenplay .txt files, or try the demo episodes to see how it behaves on an invented sample.<div class="big"><button id="e_files">Choose files</button><button class="g" id="e_demo">Try demo episodes</button></div><a href="guide.html">Read the guide first →</a></div>`;

  // timeline
  function timeline() {
    const ep = st.by[st.selEp]; if (!ep) return '';
    const W = 1000, H = 190, D = ep.duration, x = t => 12 + (W - 24) * t / D;
    const cs = st.cands[ep.number] || [];
    const bins = Math.ceil(D), best = new Array(bins).fill(null);
    let hi = 0, lo = 99;
    const tot = new Map(cs.map(c => [c, total(c)]));
    for (const c of cs) { const t = tot.get(c); for (let i = Math.floor(c.start); i < Math.ceil(c.end) && i < bins; i++) if (best[i] === null || t > best[i]) best[i] = t; }
    best.forEach(v => { if (v !== null) { hi = Math.max(hi, v); lo = Math.min(lo, v); } });
    let g = `<text x="12" y="12">best clip score covering each second (darker = stronger)</text>`;
    best.forEach((v, i) => { if (v === null) { g += `<rect x="${x(i)}" y="18" width="${x(i + 1) - x(i)}" height="26" fill="var(--line)" opacity=".35"/>`; return; }
      const a = hi > lo ? 0.15 + 0.85 * (v - lo) / (hi - lo) : 0.6; g += `<rect x="${x(i)}" y="18" width="${x(i + 1) - x(i) + .5}" height="26" fill="var(--red)" opacity="${a.toFixed(2)}"><title>${E.fmt(i)} best ${v.toFixed(2)}</title></rect>`; });
    g += `<text x="12" y="60">dialogue (red = high-intensity tone, blue = tender)</text>`;
    for (const e of ep.events.filter(e => e.kind === 'DIALOGUE')) {
      const high = /shout|scream|furious|cold|menac|panic|terrif|snarl|threat|desperate|mock|taunt|gasp|outrag|sinister/i.test(e.tone), low = /gentle|soft|tender|quiet|warm|sincere|whisper/i.test(e.tone);
      g += `<rect x="${x(e.start)}" y="66" width="${Math.max(2, x(e.end) - x(e.start))}" height="24" fill="${high ? 'var(--red)' : low ? 'var(--blue)' : 'var(--ink)'}" opacity=".75"><title>${E.fmt(e.start)} ${esc(e.speaker)} (${esc(e.tone)}): ${esc(e.text)}</title></rect>`; }
    g += `<text x="12" y="106">shot boundaries (clips can only start and end here)</text>`;
    const sb = [...new Set(ep.events.filter(e => e.kind === 'CAMERA').flatMap(e => [e.start, e.end]))];
    for (const t of sb) g += `<line x1="${x(t)}" x2="${x(t)}" y1="112" y2="124" stroke="var(--mute)" stroke-width="1"/>`;
    g += `<text x="12" y="140">tool picks (#rank) · my cuts (green) · current selection (dashed)</text>`;
    st.picks.forEach((p, i) => { if (p.ep === ep.number) g += `<rect data-pick="${esc(p.id)}" x="${x(p.start)}" y="146" width="${x(p.end) - x(p.start)}" height="16" fill="var(--ink)" opacity=".85" style="cursor:pointer"><title>#${i + 1} ${E.fmt(p.start)}-${E.fmt(p.end)}</title></rect><text x="${x(p.start) + 3}" y="158" style="fill:var(--paper)">#${i + 1}</text>`; });
    st.cuts.forEach(k => { if (k.ep === ep.number) g += `<rect x="${x(k.start)}" y="166" width="${x(k.end) - x(k.start)}" height="10" fill="var(--ok)"><title>my cut ${E.fmt(k.start)}-${E.fmt(k.end)}</title></rect>`; });
    if (st.win) g += `<rect x="${x(st.win.start)}" y="14" width="${x(st.win.end) - x(st.win.start)}" height="166" fill="none" stroke="var(--blue)" stroke-width="2" stroke-dasharray="5 3"/>`;
    if (st.anchor !== null) g += `<line x1="${x(st.anchor)}" x2="${x(st.anchor)}" y1="14" y2="180" stroke="var(--blue)" stroke-width="2"/>`;
    for (let t = 0; t <= D; t += 10) g += `<text x="${x(t)}" y="188" text-anchor="middle">${E.fmt(t).slice(0, 5)}</text>`;
    return `<div class="tlwrap"><svg class="tl" id="tl" viewBox="0 0 ${W} ${H}">${g}</svg></div>`;
  }
  function viewEpisode() {
    if (!st.eps.length) return empty();
    const ep = st.by[st.selEp];
    const opts = st.eps.map(e => `<option value="${e.number}" ${e.number === st.selEp ? 'selected' : ''}>Episode ${e.number}</option>`).join('');
    const wk = st.win ? { ep: st.win.ep, start: st.win.start, end: st.win.end } : null;
    const isPick = st.win && st.picks.includes(st.win);
    const why = !wk ? '' : isPick ? "this is one of the tool's own picks, so it can't count as your independent cut" : !inRange(wk) ? `${(wk.end - wk.start).toFixed(1)}s is outside ${st.minLen}-${st.maxLen}s` : '';
    const win = st.win ? card(st.win, null, { noJump: true, extra: `<button class="sm" data-a="cut" ${why ? 'disabled' : ''}>＋ add as my cut</button><button class="g sm" data-a="dismiss">close</button>${why ? `<span class="mono" style="font-size:11px;color:var(--red)">${why}</span>` : ''}` }) : '';
    return `<div class="act" style="margin:0 0 8px"><select id="epsel" style="width:auto">${opts}</select><span class="mono" style="font-size:12px;color:var(--mute)">${esc(ep.logline.length > 150 ? ep.logline.slice(0, 147) + '…' : ep.logline)}</span></div>
      ${timeline()}
      <p class="mono" style="font-size:12px;color:var(--mute)">On a phone, swipe the timeline sideways. Tap once to set a start, tap again to set an end. Both snap to the nearest shot boundary, and the clip is scored by the same rules as the tool's own picks. Click a black bar to open a pick. If you would cut something the tool didn't, add it as <b>my cut</b>; that is what recall is measured against.</p>${win}`;
  }
  function wireTimeline() {
    const sv = $('tl'); if (!sv) return;
    const ep = st.by[st.selEp];
    sv.querySelectorAll('[data-pick]').forEach(r => r.onclick = ev => { ev.stopPropagation(); st.win = findCand(r.dataset.pick); st.anchor = null; render(); });
    sv.onclick = ev => {
      const r = sv.getBoundingClientRect(), t = Math.max(0, Math.min(ep.duration, ((ev.clientX - r.left) / r.width * 1000 - 12) / 976 * ep.duration));
      const shots = ep.events.filter(e => e.kind === 'CAMERA');
      const snap = (arr, v) => arr.reduce((b, a) => Math.abs(a - v) < Math.abs(b - v) ? a : b);
      if (st.anchor === null) { st.anchor = snap(shots.map(s => Math.round(s.start * 100) / 100), t); st.win = null; render(); return; }
      let a = st.anchor, b = snap(shots.map(s => Math.round(s.end * 100) / 100), t);
      if (b < a) { const x = snap(shots.map(s => Math.round(s.start * 100) / 100), t); b = a; a = x; b = snap(shots.map(s => Math.round(s.end * 100) / 100), b); }
      st.anchor = null;
      if (b - a < 3) { render(); return; }
      st.win = E.buildCandidate(ep, a, b, st.by); render();
    };
    $('epsel').onchange = e => { st.selEp = +e.target.value; st.win = st.anchor = null; render(); };
  }

  // review & eval
  const iou = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)) / Math.max(0.01, Math.max(a1, b1) - Math.min(a0, b0));
  const inRange = k => { const L = k.end - k.start; return L >= st.minLen - 0.05 && L <= st.maxLen + 0.05; };
  const copyOf = k => st.picks.find(p => p.ep === k.ep && iou(k.start, k.end, p.start, p.end) >= 0.97);
  const cutStatus = k => {
    if (!inRange(k)) return { s: 'range', t: `<span class="neg">excluded: ${(k.end - k.start).toFixed(1)}s is outside ${st.minLen}-${st.maxLen}s</span>` };
    const c = copyOf(k); if (c) return { s: 'copy', t: `<span class="neg">excluded: identical to the tool's own pick, not independent</span>` };
    const hit = st.picks.map((p, i) => [p, i + 1]).filter(([p]) => p.ep === k.ep && iou(k.start, k.end, p.start, p.end) >= .5).sort((a, b) => a[1] - b[1])[0];
    return hit ? { s: 'found', rank: hit[1], t: `<span class="pos">found by the tool's pick #${hit[1]}</span>` } : { s: 'missed', t: '<span class="neg">missed by the tool: study this one</span>' };
  };
  const validCuts = () => st.cuts.filter(k => { const s = cutStatus(k).s; return s === 'found' || s === 'missed'; });
  function addCut(ep, start, end) { const k0 = { ep, start, end }; if (!inRange(k0) || copyOf(k0)) return; if (!st.cuts.some(k => k.ep === ep && Math.abs(k.start - start) < .05 && Math.abs(k.end - end) < .05)) st.cuts.push({ ep, start, end }); save(); render(); }
  function metrics() {
    const ks = [5, 10, 20, st.picks.length].filter((k, i, a) => k > 0 && a.indexOf(k) === i);
    return ks.map(k => {
      const top = st.picks.slice(0, k), rev = top.filter(c => st.verdict[c.id]);
      const prec = rev.length ? rev.filter(c => st.verdict[c.id] === 'good').length / rev.length : null;
      const vc = validCuts(); const rec = vc.length ? vc.filter(g => top.some(p => p.ep === g.ep && iou(g.start, g.end, p.start, p.end) >= .5)).length / vc.length : null;
      return { k, prec, nrev: rev.length, rec };
    });
  }
  function viewReview() {
    if (!st.eps.length) return empty();
    const m = metrics(), f = v => v === null ? '–' : v.toFixed(2);
    const good = Object.values(st.verdict).filter(v => v === 'good').length, bad = Object.values(st.verdict).filter(v => v === 'bad').length;
    const vcn = validCuts().length;
    return `<p style="max-width:68ch">Two honest measures, both from <em>your</em> judgement. <b>Precision</b>: of the tool's top-k that you reviewed, how many you'd actually post. <b>Recall</b>: of the clips you'd cut yourself (marked in Episode view or imported), how many appear in the tool's top-k. A match needs intersection-over-union of at least 0.5 (the cut and the pick must share at least half of their combined time). Cuts outside the length limits, and cuts identical to one of the tool's own picks, are excluded.</p>
      <div class="kpi"><div><b>${good + bad}</b><span>clips reviewed (${good} ✓ · ${bad} ✗)</span></div><div><b>${vcn}</b><span>cuts counted (${st.cuts.length - vcn} excluded)</span></div></div>
      <div class="tbl"><table><tr><th>top-k</th><th>precision (reviewed)</th><th>recall (my cuts)</th></tr>${m.map(r => `<tr><td>${r.k}</td><td>${f(r.prec)} <span style="color:var(--mute)">n=${r.nrev}</span></td><td>${f(r.rec)}</td></tr>`).join('')}</table></div>
      <h3 class="mono" style="font-size:12px;margin:24px 0 6px">My cuts</h3>
      <div class="act"><label class="mono" style="font-size:12px">import CSV (episode,start,end) <input type="file" id="goldf" accept=".csv" style="width:auto"></label></div>
      ${st.cuts.length ? `<div class="tbl"><table>${st.cuts.map((k, i) => `<tr><td>Ep ${k.ep}</td><td>${E.fmt(k.start)} → ${E.fmt(k.end)}</td><td>${cutStatus(k).t}</td><td><button class="g sm" data-rm="${i}">remove</button></td></tr>`).join('')}</table></div>` : '<div class="empty">No cuts yet. Open Episode view and mark the clips you would post.</div>'}
      <h3 class="mono" style="font-size:12px;margin:24px 0 6px">Clips I rejected (use these for the failure analysis)</h3>
      ${st.picks.filter(c => st.verdict[c.id] === 'bad').map(c => `<div class="card bad" style="opacity:1"><b class="mono">Ep ${c.ep} ${E.fmt(c.start)}–${E.fmt(c.end)}</b> · ${esc(st.note[c.id] || 'no note yet')}<div>${flagsHTML(c)}</div></div>`).join('') || '<div class="empty">Nothing rejected yet.</div>'}`;
  }
  function wireReview() {
    document.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { st.cuts.splice(+b.dataset.rm, 1); save(); render(); });
    const gf = $('goldf'); if (gf) gf.onchange = async () => {
      const txt = await gf.files[0].text(); const sec = v => { v = String(v).trim(); if (v.includes(':')) { const [m, s] = v.split(':'); return +m * 60 + +s; } return +v; };
      txt.trim().split(/\r?\n/).slice(1).forEach(l => { const [e, a, b] = l.split(','); if (e && a && b) st.cuts.push({ ep: +e, start: sec(a), end: sec(b) }); }); save(); render(); };
  }

  // export
  function rows() {
    return st.picks.map((c, i) => { const e = E.effective(c); return { rank: i + 1, episode: c.ep, start: E.fmt(c.start), end: E.fmt(c.end), start_s: c.start, end_s: c.end, duration_s: c.dur,
      score: +total(c).toFixed(3), hook_score: +e.s.hook.toFixed(1), cliffhanger_score: +e.s.cliff.toFixed(1), standalone_score: +e.s.stand.toFixed(1), pacing_score: +e.s.pace.toFixed(1),
      hook: c.llm && c.llm.hook ? c.llm.hook : c.hook, cliffhanger: c.llm && c.llm.cliffhanger ? c.llm.cliffhanger : c.cliff, why: c.llm ? c.llm.why : c.why, flags: e.flags,
      scorer: c.llm ? 'rules+llm' : 'rules', my_verdict: st.verdict[c.id] || '', my_note: st.note[c.id] || '' }; });
  }
  function dl(name, txt, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  function csv() {
    const r = rows(), h = ['rank', 'episode', 'start', 'end', 'duration_s', 'score', 'hook_score', 'cliffhanger_score', 'standalone_score', 'pacing_score', 'hook', 'cliffhanger', 'why', 'flags', 'scorer', 'my_verdict', 'my_note'];
    return [h.join(',')].concat(r.map(o => h.map(k => '"' + String(Array.isArray(o[k]) ? o[k].join('|') : o[k]).replace(/"/g, '""') + '"').join(','))).join('\n');
  }
  function md() {
    const w = st.W, r = rows().slice(0, 10);
    return `# Promo report\n\n${summary()}\n\nWeights: hook ${w.hook}, cliffhanger ${w.cliff}, standalone ${w.stand}, pacing ${w.pace}\n\n` + r.map(o => `## ${o.rank}. Episode ${o.episode}  ${o.start} → ${o.end} (${o.duration_s}s)  score ${o.score}\n- **Hook:** ${o.hook}\n- **Cliffhanger:** ${o.cliffhanger}\n- **Why:** ${o.why}\n- **Flags:** ${o.flags.join(', ') || 'none'}\n${o.my_note ? '- **My note:** ' + o.my_note + '\n' : ''}`).join('\n');
  }
  function viewExport() {
    if (!st.eps.length) return empty();
    return `<p style="max-width:66ch">Exports are what the tool produced under your current settings. Keep an <b>unedited</b> run as the raw-output folder for submission, and say which settings made it.</p>
      <div class="act"><button id="x_csv">promos_ranked.csv</button><button id="x_json">promos_ranked.json</button><button id="x_md">promos_report.md</button><button class="g" id="x_dec">my decisions.json</button><label class="mono" style="font-size:12px">restore decisions <input type="file" id="decf" accept=".json" style="width:auto"></label></div>
      <p class="mono" style="font-size:12px;color:var(--mute)">The JSON works with <code>python eval/eval.py --pred promos_ranked.json --gold eval/gold.csv</code>.</p>
      <pre class="tx" style="background:var(--card);border:1px solid var(--line);padding:10px;overflow:auto;max-height:300px">${esc(JSON.stringify(rows().slice(0, 2), null, 2))}\n…</pre>`;
  }
  function wireExport() {
    const b = (id, f) => { const el = $(id); if (el) el.onclick = f; };
    b('x_csv', () => dl('promos_ranked.csv', csv(), 'text/csv')); b('x_json', () => dl('promos_ranked.json', JSON.stringify(rows(), null, 2), 'application/json'));
    const df = $('decf'); if (df) df.onchange = async () => { try { const j = JSON.parse(await df.files[0].text()); st.verdict = j.verdict || {}; st.note = j.note || {}; st.cuts = j.cuts || []; save(); render(); } catch (e) { status('could not read that file'); } };
    b('x_md', () => dl('promos_report.md', md(), 'text/markdown')); b('x_dec', () => dl('my_decisions.json', JSON.stringify({ verdict: st.verdict, note: st.note, cuts: st.cuts }, null, 2), 'application/json'));
  }

  // ---- render ----
  function syncTabs() { document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === st.tab)); }
  function render() {
    status(summary());
    const v = $('view');
    v.innerHTML = { ranked: viewRanked, episode: viewEpisode, review: viewReview, export: viewExport }[st.tab]();
    wireCards(v, findCand);
    if (st.tab === 'ranked') { const m = $('more'); if (m) m.onclick = () => { st.showN += 25; render(); }; const hb = $('hb'); if (hb) hb.onchange = () => { st.hideBad = hb.checked; render(); }; }
    if (st.tab === 'episode') wireTimeline();
    if (st.tab === 'review') wireReview();
    if (st.tab === 'export') wireExport();
    const ef = $('e_files'), ed = $('e_demo'); if (ef) ef.onclick = () => $('file').click(); if (ed) ed.onclick = () => ingest(DEMO_EPISODES);
    $('llmgo').disabled = !(st.picks.length && $('key').value && $('model').value);
  }

  // ---- controls ----
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { st.tab = b.dataset.t; syncTabs(); render(); });
  const drop = $('drop'); drop.onclick = () => $('file').click(); $('file').onchange = e => ingest([...e.target.files]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); }; drop.ondragleave = () => drop.classList.remove('on');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); ingest([...e.dataTransfer.files].filter(f => /\.txt$/i.test(f.name))); };
  $('demo').onclick = () => ingest(DEMO_EPISODES);
  $('clear').onclick = () => { st.eps = []; st.by = {}; st.cands = {}; st.picks = []; st.win = st.anchor = null; render(); };
  const slider = (id, fn, fmtv) => { const el = $(id), o = $(id + '_o'); const upd = () => { if (o) o.textContent = fmtv ? fmtv(el.value) : el.value; }; upd(); el.oninput = () => { upd(); fn(+el.value); }; };
  slider('pe', v => { st.perEp = v; rank(); render(); });
  let t1; const reflow = () => { clearTimeout(t1); t1 = setTimeout(() => { if (st.eps.length) analyse(); }, 250); };
  slider('mn', v => { st.minLen = v; reflow(); }, v => v + 's'); slider('mx', v => { st.maxLen = v; reflow(); }, v => v + 's');
  ['hook', 'cliff', 'stand', 'pace'].forEach(k => slider('w_' + k, v => { st.W[k] = v / 100; rank(); render(); }, v => (v / 100).toFixed(2)));
  $('wreset').onclick = () => { for (const k in E.DEFAULT_W) { st.W[k] = E.DEFAULT_W[k]; $('w_' + k).value = E.DEFAULT_W[k] * 100; $('w_' + k + '_o').textContent = E.DEFAULT_W[k].toFixed(2); } rank(); render(); };
  slider('topn', () => {});
  $('prov').onchange = () => { $('baseRow').hidden = $('prov').value !== 'openai'; $('model').placeholder = { anthropic: 'e.g. a Claude model id', openai: 'model id', gemini: 'e.g. a Gemini model id' }[$('prov').value]; };
  ['key', 'model'].forEach(id => $(id).oninput = () => { $('llmgo').disabled = !(st.picks.length && $('key').value && $('model').value); });
  $('llmclr').onclick = () => { Object.values(st.cands).flat().forEach(c => delete c.llm); $('llmst').textContent = 'LLM scores dropped.'; rank(); render(); };
  $('llmgo').onclick = async () => {
    const cfg = { provider: $('prov').value, model: $('model').value.trim(), key: $('key').value.trim(), base: $('base').value.trim() };
    const targets = st.picks.slice(0, +$('topn').value); let done = 0, fail = 0; $('llmgo').disabled = true;
    const queue = [...targets];
    const worker = async () => { while (queue.length) { const c = queue.shift(); try { c.llm = await PromoLLM.rescore(cfg, st.by[c.ep], c, st.by[c.ep + 1]); } catch (e) { fail++; $('llmst').textContent = 'error: ' + e.message.slice(0, 160); } done++; if (!fail) $('llmst').textContent = `re-scored ${done}/${targets.length}`; } };
    await Promise.all([worker(), worker(), worker(), worker()]);
    $('llmst').textContent = `done: ${done - fail} scored, ${fail} failed` + (fail ? ` (last: ${$('llmst').textContent})` : '');
    rank(); render();
  };
  $('theme').onclick = () => { const r = document.documentElement, d = r.dataset.theme === 'dark' || (!r.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches); r.dataset.theme = d ? 'light' : 'dark'; };
  const small = () => matchMedia('(max-width:900px)').matches;
  $('menu').onclick = () => document.body.classList.toggle('side-open');
  const _ingest = ingest; ingest = async function (f) { await _ingest(f); if (small()) { document.body.classList.remove('side-open'); window.scrollTo(0, 0); } };
  render();
  window.__promo = { st, E, ingest };
})();
