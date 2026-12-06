export function todayISO(): string {
  const now = new Date();
  const tzOffset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffset).toISOString().slice(0, 10);
}

export function formatRupiah(value: number | string | undefined | null): string {
  const num = typeof value === 'string' ? Number(value.replace(/[^0-9.-]/g, '')) : Number(value);
  if (!Number.isFinite(num)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatNumber(value: number | string | undefined | null): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('id-ID').format(num);
}

export function formatDateID(iso: string | null | undefined): string {
  if (!iso) return '-';
  const datePart = iso.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  const [y, m, d] = parts.map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDateShort(iso: string): string {
  const parts = iso.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3) return iso;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDateTimeID(iso: string | null | undefined): string {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function translateReportStatus(status: string): string {
  switch (status) {
    case 'Draft':
      return 'Draft';
    case 'Submitted':
      return 'Terkirim';
    case 'Under Review':
      return 'Diperiksa';
    case 'Approved':
      return 'Disetujui';
    case 'Revision Required':
      return 'Perlu Revisi';
    default:
      return status;
  }
}

export function getStatusTextClass(status: string): string {
  const s = status.toLowerCase();
  if (s.includes('berhasil') || s.includes('approved') || s.includes('disetujui')) {
    return 'text-emerald-700';
  }
  if (s.includes('revisi') || s.includes('revision') || s.includes('belum') || s.includes('tidak lanjut')) {
    return 'text-red-700';
  }
  if (s.includes('janji') || s.includes('follow') || s.includes('kunjungan') || s.includes('review') || s.includes('pengajuan')) {
    return 'text-amber-700';
  }
  if (s.includes('submitted') || s.includes('terkirim') || s.includes('prospek')) {
    return 'text-blue-700';
  }
  return 'text-slate-700';
}

export interface PasswordStrengthResult {
  valid: boolean;
  uppercaseCount: number;
  lowercaseCount: number;
  digitCount: number;
  symbolCount: number;
  hasMinUppercase: boolean;
  hasMinLowercase: boolean;
  hasMinDigits: boolean;
  hasMinSymbols: boolean;
  hasMinLength: boolean;
  errorMessage: string | null;
}

export function validatePasswordStrength(password: string): PasswordStrengthResult {
  const uppercaseCount = (password.match(/[A-Z]/g) || []).length;
  const lowercaseCount = (password.match(/[a-z]/g) || []).length;
  const digitCount = (password.match(/[0-9]/g) || []).length;
  const symbolCount = (password.match(/[^A-Za-z0-9\s]/g) || []).length;

  const hasMinUppercase = uppercaseCount >= 1;
  const hasMinLowercase = lowercaseCount >= 1;
  const hasMinDigits = digitCount >= 1;
  const hasMinSymbols = symbolCount >= 1;
  const hasMinLength = password.length >= 6;

  const valid = hasMinUppercase && hasMinLowercase && hasMinDigits && hasMinSymbols && hasMinLength;
  const missing: string[] = [];
  if (!hasMinUppercase) missing.push('huruf besar (A-Z)');
  if (!hasMinLowercase) missing.push('huruf kecil (a-z)');
  if (!hasMinDigits) missing.push('angka (0-9)');
  if (!hasMinSymbols) missing.push('simbol (!@#$...)');
  if (!hasMinLength) missing.push('minimal 6 karakter');

  return {
    valid,
    uppercaseCount,
    lowercaseCount,
    digitCount,
    symbolCount,
    hasMinUppercase,
    hasMinLowercase,
    hasMinDigits,
    hasMinSymbols,
    hasMinLength,
    errorMessage: valid ? null : `Kata sandi harus mengandung ${missing.join(', ')}.`,
  };
}
