import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  type AuthedRequest,
  createSessionToken,
  hasRegisteredUsers,
  hashPassword,
  loadAuthUserById,
  requireAuth,
  validatePasswordStrength,
  verifyFirebaseIdToken,
  verifyPassword,
} from './server/auth.ts';
import { db, initDatabase } from './server/db.ts';

dotenv.config();
initDatabase();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '5mb' }));

function logActivity(userId: string | null, userName: string, action: string, entityType: string, entityId: string, detail: string) {
  db.prepare(
    'INSERT INTO activity_logs (id, user_id, user_name, action, entity_type, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), userId, userName, action, entityType, entityId, detail);
}

function getOrCreateDailyReport(userId: string, teamId: string | null, reportDate: string): string {
  const existing = db
    .prepare('SELECT id FROM reports WHERE user_id = ? AND report_date = ? AND deleted_at IS NULL')
    .get(userId, reportDate) as { id: string } | undefined;
  if (existing) return existing.id;

  const id = `rep_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    'INSERT INTO reports (id, user_id, team_id, report_date, status, summary_note) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, userId, teamId, reportDate, 'Draft', '');
  return id;
}

function isValidImageDataUrl(val: string): boolean {
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val) && val.length <= 2_800_000;
}

// --- Public Auth & Health Routes ---

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'Daily Performance Report' });
});

app.get('/api/auth/bootstrap-status', (_req, res) => {
  res.json({
    hasRegisteredUsers: hasRegisteredUsers(),
  });
});

app.post('/api/auth/firebase-session', async (req, res) => {
  const { idToken, name, username } = req.body as {
    idToken?: string;
    name?: string;
    username?: string;
  };

  if (!idToken?.trim()) {
    res.status(400).json({ error: 'Token autentikasi Firebase wajib disertakan.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(idToken.trim());
    const cleanEmail = (decoded.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      res.status(400).json({ error: 'Akun Firebase tidak memiliki alamat email yang valid.' });
      return;
    }

    if (decoded.email_verified !== true) {
      res.status(403).json({
        error: 'Email belum diverifikasi. Silakan buka kotak masuk email Anda dan klik tautan verifikasi terlebih dahulu.',
        needsVerification: true,
      });
      return;
    }

    const existing = db
      .prepare(
        `SELECT id, name, username, is_active FROM users
         WHERE (firebase_uid = ? OR lower(email) = ?) AND deleted_at IS NULL
         LIMIT 1`
      )
      .get(decoded.uid, cleanEmail) as
      | { id: string; name: string; username: string; is_active: number }
      | undefined;

    let userId: string;

    if (existing) {
      if (!existing.is_active) {
        res.status(403).json({ error: 'Akun pengguna sedang dinonaktifkan.' });
        return;
      }
      userId = existing.id;
      const updatedName = name?.trim() || existing.name || decoded.name || cleanEmail.split('@')[0];
      db.prepare(
        `UPDATE users
         SET firebase_uid = ?, email_verified = 1, name = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(decoded.uid, updatedName, userId);
    } else {
      userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
      const displayName = (name?.trim() || decoded.name || cleanEmail.split('@')[0]).slice(0, 120);
      const baseUsername =
        (username?.trim() || cleanEmail.split('@')[0])
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, '')
          .slice(0, 60) || 'pengguna';

      let finalUsername = baseUsername;
      const dupUsername = db
        .prepare('SELECT id FROM users WHERE lower(username) = ?')
        .get(finalUsername) as { id: string } | undefined;
      if (dupUsername) {
        finalUsername = `${baseUsername}_${crypto.randomUUID().slice(0, 4)}`;
      }

      db.prepare(
        `INSERT INTO users (id, firebase_uid, name, email, username, password_hash, role_id, team_id, position, is_active, email_verified)
         VALUES (?, ?, ?, ?, ?, NULL, 'role_user', NULL, 'Pengguna', 1, 1)`
      ).run(userId, decoded.uid, displayName, cleanEmail, finalUsername);

      logActivity(userId, displayName, 'REGISTER', 'users', userId, 'Pendaftaran & verifikasi email berhasil');
    }

    const user = loadAuthUserById(userId);
    if (!user) {
      res.status(500).json({ error: 'Gagal memuat profil pengguna terverifikasi.' });
      return;
    }

    const token = createSessionToken(user.id);
    logActivity(user.id, user.name, 'LOGIN', 'auth', user.id, 'Login terverifikasi berhasil');
    res.json({ token, user });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Verifikasi sesi Firebase gagal.',
    });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password } = req.body as { identifier?: string; password?: string };
  if (!identifier?.trim() || !password) {
    res.status(400).json({ error: 'Email/username dan password wajib diisi.' });
    return;
  }

  const cleanId = identifier.trim().toLowerCase();

  const row = db
    .prepare(
      `SELECT id, password_hash, is_active, email_verified FROM users
       WHERE (lower(email) = ? OR lower(username) = ?) AND deleted_at IS NULL`
    )
    .get(cleanId, cleanId) as
    | { id: string; password_hash: string | null; is_active: number; email_verified: number }
    | undefined;

  if (!row || !row.is_active || !row.password_hash || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Email/username atau password salah, atau akun belum terdaftar.' });
    return;
  }

  if (!row.email_verified) {
    res.status(403).json({ error: 'Email belum diverifikasi. Silakan klik link verifikasi di email Anda terlebih dahulu.' });
    return;
  }

  const user = loadAuthUserById(row.id);
  if (!user) {
    res.status(401).json({ error: 'Akun tidak aktif.' });
    return;
  }
  const token = createSessionToken(user.id);
  logActivity(user.id, user.name, 'LOGIN', 'auth', user.id, 'Login berhasil');
  res.json({ token, user });
});

app.get('/api/auth/teams', (_req, res) => {
  const teams = db
    .prepare('SELECT id, name, region FROM teams WHERE deleted_at IS NULL ORDER BY name ASC')
    .all();
  res.json({ teams });
});

app.post('/api/auth/register', (_req, res) => {
  res.status(400).json({
    error: 'Pendaftaran akun wajib melalui verifikasi link email Firebase terlebih dahulu.',
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.user });
});

// --- Dashboard Analytics ---

app.get('/api/dashboard/summary', requireAuth, (req: AuthedRequest, res) => {
  const dateParam = typeof req.query.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date)
    ? req.query.date
    : new Date().toISOString().slice(0, 10);

  const categories = db
    .prepare('SELECT * FROM report_categories WHERE deleted_at IS NULL AND is_active = 1 ORDER BY sort_order ASC')
    .all() as Array<{ id: string; slug: string; name: string; icon: string }>;

  const targets = db.prepare('SELECT * FROM targets WHERE period_type = ?').all('daily') as Array<{
    category_id: string;
    target_count: number;
    target_amount: number;
  }>;
  const targetMap = new Map<string, { target_count: number; target_amount: number }>();
  for (const t of targets) {
    targetMap.set(t.category_id, { target_count: t.target_count, target_amount: t.target_amount });
  }

  const categoryStats = categories.map((cat) => {
    const agg = db
      .prepare(
        `SELECT COUNT(*) as total_count, COALESCE(SUM(e.numeric_value), 0) as total_value
         FROM report_entries e
         WHERE e.category_id = ? AND e.entry_date = ? AND e.deleted_at IS NULL`
      )
      .get(cat.id, dateParam) as { total_count: number; total_value: number };

    const tgt = targetMap.get(cat.id) || { target_count: 10, target_amount: 0 };
    const pct = tgt.target_count > 0 ? Math.round((agg.total_count / tgt.target_count) * 100) : 0;

    return {
      category_id: cat.id,
      slug: cat.slug,
      name: cat.name,
      count: agg.total_count,
      total_value: agg.total_value,
      target_count: tgt.target_count,
      target_amount: tgt.target_amount,
      achievement_pct: pct,
    };
  });

  // 7-day trend chart data
  const trend: Array<{ date: string; pipeline: number; collection: number; akuisisi: number; lainnya: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(dateParam + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - i);
    const iso = d.toISOString().slice(0, 10);

    const rows = db
      .prepare(
        `SELECT c.slug, COUNT(e.id) as cnt
         FROM report_entries e
         JOIN report_categories c ON c.id = e.category_id
         WHERE e.entry_date = ? AND e.deleted_at IS NULL
         GROUP BY c.slug`
      )
      .all(iso) as Array<{ slug: string; cnt: number }>;

    const dayPoint = { date: iso, pipeline: 0, collection: 0, akuisisi: 0, lainnya: 0 };
    for (const r of rows) {
      if (r.slug === 'pipeline') dayPoint.pipeline = r.cnt;
      else if (r.slug === 'collection') dayPoint.collection = r.cnt;
      else if (r.slug === 'akuisisi') dayPoint.akuisisi = r.cnt;
      else dayPoint.lainnya += r.cnt;
    }
    trend.push(dayPoint);
  }

  const recentReports = db
    .prepare(
      `SELECT r.*, u.name as user_name, u.position as user_position, t.name as team_name,
              (SELECT COUNT(*) FROM report_entries e WHERE e.report_id = r.id AND e.deleted_at IS NULL) as entry_count
       FROM reports r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN teams t ON t.id = r.team_id
       WHERE r.deleted_at IS NULL
       ORDER BY r.report_date DESC, r.updated_at DESC
       LIMIT 8`
    )
    .all();

  // Team ranking
  const teamRanking = db
    .prepare(
      `SELECT t.id, t.name, t.region,
              COUNT(e.id) as total_activities,
              COALESCE(SUM(CASE WHEN c.slug = 'pipeline' THEN e.numeric_value ELSE 0 END), 0) as pipeline_nominal,
              COALESCE(SUM(CASE WHEN c.slug = 'collection' THEN e.numeric_value ELSE 0 END), 0) as collection_nominal
       FROM teams t
       LEFT JOIN report_entries e ON e.team_id = t.id AND e.deleted_at IS NULL
       LEFT JOIN report_categories c ON c.id = e.category_id
       WHERE t.deleted_at IS NULL
       GROUP BY t.id
       ORDER BY total_activities DESC`
    )
    .all();

  res.json({
    date: dateParam,
    categoryStats,
    trend,
    recentReports,
    teamRanking,
  });
});

// --- Categories & Dynamic Fields (Template Builder) ---

app.get('/api/categories', requireAuth, (_req, res) => {
  const categories = db
    .prepare('SELECT * FROM report_categories WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC')
    .all() as Array<Record<string, unknown>>;

  const fieldsStmt = db.prepare('SELECT * FROM report_fields WHERE category_id = ? AND is_active = 1 ORDER BY sort_order ASC');
  const result = categories.map((cat) => {
    const fields = (fieldsStmt.all(cat.id) as Array<Record<string, unknown>>).map((f) => ({
      ...f,
      is_required: Boolean(f.is_required),
      options: JSON.parse((f.options_json as string) || '[]'),
    }));
    return { ...cat, is_system: Boolean(cat.is_system), is_active: Boolean(cat.is_active), fields };
  });

  res.json({ categories: result });
});

app.post('/api/categories', requireAuth, (req: AuthedRequest, res) => {
  const { name, description, icon, rows_per_page, fields } = req.body as {
    name?: string;
    description?: string;
    icon?: string;
    rows_per_page?: number;
    fields?: Array<{
      label: string;
      field_type: string;
      is_required?: boolean;
      options?: string[];
      placeholder?: string;
    }>;
  };

  if (!name?.trim()) {
    res.status(400).json({ error: 'Nama kategori wajib diisi.' });
    return;
  }

  const slugBase = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const id = `cat_${crypto.randomUUID().slice(0, 8)}`;
  const slug = `${slugBase || 'kategori'}_${crypto.randomUUID().slice(0, 4)}`;
  const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM report_categories').get() as { m: number }).m;

  db.prepare(
    'INSERT INTO report_categories (id, slug, name, description, icon, is_system, rows_per_page, sort_order) VALUES (?, ?, ?, ?, ?, 0, ?, ?)'
  ).run(id, slug, name.trim(), description?.trim() || '', icon || 'layers', rows_per_page || 15, maxOrder + 1);

  if (Array.isArray(fields) && fields.length > 0) {
    const insertField = db.prepare(
      'INSERT INTO report_fields (id, category_id, field_key, label, field_type, is_required, options_json, placeholder, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    fields.forEach((f, idx) => {
      if (!f.label?.trim()) return;
      const fKey = f.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + (idx + 1);
      insertField.run(
        `fld_${crypto.randomUUID().slice(0, 8)}`,
        id,
        fKey,
        f.label.trim(),
        f.field_type || 'text',
        f.is_required ? 1 : 0,
        JSON.stringify(f.options || []),
        f.placeholder || '',
        idx + 1
      );
    });
  } else {
    // Default columns for new custom category
    db.prepare(
      'INSERT INTO report_fields (id, category_id, field_key, label, field_type, is_required, options_json, placeholder, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(`fld_${crypto.randomUUID().slice(0, 8)}`, id, 'nama_aktivitas', 'Nama / Objek Aktivitas', 'text', 1, '[]', 'Masukkan nama', 1);
    db.prepare(
      'INSERT INTO report_fields (id, category_id, field_key, label, field_type, is_required, options_json, placeholder, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(`fld_${crypto.randomUUID().slice(0, 8)}`, id, 'keterangan', 'Keterangan', 'textarea', 0, '[]', 'Catatan aktivitas', 2);
  }

  db.prepare('INSERT INTO targets (id, category_id, period_type, target_count, target_amount) VALUES (?, ?, ?, ?, ?)').run(
    `tgt_${crypto.randomUUID().slice(0, 8)}`,
    id,
    'daily',
    5,
    0
  );

  logActivity(req.user!.id, req.user!.name, 'CREATE_CATEGORY', 'report_categories', id, `Membuat kategori "${name.trim()}"`);
  res.status(201).json({ id, slug });
});

app.patch('/api/categories/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const { name, description, rows_per_page, is_active } = req.body as {
    name?: string;
    description?: string;
    rows_per_page?: number;
    is_active?: boolean;
  };
  const cat = db.prepare('SELECT * FROM report_categories WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, unknown> | undefined;
  if (!cat) {
    res.status(404).json({ error: 'Kategori tidak ditemukan.' });
    return;
  }

  db.prepare(
    `UPDATE report_categories
     SET name = ?, description = ?, rows_per_page = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name?.trim() || cat.name,
    description !== undefined ? description.trim() : cat.description,
    rows_per_page !== undefined ? Number(rows_per_page) : cat.rows_per_page,
    is_active !== undefined ? (is_active ? 1 : 0) : cat.is_active,
    id
  );

  logActivity(req.user!.id, req.user!.name, 'UPDATE_CATEGORY', 'report_categories', id, `Memperbarui kategori ${name || cat.name}`);
  res.json({ ok: true });
});

app.delete('/api/categories/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const cat = db.prepare('SELECT * FROM report_categories WHERE id = ? AND deleted_at IS NULL').get(id) as
    | { id: string; name: string; is_system: number }
    | undefined;
  if (!cat) {
    res.status(404).json({ error: 'Kategori tidak ditemukan.' });
    return;
  }
  if (cat.is_system) {
    res.status(400).json({ error: 'Kategori inti sistem (Pipeline, Collection, Akuisisi) tidak dapat dihapus.' });
    return;
  }
  db.prepare("UPDATE report_categories SET deleted_at = datetime('now') WHERE id = ?").run(id);
  logActivity(req.user!.id, req.user!.name, 'DELETE_CATEGORY', 'report_categories', id, `Menghapus kategori ${cat.name}`);
  res.json({ ok: true });
});

app.post('/api/categories/:id/fields', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const { label, field_type, is_required, options, placeholder, display_mode } = req.body as {
    label?: string;
    field_type?: string;
    is_required?: boolean;
    options?: string[];
    placeholder?: string;
    display_mode?: string;
  };
  if (!label?.trim()) {
    res.status(400).json({ error: 'Label kolom wajib diisi.' });
    return;
  }
  const allowedTypes = ['text', 'number', 'currency', 'date', 'time', 'dropdown', 'checkbox', 'textarea', 'status'];
  const cleanType = allowedTypes.includes(field_type || '') ? field_type! : 'text';
  const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM report_fields WHERE category_id = ?').get(id) as { m: number }).m;
  const fieldKey = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_' + crypto.randomUUID().slice(0, 4);
  const fieldId = `fld_${crypto.randomUUID().slice(0, 8)}`;

  db.prepare(
    'INSERT INTO report_fields (id, category_id, field_key, label, field_type, is_required, options_json, placeholder, display_mode, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    fieldId,
    id,
    fieldKey,
    label.trim(),
    cleanType,
    is_required ? 1 : 0,
    JSON.stringify(Array.isArray(options) ? options : []),
    placeholder || '',
    display_mode || 'default',
    maxOrder + 1
  );

  logActivity(req.user!.id, req.user!.name, 'ADD_FIELD', 'report_fields', fieldId, `Menambah kolom "${label.trim()}"`);
  res.status(201).json({ id: fieldId, field_key: fieldKey });
});

app.patch('/api/fields/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM report_fields WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Kolom tidak ditemukan.' });
    return;
  }
  const { label, field_type, is_required, options, placeholder, display_mode, sort_order } = req.body as {
    label?: string;
    field_type?: string;
    is_required?: boolean;
    options?: string[];
    placeholder?: string;
    display_mode?: string;
    sort_order?: number;
  };
  db.prepare(
    `UPDATE report_fields
     SET label = ?, field_type = ?, is_required = ?, options_json = ?, placeholder = ?, display_mode = ?, sort_order = ?
     WHERE id = ?`
  ).run(
    label?.trim() || existing.label,
    field_type || existing.field_type,
    is_required !== undefined ? (is_required ? 1 : 0) : existing.is_required,
    options !== undefined ? JSON.stringify(options) : existing.options_json,
    placeholder !== undefined ? placeholder : existing.placeholder,
    display_mode !== undefined ? display_mode : existing.display_mode,
    sort_order !== undefined ? sort_order : existing.sort_order,
    id
  );
  res.json({ ok: true });
});

app.post('/api/categories/:id/reorder-fields', requireAuth, (req, res) => {
  const { id } = req.params;
  const { orderedIds } = req.body as { orderedIds?: string[] };
  if (!Array.isArray(orderedIds)) {
    res.status(400).json({ error: 'orderedIds tidak valid.' });
    return;
  }
  const stmt = db.prepare('UPDATE report_fields SET sort_order = ? WHERE id = ? AND category_id = ?');
  const tx = db.transaction((ids: string[]) => {
    ids.forEach((fid, idx) => stmt.run(idx + 1, fid, id));
  });
  tx(orderedIds);
  res.json({ ok: true });
});

app.delete('/api/fields/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  db.prepare('UPDATE report_fields SET is_active = 0 WHERE id = ?').run(id);
  res.json({ ok: true });
});

// --- Report Entries (Pipeline, Collection, Akuisisi, Custom Categories) ---

app.get('/api/entries', requireAuth, (req: AuthedRequest, res) => {
  const { categoryId, slug, date, startDate, endDate, userId, teamId, search, status } = req.query as Record<string, string | undefined>;

  const where: string[] = ['e.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (categoryId) {
    where.push('e.category_id = ?');
    params.push(categoryId);
  }
  if (slug) {
    where.push('c.slug = ?');
    params.push(slug);
  }
  if (date) {
    where.push('e.entry_date = ?');
    params.push(date);
  }
  if (startDate && endDate) {
    where.push('e.entry_date BETWEEN ? AND ?');
    params.push(startDate, endDate);
  }
  if (userId) {
    where.push('e.user_id = ?');
    params.push(userId);
  }
  if (teamId) {
    where.push('e.team_id = ?');
    params.push(teamId);
  }
  if (status) {
    where.push('e.status_value = ?');
    params.push(status);
  }
  if (search?.trim()) {
    where.push('(lower(e.title) LIKE ? OR lower(u.name) LIKE ? OR EXISTS (SELECT 1 FROM report_entry_values v2 WHERE v2.entry_id = e.id AND lower(v2.value_text) LIKE ?))');
    const q = `%${search.trim().toLowerCase()}%`;
    params.push(q, q, q);
  }

  const rows = db
    .prepare(
      `SELECT e.*, c.slug as category_slug, c.name as category_name,
              u.name as user_name, t.name as team_name, r.status as report_status
       FROM report_entries e
       JOIN report_categories c ON c.id = e.category_id
       JOIN users u ON u.id = e.user_id
       LEFT JOIN teams t ON t.id = e.team_id
       JOIN reports r ON r.id = e.report_id
       WHERE ${where.join(' AND ')}
       ORDER BY e.entry_date DESC, e.created_at DESC
       LIMIT 500`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const valuesStmt = db.prepare('SELECT field_id, field_key, value_text FROM report_entry_values WHERE entry_id = ?');
  const attStmt = db.prepare('SELECT id, file_name, mime_type, data_url, created_at FROM attachments WHERE entry_id = ?');

  const entries = rows.map((row) => {
    const vals = valuesStmt.all(row.id) as Array<{ field_id: string; field_key: string; value_text: string }>;
    const values: Record<string, string> = {};
    for (const v of vals) {
      values[v.field_key] = v.value_text;
    }
    const attachments = attStmt.all(row.id);
    return { ...row, values, attachments };
  });

  res.json({ entries });
});

function saveEntryInternal(
  actor: { id: string; name: string; team_id: string | null },
  body: {
    client_uuid?: string;
    category_id: string;
    entry_date: string;
    values: Record<string, string>;
    attachment?: { file_name: string; mime_type: string; data_url: string } | null;
  }
) {
  const { client_uuid, category_id, entry_date, values, attachment } = body;

  if (client_uuid) {
    const dup = db.prepare('SELECT id FROM report_entries WHERE client_uuid = ? AND deleted_at IS NULL').get(client_uuid) as
      | { id: string }
      | undefined;
    if (dup) {
      return { id: dup.id, deduplicated: true };
    }
  }

  const fields = db
    .prepare('SELECT * FROM report_fields WHERE category_id = ? AND is_active = 1 ORDER BY sort_order ASC')
    .all(category_id) as Array<{ id: string; field_key: string; field_type: string; is_required: number; label: string }>;

  if (fields.length === 0) {
    throw new Error('Kategori tidak memiliki kolom aktif.');
  }

  for (const f of fields) {
    if (f.is_required && (!values[f.field_key] || !String(values[f.field_key]).trim())) {
      throw new Error(`Kolom "${f.label}" wajib diisi.`);
    }
  }

  const reportId = getOrCreateDailyReport(actor.id, actor.team_id, entry_date);
  const entryId = `ent_${crypto.randomUUID().slice(0, 10)}`;

  // Derive title, status_value, numeric_value for fast indexing & KPIs
  const titleKey = fields.find((f) => f.field_type === 'text' || f.field_key.includes('nama'))?.field_key || fields[0].field_key;
  const title = String(values[titleKey] || '').trim() || 'Aktivitas Harian';
  const statusField = fields.find((f) => f.field_type === 'status');
  const statusValue = statusField ? String(values[statusField.field_key] || '') : 'Tercatat';

  const primaryNumericField = fields.find((f) => f.field_type === 'currency' || f.field_type === 'number');
  const secondaryNumericField = fields.filter((f) => f.field_type === 'currency' || f.field_type === 'number')[1];
  const numericValue = primaryNumericField ? Number(String(values[primaryNumericField.field_key] || '0').replace(/[^0-9.-]/g, '')) || 0 : 0;
  const secondaryNumericValue = secondaryNumericField
    ? Number(String(values[secondaryNumericField.field_key] || '0').replace(/[^0-9.-]/g, '')) || 0
    : 0;

  const insertTx = db.transaction(() => {
    db.prepare(
      `INSERT INTO report_entries (id, client_uuid, report_id, category_id, user_id, team_id, entry_date, title, status_value, numeric_value, secondary_numeric_value)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(entryId, client_uuid || null, reportId, category_id, actor.id, actor.team_id, entry_date, title, statusValue, numericValue, secondaryNumericValue);

    const insVal = db.prepare(
      'INSERT INTO report_entry_values (id, entry_id, field_id, field_key, value_text) VALUES (?, ?, ?, ?, ?)'
    );
    for (const f of fields) {
      const val = values[f.field_key] !== undefined ? String(values[f.field_key]) : '';
      insVal.run(crypto.randomUUID(), entryId, f.id, f.field_key, val);
    }

    if (attachment && attachment.data_url && isValidImageDataUrl(attachment.data_url)) {
      db.prepare('INSERT INTO attachments (id, entry_id, user_id, file_name, mime_type, data_url) VALUES (?, ?, ?, ?, ?, ?)').run(
        `att_${crypto.randomUUID().slice(0, 8)}`,
        entryId,
        actor.id,
        attachment.file_name.slice(0, 120),
        attachment.mime_type,
        attachment.data_url
      );
    }

    db.prepare("UPDATE reports SET updated_at = datetime('now') WHERE id = ?").run(reportId);
    logActivity(actor.id, actor.name, 'CREATE_ENTRY', 'report_entries', entryId, `Mencatat "${title}"`);
  });

  insertTx();
  return { id: entryId, reportId, deduplicated: false };
}

app.post('/api/entries', requireAuth, (req: AuthedRequest, res) => {
  try {
    const { client_uuid, category_id, entry_date, values, attachment } = req.body as {
      client_uuid?: string;
      category_id?: string;
      entry_date?: string;
      values?: Record<string, string>;
      attachment?: { file_name: string; mime_type: string; data_url: string } | null;
    };
    if (!category_id || !entry_date || !/^\d{4}-\d{2}-\d{2}$/.test(entry_date) || !values) {
      res.status(400).json({ error: 'Data entri tidak lengkap.' });
      return;
    }
    const result = saveEntryInternal(req.user!, { client_uuid, category_id, entry_date, values, attachment });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan data.' });
  }
});

app.patch('/api/entries/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const entry = db.prepare('SELECT * FROM report_entries WHERE id = ? AND deleted_at IS NULL').get(id) as
    | { id: string; user_id: string; category_id: string; report_id: string; entry_date: string }
    | undefined;
  if (!entry) {
    res.status(404).json({ error: 'Data aktivitas tidak ditemukan.' });
    return;
  }

  const { values, entry_date } = req.body as { values?: Record<string, string>; entry_date?: string };
  if (!values) {
    res.status(400).json({ error: 'Nilai kolom wajib disertakan.' });
    return;
  }

  const fields = db
    .prepare('SELECT * FROM report_fields WHERE category_id = ? AND is_active = 1 ORDER BY sort_order ASC')
    .all(entry.category_id) as Array<{ id: string; field_key: string; field_type: string }>;

  const titleKey = fields.find((f) => f.field_type === 'text' || f.field_key.includes('nama'))?.field_key || fields[0]?.field_key;
  const title = titleKey ? String(values[titleKey] || '').trim() || 'Aktivitas Harian' : 'Aktivitas Harian';
  const statusField = fields.find((f) => f.field_type === 'status');
  const statusValue = statusField ? String(values[statusField.field_key] || '') : 'Tercatat';

  const primaryNumericField = fields.find((f) => f.field_type === 'currency' || f.field_type === 'number');
  const secondaryNumericField = fields.filter((f) => f.field_type === 'currency' || f.field_type === 'number')[1];
  const numericValue = primaryNumericField ? Number(String(values[primaryNumericField.field_key] || '0').replace(/[^0-9.-]/g, '')) || 0 : 0;
  const secondaryNumericValue = secondaryNumericField
    ? Number(String(values[secondaryNumericField.field_key] || '0').replace(/[^0-9.-]/g, '')) || 0
    : 0;

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE report_entries
       SET title = ?, status_value = ?, numeric_value = ?, secondary_numeric_value = ?, entry_date = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(title, statusValue, numericValue, secondaryNumericValue, entry_date || entry.entry_date, id);

    const upsert = db.prepare(
      `INSERT INTO report_entry_values (id, entry_id, field_id, field_key, value_text, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(entry_id, field_id) DO UPDATE SET value_text = excluded.value_text, updated_at = datetime('now')`
    );
    for (const f of fields) {
      if (values[f.field_key] !== undefined) {
        upsert.run(crypto.randomUUID(), id, f.id, f.field_key, String(values[f.field_key]));
      }
    }
    logActivity(req.user!.id, req.user!.name, 'UPDATE_ENTRY', 'report_entries', id, `Mengubah "${title}"`);
  });

  tx();
  res.json({ ok: true });
});

app.delete('/api/entries/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const entry = db.prepare('SELECT id, user_id, title FROM report_entries WHERE id = ? AND deleted_at IS NULL').get(id) as
    | { id: string; user_id: string; title: string }
    | undefined;
  if (!entry) {
    res.status(404).json({ error: 'Data tidak ditemukan.' });
    return;
  }
  db.prepare("UPDATE report_entries SET deleted_at = datetime('now') WHERE id = ?").run(id);
  logActivity(req.user!.id, req.user!.name, 'DELETE_ENTRY', 'report_entries', id, `Menghapus "${entry.title}"`);
  res.json({ ok: true });
});

// --- Offline Sync Batch Route ---

app.post('/api/sync/batch', requireAuth, (req: AuthedRequest, res) => {
  const { items } = req.body as {
    items?: Array<{
      client_uuid: string;
      category_id: string;
      entry_date: string;
      values: Record<string, string>;
      attachment?: { file_name: string; mime_type: string; data_url: string } | null;
    }>;
  };
  if (!Array.isArray(items)) {
    res.status(400).json({ error: 'Format sinkronisasi tidak valid.' });
    return;
  }

  const results: Array<{ client_uuid: string; status: 'synced' | 'deduplicated' | 'error'; id?: string; error?: string }> = [];
  for (const item of items) {
    try {
      const saved = saveEntryInternal(req.user!, item);
      const status = saved.deduplicated ? 'deduplicated' : 'synced';
      db.prepare('INSERT INTO sync_logs (id, user_id, client_uuid, status, detail) VALUES (?, ?, ?, ?, ?)').run(
        crypto.randomUUID(),
        req.user!.id,
        item.client_uuid,
        status,
        `Entri ${saved.id}`
      );
      results.push({ client_uuid: item.client_uuid, status, id: saved.id });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi';
      db.prepare('INSERT INTO sync_logs (id, user_id, client_uuid, status, detail) VALUES (?, ?, ?, ?, ?)').run(
        crypto.randomUUID(),
        req.user!.id,
        item.client_uuid,
        'error',
        msg
      );
      results.push({ client_uuid: item.client_uuid, status: 'error', error: msg });
    }
  }

  res.json({ results });
});

// --- Daily Reports & Approval Workflow ---

app.get('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const { status, startDate, endDate, userId, teamId } = req.query as Record<string, string | undefined>;

  const where: string[] = ['r.deleted_at IS NULL'];
  const params: unknown[] = [];

  if (status) {
    where.push('r.status = ?');
    params.push(status);
  }
  if (startDate && endDate) {
    where.push('r.report_date BETWEEN ? AND ?');
    params.push(startDate, endDate);
  }
  if (userId) {
    where.push('r.user_id = ?');
    params.push(userId);
  }
  if (teamId) {
    where.push('r.team_id = ?');
    params.push(teamId);
  }

  const reports = db
    .prepare(
      `SELECT r.*, u.name as user_name, u.position as user_position, t.name as team_name,
              (SELECT COUNT(*) FROM report_entries e WHERE e.report_id = r.id AND e.deleted_at IS NULL) as entry_count,
              (SELECT COALESCE(SUM(e.numeric_value), 0) FROM report_entries e JOIN report_categories c ON c.id = e.category_id WHERE e.report_id = r.id AND c.slug = 'pipeline' AND e.deleted_at IS NULL) as pipeline_total,
              (SELECT COALESCE(SUM(e.numeric_value), 0) FROM report_entries e JOIN report_categories c ON c.id = e.category_id WHERE e.report_id = r.id AND c.slug = 'collection' AND e.deleted_at IS NULL) as collection_total,
              (SELECT COALESCE(SUM(e.numeric_value), 0) FROM report_entries e JOIN report_categories c ON c.id = e.category_id WHERE e.report_id = r.id AND c.slug = 'akuisisi' AND e.deleted_at IS NULL) as akuisisi_total
       FROM reports r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN teams t ON t.id = r.team_id
       WHERE ${where.join(' AND ')}
       ORDER BY r.report_date DESC, r.updated_at DESC
       LIMIT 100`
    )
    .all(...params);

  res.json({ reports });
});

app.get('/api/reports/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const report = db
    .prepare(
      `SELECT r.*, u.name as user_name, u.position as user_position, t.name as team_name
       FROM reports r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN teams t ON t.id = r.team_id
       WHERE r.id = ? AND r.deleted_at IS NULL`
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!report) {
    res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    return;
  }

  const approvals = db.prepare('SELECT * FROM approvals WHERE report_id = ? ORDER BY created_at DESC').all(id);
  res.json({ report, approvals });
});

app.post('/api/reports/:id/status', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const { to_status, note } = req.body as { to_status?: string; note?: string };
  const user = req.user!;

  const report = db.prepare('SELECT * FROM reports WHERE id = ? AND deleted_at IS NULL').get(id) as
    | { id: string; user_id: string; team_id: string | null; status: string; report_date: string }
    | undefined;

  if (!report) {
    res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    return;
  }

  const allowedStatuses = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Revision Required'];
  if (!to_status || !allowedStatuses.includes(to_status)) {
    res.status(400).json({ error: 'Status laporan tidak valid.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE reports
     SET status = ?,
         submitted_at = CASE WHEN ? = 'Submitted' THEN ? ELSE submitted_at END,
         reviewed_at = CASE WHEN ? IN ('Under Review','Revision Required') THEN ? ELSE reviewed_at END,
         approved_at = CASE WHEN ? = 'Approved' THEN ? ELSE approved_at END,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(to_status, to_status, now, to_status, now, to_status, now, id);

  db.prepare(
    'INSERT INTO approvals (id, report_id, actor_id, actor_name, from_status, to_status, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), id, user.id, user.name, report.status, to_status, note?.trim() || '');

  // Notify report owner on review/approval/revision
  if (report.user_id !== user.id) {
    const statusLabel =
      to_status === 'Approved'
        ? 'Disetujui'
        : to_status === 'Revision Required'
        ? 'Perlu Revisi'
        : 'Sedang Diperiksa';
    db.prepare(
      'INSERT INTO notifications (id, user_id, title, message, type, related_report_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      report.user_id,
      `Laporan ${report.report_date}: ${statusLabel}`,
      note?.trim() || `Status laporan diubah menjadi ${statusLabel} oleh ${user.name}.`,
      to_status === 'Approved' ? 'success' : to_status === 'Revision Required' ? 'warning' : 'info',
      id
    );
  }

  logActivity(user.id, user.name, 'REPORT_STATUS', 'reports', id, `${report.status} -> ${to_status}`);
  res.json({ ok: true, status: to_status });
});

app.post('/api/reports/ensure-and-submit', requireAuth, (req: AuthedRequest, res) => {
  const { report_date, summary_note } = req.body as { report_date?: string; summary_note?: string };
  const dateStr = report_date && /^\d{4}-\d{2}-\d{2}$/.test(report_date) ? report_date : new Date().toISOString().slice(0, 10);
  const reportId = getOrCreateDailyReport(req.user!.id, req.user!.team_id, dateStr);
  const current = db.prepare('SELECT status FROM reports WHERE id = ?').get(reportId) as { status: string };

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE reports SET status = 'Submitted', summary_note = COALESCE(?, summary_note), submitted_at = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(summary_note || '', now, reportId);

  db.prepare(
    'INSERT INTO approvals (id, report_id, actor_id, actor_name, from_status, to_status, note) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(crypto.randomUUID(), reportId, req.user!.id, req.user!.name, current.status, 'Submitted', summary_note || 'Laporan harian dikirim');

  res.json({ ok: true, id: reportId });
});

// --- Targets, Products, Teams, Users ---

app.get('/api/targets', requireAuth, (_req, res) => {
  const targets = db
    .prepare(
      `SELECT t.*, c.name as category_name, c.slug as category_slug
       FROM targets t
       JOIN report_categories c ON c.id = t.category_id
       WHERE c.deleted_at IS NULL
       ORDER BY c.sort_order ASC`
    )
    .all();
  res.json({ targets });
});

app.post('/api/targets', requireAuth, (req: AuthedRequest, res) => {
  const { category_id, target_count, target_amount } = req.body as {
    category_id?: string;
    target_count?: number;
    target_amount?: number;
  };
  if (!category_id) {
    res.status(400).json({ error: 'Kategori wajib dipilih.' });
    return;
  }
  const existing = db.prepare("SELECT id FROM targets WHERE category_id = ? AND period_type = 'daily' AND team_id IS NULL").get(category_id) as
    | { id: string }
    | undefined;
  if (existing) {
    db.prepare("UPDATE targets SET target_count = ?, target_amount = ?, updated_at = datetime('now') WHERE id = ?").run(
      Number(target_count) || 0,
      Number(target_amount) || 0,
      existing.id
    );
  } else {
    db.prepare('INSERT INTO targets (id, category_id, period_type, target_count, target_amount) VALUES (?, ?, ?, ?, ?)').run(
      `tgt_${crypto.randomUUID().slice(0, 8)}`,
      category_id,
      'daily',
      Number(target_count) || 0,
      Number(target_amount) || 0
    );
  }
  logActivity(req.user!.id, req.user!.name, 'UPDATE_TARGET', 'targets', category_id, `Target count=${target_count}`);
  res.json({ ok: true });
});

app.get('/api/products', requireAuth, (_req, res) => {
  const products = db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY name ASC').all();
  res.json({ products });
});

app.post('/api/products', requireAuth, (req, res) => {
  const { code, name, category } = req.body as { code?: string; name?: string; category?: string };
  if (!code?.trim() || !name?.trim()) {
    res.status(400).json({ error: 'Kode dan nama produk wajib diisi.' });
    return;
  }
  const id = `prod_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT INTO products (id, code, name, category) VALUES (?, ?, ?, ?)').run(id, code.trim().toUpperCase(), name.trim(), category || 'Pembiayaan');
  res.status(201).json({ id });
});

app.get('/api/teams', requireAuth, (_req, res) => {
  const teams = db
    .prepare(
      `SELECT t.*, (SELECT COUNT(*) FROM users u WHERE u.team_id = t.id AND u.deleted_at IS NULL) as member_count
       FROM teams t WHERE t.deleted_at IS NULL ORDER BY t.name ASC`
    )
    .all();
  res.json({ teams });
});

app.post('/api/teams', requireAuth, (req: AuthedRequest, res) => {
  const { name, region, leader_name } = req.body as { name?: string; region?: string; leader_name?: string };
  if (!name?.trim()) {
    res.status(400).json({ error: 'Nama tim wajib diisi.' });
    return;
  }
  const id = `team_${crypto.randomUUID().slice(0, 8)}`;
  db.prepare('INSERT INTO teams (id, name, region, leader_name) VALUES (?, ?, ?, ?)').run(
    id,
    name.trim(),
    region?.trim() || 'Kantor Pusat',
    leader_name?.trim() || ''
  );
  logActivity(req.user!.id, req.user!.name, 'CREATE_TEAM', 'teams', id, `Membuat tim "${name.trim()}"`);
  res.status(201).json({ id });
});

app.delete('/api/teams/:id', requireAuth, (req, res) => {
  db.prepare("UPDATE teams SET deleted_at = datetime('now') WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/users', requireAuth, (_req: AuthedRequest, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.username, u.role_id, u.team_id, u.phone, u.position, u.is_active,
              CASE WHEN u.password_hash IS NOT NULL THEN 1 ELSE 0 END as has_password,
              'user' as role, COALESCE(r.label, 'Pengguna') as role_label, t.name as team_name
       FROM users u
       LEFT JOIN roles r ON r.id = u.role_id
       LEFT JOIN teams t ON t.id = u.team_id
       WHERE u.deleted_at IS NULL
       ORDER BY u.created_at DESC`
    )
    .all();
  res.json({ users });
});

app.post('/api/users', requireAuth, (req: AuthedRequest, res) => {
  const { name, email, username, password, team_id, phone, position } = req.body as {
    name?: string;
    email?: string;
    username?: string;
    password?: string;
    team_id?: string | null;
    phone?: string;
    position?: string;
  };

  if (!name?.trim() || !email?.trim() || !password) {
    res.status(400).json({ error: 'Nama, email, dan kata sandi wajib diisi.' });
    return;
  }

  const passwordError = validatePasswordStrength(password);
  if (passwordError) {
    res.status(400).json({ error: passwordError });
    return;
  }

  const id = `usr_${crypto.randomUUID().slice(0, 8)}`;
  const cleanEmail = email.trim().toLowerCase();
  const cleanUsername = (username?.trim() || cleanEmail.split('@')[0]).toLowerCase();

  try {
    db.prepare(
      `INSERT INTO users (id, name, email, username, password_hash, role_id, team_id, phone, position, is_active)
       VALUES (?, ?, ?, ?, ?, 'role_user', ?, ?, ?, 1)`
    ).run(id, name.trim(), cleanEmail, cleanUsername, hashPassword(password), team_id || null, phone || '', position || 'Pengguna');

    logActivity(req.user!.id, req.user!.name, 'CREATE_USER', 'users', id, `Menambah pengguna ${name.trim()}`);
    res.status(201).json({ id });
  } catch {
    res.status(400).json({ error: 'Email atau username sudah terdaftar.' });
  }
});

app.patch('/api/users/:id', requireAuth, (req: AuthedRequest, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const { name, team_id, phone, position, is_active, password } = req.body as {
    name?: string;
    team_id?: string | null;
    phone?: string;
    position?: string;
    is_active?: boolean;
    password?: string;
  };
  if (password) {
    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      res.status(400).json({ error: passwordError });
      return;
    }
  }
  const newHash = password ? hashPassword(password) : (existing.password_hash as string | null);

  db.prepare(
    `UPDATE users
     SET name = ?, role_id = 'role_user', team_id = ?, phone = ?, position = ?, is_active = ?, password_hash = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name?.trim() || existing.name,
    team_id !== undefined ? team_id : existing.team_id,
    phone !== undefined ? phone : existing.phone,
    position !== undefined ? position : existing.position,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    newHash,
    id
  );
  logActivity(req.user!.id, req.user!.name, 'UPDATE_USER', 'users', id, `Memperbarui profil ${name || existing.name}`);
  res.json({ ok: true });
});

app.delete('/api/users/:id', requireAuth, (req: AuthedRequest, res) => {
  if (req.params.id === req.user!.id) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }
  db.prepare("UPDATE users SET deleted_at = datetime('now') WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// --- Notifications, Activity Logs, Settings ---

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const list = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user!.id);
  res.json({ notifications: list });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

app.get('/api/activity-logs', requireAuth, (_req, res) => {
  const logs = db.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 50').all();
  res.json({ logs });
});

app.get('/api/settings', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as Array<{ key: string; value: string }>;
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

app.patch('/api/settings', requireAuth, (req: AuthedRequest, res) => {
  const updates = req.body as Record<string, string>;
  const allowedKeys = ['company_name', 'branch_name', 'col_column_mode', 'book_orientation'];
  const upsert = db.prepare(
    "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')"
  );
  for (const k of allowedKeys) {
    if (typeof updates[k] === 'string') {
      upsert.run(k, updates[k].slice(0, 120));
    }
  }
  logActivity(req.user!.id, req.user!.name, 'UPDATE_SETTINGS', 'app_settings', 'global', 'Memperbarui pengaturan aplikasi');
  res.json({ ok: true });
});

// --- Vite Middleware / Static Production Serving ---

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Daily Performance Report running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
