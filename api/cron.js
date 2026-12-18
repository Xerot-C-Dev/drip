import { load, tg, fitText } from '../lib/core.js';

export default async function handler(req, res) {
  try {
    const ok = (process.env.CRON_SECRET && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`) || String(req.headers['user-agent']).startsWith('vercel-cron');
    if (!ok) return res.status(401).end();
    const s = await load();
    if (!s.chatId || !s.profile?.dna) return res.json({ skipped: true });
    await tg(s.chatId, 'Fit of the Day\n\n' + await fitText(s.profile));
    res.json({ sent: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
}
