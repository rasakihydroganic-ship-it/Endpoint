const express = require('express')
const https = require('https')
const app = express()

function fetchUrl(url) {
    return new Promise((resolve, reject) => {
        https.get(url, {
            headers: {
                'User-Agent': 'RobloxStudio/WinInet',
                'Accept': '*/*'
            }
        }, (r) => {
            if (r.statusCode === 301 || r.statusCode === 302) {
                return fetchUrl(r.headers.location).then(resolve).catch(reject)
            }
            let data = []
            r.on('data', chunk => data.push(chunk))
            r.on('end', () => resolve(Buffer.concat(data)))
        }).on('error', reject)
    })
}

app.get('/asset', async (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.json({ok: false, err: 'bad id'})
    try {
        const buf = await fetchUrl(`https://assetdelivery.roblox.com/v1/asset/?id=${id}`)
        res.json({ok: true, size: buf.length, data: buf.toString('base64')})
    } catch(e) {
        res.json({ok: false, err: e.message})
    }
})

app.get('/ping', (req, res) => res.json({ok: true}))

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log('ready on', PORT))
