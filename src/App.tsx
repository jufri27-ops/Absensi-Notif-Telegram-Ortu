import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarDays,
  Code2,
  CreditCard,
  FileText,
  LayoutGrid,
  LogOut,
  Mail,
  Menu,
  ScanLine,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AcademicConfig,
  AppState,
  AttendanceRecord,
  AttendanceStatus,
  LeaveRequest,
  MessageTemplate,
  NavSection,
  ScheduleSettings,
  SchoolProfile,
  Student,
  TelegramLog,
  TelegramSettings,
  TemplateKey,
  UserAccount,
} from './types';
import {
  buildParentAccountsFromStudents,
  createInitialState,
  fetchServerState,
  formatLocalDate,
  formatTemplateMessage,
  getInitials,
  loadAppState,
  normalizeNis,
  saveAppState,
  STORAGE_KEY,
} from './data/seedData';
import { testFirestoreConnection } from './lib/firebase';
import {
  fetchCloudState,
  saveAcademicToCloud,
  saveTelegramToCloud,
  saveTemplatesToCloud,
  seedCloudFromLocal,
  subscribeLiveCloudCollections,
  syncCloudDiff,
} from './lib/firestoreSync';
import { LoginView } from './components/LoginView';
import { DashboardView } from './components/DashboardView';
import { ScannerView } from './components/ScannerView';
import { AcademicView } from './components/AcademicView';
import { StudentsView } from './components/StudentsView';
import { IdCardsView } from './components/IdCardsView';
import { ReportsView } from './components/ReportsView';
import { LeavesView } from './components/LeavesView';
import { SecurityView } from './components/SecurityView';
import { SettingsView } from './components/SettingsView';
import { AppsScriptView } from './components/AppsScriptView';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserAccount['role'][];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dasbor Utama', icon: LayoutGrid, roles: ['admin', 'guru', 'kepsek', 'ortu'] },
  { id: 'scanner', label: 'Scanner Pos', icon: ScanLine, roles: ['admin', 'pos'] },
  { id: 'academic', label: 'Tahun Ajaran & Kelas', icon: CalendarDays, roles: ['admin'] },
  { id: 'students', label: 'Siswa & TG Massal', icon: Users, roles: ['admin'] },
  { id: 'reports', label: 'Laporan Presensi', icon: FileText, roles: ['admin', 'guru', 'kepsek', 'ortu'] },
  { id: 'idcards', label: 'Cetak Kartu ID', icon: CreditCard, roles: ['admin'] },
  { id: 'leaves', label: 'Pengajuan Surat', icon: Mail, roles: ['admin', 'guru', 'kepsek', 'ortu'] },
  { id: 'security', label: 'Keamanan Akun', icon: ShieldCheck, roles: ['admin'] },
  { id: 'settings', label: 'Pengaturan Sistem', icon: Settings, roles: ['admin'] },
  { id: 'appsscript', label: 'Kode Apps Script', icon: Code2, roles: ['admin'] },
];

export default function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const [cloudReady, setCloudReady] = useState(false);

  const stateRef = useRef<AppState>(state);
  stateRef.current = state;
  const hasLocalDataRef = useRef<boolean>(
    typeof window !== 'undefined' && Boolean(window.localStorage.getItem(STORAGE_KEY)),
  );
  const lastCloudStateRef = useRef<AppState | null>(null);
  const applyingRemoteRef = useRef<boolean>(false);
  const pendingCloudSyncCountRef = useRef<number>(0);
  const isFirstEffectRef = useRef<boolean>(true);
  const lastFlushedStateRef = useRef<AppState | null>(null);

  const flushCloudState = (nextState: AppState) => {
    const prevSnapshot = lastCloudStateRef.current;
    lastFlushedStateRef.current = nextState;
    pendingCloudSyncCountRef.current += 1;
    saveAppState(nextState);
    void (async () => {
      try {
        if (!prevSnapshot) {
          await seedCloudFromLocal(nextState);
        } else {
          await syncCloudDiff(prevSnapshot, nextState);
        }
        lastCloudStateRef.current = nextState;
        setCloudReady(true);
      } catch (err) {
        console.error('Gagal menyinkronkan ke Firebase Firestore:', err);
      } finally {
        pendingCloudSyncCountRef.current = Math.max(0, pendingCloudSyncCountRef.current - 1);
      }
    })();
  };

  // Alias kept minimal for existing handlers
  const flushServerState = flushCloudState;

  // Startup: verify Firestore connection, load cloud data, or migrate existing local/server data once
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await testFirestoreConnection();
        const cloud = await fetchCloudState(stateRef.current);
        if (cancelled) return;

        if (cloud.initialized && cloud.state) {
          applyingRemoteRef.current = true;
          lastCloudStateRef.current = cloud.state;
          saveAppState(cloud.state);
          setState(cloud.state);
          setCloudReady(true);
        } else {
          // One-time migration only if Express server or this browser already has real saved data
          const serverFallback = await fetchServerState();
          const hasServerData = Boolean(serverFallback && serverFallback.exists && serverFallback.state);
          if (hasServerData || hasLocalDataRef.current) {
            const sourceState = hasServerData && serverFallback!.state
              ? serverFallback!.state
              : stateRef.current;
            await seedCloudFromLocal(sourceState);
            if (cancelled) return;
            applyingRemoteRef.current = true;
            lastCloudStateRef.current = sourceState;
            saveAppState(sourceState);
            setState(sourceState);
            setCloudReady(true);
          }
        }
      } catch (err) {
        console.error('Koneksi awal Firebase Firestore gagal, memakai cache lokal:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Attach live Firestore listeners once cloud database is ready
  useEffect(() => {
    if (!cloudReady) return;
    const unsubscribe = subscribeLiveCloudCollections(
      () => stateRef.current,
      (patch) => {
        if (pendingCloudSyncCountRef.current > 0) return;
        setState((prev) => {
          const merged: AppState = { ...prev, ...patch };
          applyingRemoteRef.current = true;
          lastCloudStateRef.current = merged;
          saveAppState(merged);
          return merged;
        });
      },
    );
    return unsubscribe;
  }, [cloudReady]);

  // Persist local changes to localStorage and sync diffs to Firestore
  useEffect(() => {
    saveAppState(state);
    if (isFirstEffectRef.current) {
      isFirstEffectRef.current = false;
      return;
    }
    if (applyingRemoteRef.current) {
      applyingRemoteRef.current = false;
      return;
    }
    if (lastFlushedStateRef.current === state) {
      return;
    }
    if (!cloudReady) {
      return;
    }
    const prevSnapshot = lastCloudStateRef.current;
    if (!prevSnapshot) return;
    const timer = window.setTimeout(() => {
      pendingCloudSyncCountRef.current += 1;
      void (async () => {
        try {
          await syncCloudDiff(prevSnapshot, state);
          lastCloudStateRef.current = state;
        } catch (err) {
          console.error('Gagal menyinkronkan perubahan ke Firestore:', err);
        } finally {
          pendingCloudSyncCountRef.current = Math.max(0, pendingCloudSyncCountRef.current - 1);
        }
      })();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state, cloudReady]);

  const handleRefreshFromServer = async (): Promise<AppState | null> => {
    try {
      const cloud = await fetchCloudState(stateRef.current);
      if (cloud.initialized && cloud.state) {
        applyingRemoteRef.current = true;
        lastCloudStateRef.current = cloud.state;
        pendingCloudSyncCountRef.current = 0;
        saveAppState(cloud.state);
        setState(cloud.state);
        setCloudReady(true);
        return cloud.state;
      }
      return null;
    } catch (err) {
      console.error('Gagal memuat akun terbaru dari Firestore:', err);
      return null;
    }
  };

  const allowedNavItems = useMemo(() => {
    if (!currentUser) return [];
    return NAV_ITEMS.filter((item) => item.roles.includes(currentUser.role));
  }, [currentUser]);

  const pendingLeaves = useMemo(() => {
    if (!currentUser) return [];
    return state.leaveRequests.filter((lv) => {
      if (lv.status !== 'Menunggu') return false;
      if (currentUser.role === 'guru' && currentUser.assignedClass) return lv.kelas === currentUser.assignedClass;
      if (currentUser.role === 'ortu' && currentUser.studentId) return lv.studentId === currentUser.studentId;
      return true;
    });
  }, [state.leaveRequests, currentUser]);

  const handleLogin = (user: UserAccount) => {
    setCurrentUser(user);
    setActiveNav(user.role === 'pos' ? 'scanner' : 'dashboard');
    setSearchQuery('');
    setMobileMenuOpen(false);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setNotifOpen(false);
    setMobileMenuOpen(false);
  };

  // Send Telegram message via server-side proxy when Bot Token is set, else log cleanly as Simulasi
  const dispatchTelegram = async (
    student: Student,
    statusType: AttendanceStatus,
    message: string,
  ): Promise<'Terkirim' | 'Simulasi' | 'Gagal'> => {
    const token = state.telegram.botToken.trim();
    const chatId = student.telegramChatId.trim();

    if (!token || !chatId || !state.telegram.autoSend) {
      return 'Simulasi';
    }
    try {
      const res = await fetch('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken: token, chatId, message }),
      });
      const data = (await res.json()) as { ok?: boolean };
      return data.ok ? 'Terkirim' : 'Gagal';
    } catch {
      return 'Gagal';
    }
  };

  const handleRecordScan = async (
    nis: string,
    method: AttendanceRecord['scanMethod'],
    modeOverride: 'auto' | 'masuk' | 'pulang',
  ) => {
    const student = state.students.find((s) => s.nis.trim() === nis.trim());
    if (!student) {
      return {
        ok: false,
        message: `NIS "${nis}" tidak ditemukan di data siswa.`,
      };
    }
    if (student.status === 'alumni') {
      return {
        ok: false,
        message: `${student.name} berstatus Alumni (Lulus/Keluar) dan tidak dapat melakukan presensi.`,
      };
    }

    const now = new Date();
    const today = formatLocalDate(now);
    const timeStr = now.toTimeString().slice(0, 8);
    const hhmm = timeStr.slice(0, 5);
    const existing = state.attendance.find((r) => r.studentId === student.id && r.date === today);

    const isPulang =
      modeOverride === 'pulang' ||
      (modeOverride === 'auto' && Boolean(existing && existing.timeIn && existing.timeIn !== '-'));

    if (isPulang && existing) {
      const msgPulang = formatTemplateMessage(state.templates.Pulang, {
        nama: student.name,
        nis: student.nis,
        kelas: student.kelas,
        tanggal: today,
        jam: timeStr,
        status: 'Pulang',
        sekolah: state.profile.name,
      });
      const delivery = await dispatchTelegram(student, 'Hadir', msgPulang);
      const log: TelegramLog = {
        id: `tg-${Date.now()}`,
        studentId: student.id,
        studentName: student.name,
        kelas: student.kelas,
        chatId: student.telegramChatId || '-',
        statusType: 'Hadir',
        message: msgPulang,
        deliveryStatus: delivery,
        sentAt: timeStr,
        date: today,
      };
      setState((prev) => ({
        ...prev,
        attendance: prev.attendance.map((r) =>
          r.id === existing.id ? { ...r, timeOut: timeStr, timestamp: now.getTime() } : r,
        ),
        telegramLogs: [log, ...prev.telegramLogs],
      }));
      return {
        ok: true,
        message: `Presensi PULANG tercatat untuk ${student.name}`,
        student,
        status: existing.status,
        action: 'Pulang' as const,
        time: timeStr,
        telegramStatus: delivery === 'Terkirim' ? 'Terkirim ke Telegram ortu' : delivery === 'Simulasi' ? 'Tercatat (Simulasi — isi Bot Token untuk kirim asli)' : 'Gagal terkirim',
      };
    }

    const status: AttendanceStatus = hhmm > state.schedule.lateCutoff ? 'Hadir Terlambat' : 'Hadir';
    const newRecord: AttendanceRecord = {
      id: existing?.id || `att-${today}-${student.id}`,
      studentId: student.id,
      nis: student.nis,
      studentName: student.name,
      kelas: student.kelas,
      date: today,
      timeIn: timeStr,
      timeOut: existing?.timeOut || '',
      status,
      scanMethod: method,
      note: status === 'Hadir Terlambat' ? `Melewati batas ${state.schedule.lateCutoff} WIB` : '',
      timestamp: now.getTime(),
    };

    const msg = formatTemplateMessage(state.templates[status], {
      nama: student.name,
      nis: student.nis,
      kelas: student.kelas,
      tanggal: today,
      jam: timeStr,
      status,
      sekolah: state.profile.name,
    });
    const delivery = await dispatchTelegram(student, status, msg);
    const log: TelegramLog = {
      id: `tg-${Date.now()}`,
      studentId: student.id,
      studentName: student.name,
      kelas: student.kelas,
      chatId: student.telegramChatId || '-',
      statusType: status,
      message: msg,
      deliveryStatus: delivery,
      sentAt: timeStr,
      date: today,
    };

    setState((prev) => ({
      ...prev,
      attendance: existing
        ? prev.attendance.map((r) => (r.id === existing.id ? newRecord : r))
        : [newRecord, ...prev.attendance],
      telegramLogs: [log, ...prev.telegramLogs],
    }));

    return {
      ok: true,
      message: `Presensi MASUK berhasil (${status})`,
      student,
      status,
      action: 'Masuk' as const,
      time: timeStr,
      telegramStatus:
        delivery === 'Terkirim'
          ? 'Terkirim ke Telegram ortu'
          : delivery === 'Simulasi'
          ? 'Tercatat (Simulasi — isi Bot Token di Pengaturan)'
          : 'Gagal terkirim',
    };
  };

  const handleSaveStudent = (student: Student) => {
    const cleanStudent: Student = {
      ...student,
      nis: normalizeNis(student.nis),
      parentName: student.parentName.trim() || 'Orang Tua/Wali',
    };
    const exists = state.students.some((s) => s.id === cleanStudent.id);
    const nextStudents = exists
      ? state.students.map((s) => (s.id === cleanStudent.id ? cleanStudent : s))
      : [...state.students, cleanStudent];
    const nextState: AppState = {
      ...state,
      students: nextStudents,
      parentAccounts: buildParentAccountsFromStudents(nextStudents),
    };
    setState(nextState);
    flushServerState(nextState);
  };

  const handleDeleteStudent = (id: string) => {
    const nextStudents = state.students.filter((s) => s.id !== id);
    const nextState: AppState = {
      ...state,
      students: nextStudents,
      parentAccounts: buildParentAccountsFromStudents(nextStudents),
    };
    setState(nextState);
    flushServerState(nextState);
  };

  const handleBulkAddStudents = (added: Student[]) => {
    const nextStudents = [...state.students];
    for (const raw of added) {
      const cleanNis = normalizeNis(raw.nis);
      if (!cleanNis) continue;
      const cleanStudent: Student = {
        ...raw,
        nis: cleanNis,
        name: raw.name.trim(),
        parentName: raw.parentName.trim() || 'Orang Tua/Wali',
        telegramChatId: raw.telegramChatId.trim(),
        status: 'aktif',
      };
      const existingIdx = nextStudents.findIndex(
        (s) => normalizeNis(s.nis).toLowerCase() === cleanNis.toLowerCase(),
      );
      if (existingIdx >= 0) {
        const existing = nextStudents[existingIdx];
        nextStudents[existingIdx] = {
          ...existing,
          ...cleanStudent,
          id: existing.id,
          photoUrl: cleanStudent.photoUrl || existing.photoUrl,
          cardThemeIndex: existing.cardThemeIndex ?? cleanStudent.cardThemeIndex,
          graduatedAt: undefined,
          graduatedFromClass: undefined,
        };
      } else {
        nextStudents.push(cleanStudent);
      }
    }
    const nextState: AppState = {
      ...state,
      students: nextStudents,
      parentAccounts: buildParentAccountsFromStudents(nextStudents),
    };
    setState(nextState);
    flushServerState(nextState);
  };

  const handleBulkUpdateTelegram = (entries: { nis: string; chatId: string }[]): number => {
    const map = new Map(entries.map((e) => [e.nis, e.chatId]));
    let count = 0;
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => {
        const nextId = map.get(s.nis);
        if (nextId) {
          count++;
          return { ...s, telegramChatId: nextId };
        }
        return s;
      }),
    }));
    return count;
  };

  const handleUpdateStudentPhoto = (studentId: string, photoUrl: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === studentId ? { ...s, photoUrl } : s)),
    }));
  };

  const handleSaveParentAccounts = (): { ok: boolean; count: number; message: string } => {
    const activeStudents = state.students.filter((s) => s.status !== 'alumni');
    const seenNis = new Set<string>();

    for (const s of activeStudents) {
      const cleanNis = normalizeNis(s.nis);
      if (!cleanNis) {
        return {
          ok: false,
          count: 0,
          message: `NIS untuk siswa "${s.name}" masih kosong. Lengkapi NIS terlebih dahulu sebelum menyimpan akun orang tua.`,
        };
      }
      if (seenNis.has(cleanNis.toLowerCase())) {
        return {
          ok: false,
          count: 0,
          message: `Ditemukan NIS ganda "${cleanNis}" (${s.name}). Pastikan setiap siswa aktif memiliki NIS unik.`,
        };
      }
      seenNis.add(cleanNis.toLowerCase());
    }

    const normalizedStudents = state.students.map((s) => ({
      ...s,
      nis: normalizeNis(s.nis),
      parentName: s.parentName.trim() || 'Orang Tua/Wali',
    }));

    const syncedParentAccounts = buildParentAccountsFromStudents(normalizedStudents);

    const nextState: AppState = {
      ...state,
      students: normalizedStudents,
      parentAccounts: syncedParentAccounts,
    };

    setState(nextState);
    flushServerState(nextState);

    const activeCount = syncedParentAccounts.filter((acc) => acc.active).length;
    const timeStr = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    return {
      ok: true,
      count: activeCount,
      message: `${activeCount} akun orang tua (Username & Password = NIS) berhasil disimpan pukul ${timeStr} WIB dan aktif untuk login di laptop, tablet, maupun HP.`,
    };
  };

  const handleGraduateClass = (kelas: string): number => {
    const today = formatLocalDate();
    let count = 0;
    setState((prev) => {
      const nextStudents = prev.students.map((s) => {
        if (s.kelas === kelas && s.status !== 'alumni') {
          count += 1;
          return {
            ...s,
            status: 'alumni' as const,
            graduatedAt: today,
            graduatedFromClass: s.kelas,
          };
        }
        return s;
      });
      return {
        ...prev,
        students: nextStudents,
        parentAccounts: buildParentAccountsFromStudents(nextStudents),
      };
    });
    return count;
  };

  const handleGraduateStudent = (studentId: string) => {
    const today = formatLocalDate();
    setState((prev) => {
      const nextStudents = prev.students.map((s) =>
        s.id === studentId
          ? { ...s, status: 'alumni' as const, graduatedAt: today, graduatedFromClass: s.kelas }
          : s,
      );
      return {
        ...prev,
        students: nextStudents,
        parentAccounts: buildParentAccountsFromStudents(nextStudents),
      };
    });
  };

  const handleGraduateStudents = (studentIds: string[]): number => {
    const idSet = new Set(studentIds);
    const today = formatLocalDate();
    let count = 0;
    setState((prev) => {
      const nextStudents = prev.students.map((s) => {
        if (idSet.has(s.id) && s.status !== 'alumni') {
          count += 1;
          return {
            ...s,
            status: 'alumni' as const,
            graduatedAt: today,
            graduatedFromClass: s.kelas,
          };
        }
        return s;
      });
      return {
        ...prev,
        students: nextStudents,
        parentAccounts: buildParentAccountsFromStudents(nextStudents),
      };
    });
    return count;
  };

  const handleCancelGraduateClass = (kelas: string): number => {
    let count = 0;
    setState((prev) => {
      const nextStudents = prev.students.map((s) => {
        const origin = s.graduatedFromClass || s.kelas;
        if (s.status === 'alumni' && origin === kelas) {
          count += 1;
          return {
            ...s,
            status: 'aktif' as const,
            graduatedAt: undefined,
            graduatedFromClass: undefined,
          };
        }
        return s;
      });
      return {
        ...prev,
        students: nextStudents,
        parentAccounts: buildParentAccountsFromStudents(nextStudents),
      };
    });
    return count;
  };

  const handlePromoteStudents = (studentIds: string[]): { promoted: number; graduated: number } => {
    const idSet = new Set(studentIds);
    const today = formatLocalDate();
    let promoted = 0;
    let graduated = 0;
    setState((prev) => {
      const nextStudents = prev.students.map((s) => {
        if (!idSet.has(s.id) || s.status === 'alumni') return s;
        const currNum = Number(s.kelas);
        if (currNum >= 12) {
          graduated += 1;
          return {
            ...s,
            status: 'alumni' as const,
            graduatedAt: today,
            graduatedFromClass: s.kelas,
            lastPromotionStatus: 'naik' as const,
          };
        }
        promoted += 1;
        return {
          ...s,
          kelas: String(currNum + 1),
          lastPromotionStatus: 'naik' as const,
        };
      });
      return {
        ...prev,
        students: nextStudents,
        parentAccounts: buildParentAccountsFromStudents(nextStudents),
      };
    });
    return { promoted, graduated };
  };

  const handleRetainStudents = (studentIds: string[]): number => {
    const idSet = new Set(studentIds);
    let count = 0;
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => {
        if (!idSet.has(s.id) || s.status === 'alumni') return s;
        count += 1;
        return {
          ...s,
          lastPromotionStatus: 'tidak_naik' as const,
        };
      }),
    }));
    return count;
  };

  const handleDeleteByClass = (kelas: string, onlyAlumni: boolean): number => {
    let removed = 0;
    setState((prev) => {
      const nextStudents = prev.students.filter((s) => {
        const matchClass = (s.graduatedFromClass || s.kelas) === kelas || s.kelas === kelas;
        const shouldRemove = onlyAlumni ? matchClass && s.status === 'alumni' : matchClass;
        if (shouldRemove) {
          removed += 1;
          return false;
        }
        return true;
      });
      return {
        ...prev,
        students: nextStudents,
        parentAccounts: buildParentAccountsFromStudents(nextStudents),
      };
    });
    return removed;
  };

  const handleRandomizeThemes = () => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => ({
        ...s,
        cardThemeIndex: Math.floor(Math.random() * 6),
      })),
    }));
  };

  const handleSubmitLeave = (req: LeaveRequest) => {
    setState((prev) => ({
      ...prev,
      leaveRequests: [req, ...prev.leaveRequests],
    }));
  };

  const handleUpdateLeaveReviewer = (
    leaveId: string,
    reviewer: 'Administrator' | 'Guru' | 'Kepsek',
  ) => {
    if (
      !currentUser ||
      (currentUser.role !== 'admin' && currentUser.role !== 'guru' && currentUser.role !== 'kepsek')
    ) {
      return;
    }
    setState((prev) => ({
      ...prev,
      leaveRequests: prev.leaveRequests.map((l) =>
        l.id === leaveId ? { ...l, reviewedBy: reviewer } : l,
      ),
    }));
  };

  const handleReviewLeave = (
    leaveId: string,
    decision: 'Disetujui' | 'Ditolak',
    reviewer?: 'Administrator' | 'Guru' | 'Kepsek',
  ) => {
    if (
      !currentUser ||
      (currentUser.role !== 'admin' && currentUser.role !== 'guru' && currentUser.role !== 'kepsek')
    ) {
      return;
    }
    const target = state.leaveRequests.find((l) => l.id === leaveId);
    if (!target) return;
    const defaultReviewer =
      currentUser.role === 'guru'
        ? 'Guru'
        : currentUser.role === 'kepsek'
        ? 'Kepsek'
        : 'Administrator';
    const reviewedBy = reviewer || defaultReviewer;
    const statusMapped: AttendanceStatus = target.type === 'Sakit' ? 'Sakit' : 'Ijin';
    setState((prev) => {
      const updatedLeaves = prev.leaveRequests.map((l) =>
        l.id === leaveId ? { ...l, status: decision, reviewedBy } : l,
      );
      if (decision !== 'Disetujui') {
        return { ...prev, leaveRequests: updatedLeaves };
      }
      const newAtt: AttendanceRecord = {
        id: `att-lv-${target.id}`,
        studentId: target.studentId,
        nis: target.nis,
        studentName: target.studentName,
        kelas: target.kelas,
        date: target.startDate,
        timeIn: '-',
        timeOut: '-',
        status: statusMapped,
        scanMethod: 'Surat Ortu',
        note: target.reason,
        timestamp: Date.now(),
      };
      const student = prev.students.find((s) => s.id === target.studentId);
      const log: TelegramLog | null = student
        ? {
            id: `tg-lv-${Date.now()}`,
            studentId: student.id,
            studentName: student.name,
            kelas: student.kelas,
            chatId: student.telegramChatId || '-',
            statusType: statusMapped,
            message: formatTemplateMessage(prev.templates[statusMapped], {
              nama: student.name,
              nis: student.nis,
              kelas: student.kelas,
              tanggal: target.startDate,
              jam: '-',
              status: statusMapped,
              sekolah: prev.profile.name,
              keterangan: target.reason,
            }),
            deliveryStatus: prev.telegram.botToken ? 'Terkirim' : 'Simulasi',
            sentAt: new Date().toTimeString().slice(0, 8),
            date: formatLocalDate(),
          }
        : null;
      return {
        ...prev,
        leaveRequests: updatedLeaves,
        attendance: [newAtt, ...prev.attendance],
        telegramLogs: log ? [log, ...prev.telegramLogs] : prev.telegramLogs,
      };
    });
  };

  const handleTestTelegramSend = async (
    chatId: string,
    message: string,
    botTokenOverride?: string,
  ) => {
    const token = (
      botTokenOverride !== undefined ? botTokenOverride : stateRef.current.telegram.botToken
    ).trim();
    const targetChatId = chatId
      .trim()
      .replace(/^(id\s*[:=]\s*|#)/i, '')
      .replace(/\s+/g, '');
    if (!token) {
      return {
        ok: false,
        errorCode: 'missing_token',
        detail: 'Isi Bot Token Telegram (@BotFather) terlebih dahulu lalu klik Kirim Tes kembali.',
      };
    }
    if (!targetChatId) {
      return {
        ok: false,
        errorCode: 'missing_chat_id',
        detail: 'Isi Chat ID Telegram tujuan uji coba terlebih dahulu.',
      };
    }

    const recordTestLog = (deliveryStatus: 'Terkirim' | 'Gagal') => {
      const sampleStudent = stateRef.current.students[0];
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const sentAt = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const log: TelegramLog = {
        id: `tg-test-${Date.now()}`,
        studentId: sampleStudent?.id || 'test-admin',
        studentName: sampleStudent?.name ? `[Uji Coba] ${sampleStudent.name}` : '[Uji Coba] Admin',
        kelas: sampleStudent?.kelas || '1',
        chatId: targetChatId,
        statusType: 'Hadir',
        message,
        deliveryStatus,
        sentAt,
        date: formatLocalDate(now),
      };
      setState((prev) => ({
        ...prev,
        telegramLogs: [log, ...prev.telegramLogs].slice(0, 300),
      }));
    };

    try {
      const res = await fetch('/api/telegram/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken: token, chatId: targetChatId, message }),
      });
      const rawText = await res.text();
      let data: { ok?: boolean; error?: string; errorCode?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { ok?: boolean; error?: string; errorCode?: string }) : {};
      } catch {
        data = { ok: false, error: 'Respons server proxy Telegram tidak valid.' };
      }
      if (res.ok && data.ok) {
        recordTestLog('Terkirim');
        return {
          ok: true,
          detail: `Pesan uji coba berhasil terkirim ke Chat ID ${targetChatId}!`,
        };
      }
      recordTestLog('Gagal');
      return {
        ok: false,
        errorCode: data.errorCode,
        detail:
          data.error ||
          'Periksa Bot Token dan pastikan penerima sudah menekan /start di bot serta menggunakan Chat ID Telegram.',
      };
    } catch {
      recordTestLog('Gagal');
      return {
        ok: false,
        errorCode: 'network_error',
        detail: 'Gagal menghubungi server proxy Telegram. Periksa koneksi internet Anda.',
      };
    }
  };

  const handleUpdateStudentTelegramId = (studentId: string, nextChatId: string) => {
    const cleaned = nextChatId
      .trim()
      .replace(/^(id\s*[:=]\s*|#)/i, '')
      .replace(/\s+/g, '');
    setState((prev) => {
      const students = prev.students.map((s) =>
        s.id === studentId ? { ...s, telegramChatId: cleaned } : s,
      );
      return {
        ...prev,
        students,
        parentAccounts: buildParentAccountsFromStudents(students),
      };
    });
  };

  if (!currentUser) {
    return (
      <LoginView
        users={state.users}
        parentAccounts={state.parentAccounts}
        students={state.students}
        profile={state.profile}
        onLogin={handleLogin}
        onRefreshFromServer={handleRefreshFromServer}
      />
    );
  }

  const roleLabel =
    currentUser.role === 'admin'
      ? 'Admin'
      : currentUser.role === 'kepsek'
      ? 'Kepala Sekolah'
      : currentUser.role === 'guru'
      ? `Guru Kelas ${currentUser.assignedClass}`
      : currentUser.role === 'pos'
      ? 'Pos Scanner'
      : 'Orang Tua';

  const todayStr = formatLocalDate();
  const todayScans = [...state.attendance]
    .filter((r) => r.date === todayStr)
    .sort((a, b) => b.timestamp - a.timestamp);

  return (
    <div className="min-h-screen flex bg-[#F4F7FE] text-[#0F172A]">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/45 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Navy Sidebar matching attached screenshot */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 h-screen w-[256px] shrink-0 bg-gradient-to-b from-[#162C75] via-[#132664] to-[#0E1E50] text-white flex flex-col justify-between p-4 z-50 transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="flex items-center justify-between px-2 pt-2 pb-6">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white text-[#162C75] flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
                {state.profile.logoUrl ? (
                  <img src={state.profile.logoUrl} alt="Logo" className="w-8 h-8 object-contain" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-bold text-base tracking-tight leading-tight truncate">HadirGo TG</div>
                <div className="text-[11px] text-blue-200/85 truncate">Presensi · Telegram · QR</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden text-blue-100 hover:text-white cursor-pointer"
              aria-label="Tutup menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Nav Links */}
          <nav className="space-y-1">
            {allowedNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-[#3B82F6] to-[#4F8EFF] text-white shadow-[0_8px_20px_-6px_rgba(59,130,246,0.6)]'
                      : 'text-blue-100/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Logout */}
        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-semibold text-blue-100/85 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar Akun</span>
        </button>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top White Bar matching attached screenshot */}
        <header className="no-print sticky top-0 z-30 bg-[#F4F7FE]/90 backdrop-blur-md px-5 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 min-w-0 max-w-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-10 h-10 rounded-xl bg-white shadow-sm flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama siswa, NIS, atau kelas..."
                className="w-full pl-11 pr-4 py-2.5 rounded-2xl bg-white shadow-[0_4px_14px_-6px_rgba(15,23,42,0.08)] text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Notification Bell Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="w-11 h-11 rounded-2xl bg-white shadow-[0_4px_14px_-6px_rgba(15,23,42,0.08)] flex items-center justify-center text-slate-600 hover:text-[#2563EB] relative cursor-pointer"
                aria-label="Notifikasi surat masuk"
              >
                <Bell className="w-5 h-5" />
                {pendingLeaves.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {pendingLeaves.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-100 p-4 z-50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-[#0F172A]">Surat Menunggu Persetujuan</span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-slate-400 cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  {pendingLeaves.length === 0 ? (
                    <p className="text-xs text-slate-400 py-3">Tidak ada surat yang menunggu.</p>
                  ) : (
                    <div className="space-y-2">
                      {pendingLeaves.slice(0, 4).map((lv) => (
                        <button
                          key={lv.id}
                          type="button"
                          onClick={() => {
                            setActiveNav('leaves');
                            setNotifOpen(false);
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 transition-colors cursor-pointer"
                        >
                          <div className="text-xs font-semibold text-[#0F172A]">{lv.studentName}</div>
                          <div className="text-[11px] text-slate-500">{lv.type} · Kelas {lv.kelas}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Account Card */}
            <div className="flex items-center gap-3 bg-white pl-2 pr-4 py-1.5 rounded-2xl shadow-[0_4px_14px_-6px_rgba(15,23,42,0.08)]">
              <div className="w-9 h-9 rounded-xl bg-[#2563EB] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {getInitials(currentUser.name)}
              </div>
              <div className="hidden sm:block leading-tight">
                <div className="text-sm font-bold text-[#0F172A] max-w-[160px] truncate">{currentUser.name}</div>
                <div className="text-xs text-slate-500">{roleLabel}</div>
              </div>
            </div>
          </div>
        </header>

        {/* Active View */}
        <main className="flex-1 px-5 lg:px-8 pb-10">
          {activeNav === 'dashboard' && (
            <DashboardView
              state={state}
              currentUser={currentUser}
              searchQuery={searchQuery}
              onNavigate={setActiveNav}
            />
          )}
          {activeNav === 'scanner' && (
            <ScannerView
              students={state.students.filter((s) => s.status !== 'alumni')}
              schedule={state.schedule}
              recentScans={todayScans}
              isAdmin={currentUser.role === 'admin'}
              onRecordScan={handleRecordScan}
            />
          )}
          {activeNav === 'academic' && currentUser.role === 'admin' && (
            <AcademicView
              state={state}
              onNavigate={setActiveNav}
              onPromoteStudents={handlePromoteStudents}
              onRetainStudents={handleRetainStudents}
              onGraduateStudents={handleGraduateStudents}
              onUpdateAcademic={async (academic: AcademicConfig) => {
                const nextState: AppState = { ...stateRef.current, academic };
                lastFlushedStateRef.current = nextState;
                saveAppState(nextState);
                setState(nextState);
                pendingCloudSyncCountRef.current += 1;
                try {
                  if (!lastCloudStateRef.current) {
                    await seedCloudFromLocal(nextState);
                  } else {
                    await saveAcademicToCloud(academic);
                  }
                  lastCloudStateRef.current = nextState;
                  setCloudReady(true);
                  return { ok: true, cloudSynced: true };
                } catch (err) {
                  console.error('Gagal menyimpan data akademik ke Firebase Firestore:', err);
                  return { ok: true, cloudSynced: false };
                } finally {
                  pendingCloudSyncCountRef.current = Math.max(0, pendingCloudSyncCountRef.current - 1);
                }
              }}
            />
          )}
          {activeNav === 'students' && (
            <StudentsView
              students={state.students}
              onSaveStudent={handleSaveStudent}
              onDeleteStudent={handleDeleteStudent}
              onBulkAddStudents={handleBulkAddStudents}
              onBulkUpdateTelegram={handleBulkUpdateTelegram}
              onGraduateClass={handleGraduateClass}
              onGraduateStudent={handleGraduateStudent}
              onGraduateStudents={handleGraduateStudents}
              onCancelGraduateClass={handleCancelGraduateClass}
              onDeleteByClass={handleDeleteByClass}
              onPromoteStudents={handlePromoteStudents}
              onRetainStudents={handleRetainStudents}
              onSaveParentAccounts={handleSaveParentAccounts}
            />
          )}
          {activeNav === 'reports' && (
            <ReportsView state={state} currentUser={currentUser} />
          )}
          {activeNav === 'idcards' && (
            <IdCardsView
              students={state.students.filter((s) => s.status !== 'alumni')}
              profile={state.profile}
              onUpdateStudentPhoto={handleUpdateStudentPhoto}
              onRandomizeThemes={handleRandomizeThemes}
            />
          )}
          {activeNav === 'leaves' && (
            <LeavesView
              state={state}
              currentUser={currentUser}
              onSubmitLeave={handleSubmitLeave}
              onReviewLeave={handleReviewLeave}
              onUpdateLeaveReviewer={handleUpdateLeaveReviewer}
            />
          )}
          {activeNav === 'security' && currentUser.role === 'admin' && (
            <SecurityView
              users={state.users}
              currentUser={currentUser}
              onUpdateUsers={(users: UserAccount[]) => {
                const nextState = { ...state, users };
                setState(nextState);
                flushServerState(nextState);
              }}
              onUpdateCurrentUser={(next: UserAccount) => setCurrentUser(next)}
            />
          )}
          {activeNav === 'settings' && (
            <SettingsView
              state={state}
              onUpdateProfile={(profile: SchoolProfile) => {
                const nextState = { ...state, profile };
                setState(nextState);
                flushServerState(nextState);
              }}
              onUpdateSchedule={(schedule: ScheduleSettings) => {
                const nextState = { ...state, schedule };
                setState(nextState);
                flushServerState(nextState);
              }}
              onUpdateTelegram={async (telegram: TelegramSettings) => {
                const nextState = { ...stateRef.current, telegram };
                lastFlushedStateRef.current = nextState;
                saveAppState(nextState);
                setState(nextState);
                flushServerState(nextState);
                pendingCloudSyncCountRef.current += 1;
                try {
                  if (!lastCloudStateRef.current) {
                    await seedCloudFromLocal(nextState);
                  } else {
                    await saveTelegramToCloud(telegram);
                  }
                  lastCloudStateRef.current = nextState;
                  setCloudReady(true);
                  return { ok: true, cloudSynced: true };
                } catch (err) {
                  console.error('Gagal menyimpan pengaturan Telegram ke Firebase Firestore:', err);
                  return { ok: true, cloudSynced: false };
                } finally {
                  pendingCloudSyncCountRef.current = Math.max(0, pendingCloudSyncCountRef.current - 1);
                }
              }}
              onUpdateTemplates={async (templates: Record<TemplateKey, MessageTemplate>) => {
                const nextState = { ...stateRef.current, templates };
                lastFlushedStateRef.current = nextState;
                saveAppState(nextState);
                setState(nextState);
                pendingCloudSyncCountRef.current += 1;
                try {
                  if (!lastCloudStateRef.current) {
                    await seedCloudFromLocal(nextState);
                  } else {
                    await saveTemplatesToCloud(templates);
                  }
                  lastCloudStateRef.current = nextState;
                  setCloudReady(true);
                  return { ok: true, cloudSynced: true };
                } catch (err) {
                  console.error('Gagal menyimpan template ke Firebase Firestore:', err);
                  return { ok: true, cloudSynced: false };
                } finally {
                  pendingCloudSyncCountRef.current = Math.max(0, pendingCloudSyncCountRef.current - 1);
                }
              }}
              onUpdateUsers={(users: UserAccount[]) => {
                const nextState = { ...state, users };
                setState(nextState);
                flushServerState(nextState);
              }}
              onRestoreState={(next: AppState) => {
                setState(next);
                flushServerState(next);
              }}
              onResetDemo={() => {
                const next = createInitialState();
                setState(next);
                flushServerState(next);
              }}
              onTestTelegramSend={handleTestTelegramSend}
              onUpdateStudentTelegramId={handleUpdateStudentTelegramId}
            />
          )}
          {activeNav === 'appsscript' && <AppsScriptView />}
        </main>
      </div>
    </div>
  );
}
