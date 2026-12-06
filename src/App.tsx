import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Bell,
  ClipboardCheck,
  FileText,
  Home,
  Layers,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  Shield,
  Sliders,
  Target,
  TrendingUp,
  User,
  Users,
  Wallet,
  WifiOff,
} from 'lucide-react';
import {
  AppSettingsView,
  ProfileHubView,
  TargetsView,
  TeamsManagementView,
  UsersManagementView,
} from './components/AdminManagementViews';
import { ApprovalsView } from './components/ApprovalsView';
import { AuthScreen } from './components/AuthScreen';
import { BrandEmblem, PWAInstallButton } from './components/BrandEmblem';
import { CategoryModuleView } from './components/CategoryModuleView';
import { DashboardView } from './components/DashboardView';
import { RecapExportView } from './components/RecapExportView';
import { TemplateBuilderView } from './components/TemplateBuilderView';
import { apiRequest } from './lib/api';
import { signOutFirebase } from './lib/firebase';
import { todayISO } from './lib/format';
import { enqueueOfflineEntry, getOfflineQueue, removeOfflineEntries } from './lib/offlineSync';
import { useOnlineStatus } from './lib/pwa';
import type {
  ActivityLogItem,
  AppRoute,
  AuthUser,
  DailyReport,
  DashboardSummary,
  NotificationItem,
  OfflineQueueItem,
  ProductItem,
  ReportCategory,
  ReportEntry,
  TargetItem,
  TeamItem,
  UserDirectoryItem,
} from './types';

export default function App() {
  const isOnline = useOnlineStatus();

  const [checkingBootstrap, setCheckingBootstrap] = useState(true);
  const [hasRegisteredUsers, setHasRegisteredUsers] = useState(false);

  // Auth token kept strictly in React memory
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [selectedCustomCategoryId, setSelectedCustomCategoryId] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>(todayISO());

  // App Data
  const [categories, setCategories] = useState<ReportCategory[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [entries, setEntries] = useState<ReportEntry[]>([]);
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [targets, setTargets] = useState<TargetItem[]>([]);
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [usersDirectory, setUsersDirectory] = useState<UserDirectoryItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});

  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    apiRequest<{ hasRegisteredUsers: boolean }>('/api/auth/bootstrap-status')
      .then((res) => setHasRegisteredUsers(res.hasRegisteredUsers))
      .catch(() => setHasRegisteredUsers(false))
      .finally(() => setCheckingBootstrap(false));

    getOfflineQueue().then(setOfflineQueue).catch(() => {});
  }, []);

  const loadWorkspaceData = useCallback(
    async (authToken: string, _activeUser: AuthUser, dashDate: string) => {
      setLoadingData(true);
      try {
        const [catRes, sumRes, entRes, repRes, tgtRes, teamRes, usrRes, prodRes, notifRes, setRes, logRes] =
          await Promise.all([
            apiRequest<{ categories: ReportCategory[] }>('/api/categories', { token: authToken }),
            apiRequest<DashboardSummary>(`/api/dashboard/summary?date=${dashDate}`, { token: authToken }),
            apiRequest<{ entries: ReportEntry[] }>('/api/entries', { token: authToken }),
            apiRequest<{ reports: DailyReport[] }>('/api/reports', { token: authToken }),
            apiRequest<{ targets: TargetItem[] }>('/api/targets', { token: authToken }),
            apiRequest<{ teams: TeamItem[] }>('/api/teams', { token: authToken }),
            apiRequest<{ users: UserDirectoryItem[] }>('/api/users', { token: authToken }),
            apiRequest<{ products: ProductItem[] }>('/api/products', { token: authToken }),
            apiRequest<{ notifications: NotificationItem[] }>('/api/notifications', { token: authToken }),
            apiRequest<{ settings: Record<string, string> }>('/api/settings', { token: authToken }),
            apiRequest<{ logs: ActivityLogItem[] }>('/api/activity-logs', { token: authToken }),
          ]);

        setCategories(catRes.categories);
        setSummary(sumRes);
        setEntries(entRes.entries);
        setReports(repRes.reports);
        setTargets(tgtRes.targets);
        setTeams(teamRes.teams);
        setUsersDirectory(usrRes.users);
        setProducts(prodRes.products);
        setNotifications(notifRes.notifications);
        setSettings(setRes.settings);
        setActivityLogs(logRes.logs);
      } catch (err) {
        if (err instanceof Error && err.message.includes('Sesi')) {
          setToken(null);
          setUser(null);
        }
      } finally {
        setLoadingData(false);
      }
    },
    []
  );

  useEffect(() => {
    if (token && user) {
      loadWorkspaceData(token, user, selectedDate);
    }
  }, [token, user, selectedDate, loadWorkspaceData]);

  const handleSyncOfflineQueue = useCallback(async () => {
    if (!token || !user || !isOnline || syncing) return;
    const queued = await getOfflineQueue();
    if (queued.length === 0) return;

    setSyncing(true);
    try {
      const res = await apiRequest<{
        results: Array<{ client_uuid: string; status: 'synced' | 'deduplicated' | 'error' }>;
      }>('/api/sync/batch', {
        method: 'POST',
        token,
        body: { items: queued },
      });

      const doneIds = res.results
        .filter((r) => r.status === 'synced' || r.status === 'deduplicated')
        .map((r) => r.client_uuid);

      await removeOfflineEntries(doneIds);
      const remaining = await getOfflineQueue();
      setOfflineQueue(remaining);

      if (doneIds.length > 0) {
        showToast(`${doneIds.length} data offline berhasil disinkronkan.`);
        await loadWorkspaceData(token, user, selectedDate);
      }
    } catch {
      // Keep items safely in IndexedDB until connectivity stabilizes
    } finally {
      setSyncing(false);
    }
  }, [token, user, isOnline, syncing, selectedDate, loadWorkspaceData, showToast]);

  useEffect(() => {
    if (isOnline && token && offlineQueue.length > 0) {
      handleSyncOfflineQueue();
    }
  }, [isOnline, token, offlineQueue.length, handleSyncOfflineQueue]);

  const handleSaveEntry = async (payload: {
    id?: string;
    category_id: string;
    entry_date: string;
    values: Record<string, string>;
    attachment?: { file_name: string; mime_type: string; data_url: string } | null;
  }) => {
    if (!token || !user) return;
    const cat = categories.find((c) => c.id === payload.category_id);

    if (!isOnline && !payload.id) {
      const titleKey =
        cat?.fields.find((f) => f.field_type === 'text' || f.field_key.includes('nama'))?.field_key ||
        cat?.fields[0]?.field_key ||
        '';
      const item: OfflineQueueItem = {
        client_uuid: crypto.randomUUID(),
        category_id: payload.category_id,
        category_slug: cat?.slug || 'custom',
        category_name: cat?.name || 'Aktivitas',
        entry_date: payload.entry_date,
        title: String(payload.values[titleKey] || 'Aktivitas Offline'),
        values: payload.values,
        attachment: payload.attachment,
        created_at: new Date().toISOString(),
      };
      await enqueueOfflineEntry(item);
      setOfflineQueue(await getOfflineQueue());
      showToast('Tersimpan di penyimpanan lokal (akan otomatis disinkronkan saat online).');
      return;
    }

    if (payload.id) {
      await apiRequest(`/api/entries/${payload.id}`, {
        method: 'PATCH',
        token,
        body: { entry_date: payload.entry_date, values: payload.values },
      });
      showToast('Data aktivitas berhasil diperbarui.');
    } else {
      await apiRequest('/api/entries', {
        method: 'POST',
        token,
        body: {
          client_uuid: crypto.randomUUID(),
          category_id: payload.category_id,
          entry_date: payload.entry_date,
          values: payload.values,
          attachment: payload.attachment,
        },
      });
      showToast('Data aktivitas berhasil disimpan.');
    }

    await loadWorkspaceData(token, user, selectedDate);
  };

  const handleDeleteEntry = async (id: string) => {
    if (!token || !user) return;
    await apiRequest(`/api/entries/${id}`, { method: 'DELETE', token });
    showToast('Data aktivitas dihapus.');
    await loadWorkspaceData(token, user, selectedDate);
  };

  const handleSubmitDailyReport = async () => {
    if (!token || !user) return;
    setSubmittingReport(true);
    try {
      await apiRequest('/api/reports/ensure-and-submit', {
        method: 'POST',
        token,
        body: { report_date: selectedDate },
      });
      showToast('Laporan harian berhasil dikirim ke Pimpinan / Supervisor.');
      await loadWorkspaceData(token, user, selectedDate);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim laporan.');
    } finally {
      setSubmittingReport(false);
    }
  };

  const activeCategoryObj = useMemo(() => {
    if (route === 'pipeline') return categories.find((c) => c.slug === 'pipeline') || null;
    if (route === 'collection') return categories.find((c) => c.slug === 'collection') || null;
    if (route === 'akuisisi') return categories.find((c) => c.slug === 'akuisisi') || null;
    if (route === 'custom_category' && selectedCustomCategoryId) {
      return categories.find((c) => c.id === selectedCustomCategoryId) || null;
    }
    return null;
  }, [route, categories, selectedCustomCategoryId]);

  const customCategories = useMemo(
    () => categories.filter((c) => !['pipeline', 'collection', 'akuisisi'].includes(c.slug) && c.is_active),
    [categories]
  );

  const unreadNotifCount = notifications.filter((n) => !n.is_read).length;

  const pageTitle = useMemo(() => {
    switch (route) {
      case 'dashboard':
        return 'Beranda Kinerja';
      case 'pipeline':
        return 'Pipeline Data Lead Kum Kur';
      case 'collection':
        return 'Collection / Penagihan';
      case 'akuisisi':
        return 'Akuisisi';
      case 'custom_category':
        return activeCategoryObj?.name || 'Kategori Kustom';
      case 'rekap':
        return 'Rekap & Ekspor Laporan';
      case 'approvals':
        return 'Persetujuan Laporan';
      case 'templates':
        return 'Pengaturan Template';
      case 'targets':
        return 'Target dan Realisasi';
      case 'users':
        return 'Data Pengguna';
      case 'teams':
        return 'Data Tim';
      case 'settings':
        return 'Pengaturan Aplikasi';
      case 'profile':
        return 'Profil & Menu';
      default:
        return 'Daily Performance Report';
    }
  }, [route, activeCategoryObj]);

  if (checkingBootstrap) {
    return (
      <div className="min-h-screen bg-[#0A2259] text-white flex flex-col items-center justify-center p-6">
        <BrandEmblem className="w-14 h-14 mb-4" />
        <div className="text-sm font-medium text-slate-300">Memuat Daily Performance Report...</div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthScreen
        hasRegisteredUsers={hasRegisteredUsers}
        onAuthenticated={(newToken, authUser) => {
          setToken(newToken);
          setUser(authUser);
          setHasRegisteredUsers(true);
          setRoute('dashboard');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Navy Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0A2259] text-white border-r border-[#1A46A3]">
        <div className="px-5 py-4 border-b border-white/10 flex items-center gap-3">
          <BrandEmblem className="w-11 h-11 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight truncate">Daily Performance</div>
            <div className="text-[11px] text-amber-300 truncate">Water Bumblebee 11298</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          {/* Core Modules */}
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400">Aktivitas Utama</div>
            {[
              { id: 'dashboard' as AppRoute, label: 'Dashboard', icon: LayoutDashboard },
              { id: 'pipeline' as AppRoute, label: 'Pipeline Lead', icon: TrendingUp },
              { id: 'collection' as AppRoute, label: 'Collection', icon: Wallet },
              { id: 'akuisisi' as AppRoute, label: 'Akuisisi', icon: Award },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  route === item.id
                    ? 'bg-[#0E4FC4] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}

            {customCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedCustomCategoryId(cat.id);
                  setRoute('custom_category');
                }}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  route === 'custom_category' && selectedCustomCategoryId === cat.id
                    ? 'bg-[#0E4FC4] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Layers className="w-4 h-4 shrink-0" />
                <span className="truncate">{cat.name}</span>
              </button>
            ))}
          </div>

          {/* Laporan & Evaluasi */}
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400">Laporan & Evaluasi</div>
            {[
              { id: 'rekap' as AppRoute, label: 'Rekap Laporan', icon: FileText },
              { id: 'approvals' as AppRoute, label: 'Persetujuan Laporan', icon: ClipboardCheck },
              { id: 'targets' as AppRoute, label: 'Target & Realisasi', icon: Target },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  route === item.id
                    ? 'bg-[#0E4FC4] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>

          {/* Pengaturan & Kelola */}
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold text-slate-400">Kelola Sistem</div>
            {[
              { id: 'templates' as AppRoute, label: 'Pengaturan Template', icon: Sliders },
              { id: 'users' as AppRoute, label: 'Data Pengguna', icon: Shield },
              { id: 'teams' as AppRoute, label: 'Data Tim', icon: Users },
              { id: 'settings' as AppRoute, label: 'Pengaturan Aplikasi', icon: Settings },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  route === item.id
                    ? 'bg-[#0E4FC4] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </nav>

        {/* Bottom Profile & Logout */}
        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">{user.name}</div>
              <div className="text-[11px] text-slate-300 truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                void signOutFirebase();
                setToken(null);
                setUser(null);
              }}
              title="Keluar"
              className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandEmblem className="w-9 h-9 lg:hidden shrink-0" />
            <div className="text-sm sm:text-base font-bold text-slate-900 truncate whitespace-nowrap">{pageTitle}</div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {(!isOnline || offlineQueue.length > 0) && (
              <button
                type="button"
                onClick={handleSyncOfflineQueue}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs font-semibold text-amber-800 whitespace-nowrap"
              >
                {!isOnline ? <WifiOff className="w-3.5 h-3.5" /> : <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />}
                <span>
                  {!isOnline
                    ? `Offline (${offlineQueue.length})`
                    : syncing
                    ? 'Menyinkronkan...'
                    : `Sinkron (${offlineQueue.length})`}
                </span>
              </button>
            )}

            <PWAInstallButton compact />

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={async () => {
                  setShowNotifPanel((v) => !v);
                  if (!showNotifPanel && unreadNotifCount > 0 && token) {
                    await apiRequest('/api/notifications/read-all', { method: 'POST', token });
                    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
                  }
                }}
                aria-label="Notifikasi"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-slate-600 hover:bg-slate-100 min-h-[40px]"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="text-[11px] font-bold font-mono tabular-nums text-[#0E4FC4]">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {showNotifPanel && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-lg border border-slate-200 bg-white shadow-lg p-4 z-50">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-900">Notifikasi Status Laporan</span>
                    <button
                      type="button"
                      onClick={() => setShowNotifPanel(false)}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Tutup
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">Belum ada notifikasi baru.</p>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="py-2.5 text-xs">
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <div className="mt-0.5 text-slate-600">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setRoute('profile')}
              className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap min-h-[40px]"
            >
              <User className="w-3.5 h-3.5 text-[#0A2259]" />
              <span>{user.name.split(' ')[0]}</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {route === 'dashboard' && (
            <DashboardView
              user={user}
              summary={summary}
              loading={loadingData}
              selectedDate={selectedDate}
              onChangeDate={setSelectedDate}
              onNavigate={(r) => setRoute(r)}
              onSubmitDailyReport={handleSubmitDailyReport}
              submittingReport={submittingReport}
            />
          )}

          {(route === 'pipeline' || route === 'collection' || route === 'akuisisi' || route === 'custom_category') &&
            activeCategoryObj && (
              <CategoryModuleView
                user={user}
                category={activeCategoryObj}
                entries={entries}
                offlineQueue={offlineQueue}
                usersDirectory={usersDirectory}
                products={products}
                isOnline={isOnline}
                onSaveEntry={handleSaveEntry}
                onDeleteEntry={handleDeleteEntry}
                onSubmitDailyReport={handleSubmitDailyReport}
              />
            )}

          {route === 'rekap' && (
            <RecapExportView
              user={user}
              categories={categories}
              entries={entries}
              usersDirectory={usersDirectory}
              teams={teams}
              companyName={settings.company_name || 'Daily Performance Report'}
            />
          )}

          {route === 'approvals' && (
            <ApprovalsView
              user={user}
              token={token}
              reports={reports}
              onRefresh={() => loadWorkspaceData(token, user, selectedDate)}
            />
          )}

          {route === 'targets' && (
            <TargetsView
              user={user}
              token={token}
              targets={targets}
              categoryStats={summary?.categoryStats || []}
              onRefresh={() => loadWorkspaceData(token, user, selectedDate)}
            />
          )}

          {route === 'templates' && (
            <TemplateBuilderView
              token={token}
              categories={categories}
              onRefresh={() => loadWorkspaceData(token, user, selectedDate)}
            />
          )}

          {route === 'users' && (
            <UsersManagementView
              token={token}
              users={usersDirectory}
              teams={teams}
              onRefresh={() => loadWorkspaceData(token, user, selectedDate)}
            />
          )}

          {route === 'teams' && (
            <TeamsManagementView
              token={token}
              teams={teams}
              onRefresh={() => loadWorkspaceData(token, user, selectedDate)}
            />
          )}

          {route === 'settings' && (
            <AppSettingsView
              token={token}
              settings={settings}
              products={products}
              logs={activityLogs}
              onRefresh={() => loadWorkspaceData(token, user, selectedDate)}
            />
          )}

          {route === 'profile' && (
            <ProfileHubView
              user={user}
              offlineQueue={offlineQueue}
              isOnline={isOnline}
              onSyncNow={handleSyncOfflineQueue}
              onNavigate={(r) => setRoute(r)}
              onLogout={() => {
                void signOutFirebase();
                setToken(null);
                setUser(null);
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Mobile"
        className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {(
            [
              { id: 'dashboard', label: 'Beranda', icon: Home },
              { id: 'pipeline', label: 'Pipeline', icon: TrendingUp },
              { id: 'collection', label: 'Collection', icon: Wallet },
              { id: 'akuisisi', label: 'Akuisisi', icon: Award },
              { id: 'profile', label: 'Profil', icon: User },
            ] as Array<{ id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((tab) => {
            const active = route === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoute(tab.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors ${
                  active ? 'text-[#0E4FC4]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <tab.icon className="w-5 h-5" />
                <span className="mt-1 text-[10px] font-semibold tracking-tight">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Feedback */}
      {toast && (
        <div className="no-print fixed bottom-20 lg:bottom-6 right-4 z-50 rounded-lg bg-[#0A2259] text-white px-4 py-3 text-xs font-semibold shadow-lg border border-[#1A46A3] max-w-sm">
          {toast}
        </div>
      )}
    </div>
  );
}
