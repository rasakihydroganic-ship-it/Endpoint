const express = require('express')
const https = require('https')
const zlib = require('zlib')
const app = express()

const BLOCKED_CLASSES = ['Script','LocalScript','ModuleScript','CoreScript']

function fetchUrl(url, depth = 0, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
        if (depth > 5) return reject(new Error('too many redirects'))
        https.get(url, {
            headers: {'User-Agent': 'RobloxStudio/WinInet', 'Accept': '*/*', ...extraHeaders}
        }, (r) => {
            if (r.statusCode === 301 || r.statusCode === 302) {
                return fetchUrl(r.headers.location, depth + 1).then(resolve).catch(reject)
            }
            let data = []
            r.on('data', chunk => data.push(chunk))
            r.on('end', () => resolve(Buffer.concat(data)))
        }).on('error', reject)
    })
}

function readLE32U(buf, offset) {
    return (buf[offset] | (buf[offset+1]<<8) | (buf[offset+2]<<16) | (buf[offset+3]<<24)) >>> 0
}

function decodeInterleaved(buf, count) {
    const result = new Int32Array(count)
    for (let i = 0; i < count; i++) {
        let val = 0
        for (let b = 0; b < 4; b++) val |= buf[b*count+i] << (24-b*8)
        result[i] = (val >>> 1) ^ -(val & 1)
    }
    return result
}

function decodeInterleavedFloat(buf, count) {
    const result = new Float32Array(count)
    for (let i = 0; i < count; i++) {
        let bytes = 0
        for (let b = 0; b < 4; b++) bytes = (bytes << 8) | buf[b*count+i]
        bytes = ((bytes >>> 1) | (bytes << 31)) >>> 0
        const tmp = Buffer.alloc(4)
        tmp.writeUInt32BE(bytes, 0)
        result[i] = tmp.readFloatBE(0)
    }
    return result
}

function parseRbxmBinary(buf) {
    if (buf.slice(0,8).toString('ascii') !== '<roblox!') return {ok:false,err:'bukan rbxm binary'}
    let offset = 16
    const classMap = {}, instances = {}, parents = {}

    while (offset < buf.length - 4) {
        const chunkName = buf.slice(offset, offset+4).toString('ascii'); offset += 4
        const compSize = readLE32U(buf, offset); offset += 4
        const rawSize  = readLE32U(buf, offset); offset += 4
        offset += 4

        let chunkData
        if (compSize === 0) {
            chunkData = buf.slice(offset, offset + rawSize); offset += rawSize
        } else {
            try { chunkData = zlib.inflateSync(buf.slice(offset, offset + compSize)) } catch(e) { offset += compSize; continue }
            offset += compSize
        }

        if (chunkName === 'INST') {
            let p = 0
            const classIdx = readLE32U(chunkData, p); p += 4
            const classNameLen = readLE32U(chunkData, p); p += 4
            const className = chunkData.slice(p, p+classNameLen).toString('utf8'); p += classNameLen
            p += 1
            const instCount = readLE32U(chunkData, p); p += 4
            const rawRefs = chunkData.slice(p, p+instCount*4)
            const decoded = decodeInterleaved(rawRefs, instCount)
            let acc = 0
            const refs = []
            for (let i = 0; i < instCount; i++) {
                acc += decoded[i]; refs.push(acc)
                if (!BLOCKED_CLASSES.includes(className)) instances[acc] = {class: className, props: {}}
            }
            classMap[classIdx] = {name: className, refs}

        } else if (chunkName === 'PROP') {
            let p = 0
            const classIdx = readLE32U(chunkData, p); p += 4
            const propNameLen = readLE32U(chunkData, p); p += 4
            const propName = chunkData.slice(p, p+propNameLen).toString('utf8'); p += propNameLen
            const propType = chunkData[p]; p += 1
            const cls = classMap[classIdx]
            if (!cls) continue
            const count = cls.refs.length
            try {
                if (propType === 0x02) {
                    for (let i = 0; i < count; i++) {
                        const len = readLE32U(chunkData, p); p += 4
                        const val = chunkData.slice(p, p+len).toString('utf8'); p += len
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = val
                    }
                } else if (propType === 0x03) {
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = chunkData[p] !== 0
                        p++
                    }
                } else if (propType === 0x04) {
                    const raw = chunkData.slice(p, p+count*4); p += count*4
                    const vals = decodeInterleaved(raw, count)
                    for (let i = 0; i < count; i++) { const inst = instances[cls.refs[i]]; if (inst) inst.props[propName] = vals[i] }
                } else if (propType === 0x05) {
                    const raw = chunkData.slice(p, p+count*4); p += count*4
                    const vals = decodeInterleavedFloat(raw, count)
                    for (let i = 0; i < count; i++) { const inst = instances[cls.refs[i]]; if (inst) inst.props[propName] = vals[i] }
                } else if (propType === 0x09) {
                    const rawX = chunkData.slice(p, p+count*4); p += count*4
                    const rawY = chunkData.slice(p, p+count*4); p += count*4
                    const rawZ = chunkData.slice(p, p+count*4); p += count*4
                    const xs = decodeInterleavedFloat(rawX, count)
                    const ys = decodeInterleavedFloat(rawY, count)
                    const zs = decodeInterleavedFloat(rawZ, count)
                    for (let i = 0; i < count; i++) { const inst = instances[cls.refs[i]]; if (inst) inst.props[propName] = {x:xs[i],y:ys[i],z:zs[i]} }
                } else if (propType === 0x0E) {
                    const rawR = chunkData.slice(p, p+count*4); p += count*4
                    const rawG = chunkData.slice(p, p+count*4); p += count*4
                    const rawB = chunkData.slice(p, p+count*4); p += count*4
                    const rs = decodeInterleavedFloat(rawR, count)
                    const gs = decodeInterleavedFloat(rawG, count)
                    const bs = decodeInterleavedFloat(rawB, count)
                    for (let i = 0; i < count; i++) { const inst = instances[cls.refs[i]]; if (inst) inst.props[propName] = {r:rs[i],g:gs[i],b:bs[i]} }
                } else if (propType === 0x0D) {
                    for (let i = 0; i < count; i++) { const rotType = chunkData[p]; p++; if (rotType === 0) p += 36 }
                    const rawX = chunkData.slice(p, p+count*4); p += count*4
                    const rawY = chunkData.slice(p, p+count*4); p += count*4
                    const rawZ = chunkData.slice(p, p+count*4); p += count*4
                    const xs = decodeInterleavedFloat(rawX, count)
                    const ys = decodeInterleavedFloat(rawY, count)
                    const zs = decodeInterleavedFloat(rawZ, count)
                    for (let i = 0; i < count; i++) { const inst = instances[cls.refs[i]]; if (inst) inst.props[propName] = {x:xs[i],y:ys[i],z:zs[i]} }
                } else if (propType === 0x13) {
                    for (let i = 0; i < count; i++) {
                        const len = readLE32U(chunkData, p); p += 4
                        const val = chunkData.slice(p, p+len).toString('utf8'); p += len
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = val
                    }
                }
            } catch(e) {}

        } else if (chunkName === 'PRNT') {
            let p = 1
            const count = readLE32U(chunkData, p); p += 4
            const rawChildren = chunkData.slice(p, p+count*4); p += count*4
            const rawParents  = chunkData.slice(p, p+count*4)
            const children = decodeInterleaved(rawChildren, count)
            const parentRefs = decodeInterleaved(rawParents, count)
            let ca = 0, pa = 0
            for (let i = 0; i < count; i++) {
                ca += children[i]; pa += parentRefs[i]
                parents[ca] = pa
            }
        }
    }
    return {ok: true, instances: Object.values(instances), parents}
}

function parseRbxmx(xml) {
    const instances = []
    const itemRegex = /<Item class="([^"]+)"[^>]*referent="([^"]*)"[^>]*>([\s\S]*?)<\/Item>/g
    let match
    while ((match = itemRegex.exec(xml)) !== null) {
        const className = match[1], referent = match[2], body = match[3]
        if (BLOCKED_CLASSES.includes(className)) continue
        const props = {}; let m
        const nameMatch = /<string name="Name">(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/string>/.exec(body)
        if (nameMatch) props.Name = nameMatch[1]
        const v3r = /<Vector3 name="([^"]+)"><X>([\d\-.e]+)<\/X><Y>([\d\-.e]+)<\/Y><Z>([\d\-.e]+)<\/Z><\/Vector3>/g
        while ((m = v3r.exec(body)) !== null) props[m[1]] = {x:+m[2],y:+m[3],z:+m[4]}
        const c3r = /<Color3uint8 name="([^"]+)">(\d+)<\/Color3uint8>/g
        while ((m = c3r.exec(body)) !== null) { const v=parseInt(m[2]); props[m[1]]={r:((v>>16)&0xFF)/255,g:((v>>8)&0xFF)/255,b:(v&0xFF)/255} }
        const fr = /<float name="([^"]+)">([\d\-.e]+)<\/float>/g
        while ((m = fr.exec(body)) !== null) props[m[1]] = +m[2]
        const br = /<bool name="([^"]+)">(true|false)<\/bool>/g
        while ((m = br.exec(body)) !== null) props[m[1]] = m[2]==='true'
        const sr = /<string name="([^"]+)"><!\[CDATA\[([\s\S]*?)\]\]><\/string>/g
        while ((m = sr.exec(body)) !== null) props[m[1]] = m[2]
        const tr = /<token name="([^"]+)">(\d+)<\/token>/g
        while ((m = tr.exec(body)) !== null) props[m[1]] = +m[2]
        const cfr = /<CoordinateFrame name="([^"]+)"><X>([\d\-.e]+)<\/X><Y>([\d\-.e]+)<\/Y><Z>([\d\-.e]+)<\/Z>/g
        while ((m = cfr.exec(body)) !== null) if (!props[m[1]]) props[m[1]]={x:+m[2],y:+m[3],z:+m[4]}
        const conr = /<Content name="([^"]+)"><!\[CDATA\[([\s\S]*?)\]\]><\/Content>/g
        while ((m = conr.exec(body)) !== null) props[m[1]] = m[2]
        instances.push({class: className, referent, props})
    }
    return {ok: true, instances}
}

async function fetchAsset(id) {
    const apiKey = process.env.ROBLOX_API_KEY
    if (!apiKey) throw new Error('ROBLOX_API_KEY not set')

    // Step 1: get CDN URL via Open Cloud API
    const v2buf = await fetchUrl(
        `https://apis.roblox.com/asset-delivery-api/v1/assetId/${id}`,
        0,
        {'x-api-key': apiKey}
    )
    const v2str = v2buf.toString('utf8')

    // Cek apakah response JSON dengan locations
    let buf
    try {
        const v2json = JSON.parse(v2str)
        if (v2json.locations && v2json.locations[0]) {
            // Ada CDN URL, fetch dari sana
            buf = await fetchUrl(v2json.locations[0].location)
        } else if (v2json.errors) {
            throw new Error(JSON.stringify(v2json.errors))
        } else {
            buf = v2buf
        }
    } catch(e) {
        // Bukan JSON, langsung pakai sebagai file
        if (v2str.startsWith('<roblox') || v2buf[0] === 0x3C) {
            buf = v2buf
        } else {
            throw new Error('parse error: ' + e.message)
        }
    }

    // Decompress gzip
    if (buf[0] === 0x1f && buf[1] === 0x8b) {
        try { buf = zlib.gunzipSync(buf) } catch(e) {}
    }

    return buf
}

app.get('/asset', async (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.json({ok: false, err: 'bad id'})
    try {
        const buf = await fetchAsset(id)
        const header = buf.slice(0,20).toString('utf8')

        if (header.startsWith('<roblox')) {
            const parsed = parseRbxmx(buf.toString('utf8'))
            return res.json({ok: true, format: 'rbxmx', instances: parsed.instances})
        }

        if (buf.slice(0,8).toString('ascii') === '<roblox!') {
            const parsed = parseRbxmBinary(buf)
            if (parsed.ok) return res.json({ok: true, format: 'rbxm', instances: parsed.instances, parents: parsed.parents})
            return res.json({ok: false, err: parsed.err})
        }

        const magic = buf.slice(0,16).toString('hex')
        res.json({ok: true, format: 'unknown', magic, header: header.substring(0,20), size: buf.length})
    } catch(e) {
        res.json({ok: false, err: e.message})
    }
})

app.get('/ping', (req, res) => res.json({ok: true}))

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log('ready on', PORT))
