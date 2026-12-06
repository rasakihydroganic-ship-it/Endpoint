const express = require('express')
const https = require('https')
const app = express()

app.get('/asset', (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.status(400).json({ok: false, err: 'bad id'})

    const url = `https://assetdelivery.roblox.com/v1/asset/?id=${id}`
    https.get(url, (r) => {
        let data = []
        r.on('data', chunk => data.push(chunk))
        r.on('end', () => {
            res.json({ok: true, data: Buffer.concat(data).toString('base64')})
        })
    }).on('error', e => res.json({ok: false, err: e.message}))
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log('proxy ready on', PORT))
