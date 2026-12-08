const express = require('express');
const https = require('https');
const app = express();
const PORT = process.env.PORT || 3000;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function postJson(url, body) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const bodyStr = JSON.stringify(body);
    const req = https.request({
      hostname: parsed.hostname,
      path: parsed.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
        'User-Agent': 'Mozilla/5.0'
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function searchItems(category, query, page) {
  page = page || 1;
  const searchUrl = `https://catalog.roblox.com/v1/search/items?category=${category}&keyword=${encodeURIComponent(query)}&limit=30&salesTypeFilter=1&pageNumber=${page}`;
  const searchData = await fetchJson(searchUrl);
  if (!searchData.data || searchData.data.length === 0) return [];
  
  const items = searchData.data.map(i => ({ itemType: 'Asset', id: i.id }));
  const details = await postJson('https://catalog.roblox.com/v1/catalog/items/details', { items });
  
  return (details.data || []).map(item => ({
    id: item.id,
    name: item.name,
    creator: item.creatorName || ''
  }));
}

app.get('/search/models', async (req, res) => {
  try {
    const results = await searchItems('Models', req.query.q || '', req.query.page);
    res.json({ ok: true, results });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/search/decals', async (req, res) => {
  try {
    const results = await searchItems('Decals', req.query.q || '', req.query.page);
    res.json({ ok: true, results });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/search/audio', async (req, res) => {
  try {
    const results = await searchItems('Audio', req.query.q || '', req.query.page);
    res.json({ ok: true, results });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/ping', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Running on port', PORT));
