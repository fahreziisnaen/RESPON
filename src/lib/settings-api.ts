const BASE = '/api/settings'

export async function fetchSetting<T>(key: string, token?: string): Promise<T | null> {
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = `Bearer ${token}`
    const res = await fetch(`${BASE}/${key}`, { headers })
    if (!res.ok) return null
    const data = await res.json() as { value: T | null }
    return data.value
  } catch {
    return null
  }
}

// ── Data Master scoped per-UPT ────────────────────────────────
// upt kosong/undefined = Global Default. Non-kosong = scope UPT tertentu (superadmin).

export async function fetchDataMasterScoped<T>(upt: string, token?: string): Promise<T | null> {
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = `Bearer ${token}`
    const qs = upt ? `?upt=${encodeURIComponent(upt)}` : ''
    const res = await fetch(`${BASE}/data_master${qs}`, { headers })
    if (!res.ok) return null
    const data = await res.json() as { value: T | null }
    return data.value
  } catch {
    return null
  }
}

export async function putDataMasterScoped<T>(value: T, upt: string, token?: string): Promise<{ ok: boolean; status: number }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  const qs = upt ? `?upt=${encodeURIComponent(upt)}` : ''
  try {
    const res = await fetch(`${BASE}/data_master${qs}`, { method: 'PUT', headers, body: JSON.stringify(value) })
    return { ok: res.ok, status: res.status }
  } catch {
    return { ok: false, status: 0 }
  }
}

export async function copyDataMaster(from: string, to: string, token?: string): Promise<{ ok: boolean; status: number }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  try {
    const res = await fetch(`${BASE}/data_master/copy`, { method: 'POST', headers, body: JSON.stringify({ from, to }) })
    return { ok: res.ok, status: res.status }
  } catch {
    return { ok: false, status: 0 }
  }
}

export async function putSetting<T>(key: string, value: T, token?: string): Promise<{ ok: boolean; status: number }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE}/${key}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(value),
      })
      if (res.ok) return { ok: true, status: res.status }
      // Auth errors won't be fixed by retrying
      if (res.status === 401 || res.status === 403) return { ok: false, status: res.status }
    } catch { /* network error, will retry */ }
    if (attempt < 2) await new Promise(r => setTimeout(r, 800 * (attempt + 1)))
  }
  return { ok: false, status: 0 }
}
