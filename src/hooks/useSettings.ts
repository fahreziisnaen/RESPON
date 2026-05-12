import { useState, useEffect, useCallback } from 'react'
import type { GatewayConfig, GatewayRecipient, DataMaster } from '../types'
import { DEFAULT_GATEWAY_CONFIG, DEFAULT_RECIPIENTS } from '../lib/wa-gateway'
import { DEFAULT_DATA_MASTER, saveDataMaster } from '../lib/data-master'
import { fetchSetting, putSetting } from '../lib/settings-api'

const GW_CONFIG_KEY  = 'gateway_config'
const RECIPIENTS_KEY = 'recipients'
const DATA_MASTER_KEY = 'data_master'

/**
 * Application-level settings hook.
 *
 * Gateway config, recipients, and data master are APPLICATION config —
 * they live in the database and are shared across all users/devices.
 *
 * - GET: no auth needed (public endpoint)
 * - PUT: requires admin token
 */
export function useSettings(token?: string) {
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>(DEFAULT_GATEWAY_CONFIG)
  const [recipients, setRecipients]       = useState<GatewayRecipient[]>(DEFAULT_RECIPIENTS)
  const [dataMaster, setDataMaster]       = useState<DataMaster>(DEFAULT_DATA_MASTER)
  const [syncing, setSyncing]             = useState(true)   // starts true — loading from DB
  const [synced, setSynced]               = useState(false)
  const [syncError, setSyncError]         = useState<string | null>(null)

  // Load app config from DB on mount — no auth needed
  useEffect(() => {
    let cancelled = false
    setSyncing(true)

    Promise.all([
      fetchSetting<GatewayConfig>(GW_CONFIG_KEY),
      fetchSetting<GatewayRecipient[]>(RECIPIENTS_KEY),
      fetchSetting<DataMaster>(DATA_MASTER_KEY),
    ]).then(([gwCfg, recs, dm]) => {
      if (cancelled) return
      if (gwCfg) {
        setGatewayConfig({ ...DEFAULT_GATEWAY_CONFIG, ...gwCfg })
      }
      if (recs && Array.isArray(recs) && recs.length > 0) {
        setRecipients(recs)
      }
      if (dm) {
        const merged = { ...DEFAULT_DATA_MASTER, ...dm }
        setDataMaster(merged)
        saveDataMaster(merged)  // keep data-master localStorage for offline form usage
      }
    }).catch(() => {
      if (!cancelled) setSyncError('Gagal memuat konfigurasi dari server.')
    }).finally(() => {
      if (!cancelled) {
        setSyncing(false)
        setSynced(true)
      }
    })

    return () => { cancelled = true }
  }, [])  // app config — load once on mount, no token needed

  const updateGatewayConfig = useCallback(async (cfg: GatewayConfig) => {
    setGatewayConfig(cfg)
    const ok = await putSetting(GW_CONFIG_KEY, cfg, token)
    if (!ok) setSyncError('Gagal menyimpan konfigurasi gateway ke server. Cek koneksi API.')
  }, [token])

  const updateRecipients = useCallback(async (recs: GatewayRecipient[]) => {
    setRecipients(recs)
    const ok = await putSetting(RECIPIENTS_KEY, recs, token)
    if (!ok) setSyncError('Gagal menyimpan daftar kontak ke server. Cek koneksi API.')
  }, [token])

  const updateDataMaster = useCallback(async (dm: DataMaster) => {
    setDataMaster(dm)
    saveDataMaster(dm)
    const ok = await putSetting(DATA_MASTER_KEY, dm, token)
    if (!ok) setSyncError('Gagal menyimpan data master ke server. Cek koneksi API.')
  }, [token])

  const clearSyncError = useCallback(() => setSyncError(null), [])

  return {
    gatewayConfig,
    recipients,
    dataMaster,
    syncing,
    synced,
    syncError,
    clearSyncError,
    updateGatewayConfig,
    updateRecipients,
    updateDataMaster,
  }
}
