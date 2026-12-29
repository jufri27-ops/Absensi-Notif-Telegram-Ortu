import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  FlipHorizontal2,
  Keyboard,
  Music,
  Play,
  QrCode,
  ScanBarcode,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume1,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import { AttendanceRecord, AttendanceStatus, ScheduleSettings, Student } from '../types';
import { getInitials } from '../data/seedData';
import {
  deleteCustomSound,
  formatAudioSize,
  getAllCustomSoundMetas,
  playCustomSoundOrBeep,
  saveCustomSound,
  SoundSlot,
  StoredSoundMeta,
} from '../utils/soundStorage';

interface ScannerViewProps {
  students: Student[];
  schedule: ScheduleSettings;
  recentScans: AttendanceRecord[];
  isAdmin?: boolean;
  onRecordScan: (
    nis: string,
    method: AttendanceRecord['scanMethod'],
    modeOverride: 'auto' | 'masuk' | 'pulang',
  ) => Promise<{
    ok: boolean;
    message: string;
    student?: Student;
    status?: AttendanceStatus;
    action?: 'Masuk' | 'Pulang';
    time?: string;
    telegramStatus?: string;
  }>;
}

type CameraScanType = 'both' | '2d' | '1d';

export const ScannerView: React.FC<ScannerViewProps> = ({
  students,
  schedule,
  recentScans,
  isAdmin = false,
  onRecordScan,
}) => {
  const [inputMode, setInputMode] = useState<'usb' | 'camera'>('usb');
  const [cameraType, setCameraType] = useState<CameraScanType>('both');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [scanActionMode, setScanActionMode] = useState<'auto' | 'masuk' | 'pulang'>(schedule.activeScanMode);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [usbValue, setUsbValue] = useState('');
  const [lastResult, setLastResult] = useState<{
    ok: boolean;
    message: string;
    student?: Student;
    status?: AttendanceStatus;
    action?: 'Masuk' | 'Pulang';
    time?: string;
    telegramStatus?: string;
  } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('hadirgo_scan_volume');
      if (saved !== null) {
        const parsed = Number(saved);
        if (!Number.isNaN(parsed)) return Math.max(0, Math.min(100, parsed));
      }
    } catch {
      // Ignore storage access errors
    }
    return 70;
  });
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [showInputSoundPopover, setShowInputSoundPopover] = useState(false);
  const [customSounds, setCustomSounds] = useState<Record<SoundSlot, StoredSoundMeta | null>>({
    success: null,
    error: null,
  });
  const [soundNotice, setSoundNotice] = useState('');
  const [savingSoundSlot, setSavingSoundSlot] = useState<SoundSlot | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const usbInputRef = useRef<HTMLInputElement>(null);
  const html5QrRef = useRef<Html5Qrcode | null>(null);
  const lastDecodedRef = useRef<{ code: string; ts: number }>({ code: '', ts: 0 });
  const scannerContainerId = 'sihadir-camera-reader';

  useEffect(() => {
    void getAllCustomSoundMetas().then((metas) => setCustomSounds(metas));
  }, []);

  const handleUploadCustomSound = async (slot: SoundSlot, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|aac|webm)$/i.test(file.name)) {
      setSoundNotice('Pilih file audio yang valid (MP3, WAV, OGG, M4A, atau AAC).');
      return;
    }
    setSavingSoundSlot(slot);
    setSoundNotice('');
    try {
      const meta = await saveCustomSound(slot, file);
      setCustomSounds((prev) => ({ ...prev, [slot]: meta }));
      setSoundNotice(
        `Suara ${slot === 'success' ? 'Scan Berhasil' : 'Scan Gagal'} ("${meta.name}") berhasil disimpan otomatis!`,
      );
      setTimeout(() => setSoundNotice(''), 4500);
    } catch (err) {
      setSoundNotice(
        err instanceof Error ? err.message : 'Gagal menyimpan file suara di perangkat.',
      );
    } finally {
      setSavingSoundSlot(null);
    }
  };

  const handleRemoveCustomSound = async (slot: SoundSlot) => {
    try {
      await deleteCustomSound(slot);
      setCustomSounds((prev) => ({ ...prev, [slot]: null }));
      setSoundNotice(
        `Suara ${slot === 'success' ? 'Scan Berhasil' : 'Scan Gagal'} dikembalikan ke bunyi bip default.`,
      );
      setTimeout(() => setSoundNotice(''), 3500);
    } catch {
      setSoundNotice('Gagal menghapus file suara.');
    }
  };

  const handleVolumeChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    setVolume(clamped);
    setSoundEnabled(clamped > 0);
    try {
      localStorage.setItem('hadirgo_scan_volume', String(clamped));
    } catch {
      // Ignore storage errors
    }
  };

  // Keep USB/Bluetooth wedge input focused automatically
  useEffect(() => {
    if (inputMode === 'usb') {
      usbInputRef.current?.focus();
    }
  }, [inputMode, lastResult]);

  const stopCamera = async () => {
    if (html5QrRef.current) {
      try {
        if (html5QrRef.current.isScanning) {
          await html5QrRef.current.stop();
        }
        html5QrRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      html5QrRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleScanCode = async (rawCode: string, method: AttendanceRecord['scanMethod']) => {
    const cleaned = rawCode.trim();
    if (!cleaned || isProcessing) return;

    // Anti-bounce cooldown (2.5 seconds per same code)
    const now = Date.now();
    if (lastDecodedRef.current.code === cleaned && now - lastDecodedRef.current.ts < 2500) {
      return;
    }
    lastDecodedRef.current = { code: cleaned, ts: now };

    setIsProcessing(true);
    try {
      const result = await onRecordScan(cleaned, method, scanActionMode);
      setLastResult(result);
      if (soundEnabled && volume > 0) {
        void playCustomSoundOrBeep(result.ok ? 'success' : 'error', volume);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const startCamera = async (overrideFacing?: 'environment' | 'user', overrideType?: CameraScanType) => {
    setCameraError('');
    await stopCamera();
    const targetFacing = overrideFacing || facingMode;
    const targetType = overrideType || cameraType;

    try {
      const formatsToSupport =
        targetType === '2d'
          ? [Html5QrcodeSupportedFormats.QR_CODE, Html5QrcodeSupportedFormats.DATA_MATRIX]
          : targetType === '1d'
          ? [
              Html5QrcodeSupportedFormats.CODE_128,
              Html5QrcodeSupportedFormats.CODE_39,
              Html5QrcodeSupportedFormats.EAN_13,
              Html5QrcodeSupportedFormats.EAN_8,
            ]
          : [
              Html5QrcodeSupportedFormats.QR_CODE,
              Html5QrcodeSupportedFormats.DATA_MATRIX,
              Html5QrcodeSupportedFormats.CODE_128,
              Html5QrcodeSupportedFormats.CODE_39,
              Html5QrcodeSupportedFormats.EAN_13,
              Html5QrcodeSupportedFormats.EAN_8,
            ];

      const scanner = new Html5Qrcode(scannerContainerId, {
        formatsToSupport,
        verbose: false,
      });
      html5QrRef.current = scanner;

      await scanner.start(
        { facingMode: targetFacing },
        {
          fps: 20, // Very sensitive high-fps scanning
          qrbox: { width: 260, height: 180 },
          aspectRatio: 1.33,
        },
        (decodedText, decodedResult) => {
          const fmt = decodedResult?.result?.format?.formatName || '';
          const is2d = fmt.includes('QR') || fmt.includes('MATRIX');
          void handleScanCode(decodedText, is2d ? 'QR 2D' : 'Barcode 1D');
        },
        () => {
          // Ignore per-frame decode misses
        },
      );
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? `Tidak dapat membuka kamera: ${err.message}. Pastikan izin kamera diizinkan atau gunakan mode USB/Bluetooth.`
          : 'Gagal mengakses kamera perangkat.',
      );
      setCameraActive(false);
    }
  };

  const handleToggleFacing = async () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (cameraActive) {
      await startCamera(next, cameraType);
    }
  };

  const handleCameraTypeChange = async (nextType: CameraScanType) => {
    setCameraType(nextType);
    if (cameraActive) {
      await startCamera(facingMode, nextType);
    }
  };

  const handleUsbSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usbValue.trim()) return;
    const val = usbValue.trim();
    setUsbValue('');
    await handleScanCode(val, 'USB/Bluetooth');
    usbInputRef.current?.focus();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">Pos Scanner Gerbang Sekolah</h1>
          <p className="text-sm text-slate-500 mt-1">
            Dukung kamera QR 2D, Barcode 1D, kamera depan/belakang HP, serta alat scanner USB & Bluetooth.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-200">
            {([
              { id: 'auto', label: 'Otomatis' },
              { id: 'masuk', label: 'Masuk' },
              { id: 'pulang', label: 'Pulang' },
            ] as const).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setScanActionMode(m.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  scanActionMode === m.id ? 'bg-[#2563EB] text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              if (!soundEnabled && volume === 0) {
                handleVolumeChange(70);
              } else {
                setSoundEnabled(!soundEnabled);
              }
            }}
            className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              soundEnabled && volume > 0
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            {!soundEnabled || volume === 0 ? (
              <VolumeX className="w-4 h-4" />
            ) : volume < 50 ? (
              <Volume1 className="w-4 h-4" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
            <span>{soundEnabled && volume > 0 ? 'Suara Aktif' : 'Senyap'}</span>
          </button>

          {/* Sub menu Atur Volume tepat di sebelah kanan Suara Aktif */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowInputSoundPopover(false);
                setShowVolumePopover((prev) => !prev);
              }}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                showVolumePopover
                  ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 hover:text-[#2563EB]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Atur Volume</span>
              <span className={`font-mono text-[11px] ${showVolumePopover ? 'text-blue-100' : 'text-slate-400'}`}>
                {soundEnabled ? `${volume}%` : '0%'}
              </span>
            </button>

            {showVolumePopover && (
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-200 p-4 z-40 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-[#0F172A]">Atur Volume Suara</div>
                    <div className="text-[11px] text-slate-500">Sesuaikan keras bunyi saat scan</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowVolumePopover(false)}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Tutup pengaturan volume"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-600">Level Volume</span>
                    <span className="font-mono text-[#2563EB] tabular-nums">{soundEnabled ? volume : 0}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={soundEnabled ? volume : 0}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    className="w-full accent-[#2563EB] cursor-pointer"
                    aria-label="Slider volume suara scanner"
                  />
                  <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                    {[25, 50, 75, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleVolumeChange(preset)}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer tabular-nums transition-colors ${
                          soundEnabled && volume === preset
                            ? 'bg-blue-50 border-blue-300 text-[#2563EB]'
                            : 'bg-[#F8FAFC] border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleVolumeChange(0)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Bisukan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const testVol = soundEnabled && volume > 0 ? volume : 70;
                      if (!soundEnabled || volume === 0) handleVolumeChange(testVol);
                      void playCustomSoundOrBeep('success', testVol);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Tes Suara</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sub menu Input Suara (Khusus Admin) tepat di sebelah kanan Atur Volume */}
          {isAdmin && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowVolumePopover(false);
                  setSoundNotice('');
                  setShowInputSoundPopover((prev) => !prev);
                }}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  showInputSoundPopover
                    ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-sm'
                    : customSounds.success || customSounds.error
                    ? 'bg-blue-50 border-blue-200 text-[#2563EB] hover:bg-blue-100'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-blue-50 hover:border-blue-200 hover:text-[#2563EB]'
                }`}
              >
                <Music className="w-4 h-4" />
                <span>Input Suara</span>
              </button>

              {showInputSoundPopover && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200 p-4 z-40 space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#0F172A]">Input Suara Scanner (Admin)</div>
                      <div className="text-[11px] text-slate-500">
                        Pilih file audio (MP3/WAV/OGG/M4A) dari penyimpanan laptop, tablet, atau HP. Tersimpan otomatis.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowInputSoundPopover(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
                      aria-label="Tutup input suara"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {soundNotice && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
                      {soundNotice}
                    </div>
                  )}

                  {([
                    { slot: 'success' as SoundSlot, title: 'Suara Scan Berhasil', desc: 'Diputar saat presensi masuk/pulang berhasil' },
                    { slot: 'error' as SoundSlot, title: 'Suara Scan Gagal', desc: 'Diputar saat NIS tidak ditemukan / alumni' },
                  ]).map((item) => {
                    const meta = customSounds[item.slot];
                    const busy = savingSoundSlot === item.slot;
                    return (
                      <div
                        key={item.slot}
                        className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-[#0F172A]">{item.title}</div>
                            <div className="text-[11px] text-slate-500">{item.desc}</div>
                          </div>
                          {meta && (
                            <span className="text-[10px] font-semibold text-emerald-700 shrink-0">Tersimpan</span>
                          )}
                        </div>

                        {meta ? (
                          <div className="flex items-center justify-between gap-2 bg-white px-2.5 py-2 rounded-lg border border-slate-200">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#0F172A] truncate">{meta.name}</div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                {formatAudioSize(meta.size)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const testVol = soundEnabled && volume > 0 ? volume : 70;
                                  void playCustomSoundOrBeep(item.slot, testVol);
                                }}
                                className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#2563EB] cursor-pointer"
                                title="Putar suara"
                              >
                                <Play className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemoveCustomSound(item.slot)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                title="Hapus & kembali ke bip default"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-400 italic">
                            Menggunakan bunyi bip bawaan sistem.
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <label className="flex-1 py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{busy ? 'Menyimpan...' : meta ? 'Ganti File Suara' : 'Pilih dari Perangkat'}</span>
                            <input
                              type="file"
                              accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac"
                              className="hidden"
                              onChange={(e) => {
                                void handleUploadCustomSound(item.slot, e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {!meta && (
                            <button
                              type="button"
                              onClick={() => void playCustomSoundOrBeep(item.slot, soundEnabled && volume > 0 ? volume : 70)}
                              className="py-2 px-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold cursor-pointer"
                              title="Tes bip default"
                            >
                              <Play className="w-3.5 h-3.5" />
                            </button>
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
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Scanner Panel */}
        <div className="xl:col-span-7 bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          {/* Input Mode Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1.5 bg-[#F1F5F9] rounded-2xl mb-5">
            <button
              type="button"
              onClick={async () => {
                await stopCamera();
                setInputMode('usb');
              }}
              className={`py-2.5 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                inputMode === 'usb' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Keyboard className="w-4 h-4" />
              <span>Alat USB / Bluetooth</span>
            </button>
            <button
              type="button"
              onClick={() => setInputMode('camera')}
              className={`py-2.5 px-3 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                inputMode === 'camera' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-4 h-4" />
              <span>Kamera HP / Webcam</span>
            </button>
          </div>

          {inputMode === 'usb' ? (
            <div className="space-y-5">
              <div className="rounded-2xl bg-gradient-to-br from-[#EEF2FF] to-[#F8FAFC] border border-blue-100 p-6 text-center">
                <div className="w-16 h-16 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center mx-auto shadow-lg shadow-blue-500/25 mb-4">
                  <ScanBarcode className="w-8 h-8" />
                </div>
                <h2 className="text-lg font-bold text-[#0F172A]">Siap Menerima Scan USB & Bluetooth</h2>
                <p className="text-xs text-slate-600 mt-1.5 max-w-md mx-auto">
                  Arahkan alat scanner kabel USB atau Bluetooth ke Kartu QR 2D / Barcode 1D siswa. Kolom ini otomatis fokus dan mengirim data saat Enter diterima.
                </p>

                <form onSubmit={handleUsbSubmit} className="mt-5 max-w-md mx-auto flex gap-2">
                  <input
                    ref={usbInputRef}
                    type="text"
                    value={usbValue}
                    onChange={(e) => setUsbValue(e.target.value)}
                    placeholder="Scan atau ketik NIS siswa..."
                    autoFocus
                    className="flex-1 px-4 py-3 rounded-xl bg-white border border-blue-200 text-sm font-mono font-semibold text-center text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                  />
                  <button
                    type="submit"
                    disabled={isProcessing}
                    className="px-5 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Catat
                  </button>
                </form>
              </div>

              {/* Quick simulation scan list */}
              <div>
                <div className="text-xs font-semibold text-slate-500 mb-2.5">
                  Uji Cepat Scan Siswa (Klik untuk simulasi tempel kartu):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {students.slice(0, 6).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => void handleScanCode(s.nis, s.codeMode === 'barcode' ? 'Barcode 1D' : 'QR 2D')}
                      className="p-2.5 rounded-xl bg-[#F8FAFC] hover:bg-blue-50 border border-slate-200 hover:border-blue-200 text-left transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#0F172A] truncate">{s.name}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {s.nis} · Kelas {s.kelas}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Camera options */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-xl">
                  {([
                    { id: 'both', label: '2D & 1D' },
                    { id: '2d', label: 'QR 2D' },
                    { id: '1d', label: 'Barcode 1D' },
                  ] as const).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void handleCameraTypeChange(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        cameraType === t.id ? 'bg-white text-[#2563EB] shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleFacing()}
                    className="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1.5 cursor-pointer"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    <span>{facingMode === 'environment' ? 'Kamera Belakang' : 'Kamera Depan'}</span>
                  </button>

                  {!cameraActive ? (
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="px-4 py-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Aktifkan Kamera</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void stopCamera()}
                      className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <CameraOff className="w-3.5 h-3.5" />
                      <span>Matikan</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl overflow-hidden bg-slate-900 min-h-[280px] flex flex-col items-center justify-center relative">
                <div id={scannerContainerId} className="w-full" />
                {!cameraActive && !cameraError && (
                  <div className="text-center p-8 text-slate-300">
                    <QrCode className="w-12 h-12 mx-auto mb-3 opacity-70" />
                    <div className="text-sm font-semibold">Kamera belum diaktifkan</div>
                    <p className="text-xs text-slate-400 mt-1">
                      Klik &ldquo;Aktifkan Kamera&rdquo; untuk memindai QR 2D atau Barcode 1D dengan sensitivitas tinggi (20 FPS).
                    </p>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {cameraError}
                </div>
              )}
            </div>
          )}

          {/* Last scan result banner */}
          {lastResult && (
            <div
              className={`mt-5 p-4 rounded-2xl border flex items-start gap-3 ${
                lastResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {lastResult.ok ? (
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sm">{lastResult.message}</div>
                {lastResult.student && (
                  <div className="text-xs mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 opacity-90">
                    <span>{lastResult.student.name}</span>
                    <span>·</span>
                    <span>Kelas {lastResult.student.kelas}</span>
                    <span>·</span>
                    <span className="font-mono">{lastResult.time} WIB</span>
                    <span>·</span>
                    <span>{lastResult.status}</span>
                  </div>
                )}
                {lastResult.telegramStatus && (
                  <div className="text-xs mt-1.5 flex items-center gap-1.5 font-medium text-sky-800">
                    <Send className="w-3.5 h-3.5" />
                    <span>Notif Telegram: {lastResult.telegramStatus}</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Live feed */}
        <div className="xl:col-span-5 bg-white rounded-3xl p-6 shadow-[0_8px_24px_-10px_rgba(15,23,42,0.08)]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-[#0F172A]">Log Scan Langsung</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              Batas {schedule.lateCutoff} WIB
            </span>
          </div>
          <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto pr-1">
            {recentScans.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Belum ada aktivitas scan hari ini.
              </div>
            ) : (
              recentScans.slice(0, 10).map((rec) => (
                <div key={rec.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#EEF2FF] text-[#2563EB] font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(rec.studentName)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#0F172A] truncate">{rec.studentName}</div>
                      <div className="text-[11px] text-slate-500 truncate tabular-nums">
                        Kls {rec.kelas} · {rec.nis} · {rec.scanMethod}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-xs font-semibold ${
                        rec.status === 'Hadir'
                          ? 'text-emerald-600'
                          : rec.status === 'Hadir Terlambat'
                          ? 'text-amber-600'
                          : 'text-rose-600'
                      }`}
                    >
                      {rec.status}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      {rec.timeOut ? `Pulang ${rec.timeOut}` : rec.timeIn}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
