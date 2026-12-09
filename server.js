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

function extractList(body) {
  if (!body) return null;
  if (Array.isArray(body.data)) return body.data;
  if (Array.isArray(body.creatorStoreAssets)) return body.creatorStoreAssets;
  return null;
}

function mapItem(item) {
  const asset = item.asset || item;
  const creator = item.creator || asset.creator || {};
  return {
    id: asset.id || item.id,
    name: asset.name || item.name || 'Unknown',
    creatorName: creator.name || item.creatorName || ''
  };
}

async function getDetailsRotunnel(ids) {
  const idStr = ids.join(',');
  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/details?assetIds=${idStr}`);
    const map = {};
    const list = extractList(r.body);
    if (list) {
      list.forEach(d => {
        const asset = d.asset || d;
        const creator = d.creator || asset.creator || {};
        const id = asset.id || d.id;
        if (id) map[id] = { name: asset.name || d.name || 'Unknown', creatorName: creator.name || '' };
      });
    }
    return map;
  } catch(e) {
    return {};
  }
}

async function searchModels(keyword) {
  const q = encodeURIComponent(keyword);

  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/marketplace/13?limit=10&keyword=${q}&includeOnlyVerifiedCreators=true`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const ids = list.map(item => item.id).filter(Boolean);
      const details = await getDetailsRotunnel(ids);
      const results = ids.map(id => ({
        id,
        name: details[id]?.name || ('Asset ' + id),
        creatorName: details[id]?.creatorName || ''
      }));
      if (results.length > 0) return { ok: true, results, source: 'rotunnel-marketplace' };
    }
  } catch(e) {}

  try {
    const r = await fetchJson(`https://catalog.roblox.com/v2/search/items/details?category=Models&keyword=${q}&limit=10&salesTypeFilter=1`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const results = list.map(mapItem).filter(x => x.id);
      if (results.length > 0) return { ok: true, results, source: 'catalog-fallback' };
    }
  } catch(e) {}

  return { ok: false, error: 'All sources failed' };
}

async function searchDecals(keyword) {
  const q = encodeURIComponent(keyword);

  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/list?category=Decal&keyword=${q}&limit=10`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const ids = list.map(item => item.id || item.asset?.id).filter(Boolean);
      const details = await getDetailsRotunnel(ids);
      const results = ids.map(id => ({
        id,
        name: details[id]?.name || ('Decal ' + id),
        creatorName: details[id]?.creatorName || ''
      }));
      if (results.length > 0) return { ok: true, results, source: 'rotunnel-decal' };
    }
  } catch(e) {}

  try {
    const r = await fetchJson(`https://catalog.roblox.com/v2/search/items/details?category=Decals&keyword=${q}&limit=10&salesTypeFilter=1`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const results = list.map(mapItem).filter(x => x.id);
      if (results.length > 0) return { ok: true, results, source: 'catalog-fallback' };
    }
  } catch(e) {}

  return { ok: false, error: 'All sources failed' };
}

async function searchAudio(keyword) {
  const q = encodeURIComponent(keyword);

  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/list?category=Audio&keyword=${q}&limit=10`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const ids = list.map(item => item.id || item.asset?.id).filter(Boolean);
      const details = await getDetailsRotunnel(ids);
      const results = ids.map(id => ({
        id,
        name: details[id]?.name || ('Audio ' + id),
        creatorName: details[id]?.creatorName || ''
      }));
      if (results.length > 0) return { ok: true, results, source: 'rotunnel-audio' };
    }
  } catch(e) {}

  try {
    const r = await fetchJson(`https://catalog.roblox.com/v2/search/items/details?category=Audio&keyword=${q}&limit=10&salesTypeFilter=1`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const results = list.map(mapItem).filter(x => x.id);
      if (results.length > 0) return { ok: true, results, source: 'catalog-fallback' };
    }
  } catch(e) {}

  return { ok: false, error: 'All sources failed' };
}

app.get('/search/models', async (req, res) => res.json(await searchModels(req.query.q || '')));
app.get('/search/decals', async (req, res) => res.json(await searchDecals(req.query.q || '')));
app.get('/search/audio', async (req, res) => res.json(await searchAudio(req.query.q || '')));
app.get('/ping', (req, res) => res.json({ ok: true }));

app.get('/debug2', async (req, res) => {
  const q = encodeURIComponent(req.query.q || 'house');
  const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/marketplace/13?limit=3&keyword=${q}&includeOnlyVerifiedCreators=true`);
  res.json(r.body);
});

app.get('/debug3', async (req, res) => {
  const ids = (req.query.ids || '').split(',');
  const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/items/details?assetIds=${ids.join(',')}`);
  res.json(r.body);
});

app.listen(PORT, () => console.log('Running on port', PORT));
