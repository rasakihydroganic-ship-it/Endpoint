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
        if (id) map[id] = { name: asset.name || d.name || 'Unknown', creatorName: creator.name || '', typeId: asset.typeId };
      });
    }
    return map;
  } catch(e) {
    return {};
  }
}

async function searchByAssetType(keyword, assetTypeId) {
  const q = encodeURIComponent(keyword);

  try {
    const r = await fetchJson(`https://apis.rotunnel.com/toolbox-service/v1/marketplace/${assetTypeId}?limit=20&keyword=${q}&includeOnlyVerifiedCreators=true`);
    const list = extractList(r.body);
    if (r.status === 200 && list && list.length > 0) {
      const ids = list.map(item => item.id).filter(Boolean);
      const details = await getDetailsRotunnel(ids);
      const results = ids
        .filter(id => details[id] && details[id].typeId === assetTypeId)
        .map(id => ({
          id,
          name: details[id].name,
          creatorName: details[id].creatorName
        }));
      if (results.length > 0) return { ok: true, results, source: 'rotunnel-marketplace-' + assetTypeId };
    }
  } catch(e) {}
  return null;
}

async function searchModels(keyword) {
  const q = encodeURIComponent(keyword);

  const r1 = await searchByAssetType(keyword, 10); // 10 = Model
  if (r1) return r1;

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

  const r1 = await searchByAssetType(keyword, 13); // 13 = Decal
  if (r1) return r1;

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

  const r1 = await searchByAssetType(keyword, 3); // 3 = Audio
  if (r1) return r1;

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

// ===== ADMIN: enable third party assets (one-time setup) =====

function httpRequest(method, hostname, path, headers, body) {
  return new Promise((resolve, reject) => {
    const bodyStr = body ? JSON.stringify(body) : undefined;
    const options = {
      hostname,
      path,
      method,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Content-Type': 'application/json',
        ...(bodyStr ? { 'Content-Length': Buffer.byteLength(bodyStr) } : {}),
        ...headers,
      }
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(data); } catch(e) { parsed = data; }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed });
      });
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

app.use(express.json());

app.get('/admin', (req, res) => {
  res.send(`
    <html>
    <body style="font-family:sans-serif;padding:20px;max-width:500px;margin:auto;">
      <h2>Enable Third Party Assets</h2>
      <label>Place ID:</label><br>
      <input id="placeId" style="width:100%;padding:8px;margin:8px 0;box-sizing:border-box;" placeholder="contoh: 123456789"><br>
      <label>.ROBLOSECURITY Cookie:</label><br>
      <textarea id="cookie" style="width:100%;padding:8px;margin:8px 0;height:100px;box-sizing:border-box;"></textarea><br>
      <button onclick="submitForm()" style="padding:12px 24px;background:#00a2ff;color:white;border:none;border-radius:4px;">Submit</button>
      <pre id="result" style="background:#eee;padding:10px;margin-top:20px;white-space:pre-wrap;word-break:break-all;"></pre>
      <script>
        async function submitForm() {
          document.getElementById('result').textContent = 'Processing...';
          const placeId = document.getElementById('placeId').value;
          const cookie = document.getElementById('cookie').value;
          const res = await fetch('/admin/enable-third-party', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ placeId, cookie })
          });
          const data = await res.json();
          document.getElementById('result').textContent = JSON.stringify(data, null, 2);
        }
      </script>
    </body>
    </html>
  `);
});

app.post('/admin/enable-third-party', async (req, res) => {
  const { cookie, placeId } = req.body;
  if (!cookie || !placeId) {
    return res.json({ ok: false, error: 'cookie and placeId wajib diisi' });
  }

  try {
    const uniRes = await fetchJson(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`);
    const universeId = uniRes.body && uniRes.body.universeId;
    if (!universeId) {
      return res.json({ ok: false, error: 'Gagal resolve universeId', raw: uniRes.body });
    }

    const csrfProbe = await httpRequest(
      'POST', 'develop.roblox.com', `/v2/universes/${universeId}/configuration`,
      { 'Cookie': `.ROBLOSECURITY=${cookie}` },
      {}
    );
    const csrfToken = csrfProbe.headers['x-csrf-token'];
    if (!csrfToken) {
      return res.json({ ok: false, error: 'Gagal ambil CSRF token (cookie invalid?)', status: csrfProbe.status, raw: csrfProbe.body });
    }

    const patchRes = await httpRequest(
      'PATCH', 'develop.roblox.com', `/v2/universes/${universeId}/configuration`,
      { 'Cookie': `.ROBLOSECURITY=${cookie}`, 'X-CSRF-TOKEN': csrfToken },
      { isThirdPartyAssetAllowed: true }
    );

    res.json({ ok: patchRes.status === 200, universeId, status: patchRes.status, result: patchRes.body });
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

app.listen(PORT, () => console.log('Running on port', PORT));
