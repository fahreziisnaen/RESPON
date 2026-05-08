const BASE = '/api/settings'

export async function fetchSetting<T>(key: string): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}/${key}`)
    if (!res.ok) return null
    const data = await res.json() as { value: T | null }
    return data.value
  } catch {
    return null
  }
}

export async function putSetting<T>(key: string, value: T): Promise<void> {
  try {
    await fetch(`${BASE}/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    })
  } catch {
    // silently fail — localStorage is the immediate cache
  }
}
