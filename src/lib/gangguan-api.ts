import type { DeklarasiFormData, GangguanRecord, HistoryType } from '../types'

function getToken(): string | null {
  try {
    const raw = localStorage.getItem('pln_auth_v2') ?? sessionStorage.getItem('pln_auth_v2')
    return raw ? (JSON.parse(raw) as { token?: string }).token ?? null : null
  } catch { return null }
}

export function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function listGangguan(type?: HistoryType, _lokasi?: string[]): Promise<GangguanRecord[]> {
  try {
    const qs = new URLSearchParams()
    if (type) qs.set('type', type)
    // lokasi filter: server handles admin_gi automatically, but pass for explicit filtering
    // Note: server-side auto-filters admin_gi by session, so this param is for superadmin/ultg explicit filter
    const url = `/api/gangguan${qs.toString() ? `?${qs}` : ''}`
    const res = await fetch(url, { headers: authHeaders() })
    if (!res.ok) return []
    return res.json()
  } catch {
    return []
  }
}

export async function getGangguan(id: number): Promise<(GangguanRecord & { data: unknown }) | null> {
  try {
    const res = await fetch(`/api/gangguan/${id}`, { headers: authHeaders() })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

export async function saveGangguan(data: DeklarasiFormData): Promise<GangguanRecord | null> {
  try {
    const res = await fetch('/api/gangguan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(data),
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

export async function saveRecord(params: {
  type: HistoryType
  data: unknown
  meta: { label: string; tanggal: string; waktu: string; lokasi: string; summary: string }
}): Promise<GangguanRecord | null> {
  try {
    const res = await fetch('/api/gangguan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(params),
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

export async function updateGangguan(id: number, data: DeklarasiFormData): Promise<GangguanRecord | null> {
  try {
    const res = await fetch(`/api/gangguan/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(data),
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

export async function updateRecord(
  id: number,
  params: Parameters<typeof saveRecord>[0],
): Promise<GangguanRecord | null> {
  try {
    const res = await fetch(`/api/gangguan/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(params),
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

export async function deleteGangguan(id: number): Promise<boolean> {
  try {
    const res = await fetch(`/api/gangguan/${id}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
    return res.ok
  } catch {
    return false
  }
}
