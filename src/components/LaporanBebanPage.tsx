import { useState, useMemo } from 'react'
import { format } from 'date-fns'
import { Plus, Trash2, Save, CheckCircle2, Loader2, RefreshCw, Settings2 } from 'lucide-react'
import type {
  DataMaster, JurnalBebanFormData,
  BusbarItem, PengantarItem, TrafoBebanItem, SuhuTrafoItem,
} from '../types'
import { generateJurnalBeban } from '../lib/templates'
import { saveRecord } from '../lib/gangguan-api'
import { WhatsAppPreview } from './WhatsAppPreview'
import { ArusNominalModal } from './ArusNominalModal'

interface LaporanBebanPageProps {
  dataMaster: DataMaster
  gatewayOnline: boolean | null
  gatewayConfigured: boolean
  onSendViaGateway: (message: string) => void
  onUpdateDataMaster?: (data: DataMaster) => void
  lockedGis?: string[]
}

const TEGANGAN_OPTIONS = ['150KV', '70KV', '150/70KV']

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
    tegangan: '150KV',
    tanggal: todayStr(),
    jam: nowTimeStr(),
    busbar: [makeBusbar()],
    penghantar: [makePenghantar()],
    trafo: [makeTrafo()],
    suhuTrafo: [makeSuhu()],
    cuaca: '',
    instalasi: 'Aman',
    pekHariIni: 'Tidak Ada',
    pekBesok: 'Tidak Ada',
    piketGi: '',
    noHp: '',
  }
}

const inputCls = 'w-full border border-pln-border rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue bg-white'
const labelCls = 'block text-xs font-semibold text-gray-500 mb-1'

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
  onUpdateDataMaster,
  lockedGis,
}: LaporanBebanPageProps) {
  const singleGi = lockedGis?.length === 1 ? lockedGis[0] : undefined
  const [form, setForm] = useState<JurnalBebanFormData>(() => initForm(dataMaster, lockedGis))
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [showArusNominal, setShowArusNominal] = useState(false)

  const set = (patch: Partial<JurnalBebanFormData>) => setForm(prev => ({ ...prev, ...patch }))

  const preview = useMemo(() => generateJurnalBeban(form), [form])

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
          // Priority: template arusNominals → legacy arusNominalPenghantar
          const fromTemplate = tlBayOptions.find(o => o.nama === next.nama)
          const arusNominal = fromTemplate?.arusNominal
            || (dataMaster.arusNominalPenghantar ?? []).find(an => an.gi === form.lokasi && an.nama === next.nama)?.arusNominal
          if (arusNominal) next.persen = calcPersen(next.arus, arusNominal)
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

  // BayOption: satu entry per nomor jika template punya arusNominals, otherwise satu entry per template
  interface BayOption { label: string; nama: string; arusNominal: string }

  const tlBayOptions = useMemo<BayOption[]>(
    () => (dataMaster.manuverTemplates ?? [])
      .filter(t => (t.gi ?? '') === form.lokasi && /TL\s*Bay/i.test(t.nama))
      .flatMap(t => {
        const nomors = (t.arusNominals ?? []).filter(an => an.nomor.trim())
        if (nomors.length === 0) return [{ label: t.nama, nama: t.nama, arusNominal: '' }]
        return nomors.map(an => ({
          label: `${t.nama} No.${an.nomor}${an.nilai ? ` (${an.nilai} A)` : ''}`,
          nama: `${t.nama} No.${an.nomor}`,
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
          label: `${t.nama} No.${an.nomor}${an.nilai ? ` (${an.nilai} A)` : ''}`,
          nama: `${t.nama} No.${an.nomor}`,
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
  const handleSave = async () => {
    setSaveStatus('saving')
    const rec = await saveRecord({
      type: 'laporan_beban',
      data: form,
      meta: {
        label: `Jurnal Beban GI ${form.tegangan} ${form.lokasi}`,
        tanggal: form.tanggal,
        waktu: form.jam,
        lokasi: form.lokasi,
        summary: `${form.tegangan} — ${form.tanggal}`,
      },
    })
    setSaveStatus(rec ? 'saved' : 'error')
    if (rec) setTimeout(() => setSaveStatus('idle'), 3000)
  }

  // ── Reset ────────────────────────────────────────────────────
  const handleReset = () => {
    setForm(initForm(dataMaster, lockedGis))
    setSaveStatus('idle')
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">

      {/* ── Left: Form ─────────────────────────────────────── */}
      <div className="space-y-4">

        {/* Info Dasar */}
        <div className="bg-white rounded-2xl border border-pln-border p-4 shadow-card">
          <h3 className="text-sm font-bold text-gray-800 mb-3">Informasi Dasar</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 sm:col-span-1">
              <label className={labelCls}>Lokasi GI</label>
              {singleGi ? (
                <div className="w-full border border-pln-border rounded-lg px-2.5 py-1.5 text-sm bg-gray-50 text-gray-700">
                  {singleGi}
                </div>
              ) : (
                <select className={inputCls} value={form.lokasi}
                  onChange={e => set({
                    lokasi: e.target.value,
                    penghantar: form.penghantar.map(p => ({ ...p, nama: '' })),
                    trafo: form.trafo.map(t => ({ ...t, nama: '' })),
                  })}>
                  {(lockedGis ?? dataMaster.lokasi).map(l => <option key={l}>{l}</option>)}
                </select>
              )}
            </div>
            <div className="col-span-2 sm:col-span-1">
              <label className={labelCls}>Tegangan</label>
              <select className={inputCls} value={form.tegangan}
                onChange={e => set({ tegangan: e.target.value })}>
                {TEGANGAN_OPTIONS.map(t => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Tanggal</label>
              <input type="date" className={inputCls} value={form.tanggal}
                onChange={e => set({ tanggal: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Jam</label>
              <div className="flex gap-1.5">
                <input type="time" className={inputCls} value={form.jam}
                  onChange={e => set({ jam: e.target.value })} />
                <button type="button" title="Waktu sekarang"
                  onClick={() => set({ jam: nowTimeStr() })}
                  className="flex-shrink-0 h-9 w-9 rounded-lg border border-pln-border bg-white flex items-center justify-center text-gray-500 hover:text-pln-blue hover:border-pln-blue transition-colors">
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Tegangan Busbar */}
        <div className="bg-white rounded-2xl border border-pln-border p-4 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-800">Tegangan Busbar</h3>
            <button type="button" onClick={addBusbar}
              className="flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="space-y-2">
            {form.busbar.map((b, idx) => (
              <div key={b.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                <div className="flex gap-2 mb-2">
                  <input className={inputCls + ' flex-1'} placeholder={`Nama Busbar ${idx + 1} (mis. BUSBAR A 150KV)`}
                    value={b.nama} onChange={e => updateBusbar(b.id, { nama: e.target.value })} />
                  <button type="button" onClick={() => removeBusbar(b.id)}
                    className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['v1', 'v2', 'v3'] as const).map((k, vi) => (
                    <div key={k}>
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">V{vi + 1} (kV)</label>
                      <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                        value={b[k]} onChange={e => updateBusbar(b.id, { [k]: e.target.value })} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* datalist for penghantar names */}
        <datalist id={arusNominalListId}>
          {arusNominalForGi.map(an => <option key={an.id} value={an.nama} />)}
        </datalist>

        {/* Beban Penghantar & SC */}
        <div className="bg-white rounded-2xl border border-pln-border p-4 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-800">Beban Penghantar & SC</h3>
            <div className="flex items-center gap-2">
              {onUpdateDataMaster && (
                <button type="button" onClick={() => setShowArusNominal(true)}
                  title="Data Master Arus Nominal"
                  className="flex items-center gap-1 text-xs font-semibold text-gray-500 hover:text-pln-blue">
                  <Settings2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button type="button" onClick={addPenghantar}
                className="flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
                <Plus className="h-3.5 w-3.5" /> Tambah
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {form.penghantar.map((p, idx) => {
              const fromTemplate = tlBayOptions.find(o => o.nama === p.nama)
              const legacyEntry = arusNominalForGi.find(an => an.nama === p.nama)
              const arusNominal = fromTemplate?.arusNominal || legacyEntry?.arusNominal || ''
              return (
                <div key={p.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                  <div className="flex gap-2 mb-2">
                    {tlBayOptions.length > 0 ? (
                      <select
                        className={inputCls + ' flex-1'}
                        value={p.nama}
                        onChange={e => updatePenghantar(p.id, { nama: e.target.value })}
                      >
                        <option value="">Pilih Penghantar...</option>
                        {tlBayOptions.map(o => <option key={o.nama} value={o.nama}>{o.label}</option>)}
                      </select>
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
                      <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                        value={p.arus} onChange={e => updatePenghantar(p.id, { arus: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Daya (MW)</label>
                      <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                        value={p.daya} onChange={e => updatePenghantar(p.id, { daya: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">MVAR</label>
                      <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                        value={p.mvar} onChange={e => updatePenghantar(p.id, { mvar: e.target.value })} />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">
                        Beban (%)
                        {arusNominal && (
                          <span className="ml-1 text-pln-blue font-normal">In={arusNominal}A</span>
                        )}
                      </label>
                      <input type="number" step="0.01"
                        className={inputCls + (arusNominal ? ' bg-gray-50 cursor-not-allowed text-pln-blue font-medium' : '')}
                        placeholder="0.00"
                        value={p.persen}
                        readOnly={!!arusNominal}
                        onChange={e => !arusNominal && updatePenghantar(p.id, { persen: e.target.value })} />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Beban Trafo */}
        <div className="bg-white rounded-2xl border border-pln-border p-4 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-800">Beban Trafo</h3>
            <button type="button" onClick={addTrafo}
              className="flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="space-y-2">
            {form.trafo.map((t, idx) => {
              const trafoOpt = trBayOptions.find(o => o.nama === t.nama)
              const trafoArusNominal = trafoOpt?.arusNominal || ''
              return (
              <div key={t.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                <div className="flex gap-2 mb-2">
                  {trBayOptions.length > 0 ? (
                    <select
                      className={inputCls + ' flex-1'}
                      value={t.nama}
                      onChange={e => updateTrafo(t.id, { nama: e.target.value })}
                    >
                      <option value="">Pilih Trafo...</option>
                      {trBayOptions.map(o => <option key={o.nama} value={o.nama}>{o.label}</option>)}
                    </select>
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
                    <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                      value={t.arus} onChange={e => updateTrafo(t.id, { arus: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Daya (MW)</label>
                    <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                      value={t.daya} onChange={e => updateTrafo(t.id, { daya: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">MVAR</label>
                    <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                      value={t.mvar} onChange={e => updateTrafo(t.id, { mvar: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">
                      Beban (%)
                      {trafoArusNominal && (
                        <span className="ml-1 text-pln-blue font-normal">In={trafoArusNominal}A</span>
                      )}
                    </label>
                    <input type="number" step="0.01"
                      className={inputCls + (trafoArusNominal ? ' bg-gray-50 cursor-not-allowed text-pln-blue font-medium' : '')}
                      placeholder="0.00"
                      value={t.persen}
                      readOnly={!!trafoArusNominal}
                      onChange={e => !trafoArusNominal && updateTrafo(t.id, { persen: e.target.value })} />
                  </div>
                  <div className="col-span-2 sm:col-span-2">
                    <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Teg. Sekunder (kV)</label>
                    <input type="number" step="0.01" className={inputCls} placeholder="0.00"
                      value={t.tegSekunder} onChange={e => updateTrafo(t.id, { tegSekunder: e.target.value })} />
                  </div>
                </div>
              </div>
            )})}
          </div>
        </div>

        {/* Suhu Trafo */}
        <div className="bg-white rounded-2xl border border-pln-border p-4 shadow-card">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-gray-800">Suhu Trafo</h3>
            <button type="button" onClick={addSuhu}
              className="flex items-center gap-1 text-xs font-semibold text-pln-blue hover:text-pln-blue-dark">
              <Plus className="h-3.5 w-3.5" /> Tambah
            </button>
          </div>
          <div className="space-y-2">
            {form.suhuTrafo.map((s, idx) => (
              <div key={s.id} className="border border-pln-border rounded-xl p-2.5 bg-gray-50/60">
                <div className="flex gap-2 mb-2">
                  <input className={inputCls + ' flex-1'} placeholder={`Nama Trafo ${idx + 1} (mis. TRF#1 150/20KV)`}
                    value={s.nama} onChange={e => updateSuhu(s.id, { nama: e.target.value })} />
                  <button type="button" onClick={() => removeSuhu(s.id)}
                    className="flex-shrink-0 h-9 w-9 rounded-lg border border-red-200 text-red-400 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['suhu1', 'suhu2', 'suhu3'] as const).map((k, si) => (
                    <div key={k}>
                      <label className="block text-[10px] font-semibold text-gray-400 mb-0.5">Suhu {si + 1} (°C)</label>
                      <input type="number" step="1" className={inputCls} placeholder="0"
                        value={s[k]} onChange={e => updateSuhu(s.id, { [k]: e.target.value })} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Keterangan */}
        <div className="bg-white rounded-2xl border border-pln-border p-4 shadow-card">
          <h3 className="text-sm font-bold text-gray-800 mb-3">Keterangan</h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Cuaca</label>
              <input className={inputCls} placeholder="Cerah / Berawan / Hujan"
                value={form.cuaca} onChange={e => set({ cuaca: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Instalasi</label>
              <input className={inputCls} placeholder="Aman"
                value={form.instalasi} onChange={e => set({ instalasi: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Pekerjaan Hari Ini</label>
              <input className={inputCls} placeholder="Tidak Ada"
                value={form.pekHariIni} onChange={e => set({ pekHariIni: e.target.value })} />
            </div>
            <div className="col-span-2">
              <label className={labelCls}>Pekerjaan Besok</label>
              <input className={inputCls} placeholder="Tidak Ada"
                value={form.pekBesok} onChange={e => set({ pekBesok: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>Piket GI</label>
              <input className={inputCls} placeholder="Nama petugas"
                value={form.piketGi} onChange={e => set({ piketGi: e.target.value })} />
            </div>
            <div>
              <label className={labelCls}>No HP</label>
              <input className={inputCls} placeholder="08xxxxxxxxxx"
                value={form.noHp} onChange={e => set({ noHp: e.target.value })} />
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
                : 'Simpan'}
            </button>
          </div>
          {saveStatus === 'error' && (
            <p className="text-xs text-red-500">Gagal menyimpan ke database. Periksa koneksi dan coba lagi.</p>
          )}
          {saveStatus === 'saved' && (
            <p className="text-xs text-green-600">Data berhasil disimpan.</p>
          )}
        </div>
      </div>

      {/* ── Right: Preview ──────────────────────────────────── */}
      <div className="space-y-4">
        <WhatsAppPreview
          message={preview}
          title="Preview Jurnal Beban"
          gatewayOnline={gatewayOnline}
          gatewayConfigured={gatewayConfigured}
          onSendViaGateway={() => onSendViaGateway(preview)}
        />
      </div>

      {/* Arus Nominal Modal */}
      {showArusNominal && onUpdateDataMaster && (
        <ArusNominalModal
          data={dataMaster}
          onSave={onUpdateDataMaster}
          onClose={() => setShowArusNominal(false)}
        />
      )}

    </div>
  )
}
