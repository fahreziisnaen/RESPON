import React, { useState, useEffect, useCallback } from 'react'
import { X, Plus, Pencil, Trash2, Check, Eye, EyeOff, Users, RefreshCw, ShieldCheck, User } from 'lucide-react'
import { listUsers, createUser, updateUser, deleteUser } from '../lib/users-api'
import type { UserRecord, UserRole } from '../types'

interface UserManagementModalProps {
  open: boolean
  onClose: () => void
  token: string
  currentUserId: number
}

const ROLE_BADGE: Record<UserRole, string> = {
  admin: 'bg-purple-100 text-purple-700 border-purple-200',
  user:  'bg-blue-50 text-blue-600 border-blue-200',
}

const ROLE_ICON: Record<UserRole, React.ReactNode> = {
  admin: <ShieldCheck className="h-3 w-3" />,
  user:  <User className="h-3 w-3" />,
}

function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full border ${ROLE_BADGE[role]}`}>
      {ROLE_ICON[role]}
      {role === 'admin' ? 'Admin' : 'User'}
    </span>
  )
}

export const UserManagementModal: React.FC<UserManagementModalProps> = ({
  open, onClose, token, currentUserId,
}) => {
  const [users, setUsers]             = useState<UserRecord[]>([])
  const [loading, setLoading]         = useState(true)
  const [showAddForm, setShowAddForm] = useState(false)
  const [editingId, setEditingId]     = useState<number | null>(null)
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null)
  const [deleting, setDeleting]       = useState(false)
  const [submitting, setSubmitting]   = useState(false)
  const [formError, setFormError]     = useState('')

  // Add form state
  const [addUsername, setAddUsername] = useState('')
  const [addPassword, setAddPassword] = useState('')
  const [addRole, setAddRole]         = useState<UserRole>('user')
  const [showAddPw, setShowAddPw]     = useState(false)

  // Edit form state
  const [editUsername, setEditUsername] = useState('')
  const [editRole, setEditRole]         = useState<UserRole>('user')
  const [editPassword, setEditPassword] = useState('')
  const [showEditPw, setShowEditPw]     = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    const data = await listUsers(token)
    setUsers(data)
    setLoading(false)
  }, [token])

  useEffect(() => {
    if (open) refresh()
  }, [open, refresh])

  const resetAddForm = () => {
    setAddUsername(''); setAddPassword(''); setAddRole('user')
    setShowAddPw(false); setFormError('')
  }

  const handleAdd = async () => {
    if (!addUsername.trim() || !addPassword) {
      setFormError('Username dan password wajib diisi')
      return
    }
    setSubmitting(true)
    setFormError('')
    const result = await createUser(token, { username: addUsername.trim(), password: addPassword, role: addRole })
    setSubmitting(false)
    if ('error' in result) { setFormError(result.error); return }
    resetAddForm()
    setShowAddForm(false)
    refresh()
  }

  const startEdit = (u: UserRecord) => {
    setEditingId(u.id)
    setEditUsername(u.username)
    setEditRole(u.role)
    setEditPassword('')
    setShowEditPw(false)
    setFormError('')
  }

  const handleEdit = async () => {
    if (!editUsername.trim()) { setFormError('Username wajib diisi'); return }
    setSubmitting(true)
    setFormError('')
    const payload: { username: string; role: UserRole; password?: string } = {
      username: editUsername.trim(),
      role: editRole,
    }
    if (editPassword) payload.password = editPassword
    const result = await updateUser(token, editingId!, payload)
    setSubmitting(false)
    if ('error' in result) { setFormError(result.error); return }
    setEditingId(null)
    refresh()
  }

  const handleDelete = async (id: number) => {
    setDeleting(true)
    const result = await deleteUser(token, id)
    setDeleting(false)
    if (result.error) { setFormError(result.error); return }
    setDeleteConfirmId(null)
    refresh()
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-12 bg-black/50 animate-fade-in">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg flex flex-col max-h-[80vh]">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-pln-blue" />
            <h2 className="text-base font-semibold text-gray-900">Manajemen User</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { resetAddForm(); setShowAddForm(v => !v) }}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-pln-blue text-white text-xs font-medium hover:bg-pln-blue/90 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah User
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 flex items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Global error */}
        {formError && (
          <div className="mx-5 mt-3 px-3 py-2 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 animate-fade-in">
            {formError}
          </div>
        )}

        {/* Add user form */}
        {showAddForm && (
          <div className="mx-5 mt-4 p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-3 animate-fade-in">
            <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">User Baru</p>
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Username"
                value={addUsername}
                onChange={e => setAddUsername(e.target.value)}
                className="h-9 rounded-lg border border-gray-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue"
              />
              <select
                value={addRole}
                onChange={e => setAddRole(e.target.value as UserRole)}
                className="h-9 rounded-lg border border-gray-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue"
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div className="relative">
              <input
                type={showAddPw ? 'text' : 'password'}
                placeholder="Password"
                value={addPassword}
                onChange={e => setAddPassword(e.target.value)}
                className="w-full h-9 rounded-lg border border-gray-300 px-3 pr-9 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue"
              />
              <button type="button" onClick={() => setShowAddPw(v => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showAddPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => { setShowAddForm(false); resetAddForm() }}
                className="h-8 px-3 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-gray-100">
                Batal
              </button>
              <button type="button" onClick={handleAdd} disabled={submitting}
                className="h-8 px-4 rounded-lg bg-pln-blue text-white text-xs font-medium hover:bg-pln-blue/90 disabled:opacity-50 flex items-center gap-1.5">
                {submitting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Simpan
              </button>
            </div>
          </div>
        )}

        {/* User list */}
        <div className="flex-1 overflow-y-auto p-5 space-y-2">
          {loading ? (
            <div className="flex items-center justify-center py-10 text-gray-400 text-sm gap-2">
              <RefreshCw className="h-4 w-4 animate-spin" /> Memuat...
            </div>
          ) : users.map(u => {
            const isEditing = editingId === u.id
            const isConfirmDelete = deleteConfirmId === u.id
            const isSelf = u.id === currentUserId

            return (
              <div key={u.id}
                className="border border-gray-200 rounded-xl overflow-hidden"
              >
                {/* Row */}
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-gray-900">{u.username}</span>
                      {isSelf && <span className="text-xs text-gray-400">(Anda)</span>}
                      <RoleBadge role={u.role} />
                    </div>
                    <p className="text-xs text-gray-400 mt-0.5">Dibuat: {u.created_at}</p>
                  </div>

                  {!isEditing && !isConfirmDelete && (
                    <div className="flex gap-1 flex-shrink-0">
                      <button type="button" onClick={() => startEdit(u)}
                        title="Edit" className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-amber-50 hover:text-amber-600 transition-colors">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      {!isSelf && (
                        <button type="button" onClick={() => { setDeleteConfirmId(u.id); setFormError('') }}
                          title="Hapus" className="h-7 w-7 flex items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 transition-colors">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {isConfirmDelete && (
                    <div className="flex items-center gap-2 flex-shrink-0 animate-fade-in">
                      <span className="text-xs text-red-600 font-medium">Hapus?</span>
                      <button type="button" onClick={() => handleDelete(u.id)} disabled={deleting}
                        className="h-7 px-3 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 disabled:opacity-50">
                        {deleting ? '...' : 'Ya'}
                      </button>
                      <button type="button" onClick={() => setDeleteConfirmId(null)}
                        className="h-7 px-3 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-gray-50">
                        Batal
                      </button>
                    </div>
                  )}
                </div>

                {/* Inline edit form */}
                {isEditing && (
                  <div className="px-4 pb-4 pt-0 bg-amber-50 border-t border-amber-100 space-y-3 animate-fade-in">
                    <div className="grid grid-cols-2 gap-3 mt-3">
                      <input
                        placeholder="Username"
                        value={editUsername}
                        onChange={e => setEditUsername(e.target.value)}
                        className="h-9 rounded-lg border border-gray-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue"
                      />
                      <select
                        value={editRole}
                        onChange={e => setEditRole(e.target.value as UserRole)}
                        className="h-9 rounded-lg border border-gray-300 px-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pln-blue"
                      >
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                      </select>
                    </div>
                    <div className="relative">
                      <input
                        type={showEditPw ? 'text' : 'password'}
                        placeholder="Password baru (kosongkan jika tidak diubah)"
                        value={editPassword}
                        onChange={e => setEditPassword(e.target.value)}
                        className="w-full h-9 rounded-lg border border-gray-300 px-3 pr-9 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue"
                      />
                      <button type="button" onClick={() => setShowEditPw(v => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                        {showEditPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button type="button" onClick={() => { setEditingId(null); setFormError('') }}
                        className="h-8 px-3 rounded-lg border border-gray-300 text-xs text-gray-600 hover:bg-gray-100">
                        Batal
                      </button>
                      <button type="button" onClick={handleEdit} disabled={submitting}
                        className="h-8 px-4 rounded-lg bg-pln-blue text-white text-xs font-medium hover:bg-pln-blue/90 disabled:opacity-50 flex items-center gap-1.5">
                        {submitting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        Simpan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
