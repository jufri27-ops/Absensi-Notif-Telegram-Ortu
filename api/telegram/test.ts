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

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const body = parseBody(req.body);
    const botToken = String(body.botToken || '').trim();
    if (!botToken) {
      return res.status(400).json({ ok: false, error: 'Bot Token Telegram wajib diisi.' });
    }

    const response = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`);
    const data = (await response.json()) as { ok?: boolean; result?: unknown; description?: string };
    if (!response.ok || !data.ok) {
      return res.status(400).json({
        ok: false,
        error: data.description || 'Token Telegram tidak valid atau bot tidak ditemukan.',
      });
    }
    return res.status(200).json({ ok: true, result: data.result });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Gagal menghubungi server Telegram.',
    });
  }
}
