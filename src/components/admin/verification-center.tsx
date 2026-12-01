"use client";

import { useState, useTransition, useMemo } from "react";
import {
  Layers,
  ShieldCheck,
  Building2,
  MapPin,
  Phone,
  CheckCircle2,
  XCircle,
  Loader2,
  AlertCircle,
  Home,
  FileText,
  Search,
  X,
  Clock,
  Shield,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { approveMemberRole, rejectMemberRole } from "@/app/actions/admin";
import type { PendingApprovalItem } from "@/types/database";
import { cn, isRoleAdmin } from "@/lib/utils";
import { findKecamatanByKelurahan } from "@/lib/constants/tegal-data";

export interface VerificationCenterProps {
  initialApprovals: PendingApprovalItem[];
  viewerTier?: string | null;
  isSuperAdmin?: boolean;
}

const DAFTAR_KECAMATAN = [
  "Tegal Timur",
  "Tegal Barat",
  "Tegal Selatan",
  "Margadana",
];

type FilterTier =
  | "semua"
  | "admin_rt"
  | "admin_rw"
  | "admin_kel"
  | "admin_kec"
  | "satuan_paud"
  | "pkbm_skb"
  | "posyandu"
  | "warga";

const TIER_FILTERS: { id: FilterTier; label: string }[] = [
  { id: "semua", label: "Semua Permohonan" },
  { id: "admin_rt", label: "Admin RT" },
  { id: "admin_rw", label: "Admin RW" },
  { id: "admin_kel", label: "Admin Kelurahan" },
  { id: "admin_kec", label: "Admin Kecamatan" },
  { id: "satuan_paud", label: "Satuan PAUD" },
  { id: "pkbm_skb", label: "PKBM & SKB" },
  { id: "posyandu", label: "Posyandu" },
  { id: "warga", label: "Warga / Penduduk" },
];

export function VerificationCenter({
  initialApprovals,
  viewerTier,
  isSuperAdmin = true,
}: VerificationCenterProps) {
  // Single Source of Truth
  const [approvals, setApprovals] = useState<PendingApprovalItem[]>(initialApprovals);
  const [processingIds, setProcessingIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"wilayah" | "kategori">("wilayah");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKecamatan, setSelectedKecamatan] = useState<string>("semua");
  const [activeTier, setActiveTier] = useState<FilterTier>("semua");
  const [collapsedKelurahan, setCollapsedKelurahan] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Centralized Mutation Handler
  const handleAction = (id: string, name: string, action: "approve" | "reject") => {
    if (processingIds.includes(id)) return;
    setProcessingIds((prev) => [...prev, id]);
    setFeedback(null);

    startTransition(async () => {
      try {
        const result =
          action === "approve"
            ? await approveMemberRole(id)
            : await rejectMemberRole(id);

        if (result.success) {
          // Reaktif: hapus dari state utama seketika
          setApprovals((prev) => prev.filter((item) => item.id !== id));
          setFeedback({
            type: "success",
            message:
              result.message ||
              (action === "approve"
                ? `Permohonan peran untuk ${name} berhasil disetujui.`
                : `Permohonan peran untuk ${name} telah ditolak.`),
          });
        } else {
          setFeedback({
            type: "error",
            message:
              result.message ||
              `Gagal ${action === "approve" ? "menyetujui" : "menolak"} permohonan.`,
          });
        }
      } catch (err: any) {
        setFeedback({
          type: "error",
          message: err?.message || "Terjadi kesalahan pada jaringan saat memproses permohonan.",
        });
      } finally {
        setProcessingIds((prev) => prev.filter((pId) => pId !== id));
      }
    });
  };

  // Helper normalisasi kecamatan
  const getItemKecamatan = (item: PendingApprovalItem): string => {
    if (item.komunitas?.kecamatan) {
      const match = DAFTAR_KECAMATAN.find((k) =>
        item.komunitas?.kecamatan?.toLowerCase().includes(k.toLowerCase())
      );
      if (match) return match;
    }
    if (item.komunitas?.kelurahan) {
      const derived = findKecamatanByKelurahan(item.komunitas.kelurahan);
      if (derived) {
        const match = DAFTAR_KECAMATAN.find((k) =>
          derived.toLowerCase().includes(k.toLowerCase())
        );
        if (match) return match;
      }
    }
    return "Lainnya";
  };

  // Helper filter pencarian teks
  const matchesSearch = (item: PendingApprovalItem): boolean => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const name = (item.profiles?.nama_lengkap || "").toLowerCase();
    const email = (item.profiles?.email || "").toLowerCase();
    const phone = (item.profiles?.nomor_hp || "").toLowerCase();
    const komName = (item.komunitas?.nama || "").toLowerCase();
    const role = (item.peran_diajukan || item.peran || "").toLowerCase();
    const kel = (item.komunitas?.kelurahan || "").toLowerCase();
    const kec = (item.komunitas?.kecamatan || "").toLowerCase();

    return (
      name.includes(q) ||
      email.includes(q) ||
      phone.includes(q) ||
      komName.includes(q) ||
      role.includes(q) ||
      kel.includes(q) ||
      kec.includes(q)
    );
  };

  // Helper filter kategori peran
  const matchesTier = (item: PendingApprovalItem, tier: FilterTier): boolean => {
    if (tier === "semua") return true;
    const isAdmin = isRoleAdmin(item.peran_diajukan || item.peran);
    const jenis = item.komunitas?.jenis || "warga_kita";

    if (tier === "admin_rt") {
      return jenis === "warga_kita" && isAdmin && item.tierLevel === "RT";
    }
    if (tier === "admin_rw") {
      return jenis === "warga_kita" && isAdmin && item.tierLevel === "RW";
    }
    if (tier === "admin_kel") {
      return jenis === "warga_kita" && isAdmin && item.tierLevel === "Kelurahan";
    }
    if (tier === "admin_kec") {
      return jenis === "warga_kita" && isAdmin && item.tierLevel === "Kecamatan";
    }
    if (tier === "satuan_paud") {
      return jenis === "satuan_paud" || item.tierLevel === "Satuan PAUD";
    }
    if (tier === "pkbm_skb") {
      return jenis === "pkbm_skb" || item.tierLevel === "PKBM & SKB";
    }
    if (tier === "posyandu") {
      return jenis === "posyandu" || item.tierLevel === "Posyandu";
    }
    if (tier === "warga") {
      return jenis === "warga_kita" && !isAdmin;
    }
    return true;
  };

  // Filtered dataset setelah pencarian
  const searchFilteredApprovals = useMemo(() => {
    return approvals.filter(matchesSearch);
  }, [approvals, searchQuery]);

  // Hitungan per kategori untuk badge (tetap mencerminkan state utama)
  const tierCounts = useMemo(() => {
    const counts: Record<FilterTier, number> = {
      semua: approvals.length,
      admin_rt: 0,
      admin_rw: 0,
      admin_kel: 0,
      admin_kec: 0,
      satuan_paud: 0,
      pkbm_skb: 0,
      posyandu: 0,
      warga: 0,
    };
    approvals.forEach((item) => {
      TIER_FILTERS.forEach(({ id }) => {
        if (id !== "semua" && matchesTier(item, id)) {
          counts[id]++;
        }
      });
    });
    return counts;
  }, [approvals]);

  // Hitungan per kecamatan untuk badge Mode Wilayah
  const kecamatanGroups = useMemo(() => {
    const groups: Record<string, PendingApprovalItem[]> = {};
    DAFTAR_KECAMATAN.forEach((kec) => {
      groups[kec] = [];
    });
    groups["Lainnya"] = [];

    searchFilteredApprovals.forEach((item) => {
      const kec = getItemKecamatan(item);
      if (groups[kec]) {
        groups[kec].push(item);
      } else {
        groups["Lainnya"].push(item);
      }
    });

    return groups;
  }, [searchFilteredApprovals]);

  // Toggle Kelurahan Accordion
  const toggleKelurahan = (kelKey: string) => {
    setCollapsedKelurahan((prev) => ({
      ...prev,
      [kelKey]: !prev[kelKey],
    }));
  };

  const totalPending = approvals.length;

  return (
    <div className="space-y-4">
      {/* Non-blocking Feedback Toast/Banner */}
      {feedback && (
        <div
          role="alert"
          className={cn(
            "flex items-center gap-2.5 rounded-lg p-3.5 text-xs font-semibold border transition-all shadow-xs animate-in fade-in",
            feedback.type === "success"
              ? "border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"
              : "border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200"
          )}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          )}
          <span className="flex-1 leading-relaxed">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] font-bold uppercase underline cursor-pointer hover:opacity-80 px-1 py-0.5"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Header Pusat Verifikasi */}
      <div className="rounded-lg border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border font-bold text-sm",
                totalPending > 0
                  ? "bg-secondary/10 border-secondary/30 text-secondary"
                  : "bg-primary/10 border-primary/30 text-primary"
              )}
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-foreground">
                  Pusat Verifikasi &amp; Permohonan Warga
                </h3>
                {viewerTier === "admin_kota" && (
                  <span className="rounded-md bg-secondary/15 border border-secondary/30 px-2 py-0.5 text-[10px] font-bold text-secondary uppercase tracking-wider">
                    ADMIN KOTA
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Satu panel terpusat untuk memvalidasi peran berjenjang RT, RW, Kelurahan, Kecamatan, Posyandu, dan Satuan PAUD.
              </p>
            </div>
          </div>

          <span
            className={cn(
              "self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold font-mono border",
              totalPending > 0
                ? "bg-secondary/10 text-secondary border-secondary/30"
                : "bg-muted text-muted-foreground border-border"
            )}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>{totalPending} PERMOHONAN PENDING</span>
          </span>
        </div>

        {/* Info Banner untuk Admin Wilayah jika bukan Super Admin */}
        {!isSuperAdmin && viewerTier !== "admin_kota" && (
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-foreground flex items-start gap-2.5">
            <Shield className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold text-foreground">Wewenang Persetujuan Teritorial</p>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                Anda memiliki wewenang untuk memeriksa dan menyetujui permohonan keanggotaan dan peran pengurus dalam cakupan wilayah atau lembaga binaan Anda.
              </p>
            </div>
          </div>
        )}

        {/* View Switcher (Segmented Toggle) + Search Input */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-border">
          {/* Segmented Control Switcher */}
          <div className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-1 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("wilayah")}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer min-h-[36px]",
                viewMode === "wilayah"
                  ? "bg-card text-foreground shadow-xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Layers className="h-4 w-4 text-primary" />
              <span>Hierarki Wilayah</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("kategori")}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-bold transition-all cursor-pointer min-h-[36px]",
                viewMode === "kategori"
                  ? "bg-card text-foreground shadow-xs border border-border/60"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span>Kategori Peran &amp; Lembaga</span>
            </button>
          </div>

          {/* Search Input Box */}
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari pemohon / komunitas..."
              className="w-full rounded-lg border border-border bg-background pl-8.5 pr-8 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary min-h-[38px]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer p-0.5"
                title="Hapus pencarian"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Sub-Filters: Mode Hierarki Wilayah (Pill Kecamatan) */}
        {viewMode === "wilayah" && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none pt-1">
            <button
              type="button"
              onClick={() => setSelectedKecamatan("semua")}
              className={cn(
                "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-98 min-h-[36px]",
                selectedKecamatan === "semua"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 border border-border text-foreground hover:bg-muted"
              )}
            >
              <span>Semua Kecamatan</span>
              <span
                className={cn(
                  "px-1.5 py-0.5 text-[10px] rounded-md font-mono font-bold",
                  selectedKecamatan === "semua"
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : "bg-background text-muted-foreground border border-border"
                )}
              >
                {searchFilteredApprovals.length}
              </span>
            </button>

            {DAFTAR_KECAMATAN.map((kec) => {
              const count = kecamatanGroups[kec]?.length || 0;
              const isActive = selectedKecamatan === kec;

              return (
                <button
                  key={kec}
                  type="button"
                  onClick={() => setSelectedKecamatan(kec)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-98 min-h-[36px]",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/60 border border-border text-foreground hover:bg-muted"
                  )}
                >
                  <span>{kec}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "px-1.5 py-0.5 text-[10px] rounded-md font-mono font-bold",
                        isActive
                          ? "bg-secondary text-secondary-foreground"
                          : "bg-secondary/15 text-secondary border border-secondary/30"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            {kecamatanGroups["Lainnya"]?.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedKecamatan("Lainnya")}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-98 min-h-[36px]",
                  selectedKecamatan === "Lainnya"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "bg-muted/60 border border-border text-foreground hover:bg-muted"
                )}
              >
                <span>Lainnya</span>
                <span className="px-1.5 py-0.5 text-[10px] rounded-md font-mono font-bold bg-secondary/15 text-secondary border border-secondary/30">
                  {kecamatanGroups["Lainnya"].length}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Sub-Filters: Mode Kategori Peran (Pills Horizontal Scroll) */}
        {viewMode === "kategori" && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none pt-1">
            {TIER_FILTERS.map((tf) => {
              const count = tierCounts[tf.id] || 0;
              const isActive = activeTier === tf.id;

              return (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setActiveTier(tf.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 cursor-pointer active:scale-98 min-h-[36px]",
                    isActive
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/60 border border-border text-foreground hover:bg-muted"
                  )}
                >
                  <span>{tf.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "px-1.5 py-0.5 text-[10px] rounded-md font-mono font-bold",
                        isActive
                          ? "bg-secondary text-secondary-foreground"
                          : "bg-secondary/15 text-secondary border border-secondary/30"
                      )}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Approval Items Display */}
      {viewMode === "wilayah" ? (
        <ModeWilayahView
          selectedKecamatan={selectedKecamatan}
          kecamatanGroups={kecamatanGroups}
          searchFilteredApprovals={searchFilteredApprovals}
          collapsedKelurahan={collapsedKelurahan}
          onToggleKelurahan={toggleKelurahan}
          processingIds={processingIds}
          isPending={isPending}
          onAction={handleAction}
          searchQuery={searchQuery}
          approvalsTotal={approvals.length}
          onResetSearch={() => setSearchQuery("")}
        />
      ) : (
        <ModeKategoriView
          activeTier={activeTier}
          approvals={searchFilteredApprovals.filter((item) =>
            matchesTier(item, activeTier)
          )}
          processingIds={processingIds}
          isPending={isPending}
          onAction={handleAction}
          searchQuery={searchQuery}
          approvalsTotal={approvals.length}
          onResetSearch={() => setSearchQuery("")}
        />
      )}
    </div>
  );
}

// -------------------------------------------------------------
// Sub-Komponen: Mode Hierarki Wilayah (Kecamatan -> Kelurahan Accordion)
// -------------------------------------------------------------
function ModeWilayahView({
  selectedKecamatan,
  kecamatanGroups,
  searchFilteredApprovals,
  collapsedKelurahan,
  onToggleKelurahan,
  processingIds,
  isPending,
  onAction,
  searchQuery,
  approvalsTotal,
  onResetSearch,
}: {
  selectedKecamatan: string;
  kecamatanGroups: Record<string, PendingApprovalItem[]>;
  searchFilteredApprovals: PendingApprovalItem[];
  collapsedKelurahan: Record<string, boolean>;
  onToggleKelurahan: (kelKey: string) => void;
  processingIds: string[];
  isPending: boolean;
  onAction: (id: string, name: string, action: "approve" | "reject") => void;
  searchQuery: string;
  approvalsTotal: number;
  onResetSearch: () => void;
}) {
  const targetKecamatanList =
    selectedKecamatan === "semua"
      ? [...DAFTAR_KECAMATAN, "Lainnya"].filter(
          (k) => (kecamatanGroups[k]?.length || 0) > 0
        )
      : [selectedKecamatan];

  const totalDisplayed =
    selectedKecamatan === "semua"
      ? searchFilteredApprovals.length
      : kecamatanGroups[selectedKecamatan]?.length || 0;

  if (totalDisplayed === 0) {
    return (
      <EmptyApprovalState
        searchQuery={searchQuery}
        approvalsTotal={approvalsTotal}
        onResetSearch={onResetSearch}
        emptyMessage={
          selectedKecamatan === "semua"
            ? "Tidak ada permohonan berjenjang yang menunggu persetujuan di wilayah Kota Tegal."
            : `Tidak ada permohonan berjenjang di Kecamatan ${selectedKecamatan}.`
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {targetKecamatanList.map((kec) => {
        const kecItems = kecamatanGroups[kec] || [];
        if (kecItems.length === 0) return null;

        // Kelompokkan per Kelurahan di dalam Kecamatan ini
        const kelurahanMap: Record<string, PendingApprovalItem[]> = {};
        kecItems.forEach((item) => {
          const kelName = item.komunitas?.kelurahan || "Wilayah Kecamatan / Tanpa Kelurahan";
          if (!kelurahanMap[kelName]) {
            kelurahanMap[kelName] = [];
          }
          kelurahanMap[kelName].push(item);
        });

        const kelList = Object.keys(kelurahanMap).sort();

        return (
          <div
            key={kec}
            className="rounded-lg border border-border bg-card p-4 sm:p-5 shadow-xs space-y-3"
          >
            {/* Header Kecamatan */}
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary shrink-0" />
                <h4 className="text-sm font-bold text-foreground uppercase tracking-wide">
                  Kecamatan {kec}
                </h4>
              </div>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-secondary/15 text-secondary border border-secondary/30">
                {kecItems.length} PERMOHONAN
              </span>
            </div>

            {/* List Kelurahan Accordions */}
            <div className="space-y-3 pt-1">
              {kelList.map((kel) => {
                const itemsInKel = kelurahanMap[kel] || [];
                const kelKey = `${kec}_${kel}`;
                const isCollapsed = collapsedKelurahan[kelKey] === true;

                return (
                  <div
                    key={kelKey}
                    className="rounded-lg border border-border/80 bg-muted/20 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => onToggleKelurahan(kelKey)}
                      className="w-full flex items-center justify-between p-3 text-left transition-colors hover:bg-muted/50 cursor-pointer min-h-[40px]"
                    >
                      <div className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        <span className="text-xs font-bold text-foreground">
                          {kel.startsWith("Wilayah") ? kel : `Kelurahan ${kel}`}
                        </span>
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-background border border-border text-foreground">
                          {itemsInKel.length}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 text-muted-foreground">
                        {isCollapsed ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronUp className="h-4 w-4" />
                        )}
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="p-3 pt-1 border-t border-border/60 space-y-2.5">
                        {itemsInKel.map((item) => (
                          <ApprovalItemCard
                            key={item.id}
                            item={item}
                            isProcessing={isPending && processingIds.includes(item.id)}
                            onAction={onAction}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// -------------------------------------------------------------
// Sub-Komponen: Mode Kategori Peran (Flat List + Filters)
// -------------------------------------------------------------
function ModeKategoriView({
  activeTier,
  approvals,
  processingIds,
  isPending,
  onAction,
  searchQuery,
  approvalsTotal,
  onResetSearch,
}: {
  activeTier: FilterTier;
  approvals: PendingApprovalItem[];
  processingIds: string[];
  isPending: boolean;
  onAction: (id: string, name: string, action: "approve" | "reject") => void;
  searchQuery: string;
  approvalsTotal: number;
  onResetSearch: () => void;
}) {
  if (approvals.length === 0) {
    return (
      <EmptyApprovalState
        searchQuery={searchQuery}
        approvalsTotal={approvalsTotal}
        onResetSearch={onResetSearch}
        emptyMessage="Tidak ada permohonan tertunda pada kategori peran ini."
      />
    );
  }

  return (
    <div className="space-y-3">
      {approvals.map((item) => (
        <ApprovalItemCard
          key={item.id}
          item={item}
          isProcessing={isPending && processingIds.includes(item.id)}
          onAction={onAction}
        />
      ))}
    </div>
  );
}

// -------------------------------------------------------------
// Sub-Komponen: Kartu Permohonan Tunggal (Reusable)
// -------------------------------------------------------------
function ApprovalItemCard({
  item,
  isProcessing,
  onAction,
}: {
  item: PendingApprovalItem;
  isProcessing: boolean;
  onAction: (id: string, name: string, action: "approve" | "reject") => void;
}) {
  const userName = item.profiles?.nama_lengkap || "Pengguna JARIMAS";
  const cleanPhone = (item.profiles?.nomor_hp || "").replace(/[^0-9]/g, "");
  const waPhone = cleanPhone.startsWith("0") ? `62${cleanPhone.slice(1)}` : cleanPhone;

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3 shadow-xs hover:border-primary/40 transition-all">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        {/* Info Pemohon & Komunitas */}
        <div className="space-y-2.5 flex-1 min-w-0">
          {/* Header Badges */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Tier Badge */}
            <span
              className={cn(
                "text-[10px] px-2.5 py-0.5 rounded-lg font-bold uppercase border",
                item.tierLevel === "RT" && "bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border-cyan-500/30",
                item.tierLevel === "RW" && "bg-primary/10 text-primary border-primary/30",
                item.tierLevel === "Kelurahan" && "bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border-indigo-500/30",
                item.tierLevel === "Kecamatan" && "bg-secondary/10 text-secondary border-secondary/30",
                item.tierLevel === "Satuan PAUD" && "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
                item.tierLevel === "Posyandu" && "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30",
                item.tierLevel === "PKBM & SKB" && "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/30",
                !item.tierLevel && "bg-muted text-muted-foreground border-border"
              )}
            >
              TINGKAT {item.tierLevel?.toUpperCase() || "KOMUNITAS"}
            </span>

            {/* Role Tag */}
            <span className="text-[10px] px-2.5 py-0.5 rounded-lg font-bold uppercase bg-primary/10 text-primary border border-primary/20">
              {item.peran_diajukan || item.peran}
            </span>

            {item.targetApproverTitle && (
              <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded-md border border-border font-medium">
                Wewenang: {item.targetApproverTitle}
              </span>
            )}
          </div>

          {/* Name & Contacts */}
          <div>
            <h4 className="text-base font-bold text-foreground flex items-center gap-2">
              <span>{userName}</span>
            </h4>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground font-mono mt-0.5">
              <span>{item.profiles?.email || "-"}</span>
              {item.profiles?.nomor_hp && (
                <a
                  href={`https://wa.me/${waPhone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-primary font-medium hover:underline min-h-[24px]"
                >
                  <Phone className="h-3 w-3" />
                  <span>{item.profiles.nomor_hp}</span>
                </a>
              )}
            </div>
          </div>

          {/* Survey Result Badges */}
          {(item.berdomisili || item.kk_terdaftar) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-muted-foreground font-medium">Hasil Survey:</span>
              {item.berdomisili && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <Home className="h-3 w-3" />
                  Berdomisili Disini
                </span>
              )}
              {item.kk_terdaftar && (
                <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  <FileText className="h-3 w-3" />
                  KK Terdaftar
                </span>
              )}
            </div>
          )}

          {/* Community Info Box */}
          <div className="rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground space-y-0.5">
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>{item.komunitas?.nama || "Komunitas"}</span>
              {item.komunitas?.jenis && (
                <span className="text-[10px] font-normal text-muted-foreground">
                  ({item.komunitas.jenis.replace("_", " ")})
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <MapPin className="h-3 w-3 text-muted-foreground/70 shrink-0" />
              <span>{item.komunitas?.lokasi || "Kota Tegal"}</span>
            </div>
          </div>
        </div>

        {/* Action Buttons: Setujui & Tolak */}
        <div className="flex sm:flex-col items-center gap-2 shrink-0 pt-2 sm:pt-0 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onAction(item.id, userName, "approve")}
            disabled={isProcessing}
            className="flex-1 sm:flex-none inline-flex min-h-[44px] h-11 w-full sm:w-28 items-center justify-center gap-1.5 rounded-lg bg-primary hover:bg-primary/90 px-4 text-xs font-bold text-primary-foreground transition-all disabled:opacity-50 cursor-pointer active:scale-98 shadow-xs"
          >
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>Setujui</span>
          </button>

          <button
            type="button"
            onClick={() => onAction(item.id, userName, "reject")}
            disabled={isProcessing}
            className="flex-1 sm:flex-none inline-flex min-h-[44px] h-11 w-full sm:w-28 items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-500/20 transition-all disabled:opacity-50 cursor-pointer active:scale-98"
          >
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            <span>Tolak</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// -------------------------------------------------------------
// Sub-Komponen: Empty State
// -------------------------------------------------------------
function EmptyApprovalState({
  searchQuery,
  approvalsTotal,
  onResetSearch,
  emptyMessage,
}: {
  searchQuery: string;
  approvalsTotal: number;
  onResetSearch: () => void;
  emptyMessage: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-8 text-center space-y-2 shadow-xs">
      <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-xl bg-primary/10 text-primary">
        <CheckCircle2 className="h-6 w-6" />
      </div>
      <h4 className="text-sm font-bold text-foreground">
        {searchQuery
          ? "Tidak Ada Hasil Pencarian"
          : approvalsTotal === 0
          ? "Semua Permohonan Selesai Diproses"
          : "Tidak Ada Permohonan pada Kategori Ini"}
      </h4>
      <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
        {searchQuery
          ? `Tidak ditemukan permohonan yang cocok dengan kata kunci "${searchQuery}". Coba kata kunci lain.`
          : approvalsTotal === 0
          ? "Semua permohonan warga dan verifikasi peran di wilayah kewenangan Anda telah diproses. Permohonan baru akan muncul secara otomatis di sini."
          : emptyMessage}
      </p>
      {searchQuery && (
        <button
          type="button"
          onClick={onResetSearch}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline pt-2 cursor-pointer min-h-[36px]"
        >
          <X className="h-3.5 w-3.5" />
          <span>Reset Pencarian</span>
        </button>
      )}
    </div>
  );
}
