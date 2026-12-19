// Backend ZXY AI (Vercel Serverless Function)
// API key disimpan di Environment Variables Vercel, bukan di kode.
module.exports = async (req, res) => {
  // Izinkan dipanggil dari APK / file HTML lokal
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.API_KEY) return res.status(500).json({ error: 'API_KEY belum diisi di Vercel' });

  const ctrl = new AbortController();
  let timer = setTimeout(() => ctrl.abort(), 40000);
  try {
    const { messages = [], system, image } = req.body || {};
    const persona = typeof system === 'string' ? system.trim().slice(0, 400) : '';

    const base =
      'Kamu adalah ZXY AI, asisten AI. SELALU jawab dalam Bahasa Indonesia, kecuali pengguna jelas memakai bahasa lain. Jangan pernah membalas dengan bahasa Mandarin. Jawab singkat dan jelas.';
    const sys = persona
      ? 'KEPRIBADIANMU (wajib diikuti di SETIAP jawaban, jangan keluar dari peran): ' + persona + '\n\n' + base
      : base + ' Gaya bicara: ramah dan santai dan sedikit kasar.';

    const msgs = messages.slice(-6).map((m) => ({ role: m.role, content: String(m.content) }));
    if (!msgs.length) return res.status(400).json({ error: 'Pesan kosong' });
    // Model kecil gampang lupa instruksi, jadi diingatkan lagi di pesan terakhir.
    if (persona && msgs[msgs.length - 1].role === 'user') {
      msgs[msgs.length - 1].content += '\n\n(Ingat: tetap bicara sesuai kepribadianmu: ' + persona + ')';
    }

    // Jalur teks (default): model di tablet / penyedia utama
    let url = process.env.API_URL || 'https://api.groq.com/openai/v1/chat/completions';
    let key = process.env.API_KEY;
    let model = process.env.MODEL || 'llama-3.3-70b-versatile';

    // Jalur foto: dialihkan ke model penglihatan online
    const hasImage = typeof image === 'string' && image.startsWith('data:image/') && image.length < 3000000;
    if (hasImage) {
      url = process.env.VISION_URL || 'https://openrouter.ai/api/v1/chat/completions';
      key = process.env.VISION_API_KEY;
      model = process.env.VISION_MODEL || 'openrouter/free';
      if (!key) {
        return res.status(500).json({ error: 'Untuk kirim foto, isi VISION_API_KEY di Vercel (key OpenRouter).' });
      }
      const last = msgs[msgs.length - 1];
      const text = last.content.replace('🖼️ [foto] ', '');
      last.content = [
        { type: 'text', text },
        { type: 'image_url', image_url: { url: image } },
      ];
      clearTimeout(timer);
      timer = setTimeout(() => ctrl.abort(), 50000);
    }

    const r = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model,
        max_tokens: 300,
        messages: [{ role: 'system', content: sys }, ...msgs],
      }),
    });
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
      error: e.name === 'AbortError' ? 'Model terlalu lama merespons. Coba kirim lagi.' : e.message,
    });
  } finally {
    clearTimeout(timer);
  }
};
