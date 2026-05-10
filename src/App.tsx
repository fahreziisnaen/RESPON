import { useState, useCallback } from 'react'
import {
  AlertTriangle, FileText, Database, Settings2, LogOut,
  History, Users, Zap, ArrowLeft, ChevronRight, Menu,
} from 'lucide-react'
import { DeklarasiForm } from './components/DeklarasiForm'
import { LaporanForm } from './components/LaporanForm'
import { RiwayatGangguan } from './components/RiwayatGangguan'
import { ManuverForm } from './components/ManuverForm'
import { ManuverTemplateModal } from './components/ManuverTemplateModal'
import { DataMasterModal } from './components/DataMasterModal'
import { GatewaySettingsModal } from './components/GatewaySettingsModal'
import { UserManagementModal } from './components/UserManagementModal'
import { RecipientSelector } from './components/RecipientSelector'
import { LoginPage } from './components/LoginPage'
import { usePhillipGateway } from './hooks/usePhillipGateway'
import { useAuth } from './hooks/useAuth'
import { useSettings } from './hooks/useSettings'
import type { GatewayRecipient, SendOutcome, DeklarasiFormData } from './types'

type PageType = 'dashboard' | 'deklarasi' | 'laporan' | 'manuver' | 'riwayat'

const MAIN_CARDS = [
  {
    id: 'deklarasi' as PageType,
    title: 'Deklarasi Gangguan',
    subtitle: 'Generate pesan WA deklarasi',
    icon: AlertTriangle,
    bg: 'bg-orange-100',
    iconColor: 'text-orange-500',
    ring: 'ring-orange-200',
  },
  {
    id: 'laporan' as PageType,
    title: 'Laporan Gangguan',
    subtitle: 'Generate laporan lengkap',
    icon: FileText,
    bg: 'bg-blue-100',
    iconColor: 'text-pln-blue',
    ring: 'ring-blue-200',
  },
  {
    id: 'manuver' as PageType,
    title: 'Jurnal Manuver',
    subtitle: 'Pembebasan / penormalan',
    icon: Zap,
    bg: 'bg-yellow-100',
    iconColor: 'text-yellow-500',
    ring: 'ring-yellow-200',
  },
  {
    id: 'riwayat' as PageType,
    title: 'Riwayat Gangguan',
    subtitle: 'Lihat & kelola riwayat',
    icon: History,
    bg: 'bg-purple-100',
    iconColor: 'text-purple-500',
    ring: 'ring-purple-200',
  },
]

const PAGE_META: Record<Exclude<PageType, 'dashboard'>, { title: string; icon: React.ElementType; color: string }> = {
  deklarasi: { title: 'Deklarasi Gangguan', icon: AlertTriangle, color: 'text-orange-500' },
  laporan:   { title: 'Laporan Gangguan',   icon: FileText,      color: 'text-pln-blue' },
  manuver:   { title: 'Jurnal Manuver',      icon: Zap,           color: 'text-yellow-500' },
  riwayat:   { title: 'Riwayat Gangguan',   icon: History,       color: 'text-purple-500' },
}

export default function App() {
  const { isAuthenticated, isAdmin, session, error: authError, loading: authLoading, login, logout, setError: setAuthError } = useAuth()
  const { gatewayConfig, recipients, dataMaster, updateGatewayConfig, updateRecipients, updateDataMaster } = useSettings()

  const [currentPage, setCurrentPage] = useState<PageType>('dashboard')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingData, setEditingData] = useState<DeklarasiFormData | null>(null)

  const [dmOpen, setDmOpen] = useState(false)
  const [gwSettingsOpen, setGwSettingsOpen] = useState(false)
  const [userMgmtOpen, setUserMgmtOpen] = useState(false)
  const [manuverTemplateOpen, setManuverTemplateOpen] = useState(false)
  const [recipientOpen, setRecipientOpen] = useState(false)
  const [adminMenuOpen, setAdminMenuOpen] = useState(false)
  const [profileMenuOpen, setProfileMenuOpen] = useState(false)
  const [pendingMessage, setPendingMessage] = useState('')

  const {
    config, gatewayOnline, checking, isConfigured,
    updateConfig, updateRecipients: updateGwRecipients, sendBulk,
  } = usePhillipGateway(gatewayConfig, recipients, updateGatewayConfig, updateRecipients)

  const navigate = useCallback((page: PageType) => {
    setCurrentPage(page)
    setAdminMenuOpen(false)
    setProfileMenuOpen(false)
    window.scrollTo({ top: 0 })
  }, [])

  const goBack = useCallback(() => {
    setCurrentPage('dashboard')
    window.scrollTo({ top: 0 })
  }, [])

  const handleEditGangguan = useCallback((id: number, data: DeklarasiFormData) => {
    setEditingId(id)
    setEditingData(data)
    setCurrentPage('deklarasi')
    window.scrollTo({ top: 0 })
  }, [])

  const handleEditComplete = useCallback(() => {
    setEditingId(null)
    setEditingData(null)
  }, [])

  const openRecipientSelector = useCallback((message: string) => {
    setPendingMessage(message)
    if (!isConfigured || gatewayOnline !== true) {
      setGwSettingsOpen(true)
    } else {
      setRecipientOpen(true)
    }
  }, [isConfigured, gatewayOnline])

  const handleSendBulk = useCallback(
    (selected: GatewayRecipient[], message: string, onUpdate: (o: SendOutcome[]) => void) =>
      sendBulk(selected, message, onUpdate),
    [sendBulk],
  )

  if (!isAuthenticated) {
    return (
      <LoginPage
        error={authError}
        loading={authLoading}
        onLogin={login}
        onClearError={() => setAuthError('')}
      />
    )
  }

  // Gateway status
  const gwDot = !isConfigured ? 'bg-gray-400'
    : checking ? 'bg-yellow-400 animate-pulse'
    : gatewayOnline === true ? 'bg-green-400'
    : 'bg-red-400'

  const isDashboard = currentPage === 'dashboard'
  const pageMeta = !isDashboard ? PAGE_META[currentPage] : null

  return (
    <div className="min-h-screen bg-pln-surface font-sans">

      {/* ─── Dashboard ────────────────────────────────────────── */}
      {isDashboard && (<>
        {/* Top navbar */}
        <header className="bg-pln-navy border-b border-white/10 sticky top-0 z-40">
          <div className="max-w-5xl mx-auto px-4 lg:px-6 h-14 flex items-center gap-3">
            {/* Logo + brand */}
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0">
                <img src="/logo-harpro.png" alt="Logo" className="h-5 w-5 object-contain" />
              </div>
              <div className="hidden sm:block">
                <p className="text-white text-sm font-bold leading-none">ULTG SBS</p>
                <p className="text-white/40 text-[10px] leading-none mt-0.5 uppercase tracking-widest">Report System</p>
              </div>
            </div>

            {/* Right actions */}
            <div className="flex items-center gap-2">
              {/* Gateway pill */}
              {isAdmin && (
                <button type="button" onClick={() => setGwSettingsOpen(true)}
                  className="hidden sm:flex items-center gap-1.5 h-7 px-3 rounded-full bg-white/8 border border-white/10 text-xs text-white/60 hover:bg-white/15 transition-colors">
                  <span className={['h-1.5 w-1.5 rounded-full flex-shrink-0', gwDot].join(' ')} />
                  {!isConfigured ? 'Gateway' : gatewayOnline === true ? 'Online' : 'Offline'}
                </button>
              )}
              {/* Admin menu */}
              {isAdmin && (
                <button type="button" onClick={() => setAdminMenuOpen(o => !o)}
                  className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors">
                  <Menu className="h-4 w-4" />
                </button>
              )}
              {/* Avatar / profile dropdown */}
              <div className="relative">
                <button type="button" onClick={() => setProfileMenuOpen(o => !o)}
                  className="h-8 w-8 rounded-full bg-pln-yellow flex items-center justify-center hover:bg-amber-400 transition-colors">
                  <span className="text-pln-navy font-bold text-xs uppercase">
                    {session?.username?.charAt(0)}
                  </span>
                </button>
                {profileMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setProfileMenuOpen(false)} />
                    <div className="absolute right-0 top-10 z-50 w-44 bg-white rounded-2xl shadow-card-lg border border-pln-border overflow-hidden animate-scale-in">
                      <div className="px-4 py-3 border-b border-pln-border bg-pln-surface">
                        <p className="text-xs font-bold text-gray-800 uppercase truncate">{session?.username}</p>
                        <p className="text-[11px] text-gray-400">{isAdmin ? 'Administrator' : 'User'}</p>
                      </div>
                      <button type="button" onClick={() => { setProfileMenuOpen(false); logout() }}
                        className="w-full flex items-center gap-2.5 px-4 py-3 text-sm text-red-600 hover:bg-red-50 transition-colors">
                        <LogOut className="h-3.5 w-3.5" />
                        Logout
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Admin dropdown */}
          {adminMenuOpen && (
            <div className="border-t border-white/10 bg-pln-navy-light animate-slide-down">
              <div className="max-w-5xl mx-auto px-4 lg:px-6 py-3 grid grid-cols-2 sm:grid-cols-4 gap-1">
                <AdminMenuItem icon={<Settings2 className="h-4 w-4" />} label="WA Gateway" sub={gatewayOnline === true ? 'Online' : 'Offline'} dot={gwDot}
                  onClick={() => { setGwSettingsOpen(true); setAdminMenuOpen(false) }} />
                <AdminMenuItem icon={<Database className="h-4 w-4" />} label="Data Master"
                  onClick={() => { setDmOpen(true); setAdminMenuOpen(false) }} />
                <AdminMenuItem icon={<Users className="h-4 w-4" />} label="Manajemen User"
                  onClick={() => { setUserMgmtOpen(true); setAdminMenuOpen(false) }} />
                <AdminMenuItem icon={<Zap className="h-4 w-4" />} label="Template Manuver"
                  onClick={() => { setManuverTemplateOpen(true); setAdminMenuOpen(false) }} />
              </div>
            </div>
          )}
        </header>

        {/* Hero banner */}
        <div className="bg-pln-gradient relative overflow-hidden">
          <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 70% 50%, #F7C600 0%, transparent 60%)' }} />
          <div className="absolute right-0 top-0 bottom-0 w-64 opacity-5" style={{ backgroundImage: 'repeating-linear-gradient(45deg, white 0, white 1px, transparent 0, transparent 50%)', backgroundSize: '12px 12px' }} />
          <div className="max-w-5xl mx-auto px-4 lg:px-6 py-8 relative">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-white/50 text-xs font-medium uppercase tracking-widest mb-1">
                  Selamat datang, <span className="text-pln-yellow font-semibold">{session?.username}</span>
                </p>
                <h1 className="text-white text-2xl lg:text-3xl font-extrabold tracking-tight">
                  Operational Dashboard
                </h1>
                <p className="text-white/40 text-xs mt-1.5 uppercase tracking-widest">
                  PLN · UPT Surabaya · ULTG SBS
                </p>
              </div>
              {/* Yellow accent line */}
              <div className="hidden lg:block h-12 w-1 rounded-full bg-pln-yellow opacity-60" />
            </div>
          </div>
        </div>

        {/* Dashboard body */}
        <div className="max-w-5xl mx-auto px-4 lg:px-6 py-6 pb-10">
          <div className="lg:flex lg:gap-6 lg:items-start">

            {/* Left: feature cards */}
            <div className="flex-1">
              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Menu Operasional</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-3">
                {MAIN_CARDS.map(card => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => navigate(card.id)}
                    className="card-hover p-5 flex flex-col items-center gap-3 text-center active:scale-95 group"
                  >
                    <div className={[
                      'h-14 w-14 rounded-2xl flex items-center justify-center transition-all duration-200',
                      card.bg, 'ring-4 ring-offset-0', card.ring,
                      'group-hover:scale-105 group-active:scale-95',
                    ].join(' ')}>
                      <card.icon className={['h-7 w-7', card.iconColor].join(' ')} />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-gray-800 leading-snug">{card.title}</p>
                      <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">{card.subtitle}</p>
                    </div>
                    {/* Blue bottom accent on hover */}
                    <div className="w-8 h-0.5 rounded-full bg-pln-blue opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>
            </div>

            {/* Right: admin panel */}
            {isAdmin && (
              <div className="lg:w-68 xl:w-72 mt-6 lg:mt-0 flex-shrink-0">
                <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Administrasi</p>
                <div className="card overflow-hidden">
                  {[
                    { icon: <Database className="h-4 w-4" />, label: 'Data Master', sub: 'Kelola referensi data', color: 'text-pln-blue', bg: 'bg-pln-blue-50', onClick: () => setDmOpen(true) },
                    { icon: <Users className="h-4 w-4" />, label: 'Manajemen User', sub: 'Akun & role', color: 'text-purple-600', bg: 'bg-purple-50', onClick: () => setUserMgmtOpen(true) },
                    { icon: <Zap className="h-4 w-4" />, label: 'Template Manuver', sub: 'Langkah per GI', color: 'text-amber-600', bg: 'bg-amber-50', onClick: () => setManuverTemplateOpen(true) },
                    { icon: <Settings2 className="h-4 w-4" />, label: 'WA Gateway', sub: gatewayOnline === true ? '● Online' : '○ Offline', color: 'text-emerald-600', bg: 'bg-emerald-50', onClick: () => setGwSettingsOpen(true) },
                  ].map((item, i) => (
                    <button key={item.label} type="button" onClick={item.onClick}
                      className={['w-full flex items-center gap-3 px-4 py-3 hover:bg-pln-surface transition-colors active:bg-pln-surface-2', i > 0 ? 'border-t border-pln-border' : ''].join(' ')}>
                      <div className={['h-8 w-8 rounded-xl flex items-center justify-center flex-shrink-0', item.color, item.bg].join(' ')}>
                        {item.icon}
                      </div>
                      <div className="flex-1 text-left min-w-0">
                        <p className="text-sm font-semibold text-gray-800">{item.label}</p>
                        <p className="text-[11px] text-gray-400">{item.sub}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-gray-300 flex-shrink-0" />
                    </button>
                  ))}
                </div>

                {/* Gateway status card */}
                <button type="button" onClick={() => setGwSettingsOpen(true)}
                  className="mt-3 w-full card px-4 py-3 flex items-center gap-3 hover:shadow-card-md transition-all">
                  <div className={['h-2.5 w-2.5 rounded-full flex-shrink-0', gwDot].join(' ')} />
                  <span className="text-sm text-gray-600 flex-1 text-left">
                    WA Gateway — {!isConfigured ? 'Belum dikonfigurasi' : gatewayOnline === true ? 'Terhubung' : 'Tidak terhubung'}
                  </span>
                  <Settings2 className="h-3.5 w-3.5 text-gray-300" />
                </button>
              </div>
            )}
          </div>

          <p className="text-center text-[11px] text-gray-300 mt-10 tracking-wide">
            PLN · UPT Surabaya · ULTG SBS &nbsp;&mdash;&nbsp; &copy; {new Date().getFullYear()}
          </p>
        </div>
      </>)}

      {/* ─── Sub-page ─────────────────────────────────────────── */}
      {!isDashboard && (<>
        {/* Enterprise sub-page header */}
        <header className="page-header">
          <div className="page-header-inner">
            <button type="button" onClick={goBack}
              className="h-8 w-8 flex items-center justify-center rounded-xl border border-pln-border bg-white hover:bg-pln-surface text-gray-500 hover:text-pln-blue transition-colors flex-shrink-0 shadow-card">
              <ArrowLeft className="h-4 w-4" />
            </button>

            {/* Left border accent */}
            <div className="h-5 w-0.5 rounded-full bg-pln-blue flex-shrink-0" />

            <div className="flex items-center gap-2 flex-1 min-w-0">
              {pageMeta && (
                <pageMeta.icon className={['h-4 w-4 flex-shrink-0', pageMeta.color].join(' ')} />
              )}
              <h1 className="font-bold text-gray-900 text-sm truncate">{pageMeta?.title}</h1>
            </div>

            <div className="flex items-center gap-1.5">
              {isAdmin && currentPage === 'manuver' && (
                <button type="button" onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1.5 h-8 px-3 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-600 hover:bg-pln-surface hover:border-pln-blue hover:text-pln-blue transition-colors shadow-card">
                  <Zap className="h-3.5 w-3.5" /> Template
                </button>
              )}
              {isAdmin && (
                <button type="button" onClick={() => setAdminMenuOpen(o => !o)}
                  className="h-8 w-8 flex items-center justify-center rounded-xl border border-pln-border bg-white text-gray-500 hover:bg-pln-surface transition-colors shadow-card">
                  <Menu className="h-4 w-4" />
                </button>
              )}
              <button type="button" onClick={logout}
                className="h-8 w-8 flex items-center justify-center rounded-xl border border-pln-border bg-white text-gray-500 hover:bg-red-50 hover:border-red-200 hover:text-red-500 transition-colors shadow-card">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Sub-page admin dropdown */}
          {adminMenuOpen && isAdmin && (
            <div className="border-t border-pln-border bg-pln-surface animate-slide-down">
              <div className="max-w-5xl mx-auto px-4 lg:px-6 py-2 flex gap-1 flex-wrap">
                {[
                  { icon: <Settings2 className="h-3.5 w-3.5" />, label: 'WA Gateway', onClick: () => { setGwSettingsOpen(true); setAdminMenuOpen(false) } },
                  { icon: <Database className="h-3.5 w-3.5" />, label: 'Data Master', onClick: () => { setDmOpen(true); setAdminMenuOpen(false) } },
                  { icon: <Users className="h-3.5 w-3.5" />, label: 'Manajemen User', onClick: () => { setUserMgmtOpen(true); setAdminMenuOpen(false) } },
                ].map(item => (
                  <button key={item.label} type="button" onClick={item.onClick}
                    className="flex items-center gap-1.5 h-7 px-3 rounded-lg bg-white border border-pln-border text-xs font-medium text-gray-600 hover:border-pln-blue hover:text-pln-blue transition-colors shadow-card">
                    {item.icon}{item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </header>

        <main className="max-w-5xl mx-auto px-4 lg:px-6 py-5 animate-scale-in">
          {currentPage === 'deklarasi' && (
            <DeklarasiForm dataMaster={dataMaster} gatewayOnline={gatewayOnline}
              gatewayConfigured={isConfigured} onSendViaGateway={openRecipientSelector}
              editingId={editingId} editingData={editingData} onEditComplete={handleEditComplete} />
          )}
          {currentPage === 'laporan' && (
            <LaporanForm dataMaster={dataMaster} gatewayOnline={gatewayOnline}
              gatewayConfigured={isConfigured} onSendViaGateway={openRecipientSelector} />
          )}
          {currentPage === 'manuver' && (
            <ManuverForm dataMaster={dataMaster} gatewayOnline={gatewayOnline}
              gatewayConfigured={isConfigured} onSendViaGateway={openRecipientSelector} />
          )}
          {currentPage === 'riwayat' && (
            <RiwayatGangguan onEdit={handleEditGangguan} />
          )}
        </main>
      </>)}

      {/* ─── Modals ───────────────────────────────────────────── */}
      <UserManagementModal
        open={userMgmtOpen}
        onClose={() => setUserMgmtOpen(false)}
        token={session?.token ?? ''}
        currentUserId={session?.userId ?? 0}
      />
      <ManuverTemplateModal
        open={manuverTemplateOpen}
        onClose={() => setManuverTemplateOpen(false)}
        data={dataMaster}
        onSave={updateDataMaster}
      />
      <DataMasterModal
        open={dmOpen}
        onClose={() => setDmOpen(false)}
        data={dataMaster}
        onSave={updateDataMaster}
      />
      <GatewaySettingsModal
        open={gwSettingsOpen}
        onClose={() => setGwSettingsOpen(false)}
        config={config}
        recipients={recipients}
        gatewayOnline={gatewayOnline}
        checking={checking}
        onSaveConfig={updateConfig}
        onSaveRecipients={updateGwRecipients}
      />
      <RecipientSelector
        open={recipientOpen}
        onClose={() => setRecipientOpen(false)}
        message={pendingMessage}
        recipients={recipients}
        gatewayOnline={gatewayOnline}
        onSendBulk={handleSendBulk}
        onOpenSettings={() => { setRecipientOpen(false); setGwSettingsOpen(true) }}
      />
    </div>
  )
}

/* ── Admin menu item ──────────────────────────────────────── */
function AdminMenuItem({
  icon, label, sub, dot, onClick,
}: {
  icon: React.ReactNode
  label: string
  sub?: string
  dot?: string
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick}
      className="w-full flex items-center gap-2.5 h-10 px-3 rounded-xl hover:bg-white/10 text-white text-sm transition-colors active:bg-white/15">
      <span className="text-white/50 flex-shrink-0">{icon}</span>
      <span className="flex-1 text-left font-medium text-sm">{label}</span>
      {sub && (
        <span className="flex items-center gap-1 text-[11px] text-white/40">
          {dot && <span className={['h-1.5 w-1.5 rounded-full flex-shrink-0', dot].join(' ')} />}
          {sub}
        </span>
      )}
    </button>
  )
}
