interface VercelReq {
  method?: string;
  body?: Record<string, unknown> | string;
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => unknown;
  setHeader: (name: string, value: string) => void;
}

function parseBody(raw: VercelReq['body']): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return raw;
}

function sanitizeTelegramChatId(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/^(id\s*[:=]\s*|#)/i, '')
    .replace(/\s+/g, '');
}

function classifyTelegramError(description: string): { code: string; message: string } {
  const lower = description.toLowerCase();
  if (lower.includes('chat not found')) {
    return {
      code: 'chat_not_found',
      message:
        'Chat ID tidak ditemukan oleh Telegram. Pastikan penerima sudah membuka bot sekolah dan menekan tombol START (/start), serta periksa kembali angka Chat ID (tidak kurang digit).',
    };
  }
  if (lower.includes('bot was blocked')) {
    return {
      code: 'blocked',
      message:
        'Bot diblokir oleh penerima di Telegram. Minta penerima membuka chat bot lalu pilih Unblock / Mulai Ulang (/start).',
    };
  }
  if (lower.includes('unauthorized')) {
    return {
      code: 'unauthorized',
      message:
        'Bot Token tidak valid atau sudah dicabut oleh @BotFather. Periksa kembali token Anda lalu klik Cek Bot.',
    };
  }
  if (lower.includes('user is deactivated')) {
    return {
      code: 'deactivated',
      message: 'Akun Telegram penerima sudah tidak aktif atau terhapus.',
    };
  }
  return {
    code: 'telegram_error',
    message: description || 'Pesan gagal dikirim ke Telegram.',
  };
}

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const body = parseBody(req.body);
    const botToken = String(body.botToken || '').trim();
    const chatId = sanitizeTelegramChatId(body.chatId);
    const message = String(body.message || '').trim();

    if (!botToken || !chatId || !message) {
      return res.status(400).json({
        ok: false,
        error: 'Bot Token, Chat ID orang tua, dan isi pesan wajib diisi.',
      });
    }

    let response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
      }),
    });

    let data = (await response.json()) as { ok?: boolean; result?: unknown; description?: string };
    if ((!response.ok || !data.ok) && String(data.description || '').toLowerCase().includes('parse entities')) {
      response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: message,
        }),
      });
      data = (await response.json()) as { ok?: boolean; result?: unknown; description?: string };
    }

    if (!response.ok || !data.ok) {
      const mapped = classifyTelegramError(data.description || '');
      return res.status(400).json({
        ok: false,
        errorCode: mapped.code,
        rawError: data.description || '',
        error: mapped.message,
      });
    }
    return res.status(200).json({ ok: true, result: data.result });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Terjadi kesalahan saat mengirim pesan Telegram.',
    });
  }
}
