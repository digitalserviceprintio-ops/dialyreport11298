import React, { useState } from 'react';
import { CheckCircle2, Clock, Eye, RotateCcw, Send, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateID, formatDateTimeID, formatRupiah, getStatusTextClass, translateReportStatus } from '../lib/format';
import type { ApprovalRecord, AuthUser, DailyReport, ReportStatus } from '../types';

interface ApprovalsViewProps {
  user: AuthUser;
  token: string;
  reports: DailyReport[];
  onRefresh: () => Promise<void>;
}

export const ApprovalsView: React.FC<ApprovalsViewProps> = ({ user, token, reports, onRefresh }) => {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [selectedReport, setSelectedReport] = useState<DailyReport | null>(null);
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [note, setNote] = useState('');
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canApprove = true;

  const filtered = reports.filter((r) => (!statusFilter ? true : r.status === statusFilter));

  const openDetail = async (rep: DailyReport) => {
    setSelectedReport(rep);
    setNote('');
    setError(null);
    setLoadingTimeline(true);
    try {
      const res = await apiRequest<{ report: DailyReport; approvals: ApprovalRecord[] }>(`/api/reports/${rep.id}`, {
        token,
      });
      setApprovals(res.approvals);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat riwayat persetujuan.');
    } finally {
      setLoadingTimeline(false);
    }
  };

  const handleStatusChange = async (toStatus: ReportStatus) => {
    if (!selectedReport) return;
    setActing(true);
    setError(null);
    try {
      await apiRequest(`/api/reports/${selectedReport.id}/status`, {
        method: 'POST',
        token,
        body: { to_status: toStatus, note },
      });
      await onRefresh();
      const refreshed = await apiRequest<{ report: DailyReport; approvals: ApprovalRecord[] }>(
        `/api/reports/${selectedReport.id}`,
        { token }
      );
      setSelectedReport(refreshed.report);
      setApprovals(refreshed.approvals);
      setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status laporan.');
    } finally {
      setActing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Persetujuan Laporan Harian</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Alur persetujuan berjenjang: Draft → Terkirim → Diperiksa → Disetujui / Perlu Revisi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200">
          {[
            { val: '', label: 'Semua' },
            { val: 'Submitted', label: 'Terkirim' },
            { val: 'Under Review', label: 'Diperiksa' },
            { val: 'Approved', label: 'Disetujui' },
            { val: 'Revision Required', label: 'Revisi' },
            { val: 'Draft', label: 'Draft' },
          ].map((tab) => (
            <button
              key={tab.val}
              type="button"
              onClick={() => setStatusFilter(tab.val)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                statusFilter === tab.val ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Reports List */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#0A2259] text-white">
              <tr>
                <th className="py-3 px-4 text-left text-xs font-semibold">Tanggal</th>
                <th className="py-3 px-4 text-left text-xs font-semibold">Petugas</th>
                <th className="py-3 px-4 text-right text-xs font-semibold">Entri</th>
                <th className="py-3 px-4 text-right text-xs font-semibold">Total Pipeline</th>
                <th className="py-3 px-4 text-right text-xs font-semibold">Total Collection</th>
                <th className="py-3 px-4 text-left text-xs font-semibold">Status</th>
                <th className="py-3 px-4 text-right text-xs font-semibold">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((rep) => (
                <tr key={rep.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                    {formatDateID(rep.report_date)}
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{rep.user_name}</div>
                    <div className="text-xs text-slate-500">
                      {rep.team_name || 'Umum'}
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-800">
                    {rep.entry_count}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {formatRupiah(rep.pipeline_total || 0)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {formatRupiah(rep.collection_total || 0)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className={`text-xs font-bold ${getStatusTextClass(rep.status)}`}>
                      {translateReportStatus(rep.status)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDetail(rep)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[36px]"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Periksa</span>
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    Tidak ada laporan pada filter status ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review & Approval Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-xl sm:rounded-xl bg-white border border-slate-200 shadow-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Pemeriksaan Laporan · {formatDateID(selectedReport.report_date)}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedReport.user_name} · {selectedReport.team_name || 'Umum'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="p-2 text-slate-400 hover:text-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>
              )}

              <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3.5 text-xs">
                <div>
                  <div className="text-slate-500">Status Saat Ini</div>
                  <div className={`mt-1 font-bold ${getStatusTextClass(selectedReport.status)}`}>
                    {translateReportStatus(selectedReport.status)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Jumlah Entri</div>
                  <div className="mt-1 font-mono font-bold text-slate-900">{selectedReport.entry_count} aktivitas</div>
                </div>
                <div>
                  <div className="text-slate-500">Pembaruan</div>
                  <div className="mt-1 font-mono text-slate-700">{formatDateTimeID(selectedReport.updated_at)}</div>
                </div>
              </div>

              {/* Action Controls */}
              <div className="space-y-3">
                  <label className="block text-xs font-semibold text-slate-700">Catatan Pemeriksaan / Tindak Lanjut</label>
                  <textarea
                    rows={2}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Tambahkan catatan persetujuan atau arahan revisi..."
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-[#0E4FC4] focus:outline-none"
                  />

                  <div className="flex flex-wrap gap-2">
                    {(selectedReport.status === 'Draft' || selectedReport.status === 'Revision Required') && (
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => handleStatusChange('Submitted')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E4FC4] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0A3FA0] min-h-[44px]"
                      >
                        <Send className="w-4 h-4" />
                        <span>Kirim ke Pimpinan</span>
                      </button>
                    )}

                    {canApprove && (
                      <>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => handleStatusChange('Under Review')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 min-h-[44px]"
                        >
                          <Clock className="w-4 h-4 text-[#0E4FC4]" />
                          <span>Tandai Diperiksa</span>
                        </button>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => handleStatusChange('Revision Required')}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 hover:bg-red-100 min-h-[44px]"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Minta Revisi</span>
                        </button>
                        <button
                          type="button"
                          disabled={acting}
                          onClick={() => handleStatusChange('Approved')}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 min-h-[44px]"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Setujui Laporan</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

              {/* Audit Timeline */}
              <div>
                <h4 className="text-xs font-bold text-slate-700 mb-3">Riwayat Perubahan Status</h4>
                {loadingTimeline ? (
                  <p className="text-xs text-slate-500">Memuat riwayat...</p>
                ) : approvals.length === 0 ? (
                  <p className="text-xs text-slate-500">Belum ada riwayat perubahan status.</p>
                ) : (
                  <div className="space-y-3 border-t border-slate-100 pt-3">
                    {approvals.map((app) => (
                      <div key={app.id} className="flex items-start justify-between gap-3 text-xs">
                        <div>
                          <div className="font-semibold text-slate-900">
                            {app.actor_name} ·{' '}
                            <span className={getStatusTextClass(app.to_status)}>
                              {translateReportStatus(app.to_status)}
                            </span>
                          </div>
                          {app.note && <div className="mt-0.5 text-slate-600">{app.note}</div>}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          {formatDateTimeID(app.created_at)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
