import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../lib/pwa';

export const BrandEmblem: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        className={`${className} rounded-lg bg-[#0E4FC4]/15 flex items-center justify-center font-bold text-[10px] text-amber-400`}
        aria-hidden="true"
      >
        11298
      </div>
    );
  }

  return (
    <img
      src="/assets/aistudio/Water_Bumblebee_Teamwork_Award_5eb150b9.png"
      alt="Logo Water Bumblebee 11298 Team Work"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${className} bg-transparent object-contain select-none shrink-0`}
    />
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [showAndroidGuide, setShowAndroidGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-2 rounded-lg bg-[#0E4FC4] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0A3FA0] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Instal App' : 'Instal Aplikasi Android / Desktop'}</span>
      </button>
    );
  }

  if (isAndroid) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowAndroidGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0A2259] hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Download className="w-3.5 h-3.5 text-[#0E4FC4] shrink-0" />
          <span>{compact ? 'Instal Android' : 'Instal di Android'}</span>
        </button>

        {showAndroidGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 text-left">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 border border-slate-200 shadow-lg">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Pasang di Android</h3>
                <button
                  type="button"
                  onClick={() => setShowAndroidGuide(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
                <li>Buka tautan aplikasi ini langsung menggunakan browser <strong>Google Chrome</strong>.</li>
                <li>Ketuk ikon menu <strong>⋮</strong> di pojok kanan atas browser.</li>
                <li>Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowAndroidGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#0A2259] py-2.5 text-sm font-semibold text-white hover:bg-[#11327B]"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Share className="w-3.5 h-3.5 text-[#0E4FC4]" />
          <span>Pasang di iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 text-left">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 border border-slate-200 shadow-lg">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">Pasang di iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 text-slate-400 hover:text-slate-700 min-h-[40px] min-w-[40px] flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
                <li>Ketuk tombol <strong>Bagikan (Share)</strong> pada bilah bawah Safari.</li>
                <li>Gulir ke bawah dan pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-[#0A2259] py-2.5 text-sm font-semibold text-white hover:bg-[#11327B]"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
