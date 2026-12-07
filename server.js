const express = require('express')
const https = require('https')
const app = express()

const BLOCKED_CLASSES = [
    'Script', 'LocalScript', 'ModuleScript',
    'CoreScript', 'BackpackItem'
]

const ALLOWED_CLASSES = [
    'Model', 'Part', 'WedgePart', 'CornerWedgePart', 'TrussPart',
    'MeshPart', 'SpecialMesh', 'UnionOperation',
    'Decal', 'Texture', 'SurfaceAppearance',
    'Folder', 'Configuration',
    'Attachment', 'Weld', 'WeldConstraint', 'Motor6D',
    'PointLight', 'SpotLight', 'SurfaceLight',
    'ParticleEmitter', 'Fire', 'Smoke', 'Sparkles', 'Beam', 'Trail',
    'BillboardGui', 'SurfaceGui', 'TextLabel', 'ImageLabel', 'Frame',
    'SelectionBox', 'Highlight',
    'Sound', 'ClickDetector', 'ProximityPrompt',
    'StringValue', 'NumberValue', 'BoolValue', 'IntValue',
    'Vector3Value', 'Color3Value', 'ObjectValue',
    'Humanoid', 'HumanoidDescription', 'Animator',
    'AnimationController', 'Animation',
    'BodyPosition', 'BodyVelocity', 'BodyGyro', 'BodyForce',
    'HingeConstraint', 'BallSocketConstraint', 'RodConstraint',
    'RopeConstraint', 'SpringConstraint', 'PrismaticConstraint',
]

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

function parseRbxmx(xml) {
    const instances = []

    // Flatten nested Item — ambil semua Item
    const itemRegex = /<Item class="([^"]+)"[^>]*referent="([^"]*)"[^>]*>([\s\S]*?)<\/Item>/g
    let match

    while ((match = itemRegex.exec(xml)) !== null) {
        const className = match[1]
        const referent = match[2]
        const body = match[3]

        // Skip script dan class tidak dikenal
        if (BLOCKED_CLASSES.includes(className)) continue
        if (!ALLOWED_CLASSES.includes(className)) continue

        const props = {}
        let m

        // Name
        const nameMatch = /<string name="Name">(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/string>/.exec(body)
        if (nameMatch) props.Name = nameMatch[1]

        // Vector3
        const v3r = /<Vector3 name="([^"]+)"><X>([\d\-.e]+)<\/X><Y>([\d\-.e]+)<\/Y><Z>([\d\-.e]+)<\/Z><\/Vector3>/g
        while ((m = v3r.exec(body)) !== null) {
            props[m[1]] = {x: parseFloat(m[2]), y: parseFloat(m[3]), z: parseFloat(m[4])}
        }

        // Color3uint8
        const c3r = /<Color3uint8 name="([^"]+)">(\d+)<\/Color3uint8>/g
        while ((m = c3r.exec(body)) !== null) {
            const v = parseInt(m[2])
            props[m[1]] = {
                r: ((v >> 16) & 0xFF) / 255,
                g: ((v >> 8) & 0xFF) / 255,
                b: (v & 0xFF) / 255
            }
        }

        // Color3 float
        const c3fr = /<Color3 name="([^"]+)"><R>([\d.e]+)<\/R><G>([\d.e]+)<\/G><B>([\d.e]+)<\/B><\/Color3>/g
        while ((m = c3fr.exec(body)) !== null) {
            props[m[1]] = {r: parseFloat(m[2]), g: parseFloat(m[3]), b: parseFloat(m[4])}
        }

        // float
        const fr = /<float name="([^"]+)">([\d\-.e]+)<\/float>/g
        while ((m = fr.exec(body)) !== null) {
            props[m[1]] = parseFloat(m[2])
        }

        // int
        const ir = /<int name="([^"]+)">([\d\-]+)<\/int>/g
        while ((m = ir.exec(body)) !== null) {
            props[m[1]] = parseInt(m[2])
        }

        // bool
        const br = /<bool name="([^"]+)">(true|false)<\/bool>/g
        while ((m = br.exec(body)) !== null) {
            props[m[1]] = m[2] === 'true'
        }

        // string CDATA
        const sr = /<string name="([^"]+)"><!\[CDATA\[([\s\S]*?)\]\]><\/string>/g
        while ((m = sr.exec(body)) !== null) {
            props[m[1]] = m[2]
        }
        // string plain
        const sr2 = /<string name="([^"]+)">([^<]*)<\/string>/g
        while ((m = sr2.exec(body)) !== null) {
            if (!props[m[1]]) props[m[1]] = m[2]
        }

        // token (Enum)
        const tr = /<token name="([^"]+)">(\d+)<\/token>/g
        while ((m = tr.exec(body)) !== null) {
            props[m[1]] = parseInt(m[2])
        }

        // CoordinateFrame (CFrame) — ambil posisi X Y Z
        const cfr = /<CoordinateFrame name="([^"]+)"><X>([\d\-.e]+)<\/X><Y>([\d\-.e]+)<\/Y><Z>([\d\-.e]+)<\/Z>/g
        while ((m = cfr.exec(body)) !== null) {
            if (!props[m[1]]) props[m[1]] = {x: parseFloat(m[2]), y: parseFloat(m[3]), z: parseFloat(m[4])}
        }

        // Content (asset url)
        const conr = /<Content name="([^"]+)"><!\[CDATA\[([\s\S]*?)\]\]><\/Content>/g
        while ((m = conr.exec(body)) !== null) {
            props[m[1]] = m[2]
        }
        const conr2 = /<Content name="([^"]+)"><url>([\s\S]*?)<\/url><\/Content>/g
        while ((m = conr2.exec(body)) !== null) {
            props[m[1]] = m[2]
        }

        instances.push({class: className, referent, props})
    }

    return {ok: true, instances}
}

app.get('/asset', async (req, res) => {
    const id = parseInt(req.query.id)
    if (!id || id <= 0) return res.json({ok: false, err: 'bad id'})
    try {
        const buf = await fetchUrl(`https://assetdelivery.roblox.com/v1/asset/?id=${id}`)
        const str = buf.toString('utf8', 0, 20)

        if (str.startsWith('<roblox')) {
            const parsed = parseRbxmx(buf.toString('utf8'))
            if (parsed.ok) {
                return res.json({ok: true, format: 'rbxmx', instances: parsed.instances})
            }
            return res.json({ok: false, err: 'parse gagal'})
        }

        // Binary rbxm — kirim base64 dulu
        res.json({ok: true, format: 'binary', size: buf.length, data: buf.toString('base64')})
    } catch(e) {
        res.json({ok: false, err: e.message})
    }
})

app.get('/ping', (req, res) => res.json({ok: true}))

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log('ready on', PORT))
