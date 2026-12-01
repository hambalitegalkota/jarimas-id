"use client";

import { Download, Plus, Trash2 } from "lucide-react";
import type { LaporanKaderSpmItem } from "@/types/database";

interface LaporanKaderSpmHistoryProps {
  riwayatList: LaporanKaderSpmItem[];
  loadingRiwayat: boolean;
  currentUserId?: string | null;
  isAdminOrKader: boolean;
  isDeletingLaporan: boolean;
  onCreateNew: () => void;
  onPreviewPdf: (item: LaporanKaderSpmItem) => void;
  onDeleteLaporan: (id: string) => void;
}

const NARASI_SNIPPETS: {
  field: keyof Pick<
    LaporanKaderSpmItem,
    | "narasi_pendataan"
    | "narasi_verifikasi_validasi"
    | "narasi_penyuluhan_edukasi"
    | "narasi_penyaluran_aspirasi"
  >;
  label: string;
  labelClass: string;
}[] = [
  {
    field: "narasi_pendataan",
    label: "1. Pendataan:",
    labelClass: "text-blue-900 dark:text-blue-300",
  },
  {
    field: "narasi_verifikasi_validasi",
    label: "2. Verifikasi dan Validasi:",
    labelClass: "text-emerald-900 dark:text-emerald-300",
  },
  {
    field: "narasi_penyuluhan_edukasi",
    label: "3. Penyuluhan & Edukasi:",
    labelClass: "text-purple-900 dark:text-purple-300",
  },
  {
    field: "narasi_penyaluran_aspirasi",
    label: "4. Penyaluran Aspirasi:",
    labelClass: "text-amber-900 dark:text-amber-300",
  },
];

export function LaporanKaderSpmHistory({
  riwayatList,
  loadingRiwayat,
  currentUserId,
  isAdminOrKader,
  isDeletingLaporan,
  onCreateNew,
  onPreviewPdf,
  onDeleteLaporan,
}: LaporanKaderSpmHistoryProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-black uppercase text-slate-700 dark:text-slate-300 tracking-wider">
          Daftar Laporan Tersimpan ({riwayatList.length})
        </h4>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:underline cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Buat Laporan Baru</span>
        </button>
      </div>

      {loadingRiwayat ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Memuat data riwayat laporan...
        </div>
      ) : riwayatList.length === 0 ? (
        <div className="p-8 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 space-y-2">
          <p>Belum ada laporan kader yang tersimpan untuk Posyandu ini.</p>
          <button
            type="button"
            onClick={onCreateNew}
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs shadow-xs hover:bg-emerald-700 cursor-pointer"
          >
            Tulis Laporan Sekarang
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {riwayatList.map((item) => (
            <div
              key={item.id}
              className="p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 shadow-2xs hover:border-emerald-300 transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900 dark:text-slate-100">
                      Kader Bidang {item.bidang}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                      Bulan {item.bulan} {item.tahun}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Kader: <strong>{item.nama_kader}</strong> &bull; Tanggal:{" "}
                    {new Date(item.tanggal_laporan || item.created_at).toLocaleDateString(
                      "id-ID"
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <button
                    type="button"
                    onClick={() => onPreviewPdf(item)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Unduh / Cetak PDF</span>
                  </button>

                  {(isAdminOrKader || item.user_id === currentUserId) && (
                    <button
                      type="button"
                      disabled={isDeletingLaporan}
                      onClick={() => onDeleteLaporan(item.id)}
                      className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center p-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                      title="Hapus Laporan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Cuplikan Narasi */}
              <div className="space-y-2 text-xs">
                {NARASI_SNIPPETS.map(({ field, label, labelClass }) => {
                  const value = item[field];
                  if (!value) return null;
                  return (
                    <div
                      key={field}
                      className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700"
                    >
                      <strong className={`block text-[11px] mb-0.5 ${labelClass}`}>
                        {label}
                      </strong>
                      <p className="text-slate-700 dark:text-slate-300 line-clamp-2">
                        {value}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
