import { ACCESS, wsecret, load, save, tg, run, fmt, fitText } from '../lib/core.js';

const HELP = `DRIP-OS commands
/fit  your outfit, twist, care and gap pick
/add black shirt, white sneakers  add clothes
/wardrobe  list what you own
/buy beige trench coat, 3499  Regret Firewall
/care <ingredients or product>  ingredient check
/trends  trends scored for you
/event friend's wedding 14 Jan  plan a look
/city Chandigarh  set your city
Your Fit of the Day arrives every morning at 7am.`;

export default async function handler(req, res) {
  let id;
  try {
    if (req.headers['x-telegram-bot-api-secret-token'] !== wsecret()) return res.status(401).end();
    const m = req.body?.message;
    if (!m?.text) return res.status(200).end();
    id = m.chat.id;
    const text = m.text.trim(), st = await load();
    if (st.chatId !== id) {
      if (text.replace(/^\/start\s*/, '') === ACCESS()) { st.chatId = id; await save(st); await tg(id, 'Unlocked. DRIP-OS is linked to this chat.\n\n' + HELP); }
      else await tg(id, 'DRIP-OS is private. Send your opening code to unlock.');
      return res.status(200).end();
    }
    const p = st.profile || (st.profile = { wardrobe: [] });
    p.wardrobe ||= [];
    const [c0, ...r] = text.split(/\s+/), cmd = c0.toLowerCase().split('@')[0], arg = r.join(' ');
    const needDna = async () => { if (p.dna) return false; await tg(id, 'Finish the Style DNA swipes in the web app first, then come back.'); return true; };
    const touch = async () => { p.updated = Date.now(); await save(st); };
    if (cmd === '/fit') { if (!(await needDna())) await tg(id, await fitText(p)); }
    else if (cmd === '/add') {
      const items = arg.split(',').map(s => s.trim()).filter(Boolean);
      if (!items.length) await tg(id, 'Usage: /add black oxford shirt, white sneakers');
      else { p.wardrobe.push(...items); await touch(); await tg(id, `Added ${items.length}. You now own ${p.wardrobe.length} items.`); }
    }
    else if (cmd === '/wardrobe') await tg(id, p.wardrobe.length ? p.wardrobe.map((x, i) => `${i + 1}. ${x}`).join('\n') : 'Empty. Use /add.');
    else if (cmd === '/city') { if (!arg) await tg(id, 'Usage: /city Chandigarh'); else { p.city = arg; await touch(); await tg(id, `City set to ${arg}.`); } }
    else if (cmd === '/buy') {
      const i = arg.lastIndexOf(','), item = i > 0 ? arg.slice(0, i).trim() : arg, price = i > 0 ? arg.slice(i + 1).trim() : 'unknown';
      if (!item) await tg(id, 'Usage: /buy beige trench coat, 3499'); else await tg(id, fmt((await run('regret', p, { item, price })).data));
    }
    else if (cmd === '/care') { if (!arg) await tg(id, 'Usage: /care <ingredient list or product name>'); else await tg(id, fmt((await run('ingredients', p, { text: arg })).data)); }
    else if (cmd === '/trends') { if (!(await needDna())) await tg(id, fmt((await run('trends', p)).data)); }
    else if (cmd === '/event') { if (!arg) await tg(id, 'Usage: /event friend\'s wedding 14 Jan evening'); else if (!(await needDna())) await tg(id, fmt((await run('event', p, { text: arg })).data)); }
    else await tg(id, HELP);
  } catch (e) { if (id) await tg(id, 'Something failed: ' + e.message).catch(() => {}); }
  res.status(200).end();
}
