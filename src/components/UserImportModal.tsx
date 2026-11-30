import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Upload, Download, FileSpreadsheet, CheckCircle2, AlertCircle,
  AlertTriangle, X, Loader2, Eye, EyeOff, RefreshCw, SkipForward,
} from 'lucide-react'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import {
  parseUserImportFile,
  validateAndResolveUserRows,
  downloadUserTemplateXlsx,
  downloadUserTemplateCsv,
  type ImportConflictMode,
  type RawSheetData,
} from '../lib/user-import'
import { importUsers, type ImportUsersResponse } from '../lib/users-api'
import type { Hierarki, UserRecord } from '../types'

interface UserImportModalProps {
  open: boolean
  onClose: () => void
  token: string
  hierarki: Hierarki
  existingUsers: UserRecord[]
  onImported: () => void
}

const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Superadmin',
  admin_ultg: 'Admin ULTG',
  admin_gi: 'Admin GI',
  admin_pdkb: 'Admin PDKB',
}

export const UserImportModal: React.FC<UserImportModalProps> = ({
  open,
  onClose,
  token,
  hierarki,
  existingUsers,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parseError, setParseError] = useState('')
  const [fileName, setFileName] = useState('')
  const [rawSheet, setRawSheet] = useState<RawSheetData | null>(null)
  const [conflictMode, setConflictMode] = useState<ImportConflictMode>('skip')
  const [defaultPassword, setDefaultPassword] = useState('')
  const [showDefaultPw, setShowDefaultPw] = useState(false)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [importResult, setImportResult] = useState<ImportUsersResponse | null>(null)

  const resetAll = () => {
    setDragging(false)
    setParsing(false)
    setParseError('')
    setFileName('')
    setRawSheet(null)
    setConflictMode('skip')
    setDefaultPassword('')
    setShowDefaultPw(false)
    setOnlyErrors(false)
    setSubmitting(false)
    setSubmitError('')
    setImportResult(null)
  }

  useEffect(() => {
    if (open) resetAll()
  }, [open])

  const parsedRows = useMemo(() => {
    if (!rawSheet) return []
    return validateAndResolveUserRows(
      rawSheet.rows,
      hierarki,
      existingUsers,
      conflictMode,
      defaultPassword,
    )
  }, [rawSheet, hierarki, existingUsers, conflictMode, defaultPassword])

  const stats = useMemo(() => {
    let create = 0, update = 0, skip = 0, error = 0
    for (const r of parsedRows) {
      if (r.action === 'create') create++
      else if (r.action === 'update') update++
      else if (r.action === 'skip') skip++
      else error++
    }
    return { total: parsedRows.length, create, update, skip, error }
  }, [parsedRows])

  const visibleRows = useMemo(
    () => (onlyErrors ? parsedRows.filter(r => r.action === 'error') : parsedRows),
    [parsedRows, onlyErrors],
  )

  const handleFile = async (file: File) => {
    setParsing(true)
    setParseError('')
    setSubmitError('')
    setImportResult(null)
    setOnlyErrors(false)
    try {
      const sheet = await parseUserImportFile(file)
      if (!sheet.detectedFields.includes('username')) {
        throw new Error('Kolom "username" tidak ditemukan pada header file.')
      }
      if (!sheet.detectedFields.includes('role')) {
        throw new Error('Kolom "role" tidak ditemukan pada header file.')
      }
      setFileName(file.name)
      setRawSheet(sheet)
    } catch (err) {
      setRawSheet(null)
      setFileName('')
      setParseError(err instanceof Error ? err.message : 'Gagal membaca file')
    } finally {
      setParsing(false)
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleFile(file)
  }

  const executableCount = stats.create + stats.update

  const handleExecuteImport = async () => {
    const payload = parsedRows
      .filter(r => r.action === 'create' || r.action === 'update')
      .map(r => ({
        rowNumber: r.rowNumber,
        username: r.username,
        password: r.password || undefined,
        role: r.role!,
        full_name: r.full_name,
        jabatan: r.jabatan,
        no_induk: r.no_induk,
        no_hp: r.no_hp,
        gi: r.resolvedGi,
        ultg: r.resolvedUltg,
      }))

    if (payload.length === 0) return

    setSubmitting(true)
    setSubmitError('')
    const res = await importUsers(token, payload, conflictMode)
    setSubmitting(false)

    if (res.error) {
      setSubmitError(res.error)
      return
    }
    setImportResult(res)
    onImported()
  }

  return (
    <Modal open={open} onClose={onClose} title="Import Pengguna (Excel / CSV)" size="xl">
      <div className="space-y-4">
        {/* ── Result View ─────────────────────────────────────── */}
        {importResult && importResult.summary ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-900">
                <p className="font-bold">Proses Import Selesai</p>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Daftar pengguna di Manajemen User telah diperbarui otomatis.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/50 text-center">
                <p className="text-xl font-bold text-emerald-700">{importResult.summary.created}</p>
                <p className="text-[11px] font-medium text-emerald-600">Berhasil Dibuat</p>
              </div>
              <div className="p-3 rounded-xl border border-pln-blue/20 bg-pln-blue-50/50 text-center">
                <p className="text-xl font-bold text-pln-blue">{importResult.summary.updated}</p>
                <p className="text-[11px] font-medium text-pln-blue">Diperbarui</p>
              </div>
              <div className="p-3 rounded-xl border border-gray-200 bg-gray-50 text-center">
                <p className="text-xl font-bold text-gray-700">{importResult.summary.skipped}</p>
                <p className="text-[11px] font-medium text-gray-500">Dilewati</p>
              </div>
              <div className="p-3 rounded-xl border border-red-200 bg-red-50/50 text-center">
                <p className="text-xl font-bold text-red-600">{importResult.summary.failed}</p>
                <p className="text-[11px] font-medium text-red-500">Gagal</p>
              </div>
            </div>

            {importResult.results && importResult.results.length > 0 && (
              <div className="border border-pln-border rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-pln-border sticky top-0 text-[11px] text-gray-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">Baris</th>
                      <th className="px-3 py-2">Username</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pln-border/60">
                    {importResult.results.map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 font-mono text-gray-500">{r.row}</td>
                        <td className="px-3 py-2 font-medium text-gray-800">{r.username}</td>
                        <td className="px-3 py-2">
                          <span className={[
                            'inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold',
                            r.status === 'created' ? 'bg-emerald-100 text-emerald-700' :
                            r.status === 'updated' ? 'bg-pln-blue-50 text-pln-blue' :
                            r.status === 'skipped' ? 'bg-gray-100 text-gray-600' :
                            'bg-red-100 text-red-700',
                          ].join(' ')}>
                            {r.status === 'created' ? 'Dibuat' :
                             r.status === 'updated' ? 'Diperbarui' :
                             r.status === 'skipped' ? 'Dilewati' : 'Gagal'}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-gray-500">{r.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-pln-border">
              <Button variant="outline" size="sm" onClick={resetAll}>
                Import File Lain
              </Button>
              <Button variant="primary" size="sm" onClick={onClose}>
                Selesai
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* ── Step 1: Template & Guide ────────────────────── */}
            {!rawSheet && (
              <div className="space-y-4">
                <div className="bg-pln-blue-50 border border-pln-blue-100 rounded-xl p-3.5 text-xs text-pln-navy space-y-2">
                  <p className="font-bold text-sm">Panduan Format Import Pengguna</p>
                  <ul className="list-disc list-inside space-y-1 text-pln-navy/90">
                    <li>
                      <strong>Kolom wajib:</strong> <code className="bg-blue-100 px-1 rounded">username</code>,{' '}
                      <code className="bg-blue-100 px-1 rounded">password</code> (untuk user baru), dan{' '}
                      <code className="bg-blue-100 px-1 rounded">role</code> (<code className="bg-blue-100 px-1 rounded">superadmin</code>,{' '}
                      <code className="bg-blue-100 px-1 rounded">admin_ultg</code>, <code className="bg-blue-100 px-1 rounded">admin_gi</code>, atau <code className="bg-blue-100 px-1 rounded">admin_pdkb</code>).
                    </li>
                    <li>
                      <strong>Role Admin ULTG:</strong> isi kolom <code className="bg-blue-100 px-1 rounded">ultg</code> (misal{' '}
                      <em>ULTG Surabaya Selatan</em> atau <em>UPT Surabaya - ULTG Surabaya Selatan</em>; bisa beberapa ULTG dipisah koma).
                    </li>
                    <li>
                      <strong>Role Admin GI:</strong> isi kolom <code className="bg-blue-100 px-1 rounded">gi</code> (bisa beberapa GI dipisah koma, misal{' '}
                      <em>GI Waru, GI Rungkut</em>). Kolom <code className="bg-blue-100 px-1 rounded">upt</code> &amp;{' '}
                      <code className="bg-blue-100 px-1 rounded">ultg</code> otomatis terdeteksi dari Hierarki Data Master jika dikosongkan.
                    </li>
                    <li>
                      <strong>Role Admin PDKB:</strong> isi kolom <code className="bg-blue-100 px-1 rounded">upt</code> &amp; <code className="bg-blue-100 px-1 rounded">ultg</code> / <code className="bg-blue-100 px-1 rounded">pdkb</code> (misal{' '}
                      <em>PDKB Jaringan</em> atau <em>UPT Surabaya - PDKB Jaringan</em> sesuai Data Master) — akses langsung untuk semua GI di UPT induknya.
                    </li>
                    <li>
                      <strong>Kolom profil (opsional):</strong> <code className="bg-blue-100 px-1 rounded">full_name</code>,{' '}
                      <code className="bg-blue-100 px-1 rounded">jabatan</code>, <code className="bg-blue-100 px-1 rounded">no_induk</code>,{' '}
                      <code className="bg-blue-100 px-1 rounded">no_hp</code>.
                    </li>
                  </ul>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      icon={<Download className="h-3.5 w-3.5" />}
                      onClick={() => downloadUserTemplateXlsx(hierarki)}
                    >
                      Download Template Excel (.xlsx)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      icon={<Download className="h-3.5 w-3.5" />}
                      onClick={() => downloadUserTemplateCsv(hierarki)}
                    >
                      Download Template CSV
                    </Button>
                  </div>
                  <p className="text-[11px] text-pln-navy/70">
                    Template Excel sudah dilengkapi sheet kedua (<strong>Referensi Wilayah &amp; Role</strong>) yang berisi daftar UPT, ULTG, dan GI terdaftar saat ini.
                  </p>
                </div>

                {/* Dropzone */}
                <div
                  onDragOver={e => { e.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={[
                    'border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all',
                    dragging
                      ? 'border-pln-blue bg-pln-blue-50/70'
                      : 'border-pln-border bg-slate-50/60 hover:border-pln-blue/60 hover:bg-pln-surface',
                  ].join(' ')}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="sr-only"
                    onChange={e => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f) handleFile(f)
                    }}
                  />
                  {parsing ? (
                    <div className="flex flex-col items-center gap-2 text-pln-blue">
                      <Loader2 className="h-8 w-8 animate-spin" />
                      <p className="text-sm font-semibold">Membaca dan memvalidasi file...</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-12 w-12 rounded-2xl bg-pln-blue-50 text-pln-blue flex items-center justify-center">
                        <Upload className="h-6 w-6" />
                      </div>
                      <p className="text-sm font-semibold text-gray-800">
                        Klik untuk memilih file atau tarik &amp; letakkan di sini
                      </p>
                      <p className="text-xs text-gray-400">
                        Mendukung format <strong>.xlsx</strong>, <strong>.xls</strong>, dan <strong>.csv</strong> (maks. 1.000 baris)
                      </p>
                    </div>
                  )}
                </div>

                {parseError && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                    <span>{parseError}</span>
                  </div>
                )}

                <div className="flex justify-end pt-2 border-t border-pln-border">
                  <Button type="button" variant="outline" size="sm" onClick={onClose}>
                    Tutup
                  </Button>
                </div>
              </div>
            )}

            {/* ── Step 2: Preview & Validation ────────────────── */}
            {rawSheet && (
              <div className="space-y-3.5">
                {/* File info bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 border border-pln-border rounded-xl px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileSpreadsheet className="h-5 w-5 text-emerald-600 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-800 truncate">{fileName}</p>
                      <p className="text-[11px] text-gray-500">
                        {stats.total} baris data terdeteksi
                        {rawSheet.unrecognizedHeaders.length > 0 && (
                          <span className="text-amber-600 ml-1">
                            · Kolom diabaikan: {rawSheet.unrecognizedHeaders.join(', ')}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="text-xs font-semibold text-pln-blue hover:underline self-start sm:self-auto flex items-center gap-1"
                  >
                    <RefreshCw className="h-3 w-3" /> Ganti File
                  </button>
                </div>

                {/* Import options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-pln-border bg-white">
                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">
                      Jika Username Sudah Terdaftar
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConflictMode('skip')}
                        className={[
                          'flex-1 px-2.5 py-2 rounded-lg border text-xs font-medium text-left transition-colors',
                          conflictMode === 'skip'
                            ? 'border-pln-blue bg-pln-blue-50 text-pln-blue font-semibold'
                            : 'border-pln-border text-gray-600 hover:bg-slate-50',
                        ].join(' ')}
                      >
                        Lewati (Aman)
                      </button>
                      <button
                        type="button"
                        onClick={() => setConflictMode('upsert')}
                        className={[
                          'flex-1 px-2.5 py-2 rounded-lg border text-xs font-medium text-left transition-colors',
                          conflictMode === 'upsert'
                            ? 'border-pln-blue bg-pln-blue-50 text-pln-blue font-semibold'
                            : 'border-pln-border text-gray-600 hover:bg-slate-50',
                        ].join(' ')}
                      >
                        Perbarui Data
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-semibold text-gray-600 uppercase tracking-wider block mb-1.5">
                      Password Default (Opsional)
                    </label>
                    <div className="relative">
                      <input
                        type={showDefaultPw ? 'text' : 'password'}
                        value={defaultPassword}
                        onChange={e => setDefaultPassword(e.target.value)}
                        placeholder="Dipakai jika kolom password kosong (user baru)"
                        className="w-full h-9 rounded-lg border border-pln-border px-3 pr-9 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue"
                      />
                      <button
                        type="button"
                        onClick={() => setShowDefaultPw(v => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        {showDefaultPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Summary badges + Error toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="px-2.5 py-1 rounded-full bg-gray-100 text-gray-700 font-semibold">
                      Total: {stats.total}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                      Baru: {stats.create}
                    </span>
                    {conflictMode === 'upsert' && (
                      <span className="px-2.5 py-1 rounded-full bg-pln-blue-50 text-pln-blue font-semibold border border-pln-blue/20">
                        Update: {stats.update}
                      </span>
                    )}
                    {stats.skip > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-semibold">
                        Dilewati: {stats.skip}
                      </span>
                    )}
                    {stats.error > 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 font-semibold">
                        Error: {stats.error}
                      </span>
                    )}
                  </div>

                  {stats.error > 0 && (
                    <label className="flex items-center gap-1.5 text-xs text-red-600 font-medium cursor-pointer select-none">
                      <input
                        type="checkbox"
                        className="accent-red-600 rounded"
                        checked={onlyErrors}
                        onChange={e => setOnlyErrors(e.target.checked)}
                      />
                      Tampilkan error saja ({stats.error})
                    </label>
                  )}
                </div>

                {/* Preview Table */}
                <div className="border border-pln-border rounded-xl overflow-hidden max-h-[42vh] overflow-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-50 border-b border-pln-border sticky top-0 z-10 text-[11px] text-gray-500 uppercase">
                      <tr>
                        <th className="px-2.5 py-2 whitespace-nowrap">#</th>
                        <th className="px-2.5 py-2 whitespace-nowrap">Aksi</th>
                        <th className="px-2.5 py-2 whitespace-nowrap">Username</th>
                        <th className="px-2.5 py-2 whitespace-nowrap">Role</th>
                        <th className="px-2.5 py-2 whitespace-nowrap">Wilayah (ULTG / GI)</th>
                        <th className="px-2.5 py-2 whitespace-nowrap">Profil</th>
                        <th className="px-2.5 py-2 min-w-[200px]">Validasi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-pln-border/60 bg-white">
                      {visibleRows.map(r => (
                        <tr
                          key={r.rowNumber}
                          className={
                            r.action === 'error'
                              ? 'bg-red-50/40'
                              : r.action === 'skip'
                                ? 'bg-slate-50/60 text-gray-400'
                                : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="px-2.5 py-2 font-mono text-gray-400 align-top">{r.rowNumber}</td>
                          <td className="px-2.5 py-2 align-top whitespace-nowrap">
                            {r.action === 'create' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold text-[10px]">
                                <CheckCircle2 className="h-3 w-3" /> Baru
                              </span>
                            )}
                            {r.action === 'update' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pln-blue-50 text-pln-blue font-semibold text-[10px] border border-pln-blue/20">
                                <RefreshCw className="h-3 w-3" /> Update
                              </span>
                            )}
                            {r.action === 'skip' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-semibold text-[10px]">
                                <SkipForward className="h-3 w-3" /> Lewati
                              </span>
                            )}
                            {r.action === 'error' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold text-[10px]">
                                <AlertCircle className="h-3 w-3" /> Error
                              </span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 align-top font-mono font-semibold text-gray-800">
                            {r.username || <span className="text-red-400 italic">(kosong)</span>}
                          </td>
                          <td className="px-2.5 py-2 align-top whitespace-nowrap">
                            {r.role ? (
                              <span className="font-medium text-gray-700">{ROLE_LABELS[r.role] ?? r.role}</span>
                            ) : (
                              <span className="text-red-500">{r.roleRaw || '(kosong)'}</span>
                            )}
                          </td>
                          <td className="px-2.5 py-2 align-top max-w-[230px]">
                            {r.role === 'superadmin' ? (
                              <span className="text-gray-400 italic">Semua Wilayah</span>
                            ) : (
                              <div className="space-y-0.5">
                                {r.resolvedUltg && (
                                  <p className="text-pln-blue font-medium break-words">{r.resolvedUltg}</p>
                                )}
                                {r.resolvedGi && (
                                  <p className="text-amber-700 font-medium break-words">GI: {r.resolvedGi}</p>
                                )}
                                {!r.resolvedUltg && !r.resolvedGi && (
                                  <span className="text-gray-400">{r.ultgRaw || r.giRaw || '—'}</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2 align-top max-w-[180px]">
                            <div className="space-y-0.5 text-[11px] text-gray-600">
                              {r.full_name && <p className="font-medium text-gray-800 truncate">{r.full_name}</p>}
                              {(r.jabatan || r.no_induk) && (
                                <p className="text-gray-500 truncate">
                                  {[r.jabatan, r.no_induk].filter(Boolean).join(' · ')}
                                </p>
                              )}
                              {r.no_hp && <p className="font-mono text-gray-400">{r.no_hp}</p>}
                              {!r.full_name && !r.jabatan && !r.no_induk && !r.no_hp && (
                                <span className="text-gray-300">—</span>
                              )}
                            </div>
                          </td>
                          <td className="px-2.5 py-2 align-top">
                            {r.errors.length > 0 && (
                              <ul className="space-y-0.5 text-[11px] text-red-600">
                                {r.errors.map((err, idx) => (
                                  <li key={idx} className="flex items-start gap-1">
                                    <X className="h-3 w-3 flex-shrink-0 mt-0.5" />
                                    <span>{err}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {r.warnings.length > 0 && (
                              <ul className="space-y-0.5 text-[11px] text-amber-600 mt-0.5">
                                {r.warnings.map((w, idx) => (
                                  <li key={idx} className="flex items-start gap-1">
                                    <AlertTriangle className="h-3 w-3 flex-shrink-0 mt-0.5" />
                                    <span>{w}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {r.errors.length === 0 && r.warnings.length === 0 && (
                              <span className="text-[11px] text-gray-400">
                                {r.action === 'skip'
                                  ? 'Username sudah ada (dilewati)'
                                  : r.action === 'update'
                                    ? (r.password ? 'Perbarui profil & password' : 'Perbarui profil (password tetap)')
                                    : 'Siap disimpan'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {submitError && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                {stats.error > 0 && executableCount > 0 && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                    <span>
                      <strong>{stats.error} baris error</strong> tidak akan ikut diimport. Anda tetap dapat mengimport{' '}
                      <strong>{executableCount} baris valid</strong> atau perbaiki file terlebih dahulu.
                    </span>
                  </div>
                )}

                {/* Footer Actions */}
                <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-pln-border">
                  <Button type="button" variant="ghost" size="sm" onClick={resetAll} disabled={submitting}>
                    Reset
                  </Button>
                  <div className="flex gap-2 justify-end">
                    <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
                      Batal
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={submitting}
                      disabled={submitting || executableCount === 0}
                      icon={!submitting ? <Upload className="h-3.5 w-3.5" /> : undefined}
                      onClick={handleExecuteImport}
                    >
                      {submitting
                        ? 'Mengimport...'
                        : executableCount === 0
                          ? 'Tidak Ada Baris Valid'
                          : `Import ${executableCount} User`}
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
