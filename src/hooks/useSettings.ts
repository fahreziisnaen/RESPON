import { useState, useEffect, useCallback } from 'react'
import type { GatewayConfig, GatewayRecipient, DataMaster } from '../types'
import { DEFAULT_GATEWAY_CONFIG, DEFAULT_RECIPIENTS } from '../lib/phillip-gateway'
import { DEFAULT_DATA_MASTER, getDataMaster, saveDataMaster } from '../lib/data-master'
import { fetchSetting, putSetting } from '../lib/settings-api'

const GW_CONFIG_KEY  = 'gateway_config'
const RECIPIENTS_KEY = 'recipients'
const DATA_MASTER_KEY = 'data_master'

const LS_GW  = 'pln_gateway_config'
const LS_REC = 'pln_gateway_recipients'

function lsRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw) as T
  } catch { /* ignore */ }
  return fallback
}

function lsWrite(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ }
}

export function useSettings(token?: string) {
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>(
    () => lsRead(LS_GW, DEFAULT_GATEWAY_CONFIG),
  )
  const [recipients, setRecipients] = useState<GatewayRecipient[]>(
    () => lsRead(LS_REC, DEFAULT_RECIPIENTS),
  )
  const [dataMaster, setDataMaster] = useState<DataMaster>(getDataMaster)
  const [syncing, setSyncing]       = useState(false)
  const [synced, setSynced]         = useState(false)
  const [syncError, setSyncError]   = useState<string | null>(null)

  // On mount: pull authoritative values from server, overwrite local cache
  useEffect(() => {
    setSyncing(true)
    Promise.all([
      fetchSetting<GatewayConfig>(GW_CONFIG_KEY, token),
      fetchSetting<GatewayRecipient[]>(RECIPIENTS_KEY, token),
      fetchSetting<DataMaster>(DATA_MASTER_KEY, token),
    ]).then(([gwCfg, recs, dm]) => {
      if (gwCfg) {
        const merged = { ...DEFAULT_GATEWAY_CONFIG, ...gwCfg }
        setGatewayConfig(merged)
        lsWrite(LS_GW, merged)
      }
      if (recs && Array.isArray(recs) && recs.length > 0) {
        setRecipients(recs)
        lsWrite(LS_REC, recs)
      }
      if (dm) {
        const merged = { ...DEFAULT_DATA_MASTER, ...dm }
        setDataMaster(merged)
        saveDataMaster(merged)
      }
    }).finally(() => {
      setSyncing(false)
      setSynced(true)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // token stabil saat mount — cukup sekali

  const updateGatewayConfig = useCallback(async (cfg: GatewayConfig) => {
    setGatewayConfig(cfg)
    lsWrite(LS_GW, cfg)
    const ok = await putSetting(GW_CONFIG_KEY, cfg, token)
    if (!ok) setSyncError('Gagal menyimpan konfigurasi gateway ke server. Cek koneksi API.')
  }, [token])

  const updateRecipients = useCallback(async (recs: GatewayRecipient[]) => {
    setRecipients(recs)
    lsWrite(LS_REC, recs)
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
