export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const expected = process.env.ADMIN_PASSWORD || 'khandan123';

  if (body.password === expected) {
    return res.status(200).json({ ok: true });
  }

  return res.status(401).json({ ok: false, error: 'غلط پاسورڈ' });
}
