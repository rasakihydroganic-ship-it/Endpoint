const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

let browser = null;

async function getBrowser() {
  if (!browser) {
    const puppeteer = require('puppeteer');
    browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
  }
  return browser;
}

async function searchRoblox(keyword, category) {
  const b = await getBrowser();
  const page = await b.newPage();
  try {
    await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36');
    
    // Roblox toolbox API - accessed via real browser, not datacenter IP check
    const catMap = { model: 'Model', decal: 'Decal', audio: 'Audio' };
    const cat = catMap[category] || 'Model';
    const url = `https://apis.roblox.com/toolbox-service/v1/items/list?category=${cat}&keyword=${encodeURIComponent(keyword)}&limit=20`;
    
    await page.goto(url, { waitUntil: 'networkidle0', timeout: 15000 });
    const content = await page.evaluate(() => document.body.innerText);
    const data = JSON.parse(content);
    
    if (data.data) {
      const results = data.data.map(item => ({
        id: item.asset?.id || item.id,
        name: item.asset?.name || item.name || 'Unknown',
        thumbnail: item.asset?.thumbnail?.url || null,
        creatorName: item.asset?.creator?.name || ''
      })).filter(r => r.id);
      return { ok: true, results };
    }
    return { ok: false, error: 'No data', raw: data };
  } catch(e) {
    return { ok: false, error: e.message };
  } finally {
    await page.close();
  }
}

app.get('/search/models', async (req, res) => {
  res.json(await searchRoblox(req.query.q || '', 'model'));
});

app.get('/search/decals', async (req, res) => {
  res.json(await searchRoblox(req.query.q || '', 'decal'));
});

app.get('/search/audio', async (req, res) => {
  res.json(await searchRoblox(req.query.q || '', 'audio'));
});

app.get('/ping', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => console.log('Running on port', PORT));
