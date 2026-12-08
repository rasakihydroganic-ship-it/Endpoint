const express = require('express');
const https = require('https');
const zlib = require('zlib');
const app = express();
const PORT = process.env.PORT || 3000;

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': 'RobloxStudio/WinInet/2.620.0.6482130 (GlobalDist; RobloxDirectDownload)',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-us',
        'Roblox-Session-Id': '00000000-0000-0000-0000-000000000000',
      }
    }, (res) => {
      let stream = res;
      if (res.headers['content-encoding'] === 'gzip') {
        stream = res.pipe(zlib.createGunzip());
      }
      let data = '';
      stream.on('data', c => data += c);
      stream.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch(e) { reject(new Error('Parse error: ' + data.substring(0, 200))); }
      });
    }).on('error', reject);
  });
}

app.get('/search/models', async (req, res) => {
  try {
    const q = encodeURIComponent(req.query.q || '');
    const page = parseInt(req.query.page) || 1;
    const cursor = req.query.cursor || '';
    const url = `https://create.roblox.com/data-stores/search/items?keyword=${q}&category=Models&limit=30${cursor ? '&cursor=' + cursor : ''}`;
    const data = await fetchJson(url);
    res.json({ ok: true, debug: data });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/search/decals', async (req, res) => {
  try {
    const q = encodeURIComponent(req.query.q || '');
    const page = req.query.page || 1;
    const url = `https://apis.roblox.com/toolbox-service/v1/items/list?category=Decal&keyword=${q}&limit=30&pageNumber=${page}`;
    const data = await fetchJson(url);
    res.json({ ok: true, debug: data });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/search/audio', async (req, res) => {
  try {
    const q = encodeURIComponent(req.query.q || '');
    const url = `https://apis.roblox.com/toolbox-service/v1/items/list?category=Audio&keyword=${q}&limit=30`;
    const data = await fetchJson(url);
    res.json({ ok: true, debug: data });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

app.get('/ping', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Running on port', PORT));
