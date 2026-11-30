import React, { useState, useRef } from 'react'
import {
  Camera, Pencil, X, Save, Loader2,
  Database, Users, Zap, Settings2, ChevronRight, LogOut,
  ShieldCheck, ShieldAlert, KeyRound, Copy, Check, Lock, Smartphone,
  Eye, EyeOff,
} from 'lucide-react'
import type { AuthSession } from '../hooks/useAuth'
import { updateOwnProfile, changeOwnPassword, setup2fa, enable2fa, disable2fa } from '../lib/users-api'
import { Modal } from './ui/Modal'

interface AkunPageProps {
  session: AuthSession
  isAdmin: boolean
  isAdminGi?: boolean
  gwDot: string
  onLogout: () => void
  onPatchSession: (fields: Partial<Pick<AuthSession, 'full_name' | 'jabatan' | 'no_induk' | 'no_hp' | 'avatar' | 'totp_enabled'>>) => void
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

  // 2FA states
  const [show2faSetupModal, setShow2faSetupModal] = useState(false)
  const [show2faDisableModal, setShow2faDisableModal] = useState(false)
  const [setupLoading, setSetupLoading] = useState(false)
  const [setupData, setSetupData] = useState<{ secret: string; qrCode: string; otpauthUri: string } | null>(null)
  const [setupCode, setSetupCode] = useState('')
  const [setupError, setSetupError] = useState('')
  const [setupSubmitting, setSetupSubmitting] = useState(false)
  const [copiedSecret, setCopiedSecret] = useState(false)

  const [disablePassword, setDisablePassword] = useState('')
  const [disableCode, setDisableCode] = useState('')
  const [disableError, setDisableError] = useState('')
  const [disableSubmitting, setDisableSubmitting] = useState(false)

  // Self-service password change states
  const [showChangePwModal, setShowChangePwModal] = useState(false)
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showCurrentPw, setShowCurrentPw] = useState(false)
  const [showNewPw, setShowNewPw] = useState(false)
  const [pwError, setPwError] = useState('')
  const [pwSuccess, setPwSuccess] = useState('')
  const [pwSubmitting, setPwSubmitting] = useState(false)

  const openChangePwModal = () => {
    setCurrentPw('')
    setNewPw('')
    setConfirmPw('')
    setShowCurrentPw(false)
    setShowNewPw(false)
    setPwError('')
    setShowChangePwModal(true)
  }

  const handleConfirmChangePw = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!currentPw || !newPw || !confirmPw) {
      setPwError('Semua kolom password wajib diisi')
      return
    }
    if (newPw.length < 6) {
      setPwError('Password baru minimal 6 karakter')
      return
    }
    if (newPw !== confirmPw) {
      setPwError('Konfirmasi password baru tidak sama')
      return
    }
    if (currentPw === newPw) {
      setPwError('Password baru harus berbeda dengan password saat ini')
      return
    }
    setPwSubmitting(true)
    setPwError('')
    const res = await changeOwnPassword(session.token, {
      currentPassword: currentPw,
      newPassword: newPw,
    })
    setPwSubmitting(false)
    if (res.ok) {
      setShowChangePwModal(false)
      setCurrentPw('')
      setNewPw('')
      setConfirmPw('')
      setPwSuccess('Password akun berhasil diubah. Gunakan password baru pada login berikutnya.')
    } else {
      setPwError(res.error ?? 'Gagal mengubah password')
    }
  }

  const handleStartSetup2fa = async () => {
    setSetupLoading(true)
    setSetupError('')
    setSetupCode('')
    setCopiedSecret(false)
    setShow2faSetupModal(true)
    const res = await setup2fa(session.token)
    setSetupLoading(false)
    if ('error' in res) {
      setSetupError(res.error)
    } else {
      setSetupData(res)
    }
  }

  const handleConfirmEnable2fa = async () => {
    if (!setupData || setupCode.trim().length !== 6) return
    setSetupSubmitting(true)
    setSetupError('')
    const res = await enable2fa(session.token, setupData.secret, setupCode.trim())
    setSetupSubmitting(false)
    if (res.ok) {
      onPatchSession({ totp_enabled: true })
      setShow2faSetupModal(false)
      setSetupData(null)
    } else {
      setSetupError(res.error ?? 'Gagal mengaktifkan 2FA')
    }
  }

  const handleConfirmDisable2fa = async () => {
    if (!disablePassword && !disableCode) {
      setDisableError('Masukkan password atau kode 6 digit untuk konfirmasi')
      return
    }
    setDisableSubmitting(true)
    setDisableError('')
    const res = await disable2fa(session.token, {
      password: disablePassword.trim() || undefined,
      code: disableCode.trim() || undefined,
    })
    setDisableSubmitting(false)
    if (res.ok) {
      onPatchSession({ totp_enabled: false })
      setShow2faDisableModal(false)
      setDisablePassword('')
      setDisableCode('')
    } else {
      setDisableError(res.error ?? 'Gagal menonaktifkan 2FA')
    }
  }

  const copySecretToClipboard = () => {
    if (!setupData?.secret) return
    navigator.clipboard.writeText(setupData.secret)
    setCopiedSecret(true)
    setTimeout(() => setCopiedSecret(false), 2000)
  }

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
      const payload: Parameters<typeof updateOwnProfile>[1] = {
        full_name: form.full_name.trim(),
        no_induk:  form.no_induk.trim(),
        no_hp:     form.no_hp.trim(),
      }
      if (avatarPreview) payload.avatar = avatarPreview

      const result = await updateOwnProfile(session.token, payload)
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
            isAdmin
              ? 'bg-pln-yellow text-pln-navy'
              : isAdminGi
                ? 'bg-amber-400 text-white'
                : session.role === 'admin_pdkb'
                  ? 'bg-sky-400 text-white'
                  : 'bg-white/20 text-white',
          ].join(' ')}>
            {isAdmin
              ? 'Superadmin'
              : isAdminGi
                ? `Admin GI · ${session.gi ? session.gi.split(',').map((s: string) => s.trim()).filter(Boolean).join(' · ') : '—'}`
                : session.role === 'admin_pdkb'
                  ? `Admin PDKB · ${session.ultg ? session.ultg.split(',')[0].split(' - ')[0].trim() : '—'}`
                  : 'Admin ULTG'}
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

      {/* Security: Password & 2FA Card */}
      <div className="bg-white rounded-2xl border border-pln-border shadow-card overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-pln-border">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-pln-blue" />
            <span className="text-xs font-semibold text-gray-700">Keamanan Akun (Password &amp; 2FA)</span>
          </div>
          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
            session.totp_enabled
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200'
          }`}>
            {session.totp_enabled ? (
              <><ShieldCheck className="h-3 w-3 text-emerald-600" /> 2FA Aktif</>
            ) : (
              <><ShieldAlert className="h-3 w-3 text-amber-500" /> 2FA Belum Aktif</>
            )}
          </span>
        </div>

        <div className="p-4 space-y-3">
          {pwSuccess && (
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
              <Check className="h-4 w-4 flex-shrink-0 text-emerald-600" />
              <span>{pwSuccess}</span>
            </div>
          )}

          {!session.totp_enabled && (
            <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-800 text-[11px] leading-relaxed">
              <strong>Rekomendasi Keamanan:</strong> Jika Anda masih memakai password awal/standar dari admin, segera ganti password akun Anda dan aktifkan Verifikasi 2 Langkah (2FA).
            </div>
          )}

          {/* Password action row */}
          <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-gray-800">Password Login</p>
              <p className="text-[11px] text-gray-500 mt-0.5">Ubah password akun Anda secara berkala</p>
            </div>
            <button
              type="button"
              onClick={openChangePwModal}
              className="flex-shrink-0 h-8 px-3 rounded-lg border border-pln-border bg-white text-pln-blue hover:bg-pln-blue-50 text-xs font-semibold transition-colors flex items-center gap-1.5"
            >
              <Lock className="h-3 w-3" /> Ganti Password
            </button>
          </div>

          <p className="text-xs text-gray-600 leading-relaxed pt-1">
            {session.totp_enabled
              ? 'Akun Anda terlindungi dengan kode 6-digit dari aplikasi Authenticator (Google atau Microsoft Authenticator) saat masuk.'
              : 'Tingkatkan keamanan akun Anda dengan verifikasi dua langkah menggunakan aplikasi Google Authenticator atau Microsoft Authenticator di HP.'}
          </p>

          <div>
            {session.totp_enabled ? (
              <button
                type="button"
                onClick={() => {
                  setDisablePassword('')
                  setDisableCode('')
                  setDisableError('')
                  setShow2faDisableModal(true)
                }}
                className="w-full h-9 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
              >
                <Lock className="h-3.5 w-3.5" /> Nonaktifkan 2FA
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartSetup2fa}
                className="w-full h-9 rounded-xl bg-pln-blue hover:bg-pln-blue-dark text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 shadow-blue"
              >
                <Smartphone className="h-3.5 w-3.5" /> Aktifkan 2FA (TOTP)
              </button>
            )}
          </div>
        </div>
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

      {/* Modal Setup 2FA */}
      <Modal
        open={show2faSetupModal}
        onClose={() => setShow2faSetupModal(false)}
        title="Aktivasi 2FA (Google Authenticator)"
      >
        <div className="space-y-4 text-sm text-gray-700">
          {setupLoading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-gray-400">
              <Loader2 className="h-8 w-8 animate-spin text-pln-blue" />
              <p className="text-xs">Menyiapkan konfigurasi 2FA...</p>
            </div>
          ) : setupError && !setupData ? (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
              {setupError}
            </div>
          ) : setupData ? (
            <>
              {setupError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
                  {setupError}
                </div>
              )}

              {/* Step 1 */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                  <span className="h-5 w-5 rounded-full bg-pln-blue text-white inline-flex items-center justify-center text-[11px]">1</span>
                  Pindai QR Code dengan Aplikasi Authenticator
                </p>
                <p className="text-xs text-gray-500 leading-relaxed">
                  Buka <strong>Google Authenticator</strong>, <strong>Microsoft Authenticator</strong>, atau aplikasi TOTP pilihan Anda di smartphone, lalu pilih <em>Pindai QR Code</em>.
                </p>

                <div className="flex justify-center p-3 bg-slate-50 rounded-2xl border border-slate-200">
                  <img
                    src={setupData.qrCode}
                    alt="QR Code TOTP"
                    className="w-48 h-48 rounded-xl bg-white p-2 shadow-sm border border-gray-100"
                  />
                </div>

                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 space-y-1">
                  <p className="text-[11px] text-gray-500">Atau masukkan Kunci Rahasia secara manual:</p>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-pln-navy tracking-wider select-all break-all">
                      {setupData.secret}
                    </span>
                    <button
                      type="button"
                      onClick={copySecretToClipboard}
                      className="flex-shrink-0 h-7 px-2.5 rounded-lg border border-pln-border bg-white text-gray-600 hover:text-pln-blue text-xs font-semibold flex items-center gap-1 transition-colors"
                    >
                      {copiedSecret ? <><Check className="h-3 w-3 text-emerald-600" /> Tersalin</> : <><Copy className="h-3 w-3" /> Salin</>}
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 2 */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <p className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                  <span className="h-5 w-5 rounded-full bg-pln-blue text-white inline-flex items-center justify-center text-[11px]">2</span>
                  Masukkan Kode 6-Digit dari Aplikasi
                </p>
                <p className="text-xs text-gray-500">
                  Ketik 6 digit angka yang muncul di aplikasi Authenticator untuk memverifikasi:
                </p>

                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="000000"
                  value={setupCode}
                  onChange={e => setSetupCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  className="w-full h-11 text-center font-mono text-xl tracking-[0.25em] font-bold rounded-xl border border-pln-border bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                />

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShow2faSetupModal(false)}
                    disabled={setupSubmitting}
                    className="flex-1 h-10 rounded-xl border border-pln-border text-xs font-semibold text-gray-600 hover:bg-slate-50 transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmEnable2fa}
                    disabled={setupSubmitting || setupCode.trim().length !== 6}
                    className="flex-1 h-10 rounded-xl bg-pln-blue hover:bg-pln-blue-dark text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-blue"
                  >
                    {setupSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <><ShieldCheck className="h-4 w-4" /> Verifikasi &amp; Aktifkan</>}
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </Modal>

      {/* Modal Disable 2FA */}
      <Modal
        open={show2faDisableModal}
        onClose={() => setShow2faDisableModal(false)}
        title="Nonaktifkan 2FA"
      >
        <div className="space-y-4 text-sm text-gray-700">
          <p className="text-xs text-gray-600 leading-relaxed">
            Untuk menonaktifkan 2FA, masukkan <strong>Password akun</strong> atau <strong>Kode 6-digit saat ini</strong> dari aplikasi Authenticator sebagai konfirmasi keamanan:
          </p>

          {disableError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
              {disableError}
            </div>
          )}

          <div>
            <label className="field-label">Password Akun</label>
            <input
              type="password"
              placeholder="Masukkan password Anda"
              value={disablePassword}
              onChange={e => setDisablePassword(e.target.value)}
              className="field-input"
            />
          </div>

          <div className="text-center text-xs text-gray-400 font-semibold">— ATAU —</div>

          <div>
            <label className="field-label">Kode 6-Digit Authenticator</label>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              placeholder="Contoh: 123456"
              value={disableCode}
              onChange={e => setDisableCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
              className="field-input font-mono text-center tracking-widest"
            />
          </div>

          <div className="flex gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShow2faDisableModal(false)}
              disabled={disableSubmitting}
              className="flex-1 h-10 rounded-xl border border-pln-border text-xs font-semibold text-gray-600 hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleConfirmDisable2fa}
              disabled={disableSubmitting || (!disablePassword && !disableCode)}
              className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-sm"
            >
              {disableSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Lock className="h-4 w-4" /> Konfirmasi Nonaktifkan</>}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Ganti Password */}
      <Modal
        open={showChangePwModal}
        onClose={() => !pwSubmitting && setShowChangePwModal(false)}
        title="Ganti Password Akun"
      >
        <form onSubmit={handleConfirmChangePw} className="space-y-4 text-sm text-gray-700">
          <p className="text-xs text-gray-600 leading-relaxed">
            Masukkan password saat ini lalu buat password baru (minimal 6 karakter). Untuk keamanan, sesi login di perangkat lain akan otomatis keluar setelah password diganti.
          </p>

          {pwError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
              {pwError}
            </div>
          )}

          <div>
            <label className="field-label">Password Saat Ini *</label>
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Masukkan password saat ini"
                value={currentPw}
                onChange={e => { setCurrentPw(e.target.value); setPwError('') }}
                className="field-input pr-10"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowCurrentPw(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="field-label">Password Baru *</label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Minimal 6 karakter"
                value={newPw}
                onChange={e => { setNewPw(e.target.value); setPwError('') }}
                className="field-input pr-10"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowNewPw(s => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="field-label">Konfirmasi Password Baru *</label>
            <input
              type={showNewPw ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Ulangi password baru"
              value={confirmPw}
              onChange={e => { setConfirmPw(e.target.value); setPwError('') }}
              className="field-input"
            />
          </div>

          <div className="flex gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setShowChangePwModal(false)}
              disabled={pwSubmitting}
              className="flex-1 h-10 rounded-xl border border-pln-border text-xs font-semibold text-gray-600 hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={pwSubmitting || !currentPw || !newPw || !confirmPw}
              className="flex-1 h-10 rounded-xl bg-pln-blue hover:bg-pln-blue-dark text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 shadow-blue"
            >
              {pwSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Save className="h-4 w-4" /> Simpan Password</>}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
