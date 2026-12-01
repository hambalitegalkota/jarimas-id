import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import {
  isSuperAdmin as checkIsSuperAdmin,
  isAdminPusat as checkIsAdminPusat,
  formatPeranDisplay,
} from "@/lib/utils";
import { getUserAdminInfo, type UserAdminInfo } from "@/lib/admin-helpers";
import {
  findOrGenerateKomunitasSeed,
  findKecamatanByKelurahan,
} from "@/lib/constants/tegal-data";

export interface AdminPortalContext {
  user: {
    id: string;
    email?: string;
  } | null;
  profile: Record<string, any> | null;
  namaLengkap: string;
  userAdminInfo: UserAdminInfo;
  isSuperAdmin: boolean;
  isAdminPusat: boolean;
  isSuperOrAdminPusat: boolean;
  isAdminKota: boolean;
}

/**
 * Mengambil konteks sesi dan tingkat kewenangan admin berjenjang secara terpadu.
 * Menggunakan React `cache()` agar Layout dan Page pada satu request tidak mengulang query Supabase.
 */
export const getAdminPortalContext = cache(async (): Promise<AdminPortalContext> => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      user: null,
      profile: null,
      namaLengkap: "Pengguna",
      userAdminInfo: {
        isAdmin: false,
        tierLevel: null,
        tierRank: 999,
        panelTitle: null,
        tierBadgeLabel: "Warga",
        canAppointRole: null,
        canAppointRoleLabel: null,
      },
      isSuperAdmin: false,
      isAdminPusat: false,
      isSuperOrAdminPusat: false,
      isAdminKota: false,
    };
  }

  const [{ data: profile }, { data: joinedRows }, { data: createdKomRows }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, nama_lengkap, email, is_super_admin, is_admin_pusat")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("anggota_komunitas")
        .select("id, komunitas_id, peran, peran_diajukan, status, created_at")
        .eq("user_id", user.id)
        .eq("status", "approved"),
      supabase
        .from("komunitas")
        .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi")
        .eq("created_by", user.id),
    ]);

  const namaLengkap =
    profile?.nama_lengkap ||
    user.user_metadata?.nama_lengkap ||
    user.email?.split("@")[0] ||
    "Pengguna JARIMAS";
  const userEmail = profile?.email || user.email || "";

  const userFull = {
    ...profile,
    id: user.id,
    email: userEmail,
    nama_lengkap: namaLengkap,
  };

  const isSuperAdmin = checkIsSuperAdmin(userFull);
  const isAdminPusat = !isSuperAdmin && checkIsAdminPusat(userFull);
  const isSuperOrAdminPusat = isSuperAdmin || isAdminPusat;

  const rawRows = [...(joinedRows || [])];
  const existingKomIds = new Set(rawRows.map((r: any) => r.komunitas_id));

  for (const createdKom of createdKomRows || []) {
    if (!existingKomIds.has(createdKom.id)) {
      rawRows.push({
        id: `created-${createdKom.id}`,
        komunitas_id: createdKom.id,
        peran: isSuperAdmin ? "Super Admin" : isAdminPusat ? "Admin Pusat" : "Pengelola",
        peran_diajukan: null,
        status: "approved",
        created_at: new Date().toISOString(),
      });
      existingKomIds.add(createdKom.id);
    }
  }

  let userCommunities: any[] = [];
  if (rawRows.length > 0) {
    const komIds = [...new Set(rawRows.map((r: any) => r.komunitas_id).filter(Boolean))];
    const { data: komData } =
      komIds.length > 0
        ? await supabase
            .from("komunitas")
            .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi")
            .in("id", komIds)
        : { data: [] };

    const komMap = new Map((komData || []).map((k: any) => [k.id, k]));

    userCommunities = rawRows.map((row: any) => {
      const kom = komMap.get(row.komunitas_id);
      const seed = findOrGenerateKomunitasSeed(row.komunitas_id);
      const rawKel = kom?.kelurahan || seed?.kelurahan || null;
      const rawKec =
        kom?.kecamatan ||
        seed?.kecamatan ||
        (rawKel ? findKecamatanByKelurahan(rawKel) : null);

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
          nama: kom?.nama || seed?.nama || "Komunitas Tegal",
          jenis: kom?.jenis || seed?.jenis || "posyandu",
          kecamatan: rawKec,
          kelurahan: rawKel,
          rw: kom?.rw || seed?.rw || null,
          rt: kom?.rt || seed?.rt || null,
          lokasi:
            kom?.lokasi ||
            seed?.lokasi ||
            [rawKel, rawKec, "Kota Tegal"].filter(Boolean).join(", ") ||
            "Kota Tegal",
        },
      };
    });
  }

  const userAdminInfo = getUserAdminInfo({
    profile: userFull,
    userCommunities,
    currentUserId: user.id,
  });

  const isAdminKota = userAdminInfo.tierLevel === "admin_kota";

  return {
    user: { id: user.id, email: user.email },
    profile: userFull,
    namaLengkap,
    userAdminInfo,
    isSuperAdmin,
    isAdminPusat,
    isSuperOrAdminPusat,
    isAdminKota,
  };
});
