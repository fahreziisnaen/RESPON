import { useState, useCallback } from 'react'
import {
  AlertTriangle, FileText, Database, Settings2, LogOut,
  History, Users, Zap, ChevronRight, Menu, X,
  LayoutGrid,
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

const NAV_ITEMS: { id: PageType; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'Dashboard',          icon: LayoutGrid  },
  { id: 'deklarasi', label: 'Deklarasi Gangguan', icon: AlertTriangle },
  { id: 'laporan',   label: 'Laporan Gangguan',   icon: FileText    },
  { id: 'manuver',   label: 'Jurnal Manuver',     icon: Zap         },
  { id: 'riwayat',   label: 'Riwayat Gangguan',   icon: History     },
]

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
  laporan:   { title: 'Laporan Gangguan',   icon: FileText,      color: 'text-pln-blue'   },
  manuver:   { title: 'Jurnal Manuver',     icon: Zap,           color: 'text-yellow-500' },
  riwayat:   { title: 'Riwayat Gangguan',  icon: History,       color: 'text-purple-500' },
}

export default function App() {
  const { isAuthenticated, isAdmin, session, error: authError, loading: authLoading, login, logout, setError: setAuthError } = useAuth()
  const { gatewayConfig, recipients, dataMaster, updateGatewayConfig, updateRecipients, updateDataMaster } = useSettings()

  const [currentPage, setCurrentPage] = useState<PageType>('dashboard')
  const [editingId, setEditingId]     = useState<number | null>(null)
  const [editingData, setEditingData] = useState<DeklarasiFormData | null>(null)

  const [dmOpen, setDmOpen]                     = useState(false)
  const [gwSettingsOpen, setGwSettingsOpen]     = useState(false)
  const [userMgmtOpen, setUserMgmtOpen]         = useState(false)
  const [manuverTemplateOpen, setManuverTemplateOpen] = useState(false)
  const [recipientOpen, setRecipientOpen]       = useState(false)
  const [sidebarOpen, setSidebarOpen]           = useState(false)
  const [pendingMessage, setPendingMessage]     = useState('')

  const {
    config, gatewayOnline, checking, isConfigured,
    updateConfig, updateRecipients: updateGwRecipients, sendBulk,
  } = usePhillipGateway(gatewayConfig, recipients, updateGatewayConfig, updateRecipients)

  const navigate = useCallback((page: PageType) => {
    setCurrentPage(page)
    setSidebarOpen(false)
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

  const gwDot = !isConfigured ? 'bg-gray-400'
    : checking ? 'bg-yellow-400 animate-pulse'
    : gatewayOnline === true ? 'bg-green-400'
    : 'bg-red-400'

  const isDashboard = currentPage === 'dashboard'
  const pageMeta    = !isDashboard ? PAGE_META[currentPage] : null

  const adminItems = [
    { label: 'Data Master',      icon: Database,  onClick: () => { setDmOpen(true);             setSidebarOpen(false) } },
    { label: 'Manajemen User',   icon: Users,     onClick: () => { setUserMgmtOpen(true);        setSidebarOpen(false) } },
    { label: 'Template Manuver', icon: Zap,       onClick: () => { setManuverTemplateOpen(true); setSidebarOpen(false) } },
    { label: 'WA Gateway',       icon: Settings2, onClick: () => { setGwSettingsOpen(true);      setSidebarOpen(false) }, dot: gwDot },
  ]

  return (
    <div className="min-h-screen bg-pln-surface font-sans flex">

      {/* ─── Mobile overlay ──────────────────────────────────── */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* ─── Sidebar ─────────────────────────────────────────── */}
      <aside className={[
        'fixed inset-y-0 left-0 z-50 w-64 bg-pln-navy flex flex-col',
        'transition-transform duration-300 ease-in-out',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      ].join(' ')}>

        {/* Logo */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/10 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0">
              <img src="/logo-harpro.png" alt="PLN" className="h-6 w-6 object-contain" />
            </div>
            <div>
              <p className="text-white font-bold text-sm leading-none">ULTG SBS</p>
              <p className="text-white/40 text-[10px] mt-0.5 uppercase tracking-widest">Report System</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden h-7 w-7 flex items-center justify-center rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          <p className="text-white/30 text-[10px] font-semibold uppercase tracking-widest px-3 pb-2">Menu Utama</p>
          {NAV_ITEMS.map(item => {
            const active = currentPage === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={[
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                  active
                    ? 'bg-pln-blue text-white shadow-blue'
                    : 'text-white/60 hover:bg-white/10 hover:text-white',
                ].join(' ')}
              >
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {active && <ChevronRight className="h-3.5 w-3.5 opacity-50 flex-shrink-0" />}
              </button>
            )
          })}

          {isAdmin && (
            <>
              <div className="pt-4 pb-2">
                <p className="text-white/30 text-[10px] font-semibold uppercase tracking-widest px-3">Administrasi</p>
              </div>
              {adminItems.map(item => (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-white/60 hover:bg-white/10 hover:text-white transition-all duration-150"
                >
                  <item.icon className="h-4 w-4 flex-shrink-0" />
                  <span className="flex-1 text-left">{item.label}</span>
                  {item.dot && <span className={['h-2 w-2 rounded-full flex-shrink-0', item.dot].join(' ')} />}
                </button>
              ))}
            </>
          )}
        </nav>

        {/* User profile */}
        <div className="border-t border-white/10 p-3 flex-shrink-0">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl">
            <div className="h-8 w-8 rounded-full bg-pln-yellow flex items-center justify-center flex-shrink-0">
              <span className="text-pln-navy font-bold text-xs uppercase">{session?.username?.charAt(0)}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-xs font-semibold truncate">{session?.username}</p>
              <p className="text-white/40 text-[10px]">{isAdmin ? 'Administrator' : 'User'}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Logout"
              className="h-7 w-7 flex items-center justify-center rounded-lg text-white/40 hover:bg-red-500/20 hover:text-red-400 transition-colors flex-shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ─── Main content ─────────────────────────────────────── */}
      <div className="flex-1 lg:ml-64 min-w-0 flex flex-col min-h-screen">

        {/* Mobile top bar */}
        <header className="lg:hidden sticky top-0 z-30 bg-pln-navy h-14 px-4 flex items-center gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors flex-shrink-0"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <img src="/logo-harpro.png" alt="PLN" className="h-5 w-5 object-contain flex-shrink-0" />
            <span className="text-white font-bold text-sm truncate">ULTG SBS</span>
          </div>
          <div className="h-7 w-7 rounded-full bg-pln-yellow flex items-center justify-center flex-shrink-0">
            <span className="text-pln-navy font-bold text-[10px] uppercase">{session?.username?.charAt(0)}</span>
          </div>
        </header>

        {/* ─── Dashboard ───────────────────────────────────────── */}
        {isDashboard && (
          <div className="flex-1 p-5 lg:p-8">
            {/* Welcome */}
            <div className="mb-8">
              <p className="text-[11px] text-gray-400 uppercase tracking-widest mb-1">PLN · UPT Surabaya · ULTG SBS</p>
              <h1 className="text-2xl font-bold text-gray-900">
                Selamat datang, <span className="text-pln-blue">{session?.username}</span>
              </h1>
              <p className="text-sm text-gray-400 mt-1">Pilih menu operasional untuk memulai.</p>
            </div>

            {/* Feature cards */}
            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Menu Operasional</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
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
                  <div className="w-8 h-0.5 rounded-full bg-pln-blue opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              ))}
            </div>

            <p className="text-center text-[11px] text-gray-300 mt-6 tracking-wide">
              PLN · UPT Surabaya · ULTG SBS &nbsp;&mdash;&nbsp; &copy; {new Date().getFullYear()}
            </p>
          </div>
        )}

        {/* ─── Sub-pages ───────────────────────────────────────── */}
        {!isDashboard && (
          <div className="flex-1 p-5 lg:p-8 animate-scale-in">
            {/* Page title bar */}
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="text-[11px] text-gray-400 uppercase tracking-widest">
                  Dashboard &rsaquo; {pageMeta?.title}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  {pageMeta && (
                    <pageMeta.icon className={['h-5 w-5 flex-shrink-0', pageMeta.color].join(' ')} />
                  )}
                  <h1 className="text-lg font-bold text-gray-900">{pageMeta?.title}</h1>
                </div>
              </div>
              {isAdmin && currentPage === 'manuver' && (
                <button
                  type="button"
                  onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-600 hover:bg-pln-surface hover:border-pln-blue hover:text-pln-blue transition-colors shadow-card flex-shrink-0"
                >
                  <Zap className="h-3.5 w-3.5" /> Template Manuver
                </button>
              )}
            </div>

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
          </div>
        )}
      </div>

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
