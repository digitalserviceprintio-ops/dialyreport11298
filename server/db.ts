import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'dpr_md2r.sqlite');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      description TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      region TEXT NOT NULL DEFAULT 'Kantor Pusat',
      leader_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role_id TEXT NOT NULL REFERENCES roles(id),
      team_id TEXT REFERENCES teams(id),
      phone TEXT DEFAULT '',
      position TEXT DEFAULT 'Petugas Lapangan',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Pembiayaan',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS report_categories (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'layers',
      is_system INTEGER NOT NULL DEFAULT 0,
      rows_per_page INTEGER NOT NULL DEFAULT 15,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS report_fields (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES report_categories(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      label TEXT NOT NULL,
      field_type TEXT NOT NULL CHECK (field_type IN ('text','number','currency','date','time','dropdown','checkbox','textarea','status')),
      is_required INTEGER NOT NULL DEFAULT 0,
      options_json TEXT NOT NULL DEFAULT '[]',
      placeholder TEXT NOT NULL DEFAULT '',
      display_mode TEXT NOT NULL DEFAULT 'default',
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(category_id, field_key)
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      team_id TEXT REFERENCES teams(id),
      report_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Submitted','Under Review','Approved','Revision Required')),
      summary_note TEXT DEFAULT '',
      submitted_at TEXT,
      reviewed_at TEXT,
      approved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT,
      UNIQUE(user_id, report_date)
    );

    CREATE TABLE IF NOT EXISTS report_entries (
      id TEXT PRIMARY KEY,
      client_uuid TEXT UNIQUE,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      category_id TEXT NOT NULL REFERENCES report_categories(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      team_id TEXT REFERENCES teams(id),
      entry_date TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      status_value TEXT NOT NULL DEFAULT '',
      numeric_value REAL NOT NULL DEFAULT 0,
      secondary_numeric_value REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS report_entry_values (
      id TEXT PRIMARY KEY,
      entry_id TEXT NOT NULL REFERENCES report_entries(id) ON DELETE CASCADE,
      field_id TEXT NOT NULL REFERENCES report_fields(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      value_text TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(entry_id, field_id)
    );

    CREATE TABLE IF NOT EXISTS targets (
      id TEXT PRIMARY KEY,
      category_id TEXT NOT NULL REFERENCES report_categories(id) ON DELETE CASCADE,
      team_id TEXT REFERENCES teams(id),
      user_id TEXT REFERENCES users(id),
      period_type TEXT NOT NULL DEFAULT 'daily' CHECK (period_type IN ('daily','weekly','monthly')),
      target_count INTEGER NOT NULL DEFAULT 10,
      target_amount REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      actor_id TEXT NOT NULL REFERENCES users(id),
      actor_name TEXT NOT NULL,
      from_status TEXT NOT NULL,
      to_status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      entry_id TEXT NOT NULL REFERENCES report_entries(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      data_url TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      related_report_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id),
      user_name TEXT NOT NULL DEFAULT 'Sistem',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      client_uuid TEXT NOT NULL,
      status TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      synced_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const colNames = new Set(userCols.map((c) => c.name));
  if (!colNames.has('firebase_uid')) {
    db.exec('ALTER TABLE users ADD COLUMN firebase_uid TEXT');
  }
  if (!colNames.has('email_verified')) {
    db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid) WHERE firebase_uid IS NOT NULL');

  seedInitialData();
}

function seedInitialData() {
  db.prepare(
    'INSERT OR IGNORE INTO roles (id, name, label, description) VALUES (?, ?, ?, ?)'
  ).run('role_user', 'user', 'Pengguna', 'Akses penuh pencatatan aktivitas, rekap, template, dan pengelolaan sistem');
  db.prepare("UPDATE users SET role_id = 'role_user' WHERE role_id != 'role_user'").run();
  db.prepare("UPDATE app_settings SET value = 'Daily Performance Report' WHERE key = 'company_name' AND (value LIKE '%Micro Data 2R%' OR value LIKE '%MD2R%')").run();
  db.prepare("UPDATE products SET name = 'Tabungan Bisnis' WHERE id = 'prod_tab_bisnis' AND name LIKE '%MD2R%'").run();
  db.prepare("UPDATE users SET email = REPLACE(email, '@md2r.local', '@dpr.local') WHERE email LIKE '%@md2r.local'").run();

  const teamCount = (db.prepare('SELECT COUNT(*) as c FROM teams').get() as { c: number }).c;
  if (teamCount === 0) {
    const insertTeam = db.prepare('INSERT INTO teams (id, name, region, leader_name) VALUES (?, ?, ?, ?)');
    insertTeam.run('team_alpha', 'Tim Pit Stop Alpha', 'Cabang Utama Jakarta', 'Budi Santoso');
    insertTeam.run('team_bravo', 'Tim Apex Bravo', 'Cabang Bandung Raya', 'Siti Aminah');
    insertTeam.run('team_charlie', 'Tim Velocity Charlie', 'Cabang Surabaya Barat', 'Hendra Wijaya');
  }

  const prodCount = (db.prepare('SELECT COUNT(*) as c FROM products').get() as { c: number }).c;
  if (prodCount === 0) {
    const insertProd = db.prepare('INSERT INTO products (id, code, name, category) VALUES (?, ?, ?, ?)');
    insertProd.run('prod_kur_mikro', 'KUR-M', 'KUR Mikro', 'Pembiayaan');
    insertProd.run('prod_kur_kecil', 'KUR-K', 'KUR Kecil', 'Pembiayaan');
    insertProd.run('prod_kum', 'KUM', 'Kredit Usaha Mikro (KUM)', 'Pembiayaan');
    insertProd.run('prod_ksm', 'KSM', 'Kredit Serbaguna Mikro', 'Pembiayaan');
    insertProd.run('prod_tab_bisnis', 'TAB-B', 'Tabungan Bisnis', 'Simpanan');
    insertProd.run('prod_qris', 'QRIS', 'Merchant QRIS & Agen', 'Digital');
  }

  const catCount = (db.prepare('SELECT COUNT(*) as c FROM report_categories').get() as { c: number }).c;
  if (catCount === 0) {
    const insertCat = db.prepare(
      'INSERT INTO report_categories (id, slug, name, description, icon, is_system, rows_per_page, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertCat.run(
      'cat_pipeline',
      'pipeline',
      'Pipeline Data Lead Kum Kur',
      'Pencatatan calon nasabah dan peluang pembiayaan KUM / KUR harian.',
      'trending-up',
      1,
      15,
      1
    );
    insertCat.run(
      'cat_collection',
      'collection',
      'Collection / Penagihan',
      'Aktivitas kunjungan dan hasil penagihan nasabah harian.',
      'wallet',
      1,
      15,
      2
    );
    insertCat.run(
      'cat_akuisisi',
      'akuisisi',
      'Akuisisi',
      'Pencatatan hasil akuisisi nasabah baru, produk simpanan, dan layanan.',
      'award',
      1,
      15,
      3
    );

    const insertField = db.prepare(
      'INSERT INTO report_fields (id, category_id, field_key, label, field_type, is_required, options_json, placeholder, display_mode, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    // Pipeline fields (Standard: No, Nama, Produk, Limit, Keterangan + Status Prospek)
    insertField.run('fld_pip_nama', 'cat_pipeline', 'nama_nasabah', 'Nama Calon Nasabah', 'text', 1, '[]', 'Nama lengkap / usaha', 'default', 1);
    insertField.run(
      'fld_pip_produk',
      'cat_pipeline',
      'produk',
      'Produk',
      'dropdown',
      1,
      JSON.stringify(['KUR Mikro', 'KUR Kecil', 'Kredit Usaha Mikro (KUM)', 'Kredit Serbaguna Mikro']),
      'Pilih produk',
      'default',
      2
    );
    insertField.run('fld_pip_limit', 'cat_pipeline', 'limit_nominal', 'Limit (Rp)', 'currency', 1, '[]', '50000000', 'default', 3);
    insertField.run(
      'fld_pip_status',
      'cat_pipeline',
      'status_prospek',
      'Status Prospek',
      'status',
      1,
      JSON.stringify(['Lead Baru', 'Follow Up', 'Prospek', 'Pengajuan', 'Berhasil', 'Tidak Lanjut']),
      'Pilih status',
      'default',
      4
    );
    insertField.run('fld_pip_ket', 'cat_pipeline', 'keterangan', 'Keterangan', 'textarea', 0, '[]', 'Catatan survei / tindak lanjut', 'default', 5);

    // Collection fields (Standard: No, Nama, Col, Keterangan + Tagihan, Pembayaran, Status)
    insertField.run('fld_col_nama', 'cat_collection', 'nama_nasabah', 'Nama Nasabah', 'text', 1, '[]', 'Nama debitur', 'default', 1);
    insertField.run('fld_col_nilai', 'cat_collection', 'col_value', 'Col (Hasil / Kode)', 'currency', 1, '[]', 'Nominal terbayar / kode', 'nominal', 2);
    insertField.run('fld_col_tagihan', 'cat_collection', 'nominal_tagihan', 'Nominal Tagihan (Rp)', 'currency', 0, '[]', '0', 'default', 3);
    insertField.run(
      'fld_col_status',
      'cat_collection',
      'status_pembayaran',
      'Status Pembayaran',
      'status',
      1,
      JSON.stringify(['Berhasil ditagih', 'Janji bayar', 'Belum bayar', 'Tidak bertemu', 'Perlu kunjungan ulang']),
      'Pilih status',
      'default',
      4
    );
    insertField.run('fld_col_ket', 'cat_collection', 'keterangan', 'Keterangan', 'textarea', 0, '[]', 'Hasil kunjungan & tindak lanjut', 'default', 5);

    // Akuisisi fields (Standard: No, Nama Akuisisi, Jumlah, Keterangan)
    insertField.run(
      'fld_aku_nama',
      'cat_akuisisi',
      'nama_akuisisi',
      'Nama Akuisisi',
      'dropdown',
      1,
      JSON.stringify(['Rekening Tabungan Bisnis', 'Merchant QRIS', 'Pencairan KUR Mikro', 'Pencairan KUM', 'Aktivasi Mobile Banking', 'Agen Laku Pandai']),
      'Pilih jenis akuisisi',
      'default',
      1
    );
    insertField.run('fld_aku_jumlah', 'cat_akuisisi', 'jumlah', 'Jumlah', 'number', 1, '[]', '1', 'default', 2);
    insertField.run('fld_aku_ket', 'cat_akuisisi', 'keterangan', 'Keterangan', 'textarea', 0, '[]', 'Lokasi / rincian kegiatan', 'default', 3);

    // Default daily targets
    const insertTarget = db.prepare(
      'INSERT INTO targets (id, category_id, team_id, user_id, period_type, target_count, target_amount) VALUES (?, ?, NULL, NULL, ?, ?, ?)'
    );
    insertTarget.run('tgt_pipeline', 'cat_pipeline', 'daily', 10, 250000000);
    insertTarget.run('tgt_collection', 'cat_collection', 'daily', 15, 45000000);
    insertTarget.run('tgt_akuisisi', 'cat_akuisisi', 'daily', 5, 0);
  }

  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM app_settings').get() as { c: number }).c;
  if (settingsCount === 0) {
    const insertSetting = db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)');
    insertSetting.run('company_name', 'Daily Performance Report');
    insertSetting.run('branch_name', 'Operasional Regional Indonesia');
    insertSetting.run('col_column_mode', 'nominal');
    insertSetting.run('book_orientation', 'landscape');
  }

  // Seed non-login operational team members & historical sample entries so Dashboard & Recaps are immediately populated
  const sampleUsersCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (sampleUsersCount === 0) {
    const insertUser = db.prepare(
      'INSERT INTO users (id, name, email, username, password_hash, role_id, team_id, phone, position, is_active) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, 1)'
    );
    insertUser.run('usr_sup_budi', 'Budi Santoso', 'budi.santoso@dpr.local', 'budi.santoso', 'role_user', 'team_alpha', '0812-3300-1101', 'Koordinator Tim Alpha');
    insertUser.run('usr_staff_rani', 'Rani Kusuma', 'rani.kusuma@dpr.local', 'rani.kusuma', 'role_user', 'team_alpha', '0812-3300-1102', 'Account Officer KUM');
    insertUser.run('usr_staff_dimas', 'Dimas Pratama', 'dimas.pratama@dpr.local', 'dimas.pratama', 'role_user', 'team_alpha', '0812-3300-1103', 'Field Collector');
    insertUser.run('usr_staff_sari', 'Sari Rahmawati', 'sari.rahmawati@dpr.local', 'sari.rahmawati', 'role_user', 'team_bravo', '0812-3300-2201', 'Marketing Akuisisi');
    insertUser.run('usr_viewer_andi', 'Andi Nugroho', 'andi.nugroho@dpr.local', 'andi.nugroho', 'role_user', 'team_charlie', '0812-3300-3301', 'Analis Kinerja');

    seedSampleReportsAndEntries();
  }
}

function formatDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function seedSampleReportsAndEntries() {
  const today = formatDateOffset(0);
  const yesterday = formatDateOffset(-1);
  const twoDaysAgo = formatDateOffset(-2);
  const threeDaysAgo = formatDateOffset(-3);
  const fourDaysAgo = formatDateOffset(-4);

  const insertReport = db.prepare(
    'INSERT INTO reports (id, user_id, team_id, report_date, status, summary_note, submitted_at, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );

  insertReport.run('rep_rani_today', 'usr_staff_rani', 'team_alpha', today, 'Submitted', 'Kunjungan sentra UMKM Pasar Baru & tindak lanjut berkas KUR.', `${today}T15:40:00Z`, null);
  insertReport.run('rep_dimas_today', 'usr_staff_dimas', 'team_alpha', today, 'Draft', 'Penagihan rute Barat dan konfirmasi janji bayar.', null, null);
  insertReport.run('rep_sari_today', 'usr_staff_sari', 'team_bravo', today, 'Under Review', 'Akuisisi QRIS pedagang kuliner & pembukaan tabungan bisnis.', `${today}T16:10:00Z`, null);
  insertReport.run('rep_rani_yest', 'usr_staff_rani', 'team_alpha', yesterday, 'Approved', 'Seluruh target prospek tercapai dan dokumen lengkap.', `${yesterday}T16:30:00Z`, `${yesterday}T17:15:00Z`);
  insertReport.run('rep_dimas_yest', 'usr_staff_dimas', 'team_alpha', yesterday, 'Revision Required', 'Mohon lengkapi catatan tindak lanjut pada debitur janji bayar.', `${yesterday}T16:45:00Z`, null);
  insertReport.run('rep_sari_d2', 'usr_staff_sari', 'team_bravo', twoDaysAgo, 'Approved', 'Rekap akuisisi dan follow up KUM berjalan lancar.', `${twoDaysAgo}T17:00:00Z`, `${twoDaysAgo}T18:00:00Z`);
  insertReport.run('rep_rani_d3', 'usr_staff_rani', 'team_alpha', threeDaysAgo, 'Approved', 'Realisasi KUR Mikro area Timur.', `${threeDaysAgo}T16:20:00Z`, `${threeDaysAgo}T17:30:00Z`);
  insertReport.run('rep_dimas_d4', 'usr_staff_dimas', 'team_alpha', fourDaysAgo, 'Approved', 'Penagihan rutin awal minggu.', `${fourDaysAgo}T16:50:00Z`, `${fourDaysAgo}T17:45:00Z`);

  const insertEntry = db.prepare(
    'INSERT INTO report_entries (id, client_uuid, report_id, category_id, user_id, team_id, entry_date, title, status_value, numeric_value, secondary_numeric_value) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertVal = db.prepare(
    'INSERT INTO report_entry_values (id, entry_id, field_id, field_key, value_text) VALUES (?, ?, ?, ?, ?)'
  );

  const addPipeline = (id: string, reportId: string, userId: string, teamId: string, date: string, nama: string, produk: string, limit: number, status: string, ket: string) => {
    insertEntry.run(id, `seed_${id}`, reportId, 'cat_pipeline', userId, teamId, date, nama, status, limit, 0);
    insertVal.run(crypto.randomUUID(), id, 'fld_pip_nama', 'nama_nasabah', nama);
    insertVal.run(crypto.randomUUID(), id, 'fld_pip_produk', 'produk', produk);
    insertVal.run(crypto.randomUUID(), id, 'fld_pip_limit', 'limit_nominal', String(limit));
    insertVal.run(crypto.randomUUID(), id, 'fld_pip_status', 'status_prospek', status);
    insertVal.run(crypto.randomUUID(), id, 'fld_pip_ket', 'keterangan', ket);
  };

  const addCollection = (id: string, reportId: string, userId: string, teamId: string, date: string, nama: string, colVal: number, tagihan: number, status: string, ket: string) => {
    insertEntry.run(id, `seed_${id}`, reportId, 'cat_collection', userId, teamId, date, nama, status, colVal, tagihan);
    insertVal.run(crypto.randomUUID(), id, 'fld_col_nama', 'nama_nasabah', nama);
    insertVal.run(crypto.randomUUID(), id, 'fld_col_nilai', 'col_value', String(colVal));
    insertVal.run(crypto.randomUUID(), id, 'fld_col_tagihan', 'nominal_tagihan', String(tagihan));
    insertVal.run(crypto.randomUUID(), id, 'fld_col_status', 'status_pembayaran', status);
    insertVal.run(crypto.randomUUID(), id, 'fld_col_ket', 'keterangan', ket);
  };

  const addAkuisisi = (id: string, reportId: string, userId: string, teamId: string, date: string, nama: string, jumlah: number, ket: string) => {
    insertEntry.run(id, `seed_${id}`, reportId, 'cat_akuisisi', userId, teamId, date, nama, 'Tercatat', jumlah, 0);
    insertVal.run(crypto.randomUUID(), id, 'fld_aku_nama', 'nama_akuisisi', nama);
    insertVal.run(crypto.randomUUID(), id, 'fld_aku_jumlah', 'jumlah', String(jumlah));
    insertVal.run(crypto.randomUUID(), id, 'fld_aku_ket', 'keterangan', ket);
  };

  // Today entries
  addPipeline('ent_p1', 'rep_rani_today', 'usr_staff_rani', 'team_alpha', today, 'UD Berkah Jaya (H. Ahmad)', 'KUR Mikro', 50000000, 'Pengajuan', 'Berkas SIUP & mutasi rekening lengkap, siap komite.');
  addPipeline('ent_p2', 'rep_rani_today', 'usr_staff_rani', 'team_alpha', today, 'Warung Sembako Bu Dewi', 'Kredit Usaha Mikro (KUM)', 25000000, 'Prospek', 'Survei lokasi toko selesai, omzet harian stabil.');
  addPipeline('ent_p3', 'rep_rani_today', 'usr_staff_rani', 'team_alpha', today, 'Bengkel Motor Maju', 'KUR Kecil', 120000000, 'Follow Up', 'Menunggu foto agunan BPKB & SHM.');
  addPipeline('ent_p4', 'rep_sari_today', 'usr_staff_sari', 'team_bravo', today, 'Kedai Kopi Senja', 'KUR Mikro', 35000000, 'Berhasil', 'Akad kredit dijadwalkan besok pagi pukul 09.00.');
  addPipeline('ent_p5', 'rep_sari_today', 'usr_staff_sari', 'team_bravo', today, 'Konveksi Mandiri Putra', 'Kredit Serbaguna Mikro', 40000000, 'Lead Baru', 'Referensi dari nasabah existing.');

  addCollection('ent_c1', 'rep_dimas_today', 'usr_staff_dimas', 'team_alpha', today, 'Toko Elektronik Sinar', 4500000, 4500000, 'Berhasil ditagih', 'Lunas angsuran ke-8 via transfer & kwitansi.');
  addCollection('ent_c2', 'rep_dimas_today', 'usr_staff_dimas', 'team_alpha', today, 'Ibu Kartini (Katering)', 0, 2750000, 'Janji bayar', 'Janji bayar tanggal 8 setelah pencairan pesanan.');
  addCollection('ent_c3', 'rep_dimas_today', 'usr_staff_dimas', 'team_alpha', today, 'CV Karya Logam', 6200000, 6200000, 'Berhasil ditagih', 'Pembayaran tepat waktu di lokasi bengkel.');
  addCollection('ent_c4', 'rep_dimas_today', 'usr_staff_dimas', 'team_alpha', today, 'Pak Eko (Pedagang Buah)', 1500000, 3000000, 'Perlu kunjungan ulang', 'Bayar sebagian 50%, sisanya dikunjungi lusa.');
  addCollection('ent_c5', 'rep_rani_today', 'usr_staff_rani', 'team_alpha', today, 'Boutique Melati', 0, 1850000, 'Tidak bertemu', 'Toko tutup sementara, sudah ditinggalkan surat pengingat.');

  addAkuisisi('ent_a1', 'rep_sari_today', 'usr_staff_sari', 'team_bravo', today, 'Merchant QRIS', 3, '3 tenan kuliner baru di Sentra Niaga Selatan.');
  addAkuisisi('ent_a2', 'rep_sari_today', 'usr_staff_sari', 'team_bravo', today, 'Rekening Tabungan Bisnis', 2, 'Pembukaan rekening nasabah grosir.');
  addAkuisisi('ent_a3', 'rep_rani_today', 'usr_staff_rani', 'team_alpha', today, 'Pencairan KUR Mikro', 1, 'Realisasi akad Rp 50.000.000 a.n. Toko Tani Subur.');

  // Yesterday & historical entries for rich charts
  addPipeline('ent_p6', 'rep_rani_yest', 'usr_staff_rani', 'team_alpha', yesterday, 'Apotek Sehat Sentosa', 'KUR Kecil', 150000000, 'Berhasil', 'Pencairan tahap 1 selesai.');
  addPipeline('ent_p7', 'rep_rani_yest', 'usr_staff_rani', 'team_alpha', yesterday, 'Percetakan Bintang', 'KUR Mikro', 45000000, 'Pengajuan', 'Proses verifikasi BI Checking.');
  addCollection('ent_c6', 'rep_dimas_yest', 'usr_staff_dimas', 'team_alpha', yesterday, 'Laundry Bersih Kilat', 2400000, 2400000, 'Berhasil ditagih', 'Terbayar tunai.');
  addCollection('ent_c7', 'rep_dimas_yest', 'usr_staff_dimas', 'team_alpha', yesterday, 'Bpk. Darmawan', 0, 3500000, 'Janji bayar', 'Perlu konfirmasi ulang.');
  addAkuisisi('ent_a4', 'rep_rani_yest', 'usr_staff_rani', 'team_alpha', yesterday, 'Aktivasi Mobile Banking', 4, 'Aktivasi nasabah lama di pasar induk.');

  addPipeline('ent_p8', 'rep_sari_d2', 'usr_staff_sari', 'team_bravo', twoDaysAgo, 'Toko Kue Manis', 'KUR Mikro', 30000000, 'Berhasil', 'Akad selesai.');
  addCollection('ent_c8', 'rep_sari_d2', 'usr_staff_sari', 'team_bravo', twoDaysAgo, 'Depot Air Minum Segar', 1900000, 1900000, 'Berhasil ditagih', 'Lunas.');
  addAkuisisi('ent_a5', 'rep_sari_d2', 'usr_staff_sari', 'team_bravo', twoDaysAgo, 'Merchant QRIS', 4, 'Aktivasi QRIS langsung.');

  addPipeline('ent_p9', 'rep_rani_d3', 'usr_staff_rani', 'team_alpha', threeDaysAgo, 'Distributor Beras Makmur', 'KUR Kecil', 200000000, 'Berhasil', 'Realisasi lancar.');
  addCollection('ent_c9', 'rep_dimas_d4', 'usr_staff_dimas', 'team_alpha', fourDaysAgo, 'Toko Bangunan Jati', 7800000, 7800000, 'Berhasil ditagih', 'Transfer masuk.');
  addAkuisisi('ent_a6', 'rep_dimas_d4', 'usr_staff_dimas', 'team_alpha', fourDaysAgo, 'Agen Laku Pandai', 2, 'Pendaftaran agen baru.');

  // Seed approval history
  const insertApproval = db.prepare(
    'INSERT INTO approvals (id, report_id, actor_id, actor_name, from_status, to_status, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertApproval.run('app_1', 'rep_rani_yest', 'usr_staff_rani', 'Rani Kusuma', 'Draft', 'Submitted', 'Laporan harian dikirim untuk pemeriksaan.', `${yesterday}T16:30:00Z`);
  insertApproval.run('app_2', 'rep_rani_yest', 'usr_sup_budi', 'Budi Santoso', 'Submitted', 'Approved', 'Target harian tercapai dengan baik.', `${yesterday}T17:15:00Z`);
  insertApproval.run('app_3', 'rep_dimas_yest', 'usr_staff_dimas', 'Dimas Pratama', 'Draft', 'Submitted', 'Laporan penagihan harian.', `${yesterday}T16:45:00Z`);
  insertApproval.run('app_4', 'rep_dimas_yest', 'usr_sup_budi', 'Budi Santoso', 'Submitted', 'Revision Required', 'Mohon lengkapi catatan tindak lanjut pada debitur Bpk. Darmawan.', `${yesterday}T17:20:00Z`);
}
