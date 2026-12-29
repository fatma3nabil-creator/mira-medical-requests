'use strict';

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Lightweight .env loader
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const PORT = Number(process.env.PORT) || 3000;
const ADMIN_PIN = String(process.env.ADMIN_PIN || '1234');
const DATA_DIR = path.resolve(__dirname, process.env.DATA_DIR || './data');
const UPLOADS_DIR = path.resolve(__dirname, process.env.UPLOADS_DIR || './uploads');
const SEED_DEMO = String(process.env.SEED_DEMO || 'true').toLowerCase() !== 'false';
const REQUESTS_FILE = path.join(DATA_DIR, 'requests.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const SESSION_COOKIE_NAME = 'ph_admin_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const ALLOWED_STATUSES = new Set(['pending', 'confirmed']);

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function buildDemoRequests() {
  const now = Date.now();
  const hasImg1 = fs.existsSync(path.join(UPLOADS_DIR, 'sample-license-1.jpg'));
  const hasImg2 = fs.existsSync(path.join(UPLOADS_DIR, 'sample-license-2.jpg'));
  return [
    {
      id: 'PH-1003',
      doctorName: 'د. أحمد المنصوري',
      phone: '01012345678',
      normalizedPhone: '201012345678',
      file: hasImg1
        ? {
            filename: 'sample-license-1.jpg',
            originalName: 'license-1.jpg',
            mimeType: 'image/jpeg',
            size: fs.statSync(path.join(UPLOADS_DIR, 'sample-license-1.jpg')).size,
          }
        : null,
      status: 'pending',
      isDemo: true,
      createdAt: new Date(now - 15 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 15 * 60 * 1000).toISOString(),
      confirmedAt: null,
    },
    {
      id: 'PH-1002',
      doctorName: 'د. سارة عبد الرحمن',
      phone: '01198765432',
      normalizedPhone: '201198765432',
      file: hasImg2
        ? {
            filename: 'sample-license-2.jpg',
            originalName: 'license-2.jpg',
            mimeType: 'image/jpeg',
            size: fs.statSync(path.join(UPLOADS_DIR, 'sample-license-2.jpg')).size,
          }
        : null,
      status: 'pending',
      isDemo: true,
      createdAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
      confirmedAt: null,
    },
    {
      id: 'PH-1001',
      doctorName: 'د. محمد فتحي',
      phone: '01233445566',
      normalizedPhone: '201233445566',
      file: hasImg1
        ? {
            filename: 'sample-license-1.jpg',
            originalName: 'license-3.jpg',
            mimeType: 'image/jpeg',
            size: fs.statSync(path.join(UPLOADS_DIR, 'sample-license-1.jpg')).size,
          }
        : null,
      status: 'confirmed',
      isDemo: true,
      createdAt: new Date(now - 24 * 60 * 60 * 1000).toISOString(),
      updatedAt: new Date(now - 18 * 60 * 60 * 1000).toISOString(),
      confirmedAt: new Date(now - 18 * 60 * 60 * 1000).toISOString(),
    },
  ];
}

function loadRequests() {
  if (!fs.existsSync(REQUESTS_FILE)) {
    const initial = SEED_DEMO ? buildDemoRequests() : [];
    writeJsonAtomic(REQUESTS_FILE, { nextSeq: 1004, items: initial });
    return { nextSeq: 1004, items: initial };
  }
  const db = readJsonSafe(REQUESTS_FILE, { nextSeq: 1001, items: [] });
  if (!Array.isArray(db.items)) db.items = [];
  if (typeof db.nextSeq !== 'number') db.nextSeq = 1001 + db.items.length;
  return db;
}

function saveRequests(db) {
  writeJsonAtomic(REQUESTS_FILE, db);
}

function loadSessions() {
  const data = readJsonSafe(SESSIONS_FILE, {});
  const now = Date.now();
  const clean = {};
  for (const [token, expiresAt] of Object.entries(data)) {
    if (typeof expiresAt === 'number' && expiresAt > now) {
      clean[token] = expiresAt;
    }
  }
  return clean;
}

let sessions = loadSessions();
function saveSessions() {
  writeJsonAtomic(SESSIONS_FILE, sessions);
}

function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const pair of header.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function getSessionToken(req) {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) return cookies[SESSION_COOKIE_NAME];
  const headerToken = req.headers['x-admin-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) return headerToken.trim();
  return null;
}

function isAuthenticated(req) {
  const token = getSessionToken(req);
  if (!token) return false;
  const expiresAt = sessions[token];
  if (!expiresAt || expiresAt <= Date.now()) {
    delete sessions[token];
    saveSessions();
    return false;
  }
  return true;
}

function requireAdmin(req, res, next) {
  if (!isAuthenticated(req)) {
    return res.status(401).json({ error: 'يلزم تسجيل الدخول أولاً.' });
  }
  return next();
}

function verifyPin(input) {
  const a = Buffer.from(String(input || ''), 'utf8');
  const b = Buffer.from(ADMIN_PIN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0020') && digits.length >= 13) return digits.slice(2);
  if (digits.startsWith('20') && digits.length >= 12) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `2${digits}`;
  if (digits.startsWith('1') && digits.length === 10) return `20${digits}`;
  return digits;
}

function sanitizeText(val, maxLen = 160) {
  return String(val || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function formatCsvCell(value) {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

const ALLOWED_MIME = new Map([
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/heic', '.heic'],
  ['image/heif', '.heif'],
  ['application/pdf', '.pdf'],
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME.get(file.mimetype) || path.extname(file.originalname || '').toLowerCase() || '.bin';
    const safeExt = /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : '.bin';
    const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) return cb(null, true);
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.pdf'].includes(ext)) return cb(null, true);
    return cb(new Error('نوع الملف غير مدعوم. ارفع صورة أو ملف PDF فقط.'));
  },
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

app.get('/favicon.ico', (_req, res) => {
  const logoPath = path.join(__dirname, 'public', 'images', 'mira-medical-logo.jpg');
  if (fs.existsSync(logoPath)) return res.sendFile(logoPath);
  res.type('image/svg+xml');
  return res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0e6b5e"/><path d="M32 16v32M16 32h32" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/></svg>`);
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/submit', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/track', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'track.html')));
app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

// Public: ONLY 3 required fields (doctorName, phone, licenseFile)
app.post('/api/requests', (req, res) => {
  upload.single('licenseFile')(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'حجم الملف كبير جداً (الحد الأقصى 10 ميجابايت).' });
      }
      return res.status(400).json({ error: err.message || 'تعذر رفع صورة الترخيص.' });
    }

    const doctorName = sanitizeText(req.body.doctorName, 140);
    const phone = sanitizeText(req.body.phone, 32);
    const normalizedPhone = normalizePhone(phone);

    const cleanupFile = () => {
      if (req.file && req.file.path && fs.existsSync(req.file.path)) {
        try { fs.unlinkSync(req.file.path); } catch {}
      }
    };

    if (!doctorName || doctorName.length < 2) {
      cleanupFile();
      return res.status(400).json({ error: 'اكتب اسمك من فضلك.' });
    }
    if (!normalizedPhone || normalizedPhone.length < 9) {
      cleanupFile();
      return res.status(400).json({ error: 'اكتب رقم موبايل صحيح من فضلك.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'ارفق صورة الترخيص من فضلك.' });
    }

    const db = loadRequests();
    const id = `PH-${db.nextSeq}`;
    db.nextSeq += 1;

    const nowIso = new Date().toISOString();
    const newItem = {
      id,
      doctorName,
      phone,
      normalizedPhone,
      file: {
        filename: req.file.filename,
        originalName: sanitizeText(req.file.originalname, 180),
        mimeType: req.file.mimetype || 'application/octet-stream',
        size: req.file.size,
      },
      status: 'pending',
      isDemo: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      confirmedAt: null,
    };

    db.items.unshift(newItem);
    saveRequests(db);

    return res.status(201).json({
      ok: true,
      request: {
        id: newItem.id,
        doctorName: newItem.doctorName,
        status: newItem.status,
        createdAt: newItem.createdAt,
      },
    });
  });
});

// Public status tracking by ID or phone (never exposes license image)
app.get('/api/track', (req, res) => {
  const rawQuery = sanitizeText(req.query.q, 80);
  if (!rawQuery) {
    return res.status(400).json({ error: 'اكتب رقم الطلب أو رقم الموبايل.' });
  }

  const db = loadRequests();
  const upperQuery = rawQuery.toUpperCase();
  const phoneQuery = normalizePhone(rawQuery);

  const matches = db.items.filter((item) => {
    if (item.id.toUpperCase() === upperQuery) return true;
    if (phoneQuery && phoneQuery.length >= 9 && item.normalizedPhone === phoneQuery) return true;
    return false;
  });

  return res.json({
    results: matches.map((item) => ({
      id: item.id,
      doctorName: item.doctorName,
      status: item.status === 'confirmed' ? 'confirmed' : 'pending',
      createdAt: item.createdAt,
      confirmedAt: item.confirmedAt,
    })),
  });
});

// Admin Auth
app.get('/api/admin/session', (req, res) => {
  res.json({ authenticated: isAuthenticated(req) });
});

app.post('/api/admin/login', (req, res) => {
  const pin = req.body && req.body.pin;
  if (!verifyPin(pin)) {
    return res.status(401).json({ error: 'رمز الدخول غير صحيح.' });
  }
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = Date.now() + SESSION_TTL_MS;
  saveSessions();

  const isProdHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}; HttpOnly; SameSite=Lax${isProdHttps ? '; Secure' : ''}`
  );
  return res.json({ ok: true, authenticated: true });
});

app.post('/api/admin/logout', (req, res) => {
  const token = getSessionToken(req);
  if (token && sessions[token]) {
    delete sessions[token];
    saveSessions();
  }
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  return res.json({ ok: true });
});

// Protected Admin APIs
app.get('/api/admin/requests', requireAdmin, (_req, res) => {
  const db = loadRequests();
  const normalized = db.items.map((item) => ({
    ...item,
    status: item.status === 'confirmed' ? 'confirmed' : 'pending',
  }));
  const sorted = normalized.sort((a, b) => {
    if (a.status === 'confirmed' && b.status === 'confirmed') {
      return new Date(b.confirmedAt || b.updatedAt) - new Date(a.confirmedAt || a.updatedAt);
    }
    return new Date(b.createdAt) - new Date(a.createdAt);
  });
  const counts = {
    pending: sorted.filter((x) => x.status !== 'confirmed').length,
    confirmed: sorted.filter((x) => x.status === 'confirmed').length,
    total: sorted.length,
  };
  return res.json({ counts, items: sorted });
});

app.get('/api/admin/uploads/:filename', requireAdmin, (req, res) => {
  const filename = path.basename(String(req.params.filename || ''));
  if (!filename || filename === '.' || filename === '..') {
    return res.status(400).json({ error: 'اسم ملف غير صالح.' });
  }
  const filePath = path.resolve(UPLOADS_DIR, filename);
  if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'الملف غير موجود.' });
  }
  if (req.query.download === '1') return res.download(filePath, filename);
  return res.sendFile(filePath);
});

app.patch('/api/admin/requests/:id', requireAdmin, (req, res) => {
  const db = loadRequests();
  const idx = db.items.findIndex((item) => item.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'الطلب غير موجود.' });

  const { status } = req.body || {};
  if (!ALLOWED_STATUSES.has(status)) {
    return res.status(400).json({ error: 'حالة غير صالحة.' });
  }

  const item = db.items[idx];
  item.status = status;
  item.confirmedAt = status === 'confirmed' ? (item.confirmedAt || new Date().toISOString()) : null;
  item.updatedAt = new Date().toISOString();
  db.items[idx] = item;
  saveRequests(db);

  return res.json({ ok: true, item });
});

app.delete('/api/admin/requests/:id', requireAdmin, (req, res) => {
  const db = loadRequests();
  const idx = db.items.findIndex((item) => item.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'الطلب غير موجود.' });

  const [removed] = db.items.splice(idx, 1);
  saveRequests(db);

  if (removed.file && removed.file.filename) {
    const stillUsed = db.items.some((x) => x.file && x.file.filename === removed.file.filename);
    const isSample = removed.file.filename.startsWith('sample-license-');
    if (!stillUsed && !isSample) {
      const target = path.resolve(UPLOADS_DIR, path.basename(removed.file.filename));
      if (target.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(target)) {
        try { fs.unlinkSync(target); } catch {}
      }
    }
  }

  return res.json({ ok: true });
});

app.get('/api/admin/export.csv', requireAdmin, (_req, res) => {
  const db = loadRequests();
  const header = ['رقم الطلب', 'الحالة', 'الاسم', 'رقم الموبايل', 'تاريخ الإرسال', 'تاريخ التأكيد'];
  const rows = db.items.map((item) => [
    item.id,
    item.status === 'confirmed' ? 'تم التأكيد' : 'طلب جديد',
    item.doctorName,
    item.phone,
    item.createdAt,
    item.confirmedAt || '',
  ]);
  const csv = '\uFEFF' + [header, ...rows].map((row) => row.map(formatCsvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="mira-medical-requests.csv"');
  return res.send(csv);
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'المسار غير موجود.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Mira Medical Portal running on http://localhost:${PORT}`);
  console.log(`- Doctors Form:  http://localhost:${PORT}/`);
  console.log(`- Track Status:  http://localhost:${PORT}/track`);
  console.log(`- Admin Console: http://localhost:${PORT}/admin (PIN: ${ADMIN_PIN})`);
});
