/* Promo Desk engine: parse Kuku-format screenplays, generate candidate clips, score, select.
   Pure functions, no DOM, runs in the browser and in Node (tests/parity.js). */
(function (root) {
  const TS = '\\((\\d+):(\\d+(?:\\.\\d+)?)\\)';
  const RE_TIME = new RegExp('Start:\\s*' + TS + '\\s*\\|\\s*End:\\s*' + TS);
  const RE_LABEL = /^\*\*(.+?):\*\*\s*$/;
  const RE_SCENE = /^SCENE\s+(\d+)\s*$/i;
  const RE_HEAD = /^scene heading:\s*(.*)$/i;
  const KINDS = new Set(['CAMERA', 'ACTION', 'SOUND FX']);
  // optional per-show alias map: only affects the "distinct speakers" signal
  const ALIASES = {
    'LADY IN GOLD GOWN': 'CLARISSA', 'FORMER GROOM': 'GERALD', 'MYSTERIOUS BEARDED MAN': 'ALEXANDER',
    'SCARRED BEARDED MAN': 'ALEXANDER', 'BEARDED STRANGER': 'ALEXANDER', 'MATRIARCH': 'LADY ASHCROFT',
  };
  const NON_TONE = new Set(['O.S.', 'V.O.', 'O.S. / CONTINUES', 'OFF-SCREEN', 'CONTINUES', 'CONTINUING', 'OFF-SCREEN VOICE']);

  const MIN_LEN = 20, MAX_LEN = 60;
  const DEFAULT_W = { hook: 0.35, cliff: 0.35, stand: 0.20, pace: 0.10 };
  const SEVERE = ['weak_opening_line', 'opens_mid_conversation', 'needs_previous_episode_context'];

  const SHOCK = ['disown', 'revoked', 'dead to', 'stole', 'planted', 'gallows', 'hang', 'arrest', 'blood', 'fire', 'kill', 'betray', 'impossible', 'who sent', 'wrong answer', 'married', 'marry', 'husband and wife', 'changed my mind', 'not anymore', 'turn around', 'dead', 'thief', 'poison', 'prisoner', 'vow', 'swore', 'secret', 'duke', 'wasting', 'hide', 'liar', 'never going', 'nothing to offer', 'worthless', 'beggar'];
  const PHYS = ['slap', 'shove', 'snatch', 'wrench', 'fling', 'hurl', 'smash', 'crash', 'lunge', 'scream', 'kneel', 'drops onto', 'grab', 'kick', 'burst', 'slam', 'tackle', 'shatter', 'rip', 'stab', 'collapse', 'raise', 'hoist', 'pull', 'charge', 'blood'];
  const HIGH = ['shout', 'scream', 'furious', 'venom', 'outrag', 'desperate', 'gasp', 'livid', 'roar', 'snarl', 'threat', 'menac', 'lethal', 'cruel', 'gloat', 'mock', 'sinister', 'panic', 'terrif', 'shock', 'enraged', 'sadistic', 'taunt', 'cold'];
  const LOW = ['gentle', 'soft', 'tender', 'quiet', 'warm', 'peace', 'reflective', 'content', 'grateful', 'fond', 'sincere', 'playful', 'amused'];
  const RESOLVED = ['fade', 'peaceful', 'tender', 'relief', 'embrace', 'thank', 'serene', 'contented', 'gentle', 'safe', 'sunlight', 'warm', 'settles', 'smiles', 'laugh', 'goodbye'];
  const THREAT = ['?', '...', 'will', 'hang', 'gallows', 'arrest', 'blood', 'dead', 'kill', 'search', 'who', 'what are you going', 'vow', 'proof', 'revenge', 'vengeance', 'impossible', 'where'];
  const CTX = ['wife', 'husband', 'father', 'mother', 'daughter', 'sister', 'family', 'wedding', 'marry', 'betray', 'disown', 'beggar', 'duke', 'ledger'];
  const WEAKOPEN = /^\W*(a+h+|a+r+g+h+|no|stop|please|alexander|juliana|gerald|yes|what)\W*$/i;
  const CONJ = /^(and|but|so|then|because|which|or|yet|still|perhaps|that|it|he|she|they)\b/i;
  const CLIFF_NOTE = /cliffhanger|freeze-frame|heart-stopping|abrupt|suspense|sting\b/i;

  const hits = (text, words) => { const t = text.toLowerCase(); let n = 0; for (const w of words) if (t.includes(w)) n++; return n; };
  const sec = (m, s) => parseInt(m, 10) * 60 + parseFloat(s);
  const clamp = x => Math.max(0, Math.min(10, x));
  const r1 = x => Math.round(x * 10) / 10;

  function fmt(t) {
    t = r1(t); const m = Math.floor(t / 60); const s = t - 60 * m;
    return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
  }

  function canon(name) {
    const n0 = name.trim().toUpperCase();
    let n = ALIASES[n0] !== undefined ? n0 : n0.replace(/^(THE|LADY|LORD)\s+/, '');
    n = n.replace(/^THE\s+/, '');
    return ALIASES[n] || ALIASES[n0] || n;
  }

  function parseText(text, name) {
    const lines = text.split(/\r?\n/);
    const ep = { number: 0, logline: '', continuity: '', name: name || '', events: [], duration: 0 };
    let scene = 0, heading = '', i = 0, inBody = false;
    while (i < lines.length) {
      const ln = lines[i].trim();
      if (!inBody) {
        const up = ln.toUpperCase();
        if (up.startsWith('EPISODE NUMBER:')) { const m = ln.match(/(\d+)/); if (m) ep.number = parseInt(m[1], 10); }
        else if (up.startsWith('EPISODE LOGLINE:')) ep.logline = ln.slice(ln.indexOf(':') + 1).trim();
        else if (up.startsWith('CONTINUITY NOTES:')) ep.continuity = ln.slice(ln.indexOf(':') + 1).trim();
        else if (ln.startsWith('--- SCRIPT START')) inBody = true;
        i++; continue;
      }
      const ms = ln.match(RE_SCENE); if (ms) scene = parseInt(ms[1], 10);
      const mh = ln.match(RE_HEAD); if (mh) heading = mh[1].trim();
      const ml = ln.match(RE_LABEL);
      if (ml && i + 1 < lines.length) {
        const mt = lines[i + 1].match(RE_TIME);
        if (mt) {
          const label = ml[1];
          const nm = label.split(/\s*\(/)[0].trim();
          const parens = [...label.matchAll(/\(([^)]*)\)/g)].map(x => x[1]);
          const tone = parens.filter(p => p.trim() && !NON_TONE.has(p.trim().toUpperCase())).join(', ');
          let j = i + 2; const txt = [];
          while (j < lines.length && lines[j].trim() && !lines[j].startsWith('**') && !RE_SCENE.test(lines[j].trim()) && !lines[j].startsWith('---')) { txt.push(lines[j].trim()); j++; }
          const body = txt.join(' ').trim().replace(/^"+|"+$/g, '').trim();
          const kind = KINDS.has(nm.toUpperCase()) ? nm.toUpperCase() : 'DIALOGUE';
          ep.events.push({ ep: ep.number, kind, speaker: kind === 'DIALOGUE' ? canon(nm) : '', tone, text: body,
            start: sec(mt[1], mt[2]), end: sec(mt[3], mt[4]), scene, heading });
          i = j; continue;
        }
      }
      i++;
    }
    ep.events.sort((a, b) => a.start - b.start || a.end - b.end);
    ep.events.forEach(e => { ep.duration = Math.max(ep.duration, e.end); });
    return ep;
  }

  function genCandidates(ep, minLen = MIN_LEN, maxLen = MAX_LEN) {
    const shots = ep.events.filter(e => e.kind === 'CAMERA');
    const dlg = ep.events.filter(e => e.kind === 'DIALOGUE');
    const rd = x => Math.round(x * 100) / 100;
    const starts = [...new Set(shots.map(s => rd(s.start)))].sort((a, b) => a - b);
    const ends = [...new Set(shots.map(s => rd(s.end)))].sort((a, b) => a - b);
    const out = [];
    for (const t0 of starts) for (const t1 of ends) {
      const L = t1 - t0;
      if (L < minLen) continue;
      if (L > maxLen) break;
      if (dlg.some(d => (d.start < t0 - 0.05 && d.end > t0 + 0.35) || (d.start < t1 - 0.35 && d.end > t1 + 0.35))) continue;
      if (dlg.filter(d => t0 - 0.05 <= d.start && d.start < t1).length < 4) continue;
      out.push([t0, t1]);
    }
    return out;
  }

  const nextIsCliff = (ep, by) => { const n = by[ep.number + 1]; return !!(n && n.continuity.toLowerCase().includes('cliffhanger')); };

  function features(ep, t0, t1, by) {
    const evs = ep.events.filter(e => e.end > t0 + 0.05 && e.start < t1 - 0.05);
    const dl = evs.filter(e => e.kind === 'DIALOGUE');
    const head = evs.filter(e => e.start < t0 + 3.5);
    const tail = evs.filter(e => e.end > t1 - 6.0);
    const headTxt = head.filter(e => e.kind !== 'CAMERA').map(e => e.text).join(' ');
    const tailTxt = tail.map(e => e.text).join(' ');
    const headDl = head.filter(e => e.kind === 'DIALOGUE');
    const first = dl[0] || null, last = dl[dl.length - 1] || null;
    const atEnd = t1 >= ep.duration - 1.5;
    const words = dl.reduce((a, e) => a + e.text.split(/\s+/).filter(Boolean).length, 0);
    let maxGap = 0, cur = t0;
    for (const d of [...dl].sort((a, b) => a.start - b.start)) { maxGap = Math.max(maxGap, d.start - cur); cur = Math.max(cur, d.end); }
    maxGap = Math.max(maxGap, t1 - cur);
    const endTxt = ep.events.filter(e => e.start > ep.duration - 8).map(e => e.text).join(' ');
    const hd0 = headDl[0];
    return {
      first, last, n_dlg: dl.length, speakers: new Set(dl.map(d => d.speaker)).size,
      shock: hits(headTxt, SHOCK), phys: hits(head.filter(e => e.kind !== 'DIALOGUE').map(e => e.text).join(' '), PHYS),
      high_head: hits(headDl.slice(0, 1).map(e => e.tone).join(' '), HIGH), low_head: hits(headDl.slice(0, 1).map(e => e.tone).join(' '), LOW),
      punct_head: hd0 && /[!?]/.test(hd0.text) ? 1 : 0,
      short_head: hd0 && hd0.text.split(/\s+/).filter(Boolean).length <= 9 ? 1 : 0,
      weak_open: hd0 && WEAKOPEN.test(hd0.text.trim()) ? 1 : 0,
      conj_start: first && CONJ.test(first.text.trim()) ? 1 : 0,
      tail_threat: hits(tailTxt, THREAT), tail_high: hits(tail.filter(e => e.kind === 'DIALOGUE').map(e => e.tone).join(' '), HIGH),
      tail_phys: hits(tail.filter(e => e.kind !== 'DIALOGUE').map(e => e.text).join(' '), PHYS),
      tail_resolved: hits(tailTxt, RESOLVED),
      last_open: last && /(\?|\.\.\.|!)$/.test(last.text.trimEnd()) ? 1 : 0,
      at_end: atEnd ? 1 : 0, end_cliff_note: atEnd && CLIFF_NOTE.test(endTxt) ? 1 : 0,
      next_cliff: atEnd && nextIsCliff(ep, by) ? 1 : 0,
      ctx: hits(dl.map(e => e.text).join(' '), CTX), wps: words / (t1 - t0), max_gap: maxGap,
      starts_ep: t0 < 3.0 && ep.number !== 1 && ep.continuity.toLowerCase().startsWith('picks up') ? 1 : 0,
      ep1_open: ep.number === 1 && t0 < 12 ? 1 : 0, dur: t1 - t0,
    };
  }

  // every term that moves a score is recorded, so the UI can show *why* a clip scored what it did
  function scoreParts(f) {
    const H = [['base', 2]], C = [['base', 1.5]], S = [['base', 5]], P = [['base', 10]];
    const add = (arr, label, v) => { if (v) arr.push([label, v]); };
    add(H, 'shock words in first 3.5s', 1.5 * Math.min(f.shock, 2));
    add(H, 'physical beat in first 3.5s', 1.2 * Math.min(f.phys, 2));
    add(H, 'high-intensity delivery', 1.0 * Math.min(f.high_head, 2));
    add(H, '!/? in opening line', 0.6 * f.punct_head);
    add(H, 'short opening line', 0.5 * f.short_head);
    add(H, 'tender opening tone', (f.low_head > 0 && f.high_head === 0) ? -1.5 : 0);
    add(H, 'starts mid-sentence (conjunction)', -1.5 * f.conj_start);
    add(H, 'no dialogue at open', f.n_dlg ? 0 : -1);
    add(C, 'last line open/unfinished', 2.0 * f.last_open);
    add(C, 'threat/question words at end', 0.8 * Math.min(f.tail_threat, 3));
    add(C, 'high-intensity delivery at end', 1.2 * Math.min(f.tail_high, 2));
    add(C, 'physical beat at end', 1.2 * Math.min(f.tail_phys, 2));
    add(C, 'next episode opens on this cliffhanger', 2.5 * f.next_cliff);
    add(C, 'episode ends on a held cliffhanger beat', 3.0 * f.end_cliff_note);
    add(C, 'ending reads as resolved', (f.tail_resolved > 0 && !f.next_cliff) ? -2 : 0);
    add(S, 'two or more speakers', f.speakers >= 2 ? 1 : 0);
    add(S, 'story-context words (family, wedding…)', f.ctx >= 2 ? 1 : 0);
    add(S, 'episode 1 opening (nothing to miss)', 1.0 * f.ep1_open);
    add(S, 'continues previous episode', -2.0 * f.starts_ep);
    add(S, 'starts mid-sentence', -1.5 * f.conj_start);
    add(S, 'single speaker', f.speakers < 2 ? -1 : 0);
    add(P, 'slow dialogue', -6 * Math.max(0, 2.0 - f.wps) / 2.0);
    add(P, 'dead air gap', -1.5 * Math.max(0, f.max_gap - 5));
    add(P, f.dur >= 30 && f.dur <= 55 ? 'sweet-spot length' : 'too short', f.dur >= 30 && f.dur <= 55 ? 0.8 : (f.dur < 26 ? -1.5 : 0));
    const sum = a => a.reduce((x, y) => x + y[1], 0);
    let hook = sum(H);
    let capped = false;
    if (f.low_head && !f.high_head && hook > 4) { hook = 4; capped = true; }
    if (capped) H.push(['capped: tender opening cannot be a scroll-stopper', 4 - sum(H)]);
    return { s: { hook: clamp(hook), cliff: clamp(sum(C)), stand: clamp(sum(S)), pace: clamp(sum(P)) }, parts: { hook: H, cliff: C, stand: S, pace: P } };
  }

  function qcFlags(f, s) {
    const fl = [];
    if (s.hook < 4.5) fl.push('weak_hook');
    if (s.cliff < 4.5) fl.push('weak_cliffhanger');
    if (f.conj_start) fl.push('opens_mid_conversation');
    if (f.weak_open) fl.push('weak_opening_line');
    if (f.starts_ep) fl.push('needs_previous_episode_context');
    if (f.speakers < 2) fl.push('single_speaker');
    if (f.tail_resolved && !f.next_cliff) fl.push('ends_on_resolution');
    if (f.max_gap > 6) fl.push('dead_air');
    if (f.wps < 1.2) fl.push('slow_pacing');
    return fl;
  }

  const short = (t, n = 140) => t.length <= n ? t : t.slice(0, n - 1).trimEnd() + '…';
  const title = s => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

  function describe(f, ep) {
    const fl = f.first, ll = f.last;
    const hook = fl ? `${title(fl.speaker)}: "${short(fl.text)}" (${fl.tone || 'neutral'})` : 'no dialogue at open';
    const cliff = ll ? `${title(ll.speaker)}: "${short(ll.text)}" (${ll.tone || 'neutral'})` : 'n/a';
    const sig = [];
    if (f.shock || f.phys) sig.push('shock/physical beat in first 3s');
    if (f.high_head) sig.push('high-intensity delivery at open');
    if (f.next_cliff) sig.push(`episode-ending cliffhanger (Ep ${ep.number + 1} opens on it)`);
    else if (f.end_cliff_note) sig.push('episode ends on a held freeze/cliffhanger beat');
    if (f.last_open) sig.push('last line is open/unfinished');
    if (f.speakers >= 3) sig.push(`${f.speakers} speakers = clear conflict`);
    return { hook, cliff, why: 'Signals: ' + (sig.length ? sig.join('; ') : 'generic dramatic window') + '.' };
  }

  function buildCandidate(ep, t0, t1, by) {
    const f = features(ep, t0, t1, by);
    const { s, parts } = scoreParts(f);
    const d = describe(f, ep);
    return { id: ep.number + '@' + t0 + '-' + t1, ep: ep.number, start: t0, end: t1, dur: r1(t1 - t0), s, parts, flags: qcFlags(f, s), f, ...d };
  }

  function candidatesForEpisode(ep, by, minLen = MIN_LEN, maxLen = MAX_LEN) {
    return genCandidates(ep, minLen, maxLen).map(([a, b]) => buildCandidate(ep, a, b, by));
  }

  // effective scores: an LLM verdict (if present) replaces hook/cliff/standalone; pacing stays rule-based
  function effective(c) {
    if (!c.llm) return { s: c.s, flags: c.flags };
    const s = { hook: c.llm.hook_score, cliff: c.llm.cliffhanger_score, stand: c.llm.standalone_score, pace: c.s.pace };
    const flags = c.flags.filter(x => x !== 'weak_hook' && x !== 'weak_cliffhanger');
    if (s.hook < 4.5) flags.push('weak_hook');
    if (s.cliff < 4.5) flags.push('weak_cliffhanger');
    if (c.llm.needs_context && !flags.includes('needs_previous_episode_context')) flags.push('needs_previous_episode_context');
    return { s, flags };
  }

  function total(c, W = DEFAULT_W) {
    const { s, flags } = effective(c);
    const sev = SEVERE.filter(x => flags.includes(x)).length;
    return W.hook * s.hook + W.cliff * s.cliff + W.stand * s.stand + W.pace * s.pace - sev;
  }

  const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)) / Math.min(a.dur, b.dur);

  function select(cands, k, W = DEFAULT_W, maxOverlap = 0.2) {
    const scored = cands.map(c => [c, total(c, W)]).sort((a, b) => b[1] - a[1]);
    const out = [];
    for (const [c, t] of scored) {
      if (out.every(o => overlap(c, o) <= maxOverlap)) out.push(c);
      if (out.length >= k) break;
    }
    return out;
  }

  function transcript(ep, t0, t1) {
    return ep.events.filter(e => e.end > t0 + 0.05 && e.start < t1 - 0.05 && e.kind !== 'CAMERA')
      .map(e => ({ t: e.start, kind: e.kind, speaker: e.speaker, tone: e.tone, text: e.text }));
  }

  const api = { parseText, genCandidates, features, scoreParts, qcFlags, buildCandidate, candidatesForEpisode, effective, total, select, overlap,
    transcript, fmt, DEFAULT_W, SEVERE, MIN_LEN, MAX_LEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
