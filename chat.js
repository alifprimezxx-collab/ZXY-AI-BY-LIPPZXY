// Backend ZXY AI (Vercel Serverless Function)
// - Chat biasa  -> model utama (API_URL / API_KEY / MODEL), misalnya model di tablet
// - Foto & permintaan kode -> model online "pintar" (VISION_URL / VISION_API_KEY / VISION_MODEL)

const CODE_RE = /(kode|coding|html|css|javascript|python|script|program|website|situs web|buatkan web)/i;

async function callModel({ url, key, model, sys, msgs, max, ms }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model,
        max_tokens: max,
        messages: [{ role: 'system', content: sys }, ...msgs],
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.error) {
      return { error: d.error?.message || 'Error dari penyedia AI (HTTP ' + r.status + ')', status: r.ok ? 502 : r.status };
    }
    const reply = d.choices?.[0]?.message?.content;
    if (!reply) return { error: 'Model tidak mengirim jawaban. Coba kirim lagi.', status: 502 };
    return { reply };
  } catch (e) {
    return {
      error: e.name === 'AbortError' ? 'Model terlalu lama merespons. Coba kirim lagi.' : e.message,
      status: 500,
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.API_KEY) return res.status(500).json({ error: 'API_KEY belum diisi di Vercel' });

  const { messages = [], system, image } = req.body || {};
  const persona = typeof system === 'string' ? system.trim().slice(0, 400) : '';

  const base =
    'Kamu adalah ZXY AI, asisten AI. SELALU jawab dalam Bahasa Indonesia, apa pun nada pesan pengguna (termasuk jika pengguna kasar), kecuali pengguna jelas meminta bahasa lain. Jangan membalas dengan bahasa Inggris atau Mandarin. Jawab singkat dan jelas.';
  const sys = persona
    ? 'KEPRIBADIANMU (wajib diikuti di SETIAP jawaban, jangan keluar dari peran): ' + persona + '\n\n' + base
    : base + ' Gaya bicara: ramah dan santai.';

  // Batasi panjang riwayat supaya muat di konteks model kecil.
  const clip = (s, n) => (s.length > n ? s.slice(0, n) + ' …(dipotong)' : s);
  const recent = messages.slice(-6).map((m) => ({ role: m.role, content: clip(String(m.content), 1200) }));
  const msgs = [];
  let total = 0;
  for (let i = recent.length - 1; i >= 0; i--) {
    total += recent[i].content.length;
    if (msgs.length && total > 3000) break;
    msgs.unshift(recent[i]);
  }
  if (!msgs.length) return res.status(400).json({ error: 'Pesan kosong' });

  // Model kecil gampang lupa bahasa & peran, jadi diingatkan lagi di pesan terakhir.
  const lastMsg = msgs[msgs.length - 1];
  if (lastMsg.role === 'user') {
    lastMsg.content +=
      '\n\n(Jawab dalam Bahasa Indonesia.' + (persona ? ' Tetap sesuai kepribadianmu: ' + persona : '') + ')';
  }
  const lastText = lastMsg.content.replace('🖼️ [foto] ', '');

  const visionKey = process.env.VISION_API_KEY;
  const smart = {
    url: process.env.VISION_URL || 'https://openrouter.ai/api/v1/chat/completions',
    key: visionKey,
    model: process.env.VISION_MODEL || 'openrouter/free',
    sys,
  };

  // 1) Jalur foto
  const hasImage = typeof image === 'string' && image.startsWith('data:image/') && image.length < 3000000;
  if (hasImage) {
    if (!visionKey) {
      return res.status(500).json({ error: 'Untuk kirim foto, isi VISION_API_KEY di Vercel (key OpenRouter).' });
    }
    const withImg = msgs.slice(0, -1).concat({
      role: 'user',
      content: [
        { type: 'text', text: lastText },
        { type: 'image_url', image_url: { url: image } },
      ],
    });
    const out = await callModel({ ...smart, msgs: withImg, max: 400, ms: 52000 });
    if (out.error) return res.status(out.status).json({ error: out.error });
    return res.status(200).json({ reply: out.reply });
  }

  // 2) Permintaan kode -> model online yang lebih pintar (kalau ada key), kalau gagal pakai model utama
  const wantsCode = CODE_RE.test(lastText);
  let triedSmart = false;
  if (wantsCode && visionKey) {
    triedSmart = true;
    const out = await callModel({ ...smart, msgs, max: 1500, ms: 40000 });
    if (out.reply) return res.status(200).json({ reply: out.reply });
  }

  // 3) Model utama (tablet / penyedia utama)
  const out = await callModel({
    url: process.env.API_URL || 'https://api.groq.com/openai/v1/chat/completions',
    key: process.env.API_KEY,
    model: process.env.MODEL || 'llama-3.3-70b-versatile',
    sys,
    msgs,
    max: wantsCode ? 500 : 300,
    ms: triedSmart ? 15000 : wantsCode ? 55000 : 40000,
  });
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.status(200).json({ reply: out.reply });
};
