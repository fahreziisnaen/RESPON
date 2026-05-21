import React, { useState, useRef } from 'react'
import {
  Camera, Pencil, X, Save, Loader2,
  Database, Users, Zap, Settings2, ChevronRight, LogOut,
} from 'lucide-react'
import type { AuthSession } from '../hooks/useAuth'
import { updateUser } from '../lib/users-api'

interface AkunPageProps {
  session: AuthSession
  isAdmin: boolean
  isAdminGi?: boolean
  gwDot: string
  onLogout: () => void
  onPatchSession: (fields: Partial<Pick<AuthSession, 'full_name' | 'jabatan' | 'no_induk' | 'no_hp' | 'avatar'>>) => void
  onOpenDm: () => void
  onOpenUserMgmt: () => void
  onOpenManuverTemplate: () => void
  onOpenGwSettings: () => void
}

function resizeImage(file: File, maxSize = 200): Promise<string> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      const ratio = Math.min(maxSize / img.width, maxSize / img.height)
      canvas.width = Math.round(img.width * ratio)
      canvas.height = Math.round(img.height * ratio)
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
      resolve(canvas.toDataURL('image/jpeg', 0.8))
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(file)
  })
}

export const AkunPage: React.FC<AkunPageProps> = ({
  session, isAdmin, isAdminGi = false, gwDot,
  onLogout, onPatchSession,
  onOpenDm, onOpenUserMgmt, onOpenManuverTemplate, onOpenGwSettings,
}) => {
  const [editing, setEditing]           = useState(false)
  const [form, setForm]                 = useState({ full_name: '', no_induk: '', no_hp: '' })
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [saving, setSaving]             = useState(false)
  const [saveError, setSaveError]       = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const nameStr  = session.full_name?.trim() || session.username || ''
  const initials = nameStr.includes(' ')
    ? nameStr.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
    : nameStr.slice(0, 2).toUpperCase()

  const displayAvatar = avatarPreview ?? session.avatar

  const startEdit = () => {
    setForm({ full_name: session.full_name || '', no_induk: session.no_induk || '', no_hp: session.no_hp || '' })
    setAvatarPreview(null)
    setSaveError('')
    setEditing(true)
  }

  const cancelEdit = () => {
    setEditing(false)
    setAvatarPreview(null)
    setSaveError('')
  }

  const handleAvatarPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    const resized = await resizeImage(file)
    setAvatarPreview(resized)
  }

  const handleSave = async () => {
    setSaving(true)
    setSaveError('')
    try {
      const payload: Parameters<typeof updateUser>[2] = {
        full_name: form.full_name.trim(),
        no_induk:  form.no_induk.trim(),
        no_hp:     form.no_hp.trim(),
      }
      if (avatarPreview) payload.avatar = avatarPreview

      const result = await updateUser(session.token, session.userId, payload)
      if ('error' in result) {
        setSaveError((result as { error: string }).error)
        return
      }
      onPatchSession({
        full_name: result.full_name,
        no_induk:  result.no_induk,
        no_hp:     result.no_hp,
        ...(avatarPreview ? { avatar: avatarPreview } : {}),
      })
      setEditing(false)
      setAvatarPreview(null)
    } catch {
      setSaveError('Gagal menyimpan. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-lg mx-auto space-y-4">

      {/* Profile card */}
      <div className="bg-white rounded-2xl border border-pln-border shadow-card overflow-hidden">

        {/* Blue header — avatar + name */}
        <div className="bg-pln-blue px-4 pt-8 pb-6 flex flex-col items-center">
          {/* Avatar */}
          <div className="relative mb-3">
            <div className="h-20 w-20 rounded-2xl bg-white flex items-center justify-center overflow-hidden shadow-card-md">
              {displayAvatar
                ? <img src={displayAvatar} alt="" className="h-full w-full object-cover" />
                : <span className="text-pln-navy font-extrabold text-2xl uppercase">{initials}</span>}
            </div>
            {editing && (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-full bg-pln-yellow shadow-yellow flex items-center justify-center border-2 border-white"
              >
                <Camera className="h-3.5 w-3.5 text-pln-navy" />
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarPick} />
          </div>

          <p className="text-white font-extrabold text-lg text-center leading-tight">
            {session.full_name || session.username}
          </p>
          {session.jabatan && <p className="text-white/60 text-sm mt-0.5">{session.jabatan}</p>}
          <span className={[
            'mt-2 px-3 py-1 rounded-full text-xs font-bold',
            isAdmin ? 'bg-pln-yellow text-pln-navy' : isAdminGi ? 'bg-amber-400 text-white' : 'bg-white/20 text-white',
          ].join(' ')}>
            {isAdmin ? 'Superadmin' : isAdminGi ? `Admin GI · ${session.gi ? session.gi.split(',').map((s: string) => s.trim()).filter(Boolean).join(' · ') : '—'}` : 'Admin ULTG'}
          </span>
        </div>

        {/* Form / Info section */}
        {editing ? (
          <div className="px-4 py-4 space-y-3">
            {saveError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{saveError}</p>
            )}

            <div>
              <label className="field-label">Nama Lengkap</label>
              <input
                className="field-input"
                placeholder="Nama lengkap"
                value={form.full_name}
                onChange={e => setForm(p => ({ ...p, full_name: e.target.value }))}
              />
            </div>
            <div>
              <label className="field-label">NIP / No. Induk</label>
              <input
                className="field-input font-mono"
                placeholder="Contoh: 8817xxxxx"
                value={form.no_induk}
                onChange={e => setForm(p => ({ ...p, no_induk: e.target.value }))}
              />
            </div>
            <div>
              <label className="field-label">Nomor HP</label>
              <input
                className="field-input font-mono"
                placeholder="Contoh: 08123456789"
                value={form.no_hp}
                onChange={e => setForm(p => ({ ...p, no_hp: e.target.value }))}
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={cancelEdit}
                disabled={saving}
                className="flex-1 h-10 rounded-xl border border-pln-border text-sm font-semibold text-gray-600 hover:bg-pln-surface transition-colors flex items-center justify-center gap-1.5"
              >
                <X className="h-3.5 w-3.5" /> Batal
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="flex-1 h-10 rounded-xl bg-pln-blue text-white text-sm font-semibold hover:bg-pln-blue-dark transition-colors flex items-center justify-center gap-1.5"
              >
                {saving
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <><Save className="h-3.5 w-3.5" /> Simpan</>}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="divide-y divide-pln-border">
              {[
                { label: 'Username',        value: session.username },
                { label: 'Nama Lengkap',    value: session.full_name || '—' },
                { label: 'NIP / No. Induk', value: session.no_induk  || '—' },
                { label: 'No. HP',          value: session.no_hp     || '—' },
                ...(isAdminGi ? [{ label: 'GI Assigned', value: session.gi ? session.gi.split(',').map((s: string) => s.trim()).filter(Boolean).join(', ') : '—' }] : []),
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between px-4 py-3.5">
                  <p className="text-xs text-gray-400">{row.label}</p>
                  <p className="text-sm font-medium text-gray-800">{row.value}</p>
                </div>
              ))}
            </div>
            <div className="px-4 py-3 border-t border-pln-border">
              <button
                type="button"
                onClick={startEdit}
                className="w-full h-9 rounded-xl border border-pln-border text-xs font-semibold text-pln-blue hover:bg-pln-blue-50 transition-colors flex items-center justify-center gap-1.5"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Profil
              </button>
            </div>
          </>
        )}
      </div>

      {/* Admin shortcuts */}
      {isAdmin && (
        <div className="bg-white rounded-2xl border border-pln-border shadow-card overflow-hidden">
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest px-4 py-3 border-b border-pln-border">
            Administrasi
          </p>
          {[
            { label: 'Data Master',      icon: Database,  onClick: onOpenDm,             dot: undefined },
            { label: 'Template Manuver', icon: Zap,       onClick: onOpenManuverTemplate, dot: undefined },
            { label: 'WA Gateway',       icon: Settings2, onClick: onOpenGwSettings,      dot: gwDot     },
            { label: 'Manajemen User',   icon: Users,     onClick: onOpenUserMgmt,        dot: undefined },
          ].map(item => (
            <button key={item.label} type="button" onClick={item.onClick}
              className="w-full flex items-center gap-3 px-4 py-3.5 border-b border-pln-border last:border-0 hover:bg-pln-surface transition-colors">
              <item.icon className="h-4 w-4 text-pln-blue flex-shrink-0" />
              <span className="flex-1 text-sm text-gray-700 text-left">{item.label}</span>
              {item.dot && <span className={['h-2 w-2 rounded-full flex-shrink-0 mr-1', item.dot].join(' ')} />}
              <ChevronRight className="h-4 w-4 text-gray-300 flex-shrink-0" />
            </button>
          ))}
        </div>
      )}

      {/* Logout */}
      <button type="button" onClick={onLogout}
        className="w-full h-12 bg-white rounded-2xl border border-red-200 text-red-600 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-red-50 active:bg-red-50 transition-colors shadow-card">
        <LogOut className="h-4 w-4" />
        Keluar dari Sistem
      </button>
    </div>
  )
}
