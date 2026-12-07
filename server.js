const express = require('express')
const https = require('https')
const app = express()

app.get('/asset', (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.status(400).json({ok: false, err: 'bad id'})

    const options = {
        hostname: 'assetdelivery.roblox.com',
        path: `/v1/asset/?id=${id}`,
        method: 'GET',
        headers: {
            'User-Agent': 'RobloxStudio/WinInet',
            'Accept': '*/*',
            'Accept-Encoding': 'gzip, deflate',
        }
    }

    https.request(options, (r) => {
        console.log('status:', r.statusCode, 'location:', r.headers.location)
        
        // handle redirect
        if (r.statusCode === 302 || r.statusCode === 301) {
            const loc = r.headers.location
            https.get(loc, (r2) => {
                let data = []
                r2.on('data', chunk => data.push(chunk))
                r2.on('end', () => {
                    const buf = Buffer.concat(data)
                    res.json({ok: true, size: buf.length, data: buf.toString('base64')})
                })
            }).on('error', e => res.json({ok: false, err: e.message}))
            return
        }

        let data = []
        r.on('data', chunk => data.push(chunk))
        r.on('end', () => {
            const buf = Buffer.concat(data)
            res.json({ok: true, size: buf.length, data: buf.toString('base64')})
        })
    }).on('error', e => res.json({ok: false, err: e.message})).end()
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log('proxy ready on', PORT))
