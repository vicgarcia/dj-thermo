// downloads the SAM 2.1 hiera-small ONNX export into resources/models (bundled as extraResources).
// pinned to one revision and checked by sha256, so a changed upstream file fails loudly instead of
// shipping silently. files already present with the right hash are skipped.
//
//   npm run fetch-model

import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

// onnx-community/sam2.1-hiera-small-ONNX (apache-2.0, from facebook/sam2.1-hiera-small)
const REPO = 'onnx-community/sam2.1-hiera-small-ONNX'
const REVISION = 'e0218acf80c8609ba2c7e53ef9666927653193fa'

// fp32 for parity with the torch viewer. the .onnx files name their .onnx_data by file name, so the
// names must stay as upstream has them
const FILES = [
  {
    name: 'vision_encoder.onnx',
    sizeBytes: 467_440,
    sha256: 'aacf1f7137bb6fffcf6bf166abcfabe28f57a76059254f3fb611c4a64a208119',
  },
  {
    name: 'vision_encoder.onnx_data',
    sizeBytes: 162_476_288,
    sha256: '260fd1f0a34e72a3dc79a739e563b4facc0ba75504818b433a1f808e66637456',
  },
  {
    name: 'prompt_encoder_mask_decoder.onnx',
    sizeBytes: 213_114,
    sha256: '079c59b261f723ff5c6a125e69b0170a957b21c58738c28d2b0394ecd0587d7f',
  },
  {
    name: 'prompt_encoder_mask_decoder.onnx_data',
    sizeBytes: 20_958_208,
    sha256: 'f9e59a584ab8ced21fa812c211bc01084204db1c9e92a5ef4fb3a49972b4e864',
  },
]

const OUT_DIR = join(import.meta.dirname, '..', 'resources', 'models')

async function sha256Of(path) {
  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  return hash.digest('hex')
}

async function present(path, file) {
  try {
    if ((await stat(path)).size !== file.sizeBytes) return false
  } catch {
    return false
  }
  return (await sha256Of(path)) === file.sha256
}

async function download(file) {
  const path = join(OUT_DIR, file.name)
  if (await present(path, file)) {
    console.log(`ok       ${file.name}`)
    return
  }
  const url = `https://huggingface.co/${REPO}/resolve/${REVISION}/onnx/${file.name}`
  const response = await fetch(url)
  if (!response.ok || !response.body) throw new Error(`${file.name}: HTTP ${response.status}`)
  // hash while streaming, into a temp name, so an interrupted run never leaves a bad file behind
  const hash = createHash('sha256')
  let received = 0
  let lastPct = -1
  const meter = new Transform({
    transform(chunk, _encoding, done) {
      hash.update(chunk)
      received += chunk.length
      const pct = Math.floor((received / file.sizeBytes) * 100)
      if (process.stdout.isTTY && pct !== lastPct) {
        lastPct = pct
        process.stdout.write(`\rfetching ${file.name} ${pct}%`)
      }
      done(null, chunk)
    },
  })
  const temp = `${path}.part`
  try {
    await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(temp))
    const digest = hash.digest('hex')
    if (digest !== file.sha256) throw new Error(`${file.name}: sha256 ${digest}, want ${file.sha256}`)
    await rename(temp, path)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
  if (process.stdout.isTTY) process.stdout.write('\r')
  console.log(`fetched  ${file.name} (${(file.sizeBytes / 1e6).toFixed(1)} MB)`)
}

await mkdir(OUT_DIR, { recursive: true })
for (const file of FILES) await download(file)
