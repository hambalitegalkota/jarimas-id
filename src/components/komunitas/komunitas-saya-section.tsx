"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Users,
  Sparkles,
  Building2,
  BookOpen,
  MapPin,
  CheckCircle2,
  Clock,
  XCircle,
  ArrowRight,
  UserCheck,
  Calendar,
  LogIn,
  LogOut,
  AlertTriangle,
  X,
  Loader2,
  Home,
} from "lucide-react";
import type { UserJoinedKomunitas } from "@/types/database";
import { cn, isRoleAdmin, toValidUUID, formatPeranDisplay } from "@/lib/utils";
import { UnifiedWargaCard, type WargaTierItem } from "@/components/komunitas/unified-warga-card";
import { extractKomunitasMetadata } from "@/lib/admin-helpers";
import { getKomunitasTierDisplay } from "@/lib/komunitas-labels";
import { getPosyanduCoverageDisplay } from "@/lib/data-anak-helpers";
import { getWargaHierarchyChain, findKecamatanByKelurahan, slugify } from "@/lib/constants/tegal-data";
import { leaveKomunitas } from "@/app/actions/komunitas";

interface KomunitasSayaSectionProps {
  userJoinedList: UserJoinedKomunitas[];
  currentUserId?: string | null;
}

export function KomunitasSayaSection({
  userJoinedList,
  currentUserId,
}: KomunitasSayaSectionProps) {
  const [joinedList, setJoinedList] = useState<UserJoinedKomunitas[]>(userJoinedList);
  const [leaveTarget, setLeaveTarget] = useState<UserJoinedKomunitas | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const handleConfirmLeave = async () => {
    if (!leaveTarget) return;
    setIsLeaving(true);
    setFeedback(null);

    try {
      const res = await leaveKomunitas({ komunitasId: leaveTarget.id });
      if (res.success) {
        setJoinedList((prev) => prev.filter((item) => item.id !== leaveTarget.id && item.membershipId !== leaveTarget.membershipId));
        setFeedback({
          type: "success",
          message: res.message || "Berhasil keluar dari komunitas.",
        });
        setLeaveTarget(null);
      } else {
        setFeedback({
          type: "error",
          message: res.message || "Gagal keluar dari komunitas.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        message: err.message || "Terjadi kesalahan.",
      });
    } finally {
      setIsLeaving(false);
    }
  };

  // Jika user belum login, tampilkan banner ajakan login
  if (!currentUserId) {
    return (
      <div className="rounded-2xl border-2 border-slate-200 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-2 border-blue-200 bg-blue-50 text-blue-700 font-mono">
            <UserCheck className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
              Ingin melihat komunitas yang Anda ikuti?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Masuk ke akun Anda untuk mengakses Posyandu, RT/RW Warga Kita, PAUD, serta PKBM &amp; SKB yang telah Anda ikuti.
            </p>
          </div>
        </div>

        <Link
          href="/login"
          className="inline-flex min-h-[48px] h-12 items-center justify-center gap-2 rounded-xl bg-blue-700 hover:bg-blue-800 px-6 text-base font-bold text-white transition-all shadow-xs shrink-0"
        >
          <LogIn className="h-4 w-4" />
          <span>Masuk / Daftar</span>
        </Link>
      </div>
    );
  }

  // Jika user sudah login tapi belum bergabung ke komunitas manapun
  if (joinedList.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 sm:p-8 space-y-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 border-2 border-blue-200 text-blue-700 mx-auto">
          <UserCheck className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-slate-900">
            Komunitas Saya (0 Tergabung)
          </h3>
          <p className="text-sm text-slate-600 max-w-xl mx-auto leading-relaxed">
            Anda belum bergabung dengan komunitas manapun. Temukan Posyandu di lingkungan Anda, Komunitas RT Warga Kita, Satuan PAUD, atau PKBM &amp; SKB pada daftar di bawah dan klik tombol <span className="font-bold text-blue-700">Gabung</span> untuk mulai terhubung.
          </p>
        </div>
      </div>
    );
  }

  // Pisahkan Komunitas Warga Kita dan Komunitas Lainnya
  const wargaKitaItems = joinedList.filter(
    (item) => item.jenis === "warga_kita"
  );
  const otherItems = joinedList.filter(
    (item) => item.jenis !== "warga_kita"
  );

  let wargaKitaSummary: {
    title: string;
    lokasi: string;
    highestRole: string;
    highestStatus: "approved" | "pending" | "rejected";
    primaryId: string;
    tiers: WargaTierItem[];
  } | null = null;

  if (wargaKitaItems.length > 0) {
    let rtItem: UserJoinedKomunitas | undefined;
    let rwItem: UserJoinedKomunitas | undefined;
    let kelItem: UserJoinedKomunitas | undefined;
    let kecItem: UserJoinedKomunitas | undefined;
    let kotaItem: UserJoinedKomunitas | undefined;

    for (const item of wargaKitaItems) {
      const meta = extractKomunitasMetadata(item);
      if (meta.hasRt) {
        if (!rtItem || isRoleAdmin(item.peran)) rtItem = item;
      } else if (meta.hasRw) {
        if (!rwItem || isRoleAdmin(item.peran)) rwItem = item;
      } else if (meta.hasKel) {
        if (!kelItem || isRoleAdmin(item.peran)) kelItem = item;
      } else if (meta.rawKec && meta.rawKec !== "Kota Tegal") {
        if (!kecItem || isRoleAdmin(item.peran)) kecItem = item;
      } else {
        if (!kotaItem || isRoleAdmin(item.peran)) kotaItem = item;
      }
    }

    // Prioritaskan metadata dari level terdalam (RT -> RW -> Kelurahan -> Kecamatan -> Kota)
    const primaryAnchor =
      rtItem || rwItem || kelItem || kecItem || kotaItem || wargaKitaItems[0];
    const anchorMeta = extractKomunitasMetadata(primaryAnchor);

    const rt = rtItem
      ? extractKomunitasMetadata(rtItem).rt
      : anchorMeta.hasRt
      ? anchorMeta.rt
      : "";

    const rw = rwItem
      ? extractKomunitasMetadata(rwItem).rw
      : rtItem
      ? extractKomunitasMetadata(rtItem).rw
      : anchorMeta.hasRw
      ? anchorMeta.rw
      : "";

    const rawKelVal = kelItem
      ? extractKomunitasMetadata(kelItem).rawKel
      : rwItem
      ? extractKomunitasMetadata(rwItem).rawKel
      : rtItem
      ? extractKomunitasMetadata(rtItem).rawKel
      : anchorMeta.hasKel
      ? anchorMeta.rawKel
      : "";
    const kel = rawKelVal && rawKelVal !== "Semua Kelurahan" ? rawKelVal : "";

    let kec = kecItem
      ? extractKomunitasMetadata(kecItem).rawKec
      : kelItem
      ? extractKomunitasMetadata(kelItem).rawKec
      : rwItem
      ? extractKomunitasMetadata(rwItem).rawKec
      : rtItem
      ? extractKomunitasMetadata(rtItem).rawKec
      : anchorMeta.rawKec !== "Kota Tegal"
      ? anchorMeta.rawKec
      : "";

    if ((!kec || kec === "Kota Tegal") && kel) {
      const foundKec = findKecamatanByKelurahan(kel);
      if (foundKec) kec = foundKec;
    }
    if (!kec) kec = "Kota Tegal";

    // Dapatkan rantai hierarki deterministik 4 tingkat
    const hierarchyChain = getWargaHierarchyChain({
      kecamatan: kec !== "Kota Tegal" ? kec : undefined,
      kelurahan: kel || undefined,
      rw: rw || undefined,
      rt: rt || undefined,
    });

    const chainKec = hierarchyChain.find((c) => {
      const m = extractKomunitasMetadata(c);
      return !m.hasKel && !m.hasRw && !m.hasRt && m.rawKec !== "Kota Tegal";
    });
    const chainKel = hierarchyChain.find((c) => {
      const m = extractKomunitasMetadata(c);
      return m.hasKel && !m.hasRw && !m.hasRt;
    });
    const chainRw = hierarchyChain.find((c) => {
      const m = extractKomunitasMetadata(c);
      return m.hasRw && !m.hasRt;
    });
    const chainRt = hierarchyChain.find((c) => {
      const m = extractKomunitasMetadata(c);
      return m.hasRt;
    });

    // Fallback ID deterministik jika komunitas_id belum tersimpan di list
    const fallbackKecId = kec && kec !== "Kota Tegal" ? toValidUUID(`kom-warga-${slugify(kec)}`) : undefined;
    const fallbackKelId = kec && kec !== "Kota Tegal" && kel ? toValidUUID(`kom-warga-${slugify(kec)}-${slugify(kel)}`) : undefined;
    const fallbackRwId = kec && kec !== "Kota Tegal" && kel && rw ? toValidUUID(`kom-warga-${slugify(kec)}-${slugify(kel)}-rw${rw.replace(/\D/g, "").padStart(2, "0")}`) : undefined;
    const fallbackRtId = kec && kec !== "Kota Tegal" && kel && rw && rt ? toValidUUID(`kom-warga-${slugify(kec)}-${slugify(kel)}-rw${rw.replace(/\D/g, "").padStart(2, "0")}-rt${rt.replace(/\D/g, "").padStart(2, "0")}`) : undefined;

    const rtKomId = rtItem?.id || (chainRt ? toValidUUID(chainRt.id) : fallbackRtId);
    const rwKomId = rwItem?.id || (chainRw ? toValidUUID(chainRw.id) : fallbackRwId);
    const kelKomId = kelItem?.id || (chainKel ? toValidUUID(chainKel.id) : fallbackKelId);
    const kecKomId = kecItem?.id || (chainKec ? toValidUUID(chainKec.id) : fallbackKecId);

    let formattedTitle = "Warga Kota Tegal";
    if (rt && rw && kel) {
      formattedTitle = `Warga RT ${rt} / RW ${rw}, Kel. ${kel}`;
    } else if (rw && kel) {
      formattedTitle = `Warga RW ${rw}, Kel. ${kel}`;
    } else if (kel) {
      formattedTitle = `Warga Kelurahan ${kel}`;
    } else if (kec && kec !== "Kota Tegal") {
      formattedTitle = `Warga Kecamatan ${kec}`;
    }

    let highestRole = "Penduduk";
    let highestStatus: "approved" | "pending" | "rejected" = "approved";
    if (rtItem && isRoleAdmin(rtItem.peran)) {
      highestRole = rtItem.peran;
      highestStatus = rtItem.status;
    } else if (rwItem && isRoleAdmin(rwItem.peran)) {
      highestRole = rwItem.peran;
      highestStatus = rwItem.status;
    } else if (kelItem && isRoleAdmin(kelItem.peran)) {
      highestRole = kelItem.peran;
      highestStatus = kelItem.status;
    } else if (kecItem && isRoleAdmin(kecItem.peran)) {
      highestRole = kecItem.peran;
      highestStatus = kecItem.status;
    } else if (kotaItem && isRoleAdmin(kotaItem.peran)) {
      highestRole = kotaItem.peran;
      highestStatus = kotaItem.status;
    } else {
      const approvedItem = wargaKitaItems.find((i) => i.status === "approved");
      if (approvedItem) {
        highestRole = approvedItem.peran;
        highestStatus = "approved";
      } else {
        highestRole = wargaKitaItems[0].peran;
        highestStatus = wargaKitaItems[0].status;
      }
    }

    const primaryId =
      rtKomId || rwKomId || kelKomId || kecKomId || wargaKitaItems[0].id;

    wargaKitaSummary = {
      title: formattedTitle,
      lokasi: `${kel ? `Kel. ${kel}, ` : ""}${kec !== "Kota Tegal" ? `Kec. ${kec}, ` : ""}Kota Tegal`,
      highestRole,
      highestStatus,
      primaryId,
      tiers: [
        {
          label: "RT",
          wilayah: rt ? `RT ${rt}` : "-",
          komunitasId: rtKomId,
          peran: rtItem?.peran || (rt ? "Penduduk" : undefined),
          status: rtItem?.status || (rt ? "approved" : undefined),
          jumlahAnggota: rtItem?.jumlah_anggota,
        },
        {
          label: "RW",
          wilayah: rw ? `RW ${rw}` : "-",
          komunitasId: rwKomId,
          peran: rwItem?.peran || (rw ? "Penduduk" : undefined),
          status: rwItem?.status || (rw ? "approved" : undefined),
          jumlahAnggota: rwItem?.jumlah_anggota,
        },
        {
          label: "Kelurahan",
          wilayah: kel ? `Kel. ${kel}` : "-",
          komunitasId: kelKomId,
          peran: kelItem?.peran || (kel ? "Penduduk" : undefined),
          status: kelItem?.status || (kel ? "approved" : undefined),
          jumlahAnggota: kelItem?.jumlah_anggota,
        },
        {
          label: "Kecamatan",
          wilayah: kec && kec !== "Kota Tegal" ? `Kec. ${kec}` : "Kec. Kota Tegal",
          komunitasId: kecKomId,
          peran: kecItem?.peran || kotaItem?.peran || "Penduduk",
          status: kecItem?.status || kotaItem?.status || "approved",
          jumlahAnggota: kecItem?.jumlah_anggota,
        },
      ],
    };
  }

  const totalSummaryCount = (wargaKitaSummary ? 1 : 0) + otherItems.length;

  return (
    <section className="rounded-2xl border-2 border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-xs">
      {/* Header Section */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-slate-900">
                Komunitas Saya
              </h2>
              <span className="rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-800 border border-blue-200">
                {totalSummaryCount} KOMUNITAS
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-600">
              Komunitas yang telah Anda ikuti. Klik tingkatan wilayah lalu pilih &ldquo;Lihat Komunitas&rdquo;.
            </p>
          </div>
        </div>
      </div>

      {/* Grid Komunitas yang Diikuti */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Kartu Warga Kita Terpadu (Interaktif 4 Jenjang) */}
        {wargaKitaSummary && (
          <div className="col-span-full">
            <UnifiedWargaCard
              title={wargaKitaSummary.title}
              lokasi={wargaKitaSummary.lokasi}
              highestRole={wargaKitaSummary.highestRole}
              highestStatus={wargaKitaSummary.highestStatus}
              primaryKomunitasId={wargaKitaSummary.primaryId}
              tiers={wargaKitaSummary.tiers}
            />
          </div>
        )}

        {/* 2. Kartu Komunitas Lainnya (Posyandu, PAUD, PKBM & SKB) */}
        {otherItems.map((item) => {
          let formattedTitle = item.nama;
          const isItemBerjenjang =
            (item.nama || "").toLowerCase().includes("komunitas posyandu") ||
            (item.nama || "").toLowerCase().includes("komunitas paud") ||
            (item.nama || "").toLowerCase().startsWith("komunitas") ||
            (typeof item.id === "string" && (
              item.id.startsWith("kom-posyandu-") ||
              item.id.startsWith("kom-paud-")
            ));

          const itemKecamatan = item.kecamatan || (item.kelurahan ? findKecamatanByKelurahan(item.kelurahan) : null) || "tegal-timur";
          const itemKelurahan = item.kelurahan;

          if (item.jenis === "posyandu") {
            const rawNama = (item.nama || "").trim();
            if (rawNama.toLowerCase().includes("komunitas posyandu")) {
              formattedTitle = rawNama.replace(/^(posyandu\s+)+(komunitas\s+posyandu)/i, "$2");
            } else if (rawNama.toLowerCase().startsWith("komunitas")) {
              formattedTitle = rawNama;
            } else {
              const cleanName = rawNama.replace(/^(Posyandu\s*)+/gi, "").trim();
              formattedTitle = cleanName ? `Posyandu ${cleanName}` : "Posyandu";
            }
          } else if (item.jenis === "satuan_paud") {
            formattedTitle = item.nama;
          } else if (item.jenis === "pkbm_skb") {
            formattedTitle = item.nama;
          }

          const isApproved = item.status === "approved";
          const isPending = item.status === "pending";

          return (
            <div
              key={item.membershipId}
              className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-5 space-y-4 transition-all hover:border-slate-300 shadow-xs"
            >
              {/* Top Header Card */}
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2",
                      item.jenis === "posyandu" &&
                        "bg-emerald-50 text-emerald-700 border-emerald-200",
                      item.jenis === "satuan_paud" &&
                        "bg-sky-50 text-sky-800 border-sky-200",
                      item.jenis === "pkbm_skb" &&
                        "bg-amber-50 text-amber-800 border-amber-200"
                    )}
                  >
                    {item.jenis === "posyandu" && (
                      <Sparkles className="h-5 w-5" />
                    )}
                    {item.jenis === "satuan_paud" && (
                      <Building2 className="h-5 w-5" />
                    )}
                    {item.jenis === "pkbm_skb" && (
                      <BookOpen className="h-5 w-5" />
                    )}
                  </div>

                  {/* Status & Peran Badge & Tombol Keluar */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isApproved && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 border-2 border-emerald-300">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>{formatPeranDisplay(item.peran).toUpperCase()}</span>
                      </span>
                    )}
                    {isPending && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 border-2 border-amber-300">
                        <Clock className="h-4 w-4 text-amber-600" />
                        <span>PENDING</span>
                      </span>
                    )}
                    {item.status === "rejected" && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-900 border-2 border-rose-300">
                        <XCircle className="h-4 w-4 text-rose-600" />
                        <span>DITOLAK</span>
                      </span>
                    )}

                    {/* Tombol Keluar Komunitas */}
                    <button
                      type="button"
                      onClick={() => setLeaveTarget(item)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-all cursor-pointer"
                      title={`Keluar dari ${formattedTitle}`}
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Nama & Wilayah */}
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-slate-900 line-clamp-1 leading-snug">
                      {formattedTitle}
                    </h3>
                    {(() => {
                      const td = getKomunitasTierDisplay(item);
                      return (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold shrink-0",
                            td.scopeBadgeClassName
                          )}
                        >
                          <span>{td.scopeBadge}</span>
                          <span className="opacity-50">•</span>
                          <span>{td.tierKindLabel}</span>
                        </span>
                      );
                    })()}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-600 mt-1">
                    <span className="flex items-center gap-1 shrink-0">
                      <MapPin className="h-3.5 w-3.5 text-slate-500" />
                      {item.kelurahan || "Tegal"}, {item.kecamatan || "Kota Tegal"}
                    </span>
                    {item.jenis === "posyandu" && !isItemBerjenjang && (() => {
                      const cov = getPosyanduCoverageDisplay(item);
                      return cov.isMapped ? (
                        <>
                          <span className="text-slate-400">•</span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 text-emerald-800 font-semibold px-2 py-0.5 text-xs border border-emerald-200">
                            <Home className="h-3 w-3 shrink-0 text-emerald-600" />
                            <span>{cov.label}</span>
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-400">•</span>
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 text-amber-800 font-semibold px-2 py-0.5 text-xs border border-amber-200">
                            <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                            <span>Belum Dipetakan</span>
                          </span>
                        </>
                      );
                    })()}
                    <span className="text-slate-400">•</span>
                    <span className="font-mono text-slate-900">{item.jumlah_anggota} Anggota</span>
                  </div>
                </div>

                {/* Jadwal jika ada */}
                {item.jadwal && (
                  <div className="flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                    <Calendar className="h-4 w-4 text-blue-700 shrink-0" />
                    <span className="truncate">{item.jadwal}</span>
                  </div>
                )}

                {/* Forum Koordinasi Berjenjang untuk Kader Posyandu */}
                {item.jenis === "posyandu" && !isItemBerjenjang && (
                  <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-blue-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                        Komunitas Berjenjang yang Diikuti (Forum Koordinasi Kader)
                      </span>
                      <span className="text-[10px] font-semibold text-sky-800 bg-sky-100 px-2 py-0.5 rounded border border-sky-300">
                        Rekap Wilayah • Otomatis Terhubung
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Sebagai kader/anggota posyandu ini, Anda terhubung dalam forum koordinasi kader berjenjang:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5 text-xs font-bold">
                      {itemKelurahan && (
                        <Link
                          href={`/komunitas/kom-posyandu-${slugify(itemKecamatan)}-${slugify(itemKelurahan)}`}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-all text-slate-800 group shadow-2xs"
                        >
                          <div className="min-w-0 pr-1">
                            <span className="block text-[10px] font-medium text-slate-500 uppercase">Rekap Kelurahan</span>
                            <span className="block truncate text-xs font-bold text-slate-900 group-hover:text-blue-700">
                              Kel. {itemKelurahan}
                            </span>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                      )}
                      {itemKecamatan && (
                        <Link
                          href={`/komunitas/kom-posyandu-${slugify(itemKecamatan)}`}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-all text-slate-800 group shadow-2xs"
                        >
                          <div className="min-w-0 pr-1">
                            <span className="block text-[10px] font-medium text-slate-500 uppercase">Rekap Kecamatan</span>
                            <span className="block truncate text-xs font-bold text-slate-900 group-hover:text-blue-700">
                              Kec. {itemKecamatan}
                            </span>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                      )}
                      <Link
                        href="/komunitas/kom-posyandu-kota-tegal"
                        className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-blue-200 hover:border-blue-400 hover:bg-blue-50 transition-all text-slate-800 group shadow-2xs"
                      >
                        <div className="min-w-0 pr-1">
                          <span className="block text-[10px] font-medium text-slate-500 uppercase">Rekap Kota</span>
                          <span className="block truncate text-xs font-bold text-slate-900 group-hover:text-blue-700">
                            Kota Tegal
                          </span>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-blue-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </Link>
                    </div>
                  </div>
                )}

                {/* Forum Koordinasi Berjenjang untuk Satuan PAUD */}
                {item.jenis === "satuan_paud" && !isItemBerjenjang && (
                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-bold text-sky-900 uppercase tracking-wider flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-sky-700 shrink-0" />
                        Komunitas Berjenjang yang Diikuti (Forum Satuan PAUD)
                      </span>
                      <span className="text-[10px] font-semibold text-sky-800 bg-sky-100 px-2 py-0.5 rounded border border-sky-300">
                        Rekap Wilayah • Otomatis Terhubung
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Sebagai pendidik/anggota satuan PAUD ini, Anda terhubung dalam forum koordinasi berjenjang:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-0.5 text-xs font-bold">
                      {itemKelurahan && (
                        <Link
                          href={`/komunitas/kom-paud-${slugify(itemKecamatan)}-${slugify(itemKelurahan)}`}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-sky-200 hover:border-sky-400 hover:bg-sky-50 transition-all text-slate-800 group shadow-2xs"
                        >
                          <div className="min-w-0 pr-1">
                            <span className="block text-[10px] font-medium text-slate-500 uppercase">Rekap Kelurahan</span>
                            <span className="block truncate text-xs font-bold text-slate-900 group-hover:text-sky-700">
                              Kel. {itemKelurahan}
                            </span>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                      )}
                      {itemKecamatan && (
                        <Link
                          href={`/komunitas/kom-paud-${slugify(itemKecamatan)}`}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-sky-200 hover:border-sky-400 hover:bg-sky-50 transition-all text-slate-800 group shadow-2xs"
                        >
                          <div className="min-w-0 pr-1">
                            <span className="block text-[10px] font-medium text-slate-500 uppercase">Rekap Kecamatan</span>
                            <span className="block truncate text-xs font-bold text-slate-900 group-hover:text-sky-700">
                              Kec. {itemKecamatan}
                            </span>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                      )}
                      <Link
                        href="/komunitas/kom-paud-kota-tegal"
                        className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-sky-200 hover:border-sky-400 hover:bg-sky-50 transition-all text-slate-800 group shadow-2xs"
                      >
                        <div className="min-w-0 pr-1">
                          <span className="block text-[10px] font-medium text-slate-500 uppercase">Rekap Kota</span>
                          <span className="block truncate text-xs font-bold text-slate-900 group-hover:text-sky-700">
                            Kota Tegal
                          </span>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-sky-700 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              {/* Tombol Lihat Komunitas */}
              <div className="pt-2 border-t-2 border-slate-100">
                {isApproved ? (
                  <Link
                    href={`/komunitas/${item.id}`}
                    className={cn(
                      "group flex min-h-[48px] h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-base font-bold text-white transition-all shadow-xs",
                      item.jenis === "warga_kita" && "bg-blue-700 hover:bg-blue-800",
                      item.jenis === "posyandu" && "bg-blue-700 hover:bg-blue-800",
                      item.jenis === "satuan_paud" && "bg-sky-600 hover:bg-sky-700",
                      item.jenis === "pkbm_skb" && "bg-amber-600 hover:bg-amber-700",
                      !["warga_kita", "posyandu", "satuan_paud", "pkbm_skb"].includes(item.jenis) && "bg-blue-700 hover:bg-blue-800"
                    )}
                    title={`Masuk ke ${formattedTitle}`}
                  >
                    <span>Lihat Komunitas</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  </Link>
                ) : (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Link
                      href={`/komunitas/${item.id}`}
                      className="group flex flex-1 min-h-[48px] h-12 items-center justify-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-4 text-base font-bold text-slate-800 transition-colors hover:bg-slate-50"
                    >
                      <span>Kunjungi</span>
                      <ArrowRight className="h-4 w-4 text-slate-500 transition-transform group-hover:translate-x-1" />
                    </Link>
                    <span className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[48px] h-12 rounded-xl bg-amber-50 border-2 border-amber-200 text-sm font-bold text-amber-900 shrink-0">
                      <Clock className="h-4 w-4 text-amber-600" />
                      <span>Menunggu</span>
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Konfirmasi Keluar Komunitas dari Komunitas Saya */}
      {leaveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-in fade-in">
          <div className="w-full max-w-md rounded-2xl border-2 border-slate-200 bg-white p-6 shadow-2xl space-y-5 animate-in zoom-in-95">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 border-2 border-rose-200 text-rose-600">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Keluar Komunitas?
                  </h3>
                  <p className="text-xs font-semibold text-slate-500">
                    Konfirmasi Keanggotaan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isLeaving && setLeaveTarget(null)}
                disabled={isLeaving}
                className="rounded-xl p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-600">
              <p>
                Apakah Anda yakin ingin keluar dan berhenti bergabung dari komunitas berikut?
              </p>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <p className="font-bold text-slate-900 text-base">
                  {leaveTarget.nama}
                </p>
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>{leaveTarget.kelurahan || "Tegal"}, {leaveTarget.kecamatan || "Kota Tegal"}</span>
                  <span className="font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                    {formatPeranDisplay(leaveTarget.peran)}
                  </span>
                </div>
              </div>
              {leaveTarget.jenis === "warga_kita" && (
                <p className="text-xs text-rose-600 font-semibold leading-relaxed">
                  * Keluar dari komunitas RT akan otomatis menghapus keterhubungan di jenjang RW, Kelurahan, dan Kecamatan.
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLeaveTarget(null)}
                disabled={isLeaving}
                className="flex-1 h-11 rounded-xl border-2 border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmLeave}
                disabled={isLeaving}
                className="flex-1 h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isLeaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <LogOut className="h-4 w-4" />
                    <span>Ya, Keluar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
