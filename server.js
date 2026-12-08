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

function postJson(hostname, path, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = JSON.stringify(body);
    const options = {
      hostname,
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(bodyStr),
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'application/json',
        'Origin': 'https://www.roblox.com',
        'Referer': 'https://www.roblox.com/',
      }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { resolve(null); }
      });
    });
    req.on('error', reject);
    req.write(bodyStr);
    req.end();
  });
}

async function getNames(ids) {
  try {
    const data = await postJson('catalog.roblox.com', '/v1/catalog/items/details',
      { items: ids.map(id => ({ itemType: 'Asset', id })) }
    );
    const map = {};
    if (data && data.data) {
      data.data.forEach(d => { map[d.id] = { name: d.name || 'Unknown', creatorName: d.creatorName || '' }; });
    }
    return map;
  } catch(e) {
    return {};
  }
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
