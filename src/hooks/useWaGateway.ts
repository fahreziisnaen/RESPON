import { useState, useCallback, useEffect } from 'react'
import type { GatewayConfig, GatewayRecipient, SendOutcome } from '../types'
import { testGatewayConnection, sendMessage, sendImageMessage, sendVideoMessage, sendDocumentMessage, logWaSent } from '../lib/wa-gateway'

export function useWaGateway(
  config: GatewayConfig,
  recipients: GatewayRecipient[],
  onUpdateConfig: (cfg: GatewayConfig) => void | Promise<void>,
  onUpdateRecipients: (recs: GatewayRecipient[]) => void | Promise<void>,
) {
  const [gatewayOnline, setGatewayOnline] = useState<boolean | null>(null)
  const [checking, setChecking] = useState(false)

  const recheckGateway = useCallback(async (): Promise<boolean> => {
    if (!config.url?.trim()) {
      setGatewayOnline(null)
      return false
    }
    setChecking(true)
    try {
      const ok = await testGatewayConnection(config)
      setGatewayOnline(ok)
      return ok
    } finally {
      setChecking(false)
    }
  }, [config.url, config.apiKey])

  // Ping gateway on mount, when config changes, on window focus, and retry periodically when offline
  useEffect(() => {
    if (!config.url?.trim()) {
      setGatewayOnline(null)
      return
    }
    let cancelled = false
    setChecking(true)
    testGatewayConnection(config).then(ok => {
      if (!cancelled) {
        setGatewayOnline(ok)
        setChecking(false)
      }
    })
    const handleFocus = () => {
      testGatewayConnection(config).then(ok => {
        if (!cancelled) setGatewayOnline(ok)
      })
    }
    window.addEventListener('focus', handleFocus)
    return () => {
      cancelled = true
      window.removeEventListener('focus', handleFocus)
    }
  }, [config.url, config.apiKey])

  useEffect(() => {
    if (!config.url?.trim() || gatewayOnline !== false) return
    const timer = window.setInterval(() => {
      testGatewayConnection(config).then(ok => {
        setGatewayOnline(ok)
      })
    }, 30000)
    return () => window.clearInterval(timer)
  }, [config.url, config.apiKey, gatewayOnline])

  const sendBulk = useCallback(
    async (
      selectedRecipients: GatewayRecipient[],
      message: string,
      onUpdate: (outcomes: SendOutcome[]) => void,
      imageUrl?: string,
      videoUrl?: string,
      captionOn: 'image' | 'video' = 'image',  // media mana yang digabung teks saat keduanya ada
      documentUrl?: string,
      fileName?: string,
    ) => {
      const outcomes: SendOutcome[] = selectedRecipients.map(r => ({
        recipient: r,
        result: null,
        status: 'pending',
      }))
      onUpdate([...outcomes])

      for (let i = 0; i < outcomes.length; i++) {
        outcomes[i] = { ...outcomes[i], status: 'sending' }
        onUpdate([...outcomes])

        const dest = outcomes[i].recipient.destination
        // Kirim SEMUA media yang ada — flyer (gambar) UTAMA dulu, lalu video (MP4 SLD), lalu dokumen (PDF).
        // Teks (caption) ditempel di SATU media saja (primary); sisanya dikirim tanpa caption.
        let result: { success: boolean; error?: string }
        const jobIds: string[] = []   // utk fitur tarik/hapus pesan
        const parts: { jobId: string; kind: string }[] = []   // rincian per item (agar bisa ditarik satu-satu)
        const order: Array<'image' | 'video' | 'document'> = []
        if (imageUrl) order.push('image')
        if (videoUrl) order.push('video')
        if (documentUrl) order.push('document')

        if (order.length === 0) {
          const r = await sendMessage(config, dest, message)
          if (r.jobId) { jobIds.push(String(r.jobId)); parts.push({ jobId: String(r.jobId), kind: 'pesan' }) }
          result = r.success ? { success: true } : { success: false, error: r.error }
        } else {
          const primary = captionOn === 'video' && videoUrl ? 'video' : order[0]
          let ok = true
          let err: string | undefined
          for (let s = 0; s < order.length; s++) {
            // Jeda antar media + jitter acak (anti-deteksi pola otomatis WhatsApp).
            if (s > 0) await new Promise(r => setTimeout(r, 900 + Math.floor(Math.random() * 500)))
            const kind = order[s]
            const cap = kind === primary ? message : ''
            let r: { success: boolean; error?: string; jobId?: string }
            if (kind === 'image') r = await sendImageMessage(config, dest, imageUrl!, cap)
            else if (kind === 'video') r = await sendVideoMessage(config, dest, videoUrl!, cap)
            else r = await sendDocumentMessage(config, dest, documentUrl!, cap, fileName ?? 'Laporan.pdf')
            if (r.jobId) { jobIds.push(String(r.jobId)); parts.push({ jobId: String(r.jobId), kind }) }
            if (!r.success) { ok = false; err = r.error; break }
          }
          result = ok ? { success: true } : { success: false, error: err }
        }

        // Catat ke riwayat kirim (utk fitur Tarik) — fire-and-forget.
        if (jobIds.length) {
          const rec = outcomes[i].recipient
          void logWaSent({
            jobIds,
            parts,
            destination: dest,
            recipient: rec.name || dest,
            preview: message || (order.length ? `[${order.join('+')}]` : ''),
            media: order.length ? order.join('+') : 'text',
            lokasi: rec.lokasi?.[0] ?? '',
          })
        }

        outcomes[i] = { ...outcomes[i], result, status: result.success ? 'done' : 'error' }
        onUpdate([...outcomes])

        // Jeda antar penerima + jitter (anti-ban). Throttle utama tetap di gateway (limiter).
        if (i < outcomes.length - 1) {
          await new Promise(r => setTimeout(r, 1500 + Math.floor(Math.random() * 1200)))
        }
      }

      return outcomes
    },
    [config],
  )

  const isConfigured = Boolean(config.url?.trim())

  return {
    config,
    recipients,
    gatewayOnline,
    checking,
    isConfigured,
    recheckGateway,
    updateConfig: onUpdateConfig,
    updateRecipients: onUpdateRecipients,
    sendBulk,
  }
}
