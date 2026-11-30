import type { UserRecord } from '../types'

type ProfileFields = { full_name?: string; jabatan?: string; no_induk?: string; no_hp?: string; avatar?: string; gi?: string; ultg?: string }

function headers(token: string) {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
}

export async function listUsers(token: string): Promise<UserRecord[]> {
  try {
    const res = await fetch('/api/users', { headers: headers(token) })
    if (!res.ok) return []
    return res.json()
  } catch { return [] }
}

export async function createUser(
  token: string,
  data: { username: string; password: string; role: string } & ProfileFields,
): Promise<UserRecord | { error: string }> {
  try {
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify(data),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      return { error: json?.error ?? `Gagal menyimpan user (status ${res.status})` }
    }
    return json ?? { error: 'Format respon tidak valid' }
  } catch (err: any) {
    return { error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function updateUser(
  token: string,
  id: number,
  data: { username?: string; role?: string; password?: string } & ProfileFields,
): Promise<UserRecord | { error: string }> {
  try {
    const res = await fetch(`/api/users/${id}`, {
      method: 'PUT',
      headers: headers(token),
      body: JSON.stringify(data),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      return { error: json?.error ?? `Gagal memperbarui user (status ${res.status})` }
    }
    return json ?? { error: 'Format respon tidak valid' }
  } catch (err: any) {
    return { error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function deleteUser(
  token: string,
  id: number,
): Promise<{ ok?: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/users/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      return { error: json?.error ?? `Gagal menghapus user (status ${res.status})` }
    }
    return json ?? { ok: true }
  } catch (err: any) {
    return { error: err.message ?? 'Gagal menghubungi server' }
  }
}

// ── 2FA APIs ──────────────────────────────────────────────────
export async function setup2fa(token: string): Promise<{ secret: string; qrCode: string; otpauthUri: string } | { error: string }> {
  try {
    const res = await fetch('/api/auth/2fa/setup', {
      method: 'POST',
      headers: headers(token),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) return { error: json?.error ?? 'Gagal membuat QR Code 2FA' }
    return json
  } catch (err: any) {
    return { error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function enable2fa(
  token: string,
  secret: string,
  code: string,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/2fa/enable', {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({ secret, code }),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, error: json?.error ?? 'Gagal mengaktifkan 2FA' }
    return { ok: true, message: json?.message }
  } catch (err: any) {
    return { ok: false, error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function disable2fa(
  token: string,
  data: { password?: string; code?: string },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/2fa/disable', {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify(data),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, error: json?.error ?? 'Gagal menonaktifkan 2FA' }
    return { ok: true, message: json?.message }
  } catch (err: any) {
    return { ok: false, error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function updateOwnProfile(
  token: string,
  data: { full_name?: string; no_induk?: string; no_hp?: string; avatar?: string },
): Promise<UserRecord | { error: string }> {
  try {
    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: headers(token),
      body: JSON.stringify(data),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      return { error: json?.error ?? `Gagal memperbarui profil (status ${res.status})` }
    }
    return json ?? { error: 'Format respon tidak valid' }
  } catch (err: any) {
    return { error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function changeOwnPassword(
  token: string,
  data: { currentPassword: string; newPassword: string },
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify(data),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      return { ok: false, error: json?.error ?? `Gagal mengubah password (status ${res.status})` }
    }
    return { ok: true, message: json?.message }
  } catch (err: any) {
    return { ok: false, error: err.message ?? 'Gagal menghubungi server' }
  }
}

export async function resetUser2fa(
  token: string,
  userId: number,
): Promise<{ ok: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch(`/api/users/${userId}/reset-2fa`, {
      method: 'POST',
      headers: headers(token),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) return { ok: false, error: json?.error ?? 'Gagal me-reset 2FA pengguna' }
    return { ok: true, message: json?.message }
  } catch (err: any) {
    return { ok: false, error: err.message ?? 'Gagal menghubungi server' }
  }
}

export interface ImportUserPayloadItem {
  rowNumber: number
  username: string
  password?: string
  role: 'superadmin' | 'admin_ultg' | 'admin_gi' | 'admin_pdkb'
  full_name: string
  jabatan: string
  no_induk: string
  no_hp: string
  gi: string
  ultg: string
}

export interface ImportUsersResultRow {
  row: number
  username: string
  status: 'created' | 'updated' | 'skipped' | 'error'
  reason?: string
}

export interface ImportUsersResponse {
  ok?: boolean
  error?: string
  summary?: {
    total: number
    created: number
    updated: number
    skipped: number
    failed: number
  }
  results?: ImportUsersResultRow[]
}

export async function importUsers(
  token: string,
  users: ImportUserPayloadItem[],
  mode: 'skip' | 'upsert' = 'skip',
): Promise<ImportUsersResponse> {
  try {
    const res = await fetch('/api/users/import', {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify({ users, mode }),
    })
    const json = await res.json().catch(() => null)
    if (!res.ok) {
      return { error: json?.error ?? `Gagal mengimport user (status ${res.status})` }
    }
    return json ?? { error: 'Format respon tidak valid' }
  } catch (err: any) {
    return { error: err.message ?? 'Gagal menghubungi server' }
  }
}
