import { useState, useCallback, useEffect } from 'react'
import type { GatewayConfig, GatewayRecipient, SendOutcome } from '../types'
import { testGatewayConnection, sendMessage, sendImageMessage, sendVideoMessage, sendDocumentMessage } from '../lib/wa-gateway'

export function useWaGateway(
  config: GatewayConfig,
  recipients: GatewayRecipient[],
  onUpdateConfig: (cfg: GatewayConfig) => void | Promise<void>,
  onUpdateRecipients: (recs: GatewayRecipient[]) => void | Promise<void>,
) {
  const [gatewayOnline, setGatewayOnline] = useState<boolean | null>(null)
  const [checking, setChecking] = useState(false)

  // Ping gateway on mount and when config URL changes
  useEffect(() => {
    if (!config.url) {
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
    return () => { cancelled = true }
  }, [config.url])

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
        let result
        if (documentUrl) {
          // Dokumen (PDF laporan) — caption = teks analisa
          result = await sendDocumentMessage(config, dest, documentUrl, message, fileName ?? 'Laporan.pdf')
        } else if (imageUrl && videoUrl) {
          // Keduanya dikirim. Teks (caption) hanya nempel di salah satu sesuai pilihan.
          let first, second
          if (captionOn === 'video') {
            first  = await sendVideoMessage(config, dest, videoUrl, message)
            if (first.success) {
              await new Promise(r => setTimeout(r, 600))
              second = await sendImageMessage(config, dest, imageUrl, '')
            } else second = first
          } else {
            first  = await sendImageMessage(config, dest, imageUrl, message)
            if (first.success) {
              await new Promise(r => setTimeout(r, 600))
              second = await sendVideoMessage(config, dest, videoUrl, '')
            } else second = first
          }
          result = first.success && second.success
            ? { success: true }
            : { success: false, error: !first.success ? first.error : second.error }
        } else if (videoUrl) {
          result = await sendVideoMessage(config, dest, videoUrl, message)
        } else if (imageUrl) {
          result = await sendImageMessage(config, dest, imageUrl, message)
        } else {
          result = await sendMessage(config, dest, message)
        }

        outcomes[i] = { ...outcomes[i], result, status: result.success ? 'done' : 'error' }
        onUpdate([...outcomes])

        if (i < outcomes.length - 1) {
          await new Promise(r => setTimeout(r, 800))
        }
      }

      return outcomes
    },
    [config],
  )

  const isConfigured = Boolean(config.url && config.apiKey)

  return {
    config,
    recipients,
    gatewayOnline,
    checking,
    isConfigured,
    updateConfig: onUpdateConfig,
    updateRecipients: onUpdateRecipients,
    sendBulk,
  }
}
