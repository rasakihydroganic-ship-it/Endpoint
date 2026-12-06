// server.js
const express = require('express')
const https = require('https')
const app = express()

app.get('/asset', (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.status(400).send('bad id')

    const url = `https://assetdelivery.roblox.com/v1/asset/?id=${id}`
    https.get(url, (r) => {
        let data = []
        r.on('data', chunk => data.push(chunk))
        r.on('end', () => {
            const buf = Buffer.concat(data)
            // kirim sebagai base64 biar bisa dibaca Lua
            res.json({
                ok: true,
                data: buf.toString('base64'),
                type: r.headers['content-type'] || ''
            })
        })
    }).on('error', e => res.json({ok: false, err: e.message}))
})

app.listen(3000, () => console.log('proxy ready'))
