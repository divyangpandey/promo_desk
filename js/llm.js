/* Optional LLM re-scoring, called straight from the browser with a key you paste in.
   The key lives only in memory for this tab. Anything you re-score is sent to the provider you pick. */
(function (root) {
  const SYSTEM = `You are a short-form video editor picking PROMO clips (20-60s) for a vertical microdrama show, to be posted on Instagram/TikTok/YouTube Shorts to pull in NEW viewers who have never seen the show. A great promo (1) opens on a hook in the first 3 seconds that stops a scrolling viewer (slap, reveal, shocking line), (2) ends on an unresolved cliffhanger, (3) makes sense on its own with no prior context. Judge ONLY from the transcript given. Be strict: tender/expository/resolved moments score low. Reply with JSON only.`;
  const SCHEMA = `Return JSON: {"hook_score":0-10,"hook":"the exact opening line/beat","cliffhanger_score":0-10,"cliffhanger":"the exact closing line/beat","standalone_score":0-10,"needs_context":true|false,"why":"one sentence on why this works as a promo","problem":"biggest weakness, or 'none'"}`;
  const E = root.Engine;

  function buildPrompt(ep, c, nextEp) {
    let ctx = `Episode ${ep.number} logline: ${ep.logline}\n`;
    if (nextEp) ctx += `Next episode's continuity note (shows if this ep's ending is a true cliffhanger): ${nextEp.continuity}\n`;
    const rows = ep.events.filter(e => e.end > c.start + 0.05 && e.start < c.end - 0.05).map(e => {
      if (e.kind === 'DIALOGUE') return `[${E.fmt(e.start)}] ${e.speaker} (${e.tone}): "${e.text}"`;
      if (e.kind === 'CAMERA') return `[${E.fmt(e.start)}] (shot) ${e.text.slice(0, 110)}`;
      return `[${E.fmt(e.start)}] (${e.kind.toLowerCase()}) ${e.text.slice(0, 220)}`;
    }).join('\n');
    return `${ctx}\nCANDIDATE CLIP ${E.fmt(c.start)} -> ${E.fmt(c.end)} (${c.dur}s). Episode runs ${E.fmt(ep.duration)}.\nTranscript:\n${rows}\n\n${SCHEMA}`;
  }

  async function post(url, headers, body) {
    let last;
    for (let k = 0; k < 3; k++) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
        if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
        return await r.json();
      } catch (e) { last = e; await new Promise(res => setTimeout(res, 800 * 2 ** k)); }
    }
    throw last;
  }

  async function call(cfg, prompt) {
    if (cfg.provider === 'anthropic') {
      const r = await post('https://api.anthropic.com/v1/messages',
        { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        { model: cfg.model, max_tokens: 500, system: SYSTEM, messages: [{ role: 'user', content: prompt }] });
      return r.content[0].text;
    }
    if (cfg.provider === 'openai') {
      const base = (cfg.base || 'https://api.openai.com/v1').replace(/\/$/, '');
      const r = await post(base + '/chat/completions', { authorization: 'Bearer ' + cfg.key },
        { model: cfg.model, max_tokens: 500, messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: prompt }] });
      return r.choices[0].message.content;
    }
    if (cfg.provider === 'gemini') {
      const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.key)}`, {},
        { systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] });
      return r.candidates[0].content.parts[0].text;
    }
    throw new Error('unknown provider');
  }

  function parseJson(txt) {
    const m = txt.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('no JSON in reply');
    const j = JSON.parse(m[0]);
    const n = v => Math.max(0, Math.min(10, Number(v) || 0));
    return { hook_score: n(j.hook_score), cliffhanger_score: n(j.cliffhanger_score), standalone_score: n(j.standalone_score),
      needs_context: !!j.needs_context, why: String(j.why || ''), problem: String(j.problem || ''), hook: String(j.hook || ''), cliffhanger: String(j.cliffhanger || '') };
  }

  async function rescore(cfg, ep, c, nextEp) { return parseJson(await call(cfg, buildPrompt(ep, c, nextEp))); }
  root.PromoLLM = { rescore, parseJson, buildPrompt };
})(typeof self !== 'undefined' ? self : this);
if (typeof module !== 'undefined') module.exports = (typeof self !== 'undefined' ? self : this).PromoLLM;
