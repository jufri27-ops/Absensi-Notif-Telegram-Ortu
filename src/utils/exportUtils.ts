import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AttendanceRecord, SchoolProfile, Student } from '../types';
import { formatIndoDate } from '../data/seedData';

export type PageOrientation = 'portrait' | 'landscape';

export type AttendanceDayCode = 'H' | 'T' | 'I' | 'S' | 'A' | '-';

export interface MonthlyMatrixRow {
  studentId: string;
  nis: string;
  name: string;
  kelas: string;
  gender: 'L' | 'P';
  days: AttendanceDayCode[]; // index 0 = day 1
  totals: {
    H: number;
    T: number;
    I: number;
    S: number;
    A: number;
  };
  pct: number;
}

export interface MonthlyMatrixData {
  year: number;
  month: number; // 1..12
  monthName: string;
  monthLabel: string; // e.g. "Januari 2027"
  daysInMonth: number;
  classHeading: string; // e.g. "KELAS VI" or "SELURUH KELAS"
  titleLine: string; // e.g. "LAPORAN REKAPITULASI KEHADIRAN MURID — KELAS VI (Januari 2027)"
  rows: MonthlyMatrixRow[];
}

const INDO_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const ROMAN_CLASSES: Record<string, string> = {
  '1': 'I',
  '2': 'II',
  '3': 'III',
  '4': 'IV',
  '5': 'V',
  '6': 'VI',
  '7': 'VII',
  '8': 'VIII',
  '9': 'IX',
  '10': 'X',
  '11': 'XI',
  '12': 'XII',
};

export function toRomanClass(kelas: string): string {
  return ROMAN_CLASSES[String(kelas)] || String(kelas);
}

export function statusToDayCode(status: AttendanceRecord['status']): AttendanceDayCode {
  if (status === 'Hadir') return 'H';
  if (status === 'Hadir Terlambat') return 'T';
  if (status === 'Ijin') return 'I';
  if (status === 'Sakit') return 'S';
  if (status === 'Alfa') return 'A';
  return '-';
}

export function buildMonthlyMatrixData(params: {
  students: Student[];
  records: AttendanceRecord[];
  monthYear: string; // YYYY-MM
  classFilter: string;
  onlyStudentId?: string;
}): MonthlyMatrixData {
  const { students, records, monthYear, classFilter, onlyStudentId } = params;
  const fallbackDate = new Date();
  const match = /^(\d{4})-(\d{2})$/.exec(monthYear || '');
  const year = match ? Number(match[1]) : fallbackDate.getFullYear();
  const month = match ? Math.min(12, Math.max(1, Number(match[2]))) : fallbackDate.getMonth() + 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthName = INDO_MONTH_NAMES[month - 1] || 'Januari';
  const monthLabel = `${monthName} ${year}`;
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const classHeading =
    classFilter === 'all' ? 'SELURUH KELAS' : `KELAS ${toRomanClass(classFilter)}`;
  const titleLine = `LAPORAN REKAPITULASI KEHADIRAN MURID — ${classHeading} (${monthLabel})`;

  // Map student info from active students + any student present in this month's records
  const studentMap = new Map<string, { studentId: string; nis: string; name: string; kelas: string; gender: 'L' | 'P' }>();

  for (const s of students) {
    if (s.status === 'alumni') continue;
    if (onlyStudentId && s.id !== onlyStudentId) continue;
    if (classFilter !== 'all' && s.kelas !== classFilter) continue;
    studentMap.set(s.id, {
      studentId: s.id,
      nis: s.nis,
      name: s.name,
      kelas: s.kelas,
      gender: s.gender === 'P' ? 'P' : 'L',
    });
  }

  // Index latest attendance record per (studentId, date)
  const recordByStudentDate = new Map<string, AttendanceRecord>();
  for (const r of records) {
    if (!r.date.startsWith(monthPrefix)) continue;
    if (onlyStudentId && r.studentId !== onlyStudentId) continue;
    if (classFilter !== 'all' && r.kelas !== classFilter) continue;

    if (!studentMap.has(r.studentId)) {
      const matchedStu = students.find((s) => s.id === r.studentId);
      studentMap.set(r.studentId, {
        studentId: r.studentId,
        nis: r.nis,
        name: r.studentName,
        kelas: r.kelas,
        gender: matchedStu?.gender === 'P' ? 'P' : 'L',
      });
    }

    const key = `${r.studentId}__${r.date}`;
    const prev = recordByStudentDate.get(key);
    if (!prev || r.timestamp >= prev.timestamp) {
      recordByStudentDate.set(key, r);
    }
  }

  const orderedStudents = Array.from(studentMap.values()).sort((a, b) => {
    const ka = Number(a.kelas) || 0;
    const kb = Number(b.kelas) || 0;
    if (ka !== kb) return ka - kb;
    return a.name.localeCompare(b.name, 'id', { sensitivity: 'base' });
  });

  const rows: MonthlyMatrixRow[] = orderedStudents.map((stu) => {
    const days: AttendanceDayCode[] = [];
    const totals = { H: 0, T: 0, I: 0, S: 0, A: 0 };

    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateStr = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const rec = recordByStudentDate.get(`${stu.studentId}__${dateStr}`);
      const code: AttendanceDayCode = rec ? statusToDayCode(rec.status) : '-';
      days.push(code);
      if (code !== '-') {
        totals[code] += 1;
      }
    }

    const totalRecorded = totals.H + totals.T + totals.I + totals.S + totals.A;
    const pct = totalRecorded > 0 ? Math.round(((totals.H + totals.T) / totalRecorded) * 100) : 0;

    return {
      ...stu,
      days,
      totals,
      pct,
    };
  });

  return {
    year,
    month,
    monthName,
    monthLabel,
    daysInMonth,
    classHeading,
    titleLine,
    rows,
  };
}

function getDayCodeColor(code: string): string {
  if (code === 'H') return '#047857';
  if (code === 'T') return '#D97706';
  if (code === 'I') return '#2563EB';
  if (code === 'S') return '#7C3AED';
  if (code === 'A') return '#E11D48';
  return '#64748B';
}

function getDayCodeRgb(code: string): [number, number, number] {
  if (code === 'H') return [4, 120, 87];
  if (code === 'T') return [217, 119, 6];
  if (code === 'I') return [37, 99, 235];
  if (code === 'S') return [124, 58, 237];
  if (code === 'A') return [225, 29, 72];
  return [100, 116, 139];
}

export interface ReportExportParams {
  title: string;
  subtitle: string;
  records: AttendanceRecord[];
  profile: SchoolProfile;
  orientation?: PageOrientation;
  classLabel?: string;
  periodLabel?: string;
  printedBy?: string;
  showTeacherSignature?: boolean;
  teacherName?: string;
  teacherNip?: string;
  filename?: string;
  monthlyMatrix?: MonthlyMatrixData;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getStatusColor(status: string): string {
  if (status === 'Hadir') return '#047857';
  if (status === 'Hadir Terlambat') return '#B45309';
  if (status === 'Ijin') return '#1D4ED8';
  if (status === 'Sakit') return '#6D28D9';
  if (status === 'Alfa') return '#BE123C';
  return '#0F172A';
}

function getStatusRgb(status: string): [number, number, number] {
  if (status === 'Hadir') return [4, 120, 87];
  if (status === 'Hadir Terlambat') return [180, 83, 9];
  if (status === 'Ijin') return [29, 78, 216];
  if (status === 'Sakit') return [109, 40, 217];
  if (status === 'Alfa') return [190, 18, 60];
  return [15, 23, 42];
}

/**
 * Normalize an uploaded image data URL into a PNG data URL for jsPDF compatibility.
 */
async function loadImageAsPng(src?: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 200;
        canvas.height = img.naturalHeight || 200;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generate a real vector A4 PDF file directly in the browser using jsPDF + jspdf-autotable.
 * Works reliably inside sandboxed iframes without popup blockers.
 */
export async function downloadReportPdfA4(params: ReportExportParams): Promise<void> {
  const {
    title,
    subtitle,
    records,
    profile,
    orientation = 'portrait',
    classLabel = '-',
    periodLabel = '-',
    printedBy = 'Administrator Sekolah',
    showTeacherSignature = true,
    teacherName = '',
    teacherNip = '',
    filename = 'laporan-presensi-a4',
    monthlyMatrix,
  } = params;

  const isLandscape = orientation === 'landscape';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentW = pageW - marginX * 2;
  const printDate = formatIndoDate();

  // Optional logo & signature loaded cleanly
  const [logoImg, sigImg] = await Promise.all([
    loadImageAsPng(profile.logoUrl),
    loadImageAsPng(profile.signatureUrl),
  ]);

  let y = 11;

  // --- KOP SURAT RESMI ---
  const logoSize = 18;
  if (logoImg) {
    const ratio = logoImg.width / Math.max(logoImg.height, 1);
    const drawW = ratio >= 1 ? logoSize : logoSize * ratio;
    const drawH = ratio >= 1 ? logoSize / ratio : logoSize;
    doc.addImage(
      logoImg.dataUrl,
      'PNG',
      marginX + (logoSize - drawW) / 2,
      y + (logoSize - drawH) / 2,
      drawW,
      drawH,
    );
  } else {
    doc.setFillColor(22, 44, 117);
    doc.roundedRect(marginX, y, logoSize, logoSize, 3, 3, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('SG', marginX + logoSize / 2, y + 11.2, { align: 'center' });
  }

  const centerX = pageW / 2;
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('LAPORAN SISTEM PRESENSI SISWA', centerX, y + 3.5, { align: 'center' });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(profile.name.toUpperCase(), centerX, y + 9.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text(profile.address, centerX, y + 13.8, { align: 'center' });

  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  const pdfContactParts = [
    `NPSN: ${profile.npsn}`,
    `Telp: ${profile.phone}`,
    `WA: ${profile.whatsapp}`,
    ...(profile.telegram?.trim() ? [`TG: ${profile.telegram.trim()}`] : []),
    `Web: ${profile.website}`,
  ];
  doc.text(
    pdfContactParts.join('  ·  '),
    centerX,
    y + 17.5,
    { align: 'center' },
  );

  // Double horizontal line under letterhead
  y += 20.5;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.75);
  doc.line(marginX, y, pageW - marginX, y);
  doc.setLineWidth(0.25);
  doc.line(marginX, y + 1.1, pageW - marginX, y + 1.1);

  // --- JUDUL LAPORAN ---
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(monthlyMatrix ? 10.5 : 11.5);
  doc.setTextColor(15, 23, 42);
  const titleUpper = monthlyMatrix ? monthlyMatrix.titleLine : title.toUpperCase();
  doc.text(titleUpper, centerX, y, { align: 'center' });
  const titleW = doc.getTextWidth(titleUpper);
  if (!monthlyMatrix) {
    doc.setLineWidth(0.35);
    doc.line(centerX - titleW / 2, y + 1, centerX + titleW / 2, y + 1);
  }

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(monthlyMatrix ? `${profile.address}${profile.phone ? ` | Telp: ${profile.phone}` : ''}` : subtitle, centerX, y, { align: 'center' });

  if (monthlyMatrix) {
    // --- TABEL MATRIKS PRESENSI BULANAN (1..daysInMonth + H T I S A) ---
    y += 5.5;
    const days = Array.from({ length: monthlyMatrix.daysInMonth }, (_, i) => String(i + 1));
    const totalCols = 4 + monthlyMatrix.daysInMonth + 6;
    const fixedNoW = 6.5;
    const fixedNisW = isLandscape ? 14 : 11;
    const fixedNameW = isLandscape ? 44 : 30;
    const fixedLpW = 6.5;
    const fixedRecapW = isLandscape ? 6.2 : 4.4;
    const fixedPctW = isLandscape ? 9.5 : 7.5;
    const remainingW = Math.max(
      contentW - fixedNoW - fixedNisW - fixedNameW - fixedLpW - fixedRecapW * 5 - fixedPctW,
      monthlyMatrix.daysInMonth * 3,
    );
    const dayColW = remainingW / monthlyMatrix.daysInMonth;

    const matrixHead: Array<Array<string | { content: string; rowSpan?: number; colSpan?: number; styles?: Record<string, unknown> }>> = [
      [
        { content: 'No', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'NIS', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Nama Murid', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
        { content: 'L/P', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: `Tanggal (${monthlyMatrix.monthLabel})`, colSpan: monthlyMatrix.daysInMonth, styles: { halign: 'center', valign: 'middle' } },
        { content: 'Rekap', colSpan: 5, styles: { halign: 'center', valign: 'middle' } },
        { content: '%', rowSpan: 2, styles: { halign: 'center', valign: 'middle', textColor: [22, 44, 117] } },
      ],
      [
        ...days,
        { content: 'H', styles: { textColor: [4, 120, 87], halign: 'center' } },
        { content: 'T', styles: { textColor: [217, 119, 6], halign: 'center' } },
        { content: 'I', styles: { textColor: [37, 99, 235], halign: 'center' } },
        { content: 'S', styles: { textColor: [124, 58, 237], halign: 'center' } },
        { content: 'A', styles: { textColor: [225, 29, 72], halign: 'center' } },
      ],
    ];

    const matrixBody =
      monthlyMatrix.rows.length > 0
        ? monthlyMatrix.rows.map((row, idx) => [
            String(idx + 1),
            row.nis,
            row.name.toUpperCase(),
            row.gender,
            ...row.days,
            String(row.totals.H),
            String(row.totals.T),
            String(row.totals.I),
            String(row.totals.S),
            String(row.totals.A),
            `${row.pct}%`,
          ])
        : [
            [
              {
                content: 'Belum ada data murid aktif pada kelas yang dipilih.',
                colSpan: totalCols,
                styles: { halign: 'center', fontStyle: 'italic', textColor: [100, 116, 139] },
              },
            ] as unknown as string[],
          ];

    const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold' }> = {
      0: { cellWidth: fixedNoW, halign: 'center' },
      1: { cellWidth: fixedNisW, halign: 'center' },
      2: { cellWidth: fixedNameW, halign: 'left', fontStyle: 'bold' },
      3: { cellWidth: fixedLpW, halign: 'center' },
    };
    for (let i = 0; i < monthlyMatrix.daysInMonth; i += 1) {
      columnStyles[4 + i] = { cellWidth: dayColW, halign: 'center' };
    }
    const recapStart = 4 + monthlyMatrix.daysInMonth;
    for (let i = 0; i < 5; i += 1) {
      columnStyles[recapStart + i] = { cellWidth: fixedRecapW, halign: 'center', fontStyle: 'bold' };
    }
    columnStyles[recapStart + 5] = { cellWidth: fixedPctW, halign: 'center', fontStyle: 'bold' };

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: matrixHead as never,
      body: matrixBody as never,
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: isLandscape ? 6.4 : 5.2,
        cellPadding: { top: 1.5, right: 0.6, bottom: 1.5, left: 0.6 },
        lineColor: [203, 213, 225],
        lineWidth: 0.18,
        textColor: [15, 23, 42],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        halign: 'center',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        fontSize: isLandscape ? 6.4 : 5.1,
      },
      columnStyles,
      didParseCell: (data) => {
        if (data.section === 'body') {
          const c = data.column.index;
          if (c >= 4 && c < recapStart) {
            const val = String(data.cell.raw || '-');
            data.cell.styles.textColor = getDayCodeRgb(val);
            if (val !== '-') data.cell.styles.fontStyle = 'bold';
          } else if (c === recapStart) {
            data.cell.styles.textColor = [4, 120, 87];
          } else if (c === recapStart + 1) {
            data.cell.styles.textColor = [217, 119, 6];
          } else if (c === recapStart + 2) {
            data.cell.styles.textColor = [37, 99, 235];
          } else if (c === recapStart + 3) {
            data.cell.styles.textColor = [124, 58, 237];
          } else if (c === recapStart + 4) {
            data.cell.styles.textColor = [225, 29, 72];
          } else if (c === recapStart + 5) {
            data.cell.styles.textColor = [22, 44, 117];
          }
        }
      },
    });

    const matrixEndY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      'Keterangan:  H = Hadir   ·   T = Terlambat   ·   I = Ijin   ·   S = Sakit   ·   A = Alfa   ·   - = Belum ada catatan presensi',
      marginX,
      matrixEndY + 4.5,
    );
  } else {
    // --- METADATA ---
    y += 6.5;
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    const col2X = marginX + contentW * 0.54;
    doc.setFont('helvetica', 'bold');
    doc.text('Periode', marginX, y);
    doc.text('Tanggal Cetak', col2X, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${periodLabel}`, marginX + 22, y);
    doc.text(`: ${printDate}`, col2X + 24, y);

    y += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.text('Kelas', marginX, y);
    doc.text('Dicetak Oleh', col2X, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${classLabel}`, marginX + 22, y);
    doc.text(`: ${printedBy}`, col2X + 24, y);

    // --- RINGKASAN STATISTIK ---
    y += 4.5;
    const hadir = records.filter((r) => r.status === 'Hadir').length;
    const terlambat = records.filter((r) => r.status === 'Hadir Terlambat').length;
    const ijin = records.filter((r) => r.status === 'Ijin').length;
    const sakit = records.filter((r) => r.status === 'Sakit').length;
    const alfa = records.filter((r) => r.status === 'Alfa').length;
    const pctHadir = records.length > 0 ? Math.round(((hadir + terlambat) / records.length) * 100) : 0;

    const summaryItems: { label: string; value: string; color: [number, number, number] }[] = [
      { label: 'TOTAL DATA', value: String(records.length), color: [15, 23, 42] },
      { label: 'HADIR', value: String(hadir), color: [4, 120, 87] },
      { label: 'TERLAMBAT', value: String(terlambat), color: [180, 83, 9] },
      { label: 'IJIN', value: String(ijin), color: [29, 78, 216] },
      { label: 'SAKIT', value: String(sakit), color: [109, 40, 217] },
      { label: 'ALFA', value: String(alfa), color: [190, 18, 60] },
      { label: 'KEHADIRAN', value: `${pctHadir}%`, color: [22, 44, 117] },
    ];

    const boxW = contentW / summaryItems.length;
    const boxH = 12.5;
    summaryItems.forEach((item, idx) => {
      const x = marginX + idx * boxW;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.25);
      doc.rect(x, y, boxW, boxH, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(71, 85, 105);
      doc.text(item.label, x + boxW / 2, y + 4.3, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(item.color[0], item.color[1], item.color[2]);
      doc.text(item.value, x + boxW / 2, y + 9.8, { align: 'center' });
    });

    // --- TABEL PRESENSI PRESISI ---
    y += boxH + 4;

    const colFractions = isLandscape
      ? [0.04, 0.11, 0.11, 0.23, 0.08, 0.09, 0.09, 0.13, 0.12]
      : [0.05, 0.12, 0.12, 0.24, 0.08, 0.09, 0.09, 0.12, 0.09];

    const tableRows =
      records.length > 0
        ? records.map((r, idx) => [
            String(idx + 1),
            r.date,
            r.nis,
            r.studentName,
            `Kls ${r.kelas}`,
            r.timeIn || '-',
            r.timeOut || '-',
            r.status,
            r.scanMethod,
          ])
        : [['-', '-', '-', 'Belum ada data presensi pada periode ini.', '-', '-', '-', '-', '-']];

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: [['No', 'Tanggal', 'NIS', 'Nama Siswa', 'Kelas', 'Masuk', 'Pulang', 'Status', 'Metode']],
      body: tableRows,
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        font: 'helvetica',
        fontSize: isLandscape ? 8 : 7.4,
        cellPadding: { top: 2.1, right: 1.8, bottom: 2.1, left: 1.8 },
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
        textColor: [15, 23, 42],
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [22, 44, 117],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: isLandscape ? 8 : 7.5,
        lineColor: [22, 44, 117],
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: contentW * colFractions[0], halign: 'center' },
        1: { cellWidth: contentW * colFractions[1], halign: 'center' },
        2: { cellWidth: contentW * colFractions[2], halign: 'center' },
        3: { cellWidth: contentW * colFractions[3], halign: 'left', fontStyle: 'bold' },
        4: { cellWidth: contentW * colFractions[4], halign: 'center' },
        5: { cellWidth: contentW * colFractions[5], halign: 'center' },
        6: { cellWidth: contentW * colFractions[6], halign: 'center' },
        7: { cellWidth: contentW * colFractions[7], halign: 'center', fontStyle: 'bold' },
        8: { cellWidth: contentW * colFractions[8], halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 7) {
          const val = String(data.cell.raw || '');
          data.cell.styles.textColor = getStatusRgb(val);
        }
      },
    });
  }

  // --- BLOK TANDA TANGAN ---
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 20;
  let sigY = finalY + 10;
  if (sigY + 34 > pageH - 14) {
    doc.addPage();
    sigY = 20;
  }

  const leftColCenter = marginX + contentW * 0.25;
  const rightColCenter = marginX + contentW * 0.75;

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');

  // Kiri: Kepala Sekolah
  doc.setFontSize(8.5);
  doc.text('Mengetahui,', leftColCenter, sigY, { align: 'center' });
  doc.text(`Kepala ${profile.name}`, leftColCenter, sigY + 4, { align: 'center' });

  if (sigImg) {
    const maxW = 34;
    const maxH = 14;
    const ratio = sigImg.width / Math.max(sigImg.height, 1);
    let dw = maxW;
    let dh = dw / ratio;
    if (dh > maxH) {
      dh = maxH;
      dw = dh * ratio;
    }
    doc.addImage(sigImg.dataUrl, 'PNG', leftColCenter - dw / 2, sigY + 6, dw, dh);
  }

  doc.setFont('helvetica', 'bold');
  const pName = profile.principalName;
  doc.text(pName, leftColCenter, sigY + 24, { align: 'center' });
  const pNameW = doc.getTextWidth(pName);
  doc.setLineWidth(0.3);
  doc.line(leftColCenter - pNameW / 2, sigY + 24.8, leftColCenter + pNameW / 2, sigY + 24.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`NIP. ${profile.principalNip}`, leftColCenter, sigY + 28.5, { align: 'center' });

  // Kanan: Wali Kelas / Petugas Presensi
  if (showTeacherSignature) {
    doc.setFontSize(8.5);
    doc.text(printDate, rightColCenter, sigY, { align: 'center' });
    doc.text(`Wali Kelas / Petugas Presensi (${classLabel})`, rightColCenter, sigY + 4, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    const tLabel = teacherName.trim() || '( ........................................ )';
    doc.text(tLabel, rightColCenter, sigY + 24, { align: 'center' });
    if (teacherName.trim()) {
      const tW = doc.getTextWidth(tLabel);
      doc.setLineWidth(0.3);
      doc.line(rightColCenter - tW / 2, sigY + 24.8, rightColCenter + tW / 2, sigY + 24.8);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(
      teacherNip.trim() ? `NIP. ${teacherNip.trim()}` : 'NIP. ....................................',
      rightColCenter,
      sigY + 28.5,
      { align: 'center' },
    );
  } else {
    doc.setFontSize(8.5);
    doc.text(printDate, rightColCenter, sigY, { align: 'center' });
  }

  // --- FOOTER DI SETIAP HALAMAN ---
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 11, pageW - marginX, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen resmi HadirGo TG · Ukuran Kertas A4 (${isLandscape ? 'Lanskap' : 'Potret'}) · ${profile.name}`,
      marginX,
      pageH - 7,
    );
    doc.text(`Halaman ${i} dari ${totalPages}`, pageW - marginX, pageH - 7, { align: 'right' });
  }

  doc.save(`${filename}-${orientation}.pdf`);
}

/**
 * Shared HTML report builder (used for Word/Excel export and A4 HTML Print).
 */
export function buildReportInnerMarkup(params: {
  title: string;
  subtitle: string;
  records: AttendanceRecord[];
  profile: SchoolProfile;
  orientation?: PageOrientation;
  classLabel?: string;
  periodLabel?: string;
  printedBy?: string;
  showTeacherSignature?: boolean;
  teacherName?: string;
  teacherNip?: string;
  monthlyMatrix?: MonthlyMatrixData;
  forExcel?: boolean;
}) {
  const {
    title,
    subtitle,
    records,
    profile,
    orientation = 'portrait',
    classLabel = '-',
    periodLabel = '-',
    printedBy = 'Administrator Sekolah',
    showTeacherSignature = true,
    teacherName = '',
    teacherNip = '',
    monthlyMatrix,
    forExcel = false,
  } = params;

  const isLandscape = orientation === 'landscape';
  const printDate = formatIndoDate();

  const logoHtml = profile.logoUrl
    ? `<img src="${profile.logoUrl}" alt="Logo" class="kop-logo-img" />`
    : `<div class="kop-logo-fallback">SG</div>`;

  const sigHtml = profile.signatureUrl
    ? `<img src="${profile.signatureUrl}" alt="TTD" class="ttd-img" />`
    : `<div class="ttd-space">&nbsp;</div>`;

  const teacherDisplayName = teacherName.trim()
    ? escapeHtml(teacherName.trim())
    : '( ........................................ )';
  const teacherDisplayNip = teacherNip.trim()
    ? `NIP. ${escapeHtml(teacherNip.trim())}`
    : 'NIP. ....................................';

  const renderSignatureSection = (totalCols: number): string => {
    if (forExcel) {
      const leftSpan = Math.max(1, Math.floor(totalCols / 2));
      const rightSpan = Math.max(1, totalCols - leftSpan);
      return `
      <table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:none;margin-top:16pt;">
        <tr><td colspan="${totalCols}" style="height:12pt;border:none;">&nbsp;</td></tr>
        <tr>
          <td colspan="${leftSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:9pt;padding:2px 8px;">Mengetahui,</td>
          <td colspan="${rightSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:9pt;padding:2px 8px;">${escapeHtml(printDate)}</td>
        </tr>
        <tr>
          <td colspan="${leftSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:9pt;padding:2px 8px;">Kepala ${escapeHtml(profile.name)}</td>
          <td colspan="${rightSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:9pt;padding:2px 8px;">${showTeacherSignature ? `Wali Kelas / Petugas Presensi (${escapeHtml(classLabel)})` : '&nbsp;'}</td>
        </tr>
        <tr>
          <td colspan="${leftSpan}" align="center" valign="middle" style="height:46pt;text-align:center;vertical-align:middle;border:none;">${profile.signatureUrl ? `<img src="${profile.signatureUrl}" alt="TTD" height="50" style="height:50px;max-width:140px;" />` : '&nbsp;'}</td>
          <td colspan="${rightSpan}" align="center" valign="middle" style="height:46pt;text-align:center;vertical-align:middle;border:none;">&nbsp;</td>
        </tr>
        <tr>
          <td colspan="${leftSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:9pt;font-weight:bold;text-decoration:underline;color:#0F172A;padding:2px 8px;">${escapeHtml(profile.principalName)}</td>
          <td colspan="${rightSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:9pt;font-weight:bold;text-decoration:underline;color:#0F172A;padding:2px 8px;">${showTeacherSignature ? teacherDisplayName : '&nbsp;'}</td>
        </tr>
        <tr>
          <td colspan="${leftSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:8.2pt;color:#334155;padding:1px 8px;mso-number-format:'\\@';">NIP. ${escapeHtml(profile.principalNip)}</td>
          <td colspan="${rightSpan}" align="center" valign="top" style="text-align:center;vertical-align:top;border:none;font-size:8.2pt;color:#334155;padding:1px 8px;mso-number-format:'\\@';">${showTeacherSignature ? teacherDisplayNip : '&nbsp;'}</td>
        </tr>
      </table>`;
    }

    return `
      <table class="ttd-table" border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;margin-top:22px;border-collapse:collapse;table-layout:fixed;border:none;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        <tr>
          <td width="50%" align="center" valign="top" class="ttd-col" style="width:50%;text-align:center;vertical-align:top;border:none;padding:0 12px;">
            <p style="margin:0;">Mengetahui,<br/>Kepala ${escapeHtml(profile.name)}</p>
            ${sigHtml}
            <p class="ttd-name" style="margin:0;font-weight:700;text-decoration:underline;color:#0F172A;">${escapeHtml(profile.principalName)}</p>
            <p class="ttd-nip" style="margin:2px 0 0 0;font-size:8pt;color:#334155;">NIP. ${escapeHtml(profile.principalNip)}</p>
          </td>
          <td width="50%" align="center" valign="top" class="ttd-col" style="width:50%;text-align:center;vertical-align:top;border:none;padding:0 12px;">
            ${
              showTeacherSignature
                ? `
              <p style="margin:0;">${escapeHtml(printDate)}<br/>Wali Kelas / Petugas Presensi (${escapeHtml(classLabel)})</p>
              <div class="ttd-space">&nbsp;</div>
              <p class="ttd-name" style="margin:0;font-weight:700;text-decoration:underline;color:#0F172A;">${teacherDisplayName}</p>
              <p class="ttd-nip" style="margin:2px 0 0 0;font-size:8pt;color:#334155;">${teacherDisplayNip}</p>
            `
                : `<p style="margin:0;">${escapeHtml(printDate)}</p>`
            }
          </td>
        </tr>
      </table>`;
  };

  const renderFooterSection = (totalCols: number): string => {
    const leftText = `Dokumen resmi dicetak melalui Sistem Presensi HadirGo TG · Ukuran Kertas A4 (${isLandscape ? 'Lanskap' : 'Potret'})`;
    const rightText = `${escapeHtml(profile.name)} · NPSN ${escapeHtml(profile.npsn)}`;
    if (forExcel) {
      const leftSpan = Math.max(1, Math.ceil(totalCols * 0.65));
      const rightSpan = Math.max(1, totalCols - leftSpan);
      return `
      <table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:none;margin-top:12pt;">
        <tr>
          <td colspan="${leftSpan}" align="left" style="border-top:0.5pt solid #CBD5E1;border-bottom:none;border-left:none;border-right:none;padding-top:5px;font-size:7.5pt;color:#64748B;text-align:left;">${leftText}</td>
          <td colspan="${rightSpan}" align="right" style="border-top:0.5pt solid #CBD5E1;border-bottom:none;border-left:none;border-right:none;padding-top:5px;font-size:7.5pt;color:#64748B;text-align:right;">${rightText}</td>
        </tr>
      </table>`;
    }
    return `
      <table class="doc-footer-table" border="0" cellspacing="0" cellpadding="0" width="100%" style="width:100%;margin-top:16px;border-collapse:collapse;border-top:0.5pt solid #CBD5E1;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        <tr>
          <td align="left" class="doc-footer-left" style="padding-top:6px;font-size:7.2pt;color:#64748B;text-align:left;border:none;">${leftText}</td>
          <td align="right" class="doc-footer-right" style="padding-top:6px;font-size:7.2pt;color:#64748B;text-align:right;border:none;">${rightText}</td>
        </tr>
      </table>`;
  };

  const hadir = records.filter((r) => r.status === 'Hadir').length;
  const terlambat = records.filter((r) => r.status === 'Hadir Terlambat').length;
  const ijin = records.filter((r) => r.status === 'Ijin').length;
  const sakit = records.filter((r) => r.status === 'Sakit').length;
  const alfa = records.filter((r) => r.status === 'Alfa').length;
  const pctHadir = records.length > 0 ? Math.round(((hadir + terlambat) / records.length) * 100) : 0;

  const colWidths = isLandscape
    ? ['4%', '11%', '11%', '23%', '8%', '9%', '9%', '13%', '12%']
    : ['5%', '12%', '12%', '24%', '8%', '9%', '9%', '12%', '9%'];

  const rows = records
    .map(
      (r, idx) => `
      <tr>
        <td class="tc num">${idx + 1}</td>
        <td class="tc num">${escapeHtml(r.date)}</td>
        <td class="tc num">${escapeHtml(r.nis)}</td>
        <td class="tl name-cell">${escapeHtml(r.studentName)}</td>
        <td class="tc">Kls ${escapeHtml(r.kelas)}</td>
        <td class="tc num">${escapeHtml(r.timeIn || '-')}</td>
        <td class="tc num">${escapeHtml(r.timeOut || '-')}</td>
        <td class="tc status-cell" style="color:${getStatusColor(r.status)};">${escapeHtml(r.status)}</td>
        <td class="tc method-cell">${escapeHtml(r.scanMethod)}</td>
      </tr>`,
    )
    .join('');

  if (monthlyMatrix) {
    const dayHeaders = Array.from(
      { length: monthlyMatrix.daysInMonth },
      (_, i) => `<th class="m-day">${i + 1}</th>`,
    ).join('');

    const matrixBodyRows = monthlyMatrix.rows
      .map((row, idx) => {
        const dayCells = row.days
          .map(
            (code) =>
              `<td class="tc m-day-cell" style="color:${getDayCodeColor(code)};font-weight:${code === '-' ? '400' : '700'};">${code}</td>`,
          )
          .join('');
        return `
        <tr>
          <td class="tc num">${idx + 1}</td>
          <td class="tc num">${escapeHtml(row.nis)}</td>
          <td class="tl m-name-cell">${escapeHtml(row.name.toUpperCase())}</td>
          <td class="tc">${escapeHtml(row.gender)}</td>
          ${dayCells}
          <td class="tc m-recap" style="color:#047857;">${row.totals.H}</td>
          <td class="tc m-recap" style="color:#D97706;">${row.totals.T}</td>
          <td class="tc m-recap" style="color:#2563EB;">${row.totals.I}</td>
          <td class="tc m-recap" style="color:#7C3AED;">${row.totals.S}</td>
          <td class="tc m-recap" style="color:#E11D48;">${row.totals.A}</td>
          <td class="tc m-pct">${row.pct}%</td>
        </tr>`;
      })
      .join('');

    const totalCols = 4 + monthlyMatrix.daysInMonth + 6;

    return `
    <div class="a4-sheet ${isLandscape ? 'a4-landscape' : 'a4-portrait'}">
      <div class="kop kop-matrix">
        <div class="kop-side">${logoHtml}</div>
        <div class="kop-center">
          <p class="kop-kicker">Sistem Presensi Siswa · NPSN ${escapeHtml(profile.npsn)}</p>
          <h1 class="kop-name">${escapeHtml(profile.name)}</h1>
          <p class="kop-addr">${escapeHtml(profile.address)}${profile.phone ? ` &nbsp;|&nbsp; Telp: ${escapeHtml(profile.phone)}` : ''}${profile.whatsapp ? ` &nbsp;|&nbsp; WA: ${escapeHtml(profile.whatsapp)}` : ''}${profile.telegram?.trim() ? ` &nbsp;|&nbsp; TG: ${escapeHtml(profile.telegram.trim())}` : ''}</p>
          <p class="matrix-title">${escapeHtml(monthlyMatrix.titleLine)}</p>
        </div>
        <div class="kop-side"></div>
      </div>

      <table class="matrix-data">
        <thead>
          <tr>
            <th rowspan="2" style="width:${isLandscape ? '24px' : '20px'};">No</th>
            <th rowspan="2" style="width:${isLandscape ? '48px' : '38px'};">NIS</th>
            <th rowspan="2" class="tl" style="width:${isLandscape ? '160px' : '108px'};">Nama Murid</th>
            <th rowspan="2" style="width:${isLandscape ? '26px' : '22px'};">L/P</th>
            <th colspan="${monthlyMatrix.daysInMonth}">Tanggal (${escapeHtml(monthlyMatrix.monthLabel)})</th>
            <th colspan="5">Rekap</th>
            <th rowspan="2" class="m-pct-head">%</th>
          </tr>
          <tr>
            ${dayHeaders}
            <th class="m-recap-head" style="color:#047857;">H</th>
            <th class="m-recap-head" style="color:#D97706;">T</th>
            <th class="m-recap-head" style="color:#2563EB;">I</th>
            <th class="m-recap-head" style="color:#7C3AED;">S</th>
            <th class="m-recap-head" style="color:#E11D48;">A</th>
          </tr>
        </thead>
        <tbody>
          ${matrixBodyRows || `<tr><td colspan="${totalCols}" class="empty-row">Belum ada data murid aktif pada kelas yang dipilih.</td></tr>`}
        </tbody>
      </table>

      <div class="matrix-legend">
        <strong>Keterangan:</strong> &nbsp;
        <span style="color:#047857;font-weight:700;">H</span> = Hadir &nbsp;·&nbsp;
        <span style="color:#D97706;font-weight:700;">T</span> = Terlambat &nbsp;·&nbsp;
        <span style="color:#2563EB;font-weight:700;">I</span> = Ijin &nbsp;·&nbsp;
        <span style="color:#7C3AED;font-weight:700;">S</span> = Sakit &nbsp;·&nbsp;
        <span style="color:#E11D48;font-weight:700;">A</span> = Alfa &nbsp;·&nbsp;
        <span style="color:#64748B;">-</span> = Belum ada catatan
      </div>

      ${renderSignatureSection(totalCols)}

      ${renderFooterSection(totalCols)}
    </div>
    `;
  }

  return `
    <div class="a4-sheet ${isLandscape ? 'a4-landscape' : 'a4-portrait'}">
      <div class="kop">
        <div class="kop-side">${logoHtml}</div>
        <div class="kop-center">
          <p class="kop-kicker">Laporan Sistem Presensi Siswa</p>
          <h1 class="kop-name">${escapeHtml(profile.name)}</h1>
          <p class="kop-addr">${escapeHtml(profile.address)}</p>
          <p class="kop-contact">NPSN: ${escapeHtml(profile.npsn)} &nbsp;·&nbsp; Telp: ${escapeHtml(profile.phone)} &nbsp;·&nbsp; WA: ${escapeHtml(profile.whatsapp)}${profile.telegram?.trim() ? ` &nbsp;·&nbsp; TG: ${escapeHtml(profile.telegram.trim())}` : ''} &nbsp;·&nbsp; Web: ${escapeHtml(profile.website)}</p>
        </div>
        <div class="kop-side"></div>
      </div>

      <div class="judul">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(subtitle)}</p>
      </div>

      <table class="meta-table">
        <tr>
          <td class="meta-label">Periode</td>
          <td class="meta-val">: ${escapeHtml(periodLabel)}</td>
          <td class="meta-label">Tanggal Cetak</td>
          <td class="meta-val">: ${escapeHtml(printDate)}</td>
        </tr>
        <tr>
          <td class="meta-label">Kelas</td>
          <td class="meta-val">: ${escapeHtml(classLabel)}</td>
          <td class="meta-label">Dicetak Oleh</td>
          <td class="meta-val">: ${escapeHtml(printedBy)}</td>
        </tr>
      </table>

      <table class="summary">
        <tr>
          <td><span class="sum-label">Total Data</span><span class="sum-val" style="color:#0F172A;">${records.length}</span></td>
          <td><span class="sum-label">Hadir</span><span class="sum-val" style="color:#047857;">${hadir}</span></td>
          <td><span class="sum-label">Terlambat</span><span class="sum-val" style="color:#B45309;">${terlambat}</span></td>
          <td><span class="sum-label">Ijin</span><span class="sum-val" style="color:#1D4ED8;">${ijin}</span></td>
          <td><span class="sum-label">Sakit</span><span class="sum-val" style="color:#6D28D9;">${sakit}</span></td>
          <td><span class="sum-label">Alfa</span><span class="sum-val" style="color:#BE123C;">${alfa}</span></td>
          <td><span class="sum-label">Kehadiran</span><span class="sum-val" style="color:#162C75;">${pctHadir}%</span></td>
        </tr>
      </table>

      <table class="data">
        <colgroup>
          ${colWidths.map((w) => `<col style="width:${w};" />`).join('')}
        </colgroup>
        <thead>
          <tr>
            <th>No</th>
            <th>Tanggal</th>
            <th>NIS</th>
            <th>Nama Siswa</th>
            <th>Kelas</th>
            <th>Masuk</th>
            <th>Pulang</th>
            <th>Status</th>
            <th>Metode</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="9" class="empty-row">Belum ada data presensi pada periode dan kelas yang dipilih.</td></tr>'}
        </tbody>
      </table>

      ${renderSignatureSection(9)}

      ${renderFooterSection(9)}
    </div>
  `;
}

function buildReportStyles(orientation: PageOrientation, scopedPrefix = ''): string {
  const isLandscape = orientation === 'landscape';
  const p = scopedPrefix ? `${scopedPrefix} ` : '';
  return `
    ${p}.a4-sheet {
      width: 100%;
      background: #FFFFFF;
      color: #0F172A;
      font-family: Arial, Helvetica, sans-serif;
      font-size: ${isLandscape ? '9.2pt' : '8.8pt'};
      line-height: 1.35;
      box-sizing: border-box;
    }
    ${p}.a4-sheet * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    ${p}.kop {
      display: table;
      width: 100%;
      border-bottom: 3.5px double #0F172A;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    ${p}.kop-side { display: table-cell; width: 68px; vertical-align: middle; text-align: center; }
    ${p}.kop-center { display: table-cell; vertical-align: middle; text-align: center; padding: 0 10px; }
    ${p}.kop-logo-img { width: 58px; height: 58px; object-fit: contain; display: block; margin: 0 auto; }
    ${p}.kop-logo-fallback {
      width: 54px; height: 54px; border-radius: 10px; background: #162C75; color: #FFFFFF;
      font-weight: 800; font-size: 18px; line-height: 54px; text-align: center; margin: 0 auto;
    }
    ${p}.kop-kicker { font-size: 8.2pt; letter-spacing: 0.6px; text-transform: uppercase; color: #334155; margin: 0 0 2px 0; }
    ${p}.kop-name { font-size: 15.5pt; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; color: #0F172A; margin: 0; line-height: 1.15; }
    ${p}.kop-addr { font-size: 8.3pt; color: #334155; margin: 3px 0 0 0; }
    ${p}.kop-contact { font-size: 7.8pt; color: #475569; margin: 1px 0 0 0; }
    ${p}.judul { text-align: center; margin: 10px 0 10px 0; }
    ${p}.judul h2 {
      margin: 0; font-size: 12pt; font-weight: 800; text-transform: uppercase;
      letter-spacing: 0.4px; color: #0F172A; text-decoration: underline; text-underline-offset: 3px;
    }
    ${p}.judul p { margin: 3px 0 0 0; font-size: 8.3pt; color: #475569; }
    ${p}.meta-table { width: 100%; border-collapse: collapse; margin-bottom: 9px; font-size: 8.4pt; }
    ${p}.meta-table td { padding: 2px 4px; vertical-align: top; }
    ${p}.meta-label { color: #475569; width: 15%; font-weight: 600; }
    ${p}.meta-val { color: #0F172A; width: 35%; }
    ${p}.summary { width: 100%; border-collapse: collapse; margin-bottom: 10px; table-layout: fixed; }
    ${p}.summary td { border: 0.75pt solid #CBD5E1; padding: 5px 4px; text-align: center; background: #F8FAFC; }
    ${p}.sum-label { display: block; font-size: 7pt; color: #475569; text-transform: uppercase; letter-spacing: 0.3px; }
    ${p}.sum-val { display: block; font-size: 11pt; font-weight: 800; font-variant-numeric: tabular-nums; margin-top: 1px; }
    ${p}table.data { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${isLandscape ? '8.4pt' : '7.8pt'}; }
    ${p}table.data thead { display: table-header-group; }
    ${p}table.data th {
      background: #162C75; color: #FFFFFF; border: 0.75pt solid #162C75; padding: 6px 4px;
      font-weight: 700; text-align: center; font-size: ${isLandscape ? '8pt' : '7.5pt'};
    }
    ${p}table.data tbody tr { break-inside: avoid; page-break-inside: avoid; }
    ${p}table.data td { border: 0.6pt solid #CBD5E1; padding: 4.5px 4px; vertical-align: middle; word-wrap: break-word; overflow-wrap: break-word; }
    ${p}table.data tbody tr:nth-child(even) td { background: #F8FAFC; }
    ${p}.tc { text-align: center; }
    ${p}.tl { text-align: left; }
    ${p}.num { font-family: "Courier New", monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    ${p}.name-cell { font-weight: 600; color: #0F172A; }
    ${p}.status-cell { font-weight: 700; font-size: ${isLandscape ? '8pt' : '7.3pt'}; }
    ${p}.method-cell { color: #334155; font-size: ${isLandscape ? '7.8pt' : '7.1pt'}; }
    ${p}.empty-row { text-align: center; padding: 18px !important; color: #64748B; font-style: italic; }
    ${p}table.ttd-table { width: 100%; margin-top: 22px; border-collapse: collapse; table-layout: fixed; border: none; break-inside: avoid; page-break-inside: avoid; }
    ${p}table.ttd-table td.ttd-col { width: 50%; text-align: center; vertical-align: top; font-size: 8.6pt; padding: 0 12px; border: none; }
    ${p}.ttd-wrap { width: 100%; margin-top: 22px; display: table; table-layout: fixed; break-inside: avoid; page-break-inside: avoid; }
    ${p}.ttd-col { display: table-cell; width: 50%; text-align: center; vertical-align: top; font-size: 8.6pt; padding: 0 12px; }
    ${p}.ttd-img { height: 52px; max-width: 140px; object-fit: contain; display: block; margin: 4px auto; }
    ${p}.ttd-space { height: 52px; line-height: 52px; }
    ${p}.ttd-name { font-weight: 700; text-decoration: underline; color: #0F172A; margin: 0; }
    ${p}.ttd-nip { font-size: 8pt; color: #334155; margin: 2px 0 0 0; font-variant-numeric: tabular-nums; }
    ${p}table.doc-footer-table { width: 100%; margin-top: 16px; border-collapse: collapse; border-top: 0.5pt solid #CBD5E1; font-size: 7.2pt; color: #64748B; }
    ${p}table.doc-footer-table td { padding-top: 6px; border: none; }
    ${p}.doc-footer-left { text-align: left; }
    ${p}.doc-footer-right { text-align: right; }
    ${p}.kop-matrix { border-bottom: none; padding-bottom: 4px; margin-bottom: 10px; }
    ${p}.matrix-title { font-size: ${isLandscape ? '10.6pt' : '9.2pt'}; font-weight: 600; color: #0F172A; margin: 6px 0 0 0; }
    ${p}table.matrix-data { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${isLandscape ? '6.6pt' : '5.2pt'}; }
    ${p}table.matrix-data thead { display: table-header-group; }
    ${p}table.matrix-data th {
      background: #F8FAFC; color: #0F172A; border: 0.6pt solid #CBD5E1; padding: 3.5px 1.5px;
      font-weight: 700; text-align: center; vertical-align: middle;
    }
    ${p}table.matrix-data th.tl { text-align: left; padding-left: 5px; }
    ${p}table.matrix-data th.m-day { padding: 3px 0.5px; }
    ${p}table.matrix-data th.m-recap-head { width: ${isLandscape ? '22px' : '16px'}; }
    ${p}table.matrix-data th.m-pct-head { width: ${isLandscape ? '32px' : '25px'}; color: #162C75; }
    ${p}table.matrix-data tbody tr { break-inside: avoid; page-break-inside: avoid; }
    ${p}table.matrix-data td {
      border: 0.55pt solid #E2E8F0; padding: 3.5px 1.5px; vertical-align: middle; color: #0F172A;
    }
    ${p}table.matrix-data td.m-name-cell {
      padding-left: 5px; padding-right: 4px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    ${p}table.matrix-data td.m-day-cell { padding: 3px 0.5px; }
    ${p}table.matrix-data td.m-recap { font-weight: 700; font-variant-numeric: tabular-nums; }
    ${p}table.matrix-data td.m-pct { font-weight: 700; color: #162C75; font-variant-numeric: tabular-nums; white-space: nowrap; }
    ${p}.matrix-legend { margin-top: 8px; font-size: 7.4pt; color: #475569; }
  `;
}

export function buildReportHtml(params: ReportExportParams & { forWord?: boolean; forExcel?: boolean }) {
  const orientation = params.orientation || 'portrait';
  const isLandscape = orientation === 'landscape';
  const forWord = Boolean(params.forWord);
  const forExcel = Boolean(params.forExcel);
  const styles = buildReportStyles(orientation);
  const inner = buildReportInnerMarkup({ ...params, forExcel });

  return `<!DOCTYPE html>
<html lang="id" ${forWord ? 'xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"' : ''} ${forExcel ? 'xmlns:x="urn:schemas-microsoft-com:office:excel"' : ''}>
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(params.title)} — ${escapeHtml(params.profile.name)}</title>
<style>
  @page {
    size: A4 ${orientation};
    margin: ${isLandscape ? '10mm 12mm 12mm 12mm' : '12mm 12mm 14mm 12mm'};
  }
  html, body {
    margin: 0;
    padding: ${forWord || forExcel ? '10px' : isLandscape ? '10mm 12mm' : '12mm 12mm'};
    background: #FFFFFF;
  }
  ${styles}
</style>
</head>
<body>${inner}</body>
</html>`;
}

/**
 * Trigger the native browser Print Popup using a top-level #sihadir-print-root container
 * so it is NEVER blocked by hidden nested-iframe restrictions.
 */
export function exportReportPDF(params: ReportExportParams) {
  const orientation = params.orientation || 'portrait';
  const isLandscape = orientation === 'landscape';

  let printRoot = document.getElementById('sihadir-print-root');
  if (!printRoot) {
    printRoot = document.createElement('div');
    printRoot.id = 'sihadir-print-root';
    document.body.appendChild(printRoot);
  }

  let styleEl = document.getElementById('sihadir-print-page-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'sihadir-print-page-style';
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    @page {
      size: A4 ${orientation};
      margin: ${isLandscape ? '10mm 12mm 12mm 12mm' : '12mm 12mm 14mm 12mm'};
    }
    ${buildReportStyles(orientation, '#sihadir-print-root')}
  `;

  printRoot.innerHTML = buildReportInnerMarkup(params);
  document.body.classList.add('printing-a4-report');

  const cleanup = () => {
    document.body.classList.remove('printing-a4-report');
  };

  window.addEventListener('afterprint', cleanup, { once: true });

  // Wait briefly for logo/signature images to decode, then open native print dialog
  const imgs = Array.from(printRoot.querySelectorAll('img'));
  const startPrint = () => {
    window.focus();
    window.print();
    setTimeout(cleanup, 1500);
  };

  if (imgs.length === 0) {
    setTimeout(startPrint, 80);
    return;
  }

  let done = 0;
  const check = () => {
    done += 1;
    if (done >= imgs.length) setTimeout(startPrint, 80);
  };
  imgs.forEach((img) => {
    if (img.complete) check();
    else {
      img.addEventListener('load', check, { once: true });
      img.addEventListener('error', check, { once: true });
    }
  });
  setTimeout(() => {
    if (document.body.classList.contains('printing-a4-report')) startPrint();
  }, 800);
}

export function exportReportExcel(params: ReportExportParams & { filename: string }) {
  const html = buildReportHtml({ ...params, orientation: 'landscape', forExcel: true });
  downloadBlob(`\ufeff${html}`, `${params.filename}.xls`, 'application/vnd.ms-excel;charset=utf-8');
}

export function exportReportWord(params: ReportExportParams & { filename: string }) {
  const html = buildReportHtml({ ...params, forWord: true });
  downloadBlob(`\ufeff${html}`, `${params.filename}.doc`, 'application/msword;charset=utf-8');
}

export interface IdCardExportParams {
  students: Student[];
  qrMap: Record<string, string>;
  barcodeMap: Record<string, string>;
  profile: SchoolProfile;
  orientation: 'portrait' | 'landscape';
  codeDisplay: 'qr' | 'barcode' | 'both';
}

export const ID_CARD_MM = {
  longSide: 85.6, // 85,60 mm = 8,56 cm (ISO/IEC 7810 ID-1)
  shortSide: 53.98, // 53,98 mm = 5,4 cm (ISO/IEC 7810 ID-1)
} as const;

const ID_CARD_THEME_HEX = [
  { header: '#2563EB', footer: '#0284C7', badgeBg: '#E0F2FE', badgeText: '#0369A1', gradientHeader: 'linear-gradient(135deg, #0284C7 0%, #2563EB 55%, #4F46E5 100%)', gradientFooter: 'linear-gradient(90deg, #06B6D4 0%, #3B82F6 100%)' },
  { header: '#EF4444', footer: '#EA580C', badgeBg: '#FFEDD5', badgeText: '#C2410C', gradientHeader: 'linear-gradient(135deg, #F97316 0%, #EF4444 55%, #EC4899 100%)', gradientFooter: 'linear-gradient(90deg, #FB923C 0%, #F43F5E 100%)' },
  { header: '#059669', footer: '#0D9488', badgeBg: '#D1FAE5', badgeText: '#047857', gradientHeader: 'linear-gradient(135deg, #059669 0%, #10B981 55%, #06B6D4 100%)', gradientFooter: 'linear-gradient(90deg, #10B981 0%, #14B8A6 100%)' },
  { header: '#6366F1', footer: '#7C3AED', badgeBg: '#EDE9FE', badgeText: '#6D28D9', gradientHeader: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 55%, #D946EF 100%)', gradientFooter: 'linear-gradient(90deg, #7C3AED 0%, #EC4899 100%)' },
  { header: '#16A34A', footer: '#0284C7', badgeBg: '#DCFCE7', badgeText: '#15803D', gradientHeader: 'linear-gradient(135deg, #0EA5E9 0%, #22C55E 55%, #EAB308 100%)', gradientFooter: 'linear-gradient(90deg, #22C55E 0%, #0EA5E9 100%)' },
  { header: '#E11D48', footer: '#7C3AED', badgeBg: '#FCE7F3', badgeText: '#BE185D', gradientHeader: 'linear-gradient(135deg, #E11D48 0%, #9333EA 55%, #3B82F6 100%)', gradientFooter: 'linear-gradient(90deg, #F43F5E 0%, #8B5CF6 100%)' },
];

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [37, 99, 235];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function getStudentInitials(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'HG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function truncateTextToFit(doc: jsPDF, text: string, maxWidth: number): string {
  const str = String(text || '').trim();
  if (!str) return '';
  if (doc.getTextWidth(str) <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && doc.getTextWidth(`${out}…`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawRoundedClippedCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  headerH: number,
  footerH: number,
  theme: (typeof ID_CARD_THEME_HEX)[number],
) {
  // Subtle cut guide around exact ISO/IEC 7810 ID-1 boundary
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.2);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.rect(x, y, w, h, 'S');
  doc.setLineDashPattern([], 0);

  // White card body inside exact dimensions
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, w, h, 'F');

  // Solid crisp header
  const [hr, hg, hb] = hexToRgb(theme.header);
  doc.setFillColor(hr, hg, hb);
  doc.rect(x, y, w, headerH, 'F');

  // Solid crisp footer
  const [fr, fg, fb] = hexToRgb(theme.footer);
  doc.setFillColor(fr, fg, fb);
  doc.rect(x, y + h - footerH, w, footerH, 'F');

  // Hairline inner card border
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.18);
  doc.rect(x, y, w, h, 'S');
}

/**
 * Download real vector PDF containing Student ID Cards at EXACT ISO/IEC 7810 ID-1 size:
 * - Landscape: 85.60 x 53.98 mm (8,56 x 5,4 cm) — 2 cols x 4 rows (8 cards / A4 page)
 * - Portrait:  53.98 x 85.60 mm (5,4 x 8,56 cm) — 3 cols x 3 rows (9 cards / A4 page)
 */
export async function downloadIdCardsPdf(params: IdCardExportParams): Promise<void> {
  const { students, qrMap, barcodeMap, profile, orientation, codeDisplay } = params;
  if (students.length === 0) return;

  const isPortrait = orientation === 'portrait';
  const cardW = isPortrait ? ID_CARD_MM.shortSide : ID_CARD_MM.longSide;
  const cardH = isPortrait ? ID_CARD_MM.longSide : ID_CARD_MM.shortSide;
  const cols = isPortrait ? 3 : 2;
  const rows = isPortrait ? 3 : 4;
  const perPage = cols * rows;
  const gapX = isPortrait ? 6 : 8;
  const gapY = isPortrait ? 6 : 6;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const gridW = cols * cardW + (cols - 1) * gapX;
  const gridH = rows * cardH + (rows - 1) * gapY;
  const startX = (pageW - gridW) / 2;
  const startY = Math.max(12, (pageH - gridH) / 2 + 2);
  const printDate = formatIndoDate();

  const logoImg = await loadImageAsPng(profile.logoUrl);
  const studentPhotos = new Map<string, { dataUrl: string; width: number; height: number } | null>();
  await Promise.all(
    students.map(async (s) => {
      if (s.photoUrl) {
        studentPhotos.set(s.id, await loadImageAsPng(s.photoUrl));
      }
    }),
  );

  const drawPageHeaderFooter = (pageIdx: number, totalPages: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `KARTU PRESENSI SISWA — ${profile.name.toUpperCase()}`,
      pageW / 2,
      7.2,
      { align: 'center' },
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Standar ISO/IEC 7810 ID-1 (${isPortrait ? '53,98 × 85,60 mm · Potret' : '85,60 × 53,98 mm · Lanskap'}) · Cetak skala 100% (Actual Size) · Garis putus-putus = panduan potong`,
      pageW / 2,
      10.6,
      { align: 'center' },
    );
    doc.text(
      `Halaman ${pageIdx} dari ${totalPages} · ${students.length} kartu · Dicetak ${printDate}`,
      pageW / 2,
      pageH - 5,
      { align: 'center' },
    );
  };

  const totalPages = Math.ceil(students.length / perPage);

  for (let i = 0; i < students.length; i += 1) {
    const pageIdx = Math.floor(i / perPage);
    const slot = i % perPage;
    if (i > 0 && slot === 0) {
      doc.addPage();
    }
    if (slot === 0) {
      drawPageHeaderFooter(pageIdx + 1, totalPages);
    }

    const col = slot % cols;
    const row = Math.floor(slot / cols);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    const s = students[i];
    const theme = ID_CARD_THEME_HEX[(s.cardThemeIndex ?? i) % ID_CARD_THEME_HEX.length];
    const photoImg = studentPhotos.get(s.id) || null;
    const qrSrc = qrMap[s.id];
    const barSrc = barcodeMap[s.id];

    if (isPortrait) {
      // --- PORTRAIT ID-1: 53.98 x 85.60 mm ---
      const headerH = 14.5;
      const footerH = 6.2;
      drawRoundedClippedCard(doc, x, y, cardW, cardH, headerH, footerH, theme);

      // Header Logo + School Name
      if (logoImg) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3.2, y + 3.1, 7.6, 7.6, 1.2, 1.2, 'F');
        const ratio = logoImg.width / Math.max(logoImg.height, 1);
        const dw = ratio >= 1 ? 6.6 : 6.6 * ratio;
        const dh = ratio >= 1 ? 6.6 / ratio : 6.6;
        doc.addImage(logoImg.dataUrl, 'PNG', x + 3.2 + (7.6 - dw) / 2, y + 3.1 + (7.6 - dh) / 2, dw, dh);
      }

      const textCenterX = logoImg ? x + 12 + (cardW - 14.5) / 2 : x + cardW / 2;
      const maxHeadW = logoImg ? cardW - 15.5 : cardW - 6;
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7);
      doc.text(truncateTextToFit(doc, profile.name.toUpperCase(), maxHeadW), textCenterX, y + 6.4, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.text(
        truncateTextToFit(doc, `Kartu Presensi Siswa · NPSN ${profile.npsn}`, maxHeadW),
        textCenterX,
        y + 10.3,
        { align: 'center' },
      );

      // Student Photo / Initials
      const photoW = 19;
      const photoH = 22.5;
      const photoX = x + (cardW - photoW) / 2;
      const photoY = y + headerH + 3.2;
      if (photoImg) {
        const ratio = photoImg.width / Math.max(photoImg.height, 1);
        const dw = ratio >= photoW / photoH ? photoW : photoH * ratio;
        const dh = ratio >= photoW / photoH ? photoW / ratio : photoH;
        doc.addImage(photoImg.dataUrl, 'PNG', photoX + (photoW - dw) / 2, photoY + (photoH - dh) / 2, dw, dh);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.rect(photoX, photoY, photoW, photoH, 'S');
      } else {
        const [br, bg, bb] = hexToRgb(theme.badgeBg);
        const [tr, tg, tb] = hexToRgb(theme.badgeText);
        doc.setFillColor(br, bg, bb);
        doc.roundedRect(photoX, photoY, photoW, photoH, 2.2, 2.2, 'F');
        doc.setTextColor(tr, tg, tb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text(getStudentInitials(s.name), x + cardW / 2, photoY + photoH / 2 + 2.1, { align: 'center' });
      }

      // Name & NIS / Class
      const nameY = photoY + photoH + 4.4;
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.text(truncateTextToFit(doc, s.name, cardW - 5), x + cardW / 2, nameY, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(71, 85, 105);
      doc.text(`NIS ${s.nis} · Kelas ${s.kelas}`, x + cardW / 2, nameY + 3.4, { align: 'center' });

      // QR / Barcode zone
      const codeAreaTop = nameY + 5.2;
      const codeAreaBottom = y + cardH - footerH - 1.8;
      const codeAreaH = Math.max(codeAreaBottom - codeAreaTop, 10);

      if (codeDisplay === 'both') {
        const qrSize = Math.min(20.5, codeAreaH - 9);
        if (qrSrc) {
          doc.addImage(qrSrc, 'PNG', x + (cardW - qrSize) / 2, codeAreaTop, qrSize, qrSize);
        }
        if (barSrc) {
          const barW = cardW - 10;
          const barH = Math.max(6.8, Math.min(9.5, codeAreaBottom - (codeAreaTop + qrSize + 1.2)));
          doc.addImage(barSrc, 'PNG', x + 5, codeAreaTop + qrSize + 1.1, barW, barH);
        }
      } else if (codeDisplay === 'qr' && qrSrc) {
        const qrSize = Math.min(26, codeAreaH - 1);
        doc.addImage(qrSrc, 'PNG', x + (cardW - qrSize) / 2, codeAreaTop + (codeAreaH - qrSize) / 2, qrSize, qrSize);
      } else if (codeDisplay === 'barcode' && barSrc) {
        const barW = cardW - 8;
        const barH = Math.min(13, codeAreaH - 2);
        doc.addImage(barSrc, 'PNG', x + 4, codeAreaTop + (codeAreaH - barH) / 2, barW, barH);
      }

      // Footer
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.7);
      const footText = [profile.phone, printDate].filter(Boolean).join(' · ') || profile.address;
      doc.text(truncateTextToFit(doc, footText, cardW - 4), x + cardW / 2, y + cardH - 2.3, {
        align: 'center',
      });
    } else {
      // --- LANDSCAPE ID-1: 85.60 x 53.98 mm ---
      const headerH = 12.2;
      const footerH = 5.4;
      drawRoundedClippedCard(doc, x, y, cardW, cardH, headerH, footerH, theme);

      // Header Logo + School Name + Class pill
      if (logoImg) {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x + 3.2, y + 2.3, 7.6, 7.6, 1.2, 1.2, 'F');
        const ratio = logoImg.width / Math.max(logoImg.height, 1);
        const dw = ratio >= 1 ? 6.6 : 6.6 * ratio;
        const dh = ratio >= 1 ? 6.6 / ratio : 6.6;
        doc.addImage(logoImg.dataUrl, 'PNG', x + 3.2 + (7.6 - dw) / 2, y + 2.3 + (7.6 - dh) / 2, dw, dh);
      }

      const headTextX = logoImg ? x + 12.8 : x + 3.6;
      const maxHeadW = cardW - (logoImg ? 32 : 22);
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.6);
      doc.text(truncateTextToFit(doc, profile.name.toUpperCase(), maxHeadW), headTextX, y + 5.6);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.1);
      doc.text(
        truncateTextToFit(doc, 'Kartu Identitas & Scanner Presensi Siswa', maxHeadW),
        headTextX,
        y + 9.2,
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.text(`Kelas ${s.kelas}`, x + cardW - 3.6, y + 7.1, { align: 'right' });

      // Body: Photo left, Info + Barcode middle, QR right
      const bodyTop = y + headerH + 3.2;
      const bodyH = cardH - headerH - footerH - 6.4;
      const photoW = 19.5;
      const photoH = Math.min(24.5, bodyH);
      const photoX = x + 3.5;
      const photoY = bodyTop + (bodyH - photoH) / 2;

      if (photoImg) {
        const ratio = photoImg.width / Math.max(photoImg.height, 1);
        const dw = ratio >= photoW / photoH ? photoW : photoH * ratio;
        const dh = ratio >= photoW / photoH ? photoW / ratio : photoH;
        doc.addImage(photoImg.dataUrl, 'PNG', photoX + (photoW - dw) / 2, photoY + (photoH - dh) / 2, dw, dh);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.rect(photoX, photoY, photoW, photoH, 'S');
      } else {
        const [br, bg, bb] = hexToRgb(theme.badgeBg);
        const [tr, tg, tb] = hexToRgb(theme.badgeText);
        doc.setFillColor(br, bg, bb);
        doc.roundedRect(photoX, photoY, photoW, photoH, 2.2, 2.2, 'F');
        doc.setTextColor(tr, tg, tb);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.text(getStudentInitials(s.name), photoX + photoW / 2, photoY + photoH / 2 + 1.9, {
          align: 'center',
        });
      }

      const showQrRight = (codeDisplay === 'qr' || codeDisplay === 'both') && Boolean(qrSrc);
      const qrSize = 21;
      const qrX = x + cardW - qrSize - 3.4;
      const qrY = y + headerH + (cardH - headerH - footerH - qrSize) / 2;

      const infoX = photoX + photoW + 3.2;
      const infoMaxW = (showQrRight ? qrX - 2.4 : x + cardW - 3.4) - infoX;

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.text(truncateTextToFit(doc, s.name, infoMaxW), infoX, photoY + 4.4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.2);
      doc.setTextColor(71, 85, 105);
      doc.text(truncateTextToFit(doc, `NIS: ${s.nis}`, infoMaxW), infoX, photoY + 8.3);
      doc.setFontSize(5.7);
      doc.text(truncateTextToFit(doc, `Wali: ${s.parentName || '-'}`, infoMaxW), infoX, photoY + 11.7);

      if ((codeDisplay === 'barcode' || codeDisplay === 'both') && barSrc) {
        const barW = Math.min(infoMaxW, codeDisplay === 'barcode' ? 48 : 34);
        const barH = codeDisplay === 'barcode' ? 11.2 : 9.4;
        doc.addImage(barSrc, 'PNG', infoX, photoY + photoH - barH, barW, barH);
      }

      if (showQrRight && qrSrc) {
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.18);
        doc.rect(qrX - 0.8, qrY - 0.8, qrSize + 1.6, qrSize + 1.6, 'S');
        doc.addImage(qrSrc, 'PNG', qrX, qrY, qrSize, qrSize);
      }

      // Footer
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(4.9);
      doc.text(truncateTextToFit(doc, profile.address, cardW - 26), x + 3.5, y + cardH - 1.9);
      doc.text(`NPSN ${profile.npsn}`, x + cardW - 3.5, y + cardH - 1.9, { align: 'right' });
    }
  }

  doc.save(`kartu-id-iso-id1-${orientation}.pdf`);
}

function buildIdCardHtmlForPrint(
  s: Student,
  idx: number,
  params: IdCardExportParams,
  printDate: string,
): string {
  const { qrMap, barcodeMap, profile, orientation, codeDisplay } = params;
  const theme = ID_CARD_THEME_HEX[(s.cardThemeIndex ?? idx) % ID_CARD_THEME_HEX.length];
  const qr = qrMap[s.id];
  const bar = barcodeMap[s.id];
  const photo = s.photoUrl
    ? `<img src="${s.photoUrl}" alt="${escapeHtml(s.name)}" class="id-photo-img" />`
    : `<div class="id-photo-fallback" style="background:${theme.badgeBg};color:${theme.badgeText};">${getStudentInitials(s.name)}</div>`;
  const logo = profile.logoUrl
    ? `<img src="${profile.logoUrl}" alt="Logo" class="id-logo" />`
    : '';

  if (orientation === 'portrait') {
    return `
      <div class="id-card id-portrait">
        <div class="id-p-head" style="background:${theme.gradientHeader};">
          <div class="id-p-head-row">
            ${logo}
            <span class="id-school">${escapeHtml(profile.name)}</span>
          </div>
          <div class="id-sub">Kartu Presensi Siswa · NPSN ${escapeHtml(profile.npsn)}</div>
        </div>
        <div class="id-p-body">
          <div class="id-p-photo">${photo}</div>
          <div class="id-p-name">${escapeHtml(s.name)}</div>
          <div class="id-p-meta">NIS ${escapeHtml(s.nis)} · Kelas ${escapeHtml(s.kelas)}</div>
          <div class="id-p-codes">
            ${(codeDisplay === 'qr' || codeDisplay === 'both') && qr ? `<img src="${qr}" class="${codeDisplay === 'qr' ? 'id-p-qr-lg' : 'id-p-qr'}" alt="QR" />` : ''}
            ${(codeDisplay === 'barcode' || codeDisplay === 'both') && bar ? `<img src="${bar}" class="${codeDisplay === 'barcode' ? 'id-p-bar-lg' : 'id-p-bar'}" alt="Barcode" />` : ''}
          </div>
        </div>
        <div class="id-p-foot" style="background:${theme.gradientFooter};">
          ${escapeHtml([profile.phone, printDate].filter(Boolean).join(' · ') || profile.address)}
        </div>
      </div>
    `;
  }

  return `
    <div class="id-card id-landscape">
      <div class="id-l-head" style="background:${theme.gradientHeader};">
        <div class="id-l-head-left">
          ${logo}
          <div class="id-l-head-text">
            <div class="id-school">${escapeHtml(profile.name)}</div>
            <div class="id-sub">Kartu Identitas &amp; Scanner Presensi Siswa</div>
          </div>
        </div>
        <div class="id-l-class">Kelas ${escapeHtml(s.kelas)}</div>
      </div>
      <div class="id-l-body">
        <div class="id-l-photo">${photo}</div>
        <div class="id-l-info">
          <div class="id-l-name">${escapeHtml(s.name)}</div>
          <div class="id-l-nis">NIS: ${escapeHtml(s.nis)}</div>
          <div class="id-l-parent">Wali: ${escapeHtml(s.parentName || '-')}</div>
          ${(codeDisplay === 'barcode' || codeDisplay === 'both') && bar ? `<img src="${bar}" class="${codeDisplay === 'barcode' ? 'id-l-bar-lg' : 'id-l-bar'}" alt="Barcode" />` : ''}
        </div>
        ${(codeDisplay === 'qr' || codeDisplay === 'both') && qr ? `<img src="${qr}" class="id-l-qr" alt="QR" />` : ''}
      </div>
      <div class="id-l-foot" style="background:${theme.gradientFooter};">
        <span>${escapeHtml(profile.address)}</span>
        <span>NPSN ${escapeHtml(profile.npsn)}</span>
      </div>
    </div>
  `;
}

/**
 * Trigger native browser print dialog using #sihadir-print-root at EXACT ISO/IEC 7810 ID-1 mm dimensions.
 */
export function printIdCardsIsoId1(params: IdCardExportParams): void {
  if (params.students.length === 0) return;
  const isPortrait = params.orientation === 'portrait';
  const perPage = isPortrait ? 9 : 8;
  const cols = isPortrait ? 3 : 2;
  const printDate = formatIndoDate();

  const pages: string[] = [];
  for (let i = 0; i < params.students.length; i += perPage) {
    const chunk = params.students.slice(i, i + perPage);
    const cards = chunk.map((s, idx) => buildIdCardHtmlForPrint(s, i + idx, params, printDate)).join('');
    pages.push(`
      <div class="id-sheet">
        <div class="id-sheet-head">
          <strong>KARTU PRESENSI SISWA — ${escapeHtml(params.profile.name.toUpperCase())}</strong>
          <span>Standar ISO/IEC 7810 ID-1 (${isPortrait ? '53,98 × 85,60 mm · Potret' : '85,60 × 53,98 mm · Lanskap'}) · Cetak skala 100% (Actual Size)</span>
        </div>
        <div class="id-grid" style="grid-template-columns: repeat(${cols}, max-content);">
          ${cards}
        </div>
      </div>
    `);
  }

  let printRoot = document.getElementById('sihadir-print-root');
  if (!printRoot) {
    printRoot = document.createElement('div');
    printRoot.id = 'sihadir-print-root';
    document.body.appendChild(printRoot);
  }

  let styleEl = document.getElementById('sihadir-print-page-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'sihadir-print-page-style';
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    @page {
      size: A4 portrait;
      margin: 8mm 8mm 8mm 8mm;
    }
    #sihadir-print-root * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    #sihadir-print-root .id-sheet {
      width: 100%;
      page-break-after: always;
      break-after: page;
      font-family: Arial, Helvetica, sans-serif;
    }
    #sihadir-print-root .id-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    #sihadir-print-root .id-sheet-head {
      text-align: center;
      margin-bottom: 5mm;
      font-size: 7.5pt;
      color: #0F172A;
    }
    #sihadir-print-root .id-sheet-head strong {
      display: block;
      font-size: 9pt;
    }
    #sihadir-print-root .id-sheet-head span {
      display: block;
      font-size: 6.5pt;
      color: #64748B;
      margin-top: 1px;
    }
    #sihadir-print-root .id-grid {
      display: grid;
      justify-content: center;
      gap: ${isPortrait ? '6mm' : '6mm 8mm'};
    }
    #sihadir-print-root .id-card {
      background: #FFFFFF;
      border: 0.25mm dashed #94A3B8;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    #sihadir-print-root .id-portrait {
      width: 53.98mm;
      height: 85.60mm;
    }
    #sihadir-print-root .id-landscape {
      width: 85.60mm;
      height: 53.98mm;
    }
    #sihadir-print-root .id-p-head {
      color: #FFFFFF;
      padding: 2.8mm 2.5mm;
      text-align: center;
      height: 14.5mm;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    #sihadir-print-root .id-p-head-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 1.5mm;
    }
    #sihadir-print-root .id-logo {
      width: 6.5mm;
      height: 6.5mm;
      object-fit: contain;
      background: #FFFFFF;
      border-radius: 1mm;
      padding: 0.4mm;
      flex-shrink: 0;
    }
    #sihadir-print-root .id-school {
      font-size: 6.8pt;
      font-weight: 800;
      text-transform: uppercase;
      line-height: 1.1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #sihadir-print-root .id-sub {
      font-size: 4.8pt;
      opacity: 0.92;
      margin-top: 0.6mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #sihadir-print-root .id-p-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      padding: 2.5mm 2.5mm 2mm 2.5mm;
      text-align: center;
      overflow: hidden;
    }
    #sihadir-print-root .id-p-photo {
      width: 19mm;
      height: 22mm;
      border-radius: 2mm;
      overflow: hidden;
      flex-shrink: 0;
    }
    #sihadir-print-root .id-photo-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    #sihadir-print-root .id-photo-fallback {
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 11pt;
    }
    #sihadir-print-root .id-p-name {
      font-size: 7.4pt;
      font-weight: 700;
      color: #0F172A;
      line-height: 1.15;
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    #sihadir-print-root .id-p-meta {
      font-size: 5.5pt;
      color: #475569;
      font-family: "Courier New", monospace;
    }
    #sihadir-print-root .id-p-codes {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1mm;
      width: 100%;
    }
    #sihadir-print-root .id-p-qr {
      width: 19.5mm;
      height: 19.5mm;
      object-fit: contain;
    }
    #sihadir-print-root .id-p-qr-lg {
      width: 26mm;
      height: 26mm;
      object-fit: contain;
    }
    #sihadir-print-root .id-p-bar {
      width: 42mm;
      height: 8mm;
      object-fit: contain;
    }
    #sihadir-print-root .id-p-bar-lg {
      width: 46mm;
      height: 12mm;
      object-fit: contain;
    }
    #sihadir-print-root .id-p-foot {
      height: 6mm;
      color: #FFFFFF;
      font-size: 4.6pt;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0 2mm;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #sihadir-print-root .id-l-head {
      height: 12.2mm;
      color: #FFFFFF;
      padding: 0 3.2mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2mm;
    }
    #sihadir-print-root .id-l-head-left {
      display: flex;
      align-items: center;
      gap: 2mm;
      min-width: 0;
    }
    #sihadir-print-root .id-l-head-text {
      min-width: 0;
    }
    #sihadir-print-root .id-l-class {
      font-size: 6.8pt;
      font-weight: 800;
      white-space: nowrap;
    }
    #sihadir-print-root .id-l-body {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 2.8mm;
      padding: 2.5mm 3.2mm;
      overflow: hidden;
    }
    #sihadir-print-root .id-l-photo {
      width: 19.5mm;
      height: 24.5mm;
      border-radius: 2mm;
      overflow: hidden;
      flex-shrink: 0;
    }
    #sihadir-print-root .id-l-info {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }
    #sihadir-print-root .id-l-name {
      font-size: 7.8pt;
      font-weight: 800;
      color: #0F172A;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    #sihadir-print-root .id-l-nis {
      font-size: 6pt;
      color: #475569;
      font-family: "Courier New", monospace;
      margin-top: 0.7mm;
    }
    #sihadir-print-root .id-l-parent {
      font-size: 5.5pt;
      color: #64748B;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 0.4mm;
    }
    #sihadir-print-root .id-l-bar {
      width: 100%;
      max-width: 34mm;
      height: 9mm;
      object-fit: contain;
      object-position: left;
      margin-top: 1.5mm;
    }
    #sihadir-print-root .id-l-bar-lg {
      width: 100%;
      max-width: 48mm;
      height: 11mm;
      object-fit: contain;
      object-position: left;
      margin-top: 1.8mm;
    }
    #sihadir-print-root .id-l-qr {
      width: 21mm;
      height: 21mm;
      object-fit: contain;
      flex-shrink: 0;
      border: 0.2mm solid #E2E8F0;
      padding: 0.7mm;
      border-radius: 1.2mm;
      background: #FFFFFF;
    }
    #sihadir-print-root .id-l-foot {
      height: 5.4mm;
      color: #FFFFFF;
      font-size: 4.8pt;
      padding: 0 3.2mm;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 2mm;
      white-space: nowrap;
      overflow: hidden;
    }
  `;

  printRoot.innerHTML = pages.join('');
  document.body.classList.add('printing-id-cards');

  const cleanup = () => {
    document.body.classList.remove('printing-id-cards');
  };
  window.addEventListener('afterprint', cleanup, { once: true });

  const imgs = Array.from(printRoot.querySelectorAll('img'));
  const startPrint = () => {
    window.focus();
    window.print();
    setTimeout(cleanup, 1500);
  };

  if (imgs.length === 0) {
    setTimeout(startPrint, 80);
    return;
  }

  let done = 0;
  const check = () => {
    done += 1;
    if (done >= imgs.length) setTimeout(startPrint, 80);
  };
  imgs.forEach((img) => {
    if (img.complete) check();
    else {
      img.addEventListener('load', check, { once: true });
      img.addEventListener('error', check, { once: true });
    }
  });
  setTimeout(() => {
    if (document.body.classList.contains('printing-id-cards')) startPrint();
  }, 900);
}

/**
 * Download Microsoft Word (.doc) file with Student ID Cards laid out in Word-safe fixed tables
 * at EXACT ISO/IEC 7810 ID-1 physical size:
 * - Landscape: 85.60mm x 53.98mm (8,56 x 5,4 cm) — 2 cols x 4 rows per A4 page
 * - Portrait:  53.98mm x 85.60mm (5,4 x 8,56 cm) — 3 cols x 3 rows per A4 page
 */
export function exportIdCardsWord(params: IdCardExportParams): void {
  const { students, qrMap, barcodeMap, profile, orientation, codeDisplay = 'both' } = {
    ...params,
    codeDisplay: params.codeDisplay || 'both',
  };
  if (students.length === 0) return;

  const isPortrait = orientation === 'portrait';
  const cardW = isPortrait ? '53.98mm' : '85.60mm';
  const cardH = isPortrait ? '85.60mm' : '53.98mm';
  const cols = isPortrait ? 3 : 2;
  const rowsPerPage = isPortrait ? 3 : 4;
  const perPage = cols * rowsPerPage;
  const printDate = formatIndoDate();

  const renderSingleCardTable = (s: Student, idx: number): string => {
    const theme = ID_CARD_THEME_HEX[(s.cardThemeIndex ?? idx) % ID_CARD_THEME_HEX.length];
    const qrSrc = qrMap[s.id];
    const barSrc = barcodeMap[s.id];
    const logoTag = profile.logoUrl
      ? `<img src="${profile.logoUrl}" width="20" height="20" style="width:6mm;height:6mm;background:#FFFFFF;padding:0.4mm;vertical-align:middle;" />`
      : '';
    const photoPortrait = s.photoUrl
      ? `<img src="${s.photoUrl}" width="64" height="76" style="width:17mm;height:20mm;object-fit:cover;border:0.5pt solid #CBD5E1;" />`
      : `<table border="0" cellspacing="0" cellpadding="0" align="center" style="width:17mm;height:20mm;background:${theme.badgeBg};border-collapse:collapse;"><tr><td align="center" valign="middle" style="font-size:12pt;font-weight:bold;color:${theme.badgeText};font-family:Arial,sans-serif;">${getStudentInitials(s.name)}</td></tr></table>`;
    const photoLandscape = s.photoUrl
      ? `<img src="${s.photoUrl}" width="72" height="88" style="width:19mm;height:23mm;object-fit:cover;border:0.5pt solid #CBD5E1;" />`
      : `<table border="0" cellspacing="0" cellpadding="0" align="center" style="width:19mm;height:23mm;background:${theme.badgeBg};border-collapse:collapse;"><tr><td align="center" valign="middle" style="font-size:12pt;font-weight:bold;color:${theme.badgeText};font-family:Arial,sans-serif;">${getStudentInitials(s.name)}</td></tr></table>`;

    if (isPortrait) {
      const qrTag =
        (codeDisplay === 'qr' || codeDisplay === 'both') && qrSrc
          ? `<img src="${qrSrc}" width="${codeDisplay === 'qr' ? 92 : 70}" height="${codeDisplay === 'qr' ? 92 : 70}" style="width:${codeDisplay === 'qr' ? '24mm' : '18.5mm'};height:${codeDisplay === 'qr' ? '24mm' : '18.5mm'};display:block;margin:0 auto;" />`
          : '';
      const barTag =
        (codeDisplay === 'barcode' || codeDisplay === 'both') && barSrc
          ? `<img src="${barSrc}" width="${codeDisplay === 'barcode' ? 166 : 150}" height="${codeDisplay === 'barcode' ? 40 : 28}" style="width:${codeDisplay === 'barcode' ? '44mm' : '40mm'};height:${codeDisplay === 'barcode' ? '10.5mm' : '7.5mm'};display:block;margin:1mm auto 0 auto;" />`
          : '';

      return `<table border="0" cellspacing="0" cellpadding="0" style="width:${cardW};height:${cardH};table-layout:fixed;border-collapse:collapse;border:0.75pt dashed #94A3B8;background:#FFFFFF;font-family:Arial,sans-serif;mso-table-lspace:0pt;mso-table-rspace:0pt;">
        <tr style="height:14mm;">
          <td align="center" valign="middle" style="background:${theme.header};color:#FFFFFF;padding:1.5mm 2mm;">
            <div style="font-size:6.5pt;font-weight:bold;text-transform:uppercase;line-height:1.15;">${logoTag} ${escapeHtml(profile.name)}</div>
            <div style="font-size:4.8pt;margin-top:0.5mm;">Kartu Presensi Siswa &middot; NPSN ${escapeHtml(profile.npsn)}</div>
          </td>
        </tr>
        <tr style="height:65.6mm;">
          <td align="center" valign="middle" style="background:#FFFFFF;padding:2mm 2mm;">
            ${photoPortrait}
            <div style="font-size:7pt;font-weight:bold;color:#0F172A;margin-top:1.5mm;line-height:1.15;">${escapeHtml(s.name)}</div>
            <div style="font-size:5.3pt;color:#475569;font-family:'Courier New',monospace;margin-top:0.6mm;">NIS ${escapeHtml(s.nis)} &middot; Kelas ${escapeHtml(s.kelas)}</div>
            <div style="margin-top:1.5mm;">${qrTag}${barTag}</div>
          </td>
        </tr>
        <tr style="height:6mm;">
          <td align="center" valign="middle" style="background:${theme.footer};color:#FFFFFF;font-size:4.5pt;padding:0.5mm 1.5mm;">
            ${escapeHtml([profile.phone, printDate].filter(Boolean).join(' · ') || profile.address)}
          </td>
        </tr>
      </table>`;
    }

    const qrRight =
      (codeDisplay === 'qr' || codeDisplay === 'both') && qrSrc
        ? `<img src="${qrSrc}" width="76" height="76" style="width:20mm;height:20mm;border:0.5pt solid #E2E8F0;padding:0.5mm;background:#FFFFFF;" />`
        : '';
    const barInline =
      (codeDisplay === 'barcode' || codeDisplay === 'both') && barSrc
        ? `<div style="margin-top:1.5mm;"><img src="${barSrc}" width="${codeDisplay === 'barcode' ? 168 : 124}" height="${codeDisplay === 'barcode' ? 38 : 30}" style="width:${codeDisplay === 'barcode' ? '44mm' : '33mm'};height:${codeDisplay === 'barcode' ? '10mm' : '8mm'};" /></div>`
        : '';

    return `<table border="0" cellspacing="0" cellpadding="0" style="width:${cardW};height:${cardH};table-layout:fixed;border-collapse:collapse;border:0.75pt dashed #94A3B8;background:#FFFFFF;font-family:Arial,sans-serif;mso-table-lspace:0pt;mso-table-rspace:0pt;">
      <tr style="height:12mm;">
        <td colspan="3" valign="middle" style="background:${theme.header};color:#FFFFFF;padding:1.5mm 3mm;">
          <table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;">
            <tr>
              <td valign="middle" style="color:#FFFFFF;">
                <span style="font-size:7pt;font-weight:bold;text-transform:uppercase;">${logoTag} ${escapeHtml(profile.name)}</span>
                <div style="font-size:4.8pt;margin-top:0.4mm;">Kartu Identitas &amp; Scanner Presensi Siswa</div>
              </td>
              <td align="right" valign="middle" style="color:#FFFFFF;font-size:6.5pt;font-weight:bold;white-space:nowrap;">Kelas ${escapeHtml(s.kelas)}</td>
            </tr>
          </table>
        </td>
      </tr>
      <tr style="height:36.58mm;">
        <td align="center" valign="middle" style="width:23mm;background:#FFFFFF;padding:2mm 1mm 2mm 2.5mm;">
          ${photoLandscape}
        </td>
        <td align="left" valign="middle" style="width:${qrRight ? '38.6mm' : '62.6mm'};background:#FFFFFF;padding:2mm 1.5mm;">
          <div style="font-size:7.6pt;font-weight:bold;color:#0F172A;line-height:1.15;">${escapeHtml(s.name)}</div>
          <div style="font-size:5.8pt;color:#475569;font-family:'Courier New',monospace;margin-top:0.8mm;">NIS: ${escapeHtml(s.nis)}</div>
          <div style="font-size:5.2pt;color:#64748B;margin-top:0.4mm;">Wali: ${escapeHtml(s.parentName || '-')}</div>
          ${barInline}
        </td>
        ${
          qrRight
            ? `<td align="center" valign="middle" style="width:24mm;background:#FFFFFF;padding:2mm 2.5mm 2mm 1mm;">${qrRight}</td>`
            : `<td style="width:0mm;padding:0;"></td>`
        }
      </tr>
      <tr style="height:5.4mm;">
        <td colspan="3" valign="middle" style="background:${theme.footer};color:#FFFFFF;font-size:4.6pt;padding:0.5mm 3mm;">
          <table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;">
            <tr>
              <td align="left" style="color:#FFFFFF;font-size:4.6pt;">${escapeHtml(profile.address)}</td>
              <td align="right" style="color:#FFFFFF;font-size:4.6pt;white-space:nowrap;">NPSN ${escapeHtml(profile.npsn)}</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;
  };

  const pageSections: string[] = [];
  for (let p = 0; p < students.length; p += perPage) {
    const chunk = students.slice(p, p + perPage);
    const tableRows: string[] = [];
    for (let r = 0; r < chunk.length; r += cols) {
      const cells: string[] = [];
      for (let c = 0; c < cols; c += 1) {
        const student = chunk[r + c];
        if (student) {
          cells.push(
            `<td valign="top" align="center" style="padding:${isPortrait ? '2.5mm 2.5mm' : '2.8mm 3.5mm'};">${renderSingleCardTable(student, p + r + c)}</td>`,
          );
        } else {
          cells.push(`<td style="padding:${isPortrait ? '2.5mm 2.5mm' : '2.8mm 3.5mm'};"></td>`);
        }
      }
      tableRows.push(`<tr>${cells.join('')}</tr>`);
    }

    const isLast = p + perPage >= students.length;
    pageSections.push(`
      <div style="${isLast ? '' : 'page-break-after:always;'}">
        <div style="text-align:center;font-family:Arial,sans-serif;margin-bottom:4mm;">
          <div style="font-size:9pt;font-weight:bold;color:#0F172A;">KARTU PRESENSI SISWA &mdash; ${escapeHtml(profile.name.toUpperCase())}</div>
          <div style="font-size:6.5pt;color:#64748B;">Standar ISO/IEC 7810 ID-1 (${isPortrait ? '53,98 &times; 85,60 mm &middot; Potret' : '85,60 &times; 53,98 mm &middot; Lanskap'}) &middot; Cetak skala 100% (Actual Size)</div>
        </div>
        <table border="0" cellspacing="0" cellpadding="0" align="center" style="border-collapse:collapse;margin:0 auto;">
          ${tableRows.join('')}
        </table>
      </div>
    `);
  }

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<title>Kartu Presensi Siswa ISO/IEC 7810 ID-1</title>
<!--[if gte mso 9]><xml>
 <w:WordDocument>
  <w:View>Print</w:View>
  <w:Zoom>100</w:Zoom>
  <w:DoNotOptimizeForBrowser/>
 </w:WordDocument>
</xml><![endif]-->
<style>
  @page {
    size: 210mm 297mm;
    margin: 10mm 8mm 10mm 8mm;
  }
  body {
    margin: 0;
    padding: 0;
    background: #FFFFFF;
    font-family: Arial, Helvetica, sans-serif;
  }
  table {
    mso-table-lspace: 0pt;
    mso-table-rspace: 0pt;
  }
</style>
</head>
<body>${pageSections.join('')}</body>
</html>`;

  downloadBlob(
    `\ufeff${html}`,
    `kartu-id-iso-id1-${orientation}.doc`,
    'application/msword;charset=utf-8',
  );
}
