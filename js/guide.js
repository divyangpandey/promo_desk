(function () {
  const E = Engine, $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const eps = DEMO_EPISODES.map(d => E.parseText(d.text, d.name)), by = Object.fromEntries(eps.map(e => [e.number, e]));
  const ep1 = eps[0];
  let step = 0, minLen = 20, maxLen = 60, selIdx = 0, W = { ...E.DEFAULT_W };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('pd.' + k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('pd.' + k, JSON.stringify(v)); } catch (e) {} } };

  const bar = (l, v) => `<div>${l} ${v.toFixed(1)}<i><b style="width:${v * 10}%"></b></i></div>`;
  const barsOf = s => `<div class="bars">${bar('hook', s.hook)}${bar('cliffhanger', s.cliff)}${bar('standalone', s.stand)}${bar('pacing', s.pace)}</div>`;
  const partsOf = c => ['hook', 'cliff', 'stand', 'pace'].map(k => `<div><h4>${{ hook: 'hook', cliff: 'cliffhanger', stand: 'standalone', pace: 'pacing' }[k]}</h4><ul>${c.parts[k].map(([l, v]) => `<li><span>${esc(l)}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}</b></li>`).join('')}</ul></div>`).join('');

  // ---------- stepper ----------
  function s0() {
    const rows = ep1.events.slice(0, 14).map(e => `<tr><td>${E.fmt(e.start)}–${E.fmt(e.end)}</td><td>${e.kind}</td><td>${esc(e.speaker)}</td><td>${esc(e.tone)}</td><td>${esc(e.text.slice(0, 70))}</td></tr>`).join('');
    return `<p>Every block in the screenplay (<code>**LABEL (tone):**</code> + <code>Start | End</code> + text) becomes an event with a kind, speaker, tone and exact times. Episode 1 parsed into <b>${ep1.events.length}</b> events running <b>${E.fmt(ep1.duration)}</b>. First 14:</p><div class="tbl"><table><tr><th>time</th><th>kind</th><th>speaker</th><th>tone</th><th>text</th></tr>${rows}</table></div>
      <p style="color:var(--mute);font-size:13px">Why bother: the timestamps are what let a clip start and end exactly on a shot boundary instead of an arbitrary second.</p>`;
  }
  function funnel(ep) {
    const shots = ep.events.filter(e => e.kind === 'CAMERA'), dlg = ep.events.filter(e => e.kind === 'DIALOGUE'), rd = x => Math.round(x * 100) / 100;
    const starts = [...new Set(shots.map(s => rd(s.start)))].sort((a, b) => a - b), ends = [...new Set(shots.map(s => rd(s.end)))].sort((a, b) => a - b);
    let inRange = 0, cut = 0, few = 0;
    for (const t0 of starts) for (const t1 of ends) { const L = t1 - t0; if (L < minLen || L > maxLen) continue; inRange++;
      if (dlg.some(d => (d.start < t0 - 0.05 && d.end > t0 + 0.35) || (d.start < t1 - 0.35 && d.end > t1 + 0.35))) { cut++; continue; }
      if (dlg.filter(d => t0 - 0.05 <= d.start && d.start < t1).length < 4) { few++; continue; } }
    return { starts: starts.length, ends: ends.length, inRange, cut, few, ok: inRange - cut - few };
  }
  function s1() {
    const f = funnel(ep1);
    return `<p>A clip may only start at a shot start and end at a shot end, within the length range. Move the sliders and watch the funnel.</p>
      <div class="row"><label>min</label><input type="range" id="g_mn" min="10" max="40" value="${minLen}"><output>${minLen}s</output></div>
      <div class="row"><label>max</label><input type="range" id="g_mx" min="30" max="90" value="${maxLen}"><output>${maxLen}s</output></div>
      <div class="kpi"><div><b>${f.starts}×${f.ends}</b><span>start × end boundaries</span></div><div><b>${f.inRange}</b><span>within ${minLen}–${maxLen}s</span></div><div><b>−${f.cut}</b><span>cut a line mid-sentence</span></div><div><b>−${f.few}</b><span>fewer than 4 dialogue lines</span></div><div><b style="color:var(--red)">${f.ok}</b><span>real candidates</span></div></div>
      <p style="color:var(--mute);font-size:13px">On the real 50-episode pack this is the step that does the heavy lifting: thousands of possible windows become a few hundred legal ones per episode, all scored by rules in milliseconds, with no LLM call.</p>`;
  }
  function cands() { return E.candidatesForEpisode(ep1, by, minLen, maxLen).sort((a, b) => E.total(b, W) - E.total(a, W)); }
  function s2() {
    const cs = cands().slice(0, 12); if (selIdx >= cs.length) selIdx = 0; const c = cs[selIdx];
    if (!c) return '<p>No candidates at these lengths. Widen them in step 2.</p>';
    return `<p>Pick a candidate. Each of the four scores is a base value plus named adjustments, so you can see exactly what pushed it up or down.</p>
      <select id="g_sel">${cs.map((x, i) => `<option value="${i}" ${i === selIdx ? 'selected' : ''}>${E.fmt(x.start)}–${E.fmt(x.end)} · total ${E.total(x, W).toFixed(2)}</option>`).join('')}</select>
      ${barsOf(c.s)}<div class="q"><span>Hook</span><br>${esc(c.hook)}</div><div class="q"><span>Cliffhanger</span><br>${esc(c.cliff)}</div>
      <div>${c.flags.map(f => `<span class="tag ${E.SEVERE.includes(f) ? 'sev' : ''}">${f.replace(/_/g, ' ')}</span>`).join('')}</div><div class="parts">${partsOf(c)}</div>`;
  }
  function s3() {
    const pk = []; for (const ep of eps) pk.push(...E.select(E.candidatesForEpisode(ep, by, minLen, maxLen), 2, W)); pk.sort((a, b) => E.total(b, W) - E.total(a, W));
    const sl = (k, l) => `<div class="row"><label>${l}</label><input type="range" data-w="${k}" min="0" max="100" value="${W[k] * 100}"><output>${W[k].toFixed(2)}</output></div>`;
    return `<p>Drag a weight: the order below changes. That is the knob a human editor controls. Picks within an episode may overlap by at most 20%, so you never get five copies of one scene.</p>${sl('hook', 'hook')}${sl('cliff', 'cliffhanger')}${sl('stand', 'standalone')}${sl('pace', 'pacing')}
      ${pk.map((c, i) => `<div class="card"><div class="top"><span class="rk">${i + 1}</span><span class="ep">Episode ${c.ep}</span><span class="tc">${E.fmt(c.start)} → ${E.fmt(c.end)}</span><span class="sc">${E.total(c, W).toFixed(2)}</span></div>${barsOf(E.effective(c).s)}<div class="q"><span>Hook</span><br>${esc(c.hook)}</div><div class="q"><span>Cliffhanger</span><br>${esc(c.cliff)}</div></div>`).join('')}`;
  }
  function stepRender() {
    $('stepview').innerHTML = [s0, s1, s2, s3][step]();
    document.querySelectorAll('#steps button').forEach(b => b.classList.toggle('on', +b.dataset.s === step));
    const mn = $('g_mn'), mx = $('g_mx'); if (mn) { mn.oninput = () => { minLen = +mn.value; stepRender(); }; mx.oninput = () => { maxLen = +mx.value; stepRender(); }; }
    const sel = $('g_sel'); if (sel) sel.onchange = () => { selIdx = +sel.value; stepRender(); };
    document.querySelectorAll('[data-w]').forEach(r => r.oninput = () => { W[r.dataset.w] = r.value / 100; const y = scrollY; stepRender(); scrollTo(0, y); });
  }
  document.querySelectorAll('#steps button').forEach(b => b.onclick = () => { step = +b.dataset.s; stepRender(); });

  // ---------- hook playground ----------
  const best = E.select(E.candidatesForEpisode(ep1, by, 20, 60), 1)[0];
  const firstEv = ep1.events.find(e => e.kind === 'DIALOGUE' && e.end > best.start + 0.05);
  function hookPg(line, tone) {
    const clone = JSON.parse(JSON.stringify(ep1)); const ev = clone.events.find(e => e.start === firstEv.start && e.kind === 'DIALOGUE'); ev.text = line; ev.tone = tone;
    const c = E.buildCandidate(clone, best.start, best.end, { ...by, 1: clone });
    $('hookout').innerHTML = `<div class="bars" style="grid-template-columns:1fr"><div>hook score ${c.s.hook.toFixed(1)} / 10<i style="height:8px"><b style="height:8px;width:${c.s.hook * 10}%;background:var(--red)"></b></i></div></div><div class="parts" style="grid-template-columns:1fr;max-width:420px"><div><ul>${c.parts.hook.map(([l, v]) => `<li><span>${esc(l)}</span><b class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}</b></li>`).join('')}</ul></div></div><div>${c.flags.map(f => `<span class="tag ${E.SEVERE.includes(f) ? 'sev' : ''}">${f.replace(/_/g, ' ')}</span>`).join('')}</div>`;
  }
  $('hookpg').innerHTML = `<div class="row"><label>line</label><input type="text" id="hl" value="${esc(firstEv.text)}"></div><div class="row"><label>delivery</label><input type="text" id="ht" value="${esc(firstEv.tone)}"></div>
    <div class="act"><button class="g sm" data-ex="Aaargh!|Pained">Aaargh! (weak opener)</button><button class="g sm" data-ex="And then he told me the secret.|Gentle, Quiet">mid-sentence, gentle</button><button class="g sm" data-ex="You planted the blood on my hands!|Furious, Shouting">planted blood, shouted</button></div><div id="hookout"></div>
    <p style="font-size:13px;color:var(--mute)">Clip ${E.fmt(best.start)}–${E.fmt(best.end)} of demo episode 1. Try a tender tone and watch the hook get capped at 4.0: a quiet opening can't stop a scroll.</p>`;
  const hu = () => hookPg($('hl').value, $('ht').value); $('hl').oninput = $('ht').oninput = hu;
  document.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => { const [l, t] = b.dataset.ex.split('|'); $('hl').value = l; $('ht').value = t; hu(); }); hu();

  // ---------- accordions ----------
  const faq = (id, items) => { $(id).innerHTML = items.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join(''); };
  faq('faq-scores', [
    ['Hook (weight 0.35)', 'Looks only at the first 3.5 seconds. Rewards shock words, physical actions (slap, grab, burst), high-intensity delivery, a short punchy opening line. Penalises a line that starts mid-sentence ("And then…"), weak openers ("Aaargh!", a bare name), and tender tones, which cap the hook at 4.0.'],
    ['Cliffhanger (0.35)', 'Looks at the last 6 seconds. Rewards an unfinished or questioning last line, threat words, intense delivery, a physical beat. The strongest signal is external: if the <em>next</em> episode\'s continuity note says it "picks up" from a cliffhanger, this ending is a confirmed one. A resolved ending (relief, embrace, goodbye) is penalised.'],
    ['Standalone (0.20)', 'Would a stranger follow it? More points for two or more speakers and story-context words (family, wedding, betrayal). Points off if the clip continues the previous episode or starts mid-sentence.'],
    ['Pacing (0.10)', 'Words per second, dead air, and length. 30–55 seconds is the sweet spot.'],
    ['Severe flags', 'weak opening line, opens mid-conversation, needs previous episode context. Each subtracts a full point from the total, because they mean a cold viewer is lost in the first seconds.'],
    ['Why rules <em>and</em> an LLM?', 'Rules are fast, free and explainable, so they can score every possible window. An LLM understands tone and story, so it re-scores only the shortlist. When they disagree by 3+ points the Desk flags it, and those are the clips most worth a human look.']]);
  faq('faq-fails', [
    ['Loudest line wins the hook', 'Shouty, shock-word-heavy openings rank high even when they make no sense without context. The rules can measure intensity, not meaning.'],
    ['An open last line is not always a cliffhanger', 'A line ending in "?" or "!" looks open. The top-ranked clip in one episode ends on a reaction shot, not on a question the viewer needs answered. Only 5 of 49 episode endings could be confirmed by the next episode\'s note.'],
    ['Mid-episode windows can outrank true cliffhangers', 'A strong mid-episode scene can out-score the real ending of the same episode. A pocket-watch reveal at the end of one episode ranked below an earlier window.'],
    ['Near-duplicates', 'Even with the 20% overlap cap, two picks can come from the same scene with different trim points.'],
    ['False alarms', '"dead air" and "slow pacing" fire on action sequences that are silent on purpose.'],
    ['Templated "why"', 'The rules-only explanation is built from signals, so it reads samey. The LLM pass writes a real sentence.'],
    ['No multi-segment promos', 'The brief allows stitching clips; this version picks one contiguous window. Listed as a limitation, not hidden.']]);
  const scale = [['Check the timestamp format', 'Same <code>**LABEL (tone):**</code> + <code>Start | End</code> layout? If not, only <code>parseText</code> in js/engine.js needs changing.'], ['Add character aliases (optional)', 'The ALIASES map in engine.js only affects the "distinct speakers" signal.'], ['Review the keyword lists', 'SHOCK, PHYS, HIGH, LOW, RESOLVED are tuned to period melodrama. A thriller or romcom needs its own words. Or lean on the LLM.'], ['Run on 5 episodes, read every pick', 'Mark ✓/✗ in the Desk. If precision is poor, change the lists before scaling.'], ['Turn on the LLM for the top N', 'Cost grows with N, not with the number of candidate windows.']];
  const chk = (id, list, key) => { const saved = store.get(key, {}); $(id).innerHTML = list.map(([t, d], i) => `<label><input type="checkbox" data-i="${i}" ${saved[i] ? 'checked' : ''}><span><b>${t}</b><br><span style="color:var(--mute);font-size:13px">${d || ''}</span></span></label>`).join('');
    $(id).querySelectorAll('input').forEach(c => c.onchange = () => { const s = store.get(key, {}); s[c.dataset.i] = c.checked; store.set(key, s); }); };
  chk('scale', scale, 'scale');
  chk('deploychk', [['Put the folder in a private place first', 'Never commit the Kuku episode files. They are only ever loaded in the browser, at runtime.'], ['Deploy and open the link in a private window', 'Confirms it works for someone who is not signed in to your host.'], ['Press "Try demo episodes", then upload 3 real ones', ''], ['Check deployment protection / sharing', 'Share the link only with the people who should see it.']], 'deploy');

  // ---------- deploy commands ----------
  const cmds = [['Vercel (CLI)', 'npm i -g vercel\nvercel login\nvercel --prod'], ['Vercel (dashboard)', 'Framework preset: Other · Build command: empty · Output directory: empty\nThen drag the promo-desk folder in.'], ['Netlify Drop', 'Go to app.netlify.com/drop and drag the folder in.'], ['Locally', 'cd promo-desk\npython3 -m http.server 8000\n# open http://localhost:8000']];
  $('cmds').innerHTML = cmds.map(([t, c], i) => `<div class="mono" style="font-size:11px;color:var(--mute);margin-top:10px">${t}</div><div class="copy"><pre>${esc(c)}</pre><button class="g sm" data-c="${i}">copy</button></div>`).join('');
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(cmds[+b.dataset.c][1]); b.textContent = 'copied'; } catch (e) { b.textContent = 'select + ctrl-c'; } setTimeout(() => b.textContent = 'copy', 1500); });

  const d = $('disc'); d.value = store.get('disc', ''); d.oninput = () => store.set('disc', d.value);
  $('theme').onclick = () => { const r = document.documentElement, dk = r.dataset.theme === 'dark' || (!r.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches); r.dataset.theme = dk ? 'light' : 'dark'; };
  stepRender();
})();
