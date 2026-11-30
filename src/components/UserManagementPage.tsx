import React, { useState, useEffect, useCallback } from 'react'
import {
  Plus, Pencil, Trash2, Check, Eye, EyeOff, Users, Upload,
  RefreshCw, ShieldCheck, User, Phone, Hash, Briefcase, Camera, Search, X, RotateCcw, Zap,
} from 'lucide-react'

function resizeImage(file: File, maxSize = 200): Promise<string> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      const ratio = Math.min(maxSize / img.width, maxSize / img.height)
      canvas.width  = Math.round(img.width  * ratio)
      canvas.height = Math.round(img.height * ratio)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.8))
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(file)
  })
}

import { listUsers, createUser, updateUser, deleteUser, resetUser2fa } from '../lib/users-api'
import { UserImportModal } from './UserImportModal'
import { SearchableSelect } from './ui/SearchableSelect'
import type { UserRecord, UserRole } from '../types'
import { useSettings } from '../hooks/useSettings'

interface UserManagementPageProps {
  token: string
  currentUserId: number
}

const ROLE_BADGE: Record<UserRole, string> = {
  superadmin: 'bg-purple-100 text-purple-700 border-purple-200',
  admin_ultg: 'bg-pln-blue-50 text-pln-blue border-pln-blue-100',
  admin_gi:   'bg-amber-100 text-amber-700 border-amber-200',
  admin_pdkb: 'bg-sky-100 text-sky-700 border-sky-200',
}

const ROLE_ICON: Record<UserRole, React.ReactNode> = {
  superadmin: <ShieldCheck className="h-3 w-3" />,
  admin_ultg: <User className="h-3 w-3" />,
  admin_gi:   <Briefcase className="h-3 w-3" />,
  admin_pdkb: <Zap className="h-3 w-3" />,
}

const ROLE_LABEL: Record<UserRole, string> = {
  superadmin: 'Superadmin',
  admin_ultg: 'Admin ULTG',
  admin_gi:   'Admin GI',
  admin_pdkb: 'Admin PDKB',
}

const LEGACY_ROLE_MAP: Record<string, UserRole> = { admin: 'superadmin', user: 'admin_ultg' }
function normalizeRole(r: string): UserRole {
  return (LEGACY_ROLE_MAP[r] ?? r) as UserRole
}

function RoleBadge({ role }: { role: UserRole }) {
  const r = normalizeRole(role as string)
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${ROLE_BADGE[r] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}>
      {ROLE_ICON[r] ?? <User className="h-3 w-3" />}
      {ROLE_LABEL[r] ?? r}
    </span>
  )
}

export function UserManagementPage({ token, currentUserId }: UserManagementPageProps) {
  const { dataMaster } = useSettings(token)
  const hierarki = dataMaster.hierarki ?? { upt: [], ultg: [], gi: [] }
  // ULTG & PDKB yang berada di bawah sebuah UPT (untuk dropdown 2 langkah)
  const ultgUnder = (upt: string) => hierarki.ultg.filter(u => u.upt === upt)
  const pdkbUnder = (upt: string) => (hierarki.pdkb ?? []).filter(p => p.upt === upt)
  // GI di bawah UPT+ULTG terpilih. Jika ULTG belum dipilih → kosong (paksa pilih ULTG dulu).
  // Fallback: kalau hierarki.gi belum punya mapping ULTG sama sekali, pakai semua lokasi.
  const giUnder = (upt: string, ultgNama: string): string[] => {
    if (!upt || !ultgNama) return []
    const scoped = hierarki.gi.filter(g => g.upt === upt && g.ultg === ultgNama).map(g => g.nama)
    return scoped
  }

  const [users, setUsers]           = useState<UserRecord[]>([])
  const [loading, setLoading]       = useState(true)
  const [search, setSearch]         = useState('')
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all')
  const [uptFilter, setUptFilter]   = useState('')   // '' = semua UPT
  const [ultgFilter, setUltgFilter] = useState('')   // '' = semua ULTG (dalam UPT terpilih)
  const [showAddForm, setShowAddForm] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [editingId, setEditingId]   = useState<number | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [deleting, setDeleting]     = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError]   = useState('')

  // Add form
  const [addUsername, setAddUsername] = useState('')
  const [addPassword, setAddPassword] = useState('')
  const [addRole, setAddRole]         = useState<UserRole>('admin_ultg')
  const [addGis, setAddGis]           = useState<string[]>([])
  const [addUltg, setAddUltg]         = useState('')      // "UPT - ULTG" gabungan (nilai disimpan)
  const [addUltgUpt, setAddUltgUpt]   = useState('')      // UPT terpilih (langkah 1)
  const [addFullName, setAddFullName] = useState('')
  const [addJabatan, setAddJabatan]   = useState('')
  const [addNoInduk, setAddNoInduk]   = useState('')
  const [addNoHp, setAddNoHp]         = useState('')
  const [addAvatar, setAddAvatar]     = useState('')
  const [showAddPw, setShowAddPw]     = useState(false)

  // Edit form
  const [editUsername, setEditUsername] = useState('')
  const [editRole, setEditRole]         = useState<UserRole>('admin_ultg')
  const [editGis, setEditGis]           = useState<string[]>([])
  const [editUltg, setEditUltg]         = useState('')
  const [editUltgUpt, setEditUltgUpt]   = useState('')
  const [editPassword, setEditPassword] = useState('')
  const [editFullName, setEditFullName] = useState('')
  const [editJabatan, setEditJabatan]   = useState('')
  const [editNoInduk, setEditNoInduk]   = useState('')
  const [editNoHp, setEditNoHp]         = useState('')
  const [editAvatar, setEditAvatar]     = useState('')
  const [showEditPw, setShowEditPw]     = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    const data = await listUsers(token)
    setUsers(data)
    setLoading(false)
  }, [token])

  useEffect(() => { refresh() }, [refresh])

  const resetAddForm = () => {
    setAddUsername(''); setAddPassword(''); setAddRole('admin_ultg'); setAddGis([]); setAddUltg(''); setAddUltgUpt('')
    setAddFullName(''); setAddJabatan(''); setAddNoInduk(''); setAddNoHp(''); setAddAvatar('')
    setShowAddPw(false); setFormError('')
  }

  const handleAdd = async () => {
    if (!addUsername.trim() || !addPassword) { setFormError('Username dan password wajib diisi'); return }
    if (addRole === 'admin_gi' && addGis.length === 0) { setFormError('Pilih minimal 1 GI untuk role Admin GI'); return }
    if (addRole === 'admin_ultg' && !addUltg) { setFormError('Pilih ULTG untuk role Admin ULTG'); return }
    if (addRole === 'admin_pdkb' && !addUltg) { setFormError('Pilih unit PDKB untuk role Admin PDKB'); return }
    setSubmitting(true); setFormError('')
    const result = await createUser(token, {
      username: addUsername.trim(), password: addPassword, role: addRole,
      full_name: addFullName.trim(), jabatan: addJabatan.trim(),
      no_induk: addNoInduk.trim(), no_hp: addNoHp.trim(), avatar: addAvatar,
      gi:   addRole === 'admin_gi' ? addGis.join(',') : '',
      ultg: (addRole === 'admin_ultg' || addRole === 'admin_gi' || addRole === 'admin_pdkb') ? addUltg : '',
    })
    setSubmitting(false)
    if ('error' in result) { setFormError(result.error); return }
    resetAddForm(); setShowAddForm(false); refresh()
  }

  const startEdit = (u: UserRecord) => {
    setEditingId(u.id)
    setEditUsername(u.username)
    const r = normalizeRole(u.role as string)
    setEditRole(r)
    setEditGis(u.gi ? u.gi.split(',').map(s => s.trim()).filter(Boolean) : [])
    setEditUltg(u.ultg ?? '')
    setEditUltgUpt(u.ultg ? (u.ultg.split(' - ')[0] ?? '').trim() : '')
    setEditPassword('')
    setEditFullName(u.full_name ?? '')
    setEditJabatan(u.jabatan ?? '')
    setEditNoInduk(u.no_induk ?? '')
    setEditNoHp(u.no_hp ?? '')
    setEditAvatar(u.avatar ?? '')
    setShowEditPw(false); setFormError('')
  }

  const handleEdit = async () => {
    if (!editUsername.trim()) { setFormError('Username wajib diisi'); return }
    if (editRole === 'admin_gi' && editGis.length === 0) { setFormError('Pilih minimal 1 GI untuk role Admin GI'); return }
    if (editRole === 'admin_ultg' && !editUltg) { setFormError('Pilih ULTG untuk role Admin ULTG'); return }
    if (editRole === 'admin_pdkb' && !editUltg) { setFormError('Pilih unit PDKB untuk role Admin PDKB'); return }
    setSubmitting(true); setFormError('')
    const payload: Parameters<typeof updateUser>[2] = {
      username: editUsername.trim(), role: editRole,
      full_name: editFullName.trim(), jabatan: editJabatan.trim(),
      no_induk: editNoInduk.trim(), no_hp: editNoHp.trim(), avatar: editAvatar,
      gi:   editRole === 'admin_gi' ? editGis.join(',') : '',
      ultg: (editRole === 'admin_ultg' || editRole === 'admin_gi' || editRole === 'admin_pdkb') ? editUltg : '',
    }
    if (editPassword) payload.password = editPassword
    const result = await updateUser(token, editingId!, payload)
    setSubmitting(false)
    if ('error' in result) { setFormError(result.error); return }
    setEditingId(null); refresh()
  }

  const handleDelete = async (id: number) => {
    setDeleting(true)
    const result = await deleteUser(token, id)
    setDeleting(false)
    if (result.error) { setFormError(result.error); return }
    setDeleteConfirmId(null); refresh()
  }

  const [resetting2fa, setResetting2fa] = useState(false)
  const handleReset2fa = async (userId: number) => {
    if (!window.confirm('Reset 2FA untuk pengguna ini? Pengguna tidak lagi diminta kode TOTP saat login.')) return
    setResetting2fa(true)
    const res = await resetUser2fa(token, userId)
    setResetting2fa(false)
    if (res.ok) {
      refresh()
    } else {
      setFormError(res.error || 'Gagal me-reset 2FA')
    }
  }

  const inputCls  = 'h-10 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors w-full'

  // ── Statistik per role ──
  const counts = {
    all: users.length,
    superadmin: users.filter(u => normalizeRole(u.role as string) === 'superadmin').length,
    admin_ultg: users.filter(u => normalizeRole(u.role as string) === 'admin_ultg').length,
    admin_gi:   users.filter(u => normalizeRole(u.role as string) === 'admin_gi').length,
    admin_pdkb: users.filter(u => normalizeRole(u.role as string) === 'admin_pdkb').length,
  }

  // ── Filter wilayah: UPT → ULTG (kaskade dari hierarki) ──
  const multiUpt = hierarki.upt.length > 1
  // Ambil daftar UPT/ULTG dari field user.ultg ("UPT - ULTG"); superadmin tak punya → diabaikan
  const userUpt  = (u: UserRecord) => (u.ultg ? (u.ultg.split(' - ')[0] ?? '').trim() : '')
  const userUltg = (u: UserRecord) => (u.ultg ? (u.ultg.split(' - ')[1] ?? '').trim() : '')

  // ── Filter: searchbox + role + UPT/ULTG ──
  const q = search.trim().toLowerCase()
  const filteredUsers = users.filter(u => {
    if (roleFilter !== 'all' && normalizeRole(u.role as string) !== roleFilter) return false
    if (uptFilter && userUpt(u) !== uptFilter) return false
    if (ultgFilter && userUltg(u) !== ultgFilter) return false
    if (!q) return true
    const hay = [u.username, u.full_name, u.jabatan, u.no_induk, u.no_hp, u.gi, u.ultg]
      .filter(Boolean).join(' ').toLowerCase()
    return hay.includes(q)
  })

  const ROLE_TABS: { key: UserRole | 'all'; label: string }[] = [
    { key: 'all', label: 'Semua' },
    { key: 'superadmin', label: 'Superadmin' },
    { key: 'admin_ultg', label: 'Admin ULTG' },
    { key: 'admin_gi', label: 'Admin GI' },
    { key: 'admin_pdkb', label: 'Admin PDKB' },
  ]

  return (
    <div className="max-w-4xl mx-auto space-y-4">

      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="section-dot bg-purple-50">
            <Users className="h-3.5 w-3.5 text-purple-600" />
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-700">Manajemen Pengguna</p>
            <p className="text-xs text-gray-400">{users.length} akun terdaftar</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => refresh()} title="Muat ulang daftar pengguna"
            className="h-9 w-9 flex items-center justify-center rounded-xl border border-pln-border bg-white text-gray-400 hover:text-pln-blue hover:border-pln-blue transition-colors">
            <RefreshCw className="h-4 w-4" />
          </button>
          <button type="button"
            onClick={() => { setShowImportModal(true); setShowAddForm(false); setEditingId(null) }}
            className="flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-pln-blue/30 bg-pln-blue-50 text-pln-blue text-sm font-semibold hover:bg-pln-blue/10 transition-colors">
            <Upload className="h-4 w-4" />
            <span className="hidden sm:inline">Import User</span>
            <span className="sm:hidden">Import</span>
          </button>
          <button type="button"
            onClick={() => { resetAddForm(); setShowAddForm(v => !v); setEditingId(null) }}
            className="flex items-center gap-1.5 h-9 px-4 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors">
            <Plus className="h-4 w-4" />
            Tambah User
          </button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {([
          { key: 'all' as const,        label: 'Total',      val: counts.all,        icon: <Users className="h-4 w-4" />,       color: 'text-gray-600 bg-gray-100' },
          { key: 'superadmin' as const, label: 'Superadmin', val: counts.superadmin, icon: <ShieldCheck className="h-4 w-4" />, color: 'text-purple-600 bg-purple-100' },
          { key: 'admin_ultg' as const, label: 'Admin ULTG', val: counts.admin_ultg, icon: <User className="h-4 w-4" />,        color: 'text-pln-blue bg-pln-blue-50' },
          { key: 'admin_gi' as const,   label: 'Admin GI',   val: counts.admin_gi,   icon: <Briefcase className="h-4 w-4" />,   color: 'text-amber-600 bg-amber-100' },
          { key: 'admin_pdkb' as const, label: 'Admin PDKB', val: counts.admin_pdkb, icon: <Zap className="h-4 w-4" />,         color: 'text-sky-600 bg-sky-100' },
        ]).map(s => (
          <button key={s.key} type="button" onClick={() => setRoleFilter(s.key)}
            className={[
              'card px-3.5 py-3 flex items-center gap-3 text-left transition-all',
              roleFilter === s.key ? 'ring-2 ring-pln-blue/40 border-pln-blue/30' : 'hover:border-pln-blue/30',
            ].join(' ')}>
            <div className={`h-9 w-9 rounded-xl flex items-center justify-center flex-shrink-0 ${s.color}`}>{s.icon}</div>
            <div className="min-w-0">
              <p className="text-lg font-bold text-gray-800 leading-none">{s.val}</p>
              <p className="text-[11px] text-gray-400 mt-0.5 truncate">{s.label}</p>
            </div>
          </button>
        ))}
      </div>

      {/* Search + role tabs */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Cari nama, username, jabatan, NIP, no. HP, GI/ULTG..."
            className="h-10 w-full rounded-xl border border-pln-border pl-10 pr-9 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="flex rounded-xl border border-pln-border overflow-hidden text-xs font-semibold flex-shrink-0">
          {ROLE_TABS.map(t => (
            <button key={t.key} type="button" onClick={() => setRoleFilter(t.key)}
              className={[
                'px-3 py-2 transition-colors whitespace-nowrap',
                roleFilter === t.key ? 'bg-pln-blue text-white' : 'bg-white text-gray-500 hover:bg-pln-surface',
              ].join(' ')}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter wilayah UPT → ULTG — hanya tampil jika ada >1 UPT */}
      {multiUpt && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <select value={uptFilter}
            onChange={e => { setUptFilter(e.target.value); setUltgFilter('') }}
            className="h-10 flex-1 rounded-xl border border-pln-border px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors">
            <option value="">🏢 Semua UPT</option>
            {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
          </select>
          <select value={ultgFilter} disabled={!uptFilter}
            onChange={e => setUltgFilter(e.target.value)}
            className="h-10 flex-1 rounded-xl border border-pln-border px-3 text-sm bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors">
            <option value="">{uptFilter ? '⚡ Semua ULTG' : 'Pilih UPT dulu'}</option>
            {ultgUnder(uptFilter).map(u => <option key={u.nama} value={u.nama}>{u.nama}</option>)}
          </select>
          {(uptFilter || ultgFilter) && (
            <button type="button" onClick={() => { setUptFilter(''); setUltgFilter('') }}
              className="h-10 px-3 rounded-xl border border-pln-border text-xs font-semibold text-gray-500 hover:bg-pln-surface transition-colors flex-shrink-0">
              Reset Wilayah
            </button>
          )}
        </div>
      )}

      {/* Global error */}
      {formError && (
        <div className="px-4 py-3 bg-red-50 border border-red-100 rounded-xl text-sm text-red-600 animate-scale-in">
          {formError}
        </div>
      )}

      {/* ── Add form ────────────────────────────────────────────── */}
      {showAddForm && (
        <div className="card-section animate-scale-in">
          <div className="card-section-header">
            <div className="section-dot bg-green-50">
              <Plus className="h-3.5 w-3.5 text-green-600" />
            </div>
            <span className="text-sm font-semibold text-gray-700">User Baru</span>
          </div>
          <div className="card-section-body">

            <div className="flex items-start gap-4">
              {/* Avatar */}
              <label className="relative cursor-pointer group flex-shrink-0">
                <div className="h-16 w-16 rounded-2xl overflow-hidden bg-pln-blue flex items-center justify-center">
                  {addAvatar
                    ? <img src={addAvatar} alt="preview" className="h-full w-full object-cover" />
                    : <span className="text-white font-bold text-lg">{addUsername ? addUsername.slice(0, 2).toUpperCase() : '?'}</span>}
                </div>
                <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Camera className="h-5 w-5 text-white" />
                </div>
                <input type="file" accept="image/*" className="sr-only"
                  onChange={async e => { const f = e.target.files?.[0]; if (f) setAddAvatar(await resizeImage(f)) }} />
              </label>

              <div className="flex-1 min-w-0 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input placeholder="Username *" value={addUsername}
                    onChange={e => setAddUsername(e.target.value)} className={inputCls} />
                  <SearchableSelect
                    value={addRole}
                    onChange={v => {
                      const nr = v as UserRole
                      setAddRole(nr)
                      setAddGis([])
                      if (nr === 'superadmin') {
                        setAddUltg('')
                        setAddUltgUpt('')
                      } else {
                        setAddUltg('')
                      }
                    }}
                    options={[
                      { value: 'admin_ultg', label: 'Admin ULTG' },
                      { value: 'admin_gi', label: 'Admin GI' },
                      { value: 'admin_pdkb', label: 'Admin PDKB' },
                      { value: 'superadmin', label: 'Superadmin' },
                    ]}
                    className="!h-10"
                  />
                </div>
                {addRole === 'admin_pdkb' && (
                  hierarki.upt.length === 0 ? (
                    <p className="text-xs text-amber-600 px-1">Belum ada UPT/PDKB di Hierarki Data Master.</p>
                  ) : (
                    <div className="rounded-xl border border-pln-border bg-pln-surface p-2 space-y-2">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1">
                        UPT &amp; Unit PDKB <span className="text-gray-400 normal-case">(akses seluruh GI di UPT ini)</span>
                      </p>
                      <div className="grid grid-cols-2 gap-2 px-1">
                        <select value={addUltgUpt}
                          onChange={e => { setAddUltgUpt(e.target.value); setAddUltg('') }}
                          className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                          <option value="">— Pilih UPT —</option>
                          {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
                        </select>
                        <select value={addUltg} disabled={!addUltgUpt}
                          onChange={e => setAddUltg(e.target.value)}
                          className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                          <option value="">— Pilih PDKB —</option>
                          {pdkbUnder(addUltgUpt).map(p => {
                            const val = `${p.upt} - ${p.nama}`
                            return <option key={val} value={val}>{p.nama}</option>
                          })}
                        </select>
                      </div>
                      {addUltgUpt && pdkbUnder(addUltgUpt).length === 0 && (
                        <p className="text-xs text-amber-600 px-1">Belum ada unit PDKB pada {addUltgUpt}. Tambahkan dulu di Data Master → Hierarki.</p>
                      )}
                    </div>
                  )
                )}
                {(addRole === 'admin_ultg' || addRole === 'admin_gi') && hierarki.upt.length > 0 && (
                  <div className="rounded-xl border border-pln-border bg-pln-surface p-2 space-y-2">
                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1">
                      UPT &amp; ULTG {addRole === 'admin_gi' && <span className="text-gray-300 normal-case">(induk GI ini)</span>}
                    </p>
                    <div className="grid grid-cols-2 gap-2 px-1">
                      <select value={addUltgUpt}
                        onChange={e => { setAddUltgUpt(e.target.value); setAddUltg(''); setAddGis([]) }}
                        className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                        <option value="">— Pilih UPT —</option>
                        {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                      <select value={addUltg} disabled={!addUltgUpt}
                        onChange={e => { setAddUltg(e.target.value); setAddGis([]) }}
                        className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                        <option value="">— Pilih ULTG —</option>
                        {ultgUnder(addUltgUpt).map(u => {
                          const val = `${u.upt} - ${u.nama}`
                          return <option key={val} value={val}>{u.nama}</option>
                        })}
                      </select>
                    </div>
                  </div>
                )}
                {addRole === 'admin_gi' && (() => {
                  const ultgNama = addUltg ? (addUltg.split(' - ')[1] ?? '') : ''
                  const giOptions = giUnder(addUltgUpt, ultgNama)
                  if (!addUltgUpt || !addUltg) {
                    return <p className="text-xs text-gray-400 px-1">Pilih UPT &amp; ULTG dulu untuk menampilkan daftar GI.</p>
                  }
                  if (giOptions.length === 0) {
                    return <p className="text-xs text-amber-600 px-1">Belum ada GI pada ULTG ini di Hierarki Data Master.</p>
                  }
                  return (
                    <div className="rounded-xl border border-pln-border bg-pln-surface p-2 max-h-44 overflow-y-auto space-y-1">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1 pb-1">Pilih GI (bisa lebih dari 1) *</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                        {giOptions.map(l => (
                          <label key={l} className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white cursor-pointer text-sm text-gray-700">
                            <input type="checkbox" className="accent-pln-blue rounded"
                              checked={addGis.includes(l)}
                              onChange={e => setAddGis(prev => e.target.checked ? [...prev, l] : prev.filter(g => g !== l))} />
                            {l}
                          </label>
                        ))}
                      </div>
                    </div>
                  )
                })()}
              </div>
            </div>

            <div className="relative">
              <input type={showAddPw ? 'text' : 'password'} placeholder="Password *"
                value={addPassword} onChange={e => setAddPassword(e.target.value)}
                className={inputCls + ' pr-11'} />
              <button type="button" onClick={() => setShowAddPw(v => !v)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showAddPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="border-t border-pln-border/60 pt-3 space-y-3">
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Informasi Profil (opsional)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input placeholder="Nama Lengkap" value={addFullName}
                  onChange={e => setAddFullName(e.target.value)} className={inputCls} />
                <input placeholder="No. HP" value={addNoHp}
                  onChange={e => setAddNoHp(e.target.value)} className={inputCls} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input placeholder="Jabatan" value={addJabatan}
                  onChange={e => setAddJabatan(e.target.value)} className={inputCls} />
                <input placeholder="No. Induk / NIP" value={addNoInduk}
                  onChange={e => setAddNoInduk(e.target.value)} className={inputCls} />
              </div>
            </div>

            <div className="flex gap-2 justify-end pt-1">
              <button type="button" onClick={() => { setShowAddForm(false); resetAddForm() }}
                className="h-9 px-4 rounded-xl border border-pln-border text-sm text-gray-600 hover:bg-pln-surface transition-colors">
                Batal
              </button>
              <button type="button" onClick={handleAdd} disabled={submitting}
                className="h-9 px-5 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark disabled:opacity-50 flex items-center gap-2 transition-colors">
                {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── User list ────────────────────────────────────────────── */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-gray-400 gap-2">
          <RefreshCw className="h-5 w-5 animate-spin" />
          <span className="text-sm">Memuat daftar pengguna...</span>
        </div>
      ) : users.length === 0 ? (
        <div className="card py-12 text-center text-gray-400 text-sm">
          Belum ada pengguna terdaftar.
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="card py-12 text-center text-gray-400 text-sm flex flex-col items-center gap-2">
          <Search className="h-8 w-8 text-gray-300" />
          Tidak ada pengguna yang cocok dengan pencarian/filter.
          <button type="button" onClick={() => { setSearch(''); setRoleFilter('all'); setUptFilter(''); setUltgFilter('') }}
            className="text-pln-blue text-xs font-semibold hover:underline">Reset filter</button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredUsers.map(u => {
            const isEditing       = editingId === u.id
            const isConfirmDelete = deleteConfirmId === u.id
            const isSelf          = u.id === currentUserId

            return (
              <div key={u.id} className="card overflow-hidden">

                {/* User row */}
                <div className="flex items-center gap-3 px-4 py-3.5">
                  <div className="h-11 w-11 rounded-xl bg-pln-blue flex items-center justify-center flex-shrink-0 overflow-hidden">
                    {u.avatar
                      ? <img src={u.avatar} alt={u.username} className="h-full w-full object-cover" />
                      : <span className="text-xs font-bold text-white uppercase">{(u.full_name || u.username).slice(0, 2)}</span>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-gray-900">{u.full_name || u.username}</span>
                      {u.full_name && <span className="text-[11px] text-gray-400">@{u.username}</span>}
                      {isSelf && <span className="text-[10px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-full">Anda</span>}
                      <RoleBadge role={u.role} />
                      {u.totp_enabled && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200" title="Verifikasi 2FA Aktif">
                          <ShieldCheck className="h-2.5 w-2.5 text-emerald-600" /> 2FA
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      {u.jabatan && (
                        <span className="flex items-center gap-1 text-[11px] text-gray-400">
                          <Briefcase className="h-3 w-3" />{u.jabatan}
                        </span>
                      )}
                      {u.no_hp && (
                        <span className="flex items-center gap-1 text-[11px] text-gray-400">
                          <Phone className="h-3 w-3" />{u.no_hp}
                        </span>
                      )}
                      {u.no_induk && (
                        <span className="flex items-center gap-1 text-[11px] text-gray-400">
                          <Hash className="h-3 w-3" />{u.no_induk}
                        </span>
                      )}
                      {u.role === 'admin_ultg' && u.ultg && (
                        <p className="text-xs text-gray-500 flex items-center gap-1">
                          <span className="font-medium">ULTG:</span>
                          <span>{u.ultg}</span>
                        </p>
                      )}
                      {u.role === 'admin_pdkb' && u.ultg && (
                        <p className="text-xs text-sky-600 font-medium flex items-center gap-1">
                          <Zap className="h-3 w-3 flex-shrink-0" />
                          <span>PDKB: {u.ultg}</span>
                        </p>
                      )}
                      {u.role === 'admin_gi' && (u.gi || u.ultg) && (
                        <span className="flex items-start gap-1 text-[11px] text-amber-600 font-medium">
                          <Briefcase className="h-3 w-3 mt-0.5 flex-shrink-0" />
                          <span>
                            {u.gi ? u.gi.split(',').map(s => s.trim()).filter(Boolean).join(' · ') : '—'}
                            {u.ultg ? <span className="text-gray-400 font-normal"> ({u.ultg})</span> : null}
                          </span>
                        </span>
                      )}
                      {!u.jabatan && !u.no_hp && !u.no_induk && !(u.role === 'admin_gi' && u.gi) && !(u.role === 'admin_pdkb' && u.ultg) && (
                        <p className="text-[11px] text-gray-400">Dibuat: {u.created_at}</p>
                      )}
                    </div>
                  </div>

                  {!isEditing && !isConfirmDelete && (
                    <div className="flex gap-1 flex-shrink-0">
                      <button type="button" onClick={() => { startEdit(u); setDeleteConfirmId(null) }} title="Edit"
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-300 hover:bg-amber-50 hover:text-amber-500 transition-colors">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {!isSelf && (
                        <button type="button" onClick={() => { setDeleteConfirmId(u.id); setEditingId(null); setFormError('') }} title="Hapus"
                          className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-300 hover:bg-red-50 hover:text-red-500 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {isConfirmDelete && (
                    <div className="flex items-center gap-2 flex-shrink-0 animate-fade-in">
                      <span className="text-xs text-red-500 font-medium">Hapus?</span>
                      <button type="button" onClick={() => handleDelete(u.id)} disabled={deleting}
                        className="h-8 px-3 rounded-lg bg-red-500 text-white text-xs font-semibold disabled:opacity-50 transition-colors">
                        {deleting ? '...' : 'Ya'}
                      </button>
                      <button type="button" onClick={() => setDeleteConfirmId(null)}
                        className="h-8 px-3 rounded-lg border border-pln-border text-xs text-gray-500 hover:bg-pln-surface transition-colors">
                        Batal
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline edit form */}
                {isEditing && (
                  <div className="px-4 pb-4 pt-3 bg-amber-50/60 border-t border-amber-100 space-y-3 animate-scale-in">
                    <div className="flex items-start gap-4">
                      {/* Avatar */}
                      <label className="relative cursor-pointer group flex-shrink-0">
                        <div className="h-16 w-16 rounded-2xl overflow-hidden bg-pln-blue flex items-center justify-center">
                          {editAvatar
                            ? <img src={editAvatar} alt="preview" className="h-full w-full object-cover" />
                            : <span className="text-white font-bold text-lg">{editUsername ? editUsername.slice(0, 2).toUpperCase() : '?'}</span>}
                        </div>
                        <div className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <Camera className="h-5 w-5 text-white" />
                        </div>
                        <input type="file" accept="image/*" className="sr-only"
                          onChange={async e => { const f = e.target.files?.[0]; if (f) setEditAvatar(await resizeImage(f)) }} />
                      </label>

                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input placeholder="Username" value={editUsername}
                            onChange={e => setEditUsername(e.target.value)} className={inputCls} />
                          <SearchableSelect
                            value={editRole}
                            onChange={v => {
                              const nr = v as UserRole
                              setEditRole(nr)
                              setEditGis([])
                              if (nr === 'superadmin') {
                                setEditUltg('')
                                setEditUltgUpt('')
                              } else {
                                setEditUltg('')
                              }
                            }}
                            options={[
                              { value: 'admin_ultg', label: 'Admin ULTG' },
                              { value: 'admin_gi', label: 'Admin GI' },
                              { value: 'admin_pdkb', label: 'Admin PDKB' },
                              { value: 'superadmin', label: 'Superadmin' },
                            ]}
                            className="!h-10"
                          />
                        </div>
                        {editRole === 'admin_pdkb' && (
                          hierarki.upt.length === 0 ? (
                            <p className="text-xs text-amber-600 px-1">Belum ada UPT/PDKB di Hierarki Data Master.</p>
                          ) : (
                            <div className="rounded-xl border border-pln-border bg-pln-surface p-2 space-y-2">
                              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1">
                                UPT &amp; Unit PDKB <span className="text-gray-400 normal-case">(akses seluruh GI di UPT ini)</span>
                              </p>
                              <div className="grid grid-cols-2 gap-2 px-1">
                                <select value={editUltgUpt}
                                  onChange={e => { setEditUltgUpt(e.target.value); setEditUltg('') }}
                                  className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                                  <option value="">— Pilih UPT —</option>
                                  {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
                                </select>
                                <select value={editUltg} disabled={!editUltgUpt}
                                  onChange={e => setEditUltg(e.target.value)}
                                  className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                                  <option value="">— Pilih PDKB —</option>
                                  {pdkbUnder(editUltgUpt).map(p => {
                                    const val = `${p.upt} - ${p.nama}`
                                    return <option key={val} value={val}>{p.nama}</option>
                                  })}
                                </select>
                              </div>
                              {editUltgUpt && pdkbUnder(editUltgUpt).length === 0 && (
                                <p className="text-xs text-amber-600 px-1">Belum ada unit PDKB pada {editUltgUpt}. Tambahkan dulu di Data Master → Hierarki.</p>
                              )}
                            </div>
                          )
                        )}
                        {(editRole === 'admin_ultg' || editRole === 'admin_gi') && hierarki.upt.length > 0 && (
                          <div className="rounded-xl border border-pln-border bg-pln-surface p-2 space-y-2">
                            <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1">
                              UPT &amp; ULTG {editRole === 'admin_gi' && <span className="text-gray-300 normal-case">(induk GI ini)</span>}
                            </p>
                            <div className="grid grid-cols-2 gap-2 px-1">
                              <select value={editUltgUpt}
                                onChange={e => { setEditUltgUpt(e.target.value); setEditUltg(''); setEditGis([]) }}
                                className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                                <option value="">— Pilih UPT —</option>
                                {hierarki.upt.map(u => <option key={u} value={u}>{u}</option>)}
                              </select>
                              <select value={editUltg} disabled={!editUltgUpt}
                                onChange={e => { setEditUltg(e.target.value); setEditGis([]) }}
                                className="h-9 rounded-lg border border-pln-border px-2 text-sm bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent">
                                <option value="">— Pilih ULTG —</option>
                                {ultgUnder(editUltgUpt).map(u => {
                                  const val = `${u.upt} - ${u.nama}`
                                  return <option key={val} value={val}>{u.nama}</option>
                                })}
                              </select>
                            </div>
                          </div>
                        )}
                        {editRole === 'admin_gi' && (() => {
                          const ultgNama = editUltg ? (editUltg.split(' - ')[1] ?? '') : ''
                          const giOptions = giUnder(editUltgUpt, ultgNama)
                          if (!editUltgUpt || !editUltg) {
                            return <p className="text-xs text-gray-400 px-1">Pilih UPT &amp; ULTG dulu untuk menampilkan daftar GI.</p>
                          }
                          if (giOptions.length === 0) {
                            return <p className="text-xs text-amber-600 px-1">Belum ada GI pada ULTG ini di Hierarki Data Master.</p>
                          }
                          return (
                            <div className="rounded-xl border border-pln-border bg-pln-surface p-2 max-h-44 overflow-y-auto space-y-1">
                              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-1 pb-1">Pilih GI (bisa lebih dari 1) *</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-0.5">
                                {giOptions.map(l => (
                                  <label key={l} className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-white cursor-pointer text-sm text-gray-700">
                                    <input type="checkbox" className="accent-pln-blue rounded"
                                      checked={editGis.includes(l)}
                                      onChange={e => setEditGis(prev => e.target.checked ? [...prev, l] : prev.filter(g => g !== l))} />
                                    {l}
                                  </label>
                                ))}
                              </div>
                            </div>
                          )
                        })()}
                      </div>
                    </div>

                    <div className="relative">
                      <input type={showEditPw ? 'text' : 'password'}
                        placeholder="Password baru (kosongkan jika tidak diubah)"
                        value={editPassword} onChange={e => setEditPassword(e.target.value)}
                        className={inputCls + ' pr-11'} />
                      <button type="button" onClick={() => setShowEditPw(v => !v)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                        {showEditPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>

                    {u.totp_enabled && (
                      <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-100/60 border border-amber-200 text-xs">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="h-4 w-4 text-emerald-600 flex-shrink-0" />
                          <span className="text-gray-700 font-medium">Autentikasi Dua Langkah (2FA) Aktif</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleReset2fa(u.id)}
                          disabled={resetting2fa}
                          className="px-2.5 py-1 rounded-lg border border-red-300 bg-white text-red-600 hover:bg-red-50 font-semibold text-xs transition-colors flex items-center gap-1 shadow-xs"
                        >
                          {resetting2fa ? <RefreshCw className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                          Reset 2FA
                        </button>
                      </div>
                    )}

                    <div className="border-t border-amber-100 pt-3 space-y-3">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Informasi Profil</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input placeholder="Nama Lengkap" value={editFullName}
                          onChange={e => setEditFullName(e.target.value)} className={inputCls} />
                        <input placeholder="No. HP" value={editNoHp}
                          onChange={e => setEditNoHp(e.target.value)} className={inputCls} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input placeholder="Jabatan" value={editJabatan}
                          onChange={e => setEditJabatan(e.target.value)} className={inputCls} />
                        <input placeholder="No. Induk / NIP" value={editNoInduk}
                          onChange={e => setEditNoInduk(e.target.value)} className={inputCls} />
                      </div>
                    </div>

                    <div className="flex gap-2 justify-end pt-1">
                      <button type="button" onClick={() => { setEditingId(null); setFormError('') }}
                        className="h-9 px-4 rounded-xl border border-pln-border text-sm text-gray-600 hover:bg-pln-surface transition-colors">
                        Batal
                      </button>
                      <button type="button" onClick={handleEdit} disabled={submitting}
                        className="h-9 px-5 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark disabled:opacity-50 flex items-center gap-2 transition-colors">
                        {submitting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        Simpan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <UserImportModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        token={token}
        hierarki={hierarki}
        existingUsers={users}
        onImported={refresh}
      />
    </div>
  )
}
