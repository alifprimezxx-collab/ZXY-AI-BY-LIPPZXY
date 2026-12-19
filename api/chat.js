// Backend ZXY AI (Vercel Serverless Function)
// API key disimpan di Environment Variables Vercel, bukan di kode.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.API_KEY) return res.status(500).json({ error: 'API_KEY belum diisi di Vercel' });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 40000);
  try {
    const { messages = [], system } = req.body || {};
    const extra = typeof system === 'string' && system ? ' Gaya tambahan dari pengguna: ' + system.slice(0, 400) : '';
    const r = await fetch(
      process.env.API_URL || 'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + process.env.API_KEY,
        },
        body: JSON.stringify({
          model: process.env.MODEL || 'llama-3.3-70b-versatile',
          max_tokens: 700,
          messages: [
            {
              role: 'system',
              content:
                'Kamu adalah ZXY AI, asisten AI yang ramah dan santai. Jawab dalam bahasa pengguna, singkat dan jelas.' + extra,
            },
            ...messages.slice(-12),
          ],
        }),
      }
    );
    const d = await r.json();
    if (!r.ok || d.error) {
      const msg = d.error?.message || 'Error dari penyedia AI';
      return res.status(r.ok ? 502 : r.status).json({ error: msg });
    }
    const reply = d.choices?.[0]?.message?.content;
    if (!reply) return res.status(502).json({ error: 'Model tidak mengirim jawaban. Coba kirim lagi.' });
    res.status(200).json({ reply });
  } catch (e) {
    res.status(500).json({
      error: e.name === 'AbortError' ? 'Model gratis terlalu lama merespons. Coba kirim lagi.' : e.message,
    });
  } finally {
    clearTimeout(timer);
  }
};
