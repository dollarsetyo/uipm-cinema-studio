import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const aiportKey = process.env.AIPORT_API_KEY || '';
  const klingKey = process.env.KLING_API_KEY || '';

  return res.status(200).json({
    ok: true,
    method: req.method,
    hasAiportKey: Boolean(aiportKey),
    hasKlingKey: Boolean(klingKey),
    message: aiportKey
      ? 'AIPORT_API_KEY terdeteksi di server.'
      : 'AIPORT_API_KEY belum terdeteksi di server.',
  });
}
