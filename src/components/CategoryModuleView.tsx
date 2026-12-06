import React, { useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Edit2,
  Image as ImageIcon,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  getStatusTextClass,
  todayISO,
} from '../lib/format';
import type {
  AuthUser,
  OfflineQueueItem,
  ProductItem,
  ReportCategory,
  ReportEntry,
  ReportField,
  UserDirectoryItem,
} from '../types';

interface CategoryModuleViewProps {
  user: AuthUser;
  category: ReportCategory;
  entries: ReportEntry[];
  offlineQueue: OfflineQueueItem[];
  usersDirectory: UserDirectoryItem[];
  products: ProductItem[];
  isOnline: boolean;
  onSaveEntry: (payload: {
    id?: string;
    category_id: string;
    entry_date: string;
    values: Record<string, string>;
    attachment?: { file_name: string; mime_type: string; data_url: string } | null;
  }) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onSubmitDailyReport: () => Promise<void>;
}

async function compressImageToDataUrl(file: File): Promise<{ file_name: string; mime_type: string; data_url: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Gagal memproses gambar.'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        resolve({
          file_name: file.name,
          mime_type: 'image/jpeg',
          data_url: dataUrl,
        });
      };
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

export const CategoryModuleView: React.FC<CategoryModuleViewProps> = ({
  user,
  category,
  entries,
  offlineQueue,
  usersDirectory,
  products,
  isOnline,
  onSaveEntry,
  onDeleteEntry,
  onSubmitDailyReport,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [officerFilter, setOfficerFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ReportEntry | null>(null);
  const [entryDate, setEntryDate] = useState(todayISO());
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [attachment, setAttachment] = useState<{ file_name: string; mime_type: string; data_url: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<string | null>(null);

  const canWrite = true;

  const statusField = useMemo(
    () => category.fields.find((f) => f.field_type === 'status'),
    [category.fields]
  );

  // Merge live entries + offline pending entries for this category
  const mergedEntries = useMemo(() => {
    const pendingForCategory: ReportEntry[] = offlineQueue
      .filter((q) => q.category_id === category.id)
      .map((q) => ({
        id: q.client_uuid,
        client_uuid: q.client_uuid,
        report_id: 'offline',
        category_id: q.category_id,
        category_slug: q.category_slug,
        category_name: q.category_name,
        user_id: user.id,
        user_name: user.name,
        team_id: user.team_id,
        team_name: user.team_name,
        entry_date: q.entry_date,
        title: q.title,
        status_value: 'Menunggu Sinkron',
        numeric_value: 0,
        secondary_numeric_value: 0,
        report_status: 'Draft',
        values: q.values,
        attachments: q.attachment
          ? [{ id: q.client_uuid, ...q.attachment, created_at: q.created_at }]
          : [],
        created_at: q.created_at,
        updated_at: q.created_at,
        is_offline_pending: true,
      }));

    return [...pendingForCategory, ...entries.filter((e) => e.category_id === category.id)];
  }, [offlineQueue, entries, category.id, user]);

  const filteredEntries = useMemo(() => {
    return mergedEntries.filter((e) => {
      if (dateFilter && e.entry_date !== dateFilter) return false;
      if (officerFilter && e.user_id !== officerFilter) return false;
      if (statusFilter && e.status_value !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const inTitle = e.title.toLowerCase().includes(q);
        const inUser = e.user_name.toLowerCase().includes(q);
        const inVals = Object.values(e.values).some((v) => String(v).toLowerCase().includes(q));
        if (!inTitle && !inUser && !inVals) return false;
      }
      return true;
    });
  }, [mergedEntries, dateFilter, officerFilter, statusFilter, searchQuery]);

  const displayedEntries = filteredEntries.slice(0, category.rows_per_page || 50);

  const openCreateModal = () => {
    setEditingEntry(null);
    setEntryDate(dateFilter || todayISO());
    const defaults: Record<string, string> = {};
    for (const f of category.fields) {
      if (f.field_type === 'dropdown' || f.field_type === 'status') {
        defaults[f.field_key] = f.options[0] || '';
      } else if (f.field_type === 'checkbox') {
        defaults[f.field_key] = 'false';
      } else if (f.field_type === 'date') {
        defaults[f.field_key] = todayISO();
      } else {
        defaults[f.field_key] = '';
      }
    }
    setFormValues(defaults);
    setAttachment(null);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (entry: ReportEntry) => {
    setEditingEntry(entry);
    setEntryDate(entry.entry_date);
    setFormValues({ ...entry.values });
    setAttachment(null);
    setFormError(null);
    setModalOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setAttachment(compressed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memuat foto.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    for (const f of category.fields) {
      if (f.is_required && (!formValues[f.field_key] || !String(formValues[f.field_key]).trim())) {
        setFormError(`Kolom "${f.label}" wajib diisi.`);
        return;
      }
    }
    setSaving(true);
    try {
      await onSaveEntry({
        id: editingEntry?.id,
        category_id: category.id,
        entry_date: entryDate,
        values: formValues,
        attachment,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan entri.');
    } finally {
      setSaving(false);
    }
  };

  const renderFieldInput = (field: ReportField) => {
    const val = formValues[field.field_key] ?? '';
    const dropdownOptions =
      field.field_key === 'produk' && products.length > 0
        ? Array.from(new Set([...field.options, ...products.map((p) => p.name)]))
        : field.options;

    if (field.field_type === 'dropdown' || field.field_type === 'status') {
      return (
        <select
          value={val}
          required={field.is_required}
          onChange={(e) => setFormValues((prev) => ({ ...prev, [field.field_key]: e.target.value }))}
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[44px]"
        >
          <option value="">-- Pilih {field.label} --</option>
          {dropdownOptions.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      );
    }

    if (field.field_type === 'textarea') {
      return (
        <textarea
          rows={3}
          value={val}
          required={field.is_required}
          placeholder={field.placeholder}
          onChange={(e) => setFormValues((prev) => ({ ...prev, [field.field_key]: e.target.value }))}
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none"
        />
      );
    }

    if (field.field_type === 'checkbox') {
      return (
        <label className="inline-flex items-center gap-2.5 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={val === 'true' || val === 'Ya'}
            onChange={(e) => setFormValues((prev) => ({ ...prev, [field.field_key]: e.target.checked ? 'Ya' : 'Tidak' }))}
            className="w-5 h-5 rounded border-slate-300 text-[#0E4FC4] focus:ring-[#0E4FC4]"
          />
          <span className="text-sm text-slate-700">Ya / Terpenuhi</span>
        </label>
      );
    }

    if (field.field_type === 'currency' || field.field_type === 'number') {
      return (
        <div>
          <input
            type="number"
            min={0}
            value={val}
            required={field.is_required}
            placeholder={field.placeholder || '0'}
            onChange={(e) => setFormValues((prev) => ({ ...prev, [field.field_key]: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[44px]"
          />
          {field.field_type === 'currency' && val && (
            <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
              Terbaca: {formatRupiah(val)}
            </div>
          )}
        </div>
      );
    }

    return (
      <input
        type={field.field_type === 'date' ? 'date' : field.field_type === 'time' ? 'time' : 'text'}
        value={val}
        required={field.is_required}
        placeholder={field.placeholder}
        onChange={(e) => setFormValues((prev) => ({ ...prev, [field.field_key]: e.target.value }))}
        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[44px]"
      />
    );
  };

  const totalNominal = filteredEntries.reduce((acc, e) => acc + (e.numeric_value || 0), 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{category.name}</h1>
          <p className="mt-0.5 text-sm text-slate-600">{category.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canWrite && (
            <>
              <button
                type="button"
                onClick={onSubmitDailyReport}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors min-h-[44px] whitespace-nowrap"
              >
                <Send className="w-4 h-4 text-[#0A2259]" />
                <span>Kirim Laporan</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] transition-colors min-h-[44px] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Data</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters & Summary Strip */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama nasabah / catatan..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[42px]"
            />
          </div>

          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter tanggal"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[42px] tabular-nums"
          />

          <select
            value={officerFilter}
            onChange={(e) => setOfficerFilter(e.target.value)}
            aria-label="Filter petugas"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[42px]"
          >
            <option value="">Semua Petugas</option>
            {usersDirectory.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          {statusField && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter status"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[42px]"
            >
              <option value="">Semua Status</option>
              {statusField.options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span>Menampilkan <strong className="text-slate-900 font-mono tabular-nums">{displayedEntries.length}</strong> dari <strong className="text-slate-900 font-mono tabular-nums">{filteredEntries.length}</strong> data</span>
            <span aria-hidden="true">·</span>
            <span>Akumulasi Nilai: <strong className="text-slate-900 font-mono tabular-nums">{category.slug === 'akuisisi' ? formatNumber(totalNominal) : formatRupiah(totalNominal)}</strong></span>
          </div>
          {(searchQuery || dateFilter || officerFilter || statusFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDateFilter('');
                setOfficerFilter('');
                setStatusFilter('');
              }}
              className="text-[#0E4FC4] font-semibold hover:text-[#0A3FA0]"
            >
              Reset Filter
            </button>
          )}
        </div>
      </div>

      {/* Desktop Data Grid */}
      <div className="hidden md:block rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#0A2259] text-white">
              <tr>
                <th className="py-3 px-4 text-left text-xs font-semibold w-12">No.</th>
                <th className="py-3 px-3 text-left text-xs font-semibold">Tanggal</th>
                {category.fields.map((f) => (
                  <th
                    key={f.id}
                    className={`py-3 px-3 text-xs font-semibold ${
                      f.field_type === 'currency' || f.field_type === 'number' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {f.label}
                  </th>
                ))}
                <th className="py-3 px-3 text-left text-xs font-semibold">Petugas</th>
                <th className="py-3 px-4 text-right text-xs font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedEntries.map((entry, idx) => (
                <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">{idx + 1}</td>
                  <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                    {formatDateID(entry.entry_date)}
                    {entry.is_offline_pending && (
                      <div className="text-[11px] font-sans font-semibold text-amber-700">Menunggu Sinkron</div>
                    )}
                  </td>
                  {category.fields.map((f) => {
                    const raw = entry.values[f.field_key] || '-';
                    if (f.field_type === 'currency') {
                      return (
                        <td key={f.id} className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {raw !== '-' ? formatRupiah(raw) : '-'}
                        </td>
                      );
                    }
                    if (f.field_type === 'number') {
                      return (
                        <td key={f.id} className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {raw !== '-' ? formatNumber(raw) : '-'}
                        </td>
                      );
                    }
                    if (f.field_type === 'status') {
                      return (
                        <td key={f.id} className={`py-3 px-3 font-semibold text-xs whitespace-nowrap ${getStatusTextClass(raw)}`}>
                          {raw}
                        </td>
                      );
                    }
                    return (
                      <td key={f.id} className="py-3 px-3 text-slate-700 max-w-xs">
                        <div className="line-clamp-2">{raw}</div>
                      </td>
                    );
                  })}
                  <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">{entry.user_name}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {entry.attachments?.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(entry.attachments[0].data_url)}
                          title="Lihat foto dokumentasi"
                          className="p-1.5 text-slate-500 hover:text-[#0A2259] rounded-md hover:bg-slate-100"
                        >
                          <ImageIcon className="w-4 h-4" />
                        </button>
                      )}
                      {canWrite && !entry.is_offline_pending && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            title="Ubah data"
                            className="p-1.5 text-slate-500 hover:text-[#0E4FC4] rounded-md hover:bg-blue-50"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          {confirmDeleteId === entry.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteEntry(entry.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                            >
                              Hapus?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              title="Hapus data"
                              className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {displayedEntries.length === 0 && (
                <tr>
                  <td colSpan={category.fields.length + 4} className="py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">Belum ada catatan aktivitas pada filter ini.</p>
                    <p className="mt-1 text-xs text-slate-500">Klik tombol "Tambah Data" untuk mulai mencatat laporan harian.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Touch List */}
      <div className="md:hidden space-y-3">
        {displayedEntries.map((entry, idx) => (
          <div key={entry.id} className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500 font-mono tabular-nums">
                  {idx + 1} · {formatDateID(entry.entry_date)} · {entry.user_name}
                </div>
                <div className="mt-0.5 text-base font-bold text-slate-900">{entry.title}</div>
              </div>
              <span className={`text-xs font-semibold shrink-0 ${getStatusTextClass(entry.status_value)}`}>
                {entry.is_offline_pending ? 'Menunggu Sinkron' : entry.status_value}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
              {category.fields.slice(1).map((f) => {
                const raw = entry.values[f.field_key] || '-';
                return (
                  <div key={f.id} className={f.field_type === 'textarea' ? 'col-span-2' : ''}>
                    <div className="text-slate-500">{f.label}</div>
                    <div className="font-medium text-slate-900 mt-0.5">
                      {f.field_type === 'currency' && raw !== '-' ? formatRupiah(raw) : raw}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              {entry.attachments?.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(entry.attachments[0].data_url)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 min-h-[44px]"
                >
                  <ImageIcon className="w-4 h-4" />
                  <span>Foto</span>
                </button>
              )}
              {canWrite && !entry.is_offline_pending && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditModal(entry)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 min-h-[44px]"
                  >
                    <Edit2 className="w-4 h-4" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 min-h-[44px]"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Hapus</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {displayedEntries.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm font-medium text-slate-700">Belum ada data pada kategori ini.</p>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Data Pertama</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Entry Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-xl sm:rounded-xl bg-white border border-slate-200 shadow-lg">
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingEntry ? `Edit Data ${category.name}` : `Catat ${category.name}`}
                </h3>
                {!isOnline && (
                  <p className="text-xs text-amber-700 font-medium">
                    Mode Offline — Data akan disimpan lokal dan disinkronkan otomatis.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tanggal Aktivitas</label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none min-h-[44px] tabular-nums"
                />
              </div>

              {category.fields.map((field) => (
                <div key={field.id}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {field.label} {field.is_required && <span className="text-red-500">*</span>}
                  </label>
                  {renderFieldInput(field)}
                </div>
              ))}

              {/* Photo Documentation Upload */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Foto Dokumentasi (Opsional)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-medium text-slate-600 hover:border-[#0E4FC4] hover:bg-blue-50/40 cursor-pointer min-h-[48px]">
                  <Camera className="w-4 h-4 text-[#0E4FC4]" />
                  <span>{attachment ? `Terlampir: ${attachment.file_name}` : 'Ambil atau Pilih Foto Kunjungan'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    capture="environment"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                {attachment && (
                  <img
                    src={attachment.data_url}
                    alt="Pratinjau foto dokumentasi"
                    className="mt-2 h-28 w-auto rounded-lg border border-slate-200 object-cover"
                  />
                )}
              </div>

              <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0A3FA0] disabled:opacity-60 min-h-[44px]"
                >
                  <Check className="w-4 h-4" />
                  <span>{saving ? 'Menyimpan...' : 'Simpan Data'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo Preview Modal */}
      {previewPhoto && (
        <div
          onClick={() => setPreviewPhoto(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="relative max-w-xl w-full bg-white rounded-xl p-3">
            <img src={previewPhoto} alt="Dokumentasi Lapangan" className="w-full rounded-lg max-h-[75vh] object-contain" />
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="mt-3 w-full rounded-lg bg-[#0A2259] py-2.5 text-sm font-semibold text-white"
            >
              Tutup Pratinjau
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
