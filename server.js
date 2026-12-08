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

async function searchModels(keyword) {
  const q = encodeURIComponent(keyword);

  // Primary: RoTunnel proxy -> toolbox-service (real 3D models)
  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/list?category=Model&keyword=${q}&limit=10`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.asset?.id || item.id,
        name: item.asset?.name || item.name || 'Unknown',
        creatorName: item.asset?.creator?.name || item.creatorName || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'rotunnel' };
    }
  } catch(e) {}

  // Fallback 1: develop.roblox.com toolbox
  try {
    const r = await fetchJson(`https://develop.roblox.com/v1/toolbox/items?category=FreeModels&keyword=${q}&limit=10`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.assetId || item.id,
        name: item.name || 'Unknown',
        creatorName: item.creatorName || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'develop' };
    }
  } catch(e) {}

  // Fallback 2: catalog v2 (avatar items, not ideal tapi ada nama)
  try {
    const r = await fetchJson(`https://catalog.roblox.com/v2/search/items/details?category=Models&keyword=${q}&limit=10&salesTypeFilter=1`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.id,
        name: item.name || 'Unknown',
        creatorName: item.creatorName || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'catalog' };
    }
  } catch(e) {}

  return { ok: false, error: 'All sources failed' };
}

async function searchDecals(keyword) {
  const q = encodeURIComponent(keyword);

  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/list?category=Decal&keyword=${q}&limit=10`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.asset?.id || item.id,
        name: item.asset?.name || item.name || 'Unknown',
        creatorName: item.asset?.creator?.name || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'rotunnel' };
    }
  } catch(e) {}

  try {
    const r = await fetchJson(`https://develop.roblox.com/v1/toolbox/items?category=FreeDecals&keyword=${q}&limit=10`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.assetId || item.id,
        name: item.name || 'Unknown',
        creatorName: item.creatorName || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'develop' };
    }
  } catch(e) {}

  return { ok: false, error: 'All sources failed' };
}

async function searchAudio(keyword) {
  const q = encodeURIComponent(keyword);

  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/list?category=Audio&keyword=${q}&limit=10`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.asset?.id || item.id,
        name: item.asset?.name || item.name || 'Unknown',
        creatorName: item.asset?.creator?.name || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'rotunnel' };
    }
  } catch(e) {}

  try {
    const r = await fetchJson(`https://develop.roblox.com/v1/toolbox/items?category=FreeAudio&keyword=${q}&limit=10`);
    if (r.status === 200 && r.body && r.body.data && r.body.data.length > 0) {
      const results = r.body.data.map(item => ({
        id: item.assetId || item.id,
        name: item.name || 'Unknown',
        creatorName: item.creatorName || ''
      })).filter(r => r.id);
      if (results.length > 0) return { ok: true, results, source: 'develop' };
    }
  } catch(e) {}

  return { ok: false, error: 'All sources failed' };
}

app.get('/search/models', async (req, res) => res.json(await searchModels(req.query.q || '')));
app.get('/search/decals', async (req, res) => res.json(await searchDecals(req.query.q || '')));
app.get('/search/audio', async (req, res) => res.json(await searchAudio(req.query.q || '')));
app.get('/ping', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Running on port', PORT));
