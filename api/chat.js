// Backend ZXY AI (Vercel Serverless Function)
// API key disimpan di Environment Variables Vercel, bukan di kode.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.API_KEY) return res.status(500).json({ error: 'API_KEY belum diisi di Vercel' });

  try {
    const { messages = [] } = req.body || {};
    const r = await fetch(
      process.env.API_URL || 'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + process.env.API_KEY,
        },
        body: JSON.stringify({
          model: process.env.MODEL || 'llama-3.3-70b-versatile',
          messages: [
            {
              role: 'system',
              content:
                'Kamu adalah ZXY AI, asisten AI yang ramah dan santai. Jawab dalam bahasa pengguna, singkat dan jelas.' +
                (typeof req.body?.system === 'string' && req.body.system
                  ? ' Gaya tambahan dari pengguna: ' + req.body.system.slice(0, 400)
                  : ''),
            },
            ...messages.slice(-20),
          ],
        }),
      }
    );
    const d = await r.json();
    if (!r.ok) return res.status(r.status).json({ error: d.error?.message || 'Error dari penyedia AI' });
    res.status(200).json({ reply: d.choices[0].message.content });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
