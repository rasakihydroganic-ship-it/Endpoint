const express = require('express');
const https = require('https');
const http = require('http');
const app = express();
const PORT = process.env.PORT || 3000;

function fetchUrl(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const mod = parsed.protocol === 'https:' ? https : http;
    const req = mod.request({
      hostname: parsed.hostname,
      path: parsed.pathname + parsed.search,
      method: options.method || 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': '*/*',
        ...(options.headers || {})
      }
    }, (res) => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        return fetchUrl(res.headers.location, options).then(resolve).catch(reject);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks), headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

// Search models
app.get('/search/models', async (req, res) => {
  const query = req.query.q || '';
  const page = parseInt(req.query.page) || 1;
  try {
    const url = `https://catalog.roblox.com/v1/search/items?category=Models&keyword=${encodeURIComponent(query)}&limit=30&cursor=&salesTypeFilter=1&pageNumber=${page}`;
    const r = await fetchUrl(url);
    const data = JSON.parse(r.body.toString());
    
    if (!data.data) return res.json({ ok: false, error: 'No data' });
    
    // Get details for each item
    const ids = data.data.map(i => i.id).join(',');
    const detailUrl = `https://catalog.roblox.com/v1/catalog/items/details`;
    
    const detailRes = await new Promise((resolve, reject) => {
      const body = JSON.stringify({ items: data.data.map(i => ({ itemType: 'Asset', id: i.id })) });
      const parsed = new URL(detailUrl);
      const reqD = https.request({
        hostname: parsed.hostname,
        path: parsed.pathname,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'User-Agent': 'Mozilla/5.0'
        }
      }, (r) => {
        const chunks = [];
        r.on('data', c => chunks.push(c));
        r.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString())));
      });
      reqD.on('error', reject);
      reqD.write(body);
      reqD.end();
    });
    
    const results = (detailRes.data || []).map(item => ({
      id: item.id,
      name: item.name,
      creator: item.creatorName || ''
    }));
    
    res.json({ ok: true, results });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

// Search decals
app.get('/search/decals', async (req, res) => {
  const query = req.query.q || '';
  const page = parseInt(req.query.page) || 1;
  try {
    const url = `https://catalog.roblox.com/v1/search/items?category=Decals&keyword=${encodeURIComponent(query)}&limit=30&salesTypeFilter=1&pageNumber=${page}`;
    const r = await fetchUrl(url);
    const data = JSON.parse(r.body.toString());
    if (!data.data) return res.json({ ok: false, error: 'No data' });
    
    const detailRes = await new Promise((resolve, reject) => {
      const body = JSON.stringify({ items: data.data.map(i => ({ itemType: 'Asset', id: i.id })) });
      const parsed = new URL('https://catalog.roblox.com/v1/catalog/items/details');
      const reqD = https.request({
        hostname: parsed.hostname,
        path: parsed.pathname,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'User-Agent': 'Mozilla/5.0' }
      }, (r) => {
        const chunks = [];
        r.on('data', c => chunks.push(c));
        r.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString())));
      });
      reqD.on('error', reject);
      reqD.write(body);
      reqD.end();
    });
    
    const results = (detailRes.data || []).map(item => ({ id: item.id, name: item.name, creator: item.creatorName || '' }));
    res.json({ ok: true, results });
  } catch(e) {
    res.json({ ok: false, error: e.message });
  }
});

// Search audio
app.get('/search/audio', async (req, res) => {
  const query = req.que
