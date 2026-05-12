import type { DeklarasiFormData, GangguanRecord, HistoryType } from '../types'

export async function listGangguan(type?: HistoryType): Promise<GangguanRecord[]> {
  try {
    const url = type ? `/api/gangguan?type=${type}` : '/api/gangguan'
    const res = await fetch(url)
    if (!res.ok) return []
    return res.json()
  } catch {
    return []
  }
}

export async function getGangguan(id: number): Promise<(GangguanRecord & { data: unknown }) | null> {
  try {
    const res = await fetch(`/api/gangguan/${id}`)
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!res.ok) return null
    return res.json()
  } catch {
    return null
  }
}

export async function deleteGangguan(id: number): Promise<boolean> {
  try {
    const res = await fetch(`/api/gangguan/${id}`, { method: 'DELETE' })
    return res.ok
  } catch {
    return false
  }
}
