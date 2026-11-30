import type { DataMaster } from '../types'

// Empty shell — real data always comes from the API (SQLite).
// This is only used as a type-safe placeholder before the first API response.
export const DEFAULT_DATA_MASTER: DataMaster = {
  jenisGangguan:    [],
  tujuan:           [],
  dispatcher:       [],
  indikasi:         [],
  lokasi:           [],
  tipeJaringan:     [],
  uptUltg:          [],
  uptPdkb:          [],
  jenisAset:        [],
  statusGangguan:   [],
  ttd:              [],
  cc:               [],
  manuverTemplates: [],
  arusNominalPenghantar: [],
  hierarki: { upt: [], ultg: [], pdkb: [], gi: [] },
}

const STORAGE_KEY = 'pln_data_master_v2'

export const getDataMaster = (): DataMaster => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) return JSON.parse(stored) as DataMaster
  } catch { /* ignore */ }
  return DEFAULT_DATA_MASTER
}

export const saveDataMaster = (data: DataMaster): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

export const resetDataMaster = (): void => {
  localStorage.removeItem(STORAGE_KEY)
}
