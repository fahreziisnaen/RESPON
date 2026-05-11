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
  { id: 'dashboard', label: 'Dashboard',          icon: LayoutGrid   },
  { id: 'deklarasi', label: 'Deklarasi Gangguan', icon: AlertTriangle },
  { id: 'laporan',   label: 'Laporan Gangguan',   icon: FileText     },
  { id: 'manuver',   label: 'Jurnal Manuver',     icon: Zap          },
  { id: 'riwayat',   label: 'Riwayat Gangguan',   icon: History      },
]

const MAIN_CARDS = [
  {
    id: 'deklarasi' as PageType,
    title: 'Deklarasi Gangguan',
    subtitle: 'Generate pesan WA deklarasi',
    icon: AlertTriangle,
    mobileBg: 'bg-red-500',
    accent:   'bg-red-500',
    desktopBg: 'bg-orange-100',
    iconColor: 'text-orange-500',
    ring: 'ring-orange-200',
  },
  {
    id: 'laporan' as PageType,
    title: 'Laporan Gangguan',
    subtitle: 'Generate laporan lengkap',
    icon: FileText,
    mobileBg: 'bg-pln-blue',
    accent:   'bg-pln-blue',
    desktopBg: 'bg-blue-100',
    iconColor: 'text-pln-blue',
    ring: 'ring-blue-200',
  },
  {
    id: 'manuver' as PageType,
    title: 'Jurnal Manuver',
    subtitle: 'Pembebasan / penormalan',
    icon: Zap,
    mobileBg: 'bg-orange-500',
    accent:   'bg-orange-500',
    desktopBg: 'bg-yellow-100',
    iconColor: 'text-yellow-500',
    ring: 'ring-yellow-200',
  },
  {
    id: 'riwayat' as PageType,
    title: 'Riwayat Gangguan',
    subtitle: 'Lihat & kelola riwayat',
    icon: History,
    mobileBg: 'bg-purple-600',
    accent:   'bg-purple-600',
    desktopBg: 'bg-purple-100',
    iconColor: 'text-purple-500',
    ring: 'ring-purple-200',
  },
]

const PAGE_META: Record<Exclude<PageType, 'dashboard'>, { title: string; icon: React.ElementType; color: string }> = {
  deklarasi: { title: 'Deklarasi Gangguan', icon: AlertTriangle, color: 'text-red-500'    },
  laporan:   { title: 'Laporan Gangguan',   icon: FileText,      color: 'text-pln-blue'   },
  manuver:   { title: 'Jurnal Manuver',     icon: Zap,           color: 'text-orange-500' },
  riwayat:   { title: 'Riwayat Gangguan',   icon: History,       color: 'text-purple-500' },
}

function getGreeting() {
  const h = new Date().getHours()
  if (h < 11) return 'Selamat Pagi'
  if (h < 15) return 'Selamat Siang'
  if (h < 18) return 'Selamat Sore'
  return 'Selamat Malam'
}

export default function App() {
  const { isAuthenticated, isAdmin, session, error: authError, loading: authLoading, login, logout, setError: setAuthError } = useAuth()
  const { gatewayConfig, recipients, dataMaster, updateGatewayConfig, updateRecipients, updateDataMaster } = useSettings()

  const [currentPage, setCurrentPage] = useState<PageType>('dashboard')
  const [editingId, setEditingId]     = useState<number | null>(null)
  const [editingData, setEditingData] = useState<DeklarasiFormData | null>(null)

  const [dmOpen, setDmOpen]                           = useState(false)
  const [gwSettingsOpen, setGwSettingsOpen]           = useState(false)
  const [userMgmtOpen, setUserMgmtOpen]               = useState(false)
  const [manuverTemplateOpen, setManuverTemplateOpen] = useState(false)
  const [recipientOpen, setRecipientOpen]             = useState(false)
  const [sidebarOpen, setSidebarOpen]                 = useState(false)
  const [pendingMessage, setPendingMessage]           = useState('')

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

  // greeting & date for mobile profile card
  const greeting = getGreeting()
  const now      = new Date()
  const dateStr  = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
  const dayStr   = now.toLocaleDateString('id-ID', { weekday: 'long' })
  const nameForInitials = session?.full_name?.trim() || session?.username || ''
  const initials = nameForInitials.includes(' ')
    ? nameForInitials.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
    : nameForInitials.slice(0, 2).toUpperCase()

  return (
    <div className="min-h-screen bg-pln-surface font-sans flex">

      {/* ─── Mobile overlay ──────────────────────────────────── */}
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* ─── Sidebar ─────────────────────────────────────────── */}
      <aside className={[
        'fixed inset-y-0 left-0 z-50 w-64 bg-pln-blue flex flex-col',
        'transition-transform duration-300 ease-in-out',
        sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
      ].join(' ')}>

        {/* Logo */}
        <div className="flex items-center justify-between px-5 h-16 border-b border-white/20 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-white flex items-center justify-center flex-shrink-0 p-1 shadow-sm">
              <img src="/logo-harpro.png" alt="PLN" className="h-full w-full object-contain" />
            </div>
            <div>
              <p className="text-white font-bold text-sm leading-none">ULTG SBS</p>
              <p className="text-white/70 text-[10px] mt-0.5 uppercase tracking-widest">Report System</p>
            </div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)}
            className="lg:hidden h-7 w-7 flex items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/20 transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          <p className="text-white/60 text-[10px] font-semibold uppercase tracking-widest px-3 pb-2">Menu Utama</p>
          {NAV_ITEMS.map(item => {
            const active = currentPage === item.id
            return (
              <button key={item.id} type="button" onClick={() => navigate(item.id)}
                className={[
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150',
                  active ? 'bg-white text-pln-blue shadow-sm' : 'text-white/85 hover:bg-white/20 hover:text-white',
                ].join(' ')}>
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {active && <ChevronRight className="h-3.5 w-3.5 opacity-40 flex-shrink-0" />}
              </button>
            )
          })}

          {isAdmin && (<>
            <div className="pt-4 pb-2">
              <p className="text-white/60 text-[10px] font-semibold uppercase tracking-widest px-3">Administrasi</p>
            </div>
            {adminItems.map(item => (
              <button key={item.label} type="button" onClick={item.onClick}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-white/85 hover:bg-white/20 hover:text-white transition-all duration-150">
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span className="flex-1 text-left">{item.label}</span>
                {item.dot && <span className={['h-2 w-2 rounded-full flex-shrink-0', item.dot].join(' ')} />}
              </button>
            ))}
          </>)}
        </nav>

        {/* User profile */}
        <div className="border-t border-white/20 p-3 flex-shrink-0">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl">
            <div className="h-8 w-8 rounded-full bg-pln-yellow flex items-center justify-center flex-shrink-0 overflow-hidden">
              {session?.avatar ? (
                <img src={session.avatar} alt={session.username} className="h-full w-full object-cover" />
              ) : (
                <span className="text-pln-blue font-bold text-xs uppercase">{initials}</span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white text-xs font-semibold truncate">{session?.full_name || session?.username}</p>
              <p className="text-white/70 text-[10px] truncate">{session?.jabatan || (isAdmin ? 'Administrator' : 'User')}</p>
            </div>
            <button type="button" onClick={logout} title="Logout"
              className="h-7 w-7 flex items-center justify-center rounded-lg text-white/70 hover:bg-red-500/30 hover:text-red-200 transition-colors flex-shrink-0">
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ─── Main content ─────────────────────────────────────── */}
      <div className="flex-1 lg:ml-64 min-w-0 flex flex-col min-h-screen">

        {/* ── Mobile top bar ──────────────────────────────────── */}
        <header className="lg:hidden sticky top-0 z-30 bg-pln-navy flex-shrink-0">
          <div className="h-14 px-4 flex items-center gap-3">
            <button type="button" onClick={() => setSidebarOpen(true)}
              className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors flex-shrink-0">
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <div className="h-7 w-7 rounded-lg bg-white flex items-center justify-center flex-shrink-0 p-0.5">
                <img src="/logo-harpro.png" alt="PLN" className="h-full w-full object-contain" />
              </div>
              <div className="min-w-0">
                <p className="text-white font-bold text-sm leading-none truncate">ULTG SBS</p>
                <p className="text-white/50 text-[10px] leading-none mt-0.5 uppercase tracking-widest">Sistem Operasional</p>
              </div>
            </div>
            <button type="button" onClick={logout}
              className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/10 text-white/70 hover:bg-red-500/30 hover:text-red-300 transition-colors flex-shrink-0">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* ─── Dashboard ───────────────────────────────────────── */}
        {isDashboard && (<>

          {/* ── Mobile dashboard ─────────────────────────────── */}
          <div className="lg:hidden">

            {/* Profile card */}
            <div className="px-4 pt-5 pb-4">
              <div className="relative overflow-hidden rounded-3xl p-5"
                style={{ background: 'linear-gradient(135deg, #005BAC 0%, #003d7a 100%)' }}>
                {/* Decorative circles */}
                <div className="absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/10 pointer-events-none" />
                <div className="absolute right-8 bottom-0 h-20 w-20 rounded-full bg-white/5 pointer-events-none" />
                <div className="absolute -left-4 -bottom-6 h-24 w-24 rounded-full bg-white/5 pointer-events-none" />

                {/* Greeting + date */}
                <div className="flex items-center justify-between mb-5 relative">
                  <div className="flex items-center gap-2 bg-white/20 backdrop-blur-sm rounded-full px-3 py-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse flex-shrink-0" />
                    <span className="text-white text-xs font-semibold">{greeting}</span>
                  </div>
                  <div className="text-right">
                    <p className="text-pln-yellow font-bold text-sm leading-none">{dateStr}</p>
                    <p className="text-white/60 text-[10px] uppercase tracking-widest mt-0.5">{dayStr}</p>
                  </div>
                </div>

                {/* Avatar + name */}
                <div className="flex items-center gap-4 relative">
                  <div className="h-16 w-16 rounded-2xl bg-pln-yellow flex items-center justify-center flex-shrink-0 shadow-yellow overflow-hidden">
                    {session?.avatar ? (
                      <img src={session.avatar} alt={session.username} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-pln-blue font-extrabold text-xl uppercase">{initials}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-white font-extrabold text-base leading-tight uppercase tracking-wide truncate">
                      {session?.full_name || session?.username}
                    </p>
                    <p className="text-pln-yellow text-xs font-semibold mt-0.5">
                      {session?.jabatan || (isAdmin ? 'Administrator' : 'User')}
                    </p>
                    {(session?.no_induk || session?.no_hp) && (
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        {session?.no_induk && (
                          <span className="flex items-center gap-1 text-[11px] text-white/70 bg-white/10 rounded-full px-2.5 py-1">
                            # {session.no_induk}
                          </span>
                        )}
                        {session?.no_hp && (
                          <span className="flex items-center gap-1 text-[11px] text-white/70 bg-white/10 rounded-full px-2.5 py-1">
                            {session.no_hp}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Menu Utama */}
            <div className="px-4 pb-4">
              {/* Section header */}
              <div className="flex items-center gap-2.5 mb-4">
                <LayoutGrid className="h-4 w-4 text-pln-yellow flex-shrink-0" />
                <span className="font-extrabold text-gray-800 text-sm uppercase tracking-wider">Menu Utama</span>
                <div className="flex-1 h-0.5 rounded-full ml-1" style={{ background: 'linear-gradient(to right, #F7C600 0%, transparent 100%)' }} />
              </div>

              {/* Cards */}
              <div className="grid grid-cols-2 gap-3">
                {MAIN_CARDS.map(card => (
                  <button key={card.id} type="button" onClick={() => navigate(card.id)}
                    className="bg-white rounded-2xl overflow-hidden flex shadow-card active:scale-[0.97] transition-all duration-150 text-left">
                    <div className={['w-1 self-stretch flex-shrink-0', card.accent].join(' ')} />
                    <div className="flex items-center gap-3 p-3.5 flex-1 min-w-0">
                      <div className={['h-11 w-11 rounded-2xl flex items-center justify-center flex-shrink-0', card.mobileBg].join(' ')}>
                        <card.icon className="h-5 w-5 text-white" />
                      </div>
                      <p className="text-xs font-bold text-gray-800 leading-snug flex-1 min-w-0">{card.title}</p>
                      <ChevronRight className="h-3.5 w-3.5 text-gray-300 flex-shrink-0" />
                    </div>
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* ── Desktop dashboard ─────────────────────────────── */}
          <div className="hidden lg:block flex-1 p-8">
            <div className="mb-8">
              <p className="text-[11px] text-gray-400 uppercase tracking-widest mb-1">PLN · UPT Surabaya · ULTG SBS</p>
              <h1 className="text-2xl font-bold text-gray-900">
                Selamat datang, <span className="text-pln-blue">{session?.username}</span>
              </h1>
              <p className="text-sm text-gray-400 mt-1">Pilih menu operasional untuk memulai.</p>
            </div>

            <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Menu Operasional</p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              {MAIN_CARDS.map(card => (
                <button key={card.id} type="button" onClick={() => navigate(card.id)}
                  className="card-hover p-5 flex flex-col items-center gap-3 text-center active:scale-95 group">
                  <div className={[
                    'h-14 w-14 rounded-2xl flex items-center justify-center transition-all duration-200',
                    card.desktopBg, 'ring-4 ring-offset-0', card.ring,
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

          </div>
        </>)}

        {/* ─── Sub-pages ───────────────────────────────────────── */}
        {!isDashboard && (
          <div className="flex-1 p-4 lg:p-8 animate-scale-in">
            {/* Page title */}
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <p className="text-[11px] text-gray-400 uppercase tracking-widest">
                  Dashboard &rsaquo; {pageMeta?.title}
                </p>
                <div className="flex items-center gap-2 mt-0.5">
                  {pageMeta && <pageMeta.icon className={['h-5 w-5 flex-shrink-0', pageMeta.color].join(' ')} />}
                  <h1 className="text-lg font-bold text-gray-900">{pageMeta?.title}</h1>
                </div>
              </div>
              {isAdmin && currentPage === 'manuver' && (
                <button type="button" onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-xl border border-pln-border bg-white text-xs font-semibold text-gray-600 hover:bg-pln-surface hover:border-pln-blue hover:text-pln-blue transition-colors shadow-card flex-shrink-0">
                  <Zap className="h-3.5 w-3.5" /> Template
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

        {/* ─── Footer ──────────────────────────────────────────── */}
        <footer className="mt-auto flex-shrink-0 bg-pln-navy lg:bg-white lg:border-t lg:border-pln-border">
          <div className="lg:hidden px-4 py-3.5 flex items-center gap-3">
            <div className="flex items-center gap-2 flex-shrink-0">
              <Zap className="h-4 w-4 text-pln-yellow" />
              <span className="text-white font-bold text-xs uppercase leading-none">ULTG SBS</span>
            </div>
            <p className="text-white/40 text-[10px] flex-1 text-center">PLN · UPT Surabaya &copy; {now.getFullYear()}</p>
          </div>
          <div className="hidden lg:flex items-center justify-center px-8 py-3">
            <p className="text-[11px] text-gray-300 tracking-wide">
              PLN &middot; UPT Surabaya &middot; ULTG SBS &nbsp;&mdash;&nbsp; &copy; {now.getFullYear()}
            </p>
          </div>
        </footer>
      </div>

      {/* ─── Modals ───────────────────────────────────────────── */}
      <UserManagementModal open={userMgmtOpen} onClose={() => setUserMgmtOpen(false)}
        token={session?.token ?? ''} currentUserId={session?.userId ?? 0} />
      <ManuverTemplateModal open={manuverTemplateOpen} onClose={() => setManuverTemplateOpen(false)}
        data={dataMaster} onSave={updateDataMaster} />
      <DataMasterModal open={dmOpen} onClose={() => setDmOpen(false)}
        data={dataMaster} onSave={updateDataMaster} />
      <GatewaySettingsModal open={gwSettingsOpen} onClose={() => setGwSettingsOpen(false)}
        config={config} recipients={recipients} gatewayOnline={gatewayOnline} checking={checking}
        onSaveConfig={updateConfig} onSaveRecipients={updateGwRecipients} />
      <RecipientSelector open={recipientOpen} onClose={() => setRecipientOpen(false)}
        message={pendingMessage} recipients={recipients} gatewayOnline={gatewayOnline}
        onSendBulk={handleSendBulk}
        onOpenSettings={() => { setRecipientOpen(false); setGwSettingsOpen(true) }} />
    </div>
  )
}
