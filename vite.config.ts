import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

const DATA_FILE = path.resolve(__dirname, 'data/tree.json');

function localApiPlugin() {
  return {
    name: 'local-api',
    configureServer(server: any) {
      server.middlewares.use('/api/login', (req: any, res: any) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
          return;
        }
        let body = '';
        req.on('data', (chunk: any) => (body += chunk));
        req.on('end', () => {
          try {
            const { password } = JSON.parse(body || '{}');
            const expected = process.env.ADMIN_PASSWORD || 'khandan123';
            if (password === expected) {
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: true }));
            } else {
              res.statusCode = 401;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: false, error: 'غلط پاسورڈ' }));
            }
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false }));
          }
        });
      });

      server.middlewares.use('/api/tree', (req: any, res: any) => {
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'GET') {
          const raw = fs.readFileSync(DATA_FILE, 'utf-8');
          res.end(raw);
          return;
        }
        if (req.method === 'POST') {
          const password = req.headers['x-admin-password'];
          const expected = process.env.ADMIN_PASSWORD || 'khandan123';
          if (password !== expected) {
            res.statusCode = 401;
            res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
            return;
          }
          let body = '';
          req.on('data', (chunk: any) => (body += chunk));
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              fs.writeFileSync(DATA_FILE, JSON.stringify(parsed, null, 2), 'utf-8');
              res.end(JSON.stringify({ ok: true }));
            } catch {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
            }
          });
          return;
        }
        res.statusCode = 405;
        res.end(JSON.stringify({ ok: false }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localApiPlugin()],
});
