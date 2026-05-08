import express from 'express'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_DIR = process.env.DATA_DIR ?? join(__dirname, 'data')
const DATA_FILE = join(DATA_DIR, 'settings.json')

// Ensure data directory exists
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true })

function readStore() {
  try {
    return JSON.parse(readFileSync(DATA_FILE, 'utf8'))
  } catch {
    return {}
  }
}

function writeStore(store) {
  writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8')
}

const app = express()
app.use(express.json({ limit: '1mb' }))

app.get('/api/health', (_req, res) => res.json({ ok: true }))

app.get('/api/settings/:key', (req, res) => {
  const store = readStore()
  const val = store[req.params.key]
  res.json({ value: val ?? null })
})

app.put('/api/settings/:key', (req, res) => {
  const store = readStore()
  store[req.params.key] = req.body
  writeStore(store)
  res.json({ ok: true })
})

const PORT = process.env.PORT ?? 3001
app.listen(PORT, () => console.log(`[PLN API] listening on :${PORT}`))
