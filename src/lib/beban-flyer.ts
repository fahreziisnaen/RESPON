import { authHeaders } from './gangguan-api'

const abs = (url: string) => (url.startsWith('http') ? url : `${window.location.origin}${url}`)

export interface BebanFlyerData {
  subtitle: string                       // baris utama header (ULTG, atau UPT bila lintas ULTG)
  upt?: string                           // baris UPT di header (mis. "UPT SURABAYA")
  tanggalText: string                    // "6 JUNI 2026"
  waktuText: string                      // "19:00 WIB"
  giCount: number
  dataCount: number
  aliran: { masuk: number; keluar: number; trafo: number }
  tertinggi: {
    penghantar?: { nama: string; gi: string; persen: number; daya: number; warn: boolean }
    trafo?: { nama: string; gi: string; persen: number; daya: number; warn: boolean }
    suhu?: { nama: string; gi: string; metric: string; value: number }
  }
  recommendations: string[]
  lampiran?: string                      // catatan footer: "Detail di PDF Terlampir" / "Data SLD Terlampir"
}

/**
 * Render flyer "Rekap Beban" DETERMINISTIK di server (HTML/CSS + Puppeteer).
 * Mengembalikan URL absolut PNG (1024×1536).
 */
export async function renderBebanFlyer(data: BebanFlyerData): Promise<string> {
  let res: Response
  try {
    res = await fetch('/api/flyer/beban/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(data),
    })
  } catch {
    throw new Error('Tidak bisa terhubung ke server. Cek koneksi.')
  }
  if (!res.ok) {
    const e = await res.json().catch(() => null) as { error?: string } | null
    if (e?.error) throw new Error(e.error)
    if (res.status === 404) throw new Error('Endpoint flyer belum tersedia. Backend perlu di-redeploy.')
    throw new Error(`Gagal membuat flyer (HTTP ${res.status}).`)
  }
  const json = await res.json().catch(() => null) as { url?: string } | null
  if (!json?.url) throw new Error('Server tidak mengembalikan gambar.')
  return abs(json.url)
}
