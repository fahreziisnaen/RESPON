import { useState, useCallback } from 'react'
import {
  AlertTriangle, FileText, Database, X, Settings2, LogOut,
  History, Users, Zap, Menu, ChevronRight,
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
import { useLocalStorage } from './hooks/useLocalStorage'
import { usePhillipGateway } from './hooks/usePhillipGateway'
import { useAuth } from './hooks/useAuth'
import { useSettings } from './hooks/useSettings'
import type { TabType, GatewayRecipient, SendOutcome, DeklarasiFormData } from './types'

const TAB_CONFIG = [
  {
    id: 'deklarasi' as TabType,
    label: 'Deklarasi Gangguan',
    shortLabel: 'Deklarasi',
    icon: AlertTriangle,
    color: 'text-orange-600',
    activePill: 'bg-orange-50 text-orange-600',
    activeBar: 'border-orange-500 text-orange-600',
  },
  {
    id: 'laporan' as TabType,
    label: 'Laporan Gangguan',
    shortLabel: 'Laporan',
    icon: FileText,
    color: 'text-pln-blue',
    activePill: 'bg-pln-blue-50 text-pln-blue',
    activeBar: 'border-pln-blue text-pln-blue',
  },
  {
    id: 'riwayat' as TabType,
    label: 'Riwayat Gangguan',
    shortLabel: 'Riwayat',
    icon: History,
    color: 'text-purple-600',
    activePill: 'bg-purple-50 text-purple-600',
    activeBar: 'border-purple-500 text-purple-600',
  },
  {
    id: 'manuver' as TabType,
    label: 'Jurnal Manuver',
    shortLabel: 'Manuver',
    icon: Zap,
    color: 'text-yellow-600',
    activePill: 'bg-yellow-50 text-yellow-600',
    activeBar: 'border-yellow-500 text-yellow-600',
  },
]

export default function App() {
  const { isAuthenticated, isAdmin, session, error: authError, loading: authLoading, login, logout, setError: setAuthError } = useAuth()
  const [activeTab, setActiveTab] = useLocalStorage<TabType>('pln_active_tab', 'deklarasi')
  const { gatewayConfig, recipients, dataMaster, updateGatewayConfig, updateRecipients, updateDataMaster } = useSettings()

  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingData, setEditingData] = useState<DeklarasiFormData | null>(null)
  const [dmOpen, setDmOpen] = useState(false)
  const [gwSettingsOpen, setGwSettingsOpen] = useState(false)
  const [userMgmtOpen, setUserMgmtOpen] = useState(false)
  const [manuverTemplateOpen, setManuverTemplateOpen] = useState(false)
  const [recipientOpen, setRecipientOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [pendingMessage, setPendingMessage] = useState('')

  const {
    config,
    gatewayOnline,
    checking,
    isConfigured,
    updateConfig,
    updateRecipients: updateGwRecipients,
    sendBulk,
  } = usePhillipGateway(gatewayConfig, recipients, updateGatewayConfig, updateRecipients)

  const handleEditGangguan = useCallback((id: number, data: DeklarasiFormData) => {
    setEditingId(id)
    setEditingData(data)
    setActiveTab('deklarasi')
  }, [setActiveTab])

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

  // Gateway pill state
  const gwDot = !isConfigured ? 'bg-gray-400'
    : checking ? 'bg-yellow-400 animate-pulse'
    : gatewayOnline === true ? 'bg-green-400'
    : 'bg-red-400'

  const gwLabel = !isConfigured ? 'Gateway'
    : checking ? 'Mengecek...'
    : gatewayOnline === true ? 'Online'
    : 'Offline'

  const activeTabCfg = TAB_CONFIG.find(t => t.id === activeTab)!

  return (
    <div className="min-h-screen bg-pln-surface font-sans">

      {/* ─── Header ───────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-pln-gradient shadow-header">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-14">

            {/* Brand */}
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-xl bg-white/15 flex items-center justify-center flex-shrink-0">
                <img src="/logo-harpro.png" alt="Logo" className="h-6 w-6 object-contain" />
              </div>
              <div>
                <h1 className="text-white font-bold text-sm leading-tight tracking-wide uppercase">
                  Report ULTG SBS
                </h1>
                <p className="text-white/55 text-[10px] uppercase tracking-widest hidden sm:block">
                  UPT Surabaya
                </p>
              </div>
            </div>

            {/* Desktop controls */}
            <div className="hidden sm:flex items-center gap-2">
              {isAdmin && (
                <>
                  {/* Gateway pill */}
                  <button
                    type="button"
                    onClick={() => setGwSettingsOpen(true)}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors border border-white/10"
                  >
                    <span className={['h-1.5 w-1.5 rounded-full flex-shrink-0', gwDot].join(' ')} />
                    <Settings2 className="h-3.5 w-3.5 opacity-70" />
                    {gwLabel}
                    {isConfigured && config.from && (
                      <span className="text-white/50">· {config.from}</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDmOpen(true)}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors border border-white/10"
                  >
                    <Database className="h-3.5 w-3.5" />
                    Data Master
                  </button>

                  <button
                    type="button"
                    onClick={() => setUserMgmtOpen(true)}
                    className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors border border-white/10"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Users
                  </button>

                  <div className="h-4 w-px bg-white/20 mx-1" />
                </>
              )}

              <button
                type="button"
                onClick={logout}
                title={`Logout (${session?.username ?? ''})`}
                className="flex items-center gap-1.5 h-8 px-3 rounded-full bg-white/10 hover:bg-red-500/30 text-white text-xs font-medium transition-colors border border-white/10"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{session?.username}</span>
              </button>
            </div>

            {/* Mobile right: gateway dot + hamburger */}
            <div className="flex sm:hidden items-center gap-2">
              {isConfigured && (
                <span className={['h-2 w-2 rounded-full flex-shrink-0', gwDot].join(' ')} title={gwLabel} />
              )}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(o => !o)}
                className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/10 text-white active:bg-white/20"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile slide-down menu */}
        {mobileMenuOpen && (
          <div className="sm:hidden border-t border-white/10 bg-pln-blue-dark animate-slide-down">
            <div className="px-4 py-3 space-y-1">
              {/* User row */}
              <div className="flex items-center gap-3 px-3 py-2.5 mb-1">
                <div className="h-8 w-8 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
                  <span className="text-white text-xs font-bold uppercase">
                    {session?.username?.charAt(0)}
                  </span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold">{session?.username}</p>
                  <p className="text-white/50 text-xs capitalize">{session?.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { logout(); setMobileMenuOpen(false) }}
                  className="flex items-center gap-1 h-7 px-2.5 rounded-lg bg-red-500/20 text-red-300 text-xs font-medium"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </div>

              {isAdmin && (
                <>
                  <MobileMenuButton
                    icon={<Settings2 className="h-4 w-4" />}
                    label="Pengaturan WA Gateway"
                    sub={gwLabel}
                    dot={gwDot}
                    onClick={() => { setGwSettingsOpen(true); setMobileMenuOpen(false) }}
                  />
                  <MobileMenuButton
                    icon={<Database className="h-4 w-4" />}
                    label="Kelola Data Master"
                    onClick={() => { setDmOpen(true); setMobileMenuOpen(false) }}
                  />
                  <MobileMenuButton
                    icon={<Users className="h-4 w-4" />}
                    label="Manajemen User"
                    onClick={() => { setUserMgmtOpen(true); setMobileMenuOpen(false) }}
                  />
                  {activeTab === 'manuver' && (
                    <MobileMenuButton
                      icon={<Zap className="h-4 w-4" />}
                      label="Template Manuver"
                      onClick={() => { setManuverTemplateOpen(true); setMobileMenuOpen(false) }}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* ─── Desktop Tab Bar ──────────────────────────────────── */}
      <div className="hidden sm:block sticky top-14 z-30 bg-white border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <nav className="flex -mb-px">
            {TAB_CONFIG.map(tab => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={[
                    'flex items-center gap-2 px-5 py-3.5 text-sm font-medium border-b-2 transition-colors min-h-[44px]',
                    active
                      ? tab.activeBar + ' bg-transparent border-current'
                      : 'border-transparent text-gray-400 hover:text-gray-600 hover:border-gray-200',
                  ].join(' ')}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </nav>
        </div>
      </div>

      {/* ─── Main Content ─────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 pb-24 sm:pb-8">

        {/* Mobile: page title strip */}
        <div className="sm:hidden flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className={['section-dot', activeTabCfg.activePill].join(' ')}>
              <activeTabCfg.icon className="h-3.5 w-3.5" />
            </div>
            <h2 className="text-base font-semibold text-gray-900">{activeTabCfg.label}</h2>
          </div>
          {/* Admin quick-action on Manuver tab */}
          {isAdmin && activeTab === 'manuver' && (
            <button
              type="button"
              onClick={() => setManuverTemplateOpen(true)}
              className="flex items-center gap-1 h-8 px-2.5 rounded-xl border border-gray-200 bg-white text-xs text-gray-600 shadow-card"
            >
              <Zap className="h-3.5 w-3.5 text-yellow-500" />
              Template
            </button>
          )}
        </div>

        {activeTab === 'deklarasi' && (
          <div className="animate-scale-in">
            {/* Desktop title */}
            <div className="hidden sm:block mb-5">
              <h2 className="text-lg font-bold text-gray-900">Deklarasi Gangguan</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Generate pesan WhatsApp deklarasi gangguan penghantar
              </p>
            </div>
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

        {activeTab === 'laporan' && (
          <div className="animate-scale-in">
            <div className="hidden sm:block mb-5">
              <h2 className="text-lg font-bold text-gray-900">Laporan Gangguan</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Generate laporan gangguan lengkap dengan indikasi dan kronologi
              </p>
            </div>
            <LaporanForm
              dataMaster={dataMaster}
              gatewayOnline={gatewayOnline}
              gatewayConfigured={isConfigured}
              onSendViaGateway={openRecipientSelector}
            />
          </div>
        )}

        {activeTab === 'riwayat' && (
          <div className="animate-scale-in">
            <div className="hidden sm:block mb-5">
              <h2 className="text-lg font-bold text-gray-900">Riwayat Gangguan</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Lihat, edit, atau hapus deklarasi gangguan yang tersimpan
              </p>
            </div>
            <RiwayatGangguan onEdit={handleEditGangguan} />
          </div>
        )}

        {activeTab === 'manuver' && (
          <div className="animate-scale-in">
            <div className="hidden sm:flex items-start justify-between mb-5">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Jurnal Manuver</h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  Generate jurnal manuver pembebasan/penormalan tegangan
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1.5 h-9 px-3 rounded-xl border border-gray-200 bg-white text-sm text-gray-700 hover:bg-gray-50 shadow-card transition-colors flex-shrink-0"
                >
                  <Zap className="h-4 w-4 text-yellow-500" />
                  Template Manuver
                </button>
              )}
            </div>
            <ManuverForm
              dataMaster={dataMaster}
              gatewayOnline={gatewayOnline}
              gatewayConfigured={isConfigured}
              onSendViaGateway={openRecipientSelector}
            />
          </div>
        )}
      </main>

      {/* ─── Mobile Bottom Navigation ─────────────────────────── */}
      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md shadow-nav bottom-nav"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 4px)' }}
      >
        <div className="grid grid-cols-4 h-16">
          {TAB_CONFIG.map(tab => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => { setActiveTab(tab.id); setMobileMenuOpen(false) }}
                className={[
                  'flex flex-col items-center justify-center gap-0.5 relative transition-all duration-150',
                  active ? tab.color : 'text-gray-400',
                ].join(' ')}
              >
                {/* Active indicator pill */}
                <div className={[
                  'h-8 px-5 flex items-center justify-center rounded-2xl transition-all duration-200',
                  active ? tab.activePill : '',
                ].join(' ')}>
                  <Icon className={['transition-all duration-200', active ? 'h-5 w-5' : 'h-4.5 w-4.5 h-[18px] w-[18px]'].join(' ')} />
                </div>
                <span className="text-[10px] font-medium leading-none tracking-tight">
                  {tab.shortLabel}
                </span>
              </button>
            )
          })}
        </div>
      </nav>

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

/* ── Mobile menu item helper ──────────────────────────────── */
function MobileMenuButton({
  icon, label, sub, dot, onClick,
}: {
  icon: React.ReactNode
  label: string
  sub?: string
  dot?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 h-11 px-3 rounded-xl bg-white/8 hover:bg-white/12 text-white text-sm transition-colors active:bg-white/20"
    >
      <span className="opacity-70">{icon}</span>
      <span className="flex-1 text-left font-medium text-sm">{label}</span>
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
