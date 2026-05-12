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

export async function putSetting<T>(key: string, value: T, token?: string): Promise<boolean> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE}/${key}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(value),
      })
      if (res.ok) return true
    } catch { /* network error, will retry */ }
    if (attempt < 2) await new Promise(r => setTimeout(r, 800 * (attempt + 1)))
  }
  return false
}
