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
        catch(e) { resolve({ status: res.statusCode, body: data.substring(0, 500) }); }
      });
    }).on('error', reject);
  });
}

async function getNames(ids) {
  const map = {};
  try {
    const idList = ids.join(',');
    const url = `https://economy.roblox.com/v2/assets?assetIds=${idList}`;
    const r = await fetchJson(url);
    if (r.body && r.body.data) {
      r.body.data.forEach(d => {
        map[d.assetId] = { name: d.name || 'Unknown', creatorName: d.creator?.name || '' };
      });
    }
  } catch(e) {}
  return map;
}

async function search(keyword, subcategory) {
  const q = encodeURIComponent(keyword);
  const url = `https://catalog.roblox.com/v1/search/items?category=Models&subcategory=${subcategory}&keyword=${q}&limit=10&salesTypeFilter=1`;
  try {
    const r = await fetchJson(url);
    if (!r.body || !r.body.data) return { ok: false, error: 'No data', status: r.status };
    const ids = r.body.data.map(item => item.id);
    const nameMap = await getNames(ids);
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
    if (!r.body || !r.body.data) return { ok: false, error: 'No data', status: r.status };
    const ids = r.body.data.map(item => item.id);
    const nameMap = await getNames(ids);
    const results = ids.map(id => ({
      id,
      name: nameMap[id]?.name || 'Audio ' + id,
      creatorName: nameMap[id]?.creatorName || ''
    }));
    return { ok: true, results };
  } catch(e) {
    return { ok: false, error: e.message };
  }
}

app.get('/search/models', async (req, res) => res.json(await search(req.query.q || '', 'Models')));
app.get('/search/decals', async (req, res) => res.json(await search(req.query.q || '', 'Decals')));
app.get('/search/audio', async (req, res) => res.json(await searchAudio(req.query.q || '')));
app.get('/ping', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Running on port', PORT));
