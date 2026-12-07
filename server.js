const express = require('express')
const https = require('https')
const app = express()

const BLOCKED_CLASSES = ['Script','LocalScript','ModuleScript','CoreScript']

function fetchUrl(url, depth = 0) {
    return new Promise((resolve, reject) => {
        if (depth > 5) return reject(new Error('too many redirects'))
        https.get(url, {
            headers: {'User-Agent': 'RobloxStudio/WinInet', 'Accept': '*/*'}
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

// ============================================================
// BINARY RBXM PARSER
// ============================================================
function readLE32(buf, offset) {
    return buf[offset] | (buf[offset+1] << 8) | (buf[offset+2] << 16) | (buf[offset+3] << 24)
}

function readLE32U(buf, offset) {
    return (buf[offset] | (buf[offset+1] << 8) | (buf[offset+2] << 16) | (buf[offset+3] << 24)) >>> 0
}

function decodeInterleaved(buf, count) {
    const result = new Int32Array(count)
    for (let i = 0; i < count; i++) {
        let val = 0
        for (let b = 0; b < 4; b++) {
            val |= buf[b * count + i] << (24 - b * 8)
        }
        // untransform
        result[i] = (val >>> 1) ^ -(val & 1)
    }
    return result
}

function decodeInterleavedFloat(buf, count) {
    const result = new Float32Array(count)
    for (let i = 0; i < count; i++) {
        let bytes = 0
        for (let b = 0; b < 4; b++) {
            bytes = (bytes << 8) | buf[b * count + i]
        }
        // rotate right 1
        bytes = ((bytes >>> 1) | (bytes << 31)) >>> 0
        const tmp = Buffer.alloc(4)
        tmp.writeUInt32BE(bytes, 0)
        result[i] = tmp.readFloatBE(0)
    }
    return result
}

const zlib = require('zlib')

function decompressChunk(buf, offset) {
    const compSize = readLE32U(buf, offset); offset += 4
    const rawSize  = readLE32U(buf, offset); offset += 4
    offset += 4 // reserved

    if (compSize === 0) {
        return buf.slice(offset, offset + rawSize)
    }
    return zlib.inflateSync(buf.slice(offset, offset + compSize))
}

function parseRbxmBinary(buf) {
    // Magic: <roblox!
    if (buf.slice(0,8).toString('ascii') !== '<roblox!') {
        return {ok: false, err: 'bukan rbxm binary'}
    }

    let offset = 16 // skip header

    const classMap = {}   // classIndex -> {name, instances:[referentId,...]}
    const instances = {}  // referentId -> {class, props:{}}
    const parents = {}    // referentId -> parentReferentId

    while (offset < buf.length - 4) {
        const chunkName = buf.slice(offset, offset+4).toString('ascii')
        offset += 4
        const compSize = readLE32U(buf, offset); offset += 4
        const rawSize  = readLE32U(buf, offset); offset += 4
        offset += 4 // reserved

        let chunkData
        if (compSize === 0) {
            chunkData = buf.slice(offset, offset + rawSize)
            offset += rawSize
        } else {
            chunkData = zlib.inflateSync(buf.slice(offset, offset + compSize))
            offset += compSize
        }

        if (chunkName === 'INST') {
            let p = 0
            const classIdx = readLE32U(chunkData, p); p += 4
            const classNameLen = readLE32U(chunkData, p); p += 4
            const className = chunkData.slice(p, p + classNameLen).toString('utf8'); p += classNameLen
            const isService = chunkData[p]; p += 1
            const instCount = readLE32U(chunkData, p); p += 4

            const refs = []
            let refAccum = 0
            for (let i = 0; i < instCount; i++) {
                // read interleaved int32
                // refs are stored as delta-encoded interleaved
            }

            // Simple: read raw referent IDs
            const rawRefs = chunkData.slice(p, p + instCount * 4)
            const decoded = decodeInterleaved(rawRefs, instCount)
            let acc = 0
            for (let i = 0; i < instCount; i++) {
                acc += decoded[i]
                refs.push(acc)
                if (!BLOCKED_CLASSES.includes(className)) {
                    instances[acc] = {class: className, props: {}, ref: acc}
                }
            }

            classMap[classIdx] = {name: className, refs}

        } else if (chunkName === 'PROP') {
            let p = 0
            const classIdx = readLE32U(chunkData, p); p += 4
            const propNameLen = readLE32U(chunkData, p); p += 4
            const propName = chunkData.slice(p, p + propNameLen).toString('utf8'); p += propNameLen
            const propType = chunkData[p]; p += 1

            const cls = classMap[classIdx]
            if (!cls) continue

            const count = cls.refs.length

            try {
                if (propType === 0x02) {
                    // String
                    for (let i = 0; i < count; i++) {
                        const len = readLE32U(chunkData, p); p += 4
                        const val = chunkData.slice(p, p + len).toString('utf8'); p += len
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = val
                    }
                } else if (propType === 0x03) {
                    // Bool
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = chunkData[p] !== 0
                        p += 1
                    }
                } else if (propType === 0x04) {
                    // Int32
                    const raw = chunkData.slice(p, p + count * 4); p += count * 4
                    const vals = decodeInterleaved(raw, count)
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = vals[i]
                    }
                } else if (propType === 0x05) {
                    // Float
                    const raw = chunkData.slice(p, p + count * 4); p += count * 4
                    const vals = decodeInterleavedFloat(raw, count)
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = vals[i]
                    }
                } else if (propType === 0x09) {
                    // Vector3
                    const rawX = chunkData.slice(p, p + count*4); p += count*4
                    const rawY = chunkData.slice(p, p + count*4); p += count*4
                    const rawZ = chunkData.slice(p, p + count*4); p += count*4
                    const xs = decodeInterleavedFloat(rawX, count)
                    const ys = decodeInterleavedFloat(rawY, count)
                    const zs = decodeInterleavedFloat(rawZ, count)
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = {x: xs[i], y: ys[i], z: zs[i]}
                    }
                } else if (propType === 0x0E) {
                    // Color3
                    const rawR = chunkData.slice(p, p + count*4); p += count*4
                    const rawG = chunkData.slice(p, p + count*4); p += count*4
                    const rawB = chunkData.slice(p, p + count*4); p += count*4
                    const rs = decodeInterleavedFloat(rawR, count)
                    const gs = decodeInterleavedFloat(rawG, count)
                    const bs = decodeInterleavedFloat(rawB, count)
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = {r: rs[i], g: gs[i], b: bs[i]}
                    }
                } else if (propType === 0x0D) {
                    // CFrame
                    const rots = []
                    for (let i = 0; i < count; i++) {
                        const rotType = chunkData[p]; p += 1
                        if (rotType === 0) {
                            const m = []
                            for (let j = 0; j < 9; j++) {
                                m.push(chunkData.readFloatBE(p)); p += 4
                            }
                            rots.push(m)
                        } else {
                            rots.push(rotType)
                        }
                    }
                    const rawX = chunkData.slice(p, p + count*4); p += count*4
                    const rawY = chunkData.slice(p, p + count*4); p += count*4
                    const rawZ = chunkData.slice(p, p + count*4); p += count*4
                    const xs = decodeInterleavedFloat(rawX, count)
                    const ys = decodeInterleavedFloat(rawY, count)
                    const zs = decodeInterleavedFloat(rawZ, count)
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = {x: xs[i], y: ys[i], z: zs[i]}
                    }
                } else if (propType === 0x1E) {
                    // BrickColor
                    const raw = chunkData.slice(p, p + count*4); p += count*4
                    for (let i = 0; i < count; i++) {
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = readLE32U(raw, i*4)
                    }
                } else if (propType === 0x13) {
                    // Content/string
                    for (let i = 0; i < count; i++) {
                        const len = readLE32U(chunkData, p); p += 4
                        const val = chunkData.slice(p, p + len).toString('utf8'); p += len
                        const inst = instances[cls.refs[i]]
                        if (inst) inst.props[propName] = val
                    }
                }
            } catch(e) {
                // skip prop parse error
            }

        } else if (chunkName === 'PRNT') {
            let p = 1 // skip version byte
            const count = readLE32U(chunkData, p); p += 4
            const rawChildren = chunkData.slice(p, p + count*4); p += count*4
            const rawParents  = chunkData.slice(p, p + count*4)
            const children = decodeInterleaved(rawChildren, count)
            const parentRefs = decodeInterleaved(rawParents, count)
            let ca = 0, pa = 0
            for (let i = 0; i < count; i++) {
                ca += children[i]
                pa += parentRefs[i]
                parents[ca] = pa
            }
        }
    }

    return {
        ok: true,
        instances: Object.values(instances),
        parents
    }
}

// ============================================================
// XML PARSER (rbxmx)
// ============================================================
function parseRbxmx(xml) {
    const instances = []
    const itemRegex = /<Item class="([^"]+)"[^>]*referent="([^"]*)"[^>]*>([\s\S]*?)<\/Item>/g
    let match
    while ((match = itemRegex.exec(xml)) !== null) {
        const className = match[1]
        const referent = match[2]
        const body = match[3]
        if (BLOCKED_CLASSES.includes(className)) continue
        const props = {}
        let m

        const nameMatch = /<string name="Name">(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/string>/.exec(body)
        if (nameMatch) props.Name = nameMatch[1]

        const v3r = /<Vector3 name="([^"]+)"><X>([\d\-.e]+)<\/X><Y>([\d\-.e]+)<\/Y><Z>([\d\-.e]+)<\/Z><\/Vector3>/g
        while ((m = v3r.exec(body)) !== null) props[m[1]] = {x:+m[2],y:+m[3],z:+m[4]}

        const c3r = /<Color3uint8 name="([^"]+)">(\d+)<\/Color3uint8>/g
        while ((m = c3r.exec(body)) !== null) {
            const v = parseInt(m[2])
            props[m[1]] = {r:((v>>16)&0xFF)/255, g:((v>>8)&0xFF)/255, b:(v&0xFF)/255}
        }

        const fr = /<float name="([^"]+)">([\d\-.e]+)<\/float>/g
        while ((m = fr.exec(body)) !== null) props[m[1]] = +m[2]

        const br = /<bool name="([^"]+)">(true|false)<\/bool>/g
        while ((m = br.exec(body)) !== null) props[m[1]] = m[2]==='true'

        const sr = /<string name="([^"]+)"><!\[CDATA\[([\s\S]*?)\]\]><\/string>/g
        while ((m = sr.exec(body)) !== null) props[m[1]] = m[2]

        const tr = /<token name="([^"]+)">(\d+)<\/token>/g
        while ((m = tr.exec(body)) !== null) props[m[1]] = +m[2]

        const cfr = /<CoordinateFrame name="([^"]+)"><X>([\d\-.e]+)<\/X><Y>([\d\-.e]+)<\/Y><Z>([\d\-.e]+)<\/Z>/g
        while ((m = cfr.exec(body)) !== null) if (!props[m[1]]) props[m[1]] = {x:+m[2],y:+m[3],z:+m[4]}

        const conr = /<Content name="([^"]+)"><!\[CDATA\[([\s\S]*?)\]\]><\/Content>/g
        while ((m = conr.exec(body)) !== null) props[m[1]] = m[2]

        instances.push({class: className, referent, props})
    }
    return {ok: true, instances}
}

app.get('/asset', async (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.json({ok: false, err: 'bad id'})
    try {
        const buf = await fetchUrl(`https://assetdelivery.roblox.com/v1/asset/?id=${id}`)
        const header = buf.slice(0, 20).toString('utf8')

        if (header.startsWith('<roblox version')) {
            // XML format
            const parsed = parseRbxmx(buf.toString('utf8'))
            return res.json({ok: true, format: 'rbxmx', instances: parsed.instances})
        }

        if (buf.slice(0,8).toString('ascii') === '<roblox!') {
            // Binary format
            const parsed = parseRbxmBinary(buf)
            if (parsed.ok) {
                return res.json({ok: true, format: 'rbxm', instances: parsed.instances, parents: parsed.parents})
            }
            return res.json({ok: false, err: parsed.err})
        }

        res.json({ok: true, format: 'unknown', size: buf.length, data: buf.toString('base64')})
    } catch(e) {
        res.json({ok: false, err: e.message})
    }
})

app.get('/ping', (req, res) => res.json({ok: true}))

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log('ready on', PORT))
