import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Copy,
  Layers,
  Network,
  Pencil,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AcademicConfig,
  AcademicYearItem,
  AppState,
  ClassroomItem,
  EducationLevel,
  GradeLevelItem,
  MajorItem,
  NavSection,
} from '../types';
import { createDefaultAcademicConfig, createDefaultGradeLevels } from '../data/seedData';

interface AcademicViewProps {
  state: AppState;
  onUpdateAcademic: (next: AcademicConfig) => void | Promise<{ ok: boolean; cloudSynced: boolean }>;
  onNavigate: (section: NavSection) => void;
  onPromoteStudents: (studentIds: string[]) => { promoted: number; graduated: number };
  onRetainStudents: (studentIds: string[]) => number;
  onGraduateStudents: (studentIds: string[]) => number;
}

const EDUCATION_LEVELS: EducationLevel[] = ['SD / MI', 'SMP / MTs', 'SMA / MA', 'SMK'];

function shortLevelLabel(level: EducationLevel): string {
  if (level === 'SD / MI') return 'SD';
  if (level === 'SMP / MTs') return 'SMP';
  if (level === 'SMA / MA') return 'SMA';
  return 'SMK';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatTaOption(ta: AcademicYearItem): string {
  return `${ta.label} (${ta.semester.toUpperCase()})`;
}

type ConfirmState =
  | null
  | {
      title: string;
      description: string;
      confirmLabel: string;
      onConfirm: () => void;
    };

export const AcademicView: React.FC<AcademicViewProps> = ({
  state,
  onUpdateAcademic,
  onNavigate,
  onPromoteStudents,
  onRetainStudents,
  onGraduateStudents,
}) => {
  const academic: AcademicConfig = useMemo(
    () => state.academic || createDefaultAcademicConfig(),
    [state.academic],
  );

  const activeYear = useMemo(
    () => academic.academicYears.find((y) => y.active) || academic.academicYears[0],
    [academic.academicYears],
  );

  const sortedGrades = useMemo(
    () => [...academic.gradeLevels].sort((a, b) => a.order - b.order),
    [academic.gradeLevels],
  );

  const teachers = useMemo(
    () => state.users.filter((u) => u.role === 'guru' && u.active !== false),
    [state.users],
  );

  // Notice banner & confirm modal
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmState>(null);

  const flashNotice = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((curr) => (curr && curr.text === text ? null : curr));
    }, 4500);
  };

  // --- 1. Kelola Tahun Ajaran ---
  const [taLabel, setTaLabel] = useState('');
  const [taSemester, setTaSemester] = useState<'Ganjil' | 'Genap'>('Ganjil');
  const [editingTaId, setEditingTaId] = useState<string | null>(null);

  const handleSaveTa = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = taLabel.trim();
    if (!cleaned) {
      flashNotice('error', 'Isi nama Tahun Ajaran terlebih dahulu (contoh: 2027/2028).');
      return;
    }

    const duplicate = academic.academicYears.some(
      (y) =>
        y.id !== editingTaId &&
        y.label.trim().toLowerCase() === cleaned.toLowerCase() &&
        y.semester === taSemester,
    );
    if (duplicate) {
      flashNotice('error', `Tahun Ajaran ${cleaned} Semester ${taSemester} sudah ada.`);
      return;
    }

    let nextYears: AcademicYearItem[];
    if (editingTaId) {
      nextYears = academic.academicYears.map((y) =>
        y.id === editingTaId ? { ...y, label: cleaned, semester: taSemester } : y,
      );
      flashNotice('success', `Tahun Ajaran ${cleaned} (${taSemester}) berhasil diperbarui.`);
    } else {
      const newItem: AcademicYearItem = {
        id: makeId('ta'),
        label: cleaned,
        semester: taSemester,
        active: academic.academicYears.length === 0,
      };
      nextYears = [newItem, ...academic.academicYears];
      flashNotice('success', `Tahun Ajaran ${cleaned} (${taSemester}) berhasil ditambahkan.`);
    }

    onUpdateAcademic({ ...academic, academicYears: nextYears });
    setTaLabel('');
    setTaSemester('Ganjil');
    setEditingTaId(null);
  };

  const handleActivateTa = (id: string) => {
    const nextYears = academic.academicYears.map((y) => ({ ...y, active: y.id === id }));
    const target = nextYears.find((y) => y.id === id);
    onUpdateAcademic({ ...academic, academicYears: nextYears });
    setFilterTaId(id);
    setClassTaId(id);
    if (target) {
      flashNotice('success', `Tahun Ajaran ${target.label} (${target.semester}) diaktifkan.`);
    }
  };

  const handleDeleteTa = (ta: AcademicYearItem) => {
    if (ta.active) {
      flashNotice('error', 'Tahun Ajaran aktif tidak dapat dihapus. Aktifkan tahun ajaran lain terlebih dahulu.');
      return;
    }
    setConfirmModal({
      title: 'Hapus Tahun Ajaran?',
      description: `Hapus ${ta.label} (${ta.semester}) beserta seluruh data kelas yang terhubung ke tahun ajaran ini?`,
      confirmLabel: 'Hapus TA',
      onConfirm: () => {
        const nextYears = academic.academicYears.filter((y) => y.id !== ta.id);
        const nextClassrooms = academic.classrooms.filter((c) => c.academicYearId !== ta.id);
        onUpdateAcademic({ ...academic, academicYears: nextYears, classrooms: nextClassrooms });
        if (filterTaId === ta.id) setFilterTaId(activeYear?.id || nextYears[0]?.id || '');
        if (classTaId === ta.id) setClassTaId(activeYear?.id || nextYears[0]?.id || '');
        flashNotice('success', `Tahun Ajaran ${ta.label} (${ta.semester}) telah dihapus.`);
        setConfirmModal(null);
      },
    });
  };

  // --- 2. Tingkat Kelas ---
  const [gradeOrder, setGradeOrder] = useState('');
  const [gradeName, setGradeName] = useState('');
  const [gradeLevel, setGradeLevel] = useState<EducationLevel>('SD / MI');
  const [gradeIsFinal, setGradeIsFinal] = useState(false);
  const [editingGradeId, setEditingGradeId] = useState<string | null>(null);

  const handleSaveGrade = (e: React.FormEvent) => {
    e.preventDefault();
    const orderNum = Number(gradeOrder);
    const cleanedName = gradeName.trim();
    if (!Number.isFinite(orderNum) || orderNum < 1 || orderNum > 12) {
      flashNotice('error', 'Urutan tingkat kelas harus berupa angka 1 sampai 12.');
      return;
    }
    if (!cleanedName) {
      flashNotice('error', 'Isi Nama Tingkat / Fase terlebih dahulu.');
      return;
    }

    let nextGrades: GradeLevelItem[];
    if (editingGradeId) {
      nextGrades = academic.gradeLevels.map((g) =>
        g.id === editingGradeId
          ? { ...g, order: orderNum, name: cleanedName, level: gradeLevel, isFinal: gradeIsFinal }
          : g,
      );
      flashNotice('success', `Tingkat "${cleanedName}" berhasil diperbarui.`);
    } else {
      nextGrades = [
        ...academic.gradeLevels,
        {
          id: makeId('gl'),
          order: orderNum,
          name: cleanedName,
          level: gradeLevel,
          isFinal: gradeIsFinal,
        },
      ];
      flashNotice('success', `Tingkat "${cleanedName}" berhasil ditambahkan.`);
    }

    nextGrades.sort((a, b) => a.order - b.order);
    onUpdateAcademic({ ...academic, gradeLevels: nextGrades });
    setGradeOrder('');
    setGradeName('');
    setGradeLevel('SD / MI');
    setGradeIsFinal(false);
    setEditingGradeId(null);
  };

  const applyGradePreset = (preset: 'sd' | 'smp' | 'sma' | 'all') => {
    const all = createDefaultGradeLevels();
    const nextGrades =
      preset === 'sd'
        ? all.filter((g) => g.order >= 1 && g.order <= 6)
        : preset === 'smp'
        ? all.filter((g) => g.order >= 7 && g.order <= 9)
        : preset === 'sma'
        ? all.filter((g) => g.order >= 10 && g.order <= 12)
        : all;

    onUpdateAcademic({ ...academic, gradeLevels: nextGrades });
    setEditingGradeId(null);
    if (nextGrades.length > 0) setClassGradeId(nextGrades[0].id);
    flashNotice(
      'success',
      preset === 'all'
        ? 'Preset tingkat kelas 1-12 berhasil dipulihkan.'
        : `Preset jenjang ${preset.toUpperCase()} (${nextGrades.length} tingkat) diterapkan.`,
    );
  };

  const handleDeleteGrade = (g: GradeLevelItem) => {
    setConfirmModal({
      title: 'Hapus Tingkat Kelas?',
      description: `Hapus tingkat "${g.name}" (${shortLevelLabel(g.level)}) dari daftar master tingkat kelas?`,
      confirmLabel: 'Hapus Tingkat',
      onConfirm: () => {
        const nextGrades = academic.gradeLevels.filter((item) => item.id !== g.id);
        onUpdateAcademic({ ...academic, gradeLevels: nextGrades });
        if (classGradeId === g.id) setClassGradeId(nextGrades[0]?.id || '');
        flashNotice('success', `Tingkat "${g.name}" dihapus.`);
        setConfirmModal(null);
      },
    });
  };

  // --- 3. Jurusan / Peminatan / Kurikulum ---
  const [majorCode, setMajorCode] = useState('');
  const [majorName, setMajorName] = useState('');
  const [majorActive, setMajorActive] = useState(true);
  const [editingMajorId, setEditingMajorId] = useState<string | null>(null);

  const handleSaveMajor = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = majorCode.trim().toUpperCase();
    const cleanedName = majorName.trim();
    if (!cleanedCode || !cleanedName) {
      flashNotice('error', 'Kode dan Nama Jurusan / Peminatan wajib diisi.');
      return;
    }

    const dupCode = academic.majors.some(
      (m) => m.id !== editingMajorId && m.code.trim().toUpperCase() === cleanedCode,
    );
    if (dupCode) {
      flashNotice('error', `Kode jurusan "${cleanedCode}" sudah terdaftar.`);
      return;
    }

    let nextMajors: MajorItem[];
    if (editingMajorId) {
      nextMajors = academic.majors.map((m) =>
        m.id === editingMajorId
          ? { ...m, code: cleanedCode, name: cleanedName, active: majorActive }
          : m,
      );
      flashNotice('success', `Jurusan "${cleanedCode}" berhasil diperbarui.`);
    } else {
      nextMajors = [
        ...academic.majors,
        { id: makeId('mj'), code: cleanedCode, name: cleanedName, active: majorActive },
      ];
      flashNotice('success', `Jurusan "${cleanedCode}" berhasil ditambahkan.`);
    }

    nextMajors.sort((a, b) => a.code.localeCompare(b.code));
    onUpdateAcademic({ ...academic, majors: nextMajors });
    setMajorCode('');
    setMajorName('');
    setMajorActive(true);
    setEditingMajorId(null);
  };

  const handleDeleteMajor = (m: MajorItem) => {
    setConfirmModal({
      title: 'Hapus Jurusan / Peminatan?',
      description: `Hapus "${m.code} — ${m.name}"? Kelas yang menggunakan jurusan ini akan beralih ke UMUM.`,
      confirmLabel: 'Hapus Jurusan',
      onConfirm: () => {
        const nextMajors = academic.majors.filter((item) => item.id !== m.id);
        const nextClassrooms = academic.classrooms.map((c) =>
          c.majorId === m.id ? { ...c, majorId: '' } : c,
        );
        onUpdateAcademic({ ...academic, majors: nextMajors, classrooms: nextClassrooms });
        if (classMajorId === m.id) setClassMajorId('');
        flashNotice('success', `Jurusan "${m.code}" telah dihapus.`);
        setConfirmModal(null);
      },
    });
  };

  // --- 4. Master Kelas / Rombongan Belajar & Wali Kelas ---
  const [classTaId, setClassTaId] = useState<string>(activeYear?.id || '');
  const [classGradeId, setClassGradeId] = useState<string>(sortedGrades[0]?.id || '');
  const [classMajorId, setClassMajorId] = useState<string>('');
  const [className, setClassName] = useState('');
  const [classTeacherId, setClassTeacherId] = useState('');
  const [classRoom, setClassRoom] = useState('');
  const [classActive, setClassActive] = useState(true);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [classError, setClassError] = useState<string | null>(null);

  const [filterTaId, setFilterTaId] = useState<string>(activeYear?.id || '');
  const [copySourceTaId, setCopySourceTaId] = useState<string>(activeYear?.id || '');
  const [copyTargetTaId, setCopyTargetTaId] = useState<string>(
    academic.academicYears.find((y) => y.id !== activeYear?.id)?.id || activeYear?.id || '',
  );

  const effectiveClassTaId = academic.academicYears.some((y) => y.id === classTaId)
    ? classTaId
    : activeYear?.id || '';
  const effectiveClassGradeId = sortedGrades.some((g) => g.id === classGradeId)
    ? classGradeId
    : sortedGrades[0]?.id || '';
  const effectiveFilterTaId = academic.academicYears.some((y) => y.id === filterTaId)
    ? filterTaId
    : activeYear?.id || '';
  const effectiveCopySourceTaId = academic.academicYears.some((y) => y.id === copySourceTaId)
    ? copySourceTaId
    : activeYear?.id || '';
  const effectiveCopyTargetTaId = academic.academicYears.some((y) => y.id === copyTargetTaId)
    ? copyTargetTaId
    : activeYear?.id || '';

  const filteredClassrooms = useMemo(
    () =>
      academic.classrooms
        .filter((c) => c.academicYearId === effectiveFilterTaId)
        .sort((a, b) => {
          const ga = academic.gradeLevels.find((g) => g.id === a.gradeLevelId)?.order ?? 99;
          const gb = academic.gradeLevels.find((g) => g.id === b.gradeLevelId)?.order ?? 99;
          if (ga !== gb) return ga - gb;
          return a.name.localeCompare(b.name);
        }),
    [academic.classrooms, academic.gradeLevels, effectiveFilterTaId],
  );

  const resetClassForm = () => {
    setClassName('');
    setClassTeacherId('');
    setClassRoom('');
    setClassMajorId('');
    setClassActive(true);
    setEditingClassId(null);
    setClassError(null);
  };

  const handleSaveClass = (e: React.FormEvent) => {
    e.preventDefault();
    setClassError(null);
    const cleanedName = className.trim();

    if (!effectiveClassTaId) {
      setClassError('Pilih Tahun Ajaran terlebih dahulu.');
      return;
    }
    if (!effectiveClassGradeId) {
      setClassError('Pilih Tingkat Kelas terlebih dahulu.');
      return;
    }
    if (!cleanedName) {
      setClassError('Nama Kelas (Rombel) wajib diisi.');
      return;
    }

    // Teacher assignment rule: 1 Guru tidak boleh merangkap di jenjang yang sama (maks. 2 kelas beda jenjang).
    if (classTeacherId) {
      const sameYearAssignments = academic.classrooms.filter(
        (c) =>
          c.academicYearId === effectiveClassTaId &&
          c.teacherId === classTeacherId &&
          c.id !== editingClassId,
      );
      const selectedGrade = academic.gradeLevels.find((g) => g.id === effectiveClassGradeId);
      const sameLevelDup = sameYearAssignments.find((c) => {
        if (c.gradeLevelId === effectiveClassGradeId) return true;
        const g = academic.gradeLevels.find((gl) => gl.id === c.gradeLevelId);
        return Boolean(g && selectedGrade && g.level === selectedGrade.level);
      });

      if (sameLevelDup) {
        const dupGrade = academic.gradeLevels.find((g) => g.id === sameLevelDup.gradeLevelId);
        setClassError(
          `Guru tersebut sudah menjadi wali kelas "${sameLevelDup.name}" (${dupGrade ? shortLevelLabel(dupGrade.level) : 'jenjang sama'}) pada TA ini. 1 guru tidak boleh merangkap di jenjang yang sama.`,
        );
        return;
      }

      if (sameYearAssignments.length >= 2) {
        setClassError(
          'Guru tersebut sudah memegang maksimal 2 kelas beda jenjang pada Tahun Ajaran ini.',
        );
        return;
      }
    }

    const dupRoom = academic.classrooms.some(
      (c) =>
        c.id !== editingClassId &&
        c.academicYearId === effectiveClassTaId &&
        c.name.trim().toLowerCase() === cleanedName.toLowerCase(),
    );
    if (dupRoom) {
      setClassError(`Nama kelas "${cleanedName}" sudah ada pada Tahun Ajaran yang dipilih.`);
      return;
    }

    let nextClassrooms: ClassroomItem[];
    if (editingClassId) {
      nextClassrooms = academic.classrooms.map((c) =>
        c.id === editingClassId
          ? {
              ...c,
              academicYearId: effectiveClassTaId,
              gradeLevelId: effectiveClassGradeId,
              majorId: classMajorId,
              name: cleanedName,
              teacherId: classTeacherId,
              room: classRoom.trim(),
              active: classActive,
            }
          : c,
      );
      flashNotice('success', `Kelas "${cleanedName}" berhasil diperbarui.`);
    } else {
      nextClassrooms = [
        ...academic.classrooms,
        {
          id: makeId('cls'),
          academicYearId: effectiveClassTaId,
          gradeLevelId: effectiveClassGradeId,
          majorId: classMajorId,
          name: cleanedName,
          teacherId: classTeacherId,
          room: classRoom.trim(),
          active: classActive,
        },
      ];
      flashNotice('success', `Kelas "${cleanedName}" berhasil disimpan.`);
    }

    onUpdateAcademic({ ...academic, classrooms: nextClassrooms });
    setFilterTaId(effectiveClassTaId);
    resetClassForm();
  };

  const handleCopyClassStructure = () => {
    if (!effectiveCopySourceTaId || !effectiveCopyTargetTaId) {
      flashNotice('error', 'Pilih TA sumber dan TA tujuan terlebih dahulu.');
      return;
    }
    if (effectiveCopySourceTaId === effectiveCopyTargetTaId) {
      flashNotice('error', 'TA Sumber dan TA Tujuan tidak boleh sama.');
      return;
    }

    const sourceList = academic.classrooms.filter((c) => c.academicYearId === effectiveCopySourceTaId);
    if (sourceList.length === 0) {
      flashNotice('error', 'Belum ada kelas di Tahun Ajaran sumber untuk disalin.');
      return;
    }

    const existingNames = new Set(
      academic.classrooms
        .filter((c) => c.academicYearId === effectiveCopyTargetTaId)
        .map((c) => c.name.trim().toLowerCase()),
    );

    const copied: ClassroomItem[] = [];
    for (const src of sourceList) {
      if (existingNames.has(src.name.trim().toLowerCase())) continue;
      copied.push({
        ...src,
        id: makeId('cls'),
        academicYearId: effectiveCopyTargetTaId,
      });
    }

    if (copied.length === 0) {
      flashNotice('error', 'Semua nama kelas dari TA sumber sudah ada di TA tujuan.');
      return;
    }

    onUpdateAcademic({ ...academic, classrooms: [...academic.classrooms, ...copied] });
    setFilterTaId(effectiveCopyTargetTaId);
    const targetTa = academic.academicYears.find((y) => y.id === effectiveCopyTargetTaId);
    flashNotice(
      'success',
      `${copied.length} struktur kelas berhasil disalin ke ${targetTa ? formatTaOption(targetTa) : 'TA tujuan'}.`,
    );
  };

  const handleClearClassesInTa = () => {
    const targetTa = academic.academicYears.find((y) => y.id === effectiveFilterTaId);
    if (filteredClassrooms.length === 0) {
      flashNotice('error', 'Tidak ada kelas untuk dikosongkan pada Tahun Ajaran ini.');
      return;
    }
    setConfirmModal({
      title: 'Kosongkan Semua Kelas?',
      description: `Hapus ${filteredClassrooms.length} kelas pada ${targetTa ? formatTaOption(targetTa) : 'TA ini'}? Data siswa tidak akan ikut terhapus.`,
      confirmLabel: 'Kosongkan Kelas',
      onConfirm: () => {
        const nextClassrooms = academic.classrooms.filter(
          (c) => c.academicYearId !== effectiveFilterTaId,
        );
        onUpdateAcademic({ ...academic, classrooms: nextClassrooms });
        flashNotice('success', `Seluruh kelas pada ${targetTa ? targetTa.label : 'TA ini'} telah dikosongkan.`);
        setConfirmModal(null);
      },
    });
  };

  const handleDeleteClass = (c: ClassroomItem) => {
    setConfirmModal({
      title: 'Hapus Kelas / Rombel?',
      description: `Hapus kelas "${c.name}" dari Tahun Ajaran ini? Data siswa tidak akan ikut terhapus.`,
      confirmLabel: 'Hapus Kelas',
      onConfirm: () => {
        const nextClassrooms = academic.classrooms.filter((item) => item.id !== c.id);
        onUpdateAcademic({ ...academic, classrooms: nextClassrooms });
        flashNotice('success', `Kelas "${c.name}" dihapus.`);
        setConfirmModal(null);
      },
    });
  };

  // --- Wizard Naik Kelas Massal ---
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardClass, setWizardClass] = useState<string>('1');
  const [wizardSelectedIds, setWizardSelectedIds] = useState<string[]>([]);
  const [wizardResult, setWizardResult] = useState<string | null>(null);

  const wizardStudents = useMemo(
    () =>
      state.students
        .filter((s) => s.status !== 'alumni' && s.kelas === wizardClass)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [state.students, wizardClass],
  );

  const wizardGradeMeta = useMemo(
    () => academic.gradeLevels.find((g) => String(g.order) === wizardClass),
    [academic.gradeLevels, wizardClass],
  );

  const openWizard = () => {
    const firstWithStudents =
      sortedGrades.find((g) =>
        state.students.some((s) => s.status !== 'alumni' && s.kelas === String(g.order)),
      ) || sortedGrades[0];
    const cls = firstWithStudents ? String(firstWithStudents.order) : '1';
    setWizardClass(cls);
    setWizardSelectedIds(
      state.students
        .filter((s) => s.status !== 'alumni' && s.kelas === cls)
        .map((s) => s.id),
    );
    setWizardResult(null);
    setWizardOpen(true);
  };

  const handleWizardClassChange = (cls: string) => {
    setWizardClass(cls);
    setWizardSelectedIds(
      state.students
        .filter((s) => s.status !== 'alumni' && s.kelas === cls)
        .map((s) => s.id),
    );
    setWizardResult(null);
  };

  const toggleWizardStudent = (id: string) => {
    setWizardSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleAllWizardStudents = () => {
    if (wizardSelectedIds.length === wizardStudents.length) {
      setWizardSelectedIds([]);
    } else {
      setWizardSelectedIds(wizardStudents.map((s) => s.id));
    }
  };

  const runWizardAction = (action: 'naik' | 'tidak_naik' | 'alumni') => {
    if (wizardSelectedIds.length === 0) {
      setWizardResult('Pilih minimal 1 siswa terlebih dahulu.');
      return;
    }
    if (action === 'naik') {
      const res = onPromoteStudents(wizardSelectedIds);
      setWizardResult(
        `Berhasil: ${res.promoted} siswa naik ke kelas berikutnya${res.graduated > 0 ? `, ${res.graduated} diluluskan (Alumni)` : ''}.`,
      );
      setWizardSelectedIds([]);
    } else if (action === 'tidak_naik') {
      const count = onRetainStudents(wizardSelectedIds);
      setWizardResult(`Berhasil: ${count} siswa ditandai tidak naik kelas (tinggal di kelas ${wizardClass}).`);
    } else {
      const count = onGraduateStudents(wizardSelectedIds);
      setWizardResult(`Berhasil: ${count} siswa diluluskan dan berstatus Alumni.`);
      setWizardSelectedIds([]);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Heading */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
            Pusat Akademik &amp; Kurikulum (Tahun Ajaran, Tingkat, Jurusan &amp; Rombel)
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('scanner')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold shadow-sm transition-colors cursor-pointer shrink-0"
        >
          <QrCode className="w-4 h-4" />
          <span>Scan QR</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
            aria-label="Tutup pesan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 2-column layout matching screenshots */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Cards 1, 2, 3 */}
        <div className="xl:col-span-5 space-y-5 min-w-0">
          {/* Card 1: 1. Kelola Tahun Ajaran */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
            <div className="flex items-center gap-2 mb-4">
              <CalendarDays className="w-5 h-5 text-[#2563EB] shrink-0" />
              <h2 className="text-base font-bold text-[#0F172A]">1. Kelola Tahun Ajaran</h2>
            </div>

            <form onSubmit={handleSaveTa} className="bg-slate-50/90 border border-slate-200/70 rounded-2xl p-3.5 mb-4">
              <div className="grid grid-cols-12 gap-2.5 items-end">
                <div className="col-span-12 sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Ajaran <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={taLabel}
                    onChange={(e) => setTaLabel(e.target.value)}
                    placeholder="Contoh: 2027/2028"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>
                <div className="col-span-7 sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                  <select
                    value={taSemester}
                    onChange={(e) => setTaSemester(e.target.value as 'Ganjil' | 'Genap')}
                    className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div className="col-span-5 sm:col-span-3 flex gap-1.5">
                  <button
                    type="submit"
                    className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold leading-tight min-h-[38px] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>{editingTaId ? 'Update' : 'Simpan'}</span>
                  </button>
                  {editingTaId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTaId(null);
                        setTaLabel('');
                        setTaSemester('Ganjil');
                      }}
                      className="px-2 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                      aria-label="Batal edit"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full text-left border-collapse text-xs min-w-[400px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="py-2.5 px-3">Tahun Ajaran</th>
                    <th className="py-2.5 px-3">Semester</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {academic.academicYears.map((ta) => (
                    <tr key={ta.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-bold text-[#0F172A] tabular-nums whitespace-nowrap">
                        {ta.label}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600">Semester {ta.semester}</td>
                      <td className="py-2.5 px-3">
                        {ta.active ? (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold tracking-wide">
                            AKTIF
                          </span>
                        ) : (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-slate-500 text-white text-[10px] font-semibold">
                            Arsip
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {!ta.active && (
                            <button
                              type="button"
                              onClick={() => handleActivateTa(ta.id)}
                              className="px-2 py-1 rounded-lg border border-emerald-500 text-emerald-700 hover:bg-emerald-50 text-[11px] font-semibold cursor-pointer"
                            >
                              Aktifkan
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTaId(ta.id);
                              setTaLabel(ta.label);
                              setTaSemester(ta.semester);
                            }}
                            className="p-1.5 rounded-lg border border-blue-200 text-[#2563EB] hover:bg-blue-50 cursor-pointer"
                            aria-label={`Edit ${ta.label}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {!ta.active && (
                            <button
                              type="button"
                              onClick={() => handleDeleteTa(ta)}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label={`Hapus ${ta.label}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Card 2: 2. Tingkat Kelas (SD / SMP / SMA / SMK) */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
            <div className="flex items-center gap-2 mb-4">
              <Layers className="w-5 h-5 text-[#2563EB] shrink-0" />
              <h2 className="text-base font-bold text-[#0F172A]">
                2. Tingkat Kelas (SD / SMP / SMA / SMK)
              </h2>
            </div>

            <form onSubmit={handleSaveGrade} className="bg-slate-50/90 border border-slate-200/70 rounded-2xl p-3.5 mb-3 space-y-3">
              <div className="grid grid-cols-12 gap-2.5 items-end">
                <div className="col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Urutan <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={gradeOrder}
                    onChange={(e) => setGradeOrder(e.target.value)}
                    placeholder="1-12"
                    className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>
                <div className="col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Tingkat / Fase <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={gradeName}
                    onChange={(e) => setGradeName(e.target.value)}
                    placeholder="Kelas 7 (VII)"
                    className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>
                <div className="col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenjang</label>
                  <select
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value as EducationLevel)}
                    className="w-full px-2 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  >
                    {EDUCATION_LEVELS.map((lv) => (
                      <option key={lv} value={lv}>
                        {lv}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-rose-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gradeIsFinal}
                    onChange={(e) => setGradeIsFinal(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-rose-600"
                  />
                  <span>Tandai sebagai Tingkat Akhir (Kelas Kelulusan / Alumni)</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingGradeId ? 'Update Tingkat' : 'Tambah Tingkat'}</span>
                  </button>
                  {editingGradeId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGradeId(null);
                        setGradeOrder('');
                        setGradeName('');
                        setGradeLevel('SD / MI');
                        setGradeIsFinal(false);
                      }}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs hover:bg-slate-100 cursor-pointer"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </div>
            </form>

            {/* Amber Preset Cepat Jenjang */}
            <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-3 mb-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>Preset Cepat Jenjang:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyGradePreset('sd')}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Khusus SD
                </button>
                <button
                  type="button"
                  onClick={() => applyGradePreset('smp')}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Khusus SMP
                </button>
                <button
                  type="button"
                  onClick={() => applyGradePreset('sma')}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Khusus SMA/SMK
                </button>
                <button
                  type="button"
                  onClick={() => applyGradePreset('all')}
                  className="px-2.5 py-1 rounded-lg bg-white border border-blue-400 hover:bg-blue-50 text-xs font-semibold text-[#2563EB] cursor-pointer"
                >
                  Pulihkan 1-12
                </button>
              </div>
            </div>

            <div className="overflow-auto max-h-[340px] rounded-xl border border-slate-200/80">
              <table className="w-full text-left border-collapse text-xs min-w-[380px]">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                  <tr className="text-slate-700 font-bold">
                    <th className="py-2.5 px-3">Urut</th>
                    <th className="py-2.5 px-3">Nama Tingkat</th>
                    <th className="py-2.5 px-3">Jenjang</th>
                    <th className="py-2.5 px-3">Ket.</th>
                    <th className="py-2.5 px-3 text-right">Edit / Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedGrades.map((g) => (
                    <tr key={g.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-bold text-[#0F172A] tabular-nums">#{g.order}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{g.name}</td>
                      <td className="py-2.5 px-3">
                        <span className="inline-block px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 text-slate-700 text-[10px] font-bold">
                          {shortLevelLabel(g.level)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        {g.isFinal ? (
                          <span className="inline-block px-2 py-0.5 rounded-md border border-rose-300 bg-rose-50 text-rose-700 text-[10px] font-bold whitespace-nowrap">
                            Tingkat Akhir
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGradeId(g.id);
                              setGradeOrder(String(g.order));
                              setGradeName(g.name);
                              setGradeLevel(g.level);
                              setGradeIsFinal(g.isFinal);
                            }}
                            className="p-1.5 rounded-lg border border-blue-200 text-[#2563EB] hover:bg-blue-50 cursor-pointer"
                            aria-label={`Edit ${g.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteGrade(g)}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            aria-label={`Hapus ${g.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Card 3: 3. Jurusan / Peminatan / Kurikulum */}
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5">
            <div className="flex items-center gap-2 mb-4">
              <Network className="w-5 h-5 text-[#2563EB] shrink-0" />
              <h2 className="text-base font-bold text-[#0F172A]">
                3. Jurusan / Peminatan / Kurikulum
              </h2>
            </div>

            <form onSubmit={handleSaveMajor} className="bg-slate-50/90 border border-slate-200/70 rounded-2xl p-3.5 mb-4 space-y-3">
              <div className="grid grid-cols-12 gap-2.5 items-end">
                <div className="col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={majorCode}
                    onChange={(e) => setMajorCode(e.target.value)}
                    placeholder="TKJ / MIPA"
                    className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>
                <div className="col-span-8">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Jurusan / Peminatan / Kurikulum <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={majorName}
                    onChange={(e) => setMajorName(e.target.value)}
                    placeholder="Contoh: Teknik Jaringan Komputer"
                    className="w-full px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={majorActive}
                    onChange={(e) => setMajorActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-[#2563EB]"
                  />
                  <span>Jurusan Aktif Digunakan</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingMajorId ? 'Update Jurusan' : 'Tambah Jurusan'}</span>
                  </button>
                  {editingMajorId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMajorId(null);
                        setMajorCode('');
                        setMajorName('');
                        setMajorActive(true);
                      }}
                      className="px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs hover:bg-slate-100 cursor-pointer"
                    >
                      Batal
                    </button>
                  )}
                </div>
              </div>
            </form>

            <div className="overflow-auto max-h-[300px] rounded-xl border border-slate-200/80">
              <table className="w-full text-left border-collapse text-xs min-w-[340px]">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 z-10">
                  <tr className="text-slate-700 font-bold">
                    <th className="py-2.5 px-3">Kode</th>
                    <th className="py-2.5 px-3">Nama Jurusan / Peminatan</th>
                    <th className="py-2.5 px-3 text-right">Edit / Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {academic.majors.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-6 text-center text-slate-400">
                        Belum ada data jurusan.
                      </td>
                    </tr>
                  ) : (
                    academic.majors.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-lg text-[10px] font-extrabold tracking-wide ${
                              m.active
                                ? 'bg-cyan-400 text-slate-900'
                                : 'bg-slate-200 text-slate-500'
                            }`}
                          >
                            {m.code}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-800">
                          {m.name}
                          {!m.active && (
                            <span className="ml-2 text-[10px] text-slate-400 font-semibold">
                              (Nonaktif)
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMajorId(m.id);
                                setMajorCode(m.code);
                                setMajorName(m.name);
                                setMajorActive(m.active);
                              }}
                              className="p-1.5 rounded-lg border border-blue-200 text-[#2563EB] hover:bg-blue-50 cursor-pointer"
                              aria-label={`Edit ${m.code}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMajor(m)}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label={`Hapus ${m.code}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right Column: Card 4 */}
        <div className="xl:col-span-7 min-w-0">
          <section className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-[#2563EB] shrink-0" />
                <h2 className="text-base font-bold text-[#0F172A]">
                  4. Master Kelas / Rombongan Belajar &amp; Wali Kelas
                </h2>
              </div>

              <button
                type="button"
                onClick={openWizard}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-900 text-sm font-bold shadow-sm transition-colors cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Wizard Naik Kelas Massal</span>
              </button>
            </div>

            {/* Form Tambah / Edit Kelas */}
            <form onSubmit={handleSaveClass} className="bg-slate-50/90 border border-slate-200/70 rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-sm font-bold text-[#1D4ED8]">
                <Plus className="w-4 h-4" />
                <span>
                  {editingClassId
                    ? 'Edit Kelas / Rombongan Belajar:'
                    : 'Tambah Kelas / Rombongan Belajar Baru:'}
                </span>
              </div>

              {classError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {classError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Ajaran <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={effectiveClassTaId}
                    onChange={(e) => setClassTaId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  >
                    {academic.academicYears.map((ta) => (
                      <option key={ta.id} value={ta.id}>
                        {formatTaOption(ta)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tingkat Kelas <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={effectiveClassGradeId}
                    onChange={(e) => setClassGradeId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  >
                    {sortedGrades.map((g) => (
                      <option key={g.id} value={g.id}>
                        #{g.order} - {g.name} ({shortLevelLabel(g.level)})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jurusan / Peminatan
                  </label>
                  <select
                    value={classMajorId}
                    onChange={(e) => setClassMajorId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  >
                    <option value="">-- Tanpa Jurusan / Umum --</option>
                    {academic.majors
                      .filter((m) => m.active || m.id === classMajorId)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.code} — {m.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Kelas (Rombel) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Misal: VII-A / X TJKT"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>

                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Guru Wali Kelas (Maks. 2 Beda Jenjang)
                  </label>
                  <select
                    value={classTeacherId}
                    onChange={(e) => setClassTeacherId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  >
                    <option value="">-- Belum Ditentukan --</option>
                    {teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                    Aturan: 1 Guru tidak boleh merangkap di jenjang yang sama (maks. 2 kelas beda jenjang).
                  </p>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ruangan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={classRoom}
                    onChange={(e) => setClassRoom(e.target.value)}
                    placeholder="R. 01 / Lab"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={classActive}
                    onChange={(e) => setClassActive(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-[#2563EB]"
                  />
                  <span>Kelas Aktif Digunakan</span>
                </label>

                <div className="flex items-center gap-2">
                  {editingClassId && (
                    <button
                      type="button"
                      onClick={resetClassForm}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Batal Edit
                    </button>
                  )}
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold shadow-sm cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{editingClassId ? 'Perbarui Kelas' : 'Simpan Kelas Baru'}</span>
                  </button>
                </div>
              </div>
            </form>

            {/* Amber Copy Bar */}
            <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-3.5 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-800">
              <Copy className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Salin Semua Kelas dari TA:</span>
              <select
                value={effectiveCopySourceTaId}
                onChange={(e) => setCopySourceTaId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold"
              >
                {academic.academicYears.map((ta) => (
                  <option key={ta.id} value={ta.id}>
                    {formatTaOption(ta)}
                  </option>
                ))}
              </select>
              <span>ke TA Tujuan:</span>
              <select
                value={effectiveCopyTargetTaId}
                onChange={(e) => setCopyTargetTaId(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold"
              >
                {academic.academicYears.map((ta) => (
                  <option key={ta.id} value={ta.id}>
                    {formatTaOption(ta)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCopyClassStructure}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Salin Struktur Kelas
              </button>
            </div>

            {/* Filter & Kosongkan */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-700">Filter Tahun Ajaran:</span>
                <select
                  value={effectiveFilterTaId}
                  onChange={(e) => setFilterTaId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500"
                >
                  {academic.academicYears.map((ta) => (
                    <option key={ta.id} value={ta.id}>
                      {ta.label} - {ta.semester.toUpperCase()}
                      {ta.active ? ' (AKTIF)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleClearClassesInTa}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan Kelas di TA Ini</span>
              </button>
            </div>

            {/* Table Master Kelas */}
            <div className="overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full text-left border-collapse text-xs min-w-[600px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                    <th className="py-3 px-3.5">Nama Kelas</th>
                    <th className="py-3 px-3.5">Tingkat</th>
                    <th className="py-3 px-3.5">Jurusan</th>
                    <th className="py-3 px-3.5">Wali Kelas</th>
                    <th className="py-3 px-3.5 text-center">Murid</th>
                    <th className="py-3 px-3.5 text-right">Edit / Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClassrooms.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        Belum ada kelas / rombongan belajar pada Tahun Ajaran ini. Tambahkan melalui formulir di atas.
                      </td>
                    </tr>
                  ) : (
                    filteredClassrooms.map((cls) => {
                      const grade = academic.gradeLevels.find((g) => g.id === cls.gradeLevelId);
                      const major = academic.majors.find((m) => m.id === cls.majorId);
                      const teacher = state.users.find((u) => u.id === cls.teacherId);
                      const studentCount = grade
                        ? state.students.filter(
                            (s) => s.status !== 'alumni' && s.kelas === String(grade.order),
                          ).length
                        : 0;

                      return (
                        <tr key={cls.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-3.5">
                            <div className="font-bold text-[#1D4ED8] text-sm">{cls.name}</div>
                            {cls.room && (
                              <div className="text-[11px] text-slate-500">{cls.room}</div>
                            )}
                            {!cls.active && (
                              <span className="inline-block mt-0.5 text-[10px] font-semibold text-slate-400">
                                Nonaktif
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5">
                            <div className="font-medium text-slate-800">
                              {grade ? grade.name : '-'}
                            </div>
                            {grade && (
                              <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-700 text-[10px] font-bold">
                                {shortLevelLabel(grade.level)}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5">
                            <span className="inline-block px-2.5 py-0.5 rounded-full border border-cyan-400 bg-cyan-50 text-cyan-800 text-[10px] font-extrabold tracking-wide">
                              {major ? major.code : 'UMUM'}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 font-medium text-slate-800">
                            {teacher ? teacher.name : <span className="text-slate-400">Belum ditentukan</span>}
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span className="inline-block px-2.5 py-1 rounded-full bg-[#2563EB] text-white text-[11px] font-bold tabular-nums whitespace-nowrap">
                              {studentCount} siswa
                            </span>
                          </td>
                          <td className="py-3 px-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClassId(cls.id);
                                  setClassTaId(cls.academicYearId);
                                  setClassGradeId(cls.gradeLevelId);
                                  setClassMajorId(cls.majorId);
                                  setClassName(cls.name);
                                  setClassTeacherId(cls.teacherId);
                                  setClassRoom(cls.room);
                                  setClassActive(cls.active);
                                  setClassError(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 text-[#2563EB] hover:bg-blue-50 text-[11px] font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteClass(cls)}
                                className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                aria-label={`Hapus kelas ${cls.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {/* In-app Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-100 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[#0F172A]">{confirmModal.title}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{confirmModal.description}</p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmModal.onConfirm}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold cursor-pointer"
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Wizard Naik Kelas Massal Modal */}
      {wizardOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setWizardOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-amber-400 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-slate-900 font-extrabold">
                <ArrowUpRight className="w-5 h-5" />
                <span>Wizard Naik Kelas Massal</span>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="p-1 rounded-lg hover:bg-black/10 text-slate-900 cursor-pointer"
                aria-label="Tutup wizard"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-bold text-slate-700">Pilih Kelas Asal:</label>
                  <select
                    value={wizardClass}
                    onChange={(e) => handleWizardClassChange(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-sm font-semibold"
                  >
                    {sortedGrades.map((g) => (
                      <option key={g.id} value={String(g.order)}>
                        Kelas {g.order} — {g.name}
                        {g.isFinal ? ' (Tingkat Akhir)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {wizardStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleAllWizardStudents}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {wizardSelectedIds.length === wizardStudents.length
                        ? 'Batal Pilih Semua'
                        : 'Pilih Semua'}
                    </span>
                  </button>
                )}
              </div>

              {wizardResult && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                  {wizardResult}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                {wizardStudents.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400">
                    Tidak ada siswa aktif di Kelas {wizardClass}.
                  </div>
                ) : (
                  wizardStudents.map((s) => {
                    const checked = wizardSelectedIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleWizardStudent(s.id)}
                            className="w-4 h-4 rounded accent-[#2563EB]"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#0F172A] truncate">
                              {s.name}
                            </div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              NIS: {s.nis} · {s.gender === 'P' ? 'Perempuan' : 'Laki-laki'}
                            </div>
                          </div>
                        </div>
                        {s.lastPromotionStatus && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              s.lastPromotionStatus === 'naik'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {s.lastPromotionStatus === 'naik' ? 'Naik' : 'Tidak Naik'}
                          </span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="text-xs font-semibold text-slate-600 tabular-nums">
                {wizardSelectedIds.length} dari {wizardStudents.length} siswa dipilih
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => runWizardAction('tidak_naik')}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                >
                  Tidak Naik
                </button>
                <button
                  type="button"
                  onClick={() => runWizardAction('naik')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Naik Kelas
                </button>
                <button
                  type="button"
                  onClick={() => runWizardAction('alumni')}
                  className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer ${
                    wizardGradeMeta?.isFinal
                      ? 'bg-purple-700 hover:bg-purple-800 ring-2 ring-purple-300'
                      : 'bg-purple-600 hover:bg-purple-700'
                  }`}
                >
                  Lulus / Alumni
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
