import type { DeklarasiFormData, GangguanRecord } from '../types'

export async function listGangguan(): Promise<GangguanRecord[]> {
  try {
    const res = await fetch('/api/gangguan')
    if (!res.ok) return []
    return res.json()
  } catch {
    return []
  }
}

export async function getGangguan(id: number): Promise<(GangguanRecord & { data: DeklarasiFormData }) | null> {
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
