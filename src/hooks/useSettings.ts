import { useState, useEffect, useCallback } from 'react'
import type { GatewayConfig, GatewayRecipient, DataMaster } from '../types'
import { DEFAULT_GATEWAY_CONFIG } from '../lib/wa-gateway'
import { DEFAULT_DATA_MASTER, getDataMaster, saveDataMaster } from '../lib/data-master'
import { fetchSetting, putSetting } from '../lib/settings-api'

const GW_CONFIG_KEY   = 'gateway_config'
const RECIPIENTS_KEY  = 'recipients'
const DATA_MASTER_KEY = 'data_master'

/**
 * Application-level settings hook.
 * All data comes from the API (MySQL). localStorage is only an offline cache.
 * No hardcoded defaults — the API seeds initial data on first run.
 */
export function useSettings(token?: string) {
  // Initialise from localStorage cache so forms aren't empty during the API fetch
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>(DEFAULT_GATEWAY_CONFIG)
  const [recipients, setRecipients]       = useState<GatewayRecipient[]>([])
  const [dataMaster, setDataMaster]       = useState<DataMaster>(() => getDataMaster())
  const [syncing, setSyncing]             = useState(true)
  const [synced, setSynced]               = useState(false)
  const [syncError, setSyncError]         = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setSyncing(true)

    Promise.all([
      fetchSetting<GatewayConfig>(GW_CONFIG_KEY, token),
      fetchSetting<GatewayRecipient[]>(RECIPIENTS_KEY, token),
      fetchSetting<DataMaster>(DATA_MASTER_KEY, token),
    ]).then(([gwCfg, recs, dm]) => {
      if (cancelled) return

      if (gwCfg) setGatewayConfig(gwCfg)

      if (recs && Array.isArray(recs)) setRecipients(recs)

      if (dm && typeof dm === 'object') {
        // Merge with empty default just to ensure all keys exist (forward-compat)
        const merged: DataMaster = { ...DEFAULT_DATA_MASTER, ...dm }
        setDataMaster(merged)
        saveDataMaster(merged)
      }
    }).catch(() => {
      if (!cancelled) setSyncError('Gagal memuat konfigurasi dari server.')
      // Keep localStorage cache as fallback — already initialised above
    }).finally(() => {
      if (!cancelled) {
        setSyncing(false)
        setSynced(true)
      }
    })

    return () => { cancelled = true }
  }, [token])

  const handlePutError = useCallback((status: number, msg: string) => {
    if (status === 401) setSyncError('Sesi telah berakhir, silakan login ulang.')
    else if (status === 403) setSyncError('Akses ditolak. Pastikan akun Anda memiliki izin yang cukup.')
    else setSyncError(msg)
  }, [])

  const updateGatewayConfig = useCallback(async (cfg: GatewayConfig) => {
    setGatewayConfig(cfg)
    const { ok, status } = await putSetting(GW_CONFIG_KEY, cfg, token)
    if (!ok) handlePutError(status, 'Gagal menyimpan konfigurasi gateway ke server.')
  }, [token, handlePutError])

  const updateRecipients = useCallback(async (recs: GatewayRecipient[]) => {
    setRecipients(recs)
    const { ok, status } = await putSetting(RECIPIENTS_KEY, recs, token)
    if (!ok) handlePutError(status, 'Gagal menyimpan daftar kontak ke server.')
  }, [token, handlePutError])

  const updateDataMaster = useCallback(async (dm: DataMaster) => {
    setDataMaster(dm)
    saveDataMaster(dm)
    const { ok, status } = await putSetting(DATA_MASTER_KEY, dm, token)
    if (!ok) handlePutError(status, 'Gagal menyimpan data master ke server.')
  }, [token, handlePutError])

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
