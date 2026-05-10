import { useState, useCallback } from 'react'
import {
  AlertTriangle, FileText, Database, X, Settings2, LogOut,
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
  const [pendingMessage, setPendingMessage] = useState('')

  const {
    config, gatewayOnline, checking, isConfigured,
    updateConfig, updateRecipients: updateGwRecipients, sendBulk,
  } = usePhillipGateway(gatewayConfig, recipients, updateGatewayConfig, updateRecipients)

  const navigate = useCallback((page: PageType) => {
    setCurrentPage(page)
    setAdminMenuOpen(false)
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

      {/* ─── Header ───────────────────────────────────────────── */}
      {isDashboard ? (
        /* Dashboard header — tall gradient */
        <div className="bg-pln-gradient relative overflow-hidden">
          {/* Decorative circles */}
          <div className="absolute -top-10 -right-10 h-40 w-40 rounded-full bg-white/5 pointer-events-none" />
          <div className="absolute top-16 -right-4 h-24 w-24 rounded-full bg-white/5 pointer-events-none" />

          <div className="max-w-lg mx-auto px-5 pt-12 pb-20">
            <div className="flex items-center justify-between mb-6">
              {/* Left: hamburger (admin) or logo */}
              {isAdmin ? (
                <button
                  type="button"
                  onClick={() => setAdminMenuOpen(o => !o)}
                  className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center text-white hover:bg-white/25 transition-colors"
                >
                  <Menu className="h-5 w-5" />
                </button>
              ) : (
                <div className="h-10 w-10 rounded-xl bg-white/15 flex items-center justify-center">
                  <img src="/logo-harpro.png" alt="Logo" className="h-6 w-6 object-contain" />
                </div>
              )}

              {/* Right: user avatar */}
              <button
                type="button"
                onClick={logout}
                title={`Logout (${session?.username})`}
                className="h-10 w-10 rounded-full bg-white/20 ring-2 ring-white/30 flex items-center justify-center hover:bg-white/30 transition-colors"
              >
                <span className="text-white font-bold text-sm uppercase">
                  {session?.username?.charAt(0)}
                </span>
              </button>
            </div>

            <div>
              <p className="text-white/60 text-sm font-medium">
                Selamat datang, <span className="text-white">{session?.username}</span>
              </p>
              <h1 className="text-white text-3xl font-extrabold mt-1 tracking-tight">Dashboard</h1>
              <p className="text-white/50 text-xs mt-1.5 uppercase tracking-widest">Report ULTG SBS · UPT Surabaya</p>
            </div>
          </div>

          {/* Admin slide-down */}
          {adminMenuOpen && (
            <div className="absolute top-0 left-0 right-0 bg-pln-blue-dark border-b border-white/10 px-5 pt-4 pb-4 space-y-1 z-20 animate-slide-down">
              <div className="flex items-center justify-between mb-3">
                <span className="text-white/70 text-xs font-semibold uppercase tracking-wide">Admin Settings</span>
                <button type="button" onClick={() => setAdminMenuOpen(false)}
                  className="h-7 w-7 rounded-lg bg-white/10 flex items-center justify-center text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <AdminMenuItem icon={<Settings2 className="h-4 w-4" />} label="WA Gateway" sub={gatewayOnline === true ? 'Online' : 'Offline'} dot={gwDot}
                onClick={() => { setGwSettingsOpen(true); setAdminMenuOpen(false) }} />
              <AdminMenuItem icon={<Database className="h-4 w-4" />} label="Kelola Data Master"
                onClick={() => { setDmOpen(true); setAdminMenuOpen(false) }} />
              <AdminMenuItem icon={<Users className="h-4 w-4" />} label="Manajemen User"
                onClick={() => { setUserMgmtOpen(true); setAdminMenuOpen(false) }} />
              <AdminMenuItem icon={<Zap className="h-4 w-4" />} label="Template Manuver"
                onClick={() => { setManuverTemplateOpen(true); setAdminMenuOpen(false) }} />
            </div>
          )}
        </div>
      ) : (
        /* Sub-page header — compact */
        <header className="sticky top-0 z-40 bg-pln-gradient shadow-header">
          <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-3">
            <button
              type="button"
              onClick={goBack}
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors flex-shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {pageMeta && <pageMeta.icon className={['h-4 w-4 flex-shrink-0', pageMeta.color.replace('text-', 'text-white')].join(' ')} />}
              <h1 className="text-white font-semibold text-sm truncate">{pageMeta?.title}</h1>
            </div>
            {/* Right side admin actions */}
            <div className="flex items-center gap-1.5">
              {isAdmin && currentPage === 'manuver' && (
                <button type="button" onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1 h-8 px-2.5 rounded-xl bg-white/15 text-white text-xs font-medium hover:bg-white/25 transition-colors">
                  <Zap className="h-3.5 w-3.5" /> Template
                </button>
              )}
              {isAdmin && (
                <button type="button" onClick={() => setAdminMenuOpen(o => !o)}
                  className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/15 text-white hover:bg-white/25 transition-colors">
                  <Menu className="h-4 w-4" />
                </button>
              )}
              <button type="button" onClick={logout}
                className="h-8 w-8 flex items-center justify-center rounded-full bg-white/15 text-white hover:bg-red-500/30 transition-colors">
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Sub-page admin slide-down */}
          {adminMenuOpen && isAdmin && (
            <div className="bg-pln-blue-dark border-t border-white/10 px-4 py-3 space-y-1 animate-slide-down">
              <AdminMenuItem icon={<Settings2 className="h-4 w-4" />} label="WA Gateway" sub={gatewayOnline === true ? 'Online' : 'Offline'} dot={gwDot}
                onClick={() => { setGwSettingsOpen(true); setAdminMenuOpen(false) }} />
              <AdminMenuItem icon={<Database className="h-4 w-4" />} label="Kelola Data Master"
                onClick={() => { setDmOpen(true); setAdminMenuOpen(false) }} />
              <AdminMenuItem icon={<Users className="h-4 w-4" />} label="Manajemen User"
                onClick={() => { setUserMgmtOpen(true); setAdminMenuOpen(false) }} />
            </div>
          )}
        </header>
      )}

      {/* ─── Dashboard Content ─────────────────────────────────── */}
      {isDashboard && (
        <div className="bg-pln-surface rounded-t-3xl -mt-8 relative z-10 min-h-screen">
          <div className="max-w-lg mx-auto px-4 pt-6 pb-10">

            {/* Gateway status chip (admin only) */}
            {isAdmin && (
              <div className="flex items-center justify-between mb-5">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Menu Utama</p>
                <button
                  type="button"
                  onClick={() => setGwSettingsOpen(true)}
                  className="flex items-center gap-1.5 h-7 px-2.5 rounded-full border border-gray-200 bg-white text-xs text-gray-500 shadow-card"
                >
                  <span className={['h-1.5 w-1.5 rounded-full', gwDot].join(' ')} />
                  {!isConfigured ? 'Gateway' : gatewayOnline === true ? 'Gateway Online' : 'Gateway Offline'}
                </button>
              </div>
            )}

            {!isAdmin && (
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-5">Menu Utama</p>
            )}

            {/* Main feature cards — 2 column grid */}
            <div className="grid grid-cols-2 gap-4">
              {MAIN_CARDS.map(card => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => navigate(card.id)}
                  className="card p-5 flex flex-col items-center gap-3.5 text-center active:scale-95 hover:shadow-card-md transition-all duration-150 group"
                >
                  <div className={[
                    'h-16 w-16 rounded-2xl flex items-center justify-center ring-4 ring-offset-0 transition-all duration-150',
                    card.bg, card.ring,
                    'group-active:scale-95',
                  ].join(' ')}>
                    <card.icon className={['h-8 w-8', card.iconColor].join(' ')} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-800 leading-snug">{card.title}</p>
                    <p className="text-[11px] text-gray-400 mt-0.5 leading-snug">{card.subtitle}</p>
                  </div>
                </button>
              ))}
            </div>

            {/* Admin quick-access section */}
            {isAdmin && (
              <div className="mt-8">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Pengaturan Admin</p>
                <div className="card divide-y divide-gray-50">
                  {[
                    { icon: <Database className="h-4 w-4 text-pln-blue" />, label: 'Kelola Data Master', bg: 'bg-pln-blue-50', onClick: () => setDmOpen(true) },
                    { icon: <Users className="h-4 w-4 text-purple-500" />, label: 'Manajemen User', bg: 'bg-purple-50', onClick: () => setUserMgmtOpen(true) },
                    { icon: <Zap className="h-4 w-4 text-yellow-500" />, label: 'Template Manuver', bg: 'bg-yellow-50', onClick: () => setManuverTemplateOpen(true) },
                    { icon: <Settings2 className="h-4 w-4 text-green-600" />, label: 'Pengaturan WA Gateway', bg: 'bg-green-50', onClick: () => setGwSettingsOpen(true) },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onClick}
                      className="w-full flex items-center gap-3.5 px-4 py-3.5 hover:bg-gray-50 transition-colors first:rounded-t-2xl last:rounded-b-2xl active:bg-gray-100"
                    >
                      <div className={['h-8 w-8 rounded-xl flex items-center justify-center flex-shrink-0', item.bg].join(' ')}>
                        {item.icon}
                      </div>
                      <span className="text-sm font-medium text-gray-700 flex-1 text-left">{item.label}</span>
                      <ChevronRight className="h-4 w-4 text-gray-300 flex-shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Footer */}
            <p className="text-center text-xs text-gray-300 mt-10">
              Report ULTG SBS &mdash; UPT Surabaya &copy; {new Date().getFullYear()}
            </p>
          </div>
        </div>
      )}

      {/* ─── Sub-page Content ──────────────────────────────────── */}
      {!isDashboard && (
        <main className="max-w-lg mx-auto px-4 py-5 sm:max-w-7xl sm:px-6">
          {currentPage === 'deklarasi' && (
            <div className="animate-scale-in">
              <DeklarasiForm
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
                editingId={editingId}
                editingData={editingData}
                onEditComplete={handleEditComplete}
              />
            </div>
          )}

          {currentPage === 'laporan' && (
            <div className="animate-scale-in">
              <LaporanForm
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
              />
            </div>
          )}

          {currentPage === 'manuver' && (
            <div className="animate-scale-in">
              <ManuverForm
                dataMaster={dataMaster}
                gatewayOnline={gatewayOnline}
                gatewayConfigured={isConfigured}
                onSendViaGateway={openRecipientSelector}
              />
            </div>
          )}

          {currentPage === 'riwayat' && (
            <div className="animate-scale-in">
              <RiwayatGangguan onEdit={handleEditGangguan} />
            </div>
          )}
        </main>
      )}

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
      className="w-full flex items-center gap-3 h-11 px-3 rounded-xl hover:bg-white/8 text-white text-sm transition-colors active:bg-white/15">
      <span className="opacity-60">{icon}</span>
      <span className="flex-1 text-left font-medium">{label}</span>
      {sub && (
        <span className="flex items-center gap-1 text-xs text-white/50">
          {dot && <span className={['h-1.5 w-1.5 rounded-full', dot].join(' ')} />}
          {sub}
        </span>
      )}
      <ChevronRight className="h-3.5 w-3.5 opacity-30" />
    </button>
  )
}
