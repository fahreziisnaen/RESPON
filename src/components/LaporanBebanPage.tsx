import { useState, useMemo, useEffect, useRef } from 'react'
import { format } from 'date-fns'
import {
  Plus, Trash2, Save, CheckCircle2, Loader2, RefreshCw,
  MapPin, Zap, Activity, Gauge, Thermometer, CloudRain, UserCheck, ClipboardList, Pencil, RotateCcw, Sparkles, Minimize2, Maximize2, FileText,
} from 'lucide-react'
import { readDraft, useFormDraft } from '../hooks/useFormDraft'
import type {
  DataMaster, JurnalBebanFormData,
  BusbarItem, PengantarItem, TrafoBebanItem, SuhuTrafoItem,
} from '../types'
import { saveRecord, updateRecord, isConflict, resolveConflict } from '../lib/gangguan-api'
import { jurnalBebanToReportRecord } from '../lib/reports/form-to-record'
import { generateDailyWaMessage } from '../lib/reports/daily'
import { computeReport } from '../lib/reports/compute'
import { generateRecommendations } from '../lib/reports/recommendation'
import { mergeThresholds } from '../lib/reports/thresholds'
import { generateReportPdfBlob } from '../lib/reports/pdf'
import { uploadWithProgress } from '../lib/upload'
import { WhatsAppPreview } from './WhatsAppPreview'
import { DailyDocument } from './report/DailyDocument'
import { SearchableSelect } from './ui/SearchableSelect'

interface LaporanBebanPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string, imageUrl?: string, videoUrl?: string, documentUrl?: string, fileName?: string) => void
  lockedGis?: string[]
  editingId?: number
  editingData?: JurnalBebanFormData
  onEditComplete?: () => void
  /** Setelah tersimpan → redirect ke Generate Laporan (flyer beban) untuk tanggal ini. */
  onGenerateFlyer?: (preset: { category: 'beban'; tanggal: string }) => void
}


const CUACA_OPTIONS = [
  'Cerah', 'Berawan', 'Hujan Ringan', 'Hujan Sedang', 'Hujan Lebat',
  'Petir', 'Berkabut', 'Berangin',
]

const BUSBAR_TYPES = ['Busbar', 'Busbar A', 'Busbar B']

function extractKv(lokasi: string): string {
  const m = lokasi.match(/(\d+)\s*kV/i)
  return m ? `${m[1]} kV` : ''
}

function todayStr() { return format(new Date(), 'yyyy-MM-dd') }
function nowTimeStr() { return format(new Date(), 'HH:mm') }

function makeBusbar(): BusbarItem {
  return { id: crypto.randomUUID(), nama: '', v1: '', v2: '', v3: '' }
}
function makePenghantar(): PengantarItem {
  return { id: crypto.randomUUID(), nama: '', arus: '', daya: '', mvar: '', persen: '' }
}
function makeTrafo(): TrafoBebanItem {
  return { id: crypto.randomUUID(), nama: '', arus: '', daya: '', mvar: '', persen: '', tegSekunder: '' }
}
function makeSuhu(): SuhuTrafoItem {
  return { id: crypto.randomUUID(), nama: '', suhu1: '', suhu2: '', suhu3: '' }
}

function initForm(dataMaster: DataMaster, lockedGis?: string[]): JurnalBebanFormData {
  return {
    lokasi: lockedGis?.[0] ?? (dataMaster.lokasi[0] ?? ''),
    tanggal: todayStr(),
    jam: nowTimeStr(),
    busbar: [makeBusbar()],
    penghantar: [makePenghantar()],
    anotherBay: [],
    trafo: [makeTrafo()],
    suhuTrafo: [makeSuhu()],
    cuaca: '',
    instalasi: 'Aman',
    pekHariIni: [''],
    pekBesok: [''],
    piketGi: '',
    noHp: '',
  }
}

const inputCls = 'h-9 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue w-full min-w-0 transition-colors'

function calcPersen(arus: string, arusNominal: string): string {
  const a = parseFloat(arus)
  const an = parseFloat(arusNominal)
  if (!isNaN(a) && !isNaN(an) && an > 0)
    return String(Math.round((a / an) * 1000) / 10)
  return ''
}

export function LaporanBebanPage({
  dataMaster,
  gatewayOnline,
  gatewayConfigured,
  onSendViaGateway,
  lockedGis,
  editingId,
  editingData,
  onEditComplete,
  onGenerateFlyer,
}: LaporanBebanPageProps) {
  const singleGi = lockedGis?.length === 1 ? lockedGis[0] : undefined
  const DRAFT_KEY = `draft_jurnal_beban_${singleGi ?? 'all'}`
  const [form, setForm] = useState<JurnalBebanFormData>(() =>
    editingData ?? readDraft<JurnalBebanFormData>(DRAFT_KEY) ?? initForm(dataMaster, lockedGis)
  )
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  // id record yg sudah pernah tersimpan (insert baru) → operasi berikutnya jadi update, cegah dobel
  const [savedId, setSavedId] = useState<number | null>(null)
  const currentId = editingId ?? savedId
  // mutex synchronous — cegah double-save saat user klik cepat sebelum React re-render disable button
  const saveInProgress = useRef(false)
  const { hasDraft, clearDraft } = useFormDraft(DRAFT_KEY, form, !editingData)

  useEffect(() => {
    if (editingData) {
      // Backward compat: data lama mungkin simpan kapasitor di penghantar[] — pisahkan ke anotherBay
      const migratedPenghantar = editingData.penghantar.filter(p => !/kapasitor|kondensator|\bkap\b|\bkb\b/i.test(p.nama))
      const migratedAnotherBay = [
        ...(editingData.anotherBay ?? []),
        ...editingData.penghantar.filter(p => /kapasitor|kondensator|\bkap\b|\bkb\b/i.test(p.nama)),
      ]
      setForm({ ...editingData, penghantar: migratedPenghantar, anotherBay: migratedAnotherBay })
      setSaveStatus('idle'); setSavedId(null)
    }
  }, [editingData])

  const set = (patch: Partial<JurnalBebanFormData>) => setForm(prev => ({ ...prev, ...patch }))

  // ── Format laporan harian (sama dgn Generate Laporan › Beban GI) ──
  const thr = useMemo(() => mergeThresholds(dataMaster.reportThresholds), [dataMaster.reportThresholds])
  const records = useMemo(() => [jurnalBebanToReportRecord(form)], [form])
  const giNode = useMemo(() => dataMaster.hierarki?.gi?.find(g => g.nama === form.lokasi), [dataMaster.hierarki, form.lokasi])
  const recommendations = useMemo(() => {
    try { return generateRecommendations(computeReport(records, form.lokasi, thr)) } catch { return [] }
  }, [records, form.lokasi, thr])
  const preview = useMemo(
    () => generateDailyWaMessage(form.lokasi, form.tanggal, records, thr, giNode?.ultg, recommendations, giNode?.upt),
    [form.lokasi, form.tanggal, records, thr, giNode, recommendations],
  )

  // Preview PDF (DailyDocument) — auto-minimize; dokumen tetap di DOM utk render PDF & kirim.
  const docRef = useRef<HTMLDivElement>(null)
  const previewOuterRef = useRef<HTMLDivElement>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewScale, setPreviewScale] = useState(1)
  useEffect(() => {
    const el = previewOuterRef.current
    if (!el) return
    const obs = new ResizeObserver(([entry]) => {
      setPreviewScale(Math.min(1, (entry.contentRect.width - 32) / 794))
    })
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  // Kirim WhatsApp = teks laporan harian + PDF (DailyDocument) terlampir.
  const [waPreparing, setWaPreparing] = useState(false)
  const [waPhase, setWaPhase] = useState<'pdf' | 'upload' | 'opening'>('pdf')
  const [waProgress, setWaProgress] = useState(0)
  const [waError, setWaError] = useState('')
  const waAbortRef = useRef<AbortController | null>(null)
  const cancelWaSend = () => {
    waAbortRef.current?.abort()
    setWaPreparing(false); setWaProgress(0)
  }
  const handleSendWa = async () => {
    setWaError('')
    if (saveStatus !== 'saved') {
      setSaveStatus('saving')
      const ok = await doSave()
      if (!ok) return
    }
    if (!docRef.current) { onSendViaGateway(preview); return }
    const controller = new AbortController()
    waAbortRef.current = controller
    setWaPreparing(true); setWaProgress(0); setWaPhase('pdf')
    try {
      const blob = await generateReportPdfBlob(docRef.current, setWaProgress)
      if (controller.signal.aborted) return
      setWaPhase('upload'); setWaProgress(0)
      const fileName = `Jurnal_Beban_${(form.lokasi || 'GI').replace(/\s+/g, '_')}_${form.tanggal}.pdf`
      const file = new File([blob], fileName, { type: 'application/pdf' })
      const url = await uploadWithProgress(file, setWaProgress, controller.signal)
      if (controller.signal.aborted) return
      const absoluteUrl = url.startsWith('http') ? url : `${window.location.origin}${url}`
      setWaPhase('opening'); setWaProgress(100)
      onSendViaGateway(preview, undefined, undefined, absoluteUrl, fileName)
    } catch (e) {
      if (controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return  // dibatalkan — bukan error
      setWaError(e instanceof Error ? e.message : 'Gagal menyiapkan PDF untuk WhatsApp')
    } finally {
      if (waAbortRef.current === controller) waAbortRef.current = null
      setWaPreparing(false); setWaProgress(0)
    }
  }

  // ── Busbar ───────────────────────────────────────────────────
  const addBusbar = () => set({ busbar: [...form.busbar, makeBusbar()] })
  const removeBusbar = (id: string) => set({ busbar: form.busbar.filter(b => b.id !== id) })
  const updateBusbar = (id: string, patch: Partial<BusbarItem>) =>
    set({ busbar: form.busbar.map(b => b.id === id ? { ...b, ...patch } : b) })

  // ── Penghantar ───────────────────────────────────────────────
  const addPenghantar = () => set({ penghantar: [...form.penghantar, makePenghantar()] })
  const removePenghantar = (id: string) => set({ penghantar: form.penghantar.filter(p => p.id !== id) })
  const updatePenghantar = (id: string, patch: Partial<PengantarItem>) => {
    set({
      penghantar: form.penghantar.map(p => {
        if (p.id !== id) return p
        const next = { ...p, ...patch }
        if (patch.arus !== undefined || patch.nama !== undefined) {
          const fromTemplate = tlBayOptions.find(o => o.nama === next.nama)
          const arusNominal = fromTemplate?.arusNominal
            || (dataMaster.arusNominalPenghantar ?? []).find(an => an.gi === form.lokasi && an.nama === next.nama)?.arusNominal
          if (arusNominal) next.persen = calcPersen(next.arus, arusNominal)
        }
        return next
      }),
    })
  }

  // ── Another Bay ──────────────────────────────────────────────
  const addAnotherBay = () => set({ anotherBay: [...(form.anotherBay ?? []), makePenghantar()] })
  const removeAnotherBay = (id: string) => set({ anotherBay: (form.anotherBay ?? []).filter(p => p.id !== id) })
  const updateAnotherBay = (id: string, patch: Partial<PengantarItem>) => {
    set({
      anotherBay: (form.anotherBay ?? []).map(p => {
        if (p.id !== id) return p
        const next = { ...p, ...patch }
        if (patch.arus !== undefined || patch.nama !== undefined) {
          const fromTemplate = anotherBayOptions.find(o => o.nama === next.nama)
          if (fromTemplate?.arusNominal) next.persen = calcPersen(next.arus, fromTemplate.arusNominal)
        }
        return next
      }),
    })
  }

  const arusNominalListId = 'arus-nominal-datalist-' + form.lokasi.replace(/\s/g, '_')
  const arusNominalForGi = useMemo(
    () => (dataMaster.arusNominalPenghantar ?? []).filter(an => an.gi === form.lokasi),
    [dataMaster.arusNominalPenghantar, form.lokasi],
  )

  interface BayOption { label: string; nama: string; arusNominal: string }

  const tlBayOptions = useMemo<BayOption[]>(
    () => (dataMaster.manuverTemplates ?? [])
      .filter(t => (t.gi ?? '') === form.lokasi && /TL\s*Bay/i.test(t.nama))
      .flatMap(t => {
        const nomors = (t.arusNominals ?? []).filter(an => an.nomor.trim())
        if (nomors.length === 0) return [{ label: t.nama, nama: t.nama, arusNominal: '' }]
        return nomors.map(an => ({
          label: `${t.nama} ${an.nomor}${an.nilai ? ` (${an.nilai} A)` : ''}`,
          nama: `${t.nama} ${an.nomor}`,
          arusNominal: an.nilai,
        }))
      }),
    [dataMaster.manuverTemplates, form.lokasi],
  )

  const anotherBayOptions = useMemo<BayOption[]>(
    () => (dataMaster.manuverTemplates ?? [])
      .filter(t => (t.gi ?? '') === form.lokasi && !/TL\s*Bay/i.test(t.nama) && !/TR\s*Bay/i.test(t.nama))
      .flatMap(t => {
        const nomors = (t.arusNominals ?? []).filter(an => an.nomor.trim())
        if (nomors.length === 0) return [{ label: t.nama, nama: t.nama, arusNominal: '' }]
        return nomors.map(an => ({
          label: `${t.nama} ${an.nomor}${an.nilai ? ` (${an.nilai} A)` : ''}`,
          nama: `${t.nama} ${an.nomor}`,
          arusNominal: an.nilai,
        }))
      }),
    [dataMaster.manuverTemplates, form.lokasi],
  )

  const trBayOptions = useMemo<BayOption[]>(
    () => (dataMaster.manuverTemplates ?? [])
      .filter(t => (t.gi ?? '') === form.lokasi && /TR\s*Bay/i.test(t.nama))
      .flatMap(t => {
        const nomors = (t.arusNominals ?? []).filter(an => an.nomor.trim())
        if (nomors.length === 0) return [{ label: t.nama, nama: t.nama, arusNominal: '' }]
        return nomors.map(an => ({
          label: `${t.nama} ${an.nomor}${an.nilai ? ` (${an.nilai} A)` : ''}`,
          nama: `${t.nama} ${an.nomor}`,
          arusNominal: an.nilai,
        }))
      }),
    [dataMaster.manuverTemplates, form.lokasi],
  )

  // ── Trafo Beban ──────────────────────────────────────────────
  const addTrafo = () => set({ trafo: [...form.trafo, makeTrafo()] })
  const removeTrafo = (id: string) => set({ trafo: form.trafo.filter(t => t.id !== id) })
  const updateTrafo = (id: string, patch: Partial<TrafoBebanItem>) => {
    set({
      trafo: form.trafo.map(t => {
        if (t.id !== id) return t
        const next = { ...t, ...patch }
        const opt = trBayOptions.find(o => o.nama === next.nama)
        if (opt?.arusNominal && (patch.arus !== undefined || patch.nama !== undefined)) {
          next.persen = calcPersen(next.arus, opt.arusNominal)
        }
        return next
      }),
    })
  }

  // ── Suhu Trafo ───────────────────────────────────────────────
  const addSuhu = () => set({ suhuTrafo: [...form.suhuTrafo, makeSuhu()] })
  const removeSuhu = (id: string) => set({ suhuTrafo: form.suhuTrafo.filter(s => s.id !== id) })
  const updateSuhu = (id: string, patch: Partial<SuhuTrafoItem>) =>
    set({ suhuTrafo: form.suhuTrafo.map(s => s.id === id ? { ...s, ...patch } : s) })

  // ── Save ─────────────────────────────────────────────────────
  const buildParams = (f: JurnalBebanFormData) => ({
    type: 'laporan_beban' as const,
    data: f,
    meta: {
      label: `Jurnal Beban GI ${f.lokasi}`,
      tanggal: f.tanggal,
      waktu: f.jam,
      lokasi: f.lokasi,
      summary: f.tanggal,
    },
  })

  const doSave = async (): Promise<boolean> => {
    if (saveInProgress.current) return false
    saveInProgress.current = true
    try {
      const params = buildParams(form)
      const rec = currentId ? await updateRecord(currentId, params) : await saveRecord(params)
      if (isConflict(rec)) {
        setSaveStatus('idle')
        const resolved = await resolveConflict(rec, params)
        if (resolved) { setWaError(''); setSavedId(resolved.existingId); setSaveStatus('saved'); clearDraft(); if (editingId) onEditComplete?.(); return true }
        return false
      }
      setSaveStatus(rec ? 'saved' : 'error')
      if (rec) { setWaError(''); clearDraft(); if (!currentId) setSavedId(rec.id); if (editingId) onEditComplete?.() }
      else { setWaError('Gagal menyimpan jurnal beban ke riwayat. Periksa koneksi atau hak akses unit Anda.') }
      return !!rec
    } finally {
      saveInProgress.current = false
    }
  }

  const handleSave = async () => {
    setSaveStatus('saving')
    const ok = await doSave()
    if (ok && !editingId) setTimeout(() => setSaveStatus('idle'), 3000)
  }


  // ── Reset ────────────────────────────────────────────────────
  const handleReset = () => {
    clearDraft()
    setForm(initForm(dataMaster, lockedGis))
    setSaveStatus('idle')
    setSavedId(null)
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">

      {/* ── Left: Form ─────────────────────────────────────── */}
      <div className="space-y-3">

        {editingId && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-sm">
            <Pencil className="h-4 w-4 text-amber-600 flex-shrink-0" />
            <span className="text-amber-700 font-medium flex-1">Mode Edit — Catatan #{editingId}</span>
            <button type="button" onClick={onEditComplete} className="text-amber-500 hover:text-amber-700 text-xs font-semibold">Batal</button>
          </div>
        )}

        {hasDraft && !editingId && (
          <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-sm">
            <RotateCcw className="h-4 w-4 text-sky-600 flex-shrink-0" />
            <span className="text-sky-700 flex-1">Draft dipulihkan dari sesi sebelumnya.</span>
            <button type="button" onClick={() => { clearDraft(); setForm(initForm(dataMaster, lockedGis)) }}
              className="text-sky-500 hover:text-sky-700 text-xs font-semibold">Hapus</button>
          </div>
        )}

        {/* Informasi Dasar */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-blue-50">
              <MapPin className="h-3.5 w-3.5 text-pln-blue" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Informasi Dasar</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2 sm:col-span-1">
                <label className="field-label">Lokasi GI</label>
                {singleGi ? (
                  <div className="h-9 flex items-center border border-pln-border rounded-xl px-3 text-sm bg-gray-50 text-gray-700">
                    {singleGi}
                  </div>
                ) : (
                  <SearchableSelect
                    value={form.lokasi}
                    onChange={v => set({
                      lokasi: v,
                      penghantar: form.penghantar.map(p => ({ ...p, nama: '' })),
                      anotherBay: (form.anotherBay ?? []).map(p => ({ ...p, nama: '' })),
                      trafo: form.trafo.map(t => ({ ...t, nama: '' })),
                    })}
                    options={lockedGis ?? dataMaster.lokasi}
                    placeholder="Pilih GI..."
                    className="!h-9"
                  />
                )}
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="field-label">Tanggal</label>
                <input type="date" className={inputCls} value={form.tanggal}
                  onChange={e => set({ tanggal: e.target.value })} />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="field-label">Sesi</label>
                <div className="flex gap-1.5">
                  {[{ label: 'Pagi — 10:00', value: '10:00' }, { label: 'Malam — 19:00', value: '19:00' }].map(opt => (
                    <button key={opt.value} type="button"
                      onClick={() => set({ jam: opt.value })}
                      className={[
                        'flex-1 h-9 rounded-xl border text-xs font-semibold transition-all',
                        form.jam === opt.value
                          ? 'bg-pln-blue border-pln-blue text-white shadow-sm'
                          : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue hover:text-pln-blue',
                      ].join(' ')}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Tegangan Busbar */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-amber-50">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Tegangan Busbar</span>
            <button type="button" onClick={addBusbar}
              className="ml-auto flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              {form.busbar.map((b, idx) => {
                const kv = extractKv(form.lokasi)
                const busbarOptions = BUSBAR_TYPES.map(t => ({ value: kv ? `${t} ${kv}` : t, label: kv ? `${t} ${kv}` : t }))
                return (
                <div key={b.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                  <div className="flex gap-2 mb-2">
                    <select
                      className={inputCls + ' flex-1'}
                      value={b.nama}
                      onChange={e => updateBusbar(b.id, { nama: e.target.value })}
                    >
                      <option value="">Pilih Busbar {idx + 1}...</option>
                      {busbarOptions.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => removeBusbar(b.id)}
                      className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['v1', 'v2', 'v3'] as const).map((k, vi) => (
                      <div key={k}>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">V{vi + 1} (kV)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={b[k]} onChange={e => updateBusbar(b.id, { [k]: e.target.value })} />
                      </div>
                    ))}
                  </div>
                </div>
              )
              })}
            </div>
          </div>
        </div>

        {/* datalist for penghantar names */}
        <datalist id={arusNominalListId}>
          {arusNominalForGi.map(an => <option key={an.id} value={an.nama} />)}
        </datalist>

        {/* Beban Penghantar */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-orange-50">
              <Activity className="h-3.5 w-3.5 text-orange-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Beban Penghantar</span>
            <button type="button" onClick={addPenghantar}
              className="ml-auto flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              {form.penghantar.map((p, idx) => {
                const fromTemplate = tlBayOptions.find(o => o.nama === p.nama)
                const legacyEntry = arusNominalForGi.find(an => an.nama === p.nama)
                const arusNominal = fromTemplate?.arusNominal || legacyEntry?.arusNominal || ''
                return (
                  <div key={p.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                    <div className="flex gap-2 mb-2">
                      {tlBayOptions.length > 0 ? (
                        <SearchableSelect
                          value={p.nama}
                          onChange={v => updatePenghantar(p.id, { nama: v })}
                          options={tlBayOptions.map(o => ({ value: o.nama, label: o.label }))}
                          placeholder="Pilih Penghantar..."
                          className="!h-9 flex-1"
                        />
                      ) : (
                        <input
                          className={inputCls + ' flex-1'}
                          list={arusNominalListId}
                          placeholder={`Nama Penghantar ${idx + 1}`}
                          value={p.nama}
                          onChange={e => updatePenghantar(p.id, { nama: e.target.value })}
                        />
                      )}
                      <button type="button" onClick={() => removePenghantar(p.id)}
                        className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Arus (A)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={p.arus} onChange={e => updatePenghantar(p.id, { arus: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Daya (MW)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={p.daya} onChange={e => updatePenghantar(p.id, { daya: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">MVAR</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={p.mvar} onChange={e => updatePenghantar(p.id, { mvar: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">
                          Beban (%)
                          {arusNominal && <span className="ml-1 text-pln-blue font-normal">In={arusNominal}A</span>}
                        </label>
                        <input type="text" inputMode="decimal"
                          className={inputCls + (arusNominal ? ' bg-gray-50 cursor-not-allowed text-pln-blue font-medium' : '')}
                          placeholder="0.00" value={p.persen} readOnly={!!arusNominal}
                          onChange={e => !arusNominal && updatePenghantar(p.id, { persen: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Beban Another Bay */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-sky-50">
              <Activity className="h-3.5 w-3.5 text-sky-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Beban Another Bay</span>
            <button type="button" onClick={addAnotherBay}
              className="ml-auto flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              {(form.anotherBay ?? []).length === 0 && (
                <p className="text-xs text-gray-400 text-center py-2">Belum ada data. Klik Tambah untuk menambahkan.</p>
              )}
              {(form.anotherBay ?? []).map((p, idx) => {
                const fromTemplate = anotherBayOptions.find(o => o.nama === p.nama)
                const arusNominal = fromTemplate?.arusNominal || ''
                return (
                  <div key={p.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                    <div className="flex gap-2 mb-2">
                      {anotherBayOptions.length > 0 ? (
                        <SearchableSelect
                          value={p.nama}
                          onChange={v => updateAnotherBay(p.id, { nama: v })}
                          options={anotherBayOptions.map(o => ({ value: o.nama, label: o.label }))}
                          placeholder="Pilih Another Bay..."
                          className="!h-9 flex-1"
                        />
                      ) : (
                        <input
                          className={inputCls + ' flex-1'}
                          placeholder={`Nama Another Bay ${idx + 1}`}
                          value={p.nama}
                          onChange={e => updateAnotherBay(p.id, { nama: e.target.value })}
                        />
                      )}
                      <button type="button" onClick={() => removeAnotherBay(p.id)}
                        className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Arus (A)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={p.arus} onChange={e => updateAnotherBay(p.id, { arus: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Daya (MW)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={p.daya} onChange={e => updateAnotherBay(p.id, { daya: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">MVAR</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={p.mvar} onChange={e => updateAnotherBay(p.id, { mvar: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">
                          Beban (%)
                          {arusNominal && <span className="ml-1 text-pln-blue font-normal">In={arusNominal}A</span>}
                        </label>
                        <input type="text" inputMode="decimal"
                          className={inputCls + (arusNominal ? ' bg-gray-50 cursor-not-allowed text-pln-blue font-medium' : '')}
                          placeholder="0.00" value={p.persen} readOnly={!!arusNominal}
                          onChange={e => !arusNominal && updateAnotherBay(p.id, { persen: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Beban Trafo */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-purple-50">
              <Gauge className="h-3.5 w-3.5 text-purple-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Beban Trafo</span>
            <button type="button" onClick={addTrafo}
              className="ml-auto flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              {form.trafo.map((t, idx) => {
                const trafoOpt = trBayOptions.find(o => o.nama === t.nama)
                const trafoArusNominal = trafoOpt?.arusNominal || ''
                return (
                  <div key={t.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                    <div className="flex gap-2 mb-2">
                      {trBayOptions.length > 0 ? (
                        <SearchableSelect
                          value={t.nama}
                          onChange={v => updateTrafo(t.id, { nama: v })}
                          options={trBayOptions.map(o => ({ value: o.nama, label: o.label }))}
                          placeholder="Pilih Trafo..."
                          className="!h-9 flex-1"
                        />
                      ) : (
                        <input className={inputCls + ' flex-1'} placeholder={`Nama Trafo ${idx + 1}`}
                          value={t.nama} onChange={e => updateTrafo(t.id, { nama: e.target.value })} />
                      )}
                      <button type="button" onClick={() => removeTrafo(t.id)}
                        className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Arus (A)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={t.arus} onChange={e => updateTrafo(t.id, { arus: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Daya (MW)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={t.daya} onChange={e => updateTrafo(t.id, { daya: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">MVAR</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={t.mvar} onChange={e => updateTrafo(t.id, { mvar: e.target.value })} />
                      </div>
                      <div>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">
                          Beban (%)
                          {trafoArusNominal && (
                            <span className="ml-1 text-pln-blue font-normal">In={trafoArusNominal}A</span>
                          )}
                        </label>
                        <input type="text" inputMode="decimal"
                          className={inputCls + (trafoArusNominal ? ' bg-gray-50 cursor-not-allowed text-pln-blue font-medium' : '')}
                          placeholder="0.00"
                          value={t.persen}
                          readOnly={!!trafoArusNominal}
                          onChange={e => !trafoArusNominal && updateTrafo(t.id, { persen: e.target.value })} />
                      </div>
                      <div className="col-span-2 sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Teg. Sekunder (kV)</label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0.00"
                          value={t.tegSekunder} onChange={e => updateTrafo(t.id, { tegSekunder: e.target.value })} />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Suhu Trafo */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-red-50">
              <Thermometer className="h-3.5 w-3.5 text-red-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Suhu Trafo</span>
            <button type="button" onClick={addSuhu}
              className="ml-auto flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="card-section-body">
            <div className="space-y-2">
              {form.suhuTrafo.map((s, idx) => (
                <div key={s.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                  <div className="flex gap-2 mb-2">
                    {trBayOptions.length > 0 ? (
                      <SearchableSelect
                        value={s.nama}
                        onChange={v => updateSuhu(s.id, { nama: v })}
                        options={trBayOptions.map(o => ({ value: o.nama, label: o.label }))}
                        placeholder="Pilih Trafo..."
                        className="!h-9 flex-1"
                      />
                    ) : (
                      <input className={inputCls + ' flex-1'} placeholder={`Nama Trafo ${idx + 1} (mis. TRF#1 150/20KV)`}
                        value={s.nama} onChange={e => updateSuhu(s.id, { nama: e.target.value })} />
                    )}
                    <button type="button" onClick={() => removeSuhu(s.id)}
                      className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['suhu1', 'suhu2', 'suhu3'] as const).map((k, si) => (
                      <div key={k}>
                        <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">
                          {['OTI', 'WTI HV', 'WTI LV'][si]} (°C)
                        </label>
                        <input type="text" inputMode="decimal" className={inputCls} placeholder="0"
                          value={s[k]} onChange={e => updateSuhu(s.id, { [k]: e.target.value })} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Kondisi Cuaca */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-sky-50">
              <CloudRain className="h-3.5 w-3.5 text-sky-500" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Kondisi Cuaca</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CUACA_OPTIONS.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => set({ cuaca: form.cuaca === c ? '' : c })}
                  className={[
                    'h-9 rounded-xl border text-xs font-semibold transition-all duration-150',
                    form.cuaca === c
                      ? 'bg-pln-blue border-pln-blue text-white shadow-sm'
                      : 'bg-white border-pln-border text-gray-600 hover:border-pln-blue hover:text-pln-blue',
                  ].join(' ')}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              value={form.cuaca}
              onChange={e => set({ cuaca: e.target.value })}
              placeholder="Atau ketik kondisi cuaca..."
              className={inputCls + ' mt-2'}
            />
            <div className="mt-3">
              <label className="field-label">Kondisi Instalasi</label>
              <input className={inputCls} placeholder="Aman"
                value={form.instalasi} onChange={e => set({ instalasi: e.target.value })} />
            </div>
          </div>
        </div>

        {/* Keterangan Pekerjaan */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-green-50">
              <ClipboardList className="h-3.5 w-3.5 text-green-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Keterangan Pekerjaan</span>
          </div>
          <div className="card-section-body">
            {(['pekHariIni', 'pekBesok'] as const).map(field => (
              <div key={field}>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="field-label !mb-0">{field === 'pekHariIni' ? 'Pekerjaan Hari Ini' : 'Pekerjaan Besok'}</label>
                  <button type="button"
                    onClick={() => set({ [field]: [...form[field], ''] } as any)}
                    className="flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
                    <Plus className="h-3.5 w-3.5" /> Tambah
                  </button>
                </div>
                <div className="space-y-1.5">
                  {form[field].map((item, idx) => (
                    <div key={idx} className="flex gap-1.5">
                      <input className={inputCls + ' flex-1'} placeholder="Ketik pekerjaan..."
                        value={item}
                        onChange={e => {
                          const next = [...form[field]]
                          next[idx] = e.target.value
                          set({ [field]: next } as any)
                        }} />
                      {form[field].length > 1 && (
                        <button type="button"
                          onClick={() => set({ [field]: form[field].filter((_, i) => i !== idx) } as any)}
                          className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Petugas Piket */}
        <div className="card-section">
          <div className="card-section-header">
            <div className="section-dot bg-indigo-50">
              <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">Petugas Piket</span>
          </div>
          <div className="card-section-body">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="field-label">Nama Petugas</label>
                <input className={inputCls} placeholder="Nama petugas piket"
                  value={form.piketGi} onChange={e => set({ piketGi: e.target.value })} />
              </div>
              <div>
                <label className="field-label">Nomor HP</label>
                <input type="tel" className={inputCls} placeholder="08xxxxxxxxxx"
                  value={form.noHp} onChange={e => set({ noHp: e.target.value })} />
              </div>
            </div>
          </div>
        </div>

        {/* Action row */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <button type="button" onClick={handleReset}
              className="flex items-center gap-1.5 h-11 px-4 rounded-xl border border-pln-border bg-white text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors">
              <RefreshCw className="h-4 w-4" /> Reset
            </button>
            <button type="button" onClick={handleSave} disabled={saveStatus === 'saving'}
              className={[
                'flex-1 flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold transition-colors disabled:opacity-60',
                saveStatus === 'saved'
                  ? 'bg-emerald-500 text-white'
                  : saveStatus === 'error'
                  ? 'bg-red-500 text-white'
                  : 'bg-pln-blue text-white hover:bg-pln-blue-dark',
              ].join(' ')}>
              {saveStatus === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" />
                : saveStatus === 'saved' ? <CheckCircle2 className="h-4 w-4" />
                : <Save className="h-4 w-4" />}
              {saveStatus === 'saving' ? 'Menyimpan...'
                : saveStatus === 'saved' ? 'Tersimpan'
                : saveStatus === 'error' ? 'Gagal Simpan'
                : editingId ? 'Perbarui Catatan'
                : 'Simpan ke Riwayat'}
            </button>
          </div>
          {saveStatus === 'error' && (
            <p className="text-xs text-red-500 text-center">Gagal menyimpan ke database. Periksa koneksi dan coba lagi.</p>
          )}
          {saveStatus === 'saved' && (
            <p className="text-xs text-green-600 text-center">Data berhasil disimpan ke riwayat.</p>
          )}
          {saveStatus === 'saved' && onGenerateFlyer && (
            <button type="button"
              onClick={() => onGenerateFlyer({ category: 'beban', tanggal: form.tanggal })}
              className="w-full h-11 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 bg-violet-600 text-white hover:bg-violet-700 transition-colors">
              <Sparkles className="h-4 w-4" /> Buat Flyer Beban →
            </button>
          )}
        </div>
      </div>

      {/* ── Right: Preview ──────────────────────────────────── */}
      <div className="xl:sticky xl:top-6 xl:self-start space-y-4">

        {/* Preview PDF (otomatis diminimize — ikut dikirim ke WhatsApp) */}
        <div ref={previewOuterRef} className="bg-gray-100 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs text-gray-400 flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Preview PDF (ikut dikirim)</p>
            <button type="button" onClick={() => setPreviewOpen(o => !o)}
              className="flex items-center gap-1 text-[11px] font-medium text-gray-500 hover:text-pln-blue transition-colors">
              {previewOpen ? <><Minimize2 className="h-3.5 w-3.5" /> Minimize</> : <><Maximize2 className="h-3.5 w-3.5" /> Tampilkan</>}
            </button>
          </div>
          <div style={{ maxHeight: previewOpen ? undefined : 0, overflow: 'hidden' }}>
            <div style={{ zoom: previewScale < 1 ? previewScale : undefined }}>
              <div ref={docRef}>
                <DailyDocument gi={form.lokasi} tanggal={form.tanggal} records={records} thresholds={thr} />
              </div>
            </div>
          </div>
          {!previewOpen && <p className="text-[11px] text-gray-400 italic">Preview diminimize — dokumen tetap dipakai untuk PDF & WhatsApp.</p>}
        </div>

        {/* Preview & kirim WhatsApp (format laporan harian) */}
        <div className="card-section">
          <WhatsAppPreview
            message={preview}
            title="Preview Jurnal Beban"
            gatewayOnline={gatewayOnline}
            gatewayConfigured={gatewayConfigured}
            errorMsg={waError}
            busy={saveStatus === 'saving' || waPreparing}
            onSendViaGateway={handleSendWa}
          />
        </div>
      </div>

      {/* Overlay pemblokir saat menyiapkan kiriman WhatsApp — cegah salah pencet, sediakan tombol Batal */}
      {waPreparing && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center px-6">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm px-6 py-7 text-center">
            <Loader2 className="h-9 w-9 text-pln-blue animate-spin mx-auto mb-3" />
            <p className="text-sm font-semibold text-gray-800">Menyiapkan kiriman WhatsApp</p>
            <p className="text-xs text-gray-500 mt-1">
              {waPhase === 'pdf' ? 'Membuat PDF…' : waPhase === 'upload' ? 'Mengunggah PDF…' : 'Membuka daftar penerima…'}
            </p>
            <div className="mt-4">
              <div className="flex items-center justify-between text-[11px] text-gray-400 mb-1">
                <span>Progress</span>
                <span className="font-medium tabular-nums">{waProgress}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-gray-200 overflow-hidden">
                <div className="h-full rounded-full bg-pln-blue transition-all duration-150" style={{ width: `${waProgress}%` }} />
              </div>
            </div>
            <button type="button" onClick={cancelWaSend}
              className="mt-5 w-full h-10 rounded-xl border border-pln-border text-sm font-semibold text-gray-600 hover:bg-gray-50 transition-colors">
              Batal
            </button>
            <p className="text-[11px] text-gray-400 mt-3">Mohon tunggu, jangan tutup halaman…</p>
          </div>
        </div>
      )}
    </div>
  )
}
