import { useState, useCallback } from 'react'
import { AlertTriangle, FileText, Database, Menu, X, Settings2, LogOut, History, Users, Zap } from 'lucide-react'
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
    activeColor: 'border-orange-500 text-orange-600',
  },
  {
    id: 'laporan' as TabType,
    label: 'Laporan Gangguan',
    shortLabel: 'Laporan',
    icon: FileText,
    activeColor: 'border-pln-blue text-pln-blue',
  },
  {
    id: 'riwayat' as TabType,
    label: 'Riwayat Gangguan',
    shortLabel: 'Riwayat',
    icon: History,
    activeColor: 'border-purple-500 text-purple-600',
  },
  {
    id: 'manuver' as TabType,
    label: 'Jurnal Manuver',
    shortLabel: 'Manuver',
    icon: Zap,
    activeColor: 'border-yellow-500 text-yellow-600',
  },
]

export default function App() {
  // ── All hooks must be called unconditionally ──────────────────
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

  // ── Guard: show login page if not authenticated ───────────────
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

  // Gateway status badge colour
  const gwBadgeClasses = !isConfigured
    ? 'bg-white/10 text-white/50 border-white/20'
    : gatewayOnline === true
    ? 'bg-green-500/20 text-green-300 border-green-500/30'
    : gatewayOnline === false
    ? 'bg-red-500/20 text-red-300 border-red-500/30'
    : 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30'

  const gwBadgeLabel = !isConfigured
    ? 'Gateway'
    : checking
    ? 'Mengecek...'
    : gatewayOnline === true
    ? `Gateway ✓`
    : gatewayOnline === false
    ? 'Gateway Offline'
    : 'Gateway'

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      {/* ─── Header ───────────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-pln-blue shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-14">
            <div className="flex items-center gap-3">
              <img src="/logo-harpro.png" alt="Logo" className="h-9 w-9 object-contain" />
              <div>
                <h1 className="text-white font-bold text-base leading-tight tracking-wide uppercase">Report ULTG SBS</h1>
                <p className="text-white/60 text-xs hidden sm:block uppercase tracking-wider">UPT Surabaya</p>
              </div>
            </div>

            {/* Desktop buttons */}
            <div className="hidden sm:flex items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setGwSettingsOpen(true)}
                    className={[
                      'flex items-center gap-1.5 h-8 px-3 rounded-lg border text-xs font-medium transition-colors',
                      gwBadgeClasses,
                    ].join(' ')}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    {gwBadgeLabel}
                    {isConfigured && config.from && (
                      <span className="opacity-70">({config.from})</span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDmOpen(true)}
                    className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
                  >
                    <Database className="h-4 w-4" />
                    Data Master
                  </button>

                  <button
                    type="button"
                    onClick={() => setUserMgmtOpen(true)}
                    className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
                  >
                    <Users className="h-4 w-4" />
                    Users
                  </button>

                  <div className="w-px h-5 bg-white/20 mx-1" />
                </>
              )}

              <button
                type="button"
                onClick={logout}
                title={`Logout (${session?.username ?? ''})`}
                className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-white/10 hover:bg-red-500/30 text-white text-sm font-medium transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden md:inline">{session?.username}</span>
              </button>
            </div>

            {/* Mobile hamburger */}
            <button
              type="button"
              className="sm:hidden h-9 w-9 flex items-center justify-center rounded-lg bg-white/10 text-white"
              onClick={() => setMobileMenuOpen(o => !o)}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown */}
        {mobileMenuOpen && (
          <div className="sm:hidden bg-pln-blue-dark border-t border-white/10 px-4 py-3 space-y-2 animate-fade-in">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => { setGwSettingsOpen(true); setMobileMenuOpen(false) }}
                  className="w-full flex items-center gap-2 h-10 px-3 rounded-lg bg-white/10 text-white text-sm"
                >
                  <Settings2 className="h-4 w-4" />
                  Pengaturan WA Gateway
                  <span className={['ml-auto text-xs px-2 py-0.5 rounded-full', gwBadgeClasses].join(' ')}>
                    {gwBadgeLabel}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => { setDmOpen(true); setMobileMenuOpen(false) }}
                  className="w-full flex items-center gap-2 h-10 px-3 rounded-lg bg-white/10 text-white text-sm"
                >
                  <Database className="h-4 w-4" />
                  Kelola Data Master
                </button>
                <button
                  type="button"
                  onClick={() => { setUserMgmtOpen(true); setMobileMenuOpen(false) }}
                  className="w-full flex items-center gap-2 h-10 px-3 rounded-lg bg-white/10 text-white text-sm"
                >
                  <Users className="h-4 w-4" />
                  Manajemen User
                </button>
              </>
            )}
            <button
              type="button"
              onClick={logout}
              className="w-full flex items-center gap-2 h-10 px-3 rounded-lg bg-red-500/20 text-red-300 text-sm"
            >
              <LogOut className="h-4 w-4" />
              Logout ({session?.username})
            </button>
          </div>
        )}
      </header>

      {/* ─── Tabs ─────────────────────────────────────────────── */}
      <div className="sticky top-14 z-30 bg-white border-b border-gray-200 shadow-sm">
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
                      ? tab.activeColor + ' bg-transparent border-current'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300',
                  ].join(' ')}
                >
                  <Icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{tab.label}</span>
                  <span className="sm:hidden">{tab.shortLabel}</span>
                </button>
              )
            })}
          </nav>
        </div>
      </div>

      {/* ─── Main ─────────────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {activeTab === 'deklarasi' && (
          <div className="animate-fade-in">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-gray-900">Deklarasi Gangguan</h2>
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

        {activeTab === 'riwayat' && (
          <div className="animate-fade-in">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-gray-900">Riwayat Gangguan</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Lihat, edit, atau hapus deklarasi gangguan yang tersimpan
              </p>
            </div>
            <RiwayatGangguan onEdit={handleEditGangguan} />
          </div>
        )}

        {activeTab === 'laporan' && (
          <div className="animate-fade-in">
            <div className="mb-5">
              <h2 className="text-lg font-semibold text-gray-900">Laporan Gangguan</h2>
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

        {activeTab === 'manuver' && (
          <div className="animate-fade-in">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Jurnal Manuver</h2>
                <p className="text-sm text-gray-500 mt-0.5">
                  Generate jurnal manuver pembebasan/penormalan tegangan
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setManuverTemplateOpen(true)}
                  className="flex items-center gap-1.5 h-9 px-3 rounded-xl border border-gray-300 text-sm text-gray-700 hover:bg-gray-50 transition-colors flex-shrink-0"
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

      {/* ─── Footer ───────────────────────────────────────────── */}
      <footer className="mt-12 py-6 border-t border-gray-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 text-center">
          <p className="text-xs text-gray-400">
            Report ULTG SBS &mdash; UPT Surabaya &copy; {new Date().getFullYear()}
          </p>
        </div>
      </footer>
    </div>
  )
}
