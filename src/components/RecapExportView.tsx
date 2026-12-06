import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { exportBookPDF, exportRecapToExcel } from '../lib/exportUtils';
import { formatDateID, formatNumber, formatRupiah, todayISO } from '../lib/format';
import type { AuthUser, ReportCategory, ReportEntry, TeamItem, UserDirectoryItem } from '../types';
import { BrandEmblem } from './BrandEmblem';

interface RecapExportViewProps {
  user: AuthUser;
  categories: ReportCategory[];
  entries: ReportEntry[];
  usersDirectory: UserDirectoryItem[];
  teams: TeamItem[];
  companyName: string;
}

type PeriodMode = 'daily' | 'weekly' | 'monthly';

export const RecapExportView: React.FC<RecapExportViewProps> = ({
  user,
  categories,
  entries,
  usersDirectory,
  teams,
  companyName,
}) => {
  const [periodMode, setPeriodMode] = useState<PeriodMode>('daily');
  const [baseDate, setBaseDate] = useState(todayISO());
  const [officerFilter, setOfficerFilter] = useState('');
  const [teamFilter, setTeamFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');

  const dateRange = useMemo(() => {
    const dt = new Date(baseDate + 'T00:00:00Z');
    if (periodMode === 'daily') {
      return { start: baseDate, end: baseDate, label: formatDateID(baseDate) };
    }
    if (periodMode === 'weekly') {
      const startDt = new Date(dt);
      startDt.setUTCDate(startDt.getUTCDate() - 6);
      const start = startDt.toISOString().slice(0, 10);
      return { start, end: baseDate, label: `${formatDateID(start)} - ${formatDateID(baseDate)}` };
    }
    const start = `${baseDate.slice(0, 7)}-01`;
    const endDt = new Date(Date.UTC(Number(baseDate.slice(0, 4)), Number(baseDate.slice(5, 7)), 0));
    const end = endDt.toISOString().slice(0, 10);
    return { start, end, label: `Bulan ${baseDate.slice(0, 7)}` };
  }, [periodMode, baseDate]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (e.entry_date < dateRange.start || e.entry_date > dateRange.end) return false;
      if (officerFilter && e.user_id !== officerFilter) return false;
      if (teamFilter && e.team_id !== teamFilter) return false;
      if (categoryFilter && e.category_id !== categoryFilter) return false;
      return true;
    });
  }, [entries, dateRange, officerFilter, teamFilter, categoryFilter]);

  const visibleCategories = useMemo(
    () => (categoryFilter ? categories.filter((c) => c.id === categoryFilter) : categories),
    [categories, categoryFilter]
  );

  const selectedOfficerName = officerFilter
    ? usersDirectory.find((u) => u.id === officerFilter)?.name || user.name
    : 'Semua Petugas';

  const selectedTeamName = teamFilter
    ? teams.find((t) => t.id === teamFilter)?.name || 'Semua Tim'
    : user.team_name || 'Semua Tim';

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Rekap & Ekspor Laporan</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Format buku laporan fisik 21 × 16 cm (Portrait & Landscape), ekspor PDF dan Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              exportBookPDF(filteredEntries, visibleCategories, {
                orientation,
                periodLabel: dateRange.label,
                officerName: selectedOfficerName,
                teamName: selectedTeamName,
                companyName,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] transition-colors min-h-[44px]"
          >
            <FileText className="w-4 h-4" />
            <span>Ekspor PDF (21×16 cm)</span>
          </button>

          <button
            type="button"
            onClick={() => exportRecapToExcel(filteredEntries, visibleCategories, dateRange.label)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#0A2259] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#11327B] transition-colors min-h-[44px]"
          >
            <FileSpreadsheet className="w-4 h-4 text-amber-300" />
            <span>Ekspor Excel (.xlsx)</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors min-h-[44px]"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Langsung</span>
          </button>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="no-print rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200">
            {(
              [
                { id: 'daily', label: 'Harian' },
                { id: 'weekly', label: 'Mingguan' },
                { id: 'monthly', label: 'Bulanan' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPeriodMode(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                  periodMode === tab.id ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setOrientation('landscape')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                orientation === 'landscape' ? 'bg-[#0A2259] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Landscape (21 × 16 cm)
            </button>
            <button
              type="button"
              onClick={() => setOrientation('portrait')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors min-h-[36px] ${
                orientation === 'portrait' ? 'bg-[#0A2259] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Portrait (16 × 21 cm)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tanggal Acuan</label>
            <input
              type="date"
              value={baseDate}
              onChange={(e) => setBaseDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm tabular-nums min-h-[42px]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Kategori Aktivitas</label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm min-h-[42px]"
            >
              <option value="">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Petugas</label>
            <select
              value={officerFilter}
              onChange={(e) => setOfficerFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm min-h-[42px]"
            >
              <option value="">Semua Petugas</option>
              {usersDirectory.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tim</label>
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm min-h-[42px]"
            >
              <option value="">Semua Tim</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Physical Report Book Preview (21 x 16 cm) */}
      <div className="overflow-x-auto pb-4">
        <div
          className={`book-sheet mx-auto bg-white border border-slate-300 shadow-sm rounded-lg overflow-hidden ${
            orientation === 'landscape' ? 'w-full max-w-[820px]' : 'w-full max-w-[620px]'
          }`}
        >
          {/* Book Header */}
          <div className="bg-[#0A2259] text-white px-6 py-4 border-b-2 border-[#EAB308] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandEmblem className="w-10 h-10 sm:w-12 sm:h-12 shrink-0" />
              <div>
                <div className="text-base font-bold tracking-tight">DAILY PERFORMANCE REPORT</div>
                <div className="text-xs text-slate-300">
                  {companyName} · Format Buku {orientation === 'landscape' ? '21 × 16 cm' : '16 × 21 cm'}
                </div>
              </div>
            </div>
            <div className="text-right text-xs">
              <div className="font-semibold text-amber-300">Periode: {dateRange.label}</div>
              <div className="text-slate-300">
                Petugas: {selectedOfficerName} · {selectedTeamName}
              </div>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {visibleCategories.map((cat, idx) => {
              const catEntries = filteredEntries.filter((e) => e.category_id === cat.id);
              const totalNum = catEntries.reduce((acc, e) => acc + (e.numeric_value || 0), 0);

              return (
                <div key={cat.id} className="space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
                    <h3 className="text-sm font-bold text-[#0A2259]">
                      {idx + 1}. {cat.name}
                    </h3>
                    <span className="text-xs text-slate-600 font-mono tabular-nums">
                      {catEntries.length} entri · Total: {cat.slug === 'akuisisi' ? formatNumber(totalNum) : formatRupiah(totalNum)}
                    </span>
                  </div>

                  <table className="w-full text-xs border-collapse border border-slate-300">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800">
                        <th className="border border-slate-300 px-2 py-1.5 text-left w-8">No.</th>
                        <th className="border border-slate-300 px-2 py-1.5 text-left">Tanggal</th>
                        {cat.fields.map((f) => (
                          <th
                            key={f.id}
                            className={`border border-slate-300 px-2 py-1.5 ${
                              f.field_type === 'currency' || f.field_type === 'number' ? 'text-right' : 'text-left'
                            }`}
                          >
                            {f.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {catEntries.map((entry, rowIdx) => (
                        <tr key={entry.id}>
                          <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums text-slate-600">
                            {rowIdx + 1}
                          </td>
                          <td className="border border-slate-300 px-2 py-1.5 font-mono tabular-nums whitespace-nowrap">
                            {formatDateID(entry.entry_date)}
                          </td>
                          {cat.fields.map((f) => {
                            const raw = entry.values[f.field_key] || '-';
                            return (
                              <td
                                key={f.id}
                                className={`border border-slate-300 px-2 py-1.5 ${
                                  f.field_type === 'currency' || f.field_type === 'number'
                                    ? 'text-right font-mono tabular-nums'
                                    : 'text-left'
                                }`}
                              >
                                {f.field_type === 'currency' && raw !== '-' ? formatRupiah(raw) : raw}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {catEntries.length === 0 && (
                        <tr>
                          <td colSpan={cat.fields.length + 2} className="border border-slate-300 px-3 py-4 text-center text-slate-400">
                            Tidak ada catatan aktivitas pada periode ini
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })}

            {/* Physical Book Signature Row */}
            <div className="pt-4 grid grid-cols-2 gap-8 text-xs text-slate-700">
              <div className="text-center">
                <div>Dibuat oleh Petugas,</div>
                <div className="h-12" />
                <div className="border-t border-slate-400 mx-8 pt-1 font-semibold">{selectedOfficerName}</div>
              </div>
              <div className="text-center">
                <div>Diperiksa & Disetujui Pimpinan,</div>
                <div className="h-12" />
                <div className="border-t border-slate-400 mx-8 pt-1 font-semibold">Supervisor / Pimpinan</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
