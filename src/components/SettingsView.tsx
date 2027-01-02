import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  DatabaseBackup,
  Download,
  ExternalLink,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Save,
  School,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  AppState,
  AttendanceStatus,
  CLASS_LIST,
  MessageTemplate,
  ScheduleSettings,
  SchoolProfile,
  TelegramSettings,
  TemplateKey,
  UserAccount,
  UserRole,
} from '../types';
import { formatLocalDate, formatTemplateMessage } from '../data/seedData';

interface SettingsViewProps {
  state: AppState;
  onUpdateProfile: (profile: SchoolProfile) => void;
  onUpdateSchedule: (schedule: ScheduleSettings) => void;
  onUpdateTelegram: (
    telegram: TelegramSettings,
  ) => Promise<{ ok: boolean; cloudSynced: boolean }> | void;
  onUpdateTemplates: (
    templates: Record<TemplateKey, MessageTemplate>,
  ) => Promise<{ ok: boolean; cloudSynced: boolean }> | void;
  onUpdateUsers: (users: UserAccount[]) => void;
  onRestoreState: (next: AppState) => void;
  onResetDemo: () => void;
  onTestTelegramSend: (
    chatId: string,
    message: string,
    botTokenOverride?: string,
  ) => Promise<{ ok: boolean; detail: string; errorCode?: string }>;
  onUpdateStudentTelegramId?: (studentId: string, chatId: string) => void;
}

type SettingsTab = 'school' | 'schedule' | 'telegram' | 'templates' | 'accounts' | 'backup';

const TEMPLATE_KEYS: TemplateKey[] = [
  'Hadir',
  'Hadir Terlambat',
  'Pulang',
  'Ijin',
  'Sakit',
  'Alfa',
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  onUpdateProfile,
  onUpdateSchedule,
  onUpdateTelegram,
  onUpdateTemplates,
  onUpdateUsers,
  onRestoreState,
  onResetDemo,
  onTestTelegramSend,
  onUpdateStudentTelegramId,
}) => {
  const [tab, setTab] = useState<SettingsTab>('school');
  const [notice, setNotice] = useState('');

  // School profile local state
  const [profileForm, setProfileForm] = useState<SchoolProfile>(state.profile);
  // Schedule local state
  const [scheduleForm, setScheduleForm] = useState<ScheduleSettings>(state.schedule);
  // Telegram local state
  const [telegramForm, setTelegramForm] = useState<TelegramSettings>(state.telegram);
  const [testChatId, setTestChatId] = useState(state.students[0]?.telegramChatId || '');
  const [testStatus, setTestStatus] = useState('');
  const [testingBot, setTestingBot] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [savingTelegram, setSavingTelegram] = useState(false);
  const [telegramSavedPopup, setTelegramSavedPopup] = useState<{
    open: boolean;
    title: string;
    message: string;
    cloudSynced: boolean;
    hasToken: boolean;
    botUsername: string;
    autoSend: boolean;
    schedules: { label: string; value: string }[];
  }>({
    open: false,
    title: 'Berhasil Tersimpan',
    message: '',
    cloudSynced: true,
    hasToken: false,
    botUsername: '',
    autoSend: true,
    schedules: [],
  });
  const [testSendPopup, setTestSendPopup] = useState<{
    open: boolean;
    variant: 'success' | 'error' | 'warning';
    title: string;
    message: string;
    chatId: string;
    botUsername: string;
    sentAt: string;
    errorCode?: string;
  }>({
    open: false,
    variant: 'success',
    title: 'Berhasil Terkirim',
    message: '',
    chatId: '',
    botUsername: '',
    sentAt: '',
  });
  const [detectingChats, setDetectingChats] = useState(false);
  const [detectedChats, setDetectedChats] = useState<
    Array<{ chatId: string; type: string; name: string; username?: string; lastMessage?: string; date: number }>
  >([]);
  const [detectedMessage, setDetectedMessage] = useState('');
  const [assignStudentMap, setAssignStudentMap] = useState<Record<string, string>>({});
  const [parentSearch, setParentSearch] = useState('');
  const [parentDraftIds, setParentDraftIds] = useState<Record<string, string>>({});
  const [savedParentFlashId, setSavedParentFlashId] = useState('');

  // Templates local state
  const [templatesForm, setTemplatesForm] = useState<Record<TemplateKey, MessageTemplate>>(state.templates);
  const [activeTplKey, setActiveTplKey] = useState<TemplateKey>('Hadir');
  const [savingTemplates, setSavingTemplates] = useState(false);
  const [templateSavedPopup, setTemplateSavedPopup] = useState<{
    open: boolean;
    title: string;
    message: string;
    cloudSynced: boolean;
    count: number;
  }>({ open: false, title: 'Berhasil Tersimpan', message: '', cloudSynced: true, count: TEMPLATE_KEYS.length });

  useEffect(() => {
    setTelegramForm(state.telegram);
  }, [state.telegram]);

  useEffect(() => {
    setTemplatesForm(state.templates);
  }, [state.templates]);

  useEffect(() => {
    if (!templateSavedPopup.open && !telegramSavedPopup.open && !testSendPopup.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (testSendPopup.open) {
          setTestSendPopup((prev) => ({ ...prev, open: false }));
        } else if (telegramSavedPopup.open) {
          setTelegramSavedPopup((prev) => ({ ...prev, open: false }));
        } else {
          setTemplateSavedPopup((prev) => ({ ...prev, open: false }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [templateSavedPopup.open, telegramSavedPopup.open, testSendPopup.open]);

  const handleSaveAllTemplates = async () => {
    if (savingTemplates) return;
    setSavingTemplates(true);
    try {
      const normalized = { ...templatesForm };
      for (const key of TEMPLATE_KEYS) {
        const current = templatesForm[key] || state.templates[key];
        normalized[key] = {
          key,
          title: String(current?.title || key).trim().slice(0, 60),
          emoji: String(current?.emoji || '📩').slice(0, 16),
          accentColor: String(current?.accentColor || '#2563EB').slice(0, 20),
          body: String(current?.body ?? '').slice(0, 2000),
        };
      }
      setTemplatesForm(normalized);
      const res = await onUpdateTemplates(normalized);
      const cloudSynced = res ? res.cloudSynced : true;
      setTemplateSavedPopup({
        open: true,
        title: 'Berhasil Tersimpan',
        message: cloudSynced
          ? 'Seluruh 6 template notifikasi Telegram telah berhasil disimpan dan disinkronkan ke cloud untuk semua perangkat.'
          : 'Seluruh 6 template notifikasi Telegram telah tersimpan di perangkat ini. Sinkronisasi cloud akan otomatis dilanjutkan saat koneksi kembali stabil.',
        cloudSynced,
        count: TEMPLATE_KEYS.length,
      });
      showNotice(`Seluruh ${TEMPLATE_KEYS.length} template notifikasi berhasil disimpan.`);
    } finally {
      setSavingTemplates(false);
    }
  };

  // Accounts state
  const [newUserRole, setNewUserRole] = useState<UserRole>('pos');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [newNip, setNewNip] = useState('');
  const [newClass, setNewClass] = useState('');
  const [classPopupTarget, setClassPopupTarget] = useState<'new' | string | null>(null);
  const [bulkTeachersText, setBulkTeachersText] = useState(
    'guru_1a, 123456, Dewi Anggraini S.Pd, 1\nguru_2a, 123456, Slamet Riyadi S.Pd, 2',
  );

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const handleImageFile = (file: File | undefined, cb: (dataUrl: string) => void) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => cb(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleTestBotToken = async () => {
    const trimmedToken = telegramForm.botToken.trim();
    if (!trimmedToken) {
      setTestStatus('Masukkan Bot Token Telegram dari @BotFather terlebih dahulu.');
      return;
    }
    setTestingBot(true);
    setTestStatus('');
    try {
      const res = await fetch('/api/telegram/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken: trimmedToken }),
      });
      const rawText = await res.text();
      let data: { ok?: boolean; result?: { username?: string }; error?: string } = {};
      try {
        data = rawText
          ? (JSON.parse(rawText) as { ok?: boolean; result?: { username?: string }; error?: string })
          : {};
      } catch {
        data = { ok: false, error: 'Respons server proxy Telegram tidak valid.' };
      }
      if (res.ok && data.ok && data.result?.username) {
        const handle = `@${data.result.username}`;
        setTelegramForm((prev) => ({ ...prev, botToken: trimmedToken, botUsername: handle }));
        setTestStatus(`Berhasil terhubung ke bot ${handle}!`);
      } else {
        setTestStatus(`Gagal: ${data.error || 'Token tidak valid'}`);
      }
    } catch {
      setTestStatus('Gagal menghubungi server proxy Telegram.');
    } finally {
      setTestingBot(false);
    }
  };

  const handleSaveTelegramSettings = async () => {
    if (savingTelegram) return;
    setSavingTelegram(true);
    try {
      const rawUsername = telegramForm.botUsername.trim();
      const normalizedUsername = rawUsername
        ? rawUsername.startsWith('@')
          ? rawUsername
          : `@${rawUsername}`
        : state.telegram.botUsername || '@HadirGoTG_Bot';

      const normalized: TelegramSettings = {
        ...telegramForm,
        botToken: telegramForm.botToken.trim().slice(0, 200),
        botUsername: normalizedUsername.slice(0, 80),
        autoSend: Boolean(telegramForm.autoSend),
        sendOnMasuk: Boolean(telegramForm.sendOnMasuk),
        sendOnPulang: Boolean(telegramForm.sendOnPulang),
        sendOnLeaveApproval: Boolean(telegramForm.sendOnLeaveApproval),
        scheduleMasuk: (telegramForm.scheduleMasuk || '07:10').slice(0, 10),
        scheduleAlfa: (telegramForm.scheduleAlfa || '08:30').slice(0, 10),
        schedulePulang: (telegramForm.schedulePulang || '13:30').slice(0, 10),
        scheduleRecap: (telegramForm.scheduleRecap || '14:00').slice(0, 10),
      };

      setTelegramForm(normalized);
      const res = await onUpdateTelegram(normalized);
      const cloudSynced = res ? res.cloudSynced : true;
      const hasToken = normalized.botToken.length > 0;

      setTelegramSavedPopup({
        open: true,
        title: 'Berhasil Tersimpan',
        message: cloudSynced
          ? hasToken
            ? 'Pengaturan API Bot Telegram dan jadwal notifikasi telah berhasil disimpan serta disinkronkan ke cloud untuk semua perangkat.'
            : 'Pengaturan jadwal dan identitas Bot Telegram berhasil disimpan ke cloud. Pastikan Bot Token dari @BotFather sudah terisi agar pengiriman otomatis berjalan.'
          : 'Pengaturan Telegram tersimpan di perangkat ini. Sinkronisasi cloud akan dilanjutkan otomatis saat koneksi kembali stabil.',
        cloudSynced,
        hasToken,
        botUsername: normalized.botUsername,
        autoSend: normalized.autoSend,
        schedules: [
          { label: 'Masuk', value: normalized.scheduleMasuk },
          { label: 'Alfa', value: normalized.scheduleAlfa },
          { label: 'Pulang', value: normalized.schedulePulang },
          { label: 'Rekap', value: normalized.scheduleRecap },
        ],
      });
      showNotice('Pengaturan API & jadwal Telegram berhasil disimpan.');
    } finally {
      setSavingTelegram(false);
    }
  };

  const handleSendTestMessage = async () => {
    if (sendingTest) return;
    const targetChatId = testChatId.trim();
    const activeToken = telegramForm.botToken.trim() || state.telegram.botToken.trim();
    const activeBotName = telegramForm.botUsername.trim() || '@HadirGoTG_Bot';
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const sentAt = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())} WIB`;

    if (!activeToken) {
      const msg = 'Masukkan Bot Token Telegram dari @BotFather terlebih dahulu sebelum mengirim pesan tes.';
      setTestStatus(msg);
      setTestSendPopup({
        open: true,
        variant: 'warning',
        title: 'Isian Belum Lengkap',
        message: msg,
        chatId: targetChatId || '-',
        botUsername: activeBotName,
        sentAt,
      });
      return;
    }

    if (!targetChatId) {
      const msg = 'Masukkan Chat ID Telegram tujuan uji coba terlebih dahulu.';
      setTestStatus(msg);
      setTestSendPopup({
        open: true,
        variant: 'warning',
        title: 'Isian Belum Lengkap',
        message: msg,
        chatId: '-',
        botUsername: activeBotName,
        sentAt,
      });
      return;
    }

    setSendingTest(true);
    setTestStatus('Mengirim pesan uji coba ke Telegram...');
    try {
      const sample = formatTemplateMessage(templatesForm.Hadir, {
        nama: state.students[0]?.name || 'Siswa Contoh',
        nis: state.students[0]?.nis || '20260101',
        kelas: state.students[0]?.kelas || '1',
        tanggal: formatLocalDate(),
        jam: `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
        status: 'Hadir',
        sekolah: profileForm.name,
      });
      const res = await onTestTelegramSend(targetChatId, sample, activeToken);
      setTestStatus(res.detail);
      setTestSendPopup({
        open: true,
        variant: res.ok ? 'success' : 'error',
        title: res.ok ? 'Berhasil Terkirim' : 'Gagal Terkirim',
        message: res.ok
          ? `Pesan uji coba dari ${activeBotName} telah berhasil dikirim ke Chat ID ${targetChatId}.`
          : res.detail,
        chatId: targetChatId,
        botUsername: activeBotName,
        sentAt,
        errorCode: res.errorCode,
      });
    } finally {
      setSendingTest(false);
    }
  };

  const handleDetectChats = async () => {
    const activeToken = telegramForm.botToken.trim() || state.telegram.botToken.trim();
    const activeBotName = telegramForm.botUsername.trim() || '@HadirGoTG_Bot';
    if (!activeToken) {
      setDetectedMessage('Masukkan Bot Token Telegram (@BotFather) terlebih dahulu untuk mendeteksi Chat ID.');
      return;
    }
    setDetectingChats(true);
    setDetectedMessage('Membaca daftar akun/grup yang sudah menekan /start pada bot...');
    try {
      const res = await fetch('/api/telegram/updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ botToken: activeToken }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        error?: string;
        chats?: Array<{ chatId: string; type: string; name: string; username?: string; lastMessage?: string; date: number }>;
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { ok: false, error: 'Respons server proxy Telegram tidak valid.' };
      }

      if (!res.ok || !data.ok) {
        setDetectedChats([]);
        setDetectedMessage(data.error || 'Gagal membaca daftar Chat ID dari Telegram.');
        return;
      }

      const list = Array.isArray(data.chats) ? data.chats : [];
      setDetectedChats(list);
      if (list.length === 0) {
        setDetectedMessage(
          `Belum ada pengguna yang menekan /start pada ${activeBotName}. Klik "Buka ${activeBotName}", tekan START (/start) di Telegram, lalu klik "Deteksi Chat ID" lagi.`,
        );
      } else {
        setDetectedMessage(`Ditemukan ${list.length} Chat ID aktif yang sudah menghubungi ${activeBotName}. Klik "Pakai untuk Tes" atau simpan langsung ke data siswa.`);
      }
    } catch {
      setDetectedChats([]);
      setDetectedMessage('Gagal menghubungi server proxy Telegram. Periksa koneksi internet Anda.');
    } finally {
      setDetectingChats(false);
    }
  };

  const handleSaveParentChatIdInline = (studentId: string, rawChatId: string) => {
    if (!onUpdateStudentTelegramId) return;
    const cleaned = rawChatId
      .trim()
      .replace(/^(id\s*[:=]\s*|#)/i, '')
      .replace(/\s+/g, '');
    onUpdateStudentTelegramId(studentId, cleaned);
    setParentDraftIds((prev) => ({ ...prev, [studentId]: cleaned }));
    setSavedParentFlashId(studentId);
    const targetStudent = state.students.find((s) => s.id === studentId);
    showNotice(
      cleaned
        ? `ID Telegram orang tua ${targetStudent?.name || 'siswa'} berhasil disimpan (${cleaned}).`
        : `ID Telegram orang tua ${targetStudent?.name || 'siswa'} berhasil dikosongkan.`,
    );
    window.setTimeout(() => {
      setSavedParentFlashId((curr) => (curr === studentId ? '' : curr));
    }, 2200);
  };

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUsername.trim() || !newPassword.trim()) return;
    const assigned = newClass || undefined;
    const acc: UserAccount = {
      id: `u-${Date.now()}`,
      username: newUsername.trim(),
      password: newPassword.trim(),
      name: newName.trim() || newUsername.trim(),
      nip: newNip.trim() || undefined,
      role: newUserRole,
      assignedClass: assigned,
      active: true,
    };
    onUpdateUsers([...state.users, acc]);
    setNewUsername('');
    setNewPassword('');
    setNewName('');
    setNewNip('');
    setNewClass('');
    showNotice(
      assigned
        ? `Akun ${acc.username} (${acc.role}) berhasil ditambahkan sebagai Wali Kelas ${assigned} dan otomatis terhubung ke laporan Kelas ${assigned}.`
        : `Akun ${acc.username} (${acc.role}) berhasil ditambahkan.`,
    );
  };

  const handleUpdateUserCred = (id: string, field: 'username' | 'password' | 'nip', value: string) => {
    onUpdateUsers(state.users.map((u) => (u.id === id ? { ...u, [field]: value } : u)));
  };

  const handleAssignClassFromPopup = (kelasVal: string) => {
    if (!classPopupTarget) return;
    if (classPopupTarget === 'new') {
      setNewClass(kelasVal);
      if (kelasVal && newUserRole === 'pos') {
        // Keep user's chosen role intact while assigning the class
      }
    } else {
      const targetUser = state.users.find((u) => u.id === classPopupTarget);
      onUpdateUsers(
        state.users.map((u) =>
          u.id === classPopupTarget ? { ...u, assignedClass: kelasVal || undefined } : u,
        ),
      );
      if (targetUser) {
        showNotice(
          kelasVal
            ? `${targetUser.name} diatur sebagai Wali Kelas ${kelasVal} (otomatis tercetak di laporan Kelas ${kelasVal}).`
            : `Penugasan wali kelas untuk ${targetUser.name} dihapus.`,
        );
      }
    }
    setClassPopupTarget(null);
  };

  const handleDeleteUser = (id: string) => {
    const target = state.users.find((u) => u.id === id);
    if (!target || target.role === 'admin') return;
    onUpdateUsers(state.users.filter((u) => u.id !== id));
    showNotice(`Akun ${target.username} telah dihapus.`);
  };

  const handleBulkTeachers = () => {
    const lines = bulkTeachersText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const added: UserAccount[] = [];
    lines.forEach((line, idx) => {
      const [u, p, n, k, nipVal] = line.split(/[,\t;]/).map((x) => x.trim());
      if (!u || !p) return;
      added.push({
        id: `u-bulk-${Date.now()}-${idx}`,
        username: u,
        password: p,
        name: n || u,
        nip: nipVal || undefined,
        role: 'guru',
        assignedClass: CLASS_LIST.includes(k as (typeof CLASS_LIST)[number]) ? k : '1',
        active: true,
      });
    });
    if (added.length > 0) {
      onUpdateUsers([...state.users, ...added]);
      showNotice(`${added.length} akun guru berhasil ditambahkan secara massal.`);
    }
  };

  const handleDownloadBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup-hadirgo-tg-${formatLocalDate()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice('File backup JSON berhasil diunduh.');
  };

  const handleRestoreFile = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as AppState;
        if (Array.isArray(parsed.students) && Array.isArray(parsed.users)) {
          onRestoreState(parsed);
          showNotice('Backup berhasil dipulihkan!');
        } else {
          showNotice('Format file backup tidak valid.');
        }
      } catch {
        showNotice('Gagal membaca file JSON backup.');
      }
    };
    reader.readAsText(file);
  };

  const activeTpl = templatesForm[activeTplKey];
  const tplPreview = formatTemplateMessage(activeTpl, {
    nama: state.students[0]?.name || 'Ahmad Fauzi Pratama',
    nis: state.students[0]?.nis || '20260101',
    kelas: state.students[0]?.kelas || '1',
    tanggal: formatLocalDate(),
    jam: '06:42:15',
    status: activeTpl.key,
    sekolah: profileForm.name,
    keterangan: activeTpl.key === 'Sakit' ? 'Demam ringan' : 'Acara keluarga',
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Pengaturan Sistem</h1>
        <p className="text-sm text-slate-500 mt-1">
          Kelola profil sekolah, jam masuk/pulang, API Key Telegram, template notifikasi, akun pengguna, dan backup data.
        </p>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          {notice}
        </div>
      )}

      {/* Horizontal Settings Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl shadow-sm w-fit max-w-full overflow-x-auto">
        {([
          { id: 'school', label: 'Profil Sekolah', icon: School },
          { id: 'schedule', label: 'Jam Masuk & Pulang', icon: Clock },
          { id: 'telegram', label: 'API Telegram', icon: KeyRound },
          { id: 'templates', label: 'Template Notif', icon: Bell },
          { id: 'accounts', label: 'Akun Admin/Guru/Pos', icon: Users },
          { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup },
        ] as const).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap cursor-pointer ${
                tab === item.id ? 'bg-[#2563EB] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Profil Sekolah */}
      {tab === 'school' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4 max-w-3xl">
          <h2 className="text-lg font-bold text-[#0F172A]">Profil Sekolah & Kop Laporan</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekolah</label>
              <input value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NPSN</label>
              <input value={profileForm.npsn} onChange={(e) => setProfileForm({ ...profileForm, npsn: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap Sekolah</label>
              <input value={profileForm.address} onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kepala Sekolah</label>
              <input value={profileForm.principalName} onChange={(e) => setProfileForm({ ...profileForm, principalName: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NIP Kepala Sekolah</label>
              <input value={profileForm.principalNip} onChange={(e) => setProfileForm({ ...profileForm, principalNip: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Website</label>
              <input value={profileForm.website} onChange={(e) => setProfileForm({ ...profileForm, website: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Telepon</label>
              <input value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor WA Sekolah</label>
              <input value={profileForm.whatsapp} onChange={(e) => setProfileForm({ ...profileForm, whatsapp: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor Telegram Sekolah</label>
              <input
                value={profileForm.telegram || ''}
                onChange={(e) => setProfileForm({ ...profileForm, telegram: e.target.value })}
                placeholder="Contoh: 6281234567890 atau @username"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200">
              <label className="block text-xs font-semibold text-slate-700 mb-2">Unggah Logo Sekolah</label>
              {profileForm.logoUrl && <img src={profileForm.logoUrl} alt="Logo Sekolah" className="h-14 object-contain mb-2" />}
              <input type="file" accept="image/*" onChange={(e) => handleImageFile(e.target.files?.[0], (url) => setProfileForm({ ...profileForm, logoUrl: url }))} className="text-xs w-full" />
            </div>
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200">
              <label className="block text-xs font-semibold text-slate-700 mb-2">Unggah Tanda Tangan Kepsek</label>
              {profileForm.signatureUrl && <img src={profileForm.signatureUrl} alt="TTD Kepsek" className="h-14 object-contain mb-2" />}
              <input type="file" accept="image/*" onChange={(e) => handleImageFile(e.target.files?.[0], (url) => setProfileForm({ ...profileForm, signatureUrl: url }))} className="text-xs w-full" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onUpdateProfile(profileForm);
              showNotice('Profil sekolah berhasil disimpan.');
            }}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Profil Sekolah</span>
          </button>
        </div>
      )}

      {/* Jam Masuk & Pulang */}
      {tab === 'schedule' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-4 max-w-xl">
          <h2 className="text-lg font-bold text-[#0F172A]">Pengaturan Jam Masuk & Pulang</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mulai Masuk (WIB)</label>
              <input type="time" value={scheduleForm.checkInStart} onChange={(e) => setScheduleForm({ ...scheduleForm, checkInStart: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Batas Terlambat (WIB)</label>
              <input type="time" value={scheduleForm.lateCutoff} onChange={(e) => setScheduleForm({ ...scheduleForm, lateCutoff: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mulai Pulang (WIB)</label>
              <input type="time" value={scheduleForm.checkOutStart} onChange={(e) => setScheduleForm({ ...scheduleForm, checkOutStart: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mode Scanner Bawaan</label>
            <select value={scheduleForm.activeScanMode} onChange={(e) => setScheduleForm({ ...scheduleForm, activeScanMode: e.target.value as ScheduleSettings['activeScanMode'] })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
              <option value="auto">Otomatis (Scan pertama = Masuk, kedua = Pulang)</option>
              <option value="masuk">Hanya Presensi Masuk</option>
              <option value="pulang">Hanya Presensi Pulang</option>
            </select>
          </div>
          <button
            type="button"
            onClick={() => {
              onUpdateSchedule(scheduleForm);
              showNotice('Jadwal jam masuk & pulang berhasil disimpan.');
            }}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>Simpan Jam Presensi</span>
          </button>
        </div>
      )}

      {/* API Key Telegram */}
      {tab === 'telegram' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-5 max-w-3xl">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Pengaturan API Key Bot Telegram & Jadwal Kirim</h2>
            <p className="text-xs text-slate-500 mt-1">
              Masukkan Token Bot dari @BotFather agar Telegram sekolah dapat mengirim pesan real-time langsung ke Telegram orang tua siswa.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bot Token Telegram (@BotFather)</label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={telegramForm.botToken}
                  onChange={(e) => setTelegramForm({ ...telegramForm, botToken: e.target.value })}
                  placeholder="Contoh: 7123456789:AAHxxxxxxxxxxxxxxxxxxxx"
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => void handleTestBotToken()}
                  disabled={testingBot}
                  className="px-4 py-2 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Cek Bot
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Username Bot Sekolah</label>
              <input value={telegramForm.botUsername} onChange={(e) => setTelegramForm({ ...telegramForm, botUsername: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={telegramForm.autoSend} onChange={(e) => setTelegramForm({ ...telegramForm, autoSend: e.target.checked })} className="w-4 h-4 accent-blue-600" />
                <span>Kirim Notifikasi Otomatis Real-Time</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jadwal Notif Masuk</label>
              <input type="time" value={telegramForm.scheduleMasuk} onChange={(e) => setTelegramForm({ ...telegramForm, scheduleMasuk: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jadwal Notif Alfa</label>
              <input type="time" value={telegramForm.scheduleAlfa} onChange={(e) => setTelegramForm({ ...telegramForm, scheduleAlfa: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jadwal Notif Pulang</label>
              <input type="time" value={telegramForm.schedulePulang} onChange={(e) => setTelegramForm({ ...telegramForm, schedulePulang: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jadwal Rekap Harian</label>
              <input type="time" value={telegramForm.scheduleRecap} onChange={(e) => setTelegramForm({ ...telegramForm, scheduleRecap: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono" />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#F0F9FF] border border-sky-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-sky-900">Uji Coba Kirim Pesan ke Telegram Orang Tua</div>
              {telegramForm.botUsername.trim().replace(/^@+/, '') && (
                <a
                  href={`https://t.me/${telegramForm.botUsername.trim().replace(/^@+/, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-sky-200 hover:bg-sky-50 text-[11px] font-semibold text-sky-700"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Buka @{telegramForm.botUsername.trim().replace(/^@+/, '')}</span>
                </a>
              )}
            </div>

            <div className="text-[11px] text-sky-800/90 leading-relaxed">
              Syarat Telegram: penerima wajib membuka bot sekolah dan menekan <strong>START (/start)</strong> terlebih dahulu agar pesan dapat masuk. Gunakan tombol <strong>Deteksi Chat ID</strong> agar angka ID terisi akurat tanpa salah ketik.
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2">
              <input
                value={testChatId}
                onChange={(e) => setTestChatId(e.target.value)}
                placeholder="Chat ID angka Telegram (cth: 1234567890 atau -100...)"
                className="px-3 py-2 rounded-xl border border-sky-200 bg-white text-sm font-mono"
              />
              <button
                type="button"
                onClick={() => void handleDetectChats()}
                disabled={detectingChats || sendingTest}
                className="px-3.5 py-2 rounded-xl bg-white border border-sky-300 hover:bg-sky-50 disabled:opacity-65 text-sky-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${detectingChats ? 'animate-spin' : ''}`} />
                <span>{detectingChats ? 'Mendeteksi...' : 'Deteksi Chat ID'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSendTestMessage()}
                disabled={sendingTest || testingBot}
                className="px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-65 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTest ? 'Mengirim...' : 'Kirim Tes'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-sky-800">Pilih cepat dari siswa:</span>
              <select
                value=""
                onChange={(e) => {
                  const chosen = state.students.find((s) => s.id === e.target.value);
                  if (chosen && chosen.telegramChatId) {
                    setTestChatId(chosen.telegramChatId);
                    setTestStatus(`Chat ID orang tua ${chosen.name} (${chosen.telegramChatId}) dipilih untuk uji coba.`);
                  }
                }}
                className="px-2.5 py-1 rounded-lg border border-sky-200 bg-white text-[11px] font-medium text-slate-700 max-w-full"
              >
                <option value="">-- Pilih siswa yang sudah punya ID Telegram --</option>
                {state.students
                  .filter((s) => s.status !== 'alumni' && s.telegramChatId.trim())
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} (Kls {s.kelas}) — {s.telegramChatId}
                    </option>
                  ))}
              </select>
            </div>

            {testStatus && <div className="text-xs font-medium text-sky-900">{testStatus}</div>}

            {(detectedMessage || detectedChats.length > 0) && (
              <div className="rounded-xl bg-white border border-sky-200 p-3 space-y-2.5">
                {detectedMessage && (
                  <div className="text-[11px] font-medium text-slate-700 leading-relaxed">{detectedMessage}</div>
                )}
                {detectedChats.length > 0 && (
                  <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                    {detectedChats.map((chat) => {
                      const targetStudentId = assignStudentMap[chat.chatId] || '';
                      return (
                        <div key={chat.chatId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#0F172A] truncate">
                              {chat.name} {chat.username ? <span className="font-normal text-slate-500">({chat.username})</span> : null}
                            </div>
                            <div className="text-[11px] font-mono text-sky-700">
                              ID: {chat.chatId} · <span className="text-slate-500">{chat.type}</span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setTestChatId(chat.chatId);
                                setTestStatus(`Chat ID ${chat.chatId} (${chat.name}) siap digunakan. Klik "Kirim Tes".`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Pakai untuk Tes
                            </button>
                            {onUpdateStudentTelegramId && (
                              <div className="flex items-center gap-1">
                                <select
                                  value={targetStudentId}
                                  onChange={(e) =>
                                    setAssignStudentMap((prev) => ({ ...prev, [chat.chatId]: e.target.value }))
                                  }
                                  className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] text-slate-700 max-w-[140px]"
                                >
                                  <option value="">Simpan ke siswa...</option>
                                  {state.students
                                    .filter((s) => s.status !== 'alumni')
                                    .map((s) => (
                                      <option key={s.id} value={s.id}>
                                        {s.name} (Kls {s.kelas})
                                      </option>
                                    ))}
                                </select>
                                {targetStudentId && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      handleSaveParentChatIdInline(targetStudentId, chat.chatId);
                                      setAssignStudentMap((prev) => ({ ...prev, [chat.chatId]: '' }));
                                    }}
                                    className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Simpan
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {onUpdateStudentTelegramId && (
            <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-[#0F172A]">Daftar Input ID Telegram Orang Tua Siswa</div>
                  <div className="text-[11px] text-slate-500">
                    Masukkan atau perbarui Chat ID Telegram orang tua siswa lainnya langsung di sini (otomatis tersinkron ke Firebase).
                  </div>
                </div>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={parentSearch}
                    onChange={(e) => setParentSearch(e.target.value)}
                    placeholder="Cari nama/NIS/kelas..."
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs w-44"
                  />
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-200/80 rounded-xl bg-white border border-slate-200">
                {state.students
                  .filter((s) => s.status !== 'alumni')
                  .filter((s) => {
                    const q = parentSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.name.toLowerCase().includes(q) ||
                      s.nis.toLowerCase().includes(q) ||
                      s.kelas.toLowerCase().includes(q) ||
                      s.parentName.toLowerCase().includes(q) ||
                      s.telegramChatId.toLowerCase().includes(q)
                    );
                  })
                  .map((s) => {
                    const draftVal = parentDraftIds[s.id] !== undefined ? parentDraftIds[s.id] : s.telegramChatId;
                    const dirty = draftVal.trim() !== s.telegramChatId.trim();
                    const justSaved = savedParentFlashId === s.id;
                    return (
                      <div key={s.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#0F172A] truncate">
                            {s.name} <span className="text-slate-400 font-normal">· Kls {s.kelas}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Wali: {s.parentName || '-'} · NIS {s.nis}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            value={draftVal}
                            onChange={(e) => setParentDraftIds((prev) => ({ ...prev, [s.id]: e.target.value }))}
                            placeholder="Chat ID angka"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono w-36"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveParentChatIdInline(s.id, draftVal)}
                            disabled={!dirty && !justSaved}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                              justSaved
                                ? 'bg-emerald-600 text-white'
                                : dirty
                                  ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                                  : 'bg-slate-100 text-slate-400 cursor-default'
                            }`}
                          >
                            {justSaved ? 'Tersimpan' : 'Simpan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTestChatId(draftVal.trim());
                              setTestStatus(`Chat ID ${s.name} (${draftVal.trim() || '-'}) dimasukkan ke kolom uji coba.`);
                            }}
                            disabled={!draftVal.trim()}
                            className="px-2 py-1.5 rounded-lg bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-40 text-sky-700 text-[11px] font-semibold cursor-pointer"
                            title="Gunakan ID ini di kolom Kirim Tes"
                          >
                            Tes
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleSaveTelegramSettings()}
            disabled={savingTelegram}
            className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-65 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingTelegram ? 'Menyimpan...' : 'Simpan Pengaturan Telegram'}</span>
          </button>
        </div>
      )}

      {/* Templates Notifikasi */}
      {tab === 'templates' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#0F172A]">Template Notifikasi Telegram Otomatis</h2>
            <p className="text-xs text-slate-500 mt-1">
              Sesuaikan pesan dengan variabel dinamis: <span className="font-mono text-slate-700">{'{nama} {nis} {kelas} {tanggal} {jam} {status} {sekolah} {keterangan}'}</span>
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {TEMPLATE_KEYS.map((key) => {
              const tpl = templatesForm[key];
              const active = activeTplKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTplKey(key)}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                    active ? 'border-blue-500 bg-blue-50/70 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xl mb-1">{tpl.emoji}</div>
                  <div className="text-xs font-bold text-[#0F172A]">{key}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">{activeTpl.emoji}</span>
                <span className="font-bold text-sm text-[#0F172A]">Edit Template: {activeTpl.title}</span>
              </div>
              <textarea
                rows={8}
                value={activeTpl.body}
                onChange={(e) =>
                  setTemplatesForm({
                    ...templatesForm,
                    [activeTplKey]: { ...activeTpl, body: e.target.value },
                  })
                }
                className="w-full p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 text-xs font-mono text-slate-800 leading-relaxed"
              />
              <button
                type="button"
                onClick={() => void handleSaveAllTemplates()}
                disabled={savingTemplates}
                className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-65 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{savingTemplates ? 'Menyimpan...' : 'Simpan Semua Template'}</span>
              </button>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-500 mb-2">Pratinjau Pesan Telegram Orang Tua:</div>
              <div className="rounded-2xl bg-gradient-to-br from-[#0EA5E9]/15 to-[#6366F1]/10 p-5 border border-sky-100">
                <div className="bg-white rounded-2xl rounded-tl-sm p-4 shadow-sm max-w-sm">
                  <div className="text-xs font-bold text-[#0284C7] mb-1.5 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5" />
                    <span>{telegramForm.botUsername || '@HadirGoTG_Bot'}</span>
                  </div>
                  <div
                    className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed"
                    dangerouslySetInnerHTML={{
                      __html: tplPreview
                        .replaceAll('<script', '&lt;script')
                        .replaceAll('</script', '&lt;/script'),
                    }}
                  />
                  <div className="text-[10px] text-slate-400 text-right mt-2 font-mono">06:42 WIB ✓✓</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Akun Admin, Guru Massal & Pos Scanner */}
      {tab === 'accounts' && (
        <div className="space-y-5">
          <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
            <h2 className="text-lg font-bold text-[#0F172A] mb-3">Tambah Akun (Pos Scanner / Guru / Kepala Sekolah)</h2>
            <form onSubmit={handleAddAccount} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
                <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value as UserRole)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white">
                  <option value="pos">Pos Scanner</option>
                  <option value="guru">Guru Kelas</option>
                  <option value="kepsek">Kepala Sekolah</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nama pengguna" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NIP</label>
                <input value={newNip} onChange={(e) => setNewNip(e.target.value)} placeholder="Opsional" className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input required value={newUsername} onChange={(e) => setNewUsername(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                <input required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Wali Kelas</label>
                <button
                  type="button"
                  onClick={() => setClassPopupTarget('new')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-blue-50/50 hover:border-blue-300 text-sm flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className={newClass ? 'text-[#0F172A] font-semibold' : 'text-slate-400'}>
                    {newClass ? `Kelas ${newClass}` : 'Pilih Kelas'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </div>
              <button type="submit" className="py-2 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                <UserPlus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
          </div>

          <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-3">
            <h2 className="text-lg font-bold text-[#0F172A]">Impor Akun Guru Secara Massal</h2>
            <p className="text-xs text-slate-500">
              Format per baris: <span className="font-mono text-slate-700">username, password, Nama Guru, Kelas (1-12), NIP (opsional)</span>
            </p>
            <textarea rows={3} value={bulkTeachersText} onChange={(e) => setBulkTeachersText(e.target.value)} className="w-full p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200 font-mono text-xs" />
            <button type="button" onClick={handleBulkTeachers} className="px-4 py-2 rounded-xl bg-[#0EA5E9] hover:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer">
              Impor Akun Guru Massal
            </button>
          </div>

          <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
            <h2 className="text-lg font-bold text-[#0F172A] mb-3">Daftar Akun (Edit Username & Password Langsung)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <th className="py-2.5 pr-2">Nama</th>
                    <th className="py-2.5 px-2">Peran</th>
                    <th className="py-2.5 px-2">NIP</th>
                    <th className="py-2.5 px-2">Username</th>
                    <th className="py-2.5 px-2">Password</th>
                    <th className="py-2.5 px-2">Wali Kelas</th>
                    <th className="py-2.5 pl-2 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {state.users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-2.5 pr-2 font-semibold text-[#0F172A]">
                        {u.name}
                      </td>
                      <td className="py-2.5 px-2 text-xs text-slate-600 uppercase font-semibold">{u.role}</td>
                      <td className="py-2.5 px-2">
                        <input
                          value={u.nip || ''}
                          onChange={(e) => handleUpdateUserCred(u.id, 'nip', e.target.value)}
                          placeholder="-"
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-mono w-36"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          value={u.username}
                          onChange={(e) => handleUpdateUserCred(u.id, 'username', e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-mono w-32"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          value={u.password}
                          onChange={(e) => handleUpdateUserCred(u.id, 'password', e.target.value)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-mono w-28"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => setClassPopupTarget(u.id)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold flex items-center justify-between gap-1.5 min-w-[96px] cursor-pointer transition-colors"
                        >
                          <span className={u.assignedClass ? 'text-[#2563EB]' : 'text-slate-400'}>
                            {u.assignedClass ? `Kelas ${u.assignedClass}` : 'Pilih'}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                        </button>
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        {u.role !== 'admin' && (
                          <button type="button" onClick={() => handleDeleteUser(u.id)} className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Popup Pilihan Wali Kelas 1 - 6 */}
          {classPopupTarget && (() => {
            const currentSelected =
              classPopupTarget === 'new'
                ? newClass
                : state.users.find((u) => u.id === classPopupTarget)?.assignedClass || '';
            const targetLabel =
              classPopupTarget === 'new'
                ? 'Akun Baru'
                : state.users.find((u) => u.id === classPopupTarget)?.name || 'Akun';
            return (
              <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
                <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <h3 className="text-lg font-bold text-[#0F172A]">Pilih Wali Kelas</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Tetapkan kelas untuk <strong>{targetLabel}</strong> agar nama otomatis tercatat di laporan kelas tersebut.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setClassPopupTarget(null)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="Tutup popup"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {CLASS_LIST.map((k) => {
                      const active = currentSelected === k;
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => handleAssignClassFromPopup(k)}
                          className={`py-3.5 px-3 rounded-2xl border text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            active
                              ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-md shadow-blue-500/20'
                              : 'bg-[#F8FAFC] border-slate-200 text-[#0F172A] hover:bg-blue-50 hover:border-blue-300'
                          }`}
                        >
                          {active && <Check className="w-4 h-4 shrink-0" />}
                          <span>Kelas {k}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleAssignClassFromPopup('')}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      Tidak Ada Kelas
                    </button>
                    <button
                      type="button"
                      onClick={() => setClassPopupTarget(null)}
                      className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Backup & Restore */}
      {tab === 'backup' && (
        <div className="bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)] space-y-5 max-w-2xl">
          <h2 className="text-lg font-bold text-[#0F172A]">Backup & Restore Data Sistem</h2>
          <p className="text-sm text-slate-600">
            Unduh seluruh data siswa, akun, riwayat presensi, log Telegram, surat pengajuan, template, dan profil sekolah dalam format JSON, atau pulihkan dari file backup sebelumnya.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Backup JSON</span>
            </button>

            <label className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>Restore File JSON</span>
              <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => handleRestoreFile(e.target.files?.[0])} />
            </label>

            <button
              type="button"
              onClick={() => {
                onResetDemo();
                showNotice('Data contoh awal berhasil dikembalikan.');
              }}
              className="px-5 py-2.5 rounded-xl bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Data Awal</span>
            </button>
          </div>
        </div>
      )}
      {/* Popup Berhasil Tersimpan (Template Notifikasi) */}
      {templateSavedPopup.open && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => setTemplateSavedPopup((prev) => ({ ...prev, open: false }))}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tpl-saved-title"
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h3 id="tpl-saved-title" className="text-xl font-bold text-[#0F172A]">
                {templateSavedPopup.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {templateSavedPopup.message}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {TEMPLATE_KEYS.map((k) => (
                <span
                  key={k}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700"
                >
                  {templatesForm[k]?.emoji} {k}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTemplateSavedPopup((prev) => ({ ...prev, open: false }))}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Popup Berhasil Tersimpan (Pengaturan Telegram) */}
      {telegramSavedPopup.open && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => setTelegramSavedPopup((prev) => ({ ...prev, open: false }))}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tg-saved-title"
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-16 h-16 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-1.5">
              <h3 id="tg-saved-title" className="text-xl font-bold text-[#0F172A]">
                {telegramSavedPopup.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {telegramSavedPopup.message}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700 font-mono">
                {telegramSavedPopup.botUsername}
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                  telegramSavedPopup.autoSend
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {telegramSavedPopup.autoSend ? 'Otomatis Aktif' : 'Otomatis Nonaktif'}
              </span>
              {telegramSavedPopup.schedules.map((sc) => (
                <span
                  key={sc.label}
                  className="px-2.5 py-1 rounded-lg bg-blue-50 text-[11px] font-semibold text-blue-700 font-mono"
                >
                  {sc.label} {sc.value}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTelegramSavedPopup((prev) => ({ ...prev, open: false }))}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Popup Status Kirim Tes Telegram */}
      {testSendPopup.open && (
        <div
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4"
          onClick={() => setTestSendPopup((prev) => ({ ...prev, open: false }))}
          role="dialog"
          aria-modal="true"
          aria-labelledby="tg-test-title"
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-6 text-center space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto ${
                testSendPopup.variant === 'success'
                  ? 'bg-emerald-50 text-emerald-600'
                  : testSendPopup.variant === 'warning'
                    ? 'bg-amber-50 text-amber-600'
                    : 'bg-rose-50 text-rose-600'
              }`}
            >
              {testSendPopup.variant === 'success' ? (
                <Send className="w-8 h-8" />
              ) : (
                <AlertCircle className="w-9 h-9" />
              )}
            </div>
            <div className="space-y-1.5">
              <h3 id="tg-test-title" className="text-xl font-bold text-[#0F172A]">
                {testSendPopup.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {testSendPopup.message}
              </p>
            </div>
            {testSendPopup.variant === 'error' && (
              <div className="space-y-2">
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5 leading-relaxed">
                  {testSendPopup.errorCode === 'chat_not_found' ? (
                    <>
                      1. Buka <strong>{testSendPopup.botUsername}</strong> di Telegram lalu tekan <strong>START (/start)</strong>.<br />
                      2. Klik <strong>Deteksi Chat ID Otomatis</strong> agar ID angka terisi akurat (bukan nomor HP / kurang digit).
                    </>
                  ) : (
                    <>
                      Tips: Pastikan <strong>Bot Token</strong> valid, tujuan menggunakan <strong>Chat ID angka Telegram</strong> (bukan nomor HP), dan penerima sudah menekan <strong>/start</strong> pada bot.
                    </>
                  )}
                </div>
                {testSendPopup.errorCode === 'chat_not_found' && (
                  <div className="flex flex-col gap-1.5">
                    {testSendPopup.botUsername.replace(/^@+/, '') && (
                      <a
                        href={`https://t.me/${testSendPopup.botUsername.replace(/^@+/, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 rounded-xl bg-sky-50 border border-sky-200 hover:bg-sky-100 text-sky-800 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Buka {testSendPopup.botUsername} &amp; Tekan /start</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTestSendPopup((prev) => ({ ...prev, open: false }));
                        void handleDetectChats();
                      }}
                      className="w-full py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Deteksi Chat ID Otomatis</span>
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-1.5">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-700 font-mono">
                {testSendPopup.botUsername}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[11px] font-semibold text-blue-700 font-mono">
                ID: {testSendPopup.chatId}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-600 font-mono">
                {testSendPopup.sentAt}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTestSendPopup((prev) => ({ ...prev, open: false }))}
              className={`w-full py-2.5 rounded-xl text-white text-sm font-semibold cursor-pointer transition-colors ${
                testSendPopup.variant === 'success'
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : testSendPopup.variant === 'warning'
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
