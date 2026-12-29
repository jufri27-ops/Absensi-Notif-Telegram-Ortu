import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Save,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { UserAccount, UserRole } from '../types';

interface SecurityViewProps {
  users: UserAccount[];
  currentUser: UserAccount;
  onUpdateUsers: (nextUsers: UserAccount[]) => void;
  onUpdateCurrentUser: (next: UserAccount) => void;
}

function getPasswordStrength(password: string): { label: 'Lemah' | 'Sedang' | 'Kuat'; color: string } {
  const len = password.length;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);

  if (len >= 8 && hasLetter && hasDigit && hasSymbol) {
    return { label: 'Kuat', color: 'text-emerald-600' };
  }
  if (len >= 8 && hasLetter && hasDigit) {
    return { label: 'Kuat', color: 'text-emerald-600' };
  }
  if (len >= 6 && (hasLetter || hasDigit)) {
    return { label: 'Sedang', color: 'text-amber-600' };
  }
  return { label: 'Lemah', color: 'text-rose-600' };
}

function getRoleDisplay(role: UserRole): string {
  if (role === 'admin') return 'Admin';
  if (role === 'kepsek') return 'Kepala Sekolah';
  if (role === 'guru') return 'Guru Kelas';
  if (role === 'pos') return 'Pos Scanner';
  return 'Orang Tua';
}

export const SecurityView: React.FC<SecurityViewProps> = ({
  users,
  currentUser,
  onUpdateUsers,
  onUpdateCurrentUser,
}) => {
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Admin self credential change form
  const [adminUsername, setAdminUsername] = useState(currentUser.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showAdminPasswords, setShowAdminPasswords] = useState(false);

  // Table filter & visibility
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Quick reset modal
  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetValue, setResetValue] = useState('');
  const [showResetVal, setShowResetVal] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>('');

  const showToast = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4500);
  };

  const handleSaveAllAccounts = () => {
    const seen = new Set<string>();
    for (const acc of users) {
      const uname = acc.username.trim();
      const pass = acc.password.trim();
      if (!uname || !pass) {
        showToast('err', `Username atau password untuk "${acc.name}" tidak boleh kosong.`);
        return;
      }
      if (seen.has(uname)) {
        showToast('err', `Ditemukan username ganda "${uname}". Pastikan setiap akun memiliki username unik.`);
        return;
      }
      seen.add(uname);
    }
    const normalized = users.map((acc) => ({
      ...acc,
      username: acc.username.trim(),
      password: acc.password.trim(),
    }));
    onUpdateUsers(normalized);
    const syncedSelf = normalized.find((u) => u.id === currentUser.id);
    if (syncedSelf) {
      onUpdateCurrentUser(syncedSelf);
    }
    const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLastSavedAt(timeStr);
    showToast(
      'ok',
      `Seluruh ${normalized.length} akun berhasil disimpan (${timeStr}) dan aktif digunakan untuk login.`,
    );
  };

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.active).length;
    const locked = total - active;
    const weak = users.filter((u) => getPasswordStrength(u.password).label === 'Lemah').length;
    return { total, active, locked, weak };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (q) {
        return (
          u.name.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          (u.nip || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [users, search, roleFilter]);

  const handleSaveAdminCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    const nextUser = adminUsername.trim();
    if (!nextUser) {
      showToast('err', 'Username admin tidak boleh kosong.');
      return;
    }
    if (currentPassword !== currentUser.password) {
      showToast('err', 'Password saat ini tidak sesuai.');
      return;
    }
    const duplicate = users.some((u) => u.id !== currentUser.id && u.username === nextUser);
    if (duplicate) {
      showToast('err', `Username "${nextUser}" sudah digunakan akun lain.`);
      return;
    }
    let nextPass = currentUser.password;
    if (newPassword || confirmPassword) {
      if (newPassword.length < 4) {
        showToast('err', 'Password baru minimal 4 karakter.');
        return;
      }
      if (newPassword !== confirmPassword) {
        showToast('err', 'Konfirmasi password baru tidak cocok.');
        return;
      }
      nextPass = newPassword;
    }

    const updatedAccount: UserAccount = {
      ...currentUser,
      username: nextUser,
      password: nextPass,
    };
    onUpdateUsers(users.map((u) => (u.id === currentUser.id ? updatedAccount : u)));
    onUpdateCurrentUser(updatedAccount);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    showToast('ok', 'Username & password Admin berhasil diperbarui.');
  };

  const handleToggleActive = (target: UserAccount) => {
    if (target.role === 'admin' || target.id === currentUser.id) return;
    const nextActive = !target.active;
    onUpdateUsers(users.map((u) => (u.id === target.id ? { ...u, active: nextActive } : u)));
    showToast(
      'ok',
      nextActive
        ? `Akun ${target.name} (${target.username}) berhasil diaktifkan kembali.`
        : `Akun ${target.name} (${target.username}) dikunci/dinonaktifkan dan tidak dapat login.`,
    );
  };

  const handleConfirmResetPassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    const val = resetValue.trim();
    if (val.length < 4) {
      showToast('err', 'Password baru minimal 4 karakter.');
      return;
    }
    onUpdateUsers(users.map((u) => (u.id === resetTarget.id ? { ...u, password: val } : u)));
    if (resetTarget.id === currentUser.id) {
      onUpdateCurrentUser({ ...currentUser, password: val });
    }
    showToast('ok', `Password untuk ${resetTarget.name} (${resetTarget.username}) berhasil direset.`);
    setResetTarget(null);
    setResetValue('');
    setShowResetVal(false);
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Keamanan Akun</h1>
        <p className="text-sm text-slate-500 mt-1">
          Panel khusus Administrator untuk memperbarui kredensial Admin, memantau kekuatan password, serta mengunci atau mereset akses akun pengguna.
        </p>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Total Akun Terdaftar</div>
            <div className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-0.5">{stats.total}</div>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Akun Aktif</div>
            <div className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-0.5">{stats.active}</div>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Akun Dikunci / Nonaktif</div>
            <div className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-0.5">{stats.locked}</div>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500 text-white flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">Password Lemah (&lt;6 char)</div>
            <div className="text-2xl font-extrabold text-[#0F172A] tabular-nums mt-0.5">{stats.weak}</div>
          </div>
        </div>
      </div>

      {/* Update Admin Credentials Card */}
      <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#0F172A]">Ubah Username & Password Admin</h2>
              <p className="text-xs text-slate-500">Verifikasi password saat ini sebelum menyimpan perubahan kredensial Administrator.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowAdminPasswords((prev) => !prev)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
          >
            {showAdminPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showAdminPasswords ? 'Sembunyikan' : 'Tampilkan'} Sandi</span>
          </button>
        </div>

        <form onSubmit={handleSaveAdminCredentials} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Username Admin</label>
            <input
              required
              value={adminUsername}
              onChange={(e) => setAdminUsername(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password Saat Ini</label>
            <input
              required
              type={showAdminPasswords ? 'text' : 'password'}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Masukkan password lama"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru (Opsional)</label>
            <input
              type={showAdminPasswords ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 4 karakter"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Konfirmasi Password Baru</label>
            <input
              type={showAdminPasswords ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi password baru"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end pt-1">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              <span>Simpan Kredensial Admin</span>
            </button>
          </div>
        </form>
      </div>

      {/* Accounts Access Control Table */}
      <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Kontrol Akses & Keamanan Semua Akun</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau kekuatan sandi, kunci akun yang tidak digunakan, atau reset password pengguna secara langsung.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, atau NIP..."
              className="px-3.5 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl overflow-x-auto max-w-full">
              {([
                { id: 'all', label: 'Semua' },
                { id: 'admin', label: 'Admin' },
                { id: 'kepsek', label: 'Kepsek' },
                { id: 'guru', label: 'Guru' },
                { id: 'pos', label: 'Pos' },
              ] as const).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleFilter(r.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                    roleFilter === r.id ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                <th className="py-3 px-2.5 text-center w-9">No</th>
                <th className="py-3 px-2.5 whitespace-nowrap">Nama & NIP</th>
                <th className="py-3 px-2 whitespace-nowrap">Peran</th>
                <th className="py-3 px-2 whitespace-nowrap">Username</th>
                <th className="py-3 px-2 whitespace-nowrap">Password</th>
                <th className="py-3 px-2 whitespace-nowrap">Kekuatan</th>
                <th className="py-3 px-2 whitespace-nowrap">Status</th>
                <th className="py-3 px-2.5 text-right whitespace-nowrap">Aksi Keamanan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-400">
                    Tidak ada akun yang cocok dengan filter pencarian.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u, idx) => {
                  const strength = getPasswordStrength(u.password);
                  const isRevealed = Boolean(revealedIds[u.id]);
                  const isProtectedAdmin = u.role === 'admin' || u.id === currentUser.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-2.5 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                      <td className="py-2.5 px-2.5 whitespace-nowrap">
                        <div className="font-semibold text-[#0F172A]">{u.name}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {u.nip ? `NIP. ${u.nip}` : u.assignedClass ? `Wali Kelas ${u.assignedClass}` : '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 font-medium text-slate-700 whitespace-nowrap">
                        {getRoleDisplay(u.role)}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-slate-700 whitespace-nowrap">{u.username}</td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 font-mono text-slate-700">
                          <span>{isRevealed ? u.password : '•'.repeat(Math.min(Math.max(u.password.length, 4), 10))}</span>
                          <button
                            type="button"
                            onClick={() => toggleReveal(u.id)}
                            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title={isRevealed ? 'Sembunyikan' : 'Tampilkan'}
                          >
                            {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className={`font-bold ${strength.color}`}>{strength.label}</span>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className={`font-bold ${u.active ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {u.active ? 'Aktif' : 'Dikunci'}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setResetTarget(u);
                              setResetValue('');
                              setShowResetVal(false);
                            }}
                            className="px-2 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3.5 h-3.5 shrink-0" />
                            <span>Reset Sandi</span>
                          </button>
                          {!isProtectedAdmin && (
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className={`px-2 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                u.active
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {u.active ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 shrink-0" />
                                  <span>Kunci</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                                  <span>Aktifkan</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom-right Simpan Akun action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-500">
            {lastSavedAt
              ? `Terakhir disimpan pukul ${lastSavedAt} WIB · ${users.length} akun aktif tersinkron ke halaman login.`
              : `Total ${users.length} akun tersimpan. Klik Simpan Akun untuk memastikan seluruh kredensial aktif pada halaman login.`}
          </div>
          <button
            type="button"
            onClick={handleSaveAllAccounts}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Akun</span>
          </button>
        </div>
      </div>

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6">
            <div className="flex items-start justify-between gap-2 mb-4">
              <div>
                <h3 className="text-lg font-bold text-[#0F172A]">Reset Password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atur ulang password untuk <strong>{resetTarget.name}</strong> ({resetTarget.username}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmResetPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru</label>
                <div className="relative">
                  <input
                    required
                    type={showResetVal ? 'text' : 'password'}
                    value={resetValue}
                    onChange={(e) => setResetValue(e.target.value)}
                    placeholder="Minimal 4 karakter"
                    className="w-full px-3 py-2.5 pr-10 rounded-xl border border-slate-200 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetVal((p) => !p)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showResetVal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
