import type { DeklarasiFormData, GangguanRecord, HistoryType } from '../types'

function getToken(): string | null {
  try {
    const raw = localStorage.getItem('pln_auth_v2') ?? sessionStorage.getItem('pln_auth_v2')
    return raw ? (JSON.parse(raw) as { token?: string }).token ?? null : null
  } catch { return null }
}

function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export async function listGangguan(type?: HistoryType): Promise<GangguanRecord[]> {
  try {
    const url = type ? `/api/gangguan?type=${type}` : '/api/gangguan'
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
