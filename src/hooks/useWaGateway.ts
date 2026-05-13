import { useState, useCallback, useEffect } from 'react'
import type { GatewayConfig, GatewayRecipient, SendOutcome } from '../types'
import { testGatewayConnection, sendMessage, sendImageMessage } from '../lib/wa-gateway'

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

        const result = imageUrl
          ? await sendImageMessage(config, outcomes[i].recipient.destination, imageUrl, message)
          : await sendMessage(config, outcomes[i].recipient.destination, message)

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
