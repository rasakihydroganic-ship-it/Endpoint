const express = require('express');
const https = require('https');
const zlib = require('zlib');
const app = express();
const PORT = process.env.PORT || 3000;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const options = {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Origin': 'https://www.roblox.com',
        'Referer': 'https://www.roblox.com/',
        'sec-ch-ua': '"Not_A Brand";v="8", "Chromium";v="120"',
        'sec-ch-ua-mobile': '?0',
        'sec-ch-ua-platform': '"Windows"',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-site',
      }
    };
    https.get(url, options, (res) => {
      let stream = res;
      const enc = res.headers['content-encoding'];
      if (enc === 'gzip') stream = res.pipe(zlib.createGunzip());
      else if (enc === 'br') stream = res.pipe(zlib.createBrotliDecompress());
      else if (enc === 'deflate') stream = res.pipe(zlib.createInflate());
      let data = '';
      stream.on('data', c => data += c);
      stream.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch(e) { resolve({ status: res.statusCode, body: data.substring(0, 300) }); }
      });
    }).on('error', reject);
  });
}

function formatResults(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.data && Array.isArray(data.data)) {
    return data.data.map(item => ({
      id: item.id,
      name: item.name || 'Unknown',
      creatorName: item.creatorName || ''
    })).filter(r => r.id);
  }
  return null;
}

async function getAssetDetails(ids) {
  const idList = ids.join(',');
  const url = `https://catalog.roblox.com/v1/catalog/items/details`;
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ items: ids.map(id => ({ itemType: 'Asset', id })) });
    const options = {
      method: 'POST',
      hostname: 'catalog.roblox.com',
      path: '/v1/catalog/items/details',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
        'Origin': 'https://www.roblox.com',
        'Referer': 'https://www.roblox.com/',
      }
    };
    const req = require('https').request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { resolve(null); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function search(keyword, subcategory) {
  const q = encodeURIComponent(keyword);
  const url = `https://catalog.roblox.com/v1/search/items?category=Models&subcategory=${subcategory}&keyword=${q}&limit=10&salesTypeFilter=1`;
  try {
    const r = await fetchJson(url);
    if (!r.body || !r.body.data) return { ok: false, error: 'No results', raw: r.body };
    const ids = r.body.data.map(item => item.id);
    // Fetch names
    const details = await getAssetDetails(ids);
    const nameMap = {};
    if (details && details.data) {
      details.data.forEach(d => { nameMap[d.id] = { name: d.name, creatorName: d.creatorName || '' }; });
    }
    const results = ids.map(id => ({
      id,
      name: nameMap[id]?.name || 'Asset ' + id,
      creatorName: nameMap[id]?.creatorName || ''
    }));
    return { ok: true, results };
  } catch(e) {
    return { ok: false, error: e.message };
  }
}

async function searchAudio(keyword) {
  const q = encodeURIComponent(keyword);
  const url = `https://catalog.roblox.com/v1/search/items?category=Audio&keyword=${q}&limit=10&salesTypeFilter=1`;
  try {
    const r = await fetchJson(url);
    const results = formatResults(r.body);
    if (results && results.length > 0) return { ok: true, results };
    return { ok: false, error: 'No results', status: r.status, raw: r.body };
  } catch(e) {
    return { ok: false, error: e.message };
  }
}

app.get('/search/models', async (req, res) => {
  res.json(await search(req.query.q || '', 'Models'));
});

app.get('/search/decals', async (req, res) => {
  res.json(await search(req.query.q || '', 'Decals'));
});

app.get('/search/audio', async (req, res) => {
  res.json(await searchAudio(req.query.q || ''));
});

app.get('/debug', async (req, res) => {
  const q = encodeURIComponent(req.query.q || 'house');
  const url = `https://catalog.roblox.com/v1/search/items?category=Models&keyword=${q}&limit=10&salesTypeFilter=1`;
  const r = await fetchJson(url);
  res.json(r.body);
});

app.get('/ping', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Running on port', PORT));
