import { redirect } from "next/navigation";
import Link from "next/link";
import {
  User,
  Mail,
  ShieldCheck,
  Shield,
  Crown,
  LogOut,
  Building2,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  Compass,
  ArrowRight,
  Sparkles,
  Users,
  Package,
  ClipboardList,
  Trash2,
} from "lucide-react";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { logoutUser } from "@/app/actions/auth";
import { getRegisteredUsers } from "@/app/actions/pertemanan";
import {
  formatPeranDisplay,
  isRoleAdmin,
  toValidUUID,
  isSuperAdmin as checkIsSuperAdmin,
  isAdminPusat as checkIsAdminPusat,
  normalizeEmail,
} from "@/lib/utils";
import { extractKomunitasMetadata, getUserAdminInfo } from "@/lib/admin-helpers";
import { getWargaHierarchyChain, findKecamatanByKelurahan, slugify, findOrGenerateKomunitasSeed } from "@/lib/constants/tegal-data";
import { type WargaTierItem } from "@/components/komunitas/unified-warga-card";
import { filterLowestHierarchicalCommunities } from "@/lib/data-anak-helpers";
import { ProfilKomunitasSection } from "@/components/profil/profil-komunitas-section";
import { EditProfilDialog } from "@/components/profil/edit-profil-dialog";
import { ShareProfileCard } from "@/components/profil/share-profile-card";
import { PrintButton } from "@/components/ui/print-button";
import type { AnggotaKomunitas } from "@/types/database";

interface ProfilePageProps {
  searchParams: Promise<{
    section?: string;
  }>;
}

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const resolvedSearchParams = await searchParams;
  const requestedSection = resolvedSearchParams?.section;
  if (requestedSection) {
    if (
      requestedSection === "pusat_verifikasi" ||
      requestedSection === "monitoring_wilayah" ||
      requestedSection === "permohonan_warga"
    ) {
      redirect("/admin/verifikasi");
    }
    if (requestedSection === "kelola_pengguna") {
      redirect("/admin/pengguna");
    }
    if (requestedSection === "admin_bidang") {
      redirect("/admin/bidang");
    }
    if (requestedSection === "kelola_komunitas") {
      redirect("/admin/komunitas");
    }
    if (requestedSection === "pembersih_data") {
      redirect("/admin/sistem");
    }
  }

  const supabase = await createClient();

  // 1. Ambil session user aktif
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/login");
  }

  // 2. Ambil data profil pengguna dari tabel `profiles` (hanya kolom yang diperlukan)
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin, is_admin_pusat, username, bio, is_profil_publik")
    .eq("id", user.id)
    .maybeSingle();

  const namaLengkap =
    profile?.nama_lengkap ||
    user.user_metadata?.nama_lengkap ||
    user.email?.split("@")[0] ||
    "Pengguna JARIMAS";
  const userEmail = profile?.email || user.email || "-";

  const isSuperAdmin = checkIsSuperAdmin({
    ...profile,
    email: userEmail,
    nama_lengkap: namaLengkap,
    id: user.id,
  });

  const isAdminPusatUser =
    !isSuperAdmin &&
    checkIsAdminPusat({
      ...profile,
      email: userEmail,
      nama_lengkap: namaLengkap,
      id: user.id,
    });

  // Self-healing / sinkronisasi untuk Admin Pusat (Jarimas Indonesia):
  // Pastikan di database is_admin_pusat = true dan is_super_admin = false
  const adminClient = createAdminClient() || supabase;

  if (isAdminPusatUser && (profile?.is_admin_pusat !== true || profile?.is_super_admin === true)) {
    try {
      await adminClient
        .from("profiles")
        .update({
          is_admin_pusat: true,
          is_super_admin: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);
      if (profile) {
        profile.is_admin_pusat = true;
        profile.is_super_admin = false;
      }
    } catch (adminPusatErr) {
      console.warn("Gagal sinkronisasi Admin Pusat profile di DB:", adminPusatErr);
    }
  }

  // Self-healing / normalisasi: jika akun BUKAN Super Admin dan BUKAN Admin Pusat tetapi is_super_admin/is_admin_pusat di DB masih true (misal: kreasi.hambali@gmail.com), kembalikan ke false
  if (!isSuperAdmin && !isAdminPusatUser && (profile?.is_super_admin === true || profile?.is_admin_pusat === true)) {
    try {
      await adminClient
        .from("profiles")
        .update({
          is_super_admin: false,
          is_admin_pusat: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);
      if (profile) {
        profile.is_super_admin = false;
        profile.is_admin_pusat = false;
      }
    } catch (normErr) {
      console.warn("Gagal normalisasi status super admin non-admin:", normErr);
    }
  }

  // Self-healing: jika akun adalah Super Admin sah (Hambali Hidayat) tetapi is_super_admin di DB belum true, sinkronkan ke DB
  if (isSuperAdmin && (profile?.is_super_admin !== true || profile?.is_admin_pusat === true)) {
    try {
      await adminClient.from("profiles").upsert(
        {
          id: user.id,
          nama_lengkap: namaLengkap,
          email: normalizeEmail(userEmail),
          is_super_admin: true,
          is_admin_pusat: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
      if (profile) {
        profile.is_super_admin = true;
        profile.is_admin_pusat = false;
      }
    } catch (dbErr) {
      console.warn("Gagal auto-upgrade Super Admin profile di DB:", dbErr);
    }
  }

  // Identifikasi akun Jarimas Indonesia agar keterkaitan RA Permata Hati Kejambon tidak tampil di UI profil
  const isJarimasIndonesiaUser =
    isAdminPusatUser ||
    user.id === "1e729af1-f5b8-4a4d-983a-13a0253c6838" ||
    (userEmail || "").toLowerCase().includes("jarimas.id") ||
    namaLengkap.toLowerCase().includes("jarimas");

  // 3. Ambil data komunitas user dan komunitas buatan admin
  const [userJoinedResult, createdKomunitasResult] = await Promise.all([
    supabase
      .from("anggota_komunitas")
      .select("id, komunitas_id, peran, peran_diajukan, status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("komunitas")
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, created_by")
      .eq("created_by", user.id),
  ]);

  const hasAdminOrCreatorRole =
    isSuperAdmin ||
    isAdminPusatUser ||
    (createdKomunitasResult.data?.length || 0) > 0 ||
    (userJoinedResult.data || []).some(
      (r: any) => r.status === "approved" && isRoleAdmin(r.peran)
    );

  const registeredUsersResult = hasAdminOrCreatorRole
    ? await getRegisteredUsers()
    : { users: [] };

  const rawUserCommunities = [...(userJoinedResult.data || [])].filter((r: any) => {
    // Pastikan RA Permata Hati Kejambon tidak pernah tampil di profil Admin Pusat (Jarimas Indonesia)
    if (isJarimasIndonesiaUser && r.komunitas_id === "37270cc5-beae-446d-8317-4db53bcc295b") {
      return false;
    }
    return true;
  });

  // Pastikan komunitas yang dibuat oleh user tercakup
  const existingKomIdSet = new Set(rawUserCommunities.map((r: any) => r.komunitas_id));
  for (const createdKom of createdKomunitasResult.data || []) {
    if (!existingKomIdSet.has(createdKom.id)) {
      rawUserCommunities.push({
        id: `created-${createdKom.id}`,
        komunitas_id: createdKom.id,
        peran: isSuperAdmin ? "Super Admin" : isAdminPusatUser ? "Admin Pusat" : "Pengelola",
        peran_diajukan: null,
        status: "approved",
        created_at: new Date().toISOString(),
      });
      existingKomIdSet.add(createdKom.id);
    }
  }

  let userCommunities: any[] = [];

  if (rawUserCommunities.length > 0) {
    const komIds = [
      ...new Set(rawUserCommunities.map((r: any) => r.komunitas_id).filter(Boolean)),
    ];

    const [{ data: komData }, { data: memberCountRows }] = await Promise.all([
      komIds.length > 0
        ? supabase
            .from("komunitas")
            .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, created_by")
            .in("id", komIds)
        : Promise.resolve({ data: [] }),
      komIds.length > 0
        ? supabase
            .from("anggota_komunitas")
            .select("komunitas_id")
            .in("komunitas_id", komIds)
        : Promise.resolve({ data: [] }),
    ]);

    const countMap = new Map<string, number>();
    (memberCountRows || []).forEach((row: any) => {
      countMap.set(row.komunitas_id, (countMap.get(row.komunitas_id) || 0) + 1);
    });

    const komMap = new Map((komData || []).map((k: any) => [k.id, k]));

    userCommunities = rawUserCommunities.map((row: any) => {
      const kom = komMap.get(row.komunitas_id);
      const seedItem = findOrGenerateKomunitasSeed(row.komunitas_id);

      const namaKomunitas = kom?.nama || seedItem?.nama || "Komunitas Tegal";
      const jenisKomunitas = kom?.jenis || seedItem?.jenis || "posyandu";
      const rawKel = kom?.kelurahan || seedItem?.kelurahan || null;
      const rawKec =
        kom?.kecamatan ||
        seedItem?.kecamatan ||
        (rawKel ? findKecamatanByKelurahan(rawKel) : null);
      const lokasiKomunitas =
        kom?.lokasi ||
        seedItem?.lokasi ||
        [rawKel, rawKec, "Kota Tegal"].filter(Boolean).join(", ") ||
        "Kota Tegal";

      return {
        id: row.id,
        komunitas_id: row.komunitas_id,
        peran: formatPeranDisplay(row.peran),
        raw_peran: row.peran,
        peran_diajukan: row.peran_diajukan || null,
        status: row.status,
        created_at: row.created_at,
        komunitas: {
          id: row.komunitas_id,
          nama: namaKomunitas,
          jenis: jenisKomunitas,
          kecamatan: rawKec,
          kelurahan: rawKel,
          rw: kom?.rw || seedItem?.rw || null,
          rt: kom?.rt || seedItem?.rt || null,
          lokasi: lokasiKomunitas,
          deskripsi: kom?.deskripsi || seedItem?.deskripsi || null,
          created_by: kom?.created_by || null,
          jumlah_anggota: countMap.get(row.komunitas_id) || 1,
        },
      };
    });

    // Urutkan The Orbit Sixty ke posisi teratas
    userCommunities.sort((a, b) => {
      const aIsOrbit =
        a.komunitas_id === "6b73e2b8-e708-4d31-a467-333b068b4fd8" ||
        (a.komunitas.nama || "").toLowerCase().includes("orbit sixty");
      const bIsOrbit =
        b.komunitas_id === "6b73e2b8-e708-4d31-a467-333b068b4fd8" ||
        (b.komunitas.nama || "").toLowerCase().includes("orbit sixty");
      if (aIsOrbit && !bIsOrbit) return -1;
      if (!aIsOrbit && bIsOrbit) return 1;
      return 0;
    });
  }

  // Pisahkan Komunitas Warga Kita (untuk diringkas jadi 1 kartu) dan Komunitas lainnya (Posyandu, PAUD)
  const wargaKitaMemberships = userCommunities.filter(
    (item) => item.komunitas.jenis === "warga_kita"
  );
  // Saring komunitas berjenjang (Posyandu & PAUD) agar hanya menyisakan jenjang terendah
  const nonWargaMemberships = filterLowestHierarchicalCommunities(
    userCommunities.filter((item) => item.komunitas.jenis !== "warga_kita")
  );

  let wargaKitaSummary: {
    title: string;
    lokasi: string;
    highestRole: string;
    highestStatus: "approved" | "pending" | "rejected";
    primaryKomunitasId: string;
    tiers: WargaTierItem[];
  } | null = null;

  if (wargaKitaMemberships.length > 0) {
    let rtItem: (typeof wargaKitaMemberships)[0] | undefined;
    let rwItem: (typeof wargaKitaMemberships)[0] | undefined;
    let kelItem: (typeof wargaKitaMemberships)[0] | undefined;
    let kecItem: (typeof wargaKitaMemberships)[0] | undefined;
    let kotaItem: (typeof wargaKitaMemberships)[0] | undefined;

    for (const item of wargaKitaMemberships) {
      const meta = extractKomunitasMetadata(item.komunitas);
      if (meta.hasRt) {
        if (!rtItem || isRoleAdmin(item.raw_peran)) rtItem = item;
      } else if (meta.hasRw) {
        if (!rwItem || isRoleAdmin(item.raw_peran)) rwItem = item;
      } else if (meta.hasKel) {
        if (!kelItem || isRoleAdmin(item.raw_peran)) kelItem = item;
      } else if (meta.rawKec && meta.rawKec !== "Kota Tegal") {
        if (!kecItem || isRoleAdmin(item.raw_peran)) kecItem = item;
      } else {
        if (!kotaItem || isRoleAdmin(item.raw_peran)) kotaItem = item;
      }
    }

    // Prioritaskan metadata dari level terdalam (RT -> RW -> Kelurahan -> Kecamatan -> Kota)
    const primaryAnchor =
      rtItem || rwItem || kelItem || kecItem || kotaItem || wargaKitaMemberships[0];
    const anchorMeta = extractKomunitasMetadata(primaryAnchor.komunitas);

    const rt = rtItem
      ? extractKomunitasMetadata(rtItem.komunitas).rt
      : anchorMeta.hasRt
      ? anchorMeta.rt
      : "";

    const rw = rwItem
      ? extractKomunitasMetadata(rwItem.komunitas).rw
      : rtItem
      ? extractKomunitasMetadata(rtItem.komunitas).rw
      : anchorMeta.hasRw
      ? anchorMeta.rw
      : "";

    const rawKelVal = kelItem
      ? extractKomunitasMetadata(kelItem.komunitas).rawKel
      : rwItem
      ? extractKomunitasMetadata(rwItem.komunitas).rawKel
      : rtItem
      ? extractKomunitasMetadata(rtItem.komunitas).rawKel
      : anchorMeta.hasKel
      ? anchorMeta.rawKel
      : "";
    const kel = rawKelVal && rawKelVal !== "Semua Kelurahan" ? rawKelVal : "";

    let kec = kecItem
      ? extractKomunitasMetadata(kecItem.komunitas).rawKec
      : kelItem
      ? extractKomunitasMetadata(kelItem.komunitas).rawKec
      : rwItem
      ? extractKomunitasMetadata(rwItem.komunitas).rawKec
      : rtItem
      ? extractKomunitasMetadata(rtItem.komunitas).rawKec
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

    // Fallback ID deterministik jika komunitas_id belum tersimpan di memberships
    const fallbackKecId = kec && kec !== "Kota Tegal" ? toValidUUID(`kom-warga-${slugify(kec)}`) : undefined;
    const fallbackKelId = kec && kec !== "Kota Tegal" && kel ? toValidUUID(`kom-warga-${slugify(kec)}-${slugify(kel)}`) : undefined;
    const fallbackRwId = kec && kec !== "Kota Tegal" && kel && rw ? toValidUUID(`kom-warga-${slugify(kec)}-${slugify(kel)}-rw${rw.replace(/\D/g, "").padStart(2, "0")}`) : undefined;
    const fallbackRtId = kec && kec !== "Kota Tegal" && kel && rw && rt ? toValidUUID(`kom-warga-${slugify(kec)}-${slugify(kel)}-rw${rw.replace(/\D/g, "").padStart(2, "0")}-rt${rt.replace(/\D/g, "").padStart(2, "0")}`) : undefined;

    const rtKomId = rtItem?.komunitas_id || (chainRt ? toValidUUID(chainRt.id) : fallbackRtId);
    const rwKomId = rwItem?.komunitas_id || (chainRw ? toValidUUID(chainRw.id) : fallbackRwId);
    const kelKomId = kelItem?.komunitas_id || (chainKel ? toValidUUID(chainKel.id) : fallbackKelId);
    const kecKomId = kecItem?.komunitas_id || (chainKec ? toValidUUID(chainKec.id) : fallbackKecId);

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

    // Tentukan peran tertinggi untuk badge utama (Pengurus jika ada, atau Penduduk)
    let highestRole = "Penduduk";
    let highestStatus: "approved" | "pending" | "rejected" = "approved";

    if (rtItem && isRoleAdmin(rtItem.raw_peran)) {
      highestRole = rtItem.peran;
      highestStatus = rtItem.status;
    } else if (rwItem && isRoleAdmin(rwItem.raw_peran)) {
      highestRole = rwItem.peran;
      highestStatus = rwItem.status;
    } else if (kelItem && isRoleAdmin(kelItem.raw_peran)) {
      highestRole = kelItem.peran;
      highestStatus = kelItem.status;
    } else if (kecItem && isRoleAdmin(kecItem.raw_peran)) {
      highestRole = kecItem.peran;
      highestStatus = kecItem.status;
    } else if (kotaItem && isRoleAdmin(kotaItem.raw_peran)) {
      highestRole = kotaItem.peran;
      highestStatus = kotaItem.status;
    } else {
      const approvedItem = wargaKitaMemberships.find(
        (i) => i.status === "approved"
      );
      if (approvedItem) {
        highestRole = approvedItem.peran;
        highestStatus = "approved";
      } else {
        highestRole = wargaKitaMemberships[0].peran;
        highestStatus = wargaKitaMemberships[0].status;
      }
    }

    const primaryKomunitasId =
      rtKomId || rwKomId || kelKomId || kecKomId || wargaKitaMemberships[0].komunitas_id;

    wargaKitaSummary = {
      title: formattedTitle,
      lokasi: `${kel ? `Kel. ${kel}, ` : ""}${kec !== "Kota Tegal" ? `Kec. ${kec}, ` : ""}Kota Tegal`,
      highestRole,
      highestStatus,
      primaryKomunitasId,
      tiers: [
        {
          label: "RT" as const,
          wilayah: rt ? `RT ${rt}` : "-",
          komunitasId: rtKomId,
          peran: rtItem?.peran || (rt ? "Penduduk" : undefined),
          status: rtItem?.status || (rt ? "approved" : undefined),
        },
        {
          label: "RW" as const,
          wilayah: rw ? `RW ${rw}` : "-",
          komunitasId: rwKomId,
          peran: rwItem?.peran || (rw ? "Penduduk" : undefined),
          status: rwItem?.status || (rw ? "approved" : undefined),
        },
        {
          label: "Kelurahan" as const,
          wilayah: kel ? `Kel. ${kel}` : "-",
          komunitasId: kelKomId,
          peran: kelItem?.peran || (kel ? "Penduduk" : undefined),
          status: kelItem?.status || (kel ? "approved" : undefined),
        },
        {
          label: "Kecamatan" as const,
          wilayah: kec && kec !== "Kota Tegal" ? `Kec. ${kec}` : "Kec. Kota Tegal",
          komunitasId: kecKomId,
          peran: kecItem?.peran || kotaItem?.peran || "Penduduk",
          status: kecItem?.status || kotaItem?.status || "approved",
        },
      ],
    };
  }

  const totalCardCount = (wargaKitaSummary ? 1 : 0) + nonWargaMemberships.length;

  // Dapatkan informasi tingkat kewenangan admin pengguna secara berjenjang
  const userAdminInfo = getUserAdminInfo({
    profile,
    userCommunities,
    currentUserId: user.id,
  });

  return (
    <div className="flex flex-col flex-1 px-4 sm:px-6 md:px-8 py-4 sm:py-6 gap-5 sm:gap-6 max-w-5xl xl:max-w-6xl mx-auto w-full pb-24 bg-background">
      {/* Header Profil Card - Super App Clean Card */}
      <section className="relative rounded-lg border border-border bg-card p-4 sm:p-6 shadow-sm">
        {/* Tombol Cetak, Edit Profil & Keluar dari Akun di Pojok Kanan Atas */}
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6 z-10 flex flex-wrap items-center justify-end gap-2">
          <EditProfilDialog profile={profile} />
          <PrintButton variant="outline" size="sm" hideTextOnMobile={true} className="min-h-[36px] h-9" />
          <form action={logoutUser}>
            <button
              type="submit"
              className="inline-flex min-h-[36px] h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-200 dark:border-rose-900/40 bg-rose-50 dark:bg-rose-950/30 px-3 text-xs font-bold text-rose-700 dark:text-rose-400 transition-colors hover:bg-rose-100 dark:hover:bg-rose-900/50 cursor-pointer active:scale-98 shadow-2xs"
              title="Keluar dari Akun"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Keluar dari Akun</span>
              <span className="sm:hidden">Keluar</span>
            </button>
          </form>
        </div>

        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5 text-center sm:text-left pr-0 sm:pr-48">
          {/* Avatar */}
          <div className="relative shrink-0">
            <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-primary font-bold shadow-xs overflow-hidden">
              {profile?.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={namaLengkap}
                  className="h-full w-full object-cover"
                />
              ) : (
                <User className="h-7 w-7 sm:h-8 sm:w-8" />
              )}
            </div>
            {userAdminInfo.tierLevel === "super_admin" ? (
              <div className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-secondary text-white shadow-sm border border-card">
                <Crown className="h-3 w-3" />
              </div>
            ) : userAdminInfo.isAdmin ? (
              <div className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shadow-sm border border-card">
                <ShieldCheck className="h-3 w-3" />
              </div>
            ) : null}
          </div>

          {/* User Details */}
          <div className="flex-1 space-y-2 w-full">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">
                  {namaLengkap}
                </h1>

                {/* Role Badge Berjenjang */}
                {userAdminInfo.isAdmin ? (
                  <div className="inline-flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-secondary/30 bg-secondary/15 px-2.5 py-1 text-xs font-bold text-amber-950 dark:text-amber-200 shadow-2xs">
                      {userAdminInfo.tierLevel === "super_admin" ? (
                        <Crown className="h-3.5 w-3.5 text-secondary" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5 text-secondary" />
                      )}
                      {userAdminInfo.tierBadgeLabel.toUpperCase()}
                    </span>
                    {userAdminInfo.scopeBadgeLabel && (
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          userAdminInfo.scopeCategory === "ruang_kerja"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                            : "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
                        }`}
                      >
                        {userAdminInfo.scopeBadgeLabel}
                      </span>
                    )}
                  </div>
                ) : wargaKitaSummary?.highestRole?.toLowerCase() === "pengunjung" || userCommunities.length === 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground shadow-2xs">
                    <Users className="h-3.5 w-3.5 text-muted-foreground" />
                    PENGUNJUNG
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    WARGA TERVERIFIKASI
                  </span>
                )}
              </div>

              <div className="flex items-center justify-center sm:justify-start gap-2 text-xs sm:text-sm text-muted-foreground font-mono">
                <Mail className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span>{userEmail}</span>
                {profile?.username && (
                  <span className="text-primary font-semibold">(@{profile.username})</span>
                )}
              </div>

              {/* Bio Pengguna */}
              {profile?.bio && (
                <p className="text-xs text-foreground/80 pt-1 leading-relaxed line-clamp-2 max-w-xl">
                  {profile.bio}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Shareable Public Profile Card (Media Sosial Style) */}
      <ShareProfileCard
        userId={user.id}
        username={profile?.username}
        namaLengkap={namaLengkap}
        isPublic={profile?.is_profil_publik !== false}
      />

      {/* SECTION: Komunitas Binaan & Dikelola Admin / Komunitas Saya */}
      <ProfilKomunitasSection
        communities={userCommunities}
        wargaKitaSummary={wargaKitaSummary}
        currentUserId={user.id}
        isSuperAdmin={isSuperAdmin}
        isAdminPusat={isAdminPusatUser}
        isAdminKota={userAdminInfo.tierLevel === "admin_kota"}
        registeredUsers={registeredUsersResult.users || []}
      />

      {/* SECTION: Kartu Akses Cepat Portal Admin Terpadu (Murni Pengarah ke /admin/*) */}
      {userAdminInfo.isAdmin && (
        <section className="rounded-xl border border-primary/25 bg-gradient-to-br from-primary/5 via-card to-secondary/5 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-foreground">
                    Portal Admin Terpadu JARIMAS-ID
                  </h2>
                  <span className="rounded-md bg-primary/10 border border-primary/25 px-2 py-0.5 text-[10px] font-bold text-primary uppercase tracking-wider">
                    {userAdminInfo.tierBadgeLabel}
                  </span>
                  {userAdminInfo.scopeBadgeLabel && (
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        userAdminInfo.scopeCategory === "ruang_kerja"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800"
                          : "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800"
                      }`}
                    >
                      {userAdminInfo.scopeBadgeLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Seluruh alat kendali admin ({userAdminInfo.wilayahLabel || "Wilayah / Lembaga Binaan"}) kini terintegrasi di Portal Admin Terpadu agar halaman profil tetap ringan.
                </p>
              </div>
            </div>

            <Link
              href="/admin/verifikasi"
              className="inline-flex min-h-[44px] h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-primary hover:bg-primary/90 px-4 text-xs font-bold text-primary-foreground shadow-xs transition-all active:scale-98 shrink-0"
            >
              <span>Buka Pusat Verifikasi</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Pintasan Menu Admin Tambahan Sesuai Wewenang */}
          {(isSuperAdmin ||
            isAdminPusatUser ||
            userAdminInfo.tierLevel === "super_admin" ||
            userAdminInfo.tierLevel === "admin_pusat" ||
            userAdminInfo.tierLevel === "admin_kota") && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-3 border-t border-border/70">
              {(isSuperAdmin ||
                isAdminPusatUser ||
                userAdminInfo.tierLevel === "super_admin" ||
                userAdminInfo.tierLevel === "admin_pusat") && (
                <Link
                  href="/admin/pengguna"
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted/50 transition-colors min-h-[44px]"
                >
                  <span className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary shrink-0" />
                    <span>Kelola Pengguna</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                </Link>
              )}

              <Link
                href="/admin/bidang"
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted/50 transition-colors min-h-[44px]"
              >
                <span className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-primary shrink-0" />
                  <span>Admin Bidang (6 SPM)</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>

              <Link
                href="/admin/komunitas"
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted/50 transition-colors min-h-[44px]"
              >
                <span className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary shrink-0" />
                  <span>Kelola Komunitas</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Link>

              {(isSuperAdmin ||
                isAdminPusatUser ||
                userAdminInfo.tierLevel === "super_admin" ||
                userAdminInfo.tierLevel === "admin_pusat") && (
                <>
                  <Link
                    href="/admin/market"
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted/50 transition-colors min-h-[44px]"
                  >
                    <span className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-primary shrink-0" />
                      <span>Kelola Produk Market</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>

                  <Link
                    href="/admin/pesanan"
                    className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-muted/50 transition-colors min-h-[44px]"
                  >
                    <span className="flex items-center gap-2">
                      <ClipboardList className="h-4 w-4 text-primary shrink-0" />
                      <span>Transaksi &amp; Resi</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </>
              )}

              {(isSuperAdmin || userAdminInfo.tierLevel === "super_admin") && (
                <Link
                  href="/admin/sistem"
                  className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition-colors min-h-[44px]"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Pembersih Data Uji Coba</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-rose-500" />
                </Link>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
