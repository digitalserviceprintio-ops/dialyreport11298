import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  LogOut,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Sliders,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateTimeID, formatNumber, formatRupiah, validatePasswordStrength } from '../lib/format';
import type {
  ActivityLogItem,
  AppRoute,
  AuthUser,
  CategoryStat,
  OfflineQueueItem,
  ProductItem,
  TargetItem,
  TeamItem,
  UserDirectoryItem,
} from '../types';
import { BrandEmblem, PWAInstallButton } from './BrandEmblem';

// --- Targets & Realization View ---
export const TargetsView: React.FC<{
  user: AuthUser;
  token: string;
  targets: TargetItem[];
  categoryStats: CategoryStat[];
  onRefresh: () => Promise<void>;
}> = ({ token, targets, categoryStats, onRefresh }) => {
  const [edits, setEdits] = useState<Record<string, { count: number; amount: number }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const handleSave = async (catId: string, currentCount: number, currentAmount: number) => {
    setSavingId(catId);
    const val = edits[catId] || { count: currentCount, amount: currentAmount };
    try {
      await apiRequest('/api/targets', {
        method: 'POST',
        token,
        body: { category_id: catId, target_count: val.count, target_amount: val.amount },
      });
      await onRefresh();
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Target dan Realisasi</h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Evaluasi pencapaian aktivitas harian terhadap target yang ditetapkan.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {targets.map((t) => {
          const stat = categoryStats.find((s) => s.category_id === t.category_id);
          const editVal = edits[t.category_id] || { count: t.target_count, amount: t.target_amount };
          const realization = stat?.count || 0;
          const pct = t.target_count > 0 ? Math.round((realization / t.target_count) * 100) : 0;

          return (
            <div key={t.id} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{t.category_name}</h2>
                  <p className="text-xs text-slate-500">Target Harian</p>
                </div>
                <span className="text-lg font-bold font-mono tabular-nums text-[#0E4FC4]">{pct}%</span>
              </div>

              <div className="h-1.5 w-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-[#0E4FC4] transition-all" style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs border-t border-slate-100 pt-3">
                <div>
                  <span className="text-slate-500">Realisasi Hari Ini</span>
                  <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900">
                    {formatNumber(realization)} entri
                  </div>
                </div>
                <div>
                  <span className="text-slate-500">Nominal Tercatat</span>
                  <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900">
                    {t.category_slug === 'akuisisi' ? `${formatNumber(stat?.total_value || 0)} unit` : formatRupiah(stat?.total_value || 0)}
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-slate-100 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Target Jumlah</label>
                    <input
                      type="number"
                      min={1}
                      value={editVal.count}
                      onChange={(e) =>
                        setEdits((prev) => ({
                          ...prev,
                          [t.category_id]: { ...editVal, count: Number(e.target.value) },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Target Nominal (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={editVal.amount}
                      onChange={(e) =>
                        setEdits((prev) => ({
                          ...prev,
                          [t.category_id]: { ...editVal, amount: Number(e.target.value) },
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingId === t.category_id}
                  onClick={() => handleSave(t.category_id, t.target_count, t.target_amount)}
                  className="w-full rounded-lg bg-[#0A2259] py-2 text-xs font-semibold text-white hover:bg-[#11327B] min-h-[40px]"
                >
                  {savingId === t.category_id ? 'Menyimpan...' : 'Perbarui Target'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// --- Users Management View ---
export const UsersManagementView: React.FC<{
  token: string;
  users: UserDirectoryItem[];
  teams: TeamItem[];
  onRefresh: () => Promise<void>;
}> = ({ token, users, teams, onRefresh }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [teamId, setTeamId] = useState(teams[0]?.id || '');
  const [position, setPosition] = useState('Pengguna');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [resetUser, setResetUser] = useState<UserDirectoryItem | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const strength = validatePasswordStrength(password);
    if (!strength.valid) {
      setError(strength.errorMessage);
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        token,
        body: { name, email, password, team_id: teamId || null, position },
      });
      setName('');
      setEmail('');
      setPassword('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah pengguna.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    if (!resetUser) return;
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) {
      setResetError(strength.errorMessage);
      return;
    }
    try {
      await apiRequest(`/api/users/${resetUser.id}`, {
        method: 'PATCH',
        token,
        body: { password: newPassword, is_active: true },
      });
      setResetUser(null);
      setNewPassword('');
      await onRefresh();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Gagal mengatur kata sandi.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Data Pengguna</h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Kelola akun pengguna terdaftar beserta penugasan tim kerja.
        </p>
      </div>

      <form onSubmit={handleCreate} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <UserPlus className="w-4 h-4 text-[#0E4FC4]" />
          <span>Tambah Pengguna Baru</span>
        </div>
        {error && <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nama Lengkap"
            className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email login"
            className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Sandi (huruf besar, kecil, angka, simbol)"
            className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
          />
          <select
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
          >
            <option value="">Tanpa Tim</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="Jabatan"
            className="rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>{saving ? 'Menyimpan...' : 'Buat Akun Pengguna'}</span>
          </button>
        </div>
      </form>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#0A2259] text-white">
              <tr>
                <th className="py-3 px-4 text-left text-xs font-semibold">Nama & Email</th>
                <th className="py-3 px-4 text-left text-xs font-semibold">Peran</th>
                <th className="py-3 px-4 text-left text-xs font-semibold">Tim</th>
                <th className="py-3 px-4 text-left text-xs font-semibold">Status Login</th>
                <th className="py-3 px-4 text-right text-xs font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-xs text-slate-500">
                      {u.email || u.username} · {u.position}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold text-[#0A2259]">{u.role_label}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{u.team_name || '-'}</td>
                  <td className="py-3 px-4 text-xs">
                    {u.has_password ? (
                      <span className="font-semibold text-emerald-700">Aktif</span>
                    ) : (
                      <span className="font-semibold text-amber-700">Belum Diatur Sandi</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setResetUser(u);
                        setNewPassword('');
                        setResetError(null);
                      }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 mr-1.5"
                    >
                      Atur Sandi
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/users/${u.id}`, { method: 'DELETE', token });
                        await onRefresh();
                      }}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md"
                      title="Hapus pengguna"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {resetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={handleResetPassword} className="w-full max-w-sm rounded-xl bg-white p-6 space-y-4 border border-slate-200 shadow-lg">
            <h3 className="text-base font-bold text-slate-900">Atur Kata Sandi: {resetUser.name}</h3>
            {resetError && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">{resetError}</div>
            )}
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Huruf besar, kecil, angka & simbol (min. 6)"
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button type="submit" className="rounded-lg bg-[#0E4FC4] px-4 py-2 text-xs font-semibold text-white">
                Simpan Sandi
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// --- Teams Management View ---
export const TeamsManagementView: React.FC<{
  token: string;
  teams: TeamItem[];
  onRefresh: () => Promise<void>;
}> = ({ token, teams, onRefresh }) => {
  const [name, setName] = useState('');
  const [region, setRegion] = useState('');
  const [leaderName, setLeaderName] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await apiRequest('/api/teams', {
      method: 'POST',
      token,
      body: { name, region, leader_name: leaderName },
    });
    setName('');
    setRegion('');
    setLeaderName('');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Data Tim Operasional</h1>
        <p className="mt-0.5 text-sm text-slate-600">Pembagian tim kerja dan area cakupan cabang.</p>
      </div>

      <form onSubmit={handleCreate} className="rounded-lg border border-slate-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Tim</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tim Delta"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[44px]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Cabang / Wilayah</label>
          <input
            type="text"
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            placeholder="Cabang Semarang"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[44px]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Supervisor / Leader</label>
          <input
            type="text"
            value={leaderName}
            onChange={(e) => setLeaderName(e.target.value)}
            placeholder="Nama pimpinan tim"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[44px]"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] min-h-[44px]"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Tim</span>
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {teams.map((t) => (
          <div key={t.id} className="rounded-lg border border-slate-200 bg-white p-5 flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">{t.name}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{t.region}</p>
              <div className="mt-3 text-xs text-slate-700">
                Pimpinan: <strong>{t.leader_name || '-'}</strong> · {t.member_count} anggota
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await apiRequest(`/api/teams/${t.id}`, { method: 'DELETE', token });
                await onRefresh();
              }}
              className="p-2 text-slate-400 hover:text-red-600 rounded-md"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

// --- Settings, Products & Audit Log View ---
export const AppSettingsView: React.FC<{
  token: string;
  settings: Record<string, string>;
  products: ProductItem[];
  logs: ActivityLogItem[];
  onRefresh: () => Promise<void>;
}> = ({ token, settings, products, logs, onRefresh }) => {
  const [companyName, setCompanyName] = useState(settings.company_name || 'Daily Performance Report');
  const [branchName, setBranchName] = useState(settings.branch_name || 'Operasional Regional Indonesia');
  const [prodCode, setProdCode] = useState('');
  const [prodName, setProdName] = useState('');
  const [savedMsg, setSavedMsg] = useState(false);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/settings', {
      method: 'PATCH',
      token,
      body: { company_name: companyName, branch_name: branchName },
    });
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
    await onRefresh();
  };

  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodCode.trim() || !prodName.trim()) return;
    await apiRequest('/api/products', {
      method: 'POST',
      token,
      body: { code: prodCode, name: prodName, category: 'Pembiayaan' },
    });
    setProdCode('');
    setProdName('');
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Pengaturan Aplikasi & Master Produk</h1>
        <p className="mt-0.5 text-sm text-slate-600">Identitas organisasi, daftar produk pembiayaan, dan audit log perubahan.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSaveSettings} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Identitas Perusahaan & Kop Buku Laporan</h2>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Perusahaan / Lembaga</label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Unit / Cabang</label>
            <input
              type="text"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <div className="flex items-center justify-between">
            {savedMsg ? (
              <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" /> Tersimpan
              </span>
            ) : (
              <span />
            )}
            <button type="submit" className="rounded-lg bg-[#0A2259] px-4 py-2.5 text-xs font-semibold text-white min-h-[44px]">
              Simpan Pengaturan
            </button>
          </div>
        </form>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Master Produk (Dropdown Pipeline)</h2>
          <form onSubmit={handleAddProduct} className="flex gap-2">
            <input
              type="text"
              value={prodCode}
              onChange={(e) => setProdCode(e.target.value)}
              placeholder="Kode"
              className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase min-h-[44px]"
            />
            <input
              type="text"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              placeholder="Nama produk baru..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm min-h-[44px]"
            />
            <button type="submit" className="rounded-lg bg-[#0E4FC4] px-4 py-2 text-xs font-semibold text-white min-h-[44px]">
              Tambah
            </button>
          </form>
          <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto text-xs">
            {products.map((p) => (
              <div key={p.id} className="py-2 flex items-center justify-between">
                <span className="font-medium text-slate-900">{p.name}</span>
                <span className="font-mono text-slate-500">{p.code}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-3">Riwayat Aktivitas & Audit Log Sistem</h2>
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto text-xs">
          {logs.map((l) => (
            <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <span className="font-semibold text-slate-900">{l.user_name}</span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span className="font-mono text-[#0E4FC4]">{l.action}</span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span className="text-slate-600">{l.detail}</span>
              </div>
              <span className="font-mono text-slate-400 whitespace-nowrap">{formatDateTimeID(l.created_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// --- Mobile / User Profile & Menu Hub ---
export const ProfileHubView: React.FC<{
  user: AuthUser;
  offlineQueue: OfflineQueueItem[];
  isOnline: boolean;
  onSyncNow: () => Promise<void>;
  onNavigate: (route: AppRoute) => void;
  onLogout: () => void;
}> = ({ user, offlineQueue, isOnline, onSyncNow, onNavigate, onLogout }) => {
  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <BrandEmblem className="w-12 h-12 sm:w-16 sm:h-16 shrink-0" />
            <div>
              <div className="text-xs text-[#0E4FC4] font-semibold">{user.role_label}</div>
              <h1 className="mt-0.5 text-xl font-bold text-slate-900">{user.name}</h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {user.email} · {user.team_name || 'Operasional Harian'}
              </p>
            </div>
          </div>
          <PWAInstallButton compact />
        </div>
      </div>

      {/* Offline Sync Status Card */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-slate-900">
            Status Koneksi: {isOnline ? 'Terhubung (Online)' : 'Offline (Penyimpanan Lokal)'}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">
            {offlineQueue.length > 0
              ? `${offlineQueue.length} entri lokal menunggu sinkronisasi ke server.`
              : 'Seluruh data laporan telah tersinkron dengan server.'}
          </div>
        </div>
        {offlineQueue.length > 0 && isOnline && (
          <button
            type="button"
            onClick={onSyncNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E4FC4] px-3.5 py-2 text-xs font-semibold text-white min-h-[44px]"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Sinkronkan</span>
          </button>
        )}
      </div>

      {/* Quick Navigation Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          { route: 'rekap' as AppRoute, label: 'Rekap & Ekspor PDF / Excel', desc: 'Format buku 21 × 16 cm & cetak', icon: FileText },
          { route: 'approvals' as AppRoute, label: 'Persetujuan Laporan', desc: 'Status Draft, Terkirim, Disetujui', icon: ClipboardCheck },
          { route: 'targets' as AppRoute, label: 'Target & Realisasi', desc: 'Pantau persentase pencapaian', icon: Award },
          { route: 'templates' as AppRoute, label: 'Pengaturan Template', desc: 'Tambah kategori & kolom kustom', icon: Sliders },
          { route: 'users' as AppRoute, label: 'Data Pengguna', desc: 'Kelola akun pengguna', icon: Shield },
          { route: 'teams' as AppRoute, label: 'Data Tim', desc: 'Kelola struktur tim kerja', icon: Users },
          { route: 'settings' as AppRoute, label: 'Pengaturan Aplikasi', desc: 'Identitas perusahaan & produk', icon: Settings },
        ].map((item) => (
          <button
            key={item.route}
            type="button"
            onClick={() => onNavigate(item.route)}
            className="flex items-center gap-3.5 rounded-lg border border-slate-200 bg-white p-4 text-left hover:border-[#0E4FC4] transition-colors min-h-[60px]"
          >
            <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-[#0A2259] shrink-0">
              <item.icon className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-900">{item.label}</div>
              <div className="text-xs text-slate-500">{item.desc}</div>
            </div>
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 py-3 text-sm font-semibold text-red-700 hover:bg-red-100 min-h-[48px]"
      >
        <LogOut className="w-4 h-4" />
        <span>Keluar dari Akun</span>
      </button>
    </div>
  );
};
