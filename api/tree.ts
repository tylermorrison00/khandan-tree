import fs from 'node:fs';
import path from 'node:path';

const REPO = process.env.GITHUB_REPO || 'tylermorrison00/khandan-tree';
const FILE_PATH = 'data/tree.json';

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'khandan-tree-app',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET') {
    try {
      const ghRes = await fetch(
        `https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`,
        { headers: githubHeaders() }
      );
      if (ghRes.ok) {
        const meta: any = await ghRes.json();
        const decoded = Buffer.from(meta.content, 'base64').toString('utf-8');
        return res.status(200).json(JSON.parse(decoded));
      }
    } catch {
      // Fallback to bundled local file below
    }

    try {
      const localPath = path.resolve(process.cwd(), FILE_PATH);
      const raw = fs.readFileSync(localPath, 'utf-8');
      return res.status(200).json(JSON.parse(raw));
    } catch {
      return res.status(500).json({ ok: false, error: 'Could not load family tree' });
    }
  }

  if (req.method === 'POST') {
    const password = req.headers['x-admin-password'];
    const expected = process.env.ADMIN_PASSWORD || 'khandan123';
    if (password !== expected) {
      return res.status(401).json({ ok: false, error: 'غلط پاسورڈ' });
    }

    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      return res.status(500).json({
        ok: false,
        error: 'GITHUB_TOKEN is not configured on Vercel',
      });
    }

    const treeData = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const contentB64 = Buffer.from(JSON.stringify(treeData, null, 2), 'utf-8').toString('base64');

    const getRes = await fetch(
      `https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`,
      { headers: githubHeaders() }
    );
    let sha: string | undefined;
    if (getRes.ok) {
      const meta: any = await getRes.json();
      sha = meta.sha;
    }

    const putRes = await fetch(
      `https://api.github.com/repos/${REPO}/contents/${FILE_PATH}`,
      {
        method: 'PUT',
        headers: {
          ...githubHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: 'Update family tree data',
          content: contentB64,
          ...(sha ? { sha } : {}),
        }),
      }
    );

    if (!putRes.ok) {
      const errText = await putRes.text();
      return res.status(500).json({ ok: false, error: errText });
    }

    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ ok: false, error: 'Method not allowed' });
}
