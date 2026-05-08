import { useState, useCallback, useEffect } from 'react'
import type { GatewayConfig, GatewayRecipient, SendOutcome } from '../types'
import {
  loadGatewayConfig,
  saveGatewayConfig,
  loadRecipients,
  saveRecipients,
  testGatewayConnection,
  sendMessage,
} from '../lib/phillip-gateway'

export function usePhillipGateway() {
  const [config, setConfig] = useState<GatewayConfig>(loadGatewayConfig)
  const [recipients, setRecipients] = useState<GatewayRecipient[]>(loadRecipients)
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

  const updateConfig = useCallback((next: GatewayConfig) => {
    setConfig(next)
    saveGatewayConfig(next)
  }, [])

  const updateRecipients = useCallback((next: GatewayRecipient[]) => {
    setRecipients(next)
    saveRecipients(next)
  }, [])

  const checkConnection = useCallback(async () => {
    setChecking(true)
    const ok = await testGatewayConnection(config)
    setGatewayOnline(ok)
    setChecking(false)
    return ok
  }, [config])

  /**
   * Send one message to a list of recipients.
   * Returns live-updating outcomes via the onUpdate callback so the UI
   * can show per-recipient progress in real time.
   */
  const sendBulk = useCallback(
    async (
      selectedRecipients: GatewayRecipient[],
      message: string,
      onUpdate: (outcomes: SendOutcome[]) => void,
    ) => {
      // Initialise all as pending
      const outcomes: SendOutcome[] = selectedRecipients.map(r => ({
        recipient: r,
        result: null,
        status: 'pending',
      }))
      onUpdate([...outcomes])

      for (let i = 0; i < outcomes.length; i++) {
        // Mark current as sending
        outcomes[i] = { ...outcomes[i], status: 'sending' }
        onUpdate([...outcomes])

        const result = await sendMessage(config, outcomes[i].recipient.destination, message)

        outcomes[i] = {
          ...outcomes[i],
          result,
          status: result.success ? 'done' : 'error',
        }
        onUpdate([...outcomes])

        // 800 ms throttle between sends (avoid gateway rate-limit)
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
    updateConfig,
    updateRecipients,
    checkConnection,
    sendBulk,
  }
}
