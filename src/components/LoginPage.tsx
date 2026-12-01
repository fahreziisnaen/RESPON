import React, { useState, useEffect } from 'react'
import { Eye, EyeOff, LogIn, AlertCircle, Clock, ShieldAlert, ShieldCheck, ArrowLeft, KeyRound } from 'lucide-react'
import { Button } from './ui/Button'

interface LoginPageProps {
  error: string
  loading: boolean
  onLogin: (username: string, password: string, remember: boolean) => Promise<boolean | { require2fa: true; tempToken: string; username: string }>
  onLogin2fa?: (tempToken: string, code: string, remember: boolean) => Promise<boolean>
  onClearError: () => void
}

export const LoginPage: React.FC<LoginPageProps> = ({ error, loading, onLogin, onLogin2fa, onClearError }) => {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [lockUntil, setLockUntil] = useState(0)
  const [remaining, setRemaining] = useState(0)

  // 2FA state
  const [twoFaPending, setTwoFaPending] = useState<{ tempToken: string; username: string } | null>(null)
  const [totpCode, setTotpCode] = useState('')

  useEffect(() => {
    if (lockUntil <= Date.now()) return
    const interval = setInterval(() => {
      const left = Math.ceil((lockUntil - Date.now()) / 1000)
      if (left <= 0) { setLockUntil(0); setRemaining(0); clearInterval(interval) }
      else setRemaining(left)
    }, 500)
    return () => clearInterval(interval)
  }, [lockUntil])

  const isLocked = lockUntil > Date.now()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLocked || loading) return

    if (twoFaPending) {
      if (!totpCode.trim() || !onLogin2fa) return
      const ok = await onLogin2fa(twoFaPending.tempToken, totpCode.trim(), remember)
      if (!ok) {
        const next = attempts + 1
        setAttempts(next)
        if (next >= 5) { setLockUntil(Date.now() + 30_000); setAttempts(0) }
      } else {
        setAttempts(0)
      }
      return
    }

    if (!username.trim() || !password) return
    const res = await onLogin(username.trim(), password, remember)
    if (!res) {
      const next = attempts + 1
      setAttempts(next)
      if (next >= 5) { setLockUntil(Date.now() + 30_000); setAttempts(0) }
    } else if (typeof res === 'object' && res.require2fa) {
      setTwoFaPending({ tempToken: res.tempToken, username: res.username })
      setTotpCode('')
      setAttempts(0)
      onClearError()
    } else {
      setAttempts(0)
    }
  }

  const cancel2fa = () => {
    setTwoFaPending(null)
    setTotpCode('')
    onClearError()
  }

  return (
    <div className="min-h-screen flex">

      {/* ── Left panel ───────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-2/5 xl:w-1/2 bg-navy-gradient flex-col justify-between p-10 relative overflow-hidden">
        {/* Subtle dot grid */}
        <div className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
        {/* Yellow left accent bar */}
        <div className="absolute top-0 left-0 w-1 h-full bg-pln-yellow" />
        {/* Glow orb */}
        <div className="absolute -bottom-32 -right-32 h-80 w-80 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(0,91,172,0.35) 0%, transparent 65%)' }} />
        <div className="absolute top-24 -right-16 h-48 w-48 rounded-full pointer-events-none opacity-30"
          style={{ background: 'radial-gradient(circle, rgba(247,198,0,0.2) 0%, transparent 70%)' }} />

        {/* Brand */}
        <div className="relative">
          {/* Logo mark */}
          <div className="flex items-center gap-3 mb-12">
            <div className="h-12 w-12 rounded-xl bg-white flex items-center justify-center flex-shrink-0 shadow-card overflow-hidden ring-2 ring-white/30 ring-offset-2 ring-offset-transparent">
              <img src="/RESPON.png" className="h-full w-full object-cover" alt="logo" />
            </div>
            <p className="text-white font-extrabold text-2xl leading-none tracking-widest">RESPON</p>
          </div>

          <h1 className="text-white text-4xl font-extrabold leading-tight tracking-tight">
            REKAP EVALUASI<br />
            <span className="text-pln-yellow">SISTEM &amp;</span><br />
            <span className="text-white/80 text-3xl">PELAPORAN OPERASIONAL</span>
          </h1>
          <p className="text-white/50 text-sm mt-5 leading-relaxed max-w-sm">
            Terintegrasi untuk Operasi yang Andal — Platform terpadu pelaporan operasional UPT, ULTG, Gardu Induk, dan PDKB.
          </p>
        </div>

        {/* Feature list */}
        <div className="relative space-y-2.5">
          {[
            'Deklarasi & Laporan Gangguan ULTG Terstruktur',
            'Jurnal Manuver, Gangguan & Beban Gardu Induk',
            'Laporan Progress, Temuan Anomali & Briefing PDKB',
            'Generate Flyer Progress, Laporan PDF & Aliran Daya SLD',
            'Trending Aktivitas, Beban GI & Integrasi WA Gateway',
            'Riwayat Laporan Terpadu & Keamanan 2FA Authenticator',
          ].map(f => (
            <div key={f} className="flex items-center gap-3 text-white/65 text-sm">
              <div className="h-1.5 w-1.5 rounded-full bg-pln-yellow flex-shrink-0" />
              {f}
            </div>
          ))}
          <div className="pt-4 space-y-1">
            <p className="text-white/40 text-[11px] font-semibold tracking-wider uppercase">
              Role Akses: Superadmin · Admin ULTG · Admin GI · Admin PDKB
            </p>
            <p className="text-white/25 text-[11px] uppercase tracking-widest">
              Akses Terbatas — Personil PLN Authorized
            </p>
          </div>
        </div>
      </div>

      {/* ── Right panel: login form ───────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center px-5 py-10 bg-pln-surface">
        <div className="w-full max-w-sm animate-slide-up">

          {/* Mobile brand */}
          <div className="lg:hidden text-center mb-8">
            <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl bg-white mb-4 shadow-card-md overflow-hidden ring-2 ring-pln-blue/25 ring-offset-2 ring-offset-pln-surface">
              <img src="/RESPON.png" className="h-full w-full object-cover" alt="logo" />
            </div>
            <p className="text-pln-navy font-extrabold text-xl leading-none tracking-wide">RESPON</p>
            <p className="text-pln-blue font-bold text-xs leading-snug mt-1 tracking-wider uppercase">Rekap Evaluasi Sistem &amp; Pelaporan Operasional</p>
          </div>

          {/* Form card */}
          <div className="bg-white rounded-2xl border border-pln-border shadow-card-md overflow-hidden">
            {/* Top accent — yellow then blue, matching brand */}
            <div className="h-1 bg-gradient-to-r from-pln-yellow via-pln-blue to-pln-blue-light" />

            <form onSubmit={handleSubmit} className="px-6 py-7 space-y-5">
              {twoFaPending ? (
                <>
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-pln-blue-50 text-pln-blue flex items-center justify-center flex-shrink-0">
                      <ShieldCheck className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-gray-900 font-bold text-lg">Verifikasi 2FA</h2>
                      <p className="text-gray-400 text-xs">Masukkan kode 6-digit dari Authenticator</p>
                    </div>
                  </div>

                  {/* Error / Locked */}
                  {(error || isLocked) && (
                    <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-3.5 py-3 animate-scale-in">
                      {isLocked
                        ? <ShieldAlert className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                        : <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />}
                      <p className="text-sm text-red-700 leading-snug">
                        {isLocked
                          ? `Terlalu banyak percobaan. Coba lagi dalam ${remaining} detik.`
                          : error}
                      </p>
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs text-gray-600 space-y-1">
                    <p className="font-semibold text-gray-800">Akun: <span className="text-pln-blue font-mono">{twoFaPending.username}</span></p>
                    <p className="text-[11px] text-gray-500">Buka aplikasi Google Authenticator atau Microsoft Authenticator di HP Anda untuk melihat kode 6-digit.</p>
                  </div>

                  <div>
                    <label className="field-label text-center block mb-2">Kode Verifikasi (TOTP)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={6}
                      autoFocus
                      autoComplete="one-time-code"
                      placeholder="000000"
                      value={totpCode}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9]/g, '').slice(0, 6)
                        setTotpCode(val)
                        onClearError()
                      }}
                      disabled={isLocked || loading}
                      className="w-full h-12 text-center font-mono text-2xl tracking-[0.3em] font-bold rounded-xl border border-pln-border bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue/30 focus:border-pln-blue transition-colors"
                    />
                  </div>

                  {/* Submit & Back */}
                  <div className="space-y-2 pt-1">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      fullWidth
                      loading={loading}
                      disabled={isLocked || totpCode.trim().length !== 6}
                      icon={!loading ? <KeyRound className="h-4 w-4" /> : undefined}
                    >
                      {loading ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
                    </Button>

                    <button
                      type="button"
                      onClick={cancel2fa}
                      disabled={loading}
                      className="w-full h-10 rounded-xl border border-pln-border text-xs font-semibold text-gray-600 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Login
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h2 className="text-gray-900 font-bold text-lg">Masuk ke Sistem</h2>
                    <p className="text-gray-400 text-xs mt-0.5">Gunakan akun yang telah diberikan admin</p>
                  </div>

                  {/* Error / Locked */}
                  {(error || isLocked) && (
                    <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-3.5 py-3 animate-scale-in">
                      {isLocked
                        ? <ShieldAlert className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                        : <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />}
                      <p className="text-sm text-red-700 leading-snug">
                        {isLocked
                          ? `Terlalu banyak percobaan. Coba lagi dalam ${remaining} detik.`
                          : error}
                      </p>
                    </div>
                  )}

                  {/* Username */}
                  <div>
                    <label className="field-label">Username</label>
                    <input type="text" autoComplete="username" placeholder="Masukkan username"
                      value={username}
                      onChange={e => { setUsername(e.target.value); onClearError() }}
                      disabled={isLocked || loading}
                      className="field-input" />
                  </div>

                  {/* Password */}
                  <div>
                    <label className="field-label">Password</label>
                    <div className="relative">
                      <input type={showPass ? 'text' : 'password'} autoComplete="current-password"
                        placeholder="••••••••"
                        value={password}
                        onChange={e => { setPassword(e.target.value); onClearError() }}
                        disabled={isLocked || loading}
                        className="field-input pr-11" />
                      <button type="button" tabIndex={-1} onClick={() => setShowPass(s => !s)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
                        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Remember */}
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <div className="relative flex-shrink-0">
                      <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="sr-only peer" />
                      <div className="h-4 w-4 rounded border-2 border-pln-border peer-checked:bg-pln-blue peer-checked:border-pln-blue transition-colors flex items-center justify-center">
                        {remember && (
                          <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 12 10" fill="none">
                            <path d="M1 5l3.5 4L11 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                    </div>
                    <span className="text-sm text-gray-600">Ingat saya <span className="text-gray-400">(30 hari)</span></span>
                  </label>

                  {/* Submit */}
                  <Button type="submit" variant="primary" size="lg" fullWidth
                    loading={loading}
                    disabled={isLocked || !username.trim() || !password}
                    icon={!loading ? <LogIn className="h-4 w-4" /> : undefined}>
                    {loading ? 'Memverifikasi...' : 'Masuk'}
                  </Button>
                </>
              )}

              {/* Attempt warning */}
              {attempts > 0 && attempts < 5 && !isLocked && (
                <div className="flex items-center justify-center gap-1.5 text-xs text-amber-600 animate-fade-in">
                  <Clock className="h-3 w-3" />
                  {5 - attempts} percobaan tersisa
                </div>
              )}
            </form>
          </div>

          <div className="mt-4 px-4 py-3 rounded-xl bg-blue-50/70 border border-pln-blue/15 text-[11px] text-gray-600 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-pln-blue flex-shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Menggunakan password awal dari admin? Setelah login, segera ubah password dan aktifkan <strong>2FA Authenticator</strong> di menu <strong>Akun Saya</strong>.
            </p>
          </div>

          <p className="text-center text-gray-400 text-xs mt-5 uppercase tracking-widest">
            RESPON &mdash; Akses Terbatas
          </p>
        </div>
      </div>
    </div>
  )
}
