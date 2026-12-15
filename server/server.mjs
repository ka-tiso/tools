// Office → PDF converter for the Tools web app.
// Runs LibreOffice headless. No shell is ever used: the uploaded file is saved
// under a fixed name in a fresh temp folder and passed to execFile as an argument.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.PORT || 3000);
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 200);
const TIMEOUT_MS = Number(process.env.CONVERT_TIMEOUT_MS || 180000);
const MAX_JOBS = Number(process.env.MAX_JOBS || 2);
// Comma-separated list, e.g. "https://tools.example.app,http://localhost:5173". "*" allows any site.
const ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const SOFFICE = process.env.SOFFICE_PATH || 'soffice';

const INPUTS = new Set(['pptx', 'ppt', 'pps', 'ppsx', 'odp', 'xlsx', 'xls', 'ods', 'docx', 'doc', 'odt', 'rtf']);
const OUTPUTS = new Set(['pdf']);

let running = 0;
const queue = [];
const slot = () => new Promise((res) => (running < MAX_JOBS ? (running++, res()) : queue.push(res)));
const free = () => { const next = queue.shift(); next ? next() : running--; };

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && (ORIGINS.includes('*') || ORIGINS.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

const send = (res, code, body, type = 'text/plain; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
};

function saveBody(req, file) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const out = createWriteStream(file);
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_MB * 1024 * 1024) { req.destroy(); out.destroy(); reject(Object.assign(new Error(`File is over ${MAX_MB} MB`), { code: 413 })); }
    });
    req.pipe(out);
    out.on('finish', () => resolve(size));
    out.on('error', reject);
    req.on('error', reject);
  });
}

function soffice(dir, input, to) {
  return new Promise((resolve, reject) => {
    const profile = 'file://' + path.join(dir, 'profile');
    execFile(SOFFICE, [`-env:UserInstallation=${profile}`, '--headless', '--norestore', '--convert-to', to, '--outdir', path.join(dir, 'out'), input],
      { timeout: TIMEOUT_MS, killSignal: 'SIGKILL' },
      (err, _out, stderr) => (err ? reject(new Error(err.killed ? 'Conversion took too long' : stderr || err.message)) : resolve()));
  });
}

async function convert(req, res, url) {
  const ext = (url.searchParams.get('ext') || '').toLowerCase();
  const to = (url.searchParams.get('to') || 'pdf').toLowerCase();
  if (!INPUTS.has(ext)) return send(res, 400, 'This file type is not supported.');
  if (!OUTPUTS.has(to)) return send(res, 400, 'This output format is not supported.');

  const dir = await mkdtemp(path.join(tmpdir(), 'conv-'));
  try {
    const input = path.join(dir, `input.${ext}`);
    await saveBody(req, input);
    await slot();
    try { await soffice(dir, input, to); } finally { free(); }
    const [name] = (await readdir(path.join(dir, 'out'))).filter((f) => f.endsWith('.' + to));
    if (!name) throw new Error('LibreOffice produced no output.');
    const data = await readFile(path.join(dir, 'out', name));
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': data.length });
    res.end(data);
  } catch (e) {
    console.error('convert failed:', e.message);
    if (!res.headersSent) send(res, e.code === 413 ? 413 : 500, e.code === 413 ? e.message : 'The file could not be converted.');
  } finally {
    rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

http.createServer((req, res) => {
  cors(req, res);
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, 'ok');
  if (req.method === 'POST' && url.pathname === '/api/convert') return void convert(req, res, url);
  send(res, 404, 'Not found');
}).listen(PORT, () => console.log(`Office converter on :${PORT}, origins: ${ORIGINS.join(', ') || '(none)'}`));
