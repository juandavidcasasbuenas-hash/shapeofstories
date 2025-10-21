require('dotenv').config();
const express = require('express');
const path = require('path');

// Read the API key from environment (never hard-code secrets)
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || 'https://api.openai.com';

const app = express();
app.use(express.json({ limit: '1mb' }));

// Static files
app.use(express.static(path.join(__dirname)));

// Proxy endpoint
app.post('/api/chat', async (req, res) => {
  try {
    if (!OPENAI_API_KEY) {
      return res.status(500).json({ error: 'Missing OPENAI_API_KEY environment variable.' });
    }
    const body = req.body || {};
    // Optional: basic input shaping to avoid arbitrary payloads
    const model = typeof body.model === 'string' ? body.model : 'gpt-5-mini-2025-08-07';
    const messages = Array.isArray(body.messages) ? body.messages : [];
    const temperature = Math.max(0, Math.min(2, Number(body.temperature ?? 1)));

    const resp = await fetch(`${OPENAI_BASE_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({ model, messages, temperature }),
    });
    const text = await resp.text();
    res.status(resp.status).type('application/json').send(text);
  } catch (e) {
    res.status(500).json({ error: String(e && e.message ? e.message : e) });
  }
});

const port = process.env.PORT || 8080;
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});


