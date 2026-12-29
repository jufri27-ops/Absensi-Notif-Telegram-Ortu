import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Send, ShieldCheck, User, ArrowRight } from 'lucide-react';
import { SchoolProfile, Student, UserAccount, UserRole } from '../types';
import { normalizeNis } from '../data/seedData';

interface LoginViewProps {
  users: UserAccount[];
  parentAccounts?: UserAccount[];
  students: Student[];
  profile: SchoolProfile;
  onLogin: (user: UserAccount) => void;
  onRefreshFromServer?: () => Promise<{
    users: UserAccount[];
    parentAccounts?: UserAccount[];
    students: Student[];
  } | null>;
}

const ROLE_OPTIONS: { role: UserRole; label: string }[] = [
  { role: 'admin', label: 'Admin' },
  { role: 'guru', label: 'Guru' },
  { role: 'pos', label: 'Pos Scanner' },
  { role: 'kepsek', label: 'Kepala Sekolah' },
  { role: 'ortu', label: 'Orang Tua' },
];

export const LoginView: React.FC<LoginViewProps> = ({
  users,
  parentAccounts,
  students,
  profile,
  onLogin,
  onRefreshFromServer,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSelectRole = (role: UserRole) => {
    setSelectedRole(role);
    setError('');
    setUsername('');
    setPassword('');
  };

  const findStudentByNis = (
    nisInput: string,
    studentList: Student[],
    parentList?: UserAccount[],
  ): Student | undefined => {
    const target = normalizeNis(nisInput).toLowerCase();
    if (!target) return undefined;
    const fromStudents = studentList.find((s) => normalizeNis(s.nis).toLowerCase() === target);
    if (fromStudents) return fromStudents;
    const fromParentAcc = parentList?.find(
      (acc) => normalizeNis(acc.username).toLowerCase() === target,
    );
    if (!fromParentAcc) return undefined;
    const linked = studentList.find((s) => s.id === fromParentAcc.studentId);
    if (linked && normalizeNis(linked.nis).toLowerCase() === target) return linked;
    return undefined;
  };

  const loginAsParentStudent = (student: Student, matchedParent?: UserAccount): boolean => {
    if (student.status === 'alumni' || (matchedParent && !matchedParent.active)) {
      setError(
        `Akun ${student.name} (Alumni Kelas ${student.graduatedFromClass || student.kelas}) telah lulus/keluar dan tidak dapat login kembali.`,
      );
      return false;
    }
    const cleanNis = normalizeNis(student.nis);
    onLogin({
      id: `ortu-${student.id}`,
      username: cleanNis,
      password: cleanNis,
      name: student.parentName.trim() || `Orang Tua ${student.name}`,
      role: 'ortu',
      assignedClass: student.kelas,
      studentId: student.id,
      active: true,
    });
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    const u = normalizeNis(username);
    const p = normalizeNis(password);

    if (!u || !p) {
      setError('Username dan password wajib diisi.');
      return;
    }

    let activeUsers = users;
    let activeStudents = students;
    let activeParents = parentAccounts;

    if (onRefreshFromServer) {
      setIsSubmitting(true);
      try {
        const latest = await onRefreshFromServer();
        if (latest) {
          activeUsers = latest.users;
          activeStudents = latest.students;
          activeParents = latest.parentAccounts;
        }
      } finally {
        setIsSubmitting(false);
      }
    }

    if (selectedRole === 'ortu') {
      const studentByUser = findStudentByNis(u, activeStudents, activeParents);
      if (!studentByUser) {
        setError('NIS siswa tidak ditemukan. Pastikan NIS aktif sudah didaftarkan dan disimpan oleh Admin.');
        return;
      }
      if (normalizeNis(studentByUser.nis).toLowerCase() !== p.toLowerCase()) {
        setError('Password tidak sesuai. Orang tua login menggunakan NIS siswa yang sama sebagai Username & Password.');
        return;
      }
      const linkedParent = activeParents?.find((acc) => acc.studentId === studentByUser.id);
      loginAsParentStudent(studentByUser, linkedParent);
      return;
    }

    const matched = activeUsers.find(
      (acc) => acc.role === selectedRole && acc.username.trim() === u && acc.password.trim() === p,
    );
    if (matched) {
      if (!matched.active) {
        setError('Akun Anda sedang dinonaktifkan/dikunci oleh Administrator. Silakan hubungi Admin sekolah.');
        return;
      }
      onLogin(matched);
      return;
    }

    // Jika orang tua lupa memindahkan tab peran (misal masih di tab Admin) lalu memasukkan NIS sebagai Username & Password
    if (u.toLowerCase() === p.toLowerCase()) {
      const parentStudent = findStudentByNis(u, activeStudents, activeParents);
      if (parentStudent) {
        const linkedParent = activeParents?.find((acc) => acc.studentId === parentStudent.id);
        setSelectedRole('ortu');
        loginAsParentStudent(parentStudent, linkedParent);
        return;
      }
    }

    setError('Username atau password tidak sesuai untuk peran yang dipilih.');
  };

  return (
    <div className="min-h-screen bg-[#F4F7FE] flex items-center justify-center p-4 lg:p-8">
      <div className="w-full max-w-5xl bg-white rounded-3xl shadow-[0_24px_60px_-15px_rgba(22,44,117,0.16)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Hero Panel */}
        <div className="lg:col-span-6 relative bg-gradient-to-br from-[#122668] via-[#1B3791] to-[#3B63F6] p-8 lg:p-10 text-white flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur-sm border border-white/20 flex items-center justify-center">
                {profile.logoUrl ? (
                  <img src={profile.logoUrl} alt={profile.name} className="w-8 h-8 object-contain rounded-lg" referrerPolicy="no-referrer" />
                ) : (
                  <Send className="w-5 h-5 text-white" />
                )}
              </div>
              <div>
                <div className="font-bold text-lg tracking-tight leading-tight">HadirGo TG</div>
                <div className="text-xs text-blue-100/90">Presensi · Notif Telegram · QR</div>
              </div>
            </div>

            <h1 className="text-3xl font-bold leading-tight tracking-tight" style={{ textWrap: 'balance' }}>
              Presensi Siswa Otomatis Terhubung Telegram Ortu
            </h1>
            <p className="mt-3 text-sm text-blue-100/90 leading-relaxed max-w-md">
              {profile.name} · Catat waktu masuk dan pulang siswa menggunakan QR Code 2D, Barcode 1D, maupun alat scan USB/Bluetooth dengan notifikasi real-time.
            </p>
          </div>

          <div className="mt-8 rounded-2xl overflow-hidden border border-white/15 bg-white/10 shadow-lg">
            <img
              src="/src/assets/images/hero_telegram_attendance_1798384790449.jpg"
              alt="Ilustrasi kartu ID QR siswa dan notifikasi Telegram"
              referrerPolicy="no-referrer"
              className="w-full h-52 object-cover"
            />
          </div>

          <div className="mt-6 flex items-center gap-2 text-xs text-blue-100/80">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>NPSN {profile.npsn}</span>
            <span>·</span>
            <span className="truncate">{profile.address}</span>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-6 p-7 lg:p-10 flex flex-col justify-center">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-[#0F172A] tracking-tight">Masuk ke Akun</h2>
            <p className="text-sm text-slate-500 mt-1">
              Pilih peran pengguna dan masukkan kredensial Anda.
            </p>
          </div>

          {/* Role Selector Tabs */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 bg-[#F1F5F9] p-1.5 rounded-2xl mb-6">
            {ROLE_OPTIONS.map((opt) => {
              const active = selectedRole === opt.role;
              return (
                <button
                  key={opt.role}
                  type="button"
                  onClick={() => handleSelectRole(opt.role)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#2563EB] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {opt.role === 'kepsek' ? 'Kepsek' : opt.role === 'pos' ? 'Pos Scan' : opt.role === 'ortu' ? 'Ortu' : opt.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {selectedRole === 'ortu' ? 'Username (NIS Siswa)' : 'Username'}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="off"
                  placeholder={selectedRole === 'ortu' ? 'Masukkan NIS siswa' : 'Masukkan username'}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {selectedRole === 'ortu' ? 'Password (NIS Siswa)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder={selectedRole === 'ortu' ? 'Masukkan NIS siswa' : 'Masukkan password'}
                  className="w-full pl-10 pr-11 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Tampilkan password"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] hover:from-[#1D4ED8] hover:to-[#4338CA] disabled:opacity-70 disabled:cursor-wait text-white text-sm font-semibold shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <span>{isSubmitting ? 'Memeriksa Akun...' : 'Masuk Dashboard'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Neutral security note (no default credentials exposed) */}
          <div className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-500 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            <span>
              {selectedRole === 'ortu'
                ? 'Masukkan NIS siswa aktif sebagai username dan password untuk memantau kehadiran anak.'
                : 'Masukkan username dan password resmi yang telah didaftarkan dan disimpan oleh Administrator sekolah.'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
