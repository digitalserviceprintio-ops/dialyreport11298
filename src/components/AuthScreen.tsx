import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  ExternalLink,
  Lock,
  Mail,
  MailCheck,
  RefreshCw,
  User,
  UserPlus,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { PWAInstallButton } from './BrandEmblem';
import {
  auth,
  firebaseProjectId,
  handleEmailVerificationActionIfPresent,
  mapFirebaseAuthError,
  refreshCurrentFirebaseUser,
  registerWithEmailVerification,
  resendVerificationEmail,
  signInWithFirebaseEmail,
  signOutFirebase,
  syncVerifiedUserProfile,
  verificationSenderEmail,
} from '../lib/firebase';
import { validatePasswordStrength } from '../lib/format';
import type { AuthUser } from '../types';

interface AuthScreenProps {
  hasRegisteredUsers: boolean;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

type AuthTab = 'login' | 'register' | 'verify_email';

export const AuthScreen: React.FC<AuthScreenProps> = ({ hasRegisteredUsers, onAuthenticated }) => {
  const [mode, setMode] = useState<AuthTab>(hasRegisteredUsers ? 'login' : 'register');

  // Register fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');

  // Login / password fields
  const [loginEmail, setLoginEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Email verification state
  const [pendingEmail, setPendingEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [providerHelpUrl, setProviderHelpUrl] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const exchangeInFlightRef = useRef(false);
  const pendingMetaRef = useRef({ name: '', username: '' });

  useEffect(() => {
    if (mode !== 'verify_email') {
      setMode(hasRegisteredUsers ? 'login' : 'register');
    }
  }, [hasRegisteredUsers]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (mode !== 'verify_email') return;

    const tryAutoComplete = async () => {
      if (exchangeInFlightRef.current) return;
      try {
        const refreshed = await refreshCurrentFirebaseUser();
        if (refreshed.emailVerified && refreshed.idToken && refreshed.user) {
          await completeVerifiedSession({
            uid: refreshed.user.uid,
            email: refreshed.user.email || pendingEmail,
            displayName: refreshed.user.displayName || pendingMetaRef.current.name,
            usernameHint: pendingMetaRef.current.username,
            idToken: refreshed.idToken,
          });
        }
      } catch {
        // Silent background check; user can still click manual verify button
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void tryAutoComplete();
      }
    };

    window.addEventListener('focus', tryAutoComplete);
    document.addEventListener('visibilitychange', onVisibility);
    const poll = window.setInterval(() => {
      void tryAutoComplete();
    }, 5000);

    return () => {
      window.removeEventListener('focus', tryAutoComplete);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(poll);
    };
  }, [mode, pendingEmail]);

  const completeVerifiedSession = async (params: {
    uid: string;
    email: string;
    displayName: string;
    usernameHint?: string;
    idToken: string;
  }) => {
    if (exchangeInFlightRef.current) return;
    exchangeInFlightRef.current = true;
    try {
      const resolvedName =
        pendingMetaRef.current.name || params.displayName || params.email.split('@')[0];
      const resolvedUsername =
        pendingMetaRef.current.username || params.usernameHint || params.email.split('@')[0];

      try {
        await syncVerifiedUserProfile({
          uid: params.uid,
          name: resolvedName,
          email: params.email,
          username: resolvedUsername,
        });
      } catch {
        // Non-fatal if Firestore offline/rules delay; backend verification proceeds
      }

      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/firebase-session', {
        method: 'POST',
        body: {
          idToken: params.idToken,
          name: resolvedName,
          username: resolvedUsername,
        },
      });
      onAuthenticated(res.token, res.user);
    } finally {
      exchangeInFlightRef.current = false;
    }
  };

  useEffect(() => {
    let mounted = true;
    void handleEmailVerificationActionIfPresent().then(async (handled) => {
      if (!mounted || !handled) return;
      if (auth.currentUser) {
        const refreshed = await refreshCurrentFirebaseUser();
        if (refreshed.emailVerified && refreshed.idToken && refreshed.user) {
          await completeVerifiedSession({
            uid: refreshed.user.uid,
            email: refreshed.user.email || '',
            displayName: refreshed.user.displayName || '',
            idToken: refreshed.idToken,
          });
        } else {
          setInfoMsg('Email berhasil diverifikasi. Silakan masuk menggunakan email dan kata sandi Anda.');
          setMode('login');
        }
      } else {
        setInfoMsg('Email berhasil diverifikasi. Silakan masuk menggunakan email dan kata sandi Anda.');
        setMode('login');
      }
    });

    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!mounted || !fbUser) return;
      if (fbUser.emailVerified && !exchangeInFlightRef.current) {
        try {
          const idToken = await fbUser.getIdToken();
          await completeVerifiedSession({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName || '',
            idToken,
          });
        } catch {
          // Wait for explicit user retry if needed
        }
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const switchMode = (next: AuthTab) => {
    setMode(next);
    setError(null);
    setInfoMsg(null);
    setProviderHelpUrl(null);
    setPassword('');
    setConfirmPassword('');
  };

  const passwordCheck = validatePasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setProviderHelpUrl(null);

    if (mode === 'register') {
      if (!passwordCheck.valid) {
        setError(passwordCheck.errorMessage);
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setLoading(true);
    try {
      if (mode === 'register') {
        pendingMetaRef.current = {
          name: name.trim(),
          username: username.trim(),
        };
        const { user: fbUser, delivery } = await registerWithEmailVerification({
          name,
          email,
          password,
        });
        if (delivery === 'already_verified') {
          const idToken = await fbUser.getIdToken(true);
          await completeVerifiedSession({
            uid: fbUser.uid,
            email: fbUser.email || email.trim().toLowerCase(),
            displayName: fbUser.displayName || name.trim(),
            usernameHint: username.trim(),
            idToken,
          });
          return;
        }
        setPendingEmail(fbUser.email || email.trim().toLowerCase());
        setResendCooldown(60);
        setInfoMsg(
          delivery === 'rate_limited'
            ? `Email verifikasi sebelumnya sudah dikirim dari ${verificationSenderEmail}. Silakan cek kotak masuk, folder Spam, atau Promosi.`
            : `Link verifikasi telah dikirim dari ${verificationSenderEmail}. Silakan cek kotak masuk atau folder Spam.`
        );
        setMode('verify_email');
      } else if (mode === 'login') {
        const fbUser = await signInWithFirebaseEmail(loginEmail, password);
        if (!fbUser.emailVerified) {
          let delivery: 'sent' | 'rate_limited' = 'rate_limited';
          try {
            delivery = await resendVerificationEmail();
          } catch {
            delivery = 'rate_limited';
          }
          setPendingEmail(fbUser.email || loginEmail.trim().toLowerCase());
          setResendCooldown(60);
          setInfoMsg(
            delivery === 'sent'
              ? `Akun belum terverifikasi. Link verifikasi baru baru saja dikirim ke email Anda dari ${verificationSenderEmail}.`
              : `Akun Anda belum terverifikasi. Silakan klik link verifikasi dari ${verificationSenderEmail} di kotak masuk atau folder Spam.`
          );
          setMode('verify_email');
          return;
        }
        const idToken = await fbUser.getIdToken(true);
        await completeVerifiedSession({
          uid: fbUser.uid,
          email: fbUser.email || loginEmail.trim().toLowerCase(),
          displayName: fbUser.displayName || '',
          idToken,
        });
      }
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
      if (mapped.code === 'auth/operation-not-allowed') {
        setProviderHelpUrl(
          `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCheckVerification = async () => {
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const refreshed = await refreshCurrentFirebaseUser();
      if (!refreshed.user) {
        setInfoMsg('Silakan masuk kembali menggunakan email dan kata sandi setelah mengeklik link verifikasi.');
        setMode('login');
        return;
      }
      if (!refreshed.emailVerified || !refreshed.idToken) {
        setError('Email belum terverifikasi. Pastikan Anda sudah membuka email dan mengeklik tautan verifikasi.');
        return;
      }
      await completeVerifiedSession({
        uid: refreshed.user.uid,
        email: refreshed.user.email || pendingEmail,
        displayName: refreshed.user.displayName || pendingMetaRef.current.name,
        usernameHint: pendingMetaRef.current.username,
        idToken: refreshed.idToken,
      });
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (resendCooldown > 0) return;
    setError(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const delivery = await resendVerificationEmail();
      setResendCooldown(60);
      setInfoMsg(
        delivery === 'rate_limited'
          ? `Permintaan kirim ulang dibatasi sementara oleh server email. Cek email terbaru dari ${verificationSenderEmail} di kotak masuk/Spam, atau tunggu 1-2 menit.`
          : `Link verifikasi baru telah dikirim ke ${pendingEmail} dari ${verificationSenderEmail}.`
      );
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setError(mapped.message);
    } finally {
      setLoading(false);
    }
  };

  const heading =
    mode === 'register'
      ? 'Daftar Akun Pengguna'
      : mode === 'verify_email'
      ? 'Verifikasi Alamat Email'
      : 'Masuk ke Sistem Laporan';
  const subtitle =
    mode === 'register'
      ? 'Daftarkan akun terlebih dahulu. Link verifikasi akan dikirim ke email Anda sebelum masuk ke sistem.'
      : mode === 'verify_email'
      ? 'Aktivasi akun diperlukan untuk memastikan alamat email Anda valid.'
      : 'Masuk dengan email terverifikasi dan kata sandi Anda.';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-[50%] xl:w-[52%] bg-[#0A2259] text-white flex flex-col justify-between p-6 sm:p-10 lg:p-14 border-b lg:border-b-0 lg:border-r border-[#1A46A3]">
        <div className="flex items-center justify-between gap-4">
          <div className="text-sm sm:text-base font-bold tracking-tight text-white">Daily Performance Report</div>
          <span className="text-xs font-mono text-amber-300 tabular-nums">11298</span>
        </div>

        <div className="my-6 sm:my-10 lg:my-0 flex flex-col items-center text-center lg:items-start lg:text-left">
          {!logoImgFailed ? (
            <img
              src="/assets/aistudio/Water_Bumblebee_Teamwork_Award_5eb150b9.png"
              alt="Logo Water Bumblebee 11298 Team Work"
              referrerPolicy="no-referrer"
              onError={() => setLogoImgFailed(true)}
              className="w-36 h-36 sm:w-48 sm:h-48 lg:w-64 lg:h-64 xl:w-72 xl:h-72 max-w-full bg-transparent object-contain select-none"
            />
          ) : (
            <div className="w-36 h-36 sm:w-48 sm:h-48 flex items-center justify-center font-bold text-2xl text-amber-300">
              11298
            </div>
          )}

          <h1 className="mt-5 sm:mt-7 text-xl sm:text-2xl lg:text-3xl font-bold text-white leading-tight text-balance max-w-md">
            Pencatatan Aktivitas & Rekap Laporan Harian
          </h1>
          <p className="mt-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md">
            Catat prospek pipeline, hasil penagihan lapangan, dan realisasi akuisisi dalam format buku laporan terstruktur.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>Water Bumblebee 11298 · Team Work</span>
          <PWAInstallButton compact />
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          {mode !== 'verify_email' && (
            <div className="mb-6 flex items-center gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${
                  mode === 'register' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Daftar Akun
              </button>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex-1 rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${
                  mode === 'login' ? 'bg-white text-slate-900 border border-slate-200' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Masuk
              </button>
            </div>
          )}

          <div className="mb-6">
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">{heading}</h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{subtitle}</p>
          </div>

          {!hasRegisteredUsers && mode === 'login' && (
            <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              Belum ada pengguna terverifikasi di sistem. Silakan pilih menu <strong>Daftar Akun</strong> terlebih dahulu.
            </div>
          )}

          {infoMsg && (
            <div className="mb-5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs sm:text-sm text-[#0A2259]">
              {infoMsg}
            </div>
          )}

          {error && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 space-y-2">
              <div>{error}</div>
              {providerHelpUrl && (
                <a
                  href={providerHelpUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0E4FC4] hover:underline"
                >
                  <span>Buka Pengaturan Authentication Firebase Console</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          {mode === 'verify_email' ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0E4FC4]/10 text-[#0E4FC4] flex items-center justify-center shrink-0">
                  <MailCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900">Link Verifikasi Terkirim</div>
                  <div className="text-xs text-slate-600 mt-0.5 break-all">
                    Tujuan: <strong className="text-slate-900">{pendingEmail}</strong>
                  </div>
                </div>
              </div>

              <div className="text-xs text-slate-600 leading-relaxed space-y-1.5">
                <p>
                  Silakan buka email Anda dan cari pesan dari{' '}
                  <strong className="font-mono text-[#0A2259]">{verificationSenderEmail}</strong>, lalu klik tautan verifikasi di dalamnya.
                </p>
                <p className="text-slate-500">
                  Jika tidak terlihat di Kotak Masuk dalam 1 menit, periksa folder <strong>Spam</strong>, <strong>Promosi</strong>, atau <strong>Semua Email</strong>. Setelah tautan diklik, halaman ini akan otomatis melanjutkan atau tekan tombol di bawah.
                </p>
              </div>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCheckVerification}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E4FC4] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0A3FA0] disabled:opacity-60 min-h-[46px]"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{loading ? 'Memeriksa...' : 'Saya Sudah Verifikasi — Masuk Sekarang'}</span>
                </button>

                <button
                  type="button"
                  disabled={loading || resendCooldown > 0}
                  onClick={handleResendVerification}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 min-h-[42px]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {resendCooldown > 0
                      ? `Kirim Ulang Link (${resendCooldown} dtk)`
                      : 'Kirim Ulang Link Verifikasi'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await signOutFirebase();
                    setLoginEmail(pendingEmail);
                    switchMode('login');
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-[#0A2259] hover:text-[#0E4FC4]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Halaman Masuk</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'register' ? (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1.5">Nama Lengkap</label>
                      <div className="relative">
                        <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none focus:ring-2 focus:ring-[#0E4FC4]/20 min-h-[44px]"
                          placeholder="Nama lengkap Anda"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-3 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none focus:ring-2 focus:ring-[#0E4FC4]/20 min-h-[44px]"
                            placeholder="nama@perusahaan.co.id"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Username (Opsional)</label>
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none focus:ring-2 focus:ring-[#0E4FC4]/20 min-h-[44px]"
                          placeholder="Otomatis dari email"
                        />
                      </div>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Email</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none focus:ring-2 focus:ring-[#0E4FC4]/20 min-h-[44px]"
                        placeholder="email@perusahaan.co.id"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    {mode === 'login' ? 'Kata Sandi' : 'Buat Kata Sandi'}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-11 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none focus:ring-2 focus:ring-[#0E4FC4]/20 min-h-[44px]"
                      placeholder="••••••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label="Tampilkan atau sembunyikan kata sandi"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {mode === 'register' && (
                    <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                      {[
                        {
                          ok: passwordCheck.hasMinUppercase,
                          label: 'Huruf besar (A-Z)',
                        },
                        {
                          ok: passwordCheck.hasMinLowercase,
                          label: 'Huruf kecil (a-z)',
                        },
                        {
                          ok: passwordCheck.hasMinDigits,
                          label: 'Angka (0-9)',
                        },
                        {
                          ok: passwordCheck.hasMinSymbols,
                          label: 'Simbol (!@#$...)',
                        },
                        {
                          ok: passwordCheck.hasMinLength,
                          label: 'Minimal 6 karakter',
                        },
                      ].map((rule) => (
                        <div
                          key={rule.label}
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            rule.ok ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.ok ? 'text-emerald-600' : 'text-slate-300'}`} />
                          <span>{rule.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {mode === 'register' && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Konfirmasi Kata Sandi</label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 focus:border-[#0E4FC4] focus:outline-none focus:ring-2 focus:ring-[#0E4FC4]/20 min-h-[44px]"
                        placeholder="Ulangi kata sandi"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#0E4FC4] px-5 py-3 text-sm font-semibold text-white hover:bg-[#0A3FA0] disabled:opacity-60 transition-colors min-h-[48px]"
                >
                  {mode === 'register' ? <UserPlus className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  <span>
                    {loading
                      ? 'Memproses...'
                      : mode === 'register'
                      ? 'Daftar & Kirim Link Verifikasi'
                      : 'Masuk'}
                  </span>
                </button>
              </form>

              <div className="mt-5 text-center text-xs text-slate-500">
                {mode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className="font-semibold text-[#0E4FC4] hover:text-[#0A3FA0]"
                  >
                    Belum punya akun? Daftar & verifikasi email
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="font-semibold text-[#0A2259] hover:text-[#0E4FC4]"
                  >
                    Sudah terverifikasi? Masuk ke akun Anda
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
