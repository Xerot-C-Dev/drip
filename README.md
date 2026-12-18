# DRIP-OS 2.0

Web app + Telegram bot + daily 7am Fit of the Day. AI: Gemini. Cloud sync: Supabase Storage (no SQL).

## Deploy
1. Upload every file in this folder to your GitHub repo (replace the old files, delete old ones).
2. Vercel > Settings > Environment Variables. Needed: TELEGRAM_TOKEN, GEMINI_API_KEY, SUPABASE_URL, SUPABASE_KEY (the secret key, sb_secret_...).
   Optional: ACCESS_CODE (default 3020).
3. Redeploy. Open your production domain, enter 3020. The Telegram webhook is set automatically.
4. In Telegram open your bot and send 3020 once to link it.
