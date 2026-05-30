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
  const res = await fetch('/api/users', {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(data),
  })
  return res.json()
}

export async function updateUser(
  token: string,
  id: number,
  data: { username?: string; role?: string; password?: string } & ProfileFields,
): Promise<UserRecord | { error: string }> {
  const res = await fetch(`/api/users/${id}`, {
    method: 'PUT',
    headers: headers(token),
    body: JSON.stringify(data),
  })
  return res.json()
}

export async function deleteUser(
  token: string,
  id: number,
): Promise<{ ok?: boolean; error?: string }> {
  const res = await fetch(`/api/users/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  return res.json()
}
