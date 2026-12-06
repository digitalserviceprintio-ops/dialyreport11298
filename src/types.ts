export type UserRole = 'user';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  username: string;
  role: UserRole;
  role_label: string;
  team_id: string | null;
  team_name: string | null;
  position: string;
}

export type FieldType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'time'
  | 'dropdown'
  | 'checkbox'
  | 'textarea'
  | 'status';

export interface ReportField {
  id: string;
  category_id: string;
  field_key: string;
  label: string;
  field_type: FieldType;
  is_required: boolean;
  options: string[];
  placeholder: string;
  display_mode: string;
  sort_order: number;
}

export interface ReportCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  is_system: boolean;
  rows_per_page: number;
  sort_order: number;
  is_active: boolean;
  fields: ReportField[];
}

export interface AttachmentItem {
  id: string;
  file_name: string;
  mime_type: string;
  data_url: string;
  created_at: string;
}

export interface ReportEntry {
  id: string;
  client_uuid?: string | null;
  report_id: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  user_id: string;
  user_name: string;
  team_id: string | null;
  team_name: string | null;
  entry_date: string;
  title: string;
  status_value: string;
  numeric_value: number;
  secondary_numeric_value: number;
  report_status: ReportStatus;
  values: Record<string, string>;
  attachments: AttachmentItem[];
  created_at: string;
  updated_at: string;
  is_offline_pending?: boolean;
}

export type ReportStatus = 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Revision Required';

export interface DailyReport {
  id: string;
  user_id: string;
  user_name: string;
  user_position: string;
  team_id: string | null;
  team_name: string | null;
  report_date: string;
  status: ReportStatus;
  summary_note: string;
  entry_count: number;
  pipeline_total?: number;
  collection_total?: number;
  akuisisi_total?: number;
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  updated_at: string;
}

export interface ApprovalRecord {
  id: string;
  report_id: string;
  actor_id: string;
  actor_name: string;
  from_status: string;
  to_status: string;
  note: string;
  created_at: string;
}

export interface CategoryStat {
  category_id: string;
  slug: string;
  name: string;
  count: number;
  total_value: number;
  target_count: number;
  target_amount: number;
  achievement_pct: number;
}

export interface TrendPoint {
  date: string;
  pipeline: number;
  collection: number;
  akuisisi: number;
  lainnya: number;
}

export interface TeamRanking {
  id: string;
  name: string;
  region: string;
  total_activities: number;
  pipeline_nominal: number;
  collection_nominal: number;
}

export interface DashboardSummary {
  date: string;
  categoryStats: CategoryStat[];
  trend: TrendPoint[];
  recentReports: DailyReport[];
  teamRanking: TeamRanking[];
}

export interface TargetItem {
  id: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  period_type: string;
  target_count: number;
  target_amount: number;
}

export interface TeamItem {
  id: string;
  name: string;
  region: string;
  leader_name: string;
  member_count: number;
}

export interface UserDirectoryItem {
  id: string;
  name: string;
  email?: string;
  username?: string;
  role: UserRole;
  role_label: string;
  team_id: string | null;
  team_name: string | null;
  position: string;
  is_active?: number;
  has_password?: number;
}

export interface ProductItem {
  id: string;
  code: string;
  name: string;
  category: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning';
  related_report_id: string | null;
  is_read: number;
  created_at: string;
}

export interface ActivityLogItem {
  id: string;
  user_name: string;
  action: string;
  entity_type: string;
  detail: string;
  created_at: string;
}

export interface OfflineQueueItem {
  client_uuid: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  entry_date: string;
  title: string;
  values: Record<string, string>;
  attachment?: { file_name: string; mime_type: string; data_url: string } | null;
  created_at: string;
}

export type AppRoute =
  | 'dashboard'
  | 'pipeline'
  | 'collection'
  | 'akuisisi'
  | 'custom_category'
  | 'rekap'
  | 'approvals'
  | 'templates'
  | 'targets'
  | 'users'
  | 'teams'
  | 'settings'
  | 'profile';
