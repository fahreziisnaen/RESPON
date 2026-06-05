import { useCallback, useEffect, useState } from 'react'

const DRAFT_TTL = 12 * 60 * 60 * 1000 // 12 jam — draft kedaluwarsa otomatis

type DraftEnvelope<T> = { data: T; ts: number }

/** Baca draft dari localStorage. Null jika tidak ada atau sudah kedaluwarsa. */
export function readDraft<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const { data, ts } = JSON.parse(raw) as DraftEnvelope<T>
    if (Date.now() - ts < DRAFT_TTL) return data
    localStorage.removeItem(key)
  } catch {
    localStorage.removeItem(key)
  }
  return null
}

export function clearDraftNow(key: string) {
  localStorage.removeItem(key)
}

/**
 * Auto-save form ke localStorage setiap kali berubah (debounce 800ms).
 * Kembalikan hasDraft (true = form berhasil dipulihkan dari sesi sebelumnya)
 * dan clearDraft() untuk membersihkan draft setelah simpan / reset.
 */
export function useFormDraft<T extends object>(
  key: string,
  form: T,
  enabled: boolean,
): { hasDraft: boolean; clearDraft: () => void } {
  const [hasDraft, setHasDraft] = useState(() => enabled && !!readDraft<T>(key))

  useEffect(() => {
    if (!enabled) return
    const timer = setTimeout(() => {
      localStorage.setItem(key, JSON.stringify({ data: form, ts: Date.now() } satisfies DraftEnvelope<T>))
    }, 800)
    return () => clearTimeout(timer)
  }, [key, form, enabled])

  const clearDraft = useCallback(() => {
    localStorage.removeItem(key)
    setHasDraft(false)
  }, [key])

  return { hasDraft, clearDraft }
}
