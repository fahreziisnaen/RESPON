import type { DataMaster } from '../types'

export const DEFAULT_DATA_MASTER: DataMaster = {
  jenisGangguan: [
    'Reclose Sukses',
    'Reclose Gagal',
    'Trip Distance Zone 1',
    'Trip Distance Zone 2',
    'Trip Distance Zone 3',
    'Trip OCR',
    'Trip GFR',
    'Trip Differential',
    'Trip Overcurrent',
    'Trip Buchholz',
    'Trip Winding Temperature',
    'Trip Oil Temperature',
    'Manual Trip',
    'PMT Trip',
    'Gangguan Trafo',
    'Gangguan Penghantar',
    'Gangguan GI',
    'Gangguan Bus',
    'Gangguan Kabel',
  ],
  tujuan: [
    'MUP2B Jatim',
    'UP2B Jatim',
    'UPT Surabaya',
    'UPT Malang',
    'UPT Madiun',
    'UPT Gresik',
    'Bapak Manager UP2B Jatim',
  ],
  dispatcher: [
    'Dispatcher UP2B Jatim',
    'Dispatcher UP2B Jawa-Madura-Bali',
    'Dispatcher UPT Surabaya',
    'Dispatcher UPT Malang',
    'Dispatcher UPT Madiun',
    'Dispatcher UPT Gresik',
  ],
  indikasi: [
    'AR Operated',
    'AR Success',
    'AR Failed',
    'Distance Trip Zone 1',
    'Distance Trip Zone 2',
    'Distance Trip Zone 3',
    'OCR Trip',
    'GFR Trip',
    'Differential Trip',
    'Overcurrent Trip',
    'Buchholz Trip',
    'Winding Temperature Trip',
    'Oil Temperature Trip',
    'LCD Fault phase R',
    'LCD Fault phase S',
    'LCD Fault phase T',
    'LCD Fault phase RS',
    'LCD Fault phase ST',
    'LCD Fault phase RT',
    'LCD Fault phase RST',
    'Ground Fault',
    'Manual Trip',
    'No Relay Indication',
  ],
  lokasi: [
    'UIT JBM',
    'GI Lawang',
    'GI Situbondo',
    'GI Banyuwangi',
    'GI Probolinggo',
    'GI Jember',
    'GI Lumajang',
    'GI Kediri',
    'GI Malang',
    'GI Surabaya Selatan',
    'GI Surabaya Barat',
    'GI Gresik',
    'GI Krian',
    'GI Mojokerto',
    'GI Madiun',
    'GI Ngawi',
    'GI Bojonegoro',
    'GI Lamongan',
    'GI Paiton',
    'GI Besuki',
  ],
  tipeJaringan: ['SUTT', 'SKTT', 'SUTET', 'SUTTAS'],
  uptUltg: [
    'UPT Surabaya - ULTG Surabaya Selatan',
    'UPT Surabaya - ULTG Surabaya Barat',
    'UPT Surabaya - ULTG Gresik',
    'UPT Surabaya - ULTG Krian',
    'UPT Malang - ULTG Malang',
    'UPT Malang - ULTG Jember',
    'UPT Malang - ULTG Banyuwangi',
    'UPT Malang - ULTG Situbondo',
    'UPT Malang - ULTG Probolinggo',
    'UPT Madiun - ULTG Madiun',
    'UPT Madiun - ULTG Kediri',
    'UPT Madiun - ULTG Ngawi',
    'UPT Madiun - ULTG Bojonegoro',
  ],
  jenisAset: [
    'Gangguan Trafo',
    'Gangguan Penghantar',
    'Gangguan GI',
    'Gangguan IBT',
    'Gangguan Kabel',
    'Gangguan Bus',
    'Gangguan Reaktor',
    'Gangguan Kapasitor Bank',
  ],
  statusGangguan: [
    'Energize',
    'Proses Investigasi',
    'Proses Perbaikan',
    'Proses Uji Coba',
    'Selesai',
    'Dalam Proses',
    'Standby',
  ],
  ttd: [
    'MULTG Surabaya',
  ],
  cc: [
    'SRM HarTrans UIT JBM',
    'MUPT MALANG',
  ],
  manuverTemplates: [],
}

const STORAGE_KEY = 'pln_data_master_v2'

export const getDataMaster = (): DataMaster => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<DataMaster>
      return { ...DEFAULT_DATA_MASTER, ...parsed }
    }
  } catch {
    // ignore parse errors
  }
  return DEFAULT_DATA_MASTER
}

export const saveDataMaster = (data: DataMaster): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

export const resetDataMaster = (): void => {
  localStorage.removeItem(STORAGE_KEY)
}
