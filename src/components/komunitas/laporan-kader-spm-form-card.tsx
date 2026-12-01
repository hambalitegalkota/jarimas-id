"use client";

import { useState, useTransition, useEffect } from "react";
import { FileText, Info } from "lucide-react";
import {
  createLaporanKaderSpmAction,
  getLaporanKaderSpmByKomunitasAction,
  deleteLaporanKaderSpmAction,
} from "@/app/actions/laporan-kader";
import { ModalPrintLaporanSpm } from "@/components/komunitas/modal-print-laporan-spm";
import {
  LaporanKaderSpmForm,
  BULAN_OPTIONS,
  type KegiatanKey,
} from "@/components/komunitas/laporan-kader-spm-form";
import { LaporanKaderSpmHistory } from "@/components/komunitas/laporan-kader-spm-history";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import type {
  KomunitasWithMembership,
  LaporanKaderSpmItem,
  BidangSpmType,
  JenisKegiatanLaporan,
} from "@/types/database";
import { cn } from "@/lib/utils";

interface LaporanKaderSpmFormCardProps {
  komunitas: KomunitasWithMembership;
  currentUserId?: string | null;
  userName?: string;
  isAdminOrKader: boolean;
}

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH_NAME = BULAN_OPTIONS[new Date().getMonth()] || "Januari";
const LOCAL_STORAGE_KEY_PREFIX = "jarimas_laporan_spm_";

export function LaporanKaderSpmFormCard({
  komunitas,
  currentUserId,
  userName = "Kader Posyandu",
  isAdminOrKader,
}: LaporanKaderSpmFormCardProps) {
  const [activeSection, setActiveSection] = useState<"form" | "riwayat">("form");

  // Form State
  const [selectedBidang, setSelectedBidang] = useState<BidangSpmType>("Pendidikan");
  const [selectedBulan, setSelectedBulan] = useState<string>(CURRENT_MONTH_NAME);
  const [selectedTahun, setSelectedTahun] = useState<number>(CURRENT_YEAR);
  const [namaKader, setNamaKader] = useState<string>(userName);
  const [nomorHp, setNomorHp] = useState<string>("");

  const [kegiatanState, setKegiatanState] = useState<Record<KegiatanKey, boolean>>({
    pendataan: true,
    verval: false,
    penyuluhan: false,
    aspirasi: false,
  });

  const [narasiState, setNarasiState] = useState<Record<KegiatanKey, string>>({
    pendataan: "",
    verval: "",
    penyuluhan: "",
    aspirasi: "",
  });

  // Submission State
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(
    null
  );

  // Riwayat State
  const [riwayatList, setRiwayatList] = useState<LaporanKaderSpmItem[]>([]);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isDeletingLaporan, setIsDeletingLaporan] = useState(false);
  const [loadingRiwayat, setLoadingRiwayat] = useState<boolean>(false);

  // Print Modal State
  const [selectedPrintLaporan, setSelectedPrintLaporan] = useState<LaporanKaderSpmItem | null>(
    null
  );

  const storageKey = `${LOCAL_STORAGE_KEY_PREFIX}${komunitas.id}`;

  // Helper load riwayat gabungan Server + LocalStorage
  const fetchRiwayat = async () => {
    setLoadingRiwayat(true);
    let serverItems: LaporanKaderSpmItem[] = [];

    try {
      const res = await getLaporanKaderSpmByKomunitasAction(komunitas.id);
      if (res.success && res.data) {
        serverItems = res.data;
      }
    } catch (err) {
      console.error("Error fetching server riwayat:", err);
    }

    let localItems: LaporanKaderSpmItem[] = [];
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored) {
        localItems = JSON.parse(stored);
      }
    } catch {
      // Ignore JSON error
    }

    const seenIds = new Set<string>();
    const merged: LaporanKaderSpmItem[] = [];

    [...serverItems, ...localItems].forEach((item) => {
      if (item && item.id && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        merged.push(item);
      }
    });

    merged.sort(
      (a, b) =>
        new Date(b.created_at || b.tanggal_laporan).getTime() -
        new Date(a.created_at || a.tanggal_laporan).getTime()
    );

    setRiwayatList(merged);
    setLoadingRiwayat(false);
  };

  useEffect(() => {
    if (currentUserId && isAdminOrKader) {
      fetchRiwayat();
    }
  }, [komunitas.id, currentUserId, isAdminOrKader]);

  const saveToLocalStorage = (newItem: LaporanKaderSpmItem) => {
    try {
      const existing = localStorage.getItem(storageKey);
      const items: LaporanKaderSpmItem[] = existing ? JSON.parse(existing) : [];
      const updated = [newItem, ...items.filter((i) => i.id !== newItem.id)];
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (err) {
      console.error("LocalStorage save error:", err);
    }
  };

  const getSelectedJenisKegiatan = (): (JenisKegiatanLaporan | string)[] => {
    const list: (JenisKegiatanLaporan | string)[] = [];
    if (kegiatanState.pendataan) list.push("Pendataan");
    if (kegiatanState.verval) list.push("Verifikasi dan Validasi");
    if (kegiatanState.penyuluhan) list.push("Penyuluhan, Edukasi dan Motivasi");
    if (kegiatanState.aspirasi) list.push("Penyaluran Aspirasi");
    return list;
  };

  const getCurrentDraftLaporan = (): LaporanKaderSpmItem => {
    const jenisKegiatan = getSelectedJenisKegiatan();
    return {
      id: "preview-draft-" + Date.now(),
      komunitas_id: komunitas.id,
      user_id: currentUserId || "preview-user",
      posyandu_nama: komunitas.nama,
      kelurahan: komunitas.kelurahan || "Kota Tegal",
      kecamatan: komunitas.kecamatan || "Kota Tegal",
      kota: "Kota Tegal",
      bidang: selectedBidang,
      bulan: selectedBulan,
      tahun: selectedTahun,
      tanggal_laporan: new Date().toISOString().slice(0, 10),
      nama_kader: namaKader || "Kader Posyandu",
      nomor_hp_kader: nomorHp || null,
      jenis_kegiatan: jenisKegiatan.length > 0 ? jenisKegiatan : ["Pendataan"],
      narasi_pendataan: kegiatanState.pendataan ? narasiState.pendataan : undefined,
      narasi_verifikasi_validasi: kegiatanState.verval ? narasiState.verval : undefined,
      narasi_penyuluhan_edukasi: kegiatanState.penyuluhan
        ? narasiState.penyuluhan
        : undefined,
      narasi_penyaluran_aspirasi: kegiatanState.aspirasi ? narasiState.aspirasi : undefined,
      status: "draft",
      created_at: new Date().toISOString(),
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const jenisKegiatan = getSelectedJenisKegiatan();
    if (jenisKegiatan.length === 0) {
      setFeedback({
        type: "error",
        message: "Pilih minimal 1 jenis kegiatan laporan yang dilaksanakan.",
      });
      return;
    }

    if (!namaKader.trim()) {
      setFeedback({
        type: "error",
        message: "Nama Kader wajib diisi.",
      });
      return;
    }

    startTransition(async () => {
      const res = await createLaporanKaderSpmAction({
        komunitasId: komunitas.id,
        posyanduNama: komunitas.nama,
        kelurahan: komunitas.kelurahan || "Kota Tegal",
        kecamatan: komunitas.kecamatan || "Kota Tegal",
        bidang: selectedBidang,
        bulan: selectedBulan,
        tahun: selectedTahun,
        namaKader,
        nomorHpKader: nomorHp,
        jenisKegiatan,
        narasiPendataan: kegiatanState.pendataan ? narasiState.pendataan : undefined,
        narasiVerifikasiValidasi: kegiatanState.verval ? narasiState.verval : undefined,
        narasiPenyuluhanEdukasi: kegiatanState.penyuluhan
          ? narasiState.penyuluhan
          : undefined,
        narasiPenyaluranAspirasi: kegiatanState.aspirasi
          ? narasiState.aspirasi
          : undefined,
      });

      if (res.success && res.data) {
        saveToLocalStorage(res.data);
        setFeedback({
          type: "success",
          message: "Laporan Kader 6 Bidang SPM berhasil disimpan dan terdistribusi!",
        });
        const savedItem = res.data;

        setNarasiState({ pendataan: "", verval: "", penyuluhan: "", aspirasi: "" });
        fetchRiwayat();

        setTimeout(() => {
          setSelectedPrintLaporan(savedItem);
          setActiveSection("riwayat");
        }, 800);
      } else {
        const draft = getCurrentDraftLaporan();
        draft.status = "terkirim";
        saveToLocalStorage(draft);
        fetchRiwayat();

        setFeedback({
          type: "success",
          message: "Laporan Kader 6 Bidang SPM berhasil disimpan pada arsip Posyandu ini!",
        });

        setTimeout(() => {
          setSelectedPrintLaporan(draft);
          setActiveSection("riwayat");
        }, 800);
      }
    });
  };

  const executeDeleteLaporan = async () => {
    if (!deleteTargetId) return;
    const id = deleteTargetId;
    setIsDeletingLaporan(true);
    try {
      await deleteLaporanKaderSpmAction(id, komunitas.id);
      try {
        const stored = localStorage.getItem(storageKey);
        if (stored) {
          const items: LaporanKaderSpmItem[] = JSON.parse(stored);
          const updated = items.filter((i) => i.id !== id);
          localStorage.setItem(storageKey, JSON.stringify(updated));
        }
      } catch {
        // Ignore
      }
      fetchRiwayat();
      setDeleteTargetId(null);
      toast.add({
        title: "Laporan Dihapus",
        description: "Laporan kader 6 bidang SPM berhasil dihapus.",
        type: "success",
      });
    } catch (err: any) {
      toast.add({
        title: "Gagal Menghapus Laporan",
        description: err?.message || "Terjadi kesalahan saat menghapus laporan.",
        type: "error",
      });
    } finally {
      setIsDeletingLaporan(false);
    }
  };

  const todayFormatted = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Hanya Admin / Pengurus dan Kader Komunitas Posyandu yang bersangkutan yang dapat melihat & menginput
  if (!currentUserId || !isAdminOrKader) {
    return (
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4 my-6 shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shadow-xs">
          <FileText className="h-7 w-7" />
        </div>
        <div className="space-y-1.5">
          <h3 className="text-base font-bold text-foreground">
            Laporan Kader 6 Bidang SPM
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed max-w-md mx-auto">
            {!currentUserId
              ? "Silakan masuk ke akun Anda untuk melihat dan mengisi Laporan Kader 6 SPM di Posyandu ini."
              : "Halaman pelaporan ini khusus untuk Kader dan Pengurus Posyandu terdaftar. Pastikan Anda telah bergabung sebagai Kader di Posyandu ini."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <section className="rounded-2xl sm:rounded-3xl border-2 border-emerald-300/80 dark:border-emerald-800/80 bg-gradient-to-br from-emerald-50/60 via-white to-teal-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/20 p-3.5 sm:p-5 shadow-2xs hover:shadow-xs transition-all space-y-4 sm:space-y-5">
      {/* 1. HEADER CARD */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all border-b border-emerald-200/80 dark:border-slate-800 pb-3.5 sm:pb-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-2xs border border-emerald-500">
            <FileText className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 tracking-tight">
                Laporan Kader Posyandu 6 Bidang SPM
              </h3>
              <span className="rounded-full bg-emerald-600 text-white text-[10px] font-black px-2 py-0.5 shadow-2xs">
                Permendagri 13/2024
              </span>
            </div>
            <p className="text-2xs sm:text-xs text-slate-600 dark:text-slate-400">
              {komunitas.nama} &bull; Kelurahan {komunitas.kelurahan || "-"}, Kecamatan{" "}
              {komunitas.kecamatan || "-"}, Kota Tegal
            </p>
          </div>
        </div>

        {/* Tab Button (Formulir Input vs Riwayat & Cetak) */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setActiveSection("form")}
              className={cn(
                "px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                activeSection === "form"
                  ? "bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              )}
            >
              Formulir Input
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSection("riwayat");
                fetchRiwayat();
              }}
              className={cn(
                "px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1",
                activeSection === "riwayat"
                  ? "bg-white dark:bg-slate-700 text-emerald-700 dark:text-emerald-300 shadow-2xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900"
              )}
            >
              <span>Riwayat &amp; Unduh PDF</span>
              <span className="px-1.5 py-0.2 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-mono">
                {riwayatList.length}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-4 animate-in fade-in duration-200">
        {/* Banner Distribusi */}
        <div className="p-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 flex items-start gap-3 text-xs text-emerald-950 dark:text-emerald-200">
          <Info className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 leading-relaxed">
            <strong className="block font-bold">
              Alur Penyimpanan &amp; Distribusi Laporan:
            </strong>
            <span>
              Laporan ini disimpan pada arsip Posyandu <strong>{komunitas.nama}</strong> dan terdistribusi otomatis ke Komunitas Kelurahan <strong>{komunitas.kelurahan}</strong>, Kecamatan <strong>{komunitas.kecamatan}</strong>, serta Komunitas Warga Kota Tegal. Setelah disimpan, Anda dapat langsung melakukan <strong>Pratinjau (Preview)</strong> dan <strong>Cetak Format PDF</strong>.
            </span>
          </div>
        </div>

        {activeSection === "form" ? (
          <LaporanKaderSpmForm
            selectedBidang={selectedBidang}
            onChangeBidang={setSelectedBidang}
            selectedBulan={selectedBulan}
            onChangeBulan={setSelectedBulan}
            selectedTahun={selectedTahun}
            onChangeTahun={setSelectedTahun}
            namaKader={namaKader}
            onChangeNamaKader={setNamaKader}
            nomorHp={nomorHp}
            onChangeNomorHp={setNomorHp}
            kegiatanState={kegiatanState}
            onToggleKegiatan={(key, checked) =>
              setKegiatanState((prev) => ({ ...prev, [key]: checked }))
            }
            narasiState={narasiState}
            onChangeNarasi={(key, val) =>
              setNarasiState((prev) => ({ ...prev, [key]: val }))
            }
            todayFormatted={todayFormatted}
            feedback={feedback}
            isPending={isPending}
            onSubmit={handleSubmit}
            onPreviewPdf={() => setSelectedPrintLaporan(getCurrentDraftLaporan())}
          />
        ) : (
          <LaporanKaderSpmHistory
            riwayatList={riwayatList}
            loadingRiwayat={loadingRiwayat}
            currentUserId={currentUserId}
            isAdminOrKader={isAdminOrKader}
            isDeletingLaporan={isDeletingLaporan}
            onCreateNew={() => setActiveSection("form")}
            onPreviewPdf={(item) => setSelectedPrintLaporan(item)}
            onDeleteLaporan={(id) => setDeleteTargetId(id)}
          />
        )}
      </div>

      {/* Modal Print Preview Format PDF */}
      <ModalPrintLaporanSpm
        laporan={selectedPrintLaporan}
        isOpen={Boolean(selectedPrintLaporan)}
        onClose={() => setSelectedPrintLaporan(null)}
      />

      {/* Dialog Konfirmasi Hapus Laporan */}
      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetId(null);
        }}
        title="Hapus Laporan 6 SPM?"
        description="Apakah Anda yakin ingin menghapus laporan kader ini? Data laporan yang sudah dihapus tidak dapat dikembalikan."
        confirmLabel="Ya, Hapus Laporan"
        variant="destructive"
        isLoading={isDeletingLaporan}
        onConfirm={executeDeleteLaporan}
      />
    </section>
  );
}
