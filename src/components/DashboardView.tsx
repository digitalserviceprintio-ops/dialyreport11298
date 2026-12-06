import React, { useState } from 'react';
import { ChevronRight, Plus, Send } from 'lucide-react';
import {
  formatDateID,
  formatDateShort,
  formatNumber,
  formatRupiah,
  getStatusTextClass,
  translateReportStatus,
} from '../lib/format';
import type { AppRoute, AuthUser, DashboardSummary } from '../types';

interface DashboardViewProps {
  user: AuthUser;
  summary: DashboardSummary | null;
  loading: boolean;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  onNavigate: (route: AppRoute, customSlug?: string) => void;
  onSubmitDailyReport: () => Promise<void>;
  submittingReport: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  summary,
  loading,
  selectedDate,
  onChangeDate,
  onNavigate,
  onSubmitDailyReport,
  submittingReport,
}) => {
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);

  const pipelineStat = summary?.categoryStats.find((c) => c.slug === 'pipeline');
  const collectionStat = summary?.categoryStats.find((c) => c.slug === 'collection');
  const akuisisiStat = summary?.categoryStats.find((c) => c.slug === 'akuisisi');

  const avgAchievement = summary?.categoryStats.length
    ? Math.round(
        summary.categoryStats.reduce((acc, c) => acc + Math.min(c.achievement_pct, 150), 0) /
          summary.categoryStats.length
      )
    : 0;

  const trend = summary?.trend || [];
  const maxTrendVal = Math.max(
    4,
    ...trend.map((d) => d.pipeline + d.collection + d.akuisisi + d.lainnya)
  );

  return (
    <div className="space-y-6">
      {/* Clean Editorial Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <div className="text-xs font-medium text-slate-500">
            Ringkasan Kinerja Harian <span aria-hidden="true">·</span> {formatDateID(selectedDate)}
          </div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 tracking-tight text-balance">
            Halo, {user.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            {user.team_name || 'Operasional Harian'} <span aria-hidden="true">·</span> Pantau pencatatan dan realisasi target hari ini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onChangeDate(e.target.value)}
            aria-label="Pilih tanggal dashboard"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-[#0E4FC4] focus:outline-none min-h-[40px] tabular-nums"
          />
          <button
            type="button"
            onClick={onSubmitDailyReport}
            disabled={submittingReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap min-h-[40px] disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-[#0A2259]" />
            <span>{submittingReport ? 'Mengirim...' : 'Kirim Laporan Harian'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pipeline')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E4FC4] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0A3FA0] transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Aktivitas</span>
          </button>
        </div>
      </div>

      {/* Unified 4-Column KPI Ledger Strip */}
      {loading && !summary ? (
        <div className="h-28 rounded-lg border border-slate-200 bg-white animate-pulse" />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden">
          <button
            type="button"
            onClick={() => onNavigate('pipeline')}
            className="text-left p-5 hover:bg-slate-50/70 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">Pipeline Data Lead</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {formatNumber(pipelineStat?.count || 0)}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                Target {formatNumber(pipelineStat?.target_count || 10)}
              </span>
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600 font-mono tabular-nums">
              Limit: {formatRupiah(pipelineStat?.total_value || 0)}
            </div>
            <div className="mt-3 h-1 w-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#0E4FC4]"
                style={{ width: `${Math.min(pipelineStat?.achievement_pct || 0, 100)}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('collection')}
            className="text-left p-5 hover:bg-slate-50/70 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">Collection / Penagihan</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {formatNumber(collectionStat?.count || 0)}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                Target {formatNumber(collectionStat?.target_count || 15)}
              </span>
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600 font-mono tabular-nums">
              Tertagih: {formatRupiah(collectionStat?.total_value || 0)}
            </div>
            <div className="mt-3 h-1 w-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#0A2259]"
                style={{ width: `${Math.min(collectionStat?.achievement_pct || 0, 100)}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('akuisisi')}
            className="text-left p-5 hover:bg-slate-50/70 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">Hasil Akuisisi</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {formatNumber(akuisisiStat?.total_value || akuisisiStat?.count || 0)}
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                Target {formatNumber(akuisisiStat?.target_count || 5)} unit
              </span>
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600 tabular-nums">
              {formatNumber(akuisisiStat?.count || 0)} catatan aktivitas
            </div>
            <div className="mt-3 h-1 w-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#EAB308]"
                style={{ width: `${Math.min(akuisisiStat?.achievement_pct || 0, 100)}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('targets')}
            className="text-left p-5 hover:bg-slate-50/70 transition-colors"
          >
            <div className="text-xs font-semibold text-slate-500">Capaian Target Harian</div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {avgAchievement}%
              </span>
              <span className="text-xs text-slate-500">Realisasi / Target</span>
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {summary?.categoryStats.length || 3} kategori aktif
            </div>
            <div className="mt-3 h-1 w-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-600"
                style={{ width: `${Math.min(avgAchievement, 100)}%` }}
              />
            </div>
          </button>
        </div>
      )}

      {/* Middle Row: 7-Day Activity Chart + Target vs Realisasi Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-7 rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Grafik Aktivitas 7 Hari Terakhir</h2>
              <p className="text-xs text-slate-500">Distribusi pencatatan Pipeline, Collection, dan Akuisisi</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#0E4FC4]" /> Pipeline
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#0A2259]" /> Collection
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#EAB308]" /> Akuisisi
              </span>
            </div>
          </div>

          <div className="relative h-56 flex items-end gap-2 sm:gap-4 pt-6 pb-2 border-b border-slate-200">
            {trend.map((day, idx) => {
              const total = day.pipeline + day.collection + day.akuisisi + day.lainnya;
              const pH = Math.round((day.pipeline / maxTrendVal) * 140);
              const cH = Math.round((day.collection / maxTrendVal) * 140);
              const aH = Math.round(((day.akuisisi + day.lainnya) / maxTrendVal) * 140);
              return (
                <div
                  key={day.date}
                  onMouseEnter={() => setHoveredDay(idx)}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full relative"
                >
                  {hoveredDay === idx && (
                    <div className="absolute -top-2 z-10 rounded bg-[#0A2259] text-white px-2.5 py-1 text-[11px] whitespace-nowrap tabular-nums">
                      {formatDateShort(day.date)}: {total} entri (P:{day.pipeline} · C:{day.collection} · A:{day.akuisisi})
                    </div>
                  )}
                  <div className="w-full max-w-[36px] flex flex-col-reverse items-stretch gap-0.5">
                    {day.pipeline > 0 && (
                      <div style={{ height: `${Math.max(pH, 6)}px` }} className="w-full bg-[#0E4FC4]" />
                    )}
                    {day.collection > 0 && (
                      <div style={{ height: `${Math.max(cH, 6)}px` }} className="w-full bg-[#0A2259]" />
                    )}
                    {(day.akuisisi + day.lainnya) > 0 && (
                      <div style={{ height: `${Math.max(aH, 6)}px` }} className="w-full bg-[#EAB308]" />
                    )}
                    {total === 0 && <div className="h-1 w-full bg-slate-200" />}
                  </div>
                  <span className="mt-2 text-[11px] text-slate-500 font-mono tabular-nums">
                    {formatDateShort(day.date)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Target vs Realisasi Matrix */}
        <div className="xl:col-span-5 rounded-lg border border-slate-200 bg-white p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Target dan Realisasi</h2>
              <p className="text-xs text-slate-500">Perbandingan capaian harian terhadap target</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('targets')}
              className="text-xs font-semibold text-[#0E4FC4] hover:text-[#0A3FA0] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Atur Target</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 text-left font-semibold">Aktivitas</th>
                  <th className="py-2 text-right font-semibold">Target</th>
                  <th className="py-2 text-right font-semibold">Realisasi</th>
                  <th className="py-2 text-right font-semibold">Capaian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(summary?.categoryStats || []).map((c) => (
                  <tr key={c.category_id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-2 font-medium text-slate-800">{c.name}</td>
                    <td className="py-3 text-right font-mono tabular-nums text-slate-600">
                      {formatNumber(c.target_count)}
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatNumber(c.count)}
                    </td>
                    <td
                      className={`py-3 text-right font-mono tabular-nums font-bold ${
                        c.achievement_pct >= 80
                          ? 'text-emerald-700'
                          : c.achievement_pct >= 50
                          ? 'text-amber-700'
                          : 'text-red-700'
                      }`}
                    >
                      {c.achievement_pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Reports & Team Productivity Ranking */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Riwayat Laporan Terbaru</h2>
              <p className="text-xs text-slate-500">Status persetujuan laporan harian</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="text-xs font-semibold text-[#0E4FC4] hover:text-[#0A3FA0] inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Kelola Persetujuan</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 text-left font-semibold">Tanggal</th>
                  <th className="py-2.5 text-left font-semibold">Petugas & Tim</th>
                  <th className="py-2.5 text-right font-semibold">Entri</th>
                  <th className="py-2.5 text-left font-semibold pl-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(summary?.recentReports || []).map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatDateID(rep.report_date)}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-900">{rep.user_name}</div>
                      <div className="text-xs text-slate-500">{rep.team_name || 'Umum'}</div>
                    </td>
                    <td className="py-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {rep.entry_count}
                    </td>
                    <td className="py-3 pl-4 whitespace-nowrap">
                      <span className={`text-xs font-semibold ${getStatusTextClass(rep.status)}`}>
                        {translateReportStatus(rep.status)}
                      </span>
                    </td>
                  </tr>
                ))}
                {(!summary?.recentReports || summary.recentReports.length === 0) && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-slate-500">
                      Belum ada laporan harian yang tercatat.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-4 rounded-lg border border-slate-200 bg-white p-5">
          <div className="mb-4">
            <h2 className="text-base font-bold text-slate-900">Peringkat Aktivitas Tim</h2>
            <p className="text-xs text-slate-500">Total aktivitas tercatat per tim</p>
          </div>

          <div className="divide-y divide-slate-100">
            {(summary?.teamRanking || []).map((team, idx) => (
              <div key={team.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-6 h-6 rounded flex items-center justify-center text-xs font-bold font-mono shrink-0 ${
                      idx === 0
                        ? 'bg-[#EAB308] text-[#0A2259]'
                        : idx === 1
                        ? 'bg-[#0A2259] text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{team.name}</div>
                    <div className="text-xs text-slate-500 truncate">{team.region}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                    {formatNumber(team.total_activities)}
                  </div>
                  <div className="text-[11px] text-slate-500">entri</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
