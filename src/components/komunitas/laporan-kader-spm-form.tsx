"use client";

import {
  Save,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  HeartPulse,
  Wrench,
  Home,
  ShieldCheck,
  Users,
  Eye,
} from "lucide-react";
import type { BidangSpmType } from "@/types/database";
import { cn } from "@/lib/utils";

export const BIDANG_OPTIONS: {
  label: string;
  value: BidangSpmType;
  icon: any;
  color: string;
}[] = [
  {
    label: "Kader Bidang Pendidikan",
    value: "Pendidikan",
    icon: GraduationCap,
    color: "bg-blue-100 text-blue-800 border-blue-200",
  },
  {
    label: "Kader Bidang Kesehatan",
    value: "Kesehatan",
    icon: HeartPulse,
    color: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  {
    label: "Kader Bidang Pekerjaan Umum",
    value: "Pekerjaan Umum",
    icon: Wrench,
    color: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    label: "Kader Bidang Perumahan Rakyat",
    value: "Perumahan Rakyat",
    icon: Home,
    color: "bg-cyan-100 text-cyan-800 border-cyan-200",
  },
  {
    label: "Kader Bidang Trantibum Linmas",
    value: "Trantibum Linmas",
    icon: ShieldCheck,
    color: "bg-indigo-100 text-indigo-800 border-indigo-200",
  },
  {
    label: "Kader Bidang Sosial",
    value: "Sosial",
    icon: Users,
    color: "bg-rose-100 text-rose-800 border-rose-200",
  },
];

export const BULAN_OPTIONS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export const TAHUN_OPTIONS = [2025, 2026, 2027, 2028, 2029, 2030];

export type KegiatanKey = "pendataan" | "verval" | "penyuluhan" | "aspirasi";

interface KegiatanConfig {
  key: KegiatanKey;
  title: string;
  subtitle: string;
  narasiLabel: string;
  placeholder: string;
  icon: any;
  activeBoxClass: string;
  checkboxClass: string;
  narasiCardBorderClass: string;
  narasiHeaderClass: string;
  textareaFocusClass: string;
}

const KEGIATAN_CONFIGS: KegiatanConfig[] = [
  {
    key: "pendataan",
    title: "1. Pendataan",
    subtitle:
      "Pendataan sarana (perpustakaan, pojok baca, pos), data anak 0–6 th, data sekolah & ATS (7–25 th).",
    narasiLabel: "Uraian Narasi Kegiatan 1: Pendataan",
    placeholder:
      "Contoh: Telah dilakukan pendataan ketersediaan pojok baca di Masjid/Balai RW, terdata 12 anak usia 0-6 tahun di RT 02/RW 03, serta 2 anak potensi ATS yang memerlukan pendampingan...",
    icon: GraduationCap,
    activeBoxClass: "border-blue-500 bg-blue-50/50 dark:bg-blue-950/30",
    checkboxClass: "text-blue-600 focus:ring-blue-500",
    narasiCardBorderClass: "border-blue-200 dark:border-blue-900/60",
    narasiHeaderClass: "text-blue-900 dark:text-blue-300",
    textareaFocusClass: "focus:ring-blue-500",
  },
  {
    key: "verval",
    title: "2. Verifikasi dan Validasi",
    subtitle:
      "Memastikan data/informasi yang diperoleh sesuai dengan kondisi lapangan nyata.",
    narasiLabel: "Uraian Narasi Kegiatan 2: Verifikasi dan Validasi",
    placeholder:
      "Contoh: Dilakukan kunjungan langsung ke rumah warga untuk mencocokkan data NIK dan kondisi riil anak yang belum bersekolah atau kondisi sanitasi keluarga...",
    icon: HeartPulse,
    activeBoxClass: "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30",
    checkboxClass: "text-emerald-600 focus:ring-emerald-500",
    narasiCardBorderClass: "border-emerald-200 dark:border-emerald-900/60",
    narasiHeaderClass: "text-emerald-900 dark:text-emerald-300",
    textareaFocusClass: "focus:ring-emerald-500",
  },
  {
    key: "penyuluhan",
    title: "3. Penyuluhan, Edukasi & Motivasi",
    subtitle:
      "Memberikan edukasi layanan dasar dan memotivasi warga yang memiliki keterbatasan.",
    narasiLabel:
      "Uraian Narasi Kegiatan 3: Penyuluhan, Edukasi & Motivasi",
    placeholder:
      "Contoh: Memberikan penyuluhan pentingnya PAUD 1 tahun pra-SD kepada 15 orangtua balita saat hari buka Posyandu, serta motivasi kesiapan belajar...",
    icon: Users,
    activeBoxClass: "border-purple-500 bg-purple-50/50 dark:bg-purple-950/30",
    checkboxClass: "text-purple-600 focus:ring-purple-500",
    narasiCardBorderClass: "border-purple-200 dark:border-purple-900/60",
    narasiHeaderClass: "text-purple-900 dark:text-purple-300",
    textareaFocusClass: "focus:ring-purple-500",
  },
  {
    key: "aspirasi",
    title: "4. Penyaluran Aspirasi",
    subtitle:
      "Meneruskan aduan, usulan, dan aspirasi warga ke Posyandu / Kelurahan / OPD terkait.",
    narasiLabel:
      "Uraian Narasi Kegiatan 4: Penyaluran Aspirasi & Usulan Warga",
    placeholder:
      "Contoh: Meneruskan usulan warga RT 03 terkait perbaikan saluran drainase dan bantuan seragam sekolah anak kurang mampu kepada Lurah dan Dinas terkait...",
    icon: ShieldCheck,
    activeBoxClass: "border-amber-500 bg-amber-50/50 dark:bg-amber-950/30",
    checkboxClass: "text-amber-600 focus:ring-amber-500",
    narasiCardBorderClass: "border-amber-200 dark:border-amber-900/60",
    narasiHeaderClass: "text-amber-900 dark:text-amber-300",
    textareaFocusClass: "focus:ring-amber-500",
  },
];

interface LaporanKaderSpmFormProps {
  selectedBidang: BidangSpmType;
  onChangeBidang: (val: BidangSpmType) => void;
  selectedBulan: string;
  onChangeBulan: (val: string) => void;
  selectedTahun: number;
  onChangeTahun: (val: number) => void;
  namaKader: string;
  onChangeNamaKader: (val: string) => void;
  nomorHp: string;
  onChangeNomorHp: (val: string) => void;
  kegiatanState: Record<KegiatanKey, boolean>;
  onToggleKegiatan: (key: KegiatanKey, checked: boolean) => void;
  narasiState: Record<KegiatanKey, string>;
  onChangeNarasi: (key: KegiatanKey, val: string) => void;
  todayFormatted: string;
  feedback: { type: "success" | "error"; message: string } | null;
  isPending: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onPreviewPdf: () => void;
}

export function LaporanKaderSpmForm({
  selectedBidang,
  onChangeBidang,
  selectedBulan,
  onChangeBulan,
  selectedTahun,
  onChangeTahun,
  namaKader,
  onChangeNamaKader,
  nomorHp,
  onChangeNomorHp,
  kegiatanState,
  onToggleKegiatan,
  narasiState,
  onChangeNarasi,
  todayFormatted,
  feedback,
  isPending,
  onSubmit,
  onPreviewPdf,
}: LaporanKaderSpmFormProps) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Box Info Header Laporan */}
      <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-800/90 border border-emerald-200 dark:border-slate-700 shadow-2xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 pb-2">
          <span className="text-xs font-black text-slate-800 dark:text-slate-200 uppercase tracking-wider">
            Format Data Pelaporan
          </span>
          <span className="text-[11px] text-slate-500 font-mono">
            Kota Tegal, Jawa Tengah
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* 1. Bidang SPM */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Bidang Tugas Kader SPM <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedBidang}
              onChange={(e) => onChangeBidang(e.target.value as BidangSpmType)}
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {BIDANG_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* 2. Bulan Laporan */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Laporan Bulan <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedBulan}
              onChange={(e) => onChangeBulan(e.target.value)}
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {BULAN_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  Bulan {b}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Tahun Laporan */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              Tahun Laporan <span className="text-rose-500">*</span>
            </label>
            <select
              value={selectedTahun}
              onChange={(e) => onChangeTahun(Number(e.target.value))}
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
            >
              {TAHUN_OPTIONS.map((year) => (
                <option key={year} value={year}>
                  Tahun {year}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Box Pilihan Jenis Kegiatan (Checkbox) */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 shadow-2xs space-y-3">
        <div>
          <h4 className="text-xs font-black uppercase text-slate-800 dark:text-slate-200 tracking-wider">
            Jenis Kegiatan yang Dilaksanakan (Pilih Satu atau Lebih):
          </h4>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Centang kegiatan yang dilakukan, kotak narasi uraian akan muncul otomatis di bawah.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {KEGIATAN_CONFIGS.map((cfg) => {
            const checked = kegiatanState[cfg.key];
            return (
              <label
                key={cfg.key}
                className={cn(
                  "flex items-start gap-3 p-3 rounded-xl border-2 transition-all cursor-pointer",
                  checked
                    ? cfg.activeBoxClass
                    : "border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => onToggleKegiatan(cfg.key, e.target.checked)}
                  className={cn("mt-0.5 h-4 w-4 rounded", cfg.checkboxClass)}
                />
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                    {cfg.title}
                  </span>
                  <span className="text-[11px] text-slate-500 leading-tight block">
                    {cfg.subtitle}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Box Uraian Narasi Kegiatan Sesuai Centang */}
      <div className="space-y-3.5">
        {KEGIATAN_CONFIGS.map((cfg) => {
          if (!kegiatanState[cfg.key]) return null;
          const Icon = cfg.icon;
          return (
            <div
              key={cfg.key}
              className={cn(
                "p-4 rounded-2xl bg-white dark:bg-slate-800/90 border-2 shadow-2xs space-y-2 animate-in fade-in duration-150",
                cfg.narasiCardBorderClass
              )}
            >
              <div className={cn("flex items-center gap-2", cfg.narasiHeaderClass)}>
                <Icon className="h-4 w-4" />
                <label className="text-xs font-bold uppercase tracking-wider">
                  {cfg.narasiLabel}
                </label>
              </div>
              <textarea
                rows={3}
                value={narasiState[cfg.key]}
                onChange={(e) => onChangeNarasi(cfg.key, e.target.value)}
                placeholder={cfg.placeholder}
                className={cn(
                  "w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 font-sans leading-relaxed",
                  cfg.textareaFocusClass
                )}
              />
            </div>
          );
        })}
      </div>

      {/* Lembar Tanda Tangan & Identitas Pelapor */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <span className="text-slate-500 font-semibold block text-[11px]">
              TEMPAT &amp; TANGGAL:
            </span>
            <span className="font-bold text-slate-900 dark:text-slate-100">
              Tegal, {todayFormatted}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1 sm:max-w-md">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                Nama Kader Pelapor <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={namaKader}
                onChange={(e) => onChangeNamaKader(e.target.value)}
                placeholder="Nama Lengkap Kader"
                required
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-400 mb-0.5">
                No. HP / WhatsApp (Opsional)
              </label>
              <input
                type="text"
                value={nomorHp}
                onChange={(e) => onChangeNomorHp(e.target.value)}
                placeholder="0812xxxx"
                className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Alert */}
      {feedback && (
        <div
          className={cn(
            "p-3.5 rounded-xl border text-xs font-bold flex items-center gap-2 animate-in fade-in duration-150",
            feedback.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Submit & Preview Buttons */}
      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          onClick={onPreviewPdf}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 px-4 py-2 rounded-xl border-2 border-emerald-600 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-xs shadow-2xs transition-all active:scale-98 cursor-pointer"
        >
          <Eye className="h-4 w-4 text-emerald-600" />
          <span>Pratinjau &amp; Unduh PDF</span>
        </button>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all active:scale-98 disabled:opacity-50 cursor-pointer"
        >
          {isPending ? (
            <>
              <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <span>Menyimpan Laporan...</span>
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              <span>Simpan Laporan</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
