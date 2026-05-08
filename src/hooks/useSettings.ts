import { useState, useEffect, useCallback } from 'react'
import type { GatewayConfig, GatewayRecipient, DataMaster } from '../types'
import { DEFAULT_GATEWAY_CONFIG, DEFAULT_RECIPIENTS } from '../lib/phillip-gateway'
import { DEFAULT_DATA_MASTER, getDataMaster, saveDataMaster } from '../lib/data-master'
import { fetchSetting, putSetting } from '../lib/settings-api'

const GW_CONFIG_KEY = 'gateway_config'
const RECIPIENTS_KEY = 'recipients'
const DATA_MASTER_KEY = 'data_master'

// localStorage helpers (used as immediate cache)
const LS_GW = 'pln_gateway_config'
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

export function useSettings() {
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>(
    () => lsRead(LS_GW, DEFAULT_GATEWAY_CONFIG),
  )
  const [recipients, setRecipients] = useState<GatewayRecipient[]>(
    () => lsRead(LS_REC, DEFAULT_RECIPIENTS),
  )
  const [dataMaster, setDataMaster] = useState<DataMaster>(getDataMaster)
  const [syncing, setSyncing] = useState(false)
  const [synced, setSynced] = useState(false)

  // On mount: pull authoritative values from API, overwrite local cache
  useEffect(() => {
    setSyncing(true)
    Promise.all([
      fetchSetting<GatewayConfig>(GW_CONFIG_KEY),
      fetchSetting<GatewayRecipient[]>(RECIPIENTS_KEY),
      fetchSetting<DataMaster>(DATA_MASTER_KEY),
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
  }, [])

  const updateGatewayConfig = useCallback((cfg: GatewayConfig) => {
    setGatewayConfig(cfg)
    lsWrite(LS_GW, cfg)
    void putSetting(GW_CONFIG_KEY, cfg)
  }, [])

  const updateRecipients = useCallback((recs: GatewayRecipient[]) => {
    setRecipients(recs)
    lsWrite(LS_REC, recs)
    void putSetting(RECIPIENTS_KEY, recs)
  }, [])

  const updateDataMaster = useCallback((dm: DataMaster) => {
    setDataMaster(dm)
    saveDataMaster(dm)
    void putSetting(DATA_MASTER_KEY, dm)
  }, [])

  return {
    gatewayConfig,
    recipients,
    dataMaster,
    syncing,
    synced,
    updateGatewayConfig,
    updateRecipients,
    updateDataMaster,
  }
}
