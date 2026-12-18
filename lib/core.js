import crypto from 'node:crypto';
const E = process.env;

export const ACCESS = () => E.ACCESS_CODE || '3020';
export const wsecret = () => crypto.createHash('sha256').update(E.TELEGRAM_TOKEN || 'x').digest('hex').slice(0, 32);

export const L = {
  fit: "Today's fit", twist: 'The twist', care: 'Skin and hair', gap: 'Gap pick', regret: 'Regret Firewall',
  verdict: 'Verdict', against: 'The case against', for: 'The case for', costPerWear: 'Cost per wear', alternative: 'A smarter move',
  conflicts: 'Conflicts', why: 'Why it fits you', how_to_use: 'Where it goes',
  season: 'This season', trends: 'Trends scored for you', skip: 'Skip this one', buyNow: 'Worth buying now',
  look: 'The look', buy: 'What to buy', prep: 'Skin and hair prep', timeline: 'Timeline', answer: 'Result'
};
export const fmt = d => Object.entries(d).map(([k, v]) => `${L[k] || k}\n${v}`).join('\n\n');

/* ---------- cloud storage (Supabase Storage, no SQL needed) ---------- */
const B = 'drip';
const base = () => (E.SUPABASE_URL || '').replace(/\/+$/, '');
const hdr = () => { const h = { apikey: E.SUPABASE_KEY }; if ((E.SUPABASE_KEY || '').startsWith('eyJ')) h.Authorization = 'Bearer ' + E.SUPABASE_KEY; return h; };
async function ensure() {
  const r = await fetch(`${base()}/storage/v1/bucket`, { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: B, name: B, public: false }) });
  if (!r.ok) { const t = await r.text(); if (r.status !== 409 && !/exist|duplicate/i.test(t)) throw new Error(`Supabase storage ${r.status}: ${t.slice(0, 120)}`); }
}
export async function load() {
  if (!base() || !E.SUPABASE_KEY) throw new Error('SUPABASE_URL or SUPABASE_KEY is missing');
  const r = await fetch(`${base()}/storage/v1/object/authenticated/${B}/state.json`, { headers: hdr() });
  if (r.ok) return await r.json();
  if (r.status === 404 || r.status === 400) { await ensure(); return {}; }
  throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0, 120)}`);
}
export async function save(state) {
  for (let n = 0; n < 2; n++) {
    const r = await fetch(`${base()}/storage/v1/object/${B}/state.json`, { method: 'POST', headers: { ...hdr(), 'Content-Type': 'application/json', 'x-upsert': 'true' }, body: JSON.stringify(state) });
    if (r.ok) return;
    if (n === 0 && (r.status === 404 || r.status === 400)) { await ensure(); continue; }
    throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0, 120)}`);
  }
}

/* ---------- telegram ---------- */
export const tg = (id, text) => fetch(`https://api.telegram.org/bot${E.TELEGRAM_TOKEN}/sendMessage`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ chat_id: id, text: String(text).slice(0, 4000), disable_web_page_preview: true })
});

/* ---------- weather ---------- */
export async function weather(city) {
  try {
    const g = (await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city || 'New Delhi')}&count=1`, { signal: AbortSignal.timeout(3500) })).json()).results?.[0];
    if (!g) return 'unknown';
    const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&current=relative_humidity_2m&timezone=auto&forecast_days=1`, { signal: AbortSignal.timeout(3500) })).json();
    const d = j.daily;
    return `${g.name}: high ${d.temperature_2m_max[0]}C, low ${d.temperature_2m_min[0]}C, rain chance ${d.precipitation_probability_max[0]}%, UV ${d.uv_index_max[0]}, humidity ${j.current.relative_humidity_2m}%`;
  } catch { return 'unknown'; }
}

/* ---------- gemini ---------- */
const TMO = () => Number(E.GEMINI_TIMEOUT_MS) || 14000;
async function pickFlash() {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', { headers: { 'x-goog-api-key': E.GEMINI_API_KEY }, signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /flash/.test(m.name) && !/image|tts|live|audio|embed|thinking/.test(m.name)).map(m => m.name.replace('models/', ''));
  } catch { return []; }
}
async function gemini(prompt, t0 = Date.now()) {
  const tried = [], fails = [];
  const attempt = async m => {
    const left = 52000 - (Date.now() - t0);
    if (left < 3000) { fails.push(`${m}: out of time`); return null; }
    tried.push(m);
    const cfg = { temperature: 0.9, maxOutputTokens: 2048, responseMimeType: 'application/json' };
    if (/2\.5-flash/.test(m)) cfg.thinkingConfig = { thinkingBudget: 0 };
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
        method: 'POST', headers: { 'x-goog-api-key': E.GEMINI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: cfg }),
        signal: AbortSignal.timeout(Math.min(TMO(), left))
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) { const t = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join(''); if (t) return t; fails.push(`${m}: empty reply`); return null; }
      fails.push(`${m}: ${j.error?.message || 'HTTP ' + r.status}`.slice(0, 160));
      if (r.status === 401 || r.status === 403 || (r.status === 400 && /api key/i.test(j.error?.message || ''))) throw new Error('Gemini rejected the API key: ' + (j.error?.message || r.status));
    } catch (e) { if (/rejected the API key/.test(e.message)) throw e; fails.push(`${m}: ${e.name === 'TimeoutError' ? 'timed out' : e.message}`); }
    return null;
  };
  for (const m of [E.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-flash-latest'].filter(Boolean)) { const t = await attempt(m); if (t) return t; }
  for (const m of (await pickFlash()).filter(x => !tried.includes(x)).slice(0, 2)) { const t = await attempt(m); if (t) return t; }
  throw new Error('Gemini failed. ' + fails.join(' | '));
}

const RULES = 'Reply with ONLY a JSON object. Every value must be a plain-text string (no markdown, no nested objects or arrays). Be specific, concrete and never generic.';
function build(task, p, x, w) {
  const ctx = `Today: ${new Date().toDateString()}. Weather: ${w}.\nStyle DNA: ${JSON.stringify(p.dna || {})}\nWardrobe owned: ${(p.wardrobe || []).join('; ') || 'EMPTY'}\nCurrent routine: ${p.routine || 'not given'}`;
  if (task === 'fit') return `You are DRIP-OS, a sharp personal stylist. ${RULES}\n${ctx}\nKeys: "fit" (outfit built ONLY from owned items and why it suits today's weather; if wardrobe is EMPTY suggest one matching the DNA and say to add clothes, max 50 words), "twist" (one unexpected styling move that fits the DNA, max 30 words), "care" (2 skin and hair tips driven by today's UV and humidity, respecting the avoid list, max 40 words), "gap" (the ONE item to buy that unlocks the most new outfit combinations with what they own, estimate how many, within budget, max 40 words), "regret" (one-line honest argument AGAINST buying that gap item).`;
  if (task === 'regret') return `You are the Regret Firewall: an honest shopping devil's advocate. ${RULES}\n${ctx}\nThey want to buy: "${String(x.item).slice(0, 200)}" at price ${String(x.price).slice(0, 20)}.\nKeys: "verdict" (exactly BUY, WAIT or SKIP, a dash, then a 6-word reason), "against" (strongest case against, referencing what they already own, max 45 words), "for" (strongest honest case for, max 30 words), "costPerWear" (estimated wears per year and the resulting cost per wear), "alternative" (a smarter move, max 30 words). Be willing to say BUY when it is genuinely good.`;
  if (task === 'ingredients') return `You are a cosmetic-ingredient analyst. ${RULES}\n${ctx}\nProduct ingredient list or name: "${String(x.text).slice(0, 2500)}"\nKeys: "verdict" (exactly GOOD FIT, CAUTION or AVOID, a dash, then a short reason), "conflicts" (clashes with their routine or skin type, or "none found"), "why" (why it does or does not suit their skin/hair type and avoid list, max 45 words), "how_to_use" (AM or PM, which step, how often, max 35 words). Not medical advice; flag anything that needs a dermatologist.`;
  if (task === 'trends') return `You are a fashion and grooming trend analyst for India. ${RULES}\n${ctx}\nKeys: "season" (what season it is now in their city and what that means for dressing, max 30 words), "trends" (exactly 3 current trends for this season, each on its own line formatted "Trend name - fit score N% - one-line why", scored against their Style DNA), "skip" (one popular trend that does NOT suit them and why, max 30 words), "buyNow" (one thing worth buying now before prices rise or stock runs out, max 30 words).`;
  if (task === 'event') return `You are a personal stylist planning for an event. ${RULES}\n${ctx}\nEvent: "${String(x.text).slice(0, 300)}"\nKeys: "look" (the full look, using owned items where possible, max 50 words), "buy" (anything missing worth buying within budget, or "nothing needed", max 35 words), "prep" (skin and hair prep plan before the event, max 40 words), "timeline" (when to buy, try on and prep, as short lines).`;
  return null;
}

export async function run(task, p = {}, x = {}) {
  if (!E.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is missing in Vercel Environment Variables. Add it and redeploy.');
  const t0 = Date.now();
  const w = await weather(p.city);
  const prompt = build(task, p, x, w);
  if (!prompt) throw new Error('Unknown task');
  const t = await gemini(prompt, t0);
  let data; try { data = JSON.parse(t.replace(/```json|```/g, '').trim()); } catch { data = { answer: t }; }
  if (typeof data !== 'object' || Array.isArray(data)) data = { answer: String(t) };
  for (const k in data) {
    const v = data[k];
    data[k] = typeof v === 'string' ? v : Array.isArray(v) ? v.join('\n') : (v && typeof v === 'object') ? Object.entries(v).map(([a, b]) => `${a}: ${b}`).join('\n') : String(v);
  }
  return { data, w };
}
export const fitText = async p => { const { data, w } = await run('fit', p); return `Weather: ${w}\n\n${fmt(data)}`; };
