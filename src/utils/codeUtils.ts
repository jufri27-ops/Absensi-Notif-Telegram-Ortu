import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

export async function generateQrDataUrl(value: string): Promise<string> {
  try {
    return await QRCode.toDataURL(value, {
      width: 240,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0F172A', light: '#FFFFFF' },
    });
  } catch {
    return '';
  }
}

export function generateBarcodeDataUrl(value: string): string {
  try {
    const canvas = document.createElement('canvas');
    JsBarcode(canvas, value, {
      format: 'CODE128',
      width: 2,
      height: 56,
      displayValue: true,
      fontSize: 12,
      margin: 4,
      background: '#FFFFFF',
      lineColor: '#0F172A',
    });
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export function playScanBeep(success = true, volumePercent = 70) {
  try {
    const clamped = Math.max(0, Math.min(100, volumePercent));
    if (clamped <= 0) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = success ? 'sine' : 'sawtooth';
    osc.frequency.setValueAtTime(success ? 880 : 280, ctx.currentTime);
    if (success) {
      osc.frequency.setValueAtTime(1180, ctx.currentTime + 0.08);
    }
    const peakGain = Math.max(0.01, (clamped / 100) * 0.35);
    gain.gain.setValueAtTime(peakGain, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // Audio playback blocked or unavailable
  }
}
