import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Edit2, Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { FieldType, ReportCategory, ReportField } from '../types';

interface TemplateBuilderViewProps {
  token: string;
  categories: ReportCategory[];
  onRefresh: () => Promise<void>;
}

const FIELD_TYPES: Array<{ value: FieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'number', label: 'Number' },
  { value: 'currency', label: 'Currency / Rupiah' },
  { value: 'date', label: 'Date' },
  { value: 'time', label: 'Time' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'checkbox', label: 'Checkbox' },
  { value: 'textarea', label: 'Textarea' },
  { value: 'status', label: 'Status' },
];

export const TemplateBuilderView: React.FC<TemplateBuilderViewProps> = ({ token, categories, onRefresh }) => {
  const [selectedCatId, setSelectedCatId] = useState<string>(categories[0]?.id || '');
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);

  const [editingCatName, setEditingCatName] = useState('');
  const [editingRows, setEditingRows] = useState<number>(15);
  const [isEditingCat, setIsEditingCat] = useState(false);

  // Add Field form
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState<FieldType>('text');
  const [fieldRequired, setFieldRequired] = useState(false);
  const [fieldOptions, setFieldOptions] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeCategory = categories.find((c) => c.id === selectedCatId) || categories[0];

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ id: string }>('/api/categories', {
        method: 'POST',
        token,
        body: { name: newCatName, description: newCatDesc, rows_per_page: 15 },
      });
      await onRefresh();
      setSelectedCatId(res.id);
      setNewCatName('');
      setNewCatDesc('');
      setShowNewCat(false);
      setFeedback('Kategori laporan baru berhasil ditambahkan.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal membuat kategori.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateCategory = async () => {
    if (!activeCategory || !editingCatName.trim()) return;
    setSaving(true);
    try {
      await apiRequest(`/api/categories/${activeCategory.id}`, {
        method: 'PATCH',
        token,
        body: { name: editingCatName, rows_per_page: editingRows },
      });
      await onRefresh();
      setIsEditingCat(false);
      setFeedback('Kategori berhasil diperbarui.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    setSaving(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/categories/${catId}`, { method: 'DELETE', token });
      await onRefresh();
      setSelectedCatId(categories[0]?.id || '');
      setFeedback('Kategori kustom telah dihapus.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategory || !fieldLabel.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const options = fieldOptions
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiRequest(`/api/categories/${activeCategory.id}/fields`, {
        method: 'POST',
        token,
        body: {
          label: fieldLabel,
          field_type: fieldType,
          is_required: fieldRequired,
          options,
        },
      });
      await onRefresh();
      setFieldLabel('');
      setFieldOptions('');
      setFieldRequired(false);
      setFeedback('Kolom baru berhasil ditambahkan ke template.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Gagal menambah kolom.');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveField = async (fieldIndex: number, direction: -1 | 1) => {
    if (!activeCategory) return;
    const targetIdx = fieldIndex + direction;
    if (targetIdx < 0 || targetIdx >= activeCategory.fields.length) return;
    const copy = [...activeCategory.fields];
    const [moved] = copy.splice(fieldIndex, 1);
    copy.splice(targetIdx, 0, moved);
    await apiRequest(`/api/categories/${activeCategory.id}/reorder-fields`, {
      method: 'POST',
      token,
      body: { orderedIds: copy.map((f) => f.id) },
    });
    await onRefresh();
  };

  const handleToggleRequired = async (f: ReportField) => {
    await apiRequest(`/api/fields/${f.id}`, {
      method: 'PATCH',
      token,
      body: { is_required: !f.is_required },
    });
    await onRefresh();
  };

  const handleDeleteField = async (fieldId: string) => {
    await apiRequest(`/api/fields/${fieldId}`, { method: 'DELETE', token });
    await onRefresh();
  };

  const handleChangeColDisplayMode = async (f: ReportField, mode: string) => {
    await apiRequest(`/api/fields/${f.id}`, {
      method: 'PATCH',
      token,
      body: {
        display_mode: mode,
        field_type: mode === 'nominal' ? 'currency' : 'text',
      },
    });
    await onRefresh();
    setFeedback(`Mode kolom "${f.label}" diubah ke ${mode}.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Pengaturan Template Laporan</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Kelola kategori, tambah kolom dinamis, ubah urutan kolom, dan atur jumlah baris tanpa mengubah kode.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewCat((v) => !v)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] min-h-[44px] whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Kategori Baru</span>
        </button>
      </div>

      {feedback && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-800">
          {feedback}
        </div>
      )}

      {showNewCat && (
        <form onSubmit={handleCreateCategory} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Buat Kategori Laporan Kustom (Contoh: Kunjungan Nasabah)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kategori</label>
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Contoh: Kunjungan Nasabah"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Singkat</label>
              <input
                type="text"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Tujuan pencatatan kategori ini"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewCat(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#0A2259] px-4 py-2 text-xs font-semibold text-white"
            >
              Simpan Kategori
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Category Selector List */}
        <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-4 space-y-2 h-fit">
          <div className="text-xs font-bold text-slate-500 px-2 pb-1">Daftar Kategori Laporan</div>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setSelectedCatId(cat.id);
                setIsEditingCat(false);
              }}
              className={`w-full text-left rounded-lg px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                activeCategory?.id === cat.id
                  ? 'bg-[#0A2259] text-white'
                  : 'hover:bg-slate-50 text-slate-800'
              }`}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">{cat.name}</div>
                <div className={`text-xs ${activeCategory?.id === cat.id ? 'text-slate-300' : 'text-slate-500'}`}>
                  {cat.fields.length} kolom · {cat.rows_per_page} baris/hal
                </div>
              </div>
              {cat.is_system && (
                <span className={`text-[11px] font-medium shrink-0 ${activeCategory?.id === cat.id ? 'text-amber-300' : 'text-slate-400'}`}>
                  Inti
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Active Category Field Editor */}
        {activeCategory && (
          <div className="lg:col-span-8 space-y-5">
            <div className="rounded-lg border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                {isEditingCat ? (
                  <div className="flex flex-wrap items-center gap-2 w-full">
                    <input
                      type="text"
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={5}
                      max={100}
                      value={editingRows}
                      onChange={(e) => setEditingRows(Number(e.target.value))}
                      className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      title="Jumlah baris tampilan"
                    />
                    <button
                      type="button"
                      onClick={handleUpdateCategory}
                      className="rounded-lg bg-[#0E4FC4] px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingCat(false)}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-600"
                    >
                      Batal
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">{activeCategory.name}</h2>
                      <p className="text-xs text-slate-500">
                        Tampilan {activeCategory.rows_per_page} baris per halaman · {activeCategory.fields.length} kolom aktif
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatName(activeCategory.name);
                          setEditingRows(activeCategory.rows_per_page);
                          setIsEditingCat(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>Ubah Nama / Baris</span>
                      </button>
                      {!activeCategory.is_system && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(activeCategory.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Hapus</span>
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Field List */}
              <div className="mt-4 divide-y divide-slate-100">
                {activeCategory.fields.map((f, idx) => (
                  <div key={f.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {f.label}
                        {f.is_required && <span className="ml-1.5 text-xs text-red-600">*Wajib</span>}
                      </div>
                      <div className="text-xs text-slate-500">
                        Tipe: <span className="font-mono">{f.field_type}</span>
                        {f.options.length > 0 && ` · Opsi: ${f.options.join(', ')}`}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {f.field_key === 'col_value' && (
                        <select
                          value={f.display_mode || 'nominal'}
                          onChange={(e) => handleChangeColDisplayMode(f, e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                          title="Konfigurasi kolom Col"
                        >
                          <option value="nominal">Col: Nominal (Rp)</option>
                          <option value="hasil">Col: Hasil Collection</option>
                          <option value="kode">Col: Kode Aktivitas</option>
                        </select>
                      )}

                      <button
                        type="button"
                        onClick={() => handleToggleRequired(f)}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {f.is_required ? 'Jadikan Opsional' : 'Jadikan Wajib'}
                      </button>

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveField(idx, -1)}
                        className="p-1.5 rounded-lg border border-slate-300 text-slate-600 disabled:opacity-30"
                        title="Naikkan urutan"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeCategory.fields.length - 1}
                        onClick={() => handleMoveField(idx, 1)}
                        className="p-1.5 rounded-lg border border-slate-300 text-slate-600 disabled:opacity-30"
                        title="Turunkan urutan"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteField(f.id)}
                        className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                        title="Hapus kolom"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Add New Field Form */}
            <form onSubmit={handleAddField} className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-slate-900">Tambah Kolom Baru ke "{activeCategory.name}"</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Label Kolom</label>
                  <input
                    type="text"
                    required
                    value={fieldLabel}
                    onChange={(e) => setFieldLabel(e.target.value)}
                    placeholder="Contoh: Alamat Usaha / Nomor HP"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Input</label>
                  <select
                    value={fieldType}
                    onChange={(e) => setFieldType(e.target.value as FieldType)}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
                  >
                    {FIELD_TYPES.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(fieldType === 'dropdown' || fieldType === 'status') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pilihan Dropdown / Status (pisahkan dengan koma)
                  </label>
                  <input
                    type="text"
                    value={fieldOptions}
                    onChange={(e) => setFieldOptions(e.target.value)}
                    placeholder="Contoh: Prospek Bagus, Perlu Survei, Selesai"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm min-h-[44px]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fieldRequired}
                    onChange={(e) => setFieldRequired(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0E4FC4]"
                  />
                  <span>Wajib diisi oleh petugas</span>
                </label>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] min-h-[44px]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambahkan Kolom</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
