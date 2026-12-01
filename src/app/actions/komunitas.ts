"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import {
  RAW_POSYANDU_TEGAL,
  SEED_POSYANDU_TEGAL,
  INVALID_POSYANDU_IDS,
  INVALID_WARGA_IDS,
  extractCorePosyanduName,
  BANDUNG_POSYANDU_MAP,
  KALINYAMAT_WETAN_POSYANDU_MAP,
  KALINYAMAT_KULON_POSYANDU_MAP,
  KALIGANGSA_POSYANDU_MAP,
  KRATON_POSYANDU_MAP,
  MUARAREJA_POSYANDU_MAP,
  KRANDON_POSYANDU_MAP,
  PESURUNGAN_KIDUL_POSYANDU_MAP,
  DEBONG_TENGAH_POSYANDU_MAP,
  SLEROK_POSYANDU_MAP,
  MARGADANA_POSYANDU_MAP,
  TEGALSARI_POSYANDU_MAP,
  RANDUGUNTING_POSYANDU_MAP,
  MINTARAGEN_POSYANDU_MAP,
  KEMANDUNGAN_POSYANDU_MAP,
  CABAWAN_POSYANDU_MAP,
  SUMURPANGGANG_POSYANDU_MAP,
} from "@/lib/constants/seed-posyandu-tegal";
import {
  RAW_PAUD_PKBM_TEGAL,
  SEED_PAUD_PKBM_TEGAL,
  SEED_PAUD_TEGAL,
  SEED_PKBM_SKB_TEGAL,
  RAW_PKBM_SKB_TEGAL,
  INVALID_PAUD_IDS,
} from "@/lib/constants/seed-paud-tegal";
import {
  generateWargaKomunitasHierarchy,
  generatePosyanduKomunitasHierarchy,
  generatePaudKomunitasHierarchy,
  isKomunitasBerjenjangPosyandu,
  isKomunitasBerjenjangPaud,
  isAnyKomunitasBerjenjang,
  findOrGenerateKomunitasSeed,
  slugify,
  KOTA_TEGAL_DATA,
  getWargaHierarchyChain,
  findKecamatanByKelurahan,
  MASTER_KOMUNITAS_SEED,
  getJumlahRwByKelurahan,
  getJumlahRtPerRwByKelurahan,
  DATA_RT_PER_RW_MARGADANA,
  DATA_RT_PER_RW_DEBONG_KIDUL,
} from "@/lib/constants/tegal-data";
import {
  getPosyanduCakupanRw,
  getPosyanduCakupanWilayah,
  isValidKeturenRtRw,
  isValidDebongKulonRtRw,
  isValidDebongLorRtRw,
  isValidTunonRtRw,
  isValidPekaumanRtRw,
  isValidPanggungRtRw,
  isValidTegalsariRtRw,
  isValidBandungRtRw,
  isValidMangkukusumanRtRw,
  isValidKejambonRtRw,
  isValidKalinyamatWetanRtRw,
  isValidKalinyamatKulonRtRw,
  isValidKaligangsaRtRw,
  isValidMuararejaRtRw,
  isValidKrandonRtRw,
  isValidSlerokRtRw,
  isValidRanduguntingRtRw,
  isValidMintaragenRtRw,
  isValidKemandunganRtRw,
  isValidPesurunganKidulRtRw,
  isValidCabawanRtRw,
  isValidSumurpanggangRtRw,
  resolveJenisInstitusi,
  normalizeRtRwNum,
  parseDataAnakDetails,
  isDataAtsRecord,
} from "@/lib/data-anak-helpers";
import {
  toValidUUID,
  normalizeRoleForDb,
  formatPeranDisplay,
  isRoleAdmin,
  isSuperAdmin as checkIsSuperAdmin,
  isAdminPusat as checkIsAdminPusat,
  parseKontakKomunitas,
} from "@/lib/utils";
import {
  approveMemberRole,
  rejectMemberRole,
} from "@/app/actions/admin";
import {
  resolveKomunitasIdBySlug,
  toValidKomunitasUUID,
  getKomunitasSlug,
} from "@/lib/community-slugs";
import {
  computeTierAndApprover,
  extractKomunitasMetadata,
} from "@/lib/admin-helpers";
import {
  syncPosyanduMemberToWargaAndBerjenjang,
  syncPosyanduCoverageToAllMembers,
  syncAllPosyanduMembers,
} from "@/lib/posyandu-sync-helpers";
import type {
  KomunitasWithMembership,
  AnggotaKomunitasDetail,
  UserJoinedKomunitas,
  MembershipStatus,
  JenisKomunitas,
  HierarchyAdminTierInfo,
  WargaHierarchyAdmins,
} from "@/types/database";

export type {
  KomunitasWithMembership,
  AnggotaKomunitasDetail,
  UserJoinedKomunitas,
  MembershipStatus,
  JenisKomunitas,
  HierarchyAdminTierInfo,
  WargaHierarchyAdmins,
};

export interface BerjenjangLembagaDetail {
  id: string;
  nama: string;
  jenis: "posyandu" | "satuan_paud";
  bentuk?: string;
  kelompokBentuk?: "TK" | "RA" | "PNF";
  kecamatan: string;
  kelurahan: string;
  rw?: string;
  rt?: string;
  jumlahAnggota: number;
  anggotaList: {
    userId: string;
    namaLengkap: string;
    email: string;
    nomorHp: string | null;
    avatarUrl: string | null;
    peran: string;
  }[];
  isBergabung: boolean;
}

export interface BerjenjangMemberItem {
  id: string;
  userId: string;
  namaLengkap: string;
  email: string;
  nomorHp: string | null;
  avatarUrl: string | null;
  peran: string;
  peranDiajukan: string | null;
  status: string;
  createdAt: string;
  asalLembaga: {
    id: string;
    nama: string;
    jenis: "posyandu" | "satuan_paud";
    bentuk?: string;
    kelompokBentuk?: "TK" | "RA" | "PNF";
    kecamatan: string;
    kelurahan: string;
    rw?: string;
    rt?: string;
  } | null;
}

export interface KomunitasBerjenjangMemberSummaryResult {
  isBerjenjang: boolean;
  type: "posyandu" | "satuan_paud" | null;
  level: "kota" | "kecamatan" | "kelurahan" | null;
  kelompokBentuk?: "all" | "TK" | "RA" | "PNF";
  kecamatan?: string;
  kelurahan?: string;
  totalAnggota: number;
  totalLembaga: number;
  jumlahLembagaBergabung: number;
  jumlahLembagaBelumBergabung: number;
  persentaseBergabung: number;
  daftarLembagaBergabung: BerjenjangLembagaDetail[];
  daftarLembagaBelumBergabung: BerjenjangLembagaDetail[];
  semuaLembaga: BerjenjangLembagaDetail[];
  anggotaList: BerjenjangMemberItem[];
  rekapBentukPaud?: {
    tk: {
      totalLembaga: number;
      bergabung: number;
      belumBergabung: number;
      totalAnggota: number;
    };
    ra: {
      totalLembaga: number;
      bergabung: number;
      belumBergabung: number;
      totalAnggota: number;
    };
    pnf: {
      totalLembaga: number;
      bergabung: number;
      belumBergabung: number;
      totalAnggota: number;
    };
  };
}

export interface GetKomunitasListParams {
  jenis?: JenisKomunitas | "semua";
  kecamatan?: string;
  kelurahan?: string;
  rw?: string;
  rt?: string;
  bentuk?: string;
  sort?: string;
  searchQuery?: string;
  page?: number;
  limit?: number;
}

export interface GetKomunitasListResult {
  success: boolean;
  message?: string;
  data: KomunitasWithMembership[];
  currentUserId?: string | null;
  pagination: {
    page: number;
    limit: number;
    totalCount: number;
    totalPages: number;
    hasMore: boolean;
  };
}

/**
 * Helper validasi defensif khusus Kelurahan Margadana:
 * Memastikan RW hanya 1..13 dan RT tidak melebihi batas resmi per RW.
 * "Belum Tahu" tetap valid dan dipertahankan.
 */
function isInvalidMargadanaWarga(item: { kelurahan?: string | null; rw?: string | null; rt?: string | null }): boolean {
  const kel = (item.kelurahan || "").toLowerCase().trim();
  if (kel !== "margadana") return false;

  const rawRw = item.rw;
  if (!rawRw || String(rawRw).toLowerCase().includes("belum")) return false;

  const rwNum = parseInt(String(rawRw).replace(/\D/g, ""), 10);
  if (isNaN(rwNum) || rwNum === 0) return false;
  // Margadana strictly has RW 1 to 13
  if (rwNum > 13) return true;

  const rawRt = item.rt;
  if (!rawRt || String(rawRt).toLowerCase().includes("belum")) return false;

  const rtNum = parseInt(String(rawRt).replace(/\D/g, ""), 10);
  if (isNaN(rtNum) || rtNum === 0) return false;

  const normRw = String(rwNum).padStart(2, "0");
  const maxRt = DATA_RT_PER_RW_MARGADANA[normRw] || 8;
  if (rtNum > maxRt) return true;

  return false;
}

/**
 * Helper validasi defensif khusus Kelurahan Debong Kidul:
 * Memastikan RW hanya 1..4 dan RT tidak melebihi batas resmi (maksimal 5 RT per RW).
 * "Belum Tahu" tetap valid dan dipertahankan.
 */
function isInvalidDebongKidulWarga(item: { kelurahan?: string | null; rw?: string | null; rt?: string | null }): boolean {
  const kel = (item.kelurahan || "").toLowerCase().trim();
  if (!kel.includes("debong kidul")) return false;

  const rawRw = item.rw;
  if (!rawRw || String(rawRw).toLowerCase().includes("belum")) return false;

  const rwNum = parseInt(String(rawRw).replace(/\D/g, ""), 10);
  if (isNaN(rwNum) || rwNum === 0) return false;
  // Debong Kidul strictly has RW 1 to 4
  if (rwNum > 4) return true;

  const rawRt = item.rt;
  if (!rawRt || String(rawRt).toLowerCase().includes("belum")) return false;

  const rtNum = parseInt(String(rawRt).replace(/\D/g, ""), 10);
  if (isNaN(rtNum) || rtNum === 0) return false;

  // Each RW has max 5 RT
  if (rtNum > 5) return true;

  return false;
}

function isInvalidWargaCommunity(item: { id?: string | null; kelurahan?: string | null; rw?: string | null; rt?: string | null; nama?: string | null; kecamatan?: string | null }): boolean {
  if (item.id && INVALID_WARGA_IDS.includes(item.id)) return true;

  const kel = (item.kelurahan || "").trim();
  const cleanKel = kel.toLowerCase().replace(/^(kelurahan|kel\.)\s+/i, "").trim();
  const kec = (item.kecamatan || "").toLowerCase().trim();

  // Pesurungan Kidul resmi berada di Kecamatan Tegal Barat, bukan Margadana
  if (cleanKel.includes("pesurungan kidul") && kec.includes("margadana")) return true;

  // Kalinyamat Kulon resmi berada di Kecamatan Margadana, bukan Tegal Selatan
  if (cleanKel.includes("kalinyamat kulon") && kec.includes("selatan")) return true;

  // Komunitas anomali yang berjudul 'Warga Kelurahan [Nama]' padahal memiliki kolom RT/RW
  const namaTrim = (item.nama || "").trim().toLowerCase();
  if (
    namaTrim.startsWith("warga kelurahan") &&
    !namaTrim.includes("rt") &&
    !namaTrim.includes("rw")
  ) {
    const rawRwClean = (item.rw || "").toString().trim().toLowerCase();
    const rawRtClean = (item.rt || "").toString().trim().toLowerCase();
    if (
      (rawRwClean && rawRwClean !== "belum tahu" && rawRwClean !== "semua" && rawRwClean !== "00") ||
      (rawRtClean && rawRtClean !== "belum tahu" && rawRtClean !== "semua" && rawRtClean !== "00")
    ) {
      return true;
    }
  }

  if (isInvalidMargadanaWarga(item) || isInvalidDebongKidulWarga(item)) return true;

  let rawRw = item.rw;
  let rawRt = item.rt;

  if (!rawRw && item.nama) {
    const rwMatch = item.nama.match(/rw\s*:\s*(\d+|belum tahu)/i) || item.nama.match(/rw\s+(\d+)/i);
    if (rwMatch) rawRw = rwMatch[1];
  }
  if (!rawRt && item.nama) {
    const rtMatch = item.nama.match(/rt\s*:\s*(\d+|belum tahu)/i) || item.nama.match(/rt\s+(\d+)/i);
    if (rtMatch) rawRt = rtMatch[1];
  }

  // 1. Validasi spesifik kelurahan yang memiliki aturan ketat RT & RW
  if (!isValidMangkukusumanRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKejambonRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidBandungRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKalinyamatWetanRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKalinyamatKulonRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKaligangsaRtRw(kel, rawRw, rawRt)) return true;

  if (!isValidTunonRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidDebongKulonRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidDebongLorRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKeturenRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidPekaumanRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidPanggungRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidTegalsariRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidMuararejaRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKrandonRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidSlerokRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidRanduguntingRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidMintaragenRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidKemandunganRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidPesurunganKidulRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidCabawanRtRw(kel, rawRw, rawRt)) return true;
  if (!isValidSumurpanggangRtRw(kel, rawRw, rawRt)) return true;

  // 2. Validasi khusus Debong Lor (RW 1: 8 RT, RW 2: 5 RT, RW 3: 4 RT -> Max 3 RW)
  if (cleanKel === "debong lor") {
    if (rawRw && !String(rawRw).toLowerCase().includes("belum")) {
      const rwNum = parseInt(String(rawRw).replace(/\D/g, ""), 10);
      if (rwNum > 3) return true;
      if (rawRt && !String(rawRt).toLowerCase().includes("belum")) {
        const rtNum = parseInt(String(rawRt).replace(/\D/g, ""), 10);
        if (rwNum === 1 && rtNum > 8) return true;
        if (rwNum === 2 && rtNum > 5) return true;
        if (rwNum === 3 && rtNum > 4) return true;
      }
    }
  }

  // 3. Validasi umum terhadap batas resmi Kota Tegal
  if (kel) {
    if (rawRw && !String(rawRw).toLowerCase().includes("belum")) {
      const rwNum = parseInt(String(rawRw).replace(/\D/g, ""), 10);
      const maxRw = getJumlahRwByKelurahan(kel);
      const isTegalsariSpecial = cleanKel.includes("tegalsari") && rwNum === 31;
      if (maxRw && rwNum > maxRw && !isTegalsariSpecial) return true;

      if (rawRt && !String(rawRt).toLowerCase().includes("belum")) {
        const rtNum = parseInt(String(rawRt).replace(/\D/g, ""), 10);
        const maxRt = getJumlahRtPerRwByKelurahan(kel, rawRw);
        if (maxRt && rtNum > maxRt) return true;
      }
    }
  }

  return false;
}

export interface PosyanduMetricsItem {
  anggota: number;
  anak0_6: number;
  ats: number;
}

let cachedPosyanduMetricsStore: {
  timestamp: number;
  cacheKey: string;
  data: Record<string, PosyanduMetricsItem>;
}[] = [];
const POSYANDU_METRICS_TTL_MS = 5 * 60 * 1000; // 5 menit

function parseRwNumber(rwStr?: string | null): number {
  if (!rwStr) return 999;
  const match = String(rwStr).match(/\b0*(\d+)\b/);
  return match ? parseInt(match[1], 10) : 999;
}

export async function getPosyanduMetricsMap(
  candidateList: any[],
  kecamatan?: string,
  kelurahan?: string
): Promise<Record<string, PosyanduMetricsItem>> {
  const cacheKey = `${kecamatan || "semua"}_${kelurahan || "semua"}`.toLowerCase().trim();
  const now = Date.now();
  const foundCache = cachedPosyanduMetricsStore.find(
    (c) => c.cacheKey === cacheKey && now - c.timestamp < POSYANDU_METRICS_TTL_MS
  );
  if (foundCache) {
    return foundCache.data;
  }

  const result: Record<string, PosyanduMetricsItem> = {};
  candidateList.forEach((pos) => {
    const vId = toValidUUID(pos.id);
    result[pos.id] = { anggota: 0, anak0_6: 0, ats: 0 };
    if (vId) result[vId] = result[pos.id];
  });

  try {
    const supabase = await createClient();

    // 1. Ambil jumlah anggota approved untuk kandidat posyandu
    const candidateIds = Array.from(
      new Set(candidateList.flatMap((p) => [p.id, toValidUUID(p.id)]).filter(Boolean))
    );

    if (candidateIds.length > 0) {
      const idChunks: string[][] = [];
      for (let i = 0; i < candidateIds.length; i += 80) {
        idChunks.push(candidateIds.slice(i, i + 80));
      }

      await Promise.all(
        idChunks.map(async (chunk) => {
          const { data: memberRows } = await supabase
            .from("anggota_komunitas")
            .select("komunitas_id")
            .in("komunitas_id", chunk)
            .eq("status", "approved");

          (memberRows || []).forEach((m) => {
            const kId = m.komunitas_id;
            const normKId = toValidUUID(kId);
            if (result[kId]) {
              result[kId].anggota += 1;
            } else if (normKId && result[normKId]) {
              result[normKId].anggota += 1;
            }
          });
        })
      );
    }

    // 2. Ambil data anak & ATS dari database data_anak sesuai scope wilayah
    let childQuery = supabase
      .from("data_anak")
      .select("id, komunitas_id, alasan_sekolah, is_sekolah, nama_sekolah, status_approval")
      .neq("status_approval", "deleted");

    const isSpecificKel = kelurahan && kelurahan !== "semua";
    const isSpecificKec = kecamatan && kecamatan !== "semua" && kecamatan !== "Kota Tegal";

    if (isSpecificKel) {
      childQuery = childQuery.ilike("alasan_sekolah", `%${kelurahan}%`);
    } else if (isSpecificKec) {
      childQuery = childQuery.ilike("alasan_sekolah", `%${kecamatan}%`);
    }

    const { data: childRows, error: childErr } = await childQuery.limit(5000);
    if (!childErr && childRows && childRows.length > 0) {
      childRows.forEach((c) => {
        const parsed = parseDataAnakDetails(c.alasan_sekolah);
        const isAts =
          isDataAtsRecord(c) ||
          c.is_sekolah === false ||
          Boolean(c.nama_sekolah && c.nama_sekolah.toLowerCase().includes("ats"));

        const childKelDom = (parsed.domisiliKelurahan || "").toLowerCase().trim();
        const childKelKk = (parsed.kkKelurahan || "").toLowerCase().trim();
        const childKecDom = (parsed.domisiliKecamatan || "").toLowerCase().trim();
        const childKecKk = (parsed.kkKecamatan || "").toLowerCase().trim();
        const childRwDom = normalizeRtRwNum(parsed.domisiliRw);
        const childRwKk = normalizeRtRwNum(parsed.kkRw);
        const childRtDom = normalizeRtRwNum(parsed.domisiliRt);
        const childRtKk = normalizeRtRwNum(parsed.kkRt);

        candidateList.forEach((pos) => {
          const vId = toValidUUID(pos.id);
          const metric = result[pos.id] || (vId ? result[vId] : null);
          if (!metric) return;

          // Direct match ID
          if (c.komunitas_id && (c.komunitas_id === pos.id || (vId && toValidUUID(c.komunitas_id) === vId))) {
            if (isAts) metric.ats += 1;
            else metric.anak0_6 += 1;
            return;
          }

          const isBerjenjang =
            isKomunitasBerjenjangPosyandu(pos.id) ||
            (pos.nama || "").toLowerCase().includes("komunitas posyandu");

          const posKel = (pos.kelurahan || "").toLowerCase().trim();
          const posKec = (pos.kecamatan || "").toLowerCase().trim();

          const kelMatch = Boolean(
            (posKel && (childKelDom === posKel || childKelKk === posKel)) ||
            (!posKel && posKec && (childKecDom === posKec || childKecKk === posKec)) ||
            (!posKel && !posKec) // Tingkat Kota
          );

          if (!kelMatch) return;

          if (isBerjenjang) {
            if (isAts) metric.ats += 1;
            else metric.anak0_6 += 1;
            return;
          }

          // Posyandu Unit: Cek RW dan RT
          const cakupan = getPosyanduCakupanWilayah(pos);
          const rawRw = cakupan?.rw || pos.rw || "";
          const posRw = normalizeRtRwNum(rawRw);
          if (!posRw) return;

          const rwMatch = (childRwDom && childRwDom === posRw) || (childRwKk && childRwKk === posRw);
          if (!rwMatch) return;

          if (cakupan?.rtList && cakupan.rtList.length > 0) {
            const normalizedRtList = cakupan.rtList.map((r: string) => normalizeRtRwNum(r));
            const rtMatch =
              (childRtDom && normalizedRtList.includes(childRtDom)) ||
              (childRtKk && normalizedRtList.includes(childRtKk));
            if (!rtMatch) return;
          }

          if (isAts) metric.ats += 1;
          else metric.anak0_6 += 1;
        });
      });
    }

    // Simpan ke cache memory
    cachedPosyanduMetricsStore = cachedPosyanduMetricsStore.filter(
      (c) => now - c.timestamp < POSYANDU_METRICS_TTL_MS
    );
    cachedPosyanduMetricsStore.push({
      timestamp: now,
      cacheKey,
      data: result,
    });
  } catch (err) {
    console.warn("getPosyanduMetricsMap notice:", err);
  }

  return result;
}

/**
 * Server Action: Mengambil daftar komunitas dengan filter, pencarian, & paginasi dari Supabase
 */
export async function getKomunitasList(
  params: GetKomunitasListParams = {}
): Promise<GetKomunitasListResult> {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
  const offset = (page - 1) * limit;

  try {
    const supabase = await createClient();

    // 1. Ambil session user aktif jika ada
    let currentUserId: string | null = null;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        currentUserId = user.id;
      }
    } catch {
      // User tamu
    }

    // 2. Ambil data membership user jika login
    const userMemberships: Record<
      string,
      {
        id: string;
        status: MembershipStatus;
        peran: string;
        peran_diajukan?: string | null;
        berdomisili?: boolean;
        kk_terdaftar?: boolean;
      }
    > = {};

    if (currentUserId) {
      const { data: memberData } = await supabase
        .from("anggota_komunitas")
        .select("id, komunitas_id, status, peran, peran_diajukan, berdomisili, kk_terdaftar")
        .eq("user_id", currentUserId);

      if (memberData) {
        memberData.forEach((m) => {
          userMemberships[m.komunitas_id] = {
            id: m.id,
            status: m.status as MembershipStatus,
            peran: m.peran,
            peran_diajukan: m.peran_diajukan || null,
            berdomisili: m.berdomisili ?? undefined,
            kk_terdaftar: m.kk_terdaftar ?? undefined,
          };
        });
      }
    }

    // 3. Helper untuk mengambil hitungan anggota dan admin HANYA untuk daftar ID komunitas yang sedang ditampilkan (maks 20-50 ID)
    async function fetchMemberAndAdminInfoByIds(candidateIds: string[]) {
      const countsMap: Record<string, number> = {};
      const adminMembersMap: Record<string, any[]> = {};
      const adminUserIds = new Set<string>();

      if (!candidateIds || candidateIds.length === 0) {
        return { countsMap, adminMembersMap, adminProfileMap: new Map<string, any>() };
      }

      const { data: approvedMembersData } = await supabase
        .from("anggota_komunitas")
        .select("id, komunitas_id, user_id, peran, status")
        .in("komunitas_id", candidateIds)
        .eq("status", "approved");

      if (approvedMembersData) {
        approvedMembersData.forEach((m) => {
          countsMap[m.komunitas_id] = (countsMap[m.komunitas_id] || 0) + 1;
          if (isRoleAdmin(m.peran)) {
            if (!adminMembersMap[m.komunitas_id]) {
              adminMembersMap[m.komunitas_id] = [];
            }
            adminMembersMap[m.komunitas_id].push(m);
            if (m.user_id) {
              adminUserIds.add(m.user_id);
            }
          }
        });
      }

      const { data: adminProfilesData } =
        adminUserIds.size > 0
          ? await supabase
            .from("profiles")
            .select("id, nama_lengkap, email, nomor_hp, avatar_url")
            .in("id", Array.from(adminUserIds))
          : { data: [] };

      const adminProfileMap = new Map(
        (adminProfilesData || []).map((p: any) => [p.id, p])
      );

      return { countsMap, adminMembersMap, adminProfileMap };
    }

    // 4. Khusus jenis "warga_kita": gunakan generator hierarki dinamis Kota Tegal
    if (params.jenis === "warga_kita") {
      const hierarchyItems = generateWargaKomunitasHierarchy({
        kecamatan: params.kecamatan,
        kelurahan: params.kelurahan,
        rw: params.rw,
        rt: params.rt,
      });

      let filteredWarga = [...hierarchyItems];

      // Ambil komunitas kustom warga_kita dari database jika ada
      let dbWargaQuery = supabase
        .from("komunitas")
        .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, logo_url, kontak, jadwal, created_at")
        .eq("jenis", "warga_kita");

      if (params.kecamatan && params.kecamatan !== "semua") {
        dbWargaQuery = dbWargaQuery.ilike("kecamatan", params.kecamatan.trim());
      }
      if (params.kelurahan && params.kelurahan !== "semua") {
        dbWargaQuery = dbWargaQuery.ilike("kelurahan", params.kelurahan.trim());
      }
      if (params.rw && params.rw !== "semua") {
        dbWargaQuery = dbWargaQuery.eq("rw", params.rw.trim());
      }
      if (params.rt && params.rt !== "semua") {
        dbWargaQuery = dbWargaQuery.eq("rt", params.rt.trim());
      }

      const { data: dbWargaList } = await dbWargaQuery;
      if (dbWargaList && dbWargaList.length > 0) {
        const hierarchyIdSet = new Set(filteredWarga.flatMap((w) => [w.id, toValidUUID(w.id)]));
        for (const w of dbWargaList) {
          if (isInvalidWargaCommunity(w)) continue;
          if (!hierarchyIdSet.has(w.id) && !hierarchyIdSet.has(toValidUUID(w.id))) {
            filteredWarga.push({
              id: w.id,
              nama: w.nama,
              jenis: "warga_kita",
              kecamatan: w.kecamatan,
              kelurahan: w.kelurahan,
              rw: w.rw || undefined,
              rt: w.rt || undefined,
              lokasi: w.lokasi || `${w.kelurahan}, Kecamatan ${w.kecamatan}, Kota Tegal`,
              deskripsi: w.deskripsi || null,
              logo_url: w.logo_url || null,
              kontak: w.kontak || null,
              jadwal: w.jadwal || null,
              created_at: w.created_at || new Date().toISOString(),
            });
            hierarchyIdSet.add(w.id);
            hierarchyIdSet.add(toValidUUID(w.id));
          }
        }
      }

      // Pastikan seluruh item warga_kita yang dihasilkan maupun digabung dari DB disaring ketat
      filteredWarga = filteredWarga.filter((w) => !isInvalidWargaCommunity(w));

      if (params.searchQuery && params.searchQuery.trim()) {
        const sq = params.searchQuery.toLowerCase().trim();
        filteredWarga = filteredWarga.filter(
          (item) =>
            item.nama.toLowerCase().includes(sq) ||
            item.kecamatan.toLowerCase().includes(sq) ||
            item.kelurahan.toLowerCase().includes(sq) ||
            item.deskripsi.toLowerCase().includes(sq)
        );
      }

      const totalCount = filteredWarga.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / limit));
      const pagedWarga = filteredWarga.slice(offset, offset + limit);

      // Ambil komunitas warga tersimpan di DB HANYA untuk kelurahan di halaman ini (bukan seluruh Kota Tegal)
      const pagedKelurahans = Array.from(
        new Set(pagedWarga.map((item) => item.kelurahan).filter(Boolean))
      );
      const { data: dbWargaKomunitas } =
        pagedKelurahans.length > 0
          ? await supabase
            .from("komunitas")
            .select("id, nama, jenis, kecamatan, kelurahan, rw, rt")
            .in("kelurahan", pagedKelurahans)
          : { data: [] };

      // Kumpulkan ID calon anggota dari pagedWarga dan matching DB komunitas
      const allCandidateWargaIds = new Set<string>();
      pagedWarga.forEach((item) => {
        allCandidateWargaIds.add(item.id);
        allCandidateWargaIds.add(toValidUUID(item.id));
      });
      (dbWargaKomunitas || []).forEach((k) => {
        allCandidateWargaIds.add(k.id);
      });

      const { countsMap, adminMembersMap, adminProfileMap } =
        await fetchMemberAndAdminInfoByIds(Array.from(allCandidateWargaIds));

      const normalizeStr = (str?: string | null) =>
        (str || "")
          .toLowerCase()
          .replace(/kota\s+tegal/gi, "")
          .replace(/^kecamatan\s+/i, "")
          .replace(/^kec\.\s*/i, "")
          .replace(/^kelurahan\s+/i, "")
          .replace(/^kel\.\s*/i, "")
          .trim();

      const cleanNum = (str?: string | null) =>
        str ? str.replace(/\D/g, "").padStart(2, "0") : "";

      const items: KomunitasWithMembership[] = pagedWarga.map((item) => {
        const validId = toValidUUID(item.id);
        const membership =
          userMemberships[validId] ||
          userMemberships[item.id] ||
          null;

        const targetKec = normalizeStr(item.kecamatan);
        const targetKel = normalizeStr(item.kelurahan);
        const targetRw = cleanNum(item.rw);
        const targetRt = cleanNum(item.rt);

        const matchingDbKoms = (dbWargaKomunitas || []).filter((k) => {
          const kKec = normalizeStr(k.kecamatan);
          const kKel = normalizeStr(k.kelurahan);
          const kRw = cleanNum(k.rw);
          const kRt = cleanNum(k.rt);

          if (targetRt) {
            return kKec === targetKec && kKel === targetKel && kRw === targetRw && kRt === targetRt;
          }
          if (targetRw) {
            return kKec === targetKec && kKel === targetKel && kRw === targetRw && (!kRt || kRt === "00");
          }
          if (targetKel && targetKel !== "semua kelurahan") {
            return kKec === targetKec && kKel === targetKel && (!kRw || kRw === "00") && (!kRt || kRt === "00");
          }
          return kKec === targetKec && (!kKel || kKel === "semua kelurahan") && (!kRw || kRw === "00") && (!kRt || kRt === "00");
        });

        const candidateIds = [item.id, validId, ...matchingDbKoms.map((k) => k.id)];
        let adminFound: any = null;
        for (const cid of candidateIds) {
          if (adminMembersMap[cid] && adminMembersMap[cid].length > 0) {
            adminFound = adminMembersMap[cid][0];
            break;
          }
        }

        const hasAdmin = Boolean(adminFound);
        const adminProf = adminFound ? adminProfileMap.get(adminFound.user_id) : null;
        const adminName = adminProf?.nama_lengkap || (adminFound ? "Pengurus Terdaftar" : null);
        const adminHp = adminProf?.nomor_hp || null;

        return {
          id: validId,
          nama: item.nama,
          jenis: "warga_kita",
          kecamatan: item.kecamatan,
          kelurahan: item.kelurahan,
          rt: item.rt,
          rw: item.rw,
          lokasi: item.lokasi,
          deskripsi: item.deskripsi,
          logo_url: item.logo_url || null,
          kontak: item.kontak || null,
          jadwal: item.jadwal || null,
          created_at: item.created_at || new Date().toISOString(),
          jumlah_anggota:
          item.jenis === "posyandu" && (item as any).jumlah_anggota !== undefined
            ? (item as any).jumlah_anggota
            : countsMap[validId] || countsMap[item.id] || 0,
        jumlah_anak_0_6: (item as any).jumlah_anak_0_6 ?? 0,
        jumlah_ats: (item as any).jumlah_ats ?? 0,
          currentUserMembership: membership,
          hasAdmin,
          adminName,
          adminRole: adminFound ? formatPeranDisplay(adminFound.peran) : null,
          adminHp,
        };
      });

      return {
        success: true,
        data: items,
        currentUserId,
        pagination: {
          page,
          limit,
          totalCount,
          totalPages,
          hasMore: page < totalPages,
        },
      };
    }

    // 5. Khusus jenis "satuan_paud", "pkbm_skb", "posyandu", dan "semua": Gunakan Master Seed Resmi Kota Tegal digabung data kustom dari DB
    let baseList: any[] = [];

    if (params.jenis === "pkbm_skb") {
      baseList = SEED_PKBM_SKB_TEGAL;
    } else if (params.jenis === "satuan_paud") {
      const berjenjangPaud = generatePaudKomunitasHierarchy({
        kecamatan: params.kecamatan,
        kelurahan: params.kelurahan,
        bentuk: params.bentuk,
      });
      baseList = [
        ...berjenjangPaud,
        ...SEED_PAUD_TEGAL,
        ...SEED_PKBM_SKB_TEGAL.filter((p) => !SEED_PAUD_TEGAL.some((x) => x.id === p.id)),
      ];
    } else if (params.jenis === "posyandu") {
      const berjenjangPosyandu = generatePosyanduKomunitasHierarchy({
        kecamatan: params.kecamatan,
        kelurahan: params.kelurahan,
      });
      baseList = [...berjenjangPosyandu, ...SEED_POSYANDU_TEGAL];
    } else {
      // jenis "semua"
      const hierarchyWarga = generateWargaKomunitasHierarchy({
        kecamatan: params.kecamatan,
        kelurahan: params.kelurahan,
        rw: params.rw,
        rt: params.rt,
      });
      const berjenjangPosyandu = generatePosyanduKomunitasHierarchy({
        kecamatan: params.kecamatan,
        kelurahan: params.kelurahan,
      });
      const berjenjangPaud = generatePaudKomunitasHierarchy({
        kecamatan: params.kecamatan,
        kelurahan: params.kelurahan,
        bentuk: params.bentuk,
      });
      baseList = [
        ...hierarchyWarga,
        ...berjenjangPosyandu,
        ...berjenjangPaud,
        ...SEED_POSYANDU_TEGAL,
        ...SEED_PAUD_TEGAL,
        ...SEED_PKBM_SKB_TEGAL.filter((p) => !SEED_PAUD_TEGAL.some((x) => x.id === p.id)),
      ];
    }

    // Ambil data komunitas dari database Supabase (termasuk komunitas kustom baru yang ditambahkan Super Admin)
    let dbKomunitasQuery = supabase
      .from("komunitas")
      .select("id, nama, nama_komunitas, jenis, jenis_komunitas, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, logo_url, kontak, jadwal, created_at");

    if (params.jenis && params.jenis !== "semua") {
      dbKomunitasQuery = dbKomunitasQuery.eq("jenis", params.jenis);
    }
    if (params.kelurahan && params.kelurahan !== "semua") {
      dbKomunitasQuery = dbKomunitasQuery.ilike("kelurahan", params.kelurahan.trim());
    } else if (params.kecamatan && params.kecamatan !== "semua") {
      dbKomunitasQuery = dbKomunitasQuery.ilike("kecamatan", params.kecamatan.trim());
    }

    const { data: dbKomunitasRaw } = await dbKomunitasQuery;

    const allInvalidIds = [
      ...(INVALID_POSYANDU_IDS || []),
      ...(INVALID_PAUD_IDS || []),
      ...(INVALID_WARGA_IDS || []),
    ];
    const invalidIdsSet = new Set(allInvalidIds.map((id) => toValidUUID(id)));
    allInvalidIds.forEach((id) => invalidIdsSet.add(id));

    const validDbItems = (dbKomunitasRaw || []).filter(
      (item) =>
        !invalidIdsSet.has(item.id) &&
        !invalidIdsSet.has(toValidUUID(item.id)) &&
        !isInvalidWargaCommunity(item)
    );

    const mergedList: any[] = baseList.map((item) => ({ ...item }));
    const seedIdMap = new Map<string, any>();
    const seedKeyMap = new Map<string, any>();

    const getMatchKey = (item: { nama?: string | null; kelurahan?: string | null; jenis?: string | null }) => {
      const kel = (item.kelurahan || "").toLowerCase().trim();
      const jenis = (item.jenis || "").toLowerCase().trim();
      let coreName = (item.nama || "").toLowerCase().trim();
      if (jenis === "posyandu") {
        coreName = extractCorePosyanduName(coreName).toLowerCase().trim();
      } else {
        coreName = coreName.replace(/[^a-z0-9]/g, "");
      }
      return `${jenis}|${kel}|${coreName}`;
    };

    mergedList.forEach((item) => {
      seedIdMap.set(item.id, item);
      seedIdMap.set(toValidUUID(item.id), item);
      const key = getMatchKey(item);
      if (key) {
        seedKeyMap.set(key, item);
      }
    });

    for (const dbItem of validDbItems) {
      const itemJenis = dbItem.jenis || dbItem.jenis_komunitas || params.jenis || "posyandu";
      const normalizedDbItem = { ...dbItem, jenis: itemJenis };

      const matched =
        seedIdMap.get(dbItem.id) ||
        seedIdMap.get(toValidUUID(dbItem.id)) ||
        seedKeyMap.get(getMatchKey(normalizedDbItem));

      if (matched) {
        matched.id = dbItem.id;
        const normId = toValidUUID(dbItem.id);
        const bandungConfig = BANDUNG_POSYANDU_MAP[dbItem.id] || BANDUNG_POSYANDU_MAP[normId];
        const kwConfig = KALINYAMAT_WETAN_POSYANDU_MAP[dbItem.id] || KALINYAMAT_WETAN_POSYANDU_MAP[normId];
        const kkConfig = KALINYAMAT_KULON_POSYANDU_MAP[dbItem.id] || KALINYAMAT_KULON_POSYANDU_MAP[normId];
        const kgConfig = KALIGANGSA_POSYANDU_MAP[dbItem.id] || KALIGANGSA_POSYANDU_MAP[normId];
        const kratonConfig = KRATON_POSYANDU_MAP[dbItem.id] || KRATON_POSYANDU_MAP[normId];
        const muararejaConfig = MUARAREJA_POSYANDU_MAP[dbItem.id] || MUARAREJA_POSYANDU_MAP[normId];
        const krandonConfig = KRANDON_POSYANDU_MAP[dbItem.id] || KRANDON_POSYANDU_MAP[normId];
        const pesurunganKidulConfig = PESURUNGAN_KIDUL_POSYANDU_MAP[dbItem.id] || PESURUNGAN_KIDUL_POSYANDU_MAP[normId];
        const debongTengahConfig = DEBONG_TENGAH_POSYANDU_MAP[dbItem.id] || DEBONG_TENGAH_POSYANDU_MAP[normId];
        const slerokConfig = SLEROK_POSYANDU_MAP[dbItem.id] || SLEROK_POSYANDU_MAP[normId];
        const margadanaConfig = MARGADANA_POSYANDU_MAP[dbItem.id] || MARGADANA_POSYANDU_MAP[normId];
        const tegalsariConfig = TEGALSARI_POSYANDU_MAP[dbItem.id] || TEGALSARI_POSYANDU_MAP[normId];
        const randuguntingConfig = RANDUGUNTING_POSYANDU_MAP[dbItem.id] || RANDUGUNTING_POSYANDU_MAP[normId];
        const mintaragenConfig = MINTARAGEN_POSYANDU_MAP[dbItem.id] || MINTARAGEN_POSYANDU_MAP[normId];
        const kemandunganConfig = KEMANDUNGAN_POSYANDU_MAP[dbItem.id] || KEMANDUNGAN_POSYANDU_MAP[normId];
        const cabawanConfig = CABAWAN_POSYANDU_MAP[dbItem.id] || CABAWAN_POSYANDU_MAP[normId];
        const sumurpanggangConfig = SUMURPANGGANG_POSYANDU_MAP[dbItem.id] || SUMURPANGGANG_POSYANDU_MAP[normId];

        if (itemJenis === "posyandu" && bandungConfig) {
          matched.nama = bandungConfig.nama;
          matched.rw = bandungConfig.rw;
          matched.rt = bandungConfig.rt;
          matched.cakupan_wilayah = bandungConfig.cakupan_wilayah;
          matched.lokasi = bandungConfig.lokasi;
          matched.deskripsi = bandungConfig.deskripsi;
          matched.kecamatan = "Tegal Selatan";
          matched.kelurahan = "Bandung";
        } else if (itemJenis === "posyandu" && kwConfig) {
          matched.nama = kwConfig.nama;
          matched.rw = kwConfig.rw;
          matched.rt = kwConfig.rt;
          matched.cakupan_wilayah = kwConfig.cakupan_wilayah;
          matched.lokasi = kwConfig.lokasi;
          matched.deskripsi = kwConfig.deskripsi;
          matched.kecamatan = "Tegal Selatan";
          matched.kelurahan = "Kalinyamat Wetan";
        } else if (itemJenis === "posyandu" && kkConfig) {
          matched.nama = kkConfig.nama;
          matched.rw = kkConfig.rw;
          matched.kecamatan = "Margadana";
          matched.kelurahan = "Kalinyamat Kulon";
        } else if (itemJenis === "posyandu" && kgConfig) {
          matched.nama = kgConfig.nama;
          matched.rw = kgConfig.rw;
          matched.kecamatan = "Margadana";
          matched.kelurahan = "Kaligangsa";
        } else if (itemJenis === "posyandu" && kratonConfig) {
          matched.nama = kratonConfig.nama;
          matched.rw = kratonConfig.rw;
          matched.rt = kratonConfig.rt;
          matched.cakupan_wilayah = kratonConfig.cakupan_wilayah;
          matched.kecamatan = "Tegal Barat";
          matched.kelurahan = "Kraton";
        } else if (itemJenis === "posyandu" && muararejaConfig) {
          matched.nama = muararejaConfig.nama;
          matched.rw = muararejaConfig.rw;
          matched.rt = muararejaConfig.rt;
          matched.cakupan_wilayah = muararejaConfig.cakupan_wilayah;
          matched.kecamatan = "Tegal Barat";
          matched.kelurahan = "Muarareja";
        } else if (itemJenis === "posyandu" && krandonConfig) {
          matched.nama = krandonConfig.nama;
          matched.rw = krandonConfig.rw;
          matched.rt = krandonConfig.rt;
          matched.cakupan_wilayah = krandonConfig.cakupan_wilayah;
          matched.kecamatan = "Margadana";
          matched.kelurahan = "Krandon";
        } else if (itemJenis === "posyandu" && pesurunganKidulConfig) {
          matched.nama = pesurunganKidulConfig.nama;
          matched.rw = pesurunganKidulConfig.rw;
          matched.rt = pesurunganKidulConfig.rt;
          matched.cakupan_wilayah = pesurunganKidulConfig.cakupan_wilayah;
          if (pesurunganKidulConfig.lokasi) matched.lokasi = pesurunganKidulConfig.lokasi;
          if (pesurunganKidulConfig.deskripsi) matched.deskripsi = pesurunganKidulConfig.deskripsi;
          matched.kecamatan = "Tegal Barat";
          matched.kelurahan = "Pesurungan Kidul";
        } else if (itemJenis === "posyandu" && debongTengahConfig) {
          matched.nama = debongTengahConfig.nama;
          matched.rw = debongTengahConfig.rw;
          matched.rt = debongTengahConfig.rt;
          matched.cakupan_wilayah = debongTengahConfig.cakupan_wilayah;
          if (debongTengahConfig.lokasi) matched.lokasi = debongTengahConfig.lokasi;
          if (debongTengahConfig.deskripsi) matched.deskripsi = debongTengahConfig.deskripsi;
          matched.kecamatan = "Tegal Selatan";
          matched.kelurahan = "Debong Tengah";
        } else if (itemJenis === "posyandu" && slerokConfig) {
          matched.nama = slerokConfig.nama;
          matched.rw = slerokConfig.rw;
          matched.rt = slerokConfig.rt;
          matched.cakupan_wilayah = slerokConfig.cakupan_wilayah;
          if (slerokConfig.lokasi) matched.lokasi = slerokConfig.lokasi;
          if (slerokConfig.deskripsi) matched.deskripsi = slerokConfig.deskripsi;
          matched.kecamatan = "Tegal Timur";
          matched.kelurahan = "Slerok";
        } else if (itemJenis === "posyandu" && margadanaConfig) {
          matched.nama = margadanaConfig.nama;
          matched.rw = margadanaConfig.rw;
          matched.rt = margadanaConfig.rt;
          matched.cakupan_wilayah = margadanaConfig.cakupan_wilayah;
          if (margadanaConfig.lokasi) matched.lokasi = margadanaConfig.lokasi;
          if (margadanaConfig.deskripsi) matched.deskripsi = margadanaConfig.deskripsi;
          matched.kecamatan = "Margadana";
          matched.kelurahan = "Margadana";
        } else if (itemJenis === "posyandu" && tegalsariConfig) {
          matched.nama = tegalsariConfig.nama;
          matched.rw = tegalsariConfig.rw;
          matched.rt = tegalsariConfig.rt;
          matched.cakupan_wilayah = tegalsariConfig.cakupan_wilayah;
          if (tegalsariConfig.lokasi) matched.lokasi = tegalsariConfig.lokasi;
          if (tegalsariConfig.deskripsi) matched.deskripsi = tegalsariConfig.deskripsi;
          matched.kecamatan = "Tegal Barat";
          matched.kelurahan = "Tegalsari";
        } else if (itemJenis === "posyandu" && randuguntingConfig) {
          matched.nama = randuguntingConfig.nama;
          matched.rw = randuguntingConfig.rw;
          matched.rt = randuguntingConfig.rt;
          matched.cakupan_wilayah = randuguntingConfig.cakupan_wilayah;
          if (randuguntingConfig.lokasi) matched.lokasi = randuguntingConfig.lokasi;
          if (randuguntingConfig.deskripsi) matched.deskripsi = randuguntingConfig.deskripsi;
          matched.kecamatan = "Tegal Selatan";
          matched.kelurahan = "Randugunting";
        } else if (itemJenis === "posyandu" && mintaragenConfig) {
          matched.nama = mintaragenConfig.nama;
          matched.rw = mintaragenConfig.rw;
          matched.rt = mintaragenConfig.rt;
          matched.cakupan_wilayah = mintaragenConfig.cakupan_wilayah;
          if (mintaragenConfig.lokasi) matched.lokasi = mintaragenConfig.lokasi;
          if (mintaragenConfig.deskripsi) matched.deskripsi = mintaragenConfig.deskripsi;
          matched.kecamatan = "Tegal Timur";
          matched.kelurahan = "Mintaragen";
        } else if (itemJenis === "posyandu" && kemandunganConfig) {
          matched.nama = kemandunganConfig.nama;
          matched.rw = kemandunganConfig.rw;
          matched.rt = kemandunganConfig.rt;
          matched.cakupan_wilayah = kemandunganConfig.cakupan_wilayah;
          if (kemandunganConfig.lokasi) matched.lokasi = kemandunganConfig.lokasi;
          if (kemandunganConfig.deskripsi) matched.deskripsi = kemandunganConfig.deskripsi;
          matched.kecamatan = "Tegal Barat";
          matched.kelurahan = "Kemandungan";
        } else if (itemJenis === "posyandu" && cabawanConfig) {
          matched.nama = cabawanConfig.nama;
          matched.rw = cabawanConfig.rw;
          matched.rt = cabawanConfig.rt;
          matched.cakupan_wilayah = cabawanConfig.cakupan_wilayah;
          if (cabawanConfig.lokasi) matched.lokasi = cabawanConfig.lokasi;
          if (cabawanConfig.deskripsi) matched.deskripsi = cabawanConfig.deskripsi;
          matched.kecamatan = "Margadana";
          matched.kelurahan = "Cabawan";
        } else if (itemJenis === "posyandu" && sumurpanggangConfig) {
          matched.nama = sumurpanggangConfig.nama;
          matched.rw = sumurpanggangConfig.rw;
          matched.rt = sumurpanggangConfig.rt;
          matched.cakupan_wilayah = sumurpanggangConfig.cakupan_wilayah;
          if (sumurpanggangConfig.lokasi) matched.lokasi = sumurpanggangConfig.lokasi;
          if (sumurpanggangConfig.deskripsi) matched.deskripsi = sumurpanggangConfig.deskripsi;
          matched.kecamatan = "Margadana";
          matched.kelurahan = "Sumurpanggang";
        } else {
          if (dbItem.nama) {
            let itemNama = dbItem.nama;
            if (
              dbItem.id === "e001abba-d414-4cf2-886e-913577dbfcc5" ||
              toValidUUID(dbItem.id) === "e001abba-d414-4cf2-886e-913577dbfcc5"
            ) {
              itemNama = "KB Bina Anak Sholeh (BIAS) Kemandungan";
            } else if (
              dbItem.id === "6448b6d1-a2b6-4844-8595-ba29636faa7d" ||
              toValidUUID(dbItem.id) === "6448b6d1-a2b6-4844-8595-ba29636faa7d"
            ) {
              itemNama = "KB Bina Anak Sholeh (BIAS) Panggung";
            } else if (itemNama.includes("Bina Iman Anak Sholeh")) {
              itemNama = itemNama.replace(/Bina Iman Anak Sholeh/gi, "Bina Anak Sholeh");
            }
            matched.nama = itemNama;
          }
          const officialKec = findKecamatanByKelurahan(matched.kelurahan || dbItem.kelurahan);
          if (officialKec) {
            matched.kecamatan = officialKec;
          } else if (dbItem.kecamatan && !matched.kecamatan) {
            matched.kecamatan = dbItem.kecamatan;
          }
          if (dbItem.kelurahan) matched.kelurahan = dbItem.kelurahan;
        }

        if (dbItem.lokasi && (!matched.lokasi || !dbItem.lokasi.startsWith(dbItem.kelurahan + ", Kecamatan"))) {
          matched.lokasi = dbItem.lokasi;
        }
        if (dbItem.deskripsi) {
          matched.deskripsi = dbItem.deskripsi.replace(/Bina Iman Anak Sholeh/gi, "Bina Anak Sholeh");
        }
        if (dbItem.kontak) matched.kontak = dbItem.kontak;
        if (dbItem.jadwal) matched.jadwal = dbItem.jadwal;
        if (itemJenis === "posyandu") {
          const canonicalRw = getPosyanduCakupanRw(matched) || getPosyanduCakupanRw(dbItem);
          if (canonicalRw) {
            matched.rw = canonicalRw;
          } else if (dbItem.rw !== undefined && dbItem.rw !== null && dbItem.rw !== "") {
            matched.rw = dbItem.rw;
          }
        } else {
          if (dbItem.rw !== undefined && dbItem.rw !== null && dbItem.rw !== "") matched.rw = dbItem.rw;
        }
        if (dbItem.rt !== undefined && dbItem.rt !== null && dbItem.rt !== "") matched.rt = dbItem.rt;
        if (dbItem.created_at) matched.created_at = dbItem.created_at;
      } else {
        const normId = toValidUUID(dbItem.id);
        const dbKel = (dbItem.kelurahan || "").toLowerCase().trim();
        const isKalinyamat = dbKel.includes("kalinyamat kulon") || (dbItem.nama && dbItem.nama.toLowerCase().includes("kalinyamat kulon"));
        const isKaligangsa = dbKel.includes("kaligangsa") || (dbItem.nama && dbItem.nama.toLowerCase().includes("kaligangsa"));

        if (itemJenis === "posyandu") {
          if (isKalinyamat && !KALINYAMAT_KULON_POSYANDU_MAP[dbItem.id] && !KALINYAMAT_KULON_POSYANDU_MAP[normId]) {
            continue; // Buang posyandu lama/tidak resmi di Kalinyamat Kulon
          }
          if (isKaligangsa && !KALIGANGSA_POSYANDU_MAP[dbItem.id] && !KALIGANGSA_POSYANDU_MAP[normId]) {
            continue; // Buang posyandu lama/tidak resmi di Kaligangsa
          }
        }

        let dbNama = dbItem.nama || "Komunitas";
        if (
          dbItem.id === "e001abba-d414-4cf2-886e-913577dbfcc5" ||
          toValidUUID(dbItem.id) === "e001abba-d414-4cf2-886e-913577dbfcc5"
        ) {
          dbNama = "KB Bina Anak Sholeh (BIAS) Kemandungan";
        } else if (
          dbItem.id === "6448b6d1-a2b6-4844-8595-ba29636faa7d" ||
          toValidUUID(dbItem.id) === "6448b6d1-a2b6-4844-8595-ba29636faa7d"
        ) {
          dbNama = "KB Bina Anak Sholeh (BIAS) Panggung";
        } else if (dbNama.includes("Bina Iman Anak Sholeh")) {
          dbNama = dbNama.replace(/Bina Iman Anak Sholeh/gi, "Bina Anak Sholeh");
        }
        if (itemJenis === "posyandu") {
          if (!dbNama.toLowerCase().startsWith("komunitas")) {
            const core = extractCorePosyanduName(dbNama);
            dbNama = core ? `Posyandu ${core}` : dbNama;
          }
        }
        const officialKec = findKecamatanByKelurahan(dbItem.kelurahan);
        mergedList.push({
          id: dbItem.id,
          nama: dbNama,
          jenis: itemJenis,
          jenis_institusi: (dbItem as any).jenis_institusi || resolveJenisInstitusi(dbNama) || undefined,
          kecamatan: officialKec || dbItem.kecamatan,
          kelurahan: dbItem.kelurahan,
          rw: dbItem.rw || undefined,
          rt: dbItem.rt || undefined,
          lokasi: dbItem.lokasi || `${dbItem.kelurahan}, Kecamatan ${officialKec || dbItem.kecamatan}, Kota Tegal`,
          deskripsi: dbItem.deskripsi || null,
          logo_url: dbItem.logo_url || null,
          kontak: dbItem.kontak || null,
          jadwal: dbItem.jadwal || null,
          created_at: dbItem.created_at || new Date().toISOString(),
        });
      }
    }

    let filteredList = [...mergedList];

    if (params.kecamatan && params.kecamatan !== "semua") {
      const kecLow = params.kecamatan.toLowerCase().trim();
      const isKotaTegalFilter = kecLow === "kota tegal" || kecLow === "kota-tegal";
      filteredList = filteredList.filter((item) => {
        if (isKotaTegalFilter) {
          return true;
        }
        const itemKec = findKecamatanByKelurahan(item.kelurahan) || item.kecamatan;
        if (!itemKec) return false;
        const itemKecLow = itemKec.toLowerCase().trim();
        return itemKecLow === kecLow || itemKecLow === "kota tegal" || itemKecLow === "kota-tegal";
      });
    }

    if (params.kelurahan && params.kelurahan !== "semua") {
      const kelLow = params.kelurahan.toLowerCase().trim();
      filteredList = filteredList.filter(
        (item) => item.kelurahan && item.kelurahan.toLowerCase().trim() === kelLow
      );
    }

    // Filter bentuk institusi khusus PAUD & PKBM (TK, RA, PNF, KB, SPS, TPA, PKBM, SKB)
    if (params.bentuk && params.bentuk !== "semua") {
      const bTarget = params.bentuk.toUpperCase().trim();
      filteredList = filteredList.filter((item) => {
        const itemBentuk = (item.jenis_institusi || resolveJenisInstitusi(item.nama) || "").toUpperCase();
        if (bTarget === "PNF") {
          if (["KB", "SPS", "TPA", "PKBM", "SKB"].includes(itemBentuk)) return true;
          if (item.id && (item.id.includes("-pnf") || (item.nama && item.nama.toLowerCase().includes("non formal")))) return true;
          return false;
        }
        if (bTarget === "TK") {
          if (itemBentuk === "TK") return true;
          if (item.id && (item.id.includes("-tk") || (item.nama && item.nama.toLowerCase().includes(" tk ")))) return true;
          return false;
        }
        if (bTarget === "RA") {
          if (itemBentuk === "RA") return true;
          if (item.id && (item.id.includes("-ra") || (item.nama && item.nama.toLowerCase().includes(" ra ")))) return true;
          return false;
        }
        if (item.jenis_institusi) {
          return item.jenis_institusi.toUpperCase() === bTarget;
        }
        const upNama = (item.nama || "").toUpperCase().trim();
        if (bTarget === "KB" && (upNama.startsWith("KB ") || upNama.includes(" KB "))) return true;
        if (bTarget === "SPS" && (upNama.startsWith("SPS ") || upNama.startsWith("POS PAUD") || upNama.includes("POS PAUD"))) return true;
        if (bTarget === "PKBM" && (upNama.startsWith("PKBM ") || upNama.includes(" PKBM "))) return true;
        if (bTarget === "TPA" && (upNama.startsWith("TPA ") || upNama.includes(" TPA "))) return true;
        if (bTarget === "SKB" && (upNama.startsWith("SKB ") || upNama.includes(" SKB "))) return true;
        return false;
      });
    }

    if (params.searchQuery && params.searchQuery.trim()) {
      const sq = params.searchQuery.toLowerCase().trim();
      filteredList = filteredList.filter(
        (item) =>
          item.nama.toLowerCase().includes(sq) ||
          item.kecamatan.toLowerCase().includes(sq) ||
          item.kelurahan.toLowerCase().includes(sq) ||
          (item.deskripsi && item.deskripsi.toLowerCase().includes(sq)) ||
          (item.lokasi && item.lokasi.toLowerCase().includes(sq))
      );
    }

    // Khusus Posyandu: Bersihkan posyandu yang tidak resmi di Kalinyamat Kulon & Kaligangsa
    filteredList = filteredList.filter((item) => {
      const normId = toValidUUID(item.id);
      if (invalidIdsSet.has(item.id) || invalidIdsSet.has(normId)) return false;

      if (item.jenis === "posyandu") {
        const kelClean = (item.kelurahan || "").toLowerCase().trim();
        if (kelClean.includes("kalinyamat kulon")) {
          const kkMatch = KALINYAMAT_KULON_POSYANDU_MAP[item.id] || KALINYAMAT_KULON_POSYANDU_MAP[normId];
          if (!kkMatch) {
            const isMelati = /melati\s*(1|2|3|4|i|ii|iii|iv)\b/i.test(item.nama);
            if (!isMelati) return false;
          }
        }
        if (kelClean.includes("kaligangsa")) {
          const kgMatch = KALIGANGSA_POSYANDU_MAP[item.id] || KALIGANGSA_POSYANDU_MAP[normId];
          if (!kgMatch) {
            const isKgOfficial = /(anggrek|bougenville|cempaka|melati|dahlia|flamboyan|rosela)\b/i.test(item.nama);
            if (!isKgOfficial) return false;
          }
        }
      }
      return true;
    });

    // Deduplikasi filteredList berdasarkan ID unik dan nama canonical di wilayah yang sama
    const seenKomunitasKeys = new Set<string>();
    filteredList = filteredList.filter((item) => {
      const normId = toValidUUID(item.id);
      const kelClean = (item.kelurahan || "").toLowerCase().trim();
      let coreNama = item.jenis === "posyandu" ? extractCorePosyanduName(item.nama).toLowerCase() : item.nama.toLowerCase();
      const bandungInfo = BANDUNG_POSYANDU_MAP[item.id] || BANDUNG_POSYANDU_MAP[normId];
      if (bandungInfo) coreNama = bandungInfo.nama.toLowerCase();
      const kwInfo = KALINYAMAT_WETAN_POSYANDU_MAP[item.id] || KALINYAMAT_WETAN_POSYANDU_MAP[normId];
      if (kwInfo) coreNama = kwInfo.nama.toLowerCase();
      const kkInfo = KALINYAMAT_KULON_POSYANDU_MAP[item.id] || KALINYAMAT_KULON_POSYANDU_MAP[normId];
      if (kkInfo) coreNama = kkInfo.nama.toLowerCase();
      const kgInfo = KALIGANGSA_POSYANDU_MAP[item.id] || KALIGANGSA_POSYANDU_MAP[normId];
      if (kgInfo) coreNama = kgInfo.nama.toLowerCase();
      const kratonInfo = KRATON_POSYANDU_MAP[item.id] || KRATON_POSYANDU_MAP[normId];
      if (kratonInfo) coreNama = kratonInfo.nama.toLowerCase();
      const muararejaInfo = MUARAREJA_POSYANDU_MAP[item.id] || MUARAREJA_POSYANDU_MAP[normId];
      if (muararejaInfo) coreNama = muararejaInfo.nama.toLowerCase();
      const krandonInfo = KRANDON_POSYANDU_MAP[item.id] || KRANDON_POSYANDU_MAP[normId];
      if (krandonInfo) coreNama = krandonInfo.nama.toLowerCase();
      const pesurunganKidulInfo = PESURUNGAN_KIDUL_POSYANDU_MAP[item.id] || PESURUNGAN_KIDUL_POSYANDU_MAP[normId];
      if (pesurunganKidulInfo) coreNama = pesurunganKidulInfo.nama.toLowerCase();
      const debongTengahInfo = DEBONG_TENGAH_POSYANDU_MAP[item.id] || DEBONG_TENGAH_POSYANDU_MAP[normId];
      if (debongTengahInfo) coreNama = debongTengahInfo.nama.toLowerCase();
      const slerokInfo = SLEROK_POSYANDU_MAP[item.id] || SLEROK_POSYANDU_MAP[normId];
      if (slerokInfo) coreNama = slerokInfo.nama.toLowerCase();
      const margadanaInfo = MARGADANA_POSYANDU_MAP[item.id] || MARGADANA_POSYANDU_MAP[normId];
      if (margadanaInfo) coreNama = margadanaInfo.nama.toLowerCase();
      const tegalsariInfo = TEGALSARI_POSYANDU_MAP[item.id] || TEGALSARI_POSYANDU_MAP[normId];
      if (tegalsariInfo) coreNama = tegalsariInfo.nama.toLowerCase();
      const randuguntingInfo = RANDUGUNTING_POSYANDU_MAP[item.id] || RANDUGUNTING_POSYANDU_MAP[normId];
      if (randuguntingInfo) coreNama = randuguntingInfo.nama.toLowerCase();
      const mintaragenInfo = MINTARAGEN_POSYANDU_MAP[item.id] || MINTARAGEN_POSYANDU_MAP[normId];
      if (mintaragenInfo) coreNama = mintaragenInfo.nama.toLowerCase();
      const kemandunganInfo = KEMANDUNGAN_POSYANDU_MAP[item.id] || KEMANDUNGAN_POSYANDU_MAP[normId];
      if (kemandunganInfo) coreNama = kemandunganInfo.nama.toLowerCase();
      const cabawanInfo = CABAWAN_POSYANDU_MAP[item.id] || CABAWAN_POSYANDU_MAP[normId];
      if (cabawanInfo) coreNama = cabawanInfo.nama.toLowerCase();
      const sumurpanggangInfo = SUMURPANGGANG_POSYANDU_MAP[item.id] || SUMURPANGGANG_POSYANDU_MAP[normId];
      if (sumurpanggangInfo) coreNama = sumurpanggangInfo.nama.toLowerCase();

      const key = `${item.jenis}|${kelClean}|${coreNama}`;
      if (seenKomunitasKeys.has(normId) || seenKomunitasKeys.has(key)) {
        return false;
      }
      seenKomunitasKeys.add(normId);
      seenKomunitasKeys.add(key);
      return true;
    });

    // Jika jenis posyandu, peroleh metrik anggota, anak 0-6 tahun, dan ATS terlebih dahulu
    let posyanduMetricsMap: Record<string, PosyanduMetricsItem> = {};
    if (params.jenis === "posyandu") {
      posyanduMetricsMap = await getPosyanduMetricsMap(
        filteredList,
        params.kecamatan,
        params.kelurahan
      );

      // Suntikkan metrik ke setiap item di filteredList sebelum diurutkan
      filteredList.forEach((item) => {
        const vId = toValidUUID(item.id);
        const m = posyanduMetricsMap[item.id] || (vId ? posyanduMetricsMap[vId] : null);
        if (m) {
          (item as any).jumlah_anggota = m.anggota;
          (item as any).jumlah_anak_0_6 = m.anak0_6;
          (item as any).jumlah_ats = m.ats;
        } else {
          (item as any).jumlah_anggota = 0;
          (item as any).jumlah_anak_0_6 = 0;
          (item as any).jumlah_ats = 0;
        }
      });
    }

    // Urutkan daftar komunitas
    const sortParam = params.sort || "nama_asc";
    if (params.jenis === "posyandu") {
      filteredList.sort((a, b) => {
        const isBerjenjangA =
          isKomunitasBerjenjangPosyandu(a.id) ||
          (a.nama || "").toLowerCase().includes("komunitas posyandu");
        const isBerjenjangB =
          isKomunitasBerjenjangPosyandu(b.id) ||
          (b.nama || "").toLowerCase().includes("komunitas posyandu");

        // Komunitas Berjenjang (Kota/Kecamatan/Kelurahan) selalu diposisikan di atas
        if (isBerjenjangA && !isBerjenjangB) return -1;
        if (!isBerjenjangA && isBerjenjangB) return 1;

        if (sortParam === "rw_asc") {
          const rwA = parseRwNumber(a.rw || getPosyanduCakupanRw(a));
          const rwB = parseRwNumber(b.rw || getPosyanduCakupanRw(b));
          if (rwA !== rwB) return rwA - rwB;
          return a.nama.localeCompare(b.nama);
        }

        if (sortParam === "anggota_desc") {
          const diff = ((b as any).jumlah_anggota || 0) - ((a as any).jumlah_anggota || 0);
          if (diff !== 0) return diff;
          return a.nama.localeCompare(b.nama);
        }

        if (sortParam === "anak_desc") {
          const diff = ((b as any).jumlah_anak_0_6 || 0) - ((a as any).jumlah_anak_0_6 || 0);
          if (diff !== 0) return diff;
          return a.nama.localeCompare(b.nama);
        }

        if (sortParam === "ats_desc") {
          const diff = ((b as any).jumlah_ats || 0) - ((a as any).jumlah_ats || 0);
          if (diff !== 0) return diff;
          return a.nama.localeCompare(b.nama);
        }

        // Default: nama_asc (huruf depan nama posyandu A-Z)
        return a.nama.localeCompare(b.nama);
      });
    } else {
      // Default non-posyandu: Urutkan berdasarkan nama
      filteredList.sort((a, b) => a.nama.localeCompare(b.nama));
    }

    const totalCount = filteredList.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / limit));
    const hasMore = page < totalPages;
    const pagedList = filteredList.slice(offset, offset + limit);

    // Ambil info anggota & admin HANYA untuk pagedList di halaman ini
    const pagedCandidateIds = Array.from(
      new Set(pagedList.flatMap((item) => [item.id, toValidUUID(item.id)]).filter(Boolean))
    );
    const { countsMap, adminMembersMap, adminProfileMap } =
      await fetchMemberAndAdminInfoByIds(pagedCandidateIds);

    // Normalisasi data dengan status keanggotaan dan admin
    const items: KomunitasWithMembership[] = pagedList.map((item) => {
      const validId = toValidUUID(item.id);
      const membership =
        userMemberships[validId] ||
        userMemberships[item.id] ||
        null;

      const adminFound = adminMembersMap[validId]?.[0] || adminMembersMap[item.id]?.[0] || null;
      const hasAdmin = Boolean(adminFound);
      const adminName = adminFound
        ? adminProfileMap.get(adminFound.user_id)?.nama_lengkap || "Pengurus Terdaftar"
        : null;

      let itemNama = item.nama;
      let itemDeskripsi = item.deskripsi;
      let itemRw = item.rw;
      if (item.jenis === "posyandu") {
        const normId = toValidUUID(item.id);
        const bandungInfo = BANDUNG_POSYANDU_MAP[item.id] || BANDUNG_POSYANDU_MAP[normId];
        const kwInfo = KALINYAMAT_WETAN_POSYANDU_MAP[item.id] || KALINYAMAT_WETAN_POSYANDU_MAP[normId];
        const kkInfo = KALINYAMAT_KULON_POSYANDU_MAP[item.id] || KALINYAMAT_KULON_POSYANDU_MAP[normId];
        const kgInfo = KALIGANGSA_POSYANDU_MAP[item.id] || KALIGANGSA_POSYANDU_MAP[normId];
        const kratonInfo = KRATON_POSYANDU_MAP[item.id] || KRATON_POSYANDU_MAP[normId];
        const muararejaInfo = MUARAREJA_POSYANDU_MAP[item.id] || MUARAREJA_POSYANDU_MAP[normId];
        const krandonInfo = KRANDON_POSYANDU_MAP[item.id] || KRANDON_POSYANDU_MAP[normId];
        const pesurunganKidulInfo = PESURUNGAN_KIDUL_POSYANDU_MAP[item.id] || PESURUNGAN_KIDUL_POSYANDU_MAP[normId];
        const debongTengahInfo = DEBONG_TENGAH_POSYANDU_MAP[item.id] || DEBONG_TENGAH_POSYANDU_MAP[normId];
        const slerokInfo = SLEROK_POSYANDU_MAP[item.id] || SLEROK_POSYANDU_MAP[normId];
        const margadanaInfo = MARGADANA_POSYANDU_MAP[item.id] || MARGADANA_POSYANDU_MAP[normId];
        const tegalsariInfo = TEGALSARI_POSYANDU_MAP[item.id] || TEGALSARI_POSYANDU_MAP[normId];
        const randuguntingInfo = RANDUGUNTING_POSYANDU_MAP[item.id] || RANDUGUNTING_POSYANDU_MAP[normId];
        const mintaragenInfo = MINTARAGEN_POSYANDU_MAP[item.id] || MINTARAGEN_POSYANDU_MAP[normId];
        const kemandunganInfo = KEMANDUNGAN_POSYANDU_MAP[item.id] || KEMANDUNGAN_POSYANDU_MAP[normId];
        const cabawanInfo = CABAWAN_POSYANDU_MAP[item.id] || CABAWAN_POSYANDU_MAP[normId];
        const sumurpanggangInfo = SUMURPANGGANG_POSYANDU_MAP[item.id] || SUMURPANGGANG_POSYANDU_MAP[normId];
        if (bandungInfo) {
          itemNama = bandungInfo.nama;
          itemRw = bandungInfo.rw;
          item.rt = bandungInfo.rt;
        } else if (kwInfo) {
          itemNama = kwInfo.nama;
          itemRw = kwInfo.rw;
          item.rt = kwInfo.rt;
        } else if (kkInfo) {
          itemNama = kkInfo.nama;
          itemRw = kkInfo.rw;
        } else if (kgInfo) {
          itemNama = kgInfo.nama;
          itemRw = kgInfo.rw;
        } else if (kratonInfo) {
          itemNama = kratonInfo.nama;
          itemRw = kratonInfo.rw;
          item.rt = kratonInfo.rt;
        } else if (muararejaInfo) {
          itemNama = muararejaInfo.nama;
          itemRw = muararejaInfo.rw;
          item.rt = muararejaInfo.rt;
        } else if (krandonInfo) {
          itemNama = krandonInfo.nama;
          itemRw = krandonInfo.rw;
          item.rt = krandonInfo.rt;
        } else if (pesurunganKidulInfo) {
          itemNama = pesurunganKidulInfo.nama;
          itemRw = pesurunganKidulInfo.rw;
          item.rt = pesurunganKidulInfo.rt;
          if (pesurunganKidulInfo.deskripsi) itemDeskripsi = pesurunganKidulInfo.deskripsi;
          if (pesurunganKidulInfo.lokasi) item.lokasi = pesurunganKidulInfo.lokasi;
          item.cakupan_wilayah = pesurunganKidulInfo.cakupan_wilayah;
        } else if (debongTengahInfo) {
          itemNama = debongTengahInfo.nama;
          itemRw = debongTengahInfo.rw;
          item.rt = debongTengahInfo.rt;
          if (debongTengahInfo.deskripsi) itemDeskripsi = debongTengahInfo.deskripsi;
          if (debongTengahInfo.lokasi) item.lokasi = debongTengahInfo.lokasi;
          item.cakupan_wilayah = debongTengahInfo.cakupan_wilayah;
        } else if (slerokInfo) {
          itemNama = slerokInfo.nama;
          itemRw = slerokInfo.rw;
          item.rt = slerokInfo.rt;
          if (slerokInfo.deskripsi) itemDeskripsi = slerokInfo.deskripsi;
          if (slerokInfo.lokasi) item.lokasi = slerokInfo.lokasi;
          item.cakupan_wilayah = slerokInfo.cakupan_wilayah;
        } else if (margadanaInfo) {
          itemNama = margadanaInfo.nama;
          itemRw = margadanaInfo.rw;
          item.rt = margadanaInfo.rt;
          if (margadanaInfo.deskripsi) itemDeskripsi = margadanaInfo.deskripsi;
          if (margadanaInfo.lokasi) item.lokasi = margadanaInfo.lokasi;
          item.cakupan_wilayah = margadanaInfo.cakupan_wilayah;
        } else if (tegalsariInfo) {
          itemNama = tegalsariInfo.nama;
          itemRw = tegalsariInfo.rw;
          item.rt = tegalsariInfo.rt;
          if (tegalsariInfo.deskripsi) itemDeskripsi = tegalsariInfo.deskripsi;
          if (tegalsariInfo.lokasi) item.lokasi = tegalsariInfo.lokasi;
          item.cakupan_wilayah = tegalsariInfo.cakupan_wilayah;
        } else if (randuguntingInfo) {
          itemNama = randuguntingInfo.nama;
          itemRw = randuguntingInfo.rw;
          item.rt = randuguntingInfo.rt;
          if (randuguntingInfo.deskripsi) itemDeskripsi = randuguntingInfo.deskripsi;
          if (randuguntingInfo.lokasi) item.lokasi = randuguntingInfo.lokasi;
          item.cakupan_wilayah = randuguntingInfo.cakupan_wilayah;
        } else if (mintaragenInfo) {
          itemNama = mintaragenInfo.nama;
          itemRw = mintaragenInfo.rw;
          item.rt = mintaragenInfo.rt;
          if (mintaragenInfo.deskripsi) itemDeskripsi = mintaragenInfo.deskripsi;
          if (mintaragenInfo.lokasi) item.lokasi = mintaragenInfo.lokasi;
          item.cakupan_wilayah = mintaragenInfo.cakupan_wilayah;
        } else if (kemandunganInfo) {
          itemNama = kemandunganInfo.nama;
          itemRw = kemandunganInfo.rw;
          item.rt = kemandunganInfo.rt;
          if (kemandunganInfo.deskripsi) itemDeskripsi = kemandunganInfo.deskripsi;
          if (kemandunganInfo.lokasi) item.lokasi = kemandunganInfo.lokasi;
          item.cakupan_wilayah = kemandunganInfo.cakupan_wilayah;
        } else if (cabawanInfo) {
          itemNama = cabawanInfo.nama;
          itemRw = cabawanInfo.rw;
          item.rt = cabawanInfo.rt;
          if (cabawanInfo.deskripsi) itemDeskripsi = cabawanInfo.deskripsi;
          if (cabawanInfo.lokasi) item.lokasi = cabawanInfo.lokasi;
          item.cakupan_wilayah = cabawanInfo.cakupan_wilayah;
        } else if (sumurpanggangInfo) {
          itemNama = sumurpanggangInfo.nama;
          itemRw = sumurpanggangInfo.rw;
          item.rt = sumurpanggangInfo.rt;
          if (sumurpanggangInfo.deskripsi) itemDeskripsi = sumurpanggangInfo.deskripsi;
          if (sumurpanggangInfo.lokasi) item.lokasi = sumurpanggangInfo.lokasi;
          item.cakupan_wilayah = sumurpanggangInfo.cakupan_wilayah;
        } else {
          const isBerjenjangItem =
            (item.nama || "").toLowerCase().includes("komunitas posyandu") ||
            (item.nama || "").toLowerCase().startsWith("komunitas") ||
            (typeof item.id === "string" && item.id.startsWith("kom-posyandu-")) ||
            isKomunitasBerjenjangPosyandu(item.id);

          if (isBerjenjangItem) {
            itemNama = (item.nama || "").replace(/^(posyandu\s+)+(komunitas\s+posyandu)/i, "$2");
          } else {
            const coreName = extractCorePosyanduName(item.nama);
            itemNama = coreName ? `Posyandu ${coreName}` : "Posyandu";
          }
        }
        if (itemDeskripsi) {
          itemDeskripsi = itemDeskripsi.replace(/Posyandu\s+Posyandu/gi, "Posyandu");
        }
        if (item.id === "7e363301-78ea-4310-84c2-94618d860cee" || (item.kelurahan?.toLowerCase() === "pesurungan lor" && itemNama?.toLowerCase().includes("anggrek"))) {
          if (!itemDeskripsi?.includes("(RT 01 s/d RT 07)")) {
            itemDeskripsi = "Layanan terpadu Posyandu Anggrek Pesurungan Lor cakupan sinkronisasi wilayah RW 03 (RT 01 s/d RT 07): penimbangan berat badan, tinggi badan, imunisasi, DDKS, dan PMT balita serta ibu hamil.";
          }
        }
        const canonicalRw = getPosyanduCakupanRw(item);
        if (canonicalRw && !kkInfo && !kgInfo) {
          itemRw = canonicalRw;
        }
      }

      return {
        id: validId,
        nama: itemNama,
        jenis: item.jenis,
        jenis_institusi: item.jenis_institusi,
        npsn: item.npsn,
        kecamatan: item.kecamatan,
        kelurahan: item.kelurahan,
        rt: item.rt,
        rw: itemRw,
        lokasi: item.lokasi,
        deskripsi: itemDeskripsi,
        logo_url: item.logo_url || null,
        kontak: item.kontak || null,
        jadwal: item.jadwal || null,
        created_at: item.created_at || new Date().toISOString(),
        jumlah_anggota:
          item.jenis === "posyandu" && (item as any).jumlah_anggota !== undefined
            ? (item as any).jumlah_anggota
            : countsMap[validId] || countsMap[item.id] || 0,
        jumlah_anak_0_6: (item as any).jumlah_anak_0_6 ?? 0,
        jumlah_ats: (item as any).jumlah_ats ?? 0,
        currentUserMembership: membership,
        hasAdmin,
        adminName,
        adminRole: adminFound ? formatPeranDisplay(adminFound.peran) : null,
      };
    });

    return {
      success: true,
      data: items,
      currentUserId,
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
        hasMore,
      },
    };
  } catch (err: any) {
    console.error("Error getKomunitasList:", err);
    return {
      success: false,
      message: err.message || "Gagal memuat komunitas.",
      data: [],
      currentUserId: null,
      pagination: {
        page,
        limit,
        totalCount: 0,
        totalPages: 1,
        hasMore: false,
      },
    };
  }
}

/**
 * Server Action: Mengambil daftar komunitas yang telah diikuti oleh user yang sedang login
 */
export async function getUserJoinedKomunitas(): Promise<{
  success: boolean;
  message?: string;
  data: UserJoinedKomunitas[];
  currentUserId: string | null;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: true,
        data: [],
        currentUserId: null,
      };
    }

    // Ambil record anggota_komunitas milik user
    const { data: rawMemberships, error: memberError } = await supabase
      .from("anggota_komunitas")
      .select("id, komunitas_id, status, peran, peran_diajukan, berdomisili, kk_terdaftar, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (memberError || !rawMemberships || rawMemberships.length === 0) {
      return {
        success: true,
        data: [],
        currentUserId: user.id,
      };
    }

    // Pembersihan anomali keanggotaan RA Permata Hati Kejambon untuk Jarimas Indonesia
    const isJarimasUser =
      user.id === "1e729af1-f5b8-4a4d-983a-13a0253c6838" ||
      (user.email || "").toLowerCase().includes("jarimas.id");

    if (isJarimasUser) {
      try {
        await supabase
          .from("anggota_komunitas")
          .delete()
          .eq("user_id", user.id)
          .eq("komunitas_id", "37270cc5-beae-446d-8317-4db53bcc295b");
      } catch {}
    }

    const memberships = rawMemberships.filter((m) => {
      if (isJarimasUser && m.komunitas_id === "37270cc5-beae-446d-8317-4db53bcc295b") {
        return false;
      }
      return true;
    });

    if (memberships.length === 0) {
      return {
        success: true,
        data: [],
        currentUserId: user.id,
      };
    }

    const komunitasIds = memberships.map((m) => m.komunitas_id);

    // Ambil data detail komunitas terkait
    const { data: dbKomunitas, error: komError } = await supabase
      .from("komunitas")
      .select("id, nama, nama_komunitas, jenis, jenis_komunitas, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, logo_url, kontak, jadwal, created_at")
      .in("id", komunitasIds);

    if (komError || !dbKomunitas) {
      return {
        success: true,
        data: [],
        currentUserId: user.id,
      };
    }

    // Ambil hitungan anggota aktif untuk komunitas-komunitas ini
    const { data: memberCounts } = await supabase
      .from("anggota_komunitas")
      .select("komunitas_id")
      .in("komunitas_id", komunitasIds)
      .eq("status", "approved");

    const countsMap: Record<string, number> = {};
    (memberCounts || []).forEach((m) => {
      countsMap[m.komunitas_id] = (countsMap[m.komunitas_id] || 0) + 1;
    });

    // Ambil info admin yang disetujui untuk komunitas-komunitas yang diikuti
    const { data: allApprovedAdmins } = await supabase
      .from("anggota_komunitas")
      .select("komunitas_id, user_id, peran, status")
      .in("komunitas_id", komunitasIds)
      .eq("status", "approved");

    const adminMap: Record<string, any> = {};
    const joinedAdminUserIds = new Set<string>();
    (allApprovedAdmins || []).forEach((m) => {
      if (isRoleAdmin(m.peran)) {
        if (!adminMap[m.komunitas_id]) {
          adminMap[m.komunitas_id] = m;
          if (m.user_id) joinedAdminUserIds.add(m.user_id);
        }
      }
    });

    const { data: joinedAdminProfiles } =
      joinedAdminUserIds.size > 0
        ? await supabase
          .from("profiles")
          .select("id, nama_lengkap, nomor_hp")
          .in("id", Array.from(joinedAdminUserIds))
        : { data: [] };

    const joinedProfileMap = new Map(
      (joinedAdminProfiles || []).map((p: any) => [p.id, p])
    );

    const komunitasMap = new Map(dbKomunitas.map((k) => [k.id, k]));

    const result: UserJoinedKomunitas[] = memberships
      .map((m) => {
        const k = komunitasMap.get(m.komunitas_id);
        if (!k) return null;

        const nama = k.nama || k.nama_komunitas || "Komunitas";
        const jenis = (k.jenis || k.jenis_komunitas || "posyandu") as JenisKomunitas;
        const lokasi =
          k.lokasi ||
          [k.kelurahan, k.kecamatan, "Kota Tegal"].filter(Boolean).join(", ");
        const deskripsi =
          k.deskripsi || `Layanan dan kegiatan ${nama} di ${lokasi}.`;

        const adminFound = adminMap[k.id];
        const hasAdmin = Boolean(adminFound);
        const adminProf = adminFound ? joinedProfileMap.get(adminFound.user_id) : null;
        const adminName = adminProf?.nama_lengkap || (adminFound ? "Pengurus Terdaftar" : null);
        const adminHp = adminProf?.nomor_hp || null;

        return {
          id: k.id,
          membershipId: m.id,
          nama,
          jenis,
          kecamatan: k.kecamatan || null,
          kelurahan: k.kelurahan || null,
          rt: k.rt || null,
          rw: k.rw || null,
          lokasi,
          deskripsi,
          logo_url: k.logo_url || null,
          kontak: k.kontak || null,
          jadwal: k.jadwal || null,
          status: m.status as MembershipStatus,
          peran: m.peran || "Anggota",
          peran_diajukan: m.peran_diajukan || null,
          berdomisili: m.berdomisili ?? undefined,
          kk_terdaftar: m.kk_terdaftar ?? undefined,
          hasAdmin,
          adminName,
          adminRole: adminFound ? formatPeranDisplay(adminFound.peran) : null,
          adminHp,
          joinedAt: m.created_at,
          jumlah_anggota: countsMap[k.id] || 0,
        };
      })
      .filter(Boolean) as UserJoinedKomunitas[];

    return {
      success: true,
      data: result,
      currentUserId: user.id,
    };
  } catch (err: any) {
    console.error("Error getUserJoinedKomunitas:", err);
    return {
      success: false,
      message: err.message || "Gagal memuat komunitas yang diikuti.",
      data: [],
      currentUserId: null,
    };
  }
}

/**
 * Server Action: Mengambil detail spesifik satu komunitas
 */
export async function getKomunitasDetail(komunitasId: string): Promise<{
  success: boolean;
  message?: string;
  data: KomunitasWithMembership | null;
  currentUserId?: string | null;
  isAdminOrKader: boolean;
  isSuperAdmin?: boolean;
  isAdminPusat?: boolean;
  isSuperOrAdminPusat?: boolean;
  isJoinedAnyCommunity?: boolean;
}> {
  try {
    const supabase = await createClient();
    const resolvedKomunitasId = resolveKomunitasIdBySlug(komunitasId) || komunitasId;
    const dbKomunitasId = toValidUUID(resolvedKomunitasId);

    let currentUserId: string | null = null;
    let isSuperAdmin = false;
    let isUserAdminPusat = false;
    let isSuperOrPusat = false;

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        currentUserId = user.id;
        const { data: prof } = await supabase
          .from("profiles")
          .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
          .eq("id", user.id)
          .maybeSingle();
        const profileObj = {
          ...prof,
          id: user.id,
          email: prof?.email || user.email,
          nama_lengkap: prof?.nama_lengkap || user.user_metadata?.nama_lengkap,
        };
        isSuperAdmin = checkIsSuperAdmin(profileObj);
        isUserAdminPusat = checkIsAdminPusat(profileObj);
        isSuperOrPusat = isSuperAdmin || isUserAdminPusat;
      }
    } catch {
      // User tamu
    }

    const allInvalidIds = [
      ...(INVALID_POSYANDU_IDS || []),
      ...(INVALID_PAUD_IDS || []),
      ...(INVALID_WARGA_IDS || []),
    ];
    const invalidIdsSet = new Set(allInvalidIds.map((id) => toValidUUID(id)));
    allInvalidIds.forEach((id) => invalidIdsSet.add(id));

    if (
      invalidIdsSet.has(komunitasId) ||
      invalidIdsSet.has(resolvedKomunitasId) ||
      invalidIdsSet.has(dbKomunitasId)
    ) {
      return {
        success: false,
        message: "Komunitas tidak ditemukan atau telah dihapus sesuai penataan wilayah resmi Kota Tegal.",
        data: null,
        currentUserId,
        isAdminOrKader: false,
      };
    }

    // Ambil data komunitas dari database
    const { data: komunitasFromDb } = await supabase
      .from("komunitas")
      .select("id, nama, nama_komunitas, jenis, jenis_komunitas, kecamatan, kelurahan, rw, rt, lokasi, cakupan_wilayah, deskripsi, logo_url, kontak, jadwal, created_by, created_at, updated_at")
      .eq("id", dbKomunitasId)
      .maybeSingle();

    let isCreatedByAdmin = false;
    if (komunitasFromDb?.created_by) {
      const { data: creatorProf } = await supabase
        .from("profiles")
        .select("is_super_admin, is_admin_pusat")
        .eq("id", komunitasFromDb.created_by)
        .maybeSingle();
      if (creatorProf) {
        isCreatedByAdmin = Boolean(creatorProf.is_super_admin || creatorProf.is_admin_pusat);
      }
    }

    const seedItem =
      findOrGenerateKomunitasSeed(resolvedKomunitasId) ||
      findOrGenerateKomunitasSeed(komunitasId);
    let komunitas = komunitasFromDb;

    // Fallback: Jika data belum ada di database, coba cari/generate dari Master Seed
    if (!komunitas) {
      if (seedItem) {
        const insertPayload = {
          id: dbKomunitasId,
          nama: seedItem.nama,
          nama_komunitas: seedItem.nama,
          jenis: seedItem.jenis,
          jenis_komunitas: seedItem.jenis,
          kecamatan: seedItem.kecamatan || "Kota Tegal",
          kelurahan: seedItem.kelurahan || "Semua Kelurahan",
          rt: seedItem.rt || null,
          rw: seedItem.rw || null,
          lokasi: seedItem.lokasi,
          deskripsi: seedItem.deskripsi,
          kontak: seedItem.kontak || null,
          jadwal: seedItem.jadwal || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        komunitas = insertPayload as any;

        // Auto-persist ke database public.komunitas agar relasi foreign key valid
        try {
          const clientToUse = createAdminClient() || supabase;
          await clientToUse.from("komunitas").upsert(
            {
              id: dbKomunitasId,
              nama: seedItem.nama,
              nama_komunitas: seedItem.nama,
              jenis: seedItem.jenis,
              jenis_komunitas: seedItem.jenis,
              kecamatan: seedItem.kecamatan || "Kota Tegal",
              kelurahan: seedItem.kelurahan || "Semua Kelurahan",
              rt: seedItem.rt || null,
              rw: seedItem.rw || null,
              lokasi: seedItem.lokasi,
              deskripsi: seedItem.deskripsi,
              kontak: seedItem.kontak || null,
              jadwal: seedItem.jadwal || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );
        } catch (persistErr) {
          console.warn("Auto-persist seed komunitas error:", persistErr);
        }
      }
    }

    if (!komunitas) {
      return {
        success: false,
        message: "Komunitas tidak ditemukan.",
        data: null,
        currentUserId,
        isAdminOrKader: false,
      };
    }

    let nama = komunitas.nama || komunitas.nama_komunitas || "Komunitas";
    // Standarisasi khusus nama & identitas lembaga KB BIAS (Kemandungan & Panggung) tanpa kata "Iman"
    if (
      dbKomunitasId === "e001abba-d414-4cf2-886e-913577dbfcc5" ||
      komunitasId === "e001abba-d414-4cf2-886e-913577dbfcc5" ||
      resolvedKomunitasId === "e001abba-d414-4cf2-886e-913577dbfcc5" ||
      (nama.toLowerCase().includes("bias") &&
        (nama.toLowerCase().includes("kemandungan") ||
          komunitas.kelurahan?.toLowerCase() === "kemandungan" ||
          seedItem?.kelurahan?.toLowerCase() === "kemandungan"))
    ) {
      nama = "KB Bina Anak Sholeh (BIAS) Kemandungan";
      komunitas.nama = nama;
      komunitas.nama_komunitas = nama;
    } else if (
      dbKomunitasId === "6448b6d1-a2b6-4844-8595-ba29636faa7d" ||
      komunitasId === "6448b6d1-a2b6-4844-8595-ba29636faa7d" ||
      resolvedKomunitasId === "6448b6d1-a2b6-4844-8595-ba29636faa7d" ||
      (nama.toLowerCase().includes("bias") &&
        (nama.toLowerCase().includes("panggung") ||
          komunitas.kelurahan?.toLowerCase() === "panggung" ||
          seedItem?.kelurahan?.toLowerCase() === "panggung"))
    ) {
      nama = "KB Bina Anak Sholeh (BIAS) Panggung";
      komunitas.nama = nama;
      komunitas.nama_komunitas = nama;
    } else if (nama.includes("Bina Iman Anak Sholeh")) {
      nama = nama.replace(/Bina Iman Anak Sholeh/gi, "Bina Anak Sholeh");
      komunitas.nama = nama;
      komunitas.nama_komunitas = nama;
    }
    let jenis = komunitas.jenis || komunitas.jenis_komunitas || seedItem?.jenis || "posyandu";

    if (jenis === "warga_kita" && isInvalidWargaCommunity(komunitas)) {
      return {
        success: false,
        message: "Komunitas rukun warga/tetangga tidak sesuai ketentuan wilayah resmi Kota Tegal.",
        data: null,
        currentUserId,
        isAdminOrKader: false,
      };
    }

    const cleanNamaCheck = nama.toLowerCase();
    const isSkbEntity =
      (komunitas as any).jenis_institusi === "SKB" ||
      seedItem?.jenis_institusi === "SKB" ||
      cleanNamaCheck.includes("skb") ||
      cleanNamaCheck.includes("sanggar kegiatan belajar");

    const isPkbmEntity =
      (komunitas as any).jenis_institusi === "PKBM" ||
      seedItem?.jenis_institusi === "PKBM" ||
      cleanNamaCheck.includes("pkbm");

    const jenisInstitusi =
      (komunitas as any).jenis_institusi ||
      seedItem?.jenis_institusi ||
      (isSkbEntity ? "SKB" : isPkbmEntity ? "PKBM" : resolveJenisInstitusi(nama) || undefined);

    if (isPkbmEntity || isSkbEntity) {
      jenis = "pkbm_skb";
    }

    let posyanduCanonicalRw: string | null = null;
    if (jenis === "posyandu") {
      const normId = toValidUUID(komunitas.id || komunitasId);
      const bandungInfo =
        BANDUNG_POSYANDU_MAP[komunitas.id] ||
        BANDUNG_POSYANDU_MAP[normId] ||
        BANDUNG_POSYANDU_MAP[komunitasId] ||
        BANDUNG_POSYANDU_MAP[dbKomunitasId];
      const kwInfo =
        KALINYAMAT_WETAN_POSYANDU_MAP[komunitas.id] ||
        KALINYAMAT_WETAN_POSYANDU_MAP[normId] ||
        KALINYAMAT_WETAN_POSYANDU_MAP[komunitasId] ||
        KALINYAMAT_WETAN_POSYANDU_MAP[dbKomunitasId];
      const kkInfo =
        KALINYAMAT_KULON_POSYANDU_MAP[komunitas.id] ||
        KALINYAMAT_KULON_POSYANDU_MAP[normId] ||
        KALINYAMAT_KULON_POSYANDU_MAP[komunitasId] ||
        KALINYAMAT_KULON_POSYANDU_MAP[dbKomunitasId];
      const kgInfo =
        KALIGANGSA_POSYANDU_MAP[komunitas.id] ||
        KALIGANGSA_POSYANDU_MAP[normId] ||
        KALIGANGSA_POSYANDU_MAP[komunitasId] ||
        KALIGANGSA_POSYANDU_MAP[dbKomunitasId];
      const kratonInfo =
        KRATON_POSYANDU_MAP[komunitas.id] ||
        KRATON_POSYANDU_MAP[normId] ||
        KRATON_POSYANDU_MAP[komunitasId] ||
        KRATON_POSYANDU_MAP[dbKomunitasId];
      const muararejaInfo =
        MUARAREJA_POSYANDU_MAP[komunitas.id] ||
        MUARAREJA_POSYANDU_MAP[normId] ||
        MUARAREJA_POSYANDU_MAP[komunitasId] ||
        MUARAREJA_POSYANDU_MAP[dbKomunitasId];
      const krandonInfo =
        KRANDON_POSYANDU_MAP[komunitas.id] ||
        KRANDON_POSYANDU_MAP[normId] ||
        KRANDON_POSYANDU_MAP[komunitasId] ||
        KRANDON_POSYANDU_MAP[dbKomunitasId];
      const pesurunganKidulInfo =
        PESURUNGAN_KIDUL_POSYANDU_MAP[komunitas.id] ||
        PESURUNGAN_KIDUL_POSYANDU_MAP[normId] ||
        PESURUNGAN_KIDUL_POSYANDU_MAP[komunitasId] ||
        PESURUNGAN_KIDUL_POSYANDU_MAP[dbKomunitasId];
      const debongTengahInfo =
        DEBONG_TENGAH_POSYANDU_MAP[komunitas.id] ||
        DEBONG_TENGAH_POSYANDU_MAP[normId] ||
        DEBONG_TENGAH_POSYANDU_MAP[komunitasId] ||
        DEBONG_TENGAH_POSYANDU_MAP[dbKomunitasId];
      const slerokInfo =
        SLEROK_POSYANDU_MAP[komunitas.id] ||
        SLEROK_POSYANDU_MAP[normId] ||
        SLEROK_POSYANDU_MAP[komunitasId] ||
        SLEROK_POSYANDU_MAP[dbKomunitasId];
      const margadanaInfo =
        MARGADANA_POSYANDU_MAP[komunitas.id] ||
        MARGADANA_POSYANDU_MAP[normId] ||
        MARGADANA_POSYANDU_MAP[komunitasId] ||
        MARGADANA_POSYANDU_MAP[dbKomunitasId];
      const tegalsariInfo =
        TEGALSARI_POSYANDU_MAP[komunitas.id] ||
        TEGALSARI_POSYANDU_MAP[normId] ||
        TEGALSARI_POSYANDU_MAP[komunitasId] ||
        TEGALSARI_POSYANDU_MAP[dbKomunitasId];
      const randuguntingInfo =
        RANDUGUNTING_POSYANDU_MAP[komunitas.id] ||
        RANDUGUNTING_POSYANDU_MAP[normId] ||
        RANDUGUNTING_POSYANDU_MAP[komunitasId] ||
        RANDUGUNTING_POSYANDU_MAP[dbKomunitasId];
      const mintaragenInfo =
        MINTARAGEN_POSYANDU_MAP[komunitas.id] ||
        MINTARAGEN_POSYANDU_MAP[normId] ||
        MINTARAGEN_POSYANDU_MAP[komunitasId] ||
        MINTARAGEN_POSYANDU_MAP[dbKomunitasId];
      const kemandunganInfo =
        KEMANDUNGAN_POSYANDU_MAP[komunitas.id] ||
        KEMANDUNGAN_POSYANDU_MAP[normId] ||
        KEMANDUNGAN_POSYANDU_MAP[komunitasId] ||
        KEMANDUNGAN_POSYANDU_MAP[dbKomunitasId];
      const cabawanInfo =
        CABAWAN_POSYANDU_MAP[komunitas.id] ||
        CABAWAN_POSYANDU_MAP[normId] ||
        CABAWAN_POSYANDU_MAP[komunitasId] ||
        CABAWAN_POSYANDU_MAP[dbKomunitasId];
      const sumurpanggangInfo =
        SUMURPANGGANG_POSYANDU_MAP[komunitas.id] ||
        SUMURPANGGANG_POSYANDU_MAP[normId] ||
        SUMURPANGGANG_POSYANDU_MAP[komunitasId] ||
        SUMURPANGGANG_POSYANDU_MAP[dbKomunitasId];

      if (bandungInfo) {
        nama = bandungInfo.nama;
        komunitas.nama = bandungInfo.nama;
        komunitas.kelurahan = "Bandung";
        komunitas.kecamatan = "Tegal Selatan";
        komunitas.rw = bandungInfo.rw;
        komunitas.rt = bandungInfo.rt;
        komunitas.cakupan_wilayah = bandungInfo.cakupan_wilayah;
        komunitas.lokasi = bandungInfo.lokasi;
        komunitas.deskripsi = bandungInfo.deskripsi;
        posyanduCanonicalRw = bandungInfo.rw;
      } else if (kwInfo) {
        nama = kwInfo.nama;
        komunitas.nama = kwInfo.nama;
        komunitas.kelurahan = "Kalinyamat Wetan";
        komunitas.kecamatan = "Tegal Selatan";
        komunitas.rw = kwInfo.rw;
        komunitas.rt = kwInfo.rt;
        komunitas.cakupan_wilayah = kwInfo.cakupan_wilayah;
        komunitas.lokasi = kwInfo.lokasi;
        komunitas.deskripsi = kwInfo.deskripsi;
        posyanduCanonicalRw = kwInfo.rw;
      } else if (kkInfo) {
        nama = kkInfo.nama;
        komunitas.nama = kkInfo.nama;
        komunitas.kelurahan = "Kalinyamat Kulon";
        komunitas.kecamatan = "Margadana";
        komunitas.rw = kkInfo.rw;
        posyanduCanonicalRw = kkInfo.rw;
      } else if (kgInfo) {
        nama = kgInfo.nama;
        komunitas.nama = kgInfo.nama;
        komunitas.kelurahan = "Kaligangsa";
        komunitas.kecamatan = "Margadana";
        komunitas.rw = kgInfo.rw;
        posyanduCanonicalRw = kgInfo.rw;
      } else if (kratonInfo) {
        nama = kratonInfo.nama;
        komunitas.nama = kratonInfo.nama;
        komunitas.kelurahan = "Kraton";
        komunitas.kecamatan = "Tegal Barat";
        komunitas.rw = kratonInfo.rw;
        komunitas.rt = kratonInfo.rt;
        komunitas.cakupan_wilayah = kratonInfo.cakupan_wilayah;
        posyanduCanonicalRw = kratonInfo.rw;
      } else if (muararejaInfo) {
        nama = muararejaInfo.nama;
        komunitas.nama = muararejaInfo.nama;
        komunitas.kelurahan = "Muarareja";
        komunitas.kecamatan = "Tegal Barat";
        komunitas.rw = muararejaInfo.rw;
        komunitas.rt = muararejaInfo.rt;
        komunitas.cakupan_wilayah = muararejaInfo.cakupan_wilayah;
        posyanduCanonicalRw = muararejaInfo.rw;
      } else if (krandonInfo) {
        nama = krandonInfo.nama;
        komunitas.nama = krandonInfo.nama;
        komunitas.kelurahan = "Krandon";
        komunitas.kecamatan = "Margadana";
        komunitas.rw = krandonInfo.rw;
        komunitas.rt = krandonInfo.rt;
        komunitas.cakupan_wilayah = krandonInfo.cakupan_wilayah;
        posyanduCanonicalRw = krandonInfo.rw;
      } else if (pesurunganKidulInfo) {
        nama = pesurunganKidulInfo.nama;
        komunitas.nama = pesurunganKidulInfo.nama;
        komunitas.kelurahan = "Pesurungan Kidul";
        komunitas.kecamatan = "Tegal Barat";
        komunitas.rw = pesurunganKidulInfo.rw;
        komunitas.rt = pesurunganKidulInfo.rt;
        komunitas.cakupan_wilayah = pesurunganKidulInfo.cakupan_wilayah;
        if (pesurunganKidulInfo.lokasi) komunitas.lokasi = pesurunganKidulInfo.lokasi;
        if (pesurunganKidulInfo.deskripsi) komunitas.deskripsi = pesurunganKidulInfo.deskripsi;
        posyanduCanonicalRw = pesurunganKidulInfo.rw;
      } else if (debongTengahInfo) {
        nama = debongTengahInfo.nama;
        komunitas.nama = debongTengahInfo.nama;
        komunitas.kelurahan = "Debong Tengah";
        komunitas.kecamatan = "Tegal Selatan";
        komunitas.rw = debongTengahInfo.rw;
        komunitas.rt = debongTengahInfo.rt;
        komunitas.cakupan_wilayah = debongTengahInfo.cakupan_wilayah;
        if (debongTengahInfo.lokasi) komunitas.lokasi = debongTengahInfo.lokasi;
        if (debongTengahInfo.deskripsi) komunitas.deskripsi = debongTengahInfo.deskripsi;
        posyanduCanonicalRw = debongTengahInfo.rw;
      } else if (slerokInfo) {
        nama = slerokInfo.nama;
        komunitas.nama = slerokInfo.nama;
        komunitas.kelurahan = "Slerok";
        komunitas.kecamatan = "Tegal Timur";
        komunitas.rw = slerokInfo.rw;
        komunitas.rt = slerokInfo.rt;
        komunitas.cakupan_wilayah = slerokInfo.cakupan_wilayah;
        if (slerokInfo.lokasi) komunitas.lokasi = slerokInfo.lokasi;
        if (slerokInfo.deskripsi) komunitas.deskripsi = slerokInfo.deskripsi;
        posyanduCanonicalRw = slerokInfo.rw;
      } else if (margadanaInfo) {
        nama = margadanaInfo.nama;
        komunitas.nama = margadanaInfo.nama;
        komunitas.kelurahan = "Margadana";
        komunitas.kecamatan = "Margadana";
        komunitas.rw = margadanaInfo.rw;
        komunitas.rt = margadanaInfo.rt;
        komunitas.cakupan_wilayah = margadanaInfo.cakupan_wilayah;
        if (margadanaInfo.lokasi) komunitas.lokasi = margadanaInfo.lokasi;
        if (margadanaInfo.deskripsi) komunitas.deskripsi = margadanaInfo.deskripsi;
        posyanduCanonicalRw = margadanaInfo.rw;
      } else if (tegalsariInfo) {
        nama = tegalsariInfo.nama;
        komunitas.nama = tegalsariInfo.nama;
        komunitas.kelurahan = "Tegalsari";
        komunitas.kecamatan = "Tegal Barat";
        komunitas.rw = tegalsariInfo.rw;
        komunitas.rt = tegalsariInfo.rt;
        komunitas.cakupan_wilayah = tegalsariInfo.cakupan_wilayah;
        if (tegalsariInfo.lokasi) komunitas.lokasi = tegalsariInfo.lokasi;
        if (tegalsariInfo.deskripsi) komunitas.deskripsi = tegalsariInfo.deskripsi;
        posyanduCanonicalRw = tegalsariInfo.rw;
      } else if (randuguntingInfo) {
        nama = randuguntingInfo.nama;
        komunitas.nama = randuguntingInfo.nama;
        komunitas.kelurahan = "Randugunting";
        komunitas.kecamatan = "Tegal Selatan";
        komunitas.rw = randuguntingInfo.rw;
        komunitas.rt = randuguntingInfo.rt;
        komunitas.cakupan_wilayah = randuguntingInfo.cakupan_wilayah;
        if (randuguntingInfo.lokasi) komunitas.lokasi = randuguntingInfo.lokasi;
        if (randuguntingInfo.deskripsi) komunitas.deskripsi = randuguntingInfo.deskripsi;
        posyanduCanonicalRw = randuguntingInfo.rw;
      } else if (mintaragenInfo) {
        nama = mintaragenInfo.nama;
        komunitas.nama = mintaragenInfo.nama;
        komunitas.kelurahan = "Mintaragen";
        komunitas.kecamatan = "Tegal Timur";
        komunitas.rw = mintaragenInfo.rw;
        komunitas.rt = mintaragenInfo.rt;
        komunitas.cakupan_wilayah = mintaragenInfo.cakupan_wilayah;
        if (mintaragenInfo.lokasi) komunitas.lokasi = mintaragenInfo.lokasi;
        if (mintaragenInfo.deskripsi) komunitas.deskripsi = mintaragenInfo.deskripsi;
        posyanduCanonicalRw = mintaragenInfo.rw;
      } else if (kemandunganInfo) {
        nama = kemandunganInfo.nama;
        komunitas.nama = kemandunganInfo.nama;
        komunitas.kelurahan = "Kemandungan";
        komunitas.kecamatan = "Tegal Barat";
        komunitas.rw = kemandunganInfo.rw;
        komunitas.rt = kemandunganInfo.rt;
        komunitas.cakupan_wilayah = kemandunganInfo.cakupan_wilayah;
        if (kemandunganInfo.lokasi) komunitas.lokasi = kemandunganInfo.lokasi;
        if (kemandunganInfo.deskripsi) komunitas.deskripsi = kemandunganInfo.deskripsi;
        posyanduCanonicalRw = kemandunganInfo.rw;
      } else if (cabawanInfo) {
        nama = cabawanInfo.nama;
        komunitas.nama = cabawanInfo.nama;
        komunitas.kelurahan = "Cabawan";
        komunitas.kecamatan = "Margadana";
        komunitas.rw = cabawanInfo.rw;
        komunitas.rt = cabawanInfo.rt;
        komunitas.cakupan_wilayah = cabawanInfo.cakupan_wilayah;
        if (cabawanInfo.lokasi) komunitas.lokasi = cabawanInfo.lokasi;
        if (cabawanInfo.deskripsi) komunitas.deskripsi = cabawanInfo.deskripsi;
        posyanduCanonicalRw = cabawanInfo.rw;
      } else if (sumurpanggangInfo) {
        nama = sumurpanggangInfo.nama;
        komunitas.nama = sumurpanggangInfo.nama;
        komunitas.kelurahan = "Sumurpanggang";
        komunitas.kecamatan = "Margadana";
        komunitas.rw = sumurpanggangInfo.rw;
        komunitas.rt = sumurpanggangInfo.rt;
        komunitas.cakupan_wilayah = sumurpanggangInfo.cakupan_wilayah;
        if (sumurpanggangInfo.lokasi) komunitas.lokasi = sumurpanggangInfo.lokasi;
        if (sumurpanggangInfo.deskripsi) komunitas.deskripsi = sumurpanggangInfo.deskripsi;
        posyanduCanonicalRw = sumurpanggangInfo.rw;
      } else {
        const isBerjenjangPos =
          isKomunitasBerjenjangPosyandu(komunitas.id) ||
          isKomunitasBerjenjangPosyandu(komunitasId) ||
          isKomunitasBerjenjangPosyandu(resolvedKomunitasId) ||
          (nama || "").toLowerCase().includes("komunitas posyandu") ||
          (nama || "").toLowerCase().startsWith("komunitas") ||
          Boolean(seedItem?.id && isKomunitasBerjenjangPosyandu(seedItem.id));
        if (isBerjenjangPos) {
          const rawBerjenjangNama = seedItem?.nama || komunitas.nama || nama;
          nama = rawBerjenjangNama.replace(/^(posyandu\s+)+(komunitas\s+posyandu)/i, "$2");
          komunitas.nama = nama;
          posyanduCanonicalRw = null;
        } else {
          const coreName = extractCorePosyanduName(nama);
          nama = coreName ? `Posyandu ${coreName}` : "Posyandu";
          posyanduCanonicalRw = getPosyanduCakupanRw({ ...komunitas, nama });
        }
      }
    }
    const lokasi =
      komunitas.lokasi ||
      [komunitas.kelurahan, komunitas.kecamatan, "Kota Tegal"]
        .filter(Boolean)
        .join(", ");
    let deskripsi =
      (komunitas.deskripsi || `Layanan dan kegiatan ${nama} di ${lokasi}.`).replace(/Bina Iman Anak Sholeh/gi, "Bina Anak Sholeh");
    if (jenis === "posyandu") {
      deskripsi = deskripsi.replace(/Posyandu\s+Posyandu/gi, "Posyandu");
      if (komunitas.id === "7e363301-78ea-4310-84c2-94618d860cee" || (komunitas.kelurahan?.toLowerCase() === "pesurungan lor" && nama?.toLowerCase().includes("anggrek"))) {
        if (!deskripsi.includes("(RT 01 s/d RT 07)")) {
          deskripsi = "Layanan terpadu Posyandu Anggrek Pesurungan Lor cakupan sinkronisasi wilayah RW 03 (RT 01 s/d RT 07): penimbangan berat badan, tinggi badan, imunisasi, DDKS, dan PMT balita serta ibu hamil.";
        }
      }
    }

    // 1. Identifikasi komunitas yang relevan (hanya untuk detail ini dan hierarkinya jika warga_kita)
    const relevantKomIds = new Set<string>([komunitasId, dbKomunitasId]);
    if (komunitas?.id) {
      relevantKomIds.add(komunitas.id);
      relevantKomIds.add(toValidUUID(komunitas.id));
    }
    let dbRelevantKomunitas: any[] = [];

    if (jenis === "warga_kita") {
      const chain = getWargaHierarchyChain({
        kecamatan: komunitas.kecamatan || "Kota Tegal",
        kelurahan: komunitas.kelurahan || "",
        rw: komunitas.rw || "",
        rt: komunitas.rt || "",
      });
      chain.forEach((item) => {
        relevantKomIds.add(item.id);
        relevantKomIds.add(toValidUUID(item.id));
      });

      // Ambil komunitas DB di wilayah kelurahan/kecamatan yang sama
      let komQuery = supabase
        .from("komunitas")
        .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi");

      const cleanKec = (komunitas.kecamatan || "")
        .toLowerCase()
        .replace(/kota\s+tegal/gi, "")
        .replace(/^kecamatan\s+/i, "")
        .replace(/^kec\.\s*/i, "")
        .trim();
      const cleanKel = (komunitas.kelurahan || "")
        .toLowerCase()
        .replace(/^kelurahan\s+/i, "")
        .replace(/^kel\.\s*/i, "")
        .trim();

      if (cleanKec && cleanKec !== "semua" && cleanKec !== "kota tegal") {
        komQuery = komQuery.ilike("kecamatan", `%${cleanKec}%`);
      }
      if (cleanKel && cleanKel !== "semua" && cleanKel !== "semua kelurahan") {
        komQuery = komQuery.ilike("kelurahan", `%${cleanKel}%`);
      }
      const { data: dbKoms } = await komQuery.limit(500);
      dbRelevantKomunitas = dbKoms || [];
      dbRelevantKomunitas.forEach((k) => {
        relevantKomIds.add(k.id);
        relevantKomIds.add(toValidUUID(k.id));
      });
    } else if (komunitas?.nama) {
      // Untuk komunitas non-warga_kita (misal Posyandu, Satuan PAUD, dll)
      const { data: dbSameTypeKoms } = await supabase
        .from("komunitas")
        .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi")
        .eq("jenis", jenis)
        .ilike("nama", `%${komunitas.nama.trim()}%`)
        .limit(20);
      (dbSameTypeKoms || []).forEach((k) => {
        relevantKomIds.add(k.id);
        relevantKomIds.add(toValidUUID(k.id));
        dbRelevantKomunitas.push(k);
      });
    }

    const dbKomMap = new Map((dbRelevantKomunitas || []).map((k) => [k.id, k]));

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const validRelevantKomIds = Array.from(relevantKomIds)
      .map((id) => toValidUUID(id))
      .filter((id) => uuidRegex.test(id));

    // 2. Ambil data anggota approved HANYA untuk komunitas terkait, data user, dan hitungan secara paralel
    const [relevantMembersRes, userMemRes, countRes] = await Promise.all([
      supabase
        .from("anggota_komunitas")
        .select("id, komunitas_id, user_id, peran, status")
        .in("komunitas_id", validRelevantKomIds)
        .eq("status", "approved"),
      currentUserId
        ? supabase
          .from("anggota_komunitas")
          .select("id, komunitas_id, peran, peran_diajukan, status, berdomisili, kk_terdaftar")
          .eq("user_id", currentUserId)
        : Promise.resolve({ data: [] }),
      supabase
        .from("anggota_komunitas")
        .select("*", { count: "exact", head: true })
        .eq("komunitas_id", dbKomunitasId)
        .eq("status", "approved"),
    ]);

    const approvedAdmins = (relevantMembersRes.data || []).filter((m) =>
      isRoleAdmin(m.peran)
    );

    // Ambil profiles untuk admin yang relevan saja (termasuk nomor_hp dan avatar_url)
    const adminUserIds = [
      ...new Set(approvedAdmins.map((ca) => ca.user_id).filter(Boolean)),
    ];

    const { data: chainProfiles } =
      adminUserIds.length > 0
        ? await supabase
          .from("profiles")
          .select("id, nama_lengkap, email, nomor_hp, avatar_url")
          .in("id", adminUserIds)
        : { data: [] };

    const chainProfileMap = new Map(
      (chainProfiles || []).map((p: any) => [p.id, p])
    );

    const userMembershipsList = userMemRes.data || [];
    const userMembershipsMap: Record<string, any> = {};
    userMembershipsList.forEach((um: any) => {
      userMembershipsMap[um.komunitas_id] = um;
    });

    const count = countRes.count;

    // 5. Hitung informasi admin berjenjang (RT, RW, Kelurahan, Kecamatan)
    let hierarchyAdmins: WargaHierarchyAdmins | null = null;
    let hierarchyAdminList: HierarchyAdminTierInfo[] = [];

    const pageMeta = extractKomunitasMetadata(komunitas);

    if (jenis === "warga_kita") {
      const chain = getWargaHierarchyChain({
        kecamatan: komunitas.kecamatan || "Kota Tegal",
        kelurahan: komunitas.kelurahan || "",
        rw: komunitas.rw || "",
        rt: komunitas.rt || "",
      });

      hierarchyAdmins = {};

      chain.forEach((item) => {
        const dbItemId = toValidUUID(item.id);
        const tierMeta = extractKomunitasMetadata(item);

        let level: "rt" | "rw" | "kelurahan" | "kecamatan" | "kota" = "kecamatan";
        let levelLabel = "Kecamatan";
        let title = `Admin Kecamatan ${tierMeta.rawKec || "Kota Tegal"}`;

        if (tierMeta.hasRt) {
          level = "rt";
          levelLabel = "RT";
          title = `Admin RT ${tierMeta.rt}`;
        } else if (tierMeta.hasRw) {
          level = "rw";
          levelLabel = "RW";
          title = `Admin RW ${tierMeta.rw}`;
        } else if (tierMeta.hasKel) {
          level = "kelurahan";
          levelLabel = "Kelurahan";
          title = `Admin Kelurahan ${tierMeta.rawKel}`;
        } else if (item.id === "kom-warga-kota-tegal" || tierMeta.rawKec === "Kota Tegal") {
          level = "kota";
          levelLabel = "Kota";
          title = "Admin Kota Tegal";
        }

        // Cari ID komunitas yang cocok untuk tier ini
        const matchingDbKomIds = (dbRelevantKomunitas || [])
          .filter((k) => {
            const kMeta = extractKomunitasMetadata(k);
            if (tierMeta.hasRt) {
              return (
                kMeta.kec === tierMeta.kec &&
                kMeta.kel === tierMeta.kel &&
                kMeta.rw === tierMeta.rw &&
                kMeta.rt === tierMeta.rt
              );
            }
            if (tierMeta.hasRw) {
              return (
                kMeta.kec === tierMeta.kec &&
                kMeta.kel === tierMeta.kel &&
                kMeta.rw === tierMeta.rw &&
                !kMeta.hasRt
              );
            }
            if (tierMeta.hasKel) {
              return (
                kMeta.kec === tierMeta.kec &&
                kMeta.kel === tierMeta.kel &&
                !kMeta.hasRw &&
                !kMeta.hasRt
              );
            }
            return (
              kMeta.kec === tierMeta.kec &&
              !kMeta.hasKel &&
              !kMeta.hasRw &&
              !kMeta.hasRt
            );
          })
          .map((k) => k.id);

        const tierAllKomIds = new Set([
          item.id,
          dbItemId,
          toValidUUID(item.id),
          ...matchingDbKomIds,
        ]);

        // Temukan admin yang menjabat di tier ini
        const adminFound = approvedAdmins.find((ca) => {
          // 1. Direct ID match
          if (
            tierAllKomIds.has(ca.komunitas_id) ||
            tierAllKomIds.has(toValidUUID(ca.komunitas_id))
          ) {
            return true;
          }

          // 2. Geographic metadata match dari ca.komunitas_id
          const caKom =
            dbKomMap.get(ca.komunitas_id) ||
            findOrGenerateKomunitasSeed(ca.komunitas_id);
          const caMeta = extractKomunitasMetadata(caKom || { id: ca.komunitas_id });

          if (tierMeta.hasRt) {
            return (
              caMeta.kec === tierMeta.kec &&
              caMeta.kel === tierMeta.kel &&
              caMeta.rw === tierMeta.rw &&
              caMeta.rt === tierMeta.rt
            );
          }
          if (tierMeta.hasRw) {
            return (
              caMeta.kec === tierMeta.kec &&
              caMeta.kel === tierMeta.kel &&
              caMeta.rw === tierMeta.rw &&
              !caMeta.hasRt
            );
          }
          if (tierMeta.hasKel) {
            return (
              caMeta.kec === tierMeta.kec &&
              caMeta.kel === tierMeta.kel &&
              !caMeta.hasRw &&
              !caMeta.hasRt
            );
          }
          return (
            caMeta.kec === tierMeta.kec &&
            !caMeta.hasKel &&
            !caMeta.hasRw &&
            !caMeta.hasRt
          );
        });

        const hasAdminTier = Boolean(adminFound);
        const adminProf = adminFound
          ? chainProfileMap.get(adminFound.user_id)
          : null;
        const adminNameTier =
          adminProf?.nama_lengkap ||
          adminProf?.email ||
          (adminFound ? `Admin ${levelLabel} Terdaftar` : null);

        let userAtTier = null;
        for (const tid of tierAllKomIds) {
          if (userMembershipsMap[tid]) {
            userAtTier = userMembershipsMap[tid];
            break;
          }
        }

        const tierInfo: HierarchyAdminTierInfo = {
          level,
          levelLabel,
          title,
          komunitasId: item.id,
          komunitasNama: item.nama,
          adminName: adminNameTier,
          adminRole: adminFound ? formatPeranDisplay(adminFound.peran) : null,
          adminHp: adminProf?.nomor_hp || null,
          hasAdmin: hasAdminTier,
          canApply: !hasAdminTier,
          userStatusAtTier: userAtTier
            ? {
              status: userAtTier.status,
              peran: userAtTier.peran,
              peran_diajukan: userAtTier.peran_diajukan || null,
            }
            : null,
        };

        hierarchyAdminList.push(tierInfo);
        if (hierarchyAdmins) {
          hierarchyAdmins[level] = tierInfo;
        }
      });
    }

    // 6. Cek apakah komunitas ini memiliki admin langsung / sesuai tingkatannya
    const isSameKomId = (id1?: string | null, id2?: string | null) => {
      if (!id1 || !id2) return false;
      if (id1.toLowerCase() === id2.toLowerCase()) return true;
      return toValidUUID(id1) === toValidUUID(id2);
    };

    const directAdmin = (approvedAdmins || []).find((ca) => {
      if (
        isSameKomId(ca.komunitas_id, dbKomunitasId) ||
        isSameKomId(ca.komunitas_id, komunitasId) ||
        (komunitas?.id && isSameKomId(ca.komunitas_id, komunitas.id))
      ) {
        return true;
      }
      const caKom = dbKomMap.get(ca.komunitas_id) || findOrGenerateKomunitasSeed(ca.komunitas_id);
      const caMeta = extractKomunitasMetadata(caKom || { id: ca.komunitas_id });
      if (pageMeta.hasRt) {
        return (
          caMeta.kec === pageMeta.kec &&
          caMeta.kel === pageMeta.kel &&
          caMeta.rw === pageMeta.rw &&
          caMeta.rt === pageMeta.rt
        );
      }
      if (pageMeta.hasRw) {
        return (
          caMeta.kec === pageMeta.kec &&
          caMeta.kel === pageMeta.kel &&
          caMeta.rw === pageMeta.rw &&
          !caMeta.hasRt
        );
      }
      if (pageMeta.hasKel) {
        return (
          caMeta.kec === pageMeta.kec &&
          caMeta.kel === pageMeta.kel &&
          !caMeta.hasRw &&
          !caMeta.hasRt
        );
      }
      return (
        caMeta.kec === pageMeta.kec &&
        !caMeta.hasKel &&
        !caMeta.hasRw &&
        !caMeta.hasRt
      );
    });

    let hasAdmin = Boolean(directAdmin);
    let adminName: string | null = null;
    let adminRole: string | null = null;
    let adminHp: string | null = null;

    if (directAdmin?.user_id) {
      const prof = chainProfileMap.get(directAdmin.user_id);
      adminName = prof?.nama_lengkap || "Pengurus Terdaftar";
      adminRole = formatPeranDisplay(directAdmin.peran);
      adminHp = prof?.nomor_hp || null;
    }

    const parsedKontak = parseKontakKomunitas(komunitas.kontak);
    const resolvedAdminHp = adminHp || (parsedKontak.utama ? parsedKontak.utama : null);

    // 7. Hitung status keanggotaan user saat ini & wewenang Admin
    let isPengurusOrKader = isSuperOrPusat;
    let currentUserMembership = null;

    if (currentUserId) {
      // Cari record keanggotaan langsung pada komunitas ini
      const directMember =
        userMembershipsMap[dbKomunitasId] ||
        userMembershipsMap[komunitasId] ||
        userMembershipsList.find((m) => {
          const mKom = dbKomMap.get(m.komunitas_id) || findOrGenerateKomunitasSeed(m.komunitas_id);
          const mMeta = extractKomunitasMetadata(mKom || { id: m.komunitas_id });
          return (
            mMeta.kec === pageMeta.kec &&
            mMeta.kel === pageMeta.kel &&
            mMeta.rw === pageMeta.rw &&
            mMeta.rt === pageMeta.rt
          );
        });

      if (directMember) {
        const isApprovedAdmin = isRoleAdmin(directMember.peran);
        if (isApprovedAdmin) {
          isPengurusOrKader = true;
        }

        currentUserMembership = {
          id: directMember.id,
          status: (isSuperOrPusat ? "approved" : directMember.status) as MembershipStatus,
          peran: isSuperOrPusat ? (isSuperAdmin ? "Super Admin" : "Admin Pusat") : directMember.peran,
          peran_diajukan: isSuperOrPusat ? null : (directMember.peran_diajukan || null),
          berdomisili: isSuperOrPusat ? true : (directMember.berdomisili ?? undefined),
          kk_terdaftar: isSuperOrPusat ? true : (directMember.kk_terdaftar ?? undefined),
        };
      }

      // Jika belum teridentifikasi sebagai admin langsung, cek apakah user adalah Admin Kelurahan di wilayah komunitas ini
      if (!isPengurusOrKader) {
        const isTerritoryAdmin = userMembershipsList.some((m) => {
          if (!isRoleAdmin(m.peran) || m.status !== "approved") return false;
          const mKom = dbKomMap.get(m.komunitas_id) || findOrGenerateKomunitasSeed(m.komunitas_id);
          const mMeta = extractKomunitasMetadata(mKom || { id: m.komunitas_id });
          if (mMeta.jenis !== "warga_kita") return false;
          if (mMeta.hasKel && !mMeta.hasRw && !mMeta.hasRt) {
            const mKelClean = (mMeta.kel || "").replace(/\s+/g, "");
            const pKelClean = (pageMeta.kel || "").replace(/\s+/g, "");
            return Boolean(mKelClean && pKelClean && mKelClean === pKelClean);
          }
          return false;
        });

        if (isTerritoryAdmin) {
          isPengurusOrKader = true;
        }
      }

      // Root bypass: Super Admin dan Admin Pusat otomatis berstatus approved di seluruh komunitas tanpa harus mendaftar
      if (isSuperOrPusat && !currentUserMembership) {
        currentUserMembership = {
          id: `${isSuperAdmin ? "super-admin" : "admin-pusat"}-${currentUserId}`,
          status: "approved" as MembershipStatus,
          peran: isSuperAdmin ? "Super Admin" : "Admin Pusat",
          peran_diajukan: null,
          berdomisili: true,
          kk_terdaftar: true,
        };
      }
    }

    // Hitung apakah pengguna yang sedang aktif telah bergabung di setidaknya satu komunitas
    const userApprovedCommunities = (userMembershipsList || []).filter(
      (m: any) =>
        m.status === "approved" &&
        m.peran?.toLowerCase() !== "pendatang" &&
        m.peran?.toLowerCase() !== "pengunjung"
    );
    const isJoinedAnyCommunity = Boolean(isSuperOrPusat || userApprovedCommunities.length > 0);

    // Pengguna yang sudah registrasi tetapi belum bergabung dalam komunitas manapun ditetapkan status perannya menjadi Pengunjung
    if (currentUserId && !isSuperOrPusat && !currentUserMembership) {
      currentUserMembership = {
        id: `pengunjung-${currentUserId}`,
        status: "approved" as MembershipStatus,
        peran: "Pengunjung",
        peran_diajukan: null,
        berdomisili: false,
        kk_terdaftar: false,
      };
    }

    const fullData: KomunitasWithMembership = {
      id: dbKomunitasId,
      nama,
      jenis,
      jenis_institusi: jenisInstitusi,
      npsn: (komunitas as any).npsn || seedItem?.npsn,
      kecamatan: komunitas.kecamatan,
      kelurahan: komunitas.kelurahan,
      rt: komunitas.rt || seedItem?.rt,
      rw: posyanduCanonicalRw || komunitas.rw || seedItem?.rw,
      lokasi,
      deskripsi,
      logo_url: komunitas.logo_url || null,
      kontak: komunitas.kontak || seedItem?.kontak || null,
      jadwal: komunitas.jadwal || seedItem?.jadwal || null,
      created_at: komunitas.created_at,
      created_by: komunitas.created_by || null,
      is_created_by_admin: isCreatedByAdmin,
      jumlah_anggota: count || 0,
      hasAdmin,
      adminName,
      adminRole,
      adminHp: resolvedAdminHp,
      adminUserId: directAdmin?.user_id || null,
      currentUserMembership,
      hierarchyAdmins,
      hierarchyAdminList,
    };

    return {
      success: true,
      data: fullData,
      currentUserId,
      isAdminOrKader: isSuperOrPusat || isPengurusOrKader,
      isSuperAdmin,
      isAdminPusat: isUserAdminPusat,
      isSuperOrAdminPusat: isSuperOrPusat,
      isJoinedAnyCommunity,
    };
  } catch (err: any) {
    console.error("Error getKomunitasDetail:", err);
    return {
      success: false,
      message: err.message || "Gagal mengambil detail komunitas.",
      data: null,
      currentUserId: null,
      isAdminOrKader: false,
    };
  }
}

/**
 * Server Action: Mengambil daftar anggota dalam komunitas tertentu
 */
export async function getAnggotaKomunitas(komunitasId: string): Promise<{
  success: boolean;
  data: AnggotaKomunitasDetail[];
  message?: string;
}> {
  try {
    const supabase = await createClient();
    const resolvedKomunitasId = resolveKomunitasIdBySlug(komunitasId) || komunitasId;
    const dbKomunitasId = toValidUUID(resolvedKomunitasId);

    const { data: rawMembers, error } = await supabase
      .from("anggota_komunitas")
      .select("id, user_id, komunitas_id, peran, peran_diajukan, berdomisili, kk_terdaftar, status, created_at")
      .eq("komunitas_id", dbKomunitasId)
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) {
      console.warn("Query anggota_komunitas error:", error.message);
      return {
        success: false,
        message: "Gagal memuat anggota komunitas: " + error.message,
        data: [],
      };
    }

    if (!rawMembers || rawMembers.length === 0) {
      return {
        success: true,
        data: [],
      };
    }

    const userIds = [
      ...new Set(rawMembers.map((m: any) => m.user_id).filter(Boolean)),
    ];
    const { data: profilesData } =
      userIds.length > 0
        ? await supabase
          .from("profiles")
          .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email, nomor_hp, avatar_url")
          .in("id", userIds)
        : { data: [] };

    const profileMap = new Map((profilesData || []).map((p: any) => [p.id, p]));

    // Saring Super Admin dan Admin Pusat agar tidak terlihat dalam daftar publik anggota oleh warga lain
    const publicMembers = rawMembers.filter((row: any) => {
      const prof = profileMap.get(row.user_id);
      const isSuper = prof ? checkIsSuperAdmin({ ...prof, id: row.user_id }) : false;
      const isPusat = prof ? checkIsAdminPusat({ ...prof, id: row.user_id }) : false;
      const roleLower = (row.peran || "").toLowerCase();
      if (isSuper || isPusat || roleLower === "super admin" || roleLower === "admin pusat" || roleLower === "super_admin" || roleLower === "admin_pusat") {
        return false;
      }
      return true;
    });

    const items: AnggotaKomunitasDetail[] = publicMembers.map((row: any) => {
      const prof = profileMap.get(row.user_id);
      return {
        id: row.id,
        user_id: row.user_id,
        komunitas_id: row.komunitas_id,
        peran: formatPeranDisplay(row.peran),
        peran_diajukan: row.peran_diajukan || null,
        berdomisili: row.berdomisili ?? undefined,
        kk_terdaftar: row.kk_terdaftar ?? undefined,
        status: row.status,
        created_at: row.created_at,
        profiles: {
          id: row.user_id,
          nama_lengkap: prof?.nama_lengkap || "Pengguna JARIMAS",
          email: prof?.email || "-",
          nomor_hp: prof?.nomor_hp || null,
          avatar_url: prof?.avatar_url || null,
        },
      };
    });

    return {
      success: true,
      data: items,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Gagal memuat anggota komunitas.",
      data: [],
    };
  }
}

/**
 * Server Action: Mengambil ringkasan anggota dan rekapitulasi keikutsertaan lembaga basis
 * untuk Komunitas Berjenjang (Posyandu & PAUD di tingkat Kota, Kecamatan, atau Kelurahan).
 */
export async function getKomunitasBerjenjangMemberSummary(
  komunitasId: string
): Promise<KomunitasBerjenjangMemberSummaryResult> {
  const emptyResult: KomunitasBerjenjangMemberSummaryResult = {
    isBerjenjang: false,
    type: null,
    level: null,
    totalAnggota: 0,
    totalLembaga: 0,
    jumlahLembagaBergabung: 0,
    jumlahLembagaBelumBergabung: 0,
    persentaseBergabung: 0,
    daftarLembagaBergabung: [],
    daftarLembagaBelumBergabung: [],
    semuaLembaga: [],
    anggotaList: [],
  };

  try {
    const resolvedKomunitasId = resolveKomunitasIdBySlug(komunitasId) || komunitasId;
    const seed =
      findOrGenerateKomunitasSeed(resolvedKomunitasId) ||
      findOrGenerateKomunitasSeed(komunitasId);

    const checkId = seed?.id || resolvedKomunitasId;
    const isPos = isKomunitasBerjenjangPosyandu(checkId);
    const isPaud = isKomunitasBerjenjangPaud(checkId);

    if (!isPos && !isPaud) {
      return emptyResult;
    }

    const type: "posyandu" | "satuan_paud" = isPos ? "posyandu" : "satuan_paud";
    const kec = (seed?.kecamatan || "").trim();
    const kel = (seed?.kelurahan || "").trim();

    let level: "kota" | "kecamatan" | "kelurahan" = "kota";
    if (kel && kel.toLowerCase() !== "semua kelurahan") {
      level = "kelurahan";
    } else if (kec && kec.toLowerCase() !== "kota tegal" && kec.toLowerCase() !== "kota-tegal") {
      level = "kecamatan";
    } else {
      level = "kota";
    }

    let kelompokBentuk: "all" | "TK" | "RA" | "PNF" = "all";
    if (type === "satuan_paud") {
      if (checkId.includes("-tk-") || checkId.endsWith("-tk")) {
        kelompokBentuk = "TK";
      } else if (checkId.includes("-ra-") || checkId.endsWith("-ra")) {
        kelompokBentuk = "RA";
      } else if (checkId.includes("-pnf-") || checkId.endsWith("-pnf")) {
        kelompokBentuk = "PNF";
      } else {
        kelompokBentuk = "all";
      }
    }

    // 1. Kumpulkan daftar lembaga basis yang berada dalam cakupan wilayah ini
    let basisList: any[] = [];
    const allInvalidIds = [
      ...(INVALID_POSYANDU_IDS || []),
      ...(INVALID_PAUD_IDS || []),
      ...(INVALID_WARGA_IDS || []),
    ];
    const invalidIdsSet = new Set(allInvalidIds.map((id) => toValidUUID(id)));
    allInvalidIds.forEach((id) => invalidIdsSet.add(id));

    if (type === "posyandu") {
      basisList = SEED_POSYANDU_TEGAL.filter((item) => {
        const normId = toValidUUID(item.id);
        if (invalidIdsSet.has(item.id) || invalidIdsSet.has(normId)) return false;

        const itemKec = findKecamatanByKelurahan(item.kelurahan) || item.kecamatan;
        if (level === "kelurahan") {
          return item.kelurahan && item.kelurahan.toLowerCase().trim() === kel.toLowerCase();
        }
        if (level === "kecamatan") {
          return itemKec && itemKec.toLowerCase().trim() === kec.toLowerCase();
        }
        return true;
      });
    } else {
      // Satuan PAUD: gabungkan SEED_PAUD_TEGAL dengan SEED_PKBM_SKB_TEGAL
      const rawPaudList = [
        ...SEED_PAUD_TEGAL,
        ...SEED_PKBM_SKB_TEGAL.filter((p) => !SEED_PAUD_TEGAL.some((x) => x.id === p.id)),
      ];

      basisList = rawPaudList.filter((item) => {
        const normId = toValidUUID(item.id);
        if (invalidIdsSet.has(item.id) || invalidIdsSet.has(normId)) return false;

        const itemKec = findKecamatanByKelurahan(item.kelurahan) || item.kecamatan;
        if (level === "kelurahan") {
          if (!item.kelurahan || item.kelurahan.toLowerCase().trim() !== kel.toLowerCase()) return false;
        } else if (level === "kecamatan") {
          if (!itemKec || itemKec.toLowerCase().trim() !== kec.toLowerCase()) return false;
        }

        // Filter bentuk PAUD jika komunitas berjenjang adalah per-bentuk (TK, RA, atau PNF)
        const itemBentuk = (item.jenis_institusi || resolveJenisInstitusi(item.nama) || "").toUpperCase();
        if (kelompokBentuk === "TK") {
          return itemBentuk === "TK";
        }
        if (kelompokBentuk === "RA") {
          return itemBentuk === "RA";
        }
        if (kelompokBentuk === "PNF") {
          return ["KB", "SPS", "TPA", "PKBM", "SKB"].includes(itemBentuk);
        }
        return true;
      });
    }

    // 2. Kumpulkan seluruh ID komunitas basis dan komunitas berjenjang itu sendiri
    const dbBerjenjangId = toValidUUID(checkId);
    const scopeKomunitasIds = new Set<string>();
    const basisMap = new Map<string, any>();

    // Tambahkan komunitas berjenjang itu sendiri dalam format UUID
    [checkId, dbBerjenjangId, komunitasId, resolvedKomunitasId].forEach((raw) => {
      if (raw) {
        scopeKomunitasIds.add(toValidUUID(raw));
      }
    });

    basisList.forEach((b) => {
      const normId = toValidUUID(b.id);
      basisMap.set(b.id.toLowerCase(), b);
      basisMap.set(normId.toLowerCase(), b);
      scopeKomunitasIds.add(normId);
    });

    // Pastikan hanya format UUID valid yang dikirim ke Supabase postgres
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const validScopeUuids = Array.from(scopeKomunitasIds).filter((id) => uuidRegex.test(id));

    const supabase = await createClient();

    // 3. Ambil seluruh anggota berstatus 'approved' dalam cakupan
    const { data: rawMembers, error } = await supabase
      .from("anggota_komunitas")
      .select("id, user_id, komunitas_id, peran, peran_diajukan, status, created_at")
      .in("komunitas_id", validScopeUuids)
      .eq("status", "approved")
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("getKomunitasBerjenjangMemberSummary error:", error.message);
    }

    const memberRows = rawMembers || [];
    const userIds = Array.from(new Set(memberRows.map((m: any) => m.user_id).filter(Boolean)));

    const { data: profilesData } =
      userIds.length > 0
        ? await supabase
          .from("profiles")
          .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email, nomor_hp, avatar_url")
          .in("id", userIds)
        : { data: [] };

    const profileMap = new Map((profilesData || []).map((p: any) => [p.id, p]));

    // Saring Super Admin dan Admin Pusat dari daftar publik
    const validMemberRows = memberRows.filter((row: any) => {
      const prof = profileMap.get(row.user_id);
      const isSuper = prof ? checkIsSuperAdmin({ ...prof, id: row.user_id }) : false;
      const isPusat = prof ? checkIsAdminPusat({ ...prof, id: row.user_id }) : false;
      const roleLower = (row.peran || "").toLowerCase();
      if (
        isSuper ||
        isPusat ||
        roleLower === "super admin" ||
        roleLower === "admin pusat" ||
        roleLower === "super_admin" ||
        roleLower === "admin_pusat"
      ) {
        return false;
      }
      return true;
    });

    // 4. Petakan anggota ke masing-masing lembaga basis
    const lembagaMembersMap = new Map<string, any[]>();
    basisList.forEach((b) => {
      lembagaMembersMap.set(b.id, []);
    });

    const userBasisAssociation = new Map<string, any>();
    validMemberRows.forEach((row: any) => {
      const rowKomId = (row.komunitas_id || "").toLowerCase();
      const matchedBasis = basisMap.get(rowKomId) || basisMap.get(toValidUUID(rowKomId).toLowerCase());
      if (matchedBasis) {
        userBasisAssociation.set(row.user_id, matchedBasis);
        const list = lembagaMembersMap.get(matchedBasis.id) || [];
        const prof = profileMap.get(row.user_id);
        const memberInfo = {
          userId: row.user_id,
          namaLengkap: prof?.nama_lengkap || "Pengguna JARIMAS",
          email: prof?.email || "-",
          nomorHp: prof?.nomor_hp || null,
          avatarUrl: prof?.avatar_url || null,
          peran: formatPeranDisplay(row.peran),
        };
        if (!list.some((m: any) => m.userId === row.user_id)) {
          list.push(memberInfo);
          lembagaMembersMap.set(matchedBasis.id, list);
        }
      }
    });

    // 5. Susun daftar anggota unik komunitas berjenjang
    const seenUserIds = new Set<string>();
    const anggotaList: BerjenjangMemberItem[] = [];

    validMemberRows.forEach((row: any) => {
      if (seenUserIds.has(row.user_id)) return;
      seenUserIds.add(row.user_id);

      const prof = profileMap.get(row.user_id);
      const rowKomId = (row.komunitas_id || "").toLowerCase();
      const matchedBasis = userBasisAssociation.get(row.user_id) || basisMap.get(rowKomId) || basisMap.get(toValidUUID(rowKomId).toLowerCase());

      let asalLembagaObj: BerjenjangMemberItem["asalLembaga"] = null;
      if (matchedBasis) {
        const bBentuk =
          type === "satuan_paud"
            ? (matchedBasis.jenis_institusi || resolveJenisInstitusi(matchedBasis.nama) || "KB")
            : undefined;
        let bKelompok: "TK" | "RA" | "PNF" | undefined = undefined;
        if (bBentuk === "TK") bKelompok = "TK";
        else if (bBentuk === "RA") bKelompok = "RA";
        else if (bBentuk) bKelompok = "PNF";

        asalLembagaObj = {
          id: toValidUUID(matchedBasis.id),
          nama: matchedBasis.nama,
          jenis: type,
          bentuk: bBentuk,
          kelompokBentuk: bKelompok,
          kecamatan: matchedBasis.kecamatan || kec,
          kelurahan: matchedBasis.kelurahan || kel,
          rw: matchedBasis.rw,
          rt: matchedBasis.rt,
        };
      }

      anggotaList.push({
        id: row.id,
        userId: row.user_id,
        namaLengkap: prof?.nama_lengkap || "Pengguna JARIMAS",
        email: prof?.email || "-",
        nomorHp: prof?.nomor_hp || null,
        avatarUrl: prof?.avatar_url || null,
        peran: formatPeranDisplay(row.peran),
        peranDiajukan: row.peran_diajukan || null,
        status: row.status,
        createdAt: row.created_at,
        asalLembaga: asalLembagaObj,
      });
    });

    // 6. Susun rincian seluruh lembaga basis
    const semuaLembaga: BerjenjangLembagaDetail[] = basisList.map((item) => {
      const members = lembagaMembersMap.get(item.id) || [];
      const bBentuk =
        type === "satuan_paud"
          ? (item.jenis_institusi || resolveJenisInstitusi(item.nama) || "KB")
          : undefined;
      let bKelompok: "TK" | "RA" | "PNF" | undefined = undefined;
      if (bBentuk === "TK") bKelompok = "TK";
      else if (bBentuk === "RA") bKelompok = "RA";
      else if (bBentuk) bKelompok = "PNF";

      return {
        id: toValidUUID(item.id),
        nama: item.nama,
        jenis: type,
        bentuk: bBentuk,
        kelompokBentuk: bKelompok,
        kecamatan: item.kecamatan || kec,
        kelurahan: item.kelurahan || kel,
        rw: item.rw,
        rt: item.rt,
        jumlahAnggota: members.length,
        anggotaList: members,
        isBergabung: members.length > 0,
      };
    });

    const daftarLembagaBergabung = semuaLembaga.filter((l) => l.isBergabung);
    const daftarLembagaBelumBergabung = semuaLembaga.filter((l) => !l.isBergabung);

    const totalAnggota = anggotaList.length;
    const totalLembaga = semuaLembaga.length;
    const jumlahLembagaBergabung = daftarLembagaBergabung.length;
    const jumlahLembagaBelumBergabung = daftarLembagaBelumBergabung.length;
    const persentaseBergabung =
      totalLembaga > 0 ? Math.round((jumlahLembagaBergabung / totalLembaga) * 100) : 0;

    // 7. Hitung rekap 3 bentuk khusus PAUD
    let rekapBentukPaud: KomunitasBerjenjangMemberSummaryResult["rekapBentukPaud"] = undefined;
    if (type === "satuan_paud") {
      const tkList = semuaLembaga.filter((l) => l.kelompokBentuk === "TK");
      const raList = semuaLembaga.filter((l) => l.kelompokBentuk === "RA");
      const pnfList = semuaLembaga.filter((l) => l.kelompokBentuk === "PNF");

      const tkBergabung = tkList.filter((l) => l.isBergabung).length;
      const raBergabung = raList.filter((l) => l.isBergabung).length;
      const pnfBergabung = pnfList.filter((l) => l.isBergabung).length;

      const tkAnggota = tkList.reduce((acc, curr) => acc + curr.jumlahAnggota, 0);
      const raAnggota = raList.reduce((acc, curr) => acc + curr.jumlahAnggota, 0);
      const pnfAnggota = pnfList.reduce((acc, curr) => acc + curr.jumlahAnggota, 0);

      rekapBentukPaud = {
        tk: {
          totalLembaga: tkList.length,
          bergabung: tkBergabung,
          belumBergabung: tkList.length - tkBergabung,
          totalAnggota: tkAnggota,
        },
        ra: {
          totalLembaga: raList.length,
          bergabung: raBergabung,
          belumBergabung: raList.length - raBergabung,
          totalAnggota: raAnggota,
        },
        pnf: {
          totalLembaga: pnfList.length,
          bergabung: pnfBergabung,
          belumBergabung: pnfList.length - pnfBergabung,
          totalAnggota: pnfAnggota,
        },
      };
    }

    return {
      isBerjenjang: true,
      type,
      level,
      kelompokBentuk,
      kecamatan: kec || undefined,
      kelurahan: kel || undefined,
      totalAnggota,
      totalLembaga,
      jumlahLembagaBergabung,
      jumlahLembagaBelumBergabung,
      persentaseBergabung,
      daftarLembagaBergabung,
      daftarLembagaBelumBergabung,
      semuaLembaga,
      anggotaList,
      rekapBentukPaud,
    };
  } catch (err: any) {
    console.error("getKomunitasBerjenjangMemberSummary error:", err);
    return emptyResult;
  }
}

/**
 * Server Action: Mengajukan permintaan bergabung dengan komunitas
 * Pengguna yang mengajukan peran (Pengunjung, Tenaga Medis, Tenaga Kesehatan, PLKB, PKK, Kader, dll)
 * akan berstatus 'pending' dan memerlukan persetujuan dari Admin.
 */
export async function requestJoinKomunitas({
  komunitasId,
  peran,
}: {
  komunitasId: string;
  peran: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message:
          "Silakan masuk terlebih dahulu untuk bergabung dengan komunitas.",
      };
    }

    if (!komunitasId || !peran) {
      return {
        success: false,
        message: "Pilih peran keanggotaan Anda.",
      };
    }

    const dbKomunitasId = toValidUUID(komunitasId);
    const targetPeranDiajukan = formatPeranDisplay(peran.trim());

    // Pastikan record komunitas ada di database
    const seedItem = findOrGenerateKomunitasSeed(komunitasId);

    // KETENTUAN: Fungsi gabung komunitas warga HANYA ADA di Komunitas RT (melalui Survey KK & Domisili).
    // Komunitas RW, Kelurahan, Kecamatan, dan Kota Tegal ditiadakan fungsi gabung langsungnya.
    if (seedItem && seedItem.jenis === "warga_kita") {
      return {
        success: false,
        message:
          "Fungsi gabung langsung pada Komunitas RW, Kelurahan, Kecamatan, dan Kota Tegal ditiadakan. Silakan bergabung melalui Komunitas RT di lingkungan Anda untuk terhubung otomatis ke seluruh tingkatan wilayah.",
      };
    }

    if (seedItem) {
      await supabase.from("komunitas").upsert(
        {
          id: dbKomunitasId,
          nama: seedItem.nama,
          nama_komunitas: seedItem.nama,
          jenis: seedItem.jenis,
          jenis_komunitas: seedItem.jenis,
          kecamatan: seedItem.kecamatan || "Kota Tegal",
          kelurahan: seedItem.kelurahan || "Semua Kelurahan",
          rt: seedItem.rt || null,
          rw: seedItem.rw || null,
          lokasi: seedItem.lokasi,
          deskripsi: seedItem.deskripsi,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    }

    // Cek apakah sudah terdaftar sebelumnya
    const { data: existingMember } = await supabase
      .from("anggota_komunitas")
      .select("id, status, peran, peran_diajukan")
      .eq("user_id", user.id)
      .eq("komunitas_id", dbKomunitasId)
      .maybeSingle();

    const isDirectPengunjung = targetPeranDiajukan.toLowerCase() === "pengunjung";
    const initialActiveRole = isDirectPengunjung ? "Pengunjung" : "Pengunjung";
    const appliedRole = isDirectPengunjung ? null : targetPeranDiajukan;

    if (existingMember) {
      if (
        existingMember.status === "approved" &&
        existingMember.peran.toLowerCase() === targetPeranDiajukan.toLowerCase() &&
        !existingMember.peran_diajukan
      ) {
        return {
          success: false,
          message: `Anda sudah menjadi anggota aktif sebagai ${formatPeranDisplay(existingMember.peran)}.`,
        };
      }

      if (existingMember.peran_diajukan && existingMember.peran_diajukan.toLowerCase() === targetPeranDiajukan.toLowerCase()) {
        return {
          success: false,
          message: `Permohonan bergabung Anda sebagai ${formatPeranDisplay(existingMember.peran_diajukan)} sedang menunggu persetujuan Admin/Pengurus.`,
        };
      }

      // Perbarui keanggotaan: Masuk langsung sebagai Pengunjung dan catat peran_diajukan untuk persetujuan Admin
      const { error: updateError } = await supabase
        .from("anggota_komunitas")
        .update({
          peran: existingMember.status === "approved" && existingMember.peran !== "Pengunjung" ? existingMember.peran : initialActiveRole,
          peran_diajukan: appliedRole,
          status: "approved",
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingMember.id);

      if (updateError) throw updateError;
    } else {
      // Buat pendaftaran baru: Langsung dapat masuk sebagai Pengunjung dengan peran_diajukan
      const { error: insertError } = await supabase
        .from("anggota_komunitas")
        .insert({
          user_id: user.id,
          komunitas_id: dbKomunitasId,
          peran: initialActiveRole,
          peran_diajukan: appliedRole,
          status: "approved",
          created_at: new Date().toISOString(),
        });

      if (insertError) throw insertError;
    }

    // CASCADE JOIN: Apabila bergabung di Komunitas Posyandu,
    // otomatis tergabung ke Komunitas Posyandu Berjenjang dan Komunitas Warga Kita (RT, RW, Kelurahan, Kecamatan, Kota).
    // Apabila bergabung di Satuan PAUD, otomatis tergabung di Komunitas Kelurahan, Kecamatan, dan Kota Tegal.
    const isPosyandu = seedItem?.jenis === "posyandu";
    const isPaud = seedItem?.jenis === "satuan_paud";

    if (isPosyandu) {
      try {
        await syncPosyanduMemberToWargaAndBerjenjang({
          userId: user.id,
          posyanduId: dbKomunitasId,
          role: appliedRole || initialActiveRole,
          client: supabase,
        });
      } catch (posSyncErr) {
        console.warn("Notice: syncPosyanduMemberToWargaAndBerjenjang in requestJoinKomunitas error:", posSyncErr);
      }
    } else if (isPaud) {
      let targetKecamatan = seedItem?.kecamatan;
      let targetKelurahan = seedItem?.kelurahan;

      if (!targetKecamatan || !targetKelurahan) {
        const { data: dbKomRow } = await supabase
          .from("komunitas")
          .select("kecamatan, kelurahan")
          .eq("id", dbKomunitasId)
          .maybeSingle();
        if (dbKomRow) {
          targetKecamatan = targetKecamatan || dbKomRow.kecamatan;
          targetKelurahan = targetKelurahan || dbKomRow.kelurahan;
        }
      }

      if ((!targetKecamatan || targetKecamatan === "Kota Tegal") && targetKelurahan) {
        const foundKec = findKecamatanByKelurahan(targetKelurahan);
        if (foundKec) targetKecamatan = foundKec;
      }

      if (targetKecamatan || targetKelurahan) {
        const wilayahHierarchy = getWargaHierarchyChain({
          kecamatan: targetKecamatan,
          kelurahan: targetKelurahan,
        });

        for (const item of wilayahHierarchy) {
          const itemDbId = toValidUUID(item.id);

          // 1. Pastikan komunitas wilayah tersedia di database
          await supabase.from("komunitas").upsert(
            {
              id: itemDbId,
              nama: item.nama,
              nama_komunitas: item.nama,
              jenis: "warga_kita",
              jenis_komunitas: "warga_kita",
              kecamatan: item.kecamatan || "Kota Tegal",
              kelurahan: item.kelurahan || "Semua Kelurahan",
              rt: item.rt || null,
              rw: item.rw || null,
              lokasi: item.lokasi,
              deskripsi: item.deskripsi,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );

          // 2. Cek keanggotaan pengguna di komunitas wilayah tersebut
          const { data: existingWilayahMember } = await supabase
            .from("anggota_komunitas")
            .select("id, status, peran")
            .eq("user_id", user.id)
            .eq("komunitas_id", itemDbId)
            .maybeSingle();

          if (!existingWilayahMember) {
            // Otomatis terdaftar dan disetujui (approved) sebagai Penduduk
            await supabase.from("anggota_komunitas").insert({
              user_id: user.id,
              komunitas_id: itemDbId,
              peran: "Penduduk",
              peran_diajukan: null,
              status: "approved",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
          } else if (existingWilayahMember.status !== "approved") {
            await supabase
              .from("anggota_komunitas")
              .update({
                status: "approved",
                updated_at: new Date().toISOString(),
              })
              .eq("id", existingWilayahMember.id);
          }

          revalidatePath(`/komunitas/${item.id}`);
          revalidatePath(`/komunitas/${itemDbId}`);
        }
      }
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath("/komunitas");
    revalidatePath("/profil");
    revalidatePath("/admin/approval");

    const cascadeWilayahNote = isPosyandu
      ? " Anda juga otomatis terhubung ke Komunitas Posyandu Berjenjang dan Komunitas Warga Kita sesuai cakupan wilayah."
      : isPaud
      ? " Anda juga otomatis terhubung ke Komunitas Kelurahan, Kecamatan, dan Kota Tegal sesuai wilayah."
      : "";

    if (isDirectPengunjung) {
      return {
        success: true,
        message: `Selamat bergabung di ${seedItem?.nama || "Komunitas"} sebagai Pengunjung!${cascadeWilayahNote}`,
      };
    }

    return {
      success: true,
      message: `Permohonan bergabung sebagai ${targetPeranDiajukan} berhasil dikirim! Anda langsung dapat mengakses komunitas sebagai Pengunjung sambil menunggu persetujuan Admin.${cascadeWilayahNote}`,
    };
  } catch (err: any) {
    console.error("Error requestJoinKomunitas:", err);
    return {
      success: false,
      message: err.message || "Gagal mengajukan permohonan keanggotaan.",
    };
  }
}

/**
 * Server Action: Mengajukan perubahan peran anggota di komunitas (misal dari Pengunjung ke Guru/Kepala Sekolah di PAUD, atau ke Kader/Nakes di Posyandu)
 * Pengajuan ini akan diverifikasi dan disetujui oleh Admin / Pengurus komunitas.
 */
export async function requestPerubahanPeran({
  komunitasId,
  peranBaru,
  catatan,
}: {
  komunitasId: string;
  peranBaru: string;
  catatan?: string;
}): Promise<{
  success: boolean;
  message: string;
  peranDiajukan?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk mengajukan perubahan peran.",
      };
    }

    if (!komunitasId || !peranBaru) {
      return {
        success: false,
        message: "Komunitas atau peran yang diajukan tidak valid.",
      };
    }

    const targetPeran = peranBaru.trim();
    const dbKomunitasId = toValidUUID(komunitasId);

    // Ambil data keanggotaan pengguna saat ini
    const { data: member, error: memberErr } = await supabase
      .from("anggota_komunitas")
      .select("id, status, peran, peran_diajukan")
      .eq("user_id", user.id)
      .eq("komunitas_id", dbKomunitasId)
      .maybeSingle();

    if (memberErr) {
      throw memberErr;
    }

    if (isRoleAdmin(targetPeran)) {
      // Cek apakah komunitas sudah memiliki admin aktif
      const { data: existingAdmins } = await supabase
        .from("anggota_komunitas")
        .select("id, user_id, peran")
        .eq("komunitas_id", dbKomunitasId)
        .eq("status", "approved");

      const activeAdmin = (existingAdmins || []).find((m) => isRoleAdmin(m.peran));
      if (activeAdmin && activeAdmin.user_id !== user.id) {
        return {
          success: false,
          message: "Komunitas ini sudah memiliki Admin aktif. Pengajuan diri sebagai Admin tidak dapat diproses.",
        };
      }
    }

    if (member) {
      if (
        member.status === "approved" &&
        member.peran.toLowerCase() === targetPeran.toLowerCase() &&
        !member.peran_diajukan
      ) {
        return {
          success: false,
          message: `Anda saat ini sudah aktif memiliki peran sebagai ${formatPeranDisplay(member.peran)}.`,
        };
      }

      if (
        member.peran_diajukan &&
        member.peran_diajukan.toLowerCase() === targetPeran.toLowerCase()
      ) {
        return {
          success: false,
          message: `Pengajuan peran ${formatPeranDisplay(targetPeran)} Anda sudah terkirim dan sedang menunggu persetujuan Admin/Pengurus.`,
        };
      }

      const { error: updateErr } = await supabase
        .from("anggota_komunitas")
        .update({
          peran_diajukan: targetPeran,
          updated_at: new Date().toISOString(),
        })
        .eq("id", member.id);

      if (updateErr) throw updateErr;
    } else {
      // Pastikan komunitas ada di tabel public.komunitas
      try {
        const seedItem = findOrGenerateKomunitasSeed(komunitasId) || findOrGenerateKomunitasSeed(dbKomunitasId);
        if (seedItem) {
          const clientToUse = createAdminClient() || supabase;
          await clientToUse.from("komunitas").upsert(
            {
              id: dbKomunitasId,
              nama: seedItem.nama,
              nama_komunitas: seedItem.nama,
              jenis: seedItem.jenis,
              jenis_komunitas: seedItem.jenis,
              kecamatan: seedItem.kecamatan || "Kota Tegal",
              kelurahan: seedItem.kelurahan || "Semua Kelurahan",
              rt: seedItem.rt || null,
              rw: seedItem.rw || null,
              lokasi: seedItem.lokasi,
              deskripsi: seedItem.deskripsi,
              kontak: seedItem.kontak || null,
              jadwal: seedItem.jadwal || null,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          );
        }
      } catch (e) {
        console.warn("Ensure komunitas in requestPerubahanPeran error:", e);
      }

      // Jika belum terdaftar, buat keanggotaan sebagai Pengunjung dengan peran_diajukan
      const { error: insertErr } = await supabase
        .from("anggota_komunitas")
        .insert({
          user_id: user.id,
          komunitas_id: dbKomunitasId,
          peran: "Pengunjung",
          peran_diajukan: targetPeran,
          status: "approved",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

      if (insertErr) throw insertErr;
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath(`/komunitas/${komunitasId}/anggota`);
    revalidatePath("/komunitas");
    revalidatePath("/profil");
    revalidatePath("/admin/approval");

    return {
      success: true,
      message: `Permohonan perubahan peran menjadi ${formatPeranDisplay(targetPeran)} berhasil dikirim ke Admin/Pengurus komunitas!`,
      peranDiajukan: targetPeran,
    };
  } catch (err: any) {
    console.error("Error requestPerubahanPeran:", err);
    return {
      success: false,
      message: err.message || "Gagal mengajukan perubahan peran.",
    };
  }
}

/**
 * Server Action: Membatalkan permohonan perubahan peran yang masih tertunda
 */
export async function cancelPerubahanPeran({
  komunitasId,
}: {
  komunitasId: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu.",
      };
    }

    const dbKomunitasId = toValidUUID(komunitasId);

    const { error: updateErr } = await supabase
      .from("anggota_komunitas")
      .update({
        peran_diajukan: null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .eq("komunitas_id", dbKomunitasId);

    if (updateErr) throw updateErr;

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath(`/komunitas/${komunitasId}/anggota`);
    revalidatePath("/komunitas");
    revalidatePath("/profil");

    return {
      success: true,
      message: "Permohonan perubahan peran telah berhasil dibatalkan.",
    };
  } catch (err: any) {
    console.error("Error cancelPerubahanPeran:", err);
    return {
      success: false,
      message: err.message || "Gagal membatalkan permohonan peran.",
    };
  }
}

export interface JoinKomunitasWargaParams {
  komunitasId: string;
  nama?: string | null;
  kecamatan?: string | null;
  kelurahan?: string | null;
  rw?: string | null;
  rt?: string | null;
  lokasi?: string | null;
  deskripsi?: string | null;
  berdomisili: boolean;
  kkTerdaftar: boolean;
  peran?: string | null;
}

/**
 * Server Action: Bergabung ke Komunitas Warga dengan Survey Domisili & KK
 * Ketentuan Penentuan Peran:
 * - KK: Kota Tegal & Domisili: Kota Tegal -> "Penduduk" (Akses Penuh Profil Data)
 * - KK: Kota Tegal & Domisili: Luar Kota Tegal -> "Penduduk Domisili Di Luar" (Akses Penuh Profil Data)
 * - KK: Luar Kota Tegal & Domisili: Kota Tegal -> "Pendatang" (Hanya Grafik & Chart)
 * - KK: Luar Kota Tegal & Domisili: Luar Kota Tegal -> "Pengunjung" (Hanya Grafik & Chart)
 * - CASCADE JOIN: Bergabung di 1 RT otomatis terhubung di tingkat RW, Kelurahan, & Kecamatan di seluruh jenjang!
 */
export async function joinKomunitasWargaWithSurvey({
  komunitasId,
  nama,
  kecamatan,
  kelurahan,
  rw,
  rt,
  lokasi,
  deskripsi,
  berdomisili,
  kkTerdaftar,
  peran,
}: JoinKomunitasWargaParams): Promise<{
  success: boolean;
  message: string;
  membership?: any;
  peranDiajukan?: string | null;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk bergabung ke komunitas.",
      };
    }

    const seedItem = findOrGenerateKomunitasSeed(komunitasId);
    const finalNama = nama || seedItem?.nama || "Komunitas Warga";
    const finalKecamatan = kecamatan || seedItem?.kecamatan || null;
    const finalKelurahan = kelurahan || seedItem?.kelurahan || null;
    const finalRw = rw || seedItem?.rw || null;
    const finalRt = rt || seedItem?.rt || null;

    // KETENTUAN: Fungsi gabung komunitas warga HANYA ADA di Komunitas RT.
    // Jika tidak ada RT (misalnya mencoba bergabung langsung ke RW, Kelurahan, Kecamatan, atau Kota Tegal), tolak!
    if (!finalRt || finalRt.trim() === "" || finalRt === "semua") {
      return {
        success: false,
        message:
          "Fungsi gabung langsung pada Komunitas RW, Kelurahan, Kecamatan, dan Kota Tegal ditiadakan. Silakan bergabung melalui Komunitas RT di lingkungan Anda untuk terhubung otomatis ke seluruh tingkatan wilayah (RW, Kelurahan, Kecamatan, dan Kota Tegal).",
      };
    }

    // 1. Identifikasi Peran dari Survey Alamat KK & Domisili:
    let identifiedRole = "Pengunjung";
    if (berdomisili && kkTerdaftar) {
      identifiedRole = "Penduduk";
    } else if (!berdomisili && kkTerdaftar) {
      identifiedRole = "Penduduk Berdomisili Luar Kota";
    } else if (berdomisili && !kkTerdaftar) {
      identifiedRole = "Pendatang";
    } else {
      identifiedRole = "Pengunjung";
    }

    if (peran && peran.trim()) {
      const cleanPeran = peran.trim();
      // TIDAK ADA PROSES OTOMATISASI ADMIN: Peran Admin/Pengurus tidak dapat ditetapkan otomatis saat onboarding/survey
      if (!isRoleAdmin(cleanPeran)) {
        identifiedRole = cleanPeran;
      }
    }

    const activePeran = identifiedRole;
    const peranDiajukan = null;

    // 2. Ambil Rantai Hierarki Komunitas (Kecamatan, Kelurahan, RW, RT)
    const hierarchyChain = getWargaHierarchyChain({
      kecamatan: finalKecamatan,
      kelurahan: finalKelurahan,
      rw: finalRw,
      rt: finalRt,
    });

    // Fallback jika hierarchyChain kosong
    if (hierarchyChain.length === 0) {
      const dbKomId = toValidUUID(komunitasId);
      const finalLokasi =
        lokasi ||
        seedItem?.lokasi ||
        [finalKelurahan, finalKecamatan, "Kota Tegal"].filter(Boolean).join(", ") ||
        "Kota Tegal";
      const finalDeskripsi =
        deskripsi ||
        seedItem?.deskripsi ||
        `Komunitas warga ${finalNama}.`;

      await supabase.from("komunitas").upsert(
        {
          id: dbKomId,
          nama: finalNama,
          nama_komunitas: finalNama,
          jenis: "warga_kita",
          jenis_komunitas: "warga_kita",
          kecamatan: finalKecamatan || "Kota Tegal",
          kelurahan: finalKelurahan || "Semua Kelurahan",
          rt: finalRt,
          rw: finalRw,
          lokasi: finalLokasi,
          deskripsi: finalDeskripsi,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      const { data: memberData } = await supabase
        .from("anggota_komunitas")
        .upsert(
          {
            user_id: user.id,
            komunitas_id: dbKomId,
            peran: activePeran,
            peran_diajukan: peranDiajukan,
            status: "approved",
            berdomisili: berdomisili,
            kk_terdaftar: kkTerdaftar,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,komunitas_id" }
        )
        .select("id, user_id, komunitas_id, peran, peran_diajukan, status, berdomisili, kk_terdaftar, created_at, updated_at")
        .maybeSingle();

      revalidatePath(`/komunitas/${komunitasId}`);
      revalidatePath("/komunitas");
      revalidatePath("/profil");

      return {
        success: true,
        message: `Selamat bergabung di Komunitas Warga sebagai ${activePeran}!`,
        membership: memberData,
        peranDiajukan,
      };
    }

    // 3. Upsert seluruh komunitas dalam rantai dan daftarkan keanggotaan pengguna
    let targetMembership: any = null;

    for (const item of hierarchyChain) {
      const dbItemKomId = toValidUUID(item.id);

      // Upsert komunitas record
      await supabase.from("komunitas").upsert(
        {
          id: dbItemKomId,
          nama: item.nama,
          nama_komunitas: item.nama,
          jenis: "warga_kita",
          jenis_komunitas: "warga_kita",
          kecamatan: item.kecamatan || "Kota Tegal",
          kelurahan: item.kelurahan || "Semua Kelurahan",
          rt: item.rt || null,
          rw: item.rw || null,
          lokasi: item.lokasi,
          deskripsi: item.deskripsi,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      const isTargetCommunity =
        item.id === komunitasId ||
        dbItemKomId === toValidUUID(komunitasId) ||
        (!targetMembership && item.rt === finalRt);

      // Cek apakah user sudah memiliki peran admin aktif di komunitas ini agar tidak tertimpa
      const { data: existingItemMember } = await supabase
        .from("anggota_komunitas")
        .select("peran")
        .eq("user_id", user.id)
        .eq("komunitas_id", dbItemKomId)
        .maybeSingle();

      const itemRole =
        existingItemMember && isRoleAdmin(existingItemMember.peran)
          ? existingItemMember.peran
          : activePeran;

      // Upsert anggota_komunitas record
      const { data: mData } = await supabase
        .from("anggota_komunitas")
        .upsert(
          {
            user_id: user.id,
            komunitas_id: dbItemKomId,
            peran: itemRole,
            peran_diajukan: null,
            status: "approved",
            berdomisili: berdomisili,
            kk_terdaftar: kkTerdaftar,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,komunitas_id" }
        )
        .select("id, user_id, komunitas_id, peran, peran_diajukan, status, berdomisili, kk_terdaftar, created_at, updated_at")
        .maybeSingle();

      if (isTargetCommunity) {
        targetMembership = mData;
      }
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${toValidUUID(komunitasId)}`);
    revalidatePath("/komunitas");
    revalidatePath("/profil");

    const message =
      hierarchyChain.length > 1
        ? `Selamat bergabung sebagai ${activePeran}! Anda otomatis terhubung di seluruh tingkatan komunitas wilayah (RT, RW, Kelurahan, Kecamatan, dan Kota Tegal).`
        : `Selamat bergabung di Komunitas Warga sebagai ${activePeran}!`;

    return {
      success: true,
      message,
      membership: targetMembership,
      peranDiajukan,
    };
  } catch (err: any) {
    console.error("Error joinKomunitasWargaWithSurvey:", err);
    return {
      success: false,
      message: err.message || "Gagal bergabung ke komunitas warga.",
    };
  }
}

/**
 * Server Action: Mengajukan diri sebagai Admin / Pengurus Komunitas (jika belum ada admin)
 * Aturan Ketat:
 * 1. Pengguna WAJIB sudah bergabung dan berstatus 'approved' sebagai anggota komunitas yang bersangkutan.
 * 2. Tidak ada proses otomatisasi untuk menjadi Admin. Permohonan hanya mengisi 'peran_diajukan' dan menunggu persetujuan manual.
 * 3. Untuk Komunitas Warga Kita: Hanya anggota berstatus 'Penduduk' (KK & Domisili Kota Tegal) yang berhak mengajukan diri.
 * 4. Setiap pengguna hanya boleh mengajukan permohonan menjadi Admin untuk satu komunitas saja.
 */
export async function applyForAdminKomunitas({
  komunitasId,
  catatan,
  nomorHp,
}: {
  komunitasId: string;
  catatan?: string;
  nomorHp?: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk mengajukan permohonan admin.",
      };
    }

    const dbKomunitasId = toValidUUID(komunitasId);

    // Update nomor HP profil jika disertakan
    if (nomorHp && nomorHp.trim()) {
      await supabase
        .from("profiles")
        .update({
          nomor_hp: nomorHp.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", user.id);
    }

    // Pastikan record komunitas ada di database
    const { data: targetKom } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi")
      .eq("id", dbKomunitasId)
      .maybeSingle();

    const seed = targetKom || findOrGenerateKomunitasSeed(komunitasId);
    if (!targetKom && seed) {
      await supabase.from("komunitas").upsert(
        {
          id: dbKomunitasId,
          nama: seed.nama,
          nama_komunitas: seed.nama,
          jenis: seed.jenis || "warga_kita",
          jenis_komunitas: seed.jenis || "warga_kita",
          kecamatan: seed.kecamatan || "Kota Tegal",
          kelurahan: seed.kelurahan || "Semua Kelurahan",
          rt: seed.rt || null,
          rw: seed.rw || null,
          lokasi: seed.lokasi,
          deskripsi: seed.deskripsi,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    }

    // 1. SYARAT WAJIB 1: Pengguna HARUS SUDAH BERGABUNG dan berstatus 'approved' di komunitas ini
    const { data: existingMember } = await supabase
      .from("anggota_komunitas")
      .select("id, peran, status, peran_diajukan, berdomisili, kk_terdaftar")
      .eq("user_id", user.id)
      .eq("komunitas_id", dbKomunitasId)
      .maybeSingle();

    if (!existingMember || existingMember.status !== "approved") {
      return {
        success: false,
        message:
          "Akses ditolak: Anda harus bergabung dan disetujui sebagai anggota aktif komunitas ini terlebih dahulu sebelum dapat mengajukan diri sebagai Admin/Pengurus.",
      };
    }

    // Jika pengguna sudah menjadi Admin aktif di komunitas ini
    if (isRoleAdmin(existingMember.peran)) {
      return {
        success: false,
        message: `Anda sudah berstatus sebagai ${formatPeranDisplay(existingMember.peran)} di komunitas ini.`,
      };
    }

    // Jika permohonan admin sedang dalam status pending
    if (
      existingMember.peran_diajukan &&
      isRoleAdmin(existingMember.peran_diajukan)
    ) {
      return {
        success: false,
        message: `Permohonan Anda sebagai ${formatPeranDisplay(existingMember.peran_diajukan)} sedang menunggu persetujuan Super Admin / Admin hierarki tingkat atas.`,
      };
    }

    // 2. SYARAT WAJIB 2: Untuk Komunitas Warga Kita, hanya anggota berstatus 'Penduduk' yang berhak mengajukan diri
    if (seed?.jenis === "warga_kita") {
      const isUserPenduduk =
        existingMember.peran?.toLowerCase() === "penduduk" ||
        (existingMember.berdomisili === true && existingMember.kk_terdaftar === true);

      if (!isUserPenduduk) {
        return {
          success: false,
          message:
            "Hanya anggota aktif dengan status Penduduk (KK & Domisili di Kota Tegal) yang berhak mengajukan permohonan sebagai Admin/Pengurus.",
        };
      }
    }

    // 3. Cek apakah komunitas tujuan sudah memiliki Admin aktif (Satu Komunitas Satu Admin)
    let candidateKomIds = [dbKomunitasId];
    if (seed) {
      const { data: siblingKoms } = await supabase
        .from("komunitas")
        .select("id, kecamatan, kelurahan, rw, rt")
        .eq("jenis", seed.jenis || "warga_kita");

      const normalizeStr = (str?: string | null) =>
        (str || "").toLowerCase().replace(/^kecamatan\s+/i, "").replace(/^kelurahan\s+/i, "").trim();

      const matchedSiblingIds = (siblingKoms || [])
        .filter((k) => {
          const kKec = normalizeStr(k.kecamatan);
          const kKel = normalizeStr(k.kelurahan);
          const kRw = (k.rw || "").replace(/\D/g, "");
          const kRt = (k.rt || "").replace(/\D/g, "");

          const targetKec = normalizeStr(seed.kecamatan);
          const targetKel = normalizeStr(seed.kelurahan);
          const targetRw = (seed.rw || "").replace(/\D/g, "");
          const targetRt = (seed.rt || "").replace(/\D/g, "");

          if (seed.rt) {
            return kKec === targetKec && kKel === targetKel && kRw === targetRw && kRt === targetRt;
          }
          if (seed.rw) {
            return kKec === targetKec && kKel === targetKel && kRw === targetRw && (!kRt || kRt === "00" || kRt === "");
          }
          if (seed.kelurahan && seed.kelurahan !== "Semua Kelurahan") {
            return kKec === targetKec && kKel === targetKel && (!kRw || kRw === "00" || kRw === "") && (!kRt || kRt === "00" || kRt === "");
          }
          return kKec === targetKec && (!kKel || kKel === "semua kelurahan" || kKel === "") && (!kRw || kRw === "00" || kRw === "") && (!kRt || kRt === "00" || kRt === "");
        })
        .map((k) => k.id);

      candidateKomIds = [...new Set([dbKomunitasId, ...matchedSiblingIds])];
    }

    const { data: existingAdmins } = await supabase
      .from("anggota_komunitas")
      .select("id, peran, status, user_id")
      .in("komunitas_id", candidateKomIds)
      .eq("status", "approved");

    const activeAdmin = (existingAdmins || []).find((m) => isRoleAdmin(m.peran));

    if (activeAdmin && activeAdmin.user_id !== user.id) {
      let adminName = "Pengurus terdaftar";
      if (activeAdmin.user_id) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("nama_lengkap")
          .eq("id", activeAdmin.user_id)
          .maybeSingle();
        if (prof?.nama_lengkap) {
          adminName = prof.nama_lengkap;
        }
      }
      return {
        success: false,
        message: `Komunitas ini sudah memiliki Admin aktif (${adminName}). Satu komunitas hanya boleh memiliki satu Admin.`,
      };
    }

    // 4. ATURAN 1 KOMUNITAS: Bersihkan permohonan admin di komunitas warga_kita lainnya untuk user ini
    try {
      const { data: userOtherAdminApps } = await supabase
        .from("anggota_komunitas")
        .select("id, komunitas_id")
        .eq("user_id", user.id)
        .eq("peran_diajukan", "Pengurus");

      const otherIds = (userOtherAdminApps || [])
        .filter((m) => m.komunitas_id !== dbKomunitasId)
        .map((m) => m.id);

      if (otherIds.length > 0) {
        await supabase
          .from("anggota_komunitas")
          .update({ peran_diajukan: null, updated_at: new Date().toISOString() })
          .in("id", otherIds);
      }
    } catch (cleanErr) {
      console.warn("Notice resetting other admin applications:", cleanErr);
    }

    // 5. TIDAK ADA PROSES OTOMATISASI:
    // Kolom 'peran' pengguna TETAP peran anggota yang berlaku (TIDAK BERUBAH MENJADI ADMIN OTOMATIS).
    // Hanya mengisi kolom 'peran_diajukan' dan menunggu verifikasi serta persetujuan manual Super Admin / Admin Hierarki.
    const targetAdminRole =
      seed?.jenis === "warga_kita"
        ? "Pengurus"
        : seed?.jenis === "posyandu"
          ? "Kader"
          : "Admin";

    const { error: updateErr } = await supabase
      .from("anggota_komunitas")
      .update({
        peran_diajukan: targetAdminRole,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingMember.id);

    if (updateErr) throw updateErr;

    // Hitung pesan hierarkis sesuai tingkat komunitas
    let approverMessage =
      "Permohonan Admin telah dikirim dan menunggu persetujuan Super Admin.";
    if (seed) {
      const { targetApproverTitle, tierLevel } = computeTierAndApprover(
        seed,
        targetAdminRole,
        existingMember.peran
      );
      approverMessage = `Permohonan Anda sebagai Admin ${tierLevel} telah dikirim dan menunggu verifikasi ${targetApproverTitle} (tidak ada proses otomatisasi).`;
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath("/profil");
    revalidatePath("/admin/approval");

    return {
      success: true,
      message: approverMessage,
    };
  } catch (err: any) {
    console.error("Error applyForAdminKomunitas:", err);
    return {
      success: false,
      message: err.message || "Gagal mengajukan permohonan sebagai admin.",
    };
  }
}

/**
 * Server Action: Menyetujui pendaftaran / pengajuan peran anggota oleh Pengurus / Kader Komunitas
 */
export async function approveMembership(membershipId: string): Promise<{
  success: boolean;
  message: string;
}> {
  return approveMemberRole(membershipId);
}

/**
 * Server Action: Menolak pendaftaran anggota oleh Pengurus / Kader Komunitas
 */
export async function rejectMembership(membershipId: string): Promise<{
  success: boolean;
  message: string;
}> {
  return rejectMemberRole(membershipId);
}

// Aliases for compatibility
export const approveAnggotaByAdmin = approveMembership;
export const rejectAnggotaByAdmin = rejectMembership;

/**
 * Server Action: Pengguna keluar atau tidak bergabung lagi di komunitas (Leave Community)
 */
export async function leaveKomunitas({
  komunitasId,
}: {
  komunitasId: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk keluar dari komunitas.",
      };
    }

    const dbKomunitasId = toValidUUID(komunitasId);

    // Ambil data komunitas untuk cek apakah warga_kita (hierarki cascade)
    const { data: kom } = await supabase
      .from("komunitas")
      .select("id, jenis, kecamatan, kelurahan, rw, rt")
      .eq("id", dbKomunitasId)
      .maybeSingle();

    const seed = kom || findOrGenerateKomunitasSeed(komunitasId);

    // Hapus keanggotaan
    const { error: delErr } = await supabase
      .from("anggota_komunitas")
      .delete()
      .eq("user_id", user.id)
      .eq("komunitas_id", dbKomunitasId);

    if (delErr) {
      throw delErr;
    }

    // Jika jenis warga_kita dan pengguna keluar dari hierarki wilayah RT, hapus juga keterhubungan di RW/Kel/Kecamatan
    if (seed?.jenis === "warga_kita" && seed.rt) {
      const hierarchyChain = getWargaHierarchyChain({
        kecamatan: seed.kecamatan,
        kelurahan: seed.kelurahan,
        rw: seed.rw,
        rt: seed.rt,
      });

      const chainIds = hierarchyChain.map((h) => toValidUUID(h.id));
      if (chainIds.length > 0) {
        await supabase
          .from("anggota_komunitas")
          .delete()
          .eq("user_id", user.id)
          .in("komunitas_id", chainIds);
      }
    }

    // Ketentuan: Ketika pengguna pernah bergabung namun keluar dan tidak tergabung di komunitas manapun lagi,
    // tetapkan status perannya menjadi 'Pengunjung' di Komunitas Warga Kota Tegal.
    const kotaTegalId = toValidUUID("kom-warga-kota-tegal");
    const { data: remainingMemberships } = await supabase
      .from("anggota_komunitas")
      .select("id, komunitas_id, peran, status")
      .eq("user_id", user.id)
      .eq("status", "approved")
      .neq("komunitas_id", kotaTegalId);

    const activeRemaining = (remainingMemberships || []).filter(
      (m) =>
        m.peran?.toLowerCase() !== "pengunjung"
    );

    if (activeRemaining.length === 0) {
      await supabase.from("anggota_komunitas").upsert(
        {
          user_id: user.id,
          komunitas_id: kotaTegalId,
          peran: "Pengunjung",
          status: "approved",
          peran_diajukan: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,komunitas_id" }
      );
    }

    revalidatePath("/komunitas");
    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath("/profil");

    return {
      success: true,
      message: "Anda telah berhasil keluar dari komunitas ini.",
    };
  } catch (err: any) {
    console.error("Error leaveKomunitas:", err);
    return {
      success: false,
      message: err.message || "Gagal keluar dari komunitas.",
    };
  }
}

/**
 * Server Action: Pengguna berhenti menjadi Admin / Pengurus komunitas atau membatalkan permohonan admin
 */
export async function resignAdminKomunitas({
  komunitasId,
}: {
  komunitasId: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu.",
      };
    }

    const dbKomunitasId = toValidUUID(komunitasId);

    // Ambil data keanggotaan pengguna
    const { data: myMember } = await supabase
      .from("anggota_komunitas")
      .select("id, peran, peran_diajukan, status, berdomisili, kk_terdaftar")
      .eq("user_id", user.id)
      .eq("komunitas_id", dbKomunitasId)
      .maybeSingle();

    if (!myMember) {
      return {
        success: false,
        message: "Anda belum terdaftar sebagai anggota pada komunitas ini.",
      };
    }

    // Ambil info komunitas
    const { data: targetKom } = await supabase
      .from("komunitas")
      .select("id, jenis")
      .eq("id", dbKomunitasId)
      .maybeSingle();

    const seed = targetKom || findOrGenerateKomunitasSeed(komunitasId);

    // Tentukan peran anggota biasa fallback
    let fallbackRole = "Pengunjung";
    if (seed?.jenis === "warga_kita") {
      fallbackRole =
        myMember.berdomisili && myMember.kk_terdaftar
          ? "Penduduk"
          : myMember.kk_terdaftar
            ? "Penduduk Berdomisili Luar Kota"
            : myMember.berdomisili
              ? "Pendatang"
              : "Pengunjung";
    } else if (seed?.jenis === "posyandu") {
      fallbackRole = "Pengunjung";
    } else {
      fallbackRole = "Pengunjung";
    }

    // Jika pengguna adalah Admin aktif: turunkan ke fallbackRole dan peran_diajukan = null
    // Jika pengguna sedang pending pengajuan admin: bersihkan peran_diajukan = null
    const { error: updateErr } = await supabase
      .from("anggota_komunitas")
      .update({
        peran: isRoleAdmin(myMember.peran) ? fallbackRole : myMember.peran,
        peran_diajukan: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", myMember.id);

    if (updateErr) throw updateErr;

    revalidatePath("/komunitas");
    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath("/profil");
    revalidatePath("/admin/approval");

    const msg = isRoleAdmin(myMember.peran)
      ? `Anda telah berhenti dari jabatan Admin dan kembali menjadi ${formatPeranDisplay(fallbackRole)}.`
      : "Permohonan pengajuan Admin berhasil dibatalkan.";

    return {
      success: true,
      message: msg,
    };
  } catch (err: any) {
    console.error("Error resignAdminKomunitas:", err);
    return {
      success: false,
      message: err.message || "Gagal memproses permohonan berhenti menjadi admin.",
    };
  }
}

/**
 * Server Action: Admin/Pengurus atau Super Admin menghentikan keanggotaan atau mengeluarkan pengguna dari komunitas
 */
export async function kickMemberByAdmin({
  membershipId,
  komunitasId,
}: {
  membershipId: string;
  komunitasId: string;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan login terlebih dahulu.",
      };
    }

    const dbKomunitasId = toValidUUID(komunitasId);

    // Cek profil pemanggil apakah Super Admin atau Admin Pusat
    const { data: myProfile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const userCtx = {
      ...myProfile,
      id: user.id,
      email: myProfile?.email || user.email,
      nama_lengkap: myProfile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    };
    const isSuperAdmin = checkIsSuperAdmin(userCtx);
    const isAdminPusat = !isSuperAdmin && checkIsAdminPusat(userCtx);

    // Cek keanggotaan pemanggil apakah Admin di komunitas ini
    let hasAdminAuth = isSuperAdmin || isAdminPusat;
    if (!hasAdminAuth) {
      const { data: myMembership } = await supabase
        .from("anggota_komunitas")
        .select("peran, status")
        .eq("user_id", user.id)
        .eq("komunitas_id", dbKomunitasId)
        .eq("status", "approved")
        .maybeSingle();

      if (myMembership && isRoleAdmin(myMembership.peran)) {
        hasAdminAuth = true;
      }
    }

    if (!hasAdminAuth) {
      return {
        success: false,
        message:
          "Akses ditolak: Hanya Admin/Pengurus atau Super Admin yang berhak mengeluarkan anggota dari komunitas.",
      };
    }

    // Ambil data anggota target yang akan dikeluarkan
    const { data: targetMember } = await supabase
      .from("anggota_komunitas")
      .select("id, user_id, komunitas_id, peran, profile:user_id(nama_lengkap, is_super_admin)")
      .eq("id", membershipId)
      .maybeSingle();

    if (!targetMember) {
      return {
        success: false,
        message: "Data anggota tidak ditemukan.",
      };
    }

    const memberProf: any =
      (targetMember as any).profile || (targetMember as any).profiles;

    // Cegah mengeluarkan akun Super Admin
    if (memberProf?.is_super_admin === true) {
      return {
        success: false,
        message: "Tidak dapat mengeluarkan akun Super Admin.",
      };
    }

    const targetName = memberProf?.nama_lengkap || "Pengguna";

    // Hapus data keanggotaan target
    const adminClient = createAdminClient();
    const writeClient = adminClient || supabase;

    const { error: delErr } = await writeClient
      .from("anggota_komunitas")
      .delete()
      .eq("id", membershipId);

    if (delErr) {
      // Fallback: update status ke rejected jika RLS batasi delete
      await writeClient
        .from("anggota_komunitas")
        .update({ status: "rejected", updated_at: new Date().toISOString() })
        .eq("id", membershipId);
    }

    revalidatePath("/komunitas");
    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath(`/komunitas/${komunitasId}/anggota`);
    revalidatePath(`/komunitas/${dbKomunitasId}/anggota`);
    revalidatePath("/admin/approval");

    return {
      success: true,
      message: `Keanggotaan ${targetName} telah berhasil dihentikan / dikeluarkan dari komunitas.`,
    };
  } catch (err: any) {
    console.error("Error kickMemberByAdmin:", err);
    return {
      success: false,
      message: err.message || "Gagal mengeluarkan anggota dari komunitas.",
    };
  }
}

/**
 * Server Action: Memperbarui peran anggota komunitas
 */
export async function updateMemberRole(
  membershipId: string,
  roleBaru: string
): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Akses ditolak: Silakan login terlebih dahulu.",
      };
    }

    const dbRole = normalizeRoleForDb(roleBaru);

    const { data: targetMember } = await supabase
      .from("anggota_komunitas")
      .select("id, komunitas_id")
      .eq("id", membershipId)
      .single();

    if (!targetMember) {
      return {
        success: false,
        message: "Anggota tidak ditemukan.",
      };
    }

    const { error: updateError } = await supabase
      .from("anggota_komunitas")
      .update({
        peran: dbRole,
        updated_at: new Date().toISOString(),
      })
      .eq("id", membershipId);

    if (updateError) {
      return {
        success: false,
        message: "Gagal memperbarui peran: " + updateError.message,
      };
    }

    revalidatePath(`/komunitas/${targetMember.komunitas_id}/anggota`);

    return {
      success: true,
      message: `Peran anggota berhasil diperbarui menjadi ${formatPeranDisplay(dbRole)}.`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Gagal memperbarui peran anggota.",
    };
  }
}

/**
 * Server Action: Menyemai seluruh data 209 Posyandu resmi Kota Tegal ke tabel `komunitas` di Supabase
 */
export async function seedPosyanduToSupabase(): Promise<{
  success: boolean;
  insertedCount: number;
  message: string;
}> {
  try {
    const supabase = await createClient();

    const items = RAW_POSYANDU_TEGAL.map((p) => {
      const coreName = extractCorePosyanduName(p.nama);
      const cleanNama = `Posyandu ${coreName}`;
      const cleanDeskripsi = (
        p.deskripsi ||
        `Layanan terpadu Posyandu ${coreName} ${p.kelurahan}: layanan kesehatan balita, imunisasi, dan PMT balita serta ibu hamil.`
      ).replace(/Posyandu\s+Posyandu/gi, "Posyandu");

      return {
        id: toValidUUID(
          `kom-posyandu-${p.kecamatan.toLowerCase().replace(/\s+/g, "-")}-${p.kelurahan.toLowerCase().replace(/\s+/g, "-")}-${coreName.toLowerCase().replace(/\s+/g, "-")}`
        ),
        nama: cleanNama,
        nama_komunitas: cleanNama,
        jenis: "posyandu",
        jenis_komunitas: "posyandu",
        kecamatan: p.kecamatan,
        kelurahan: p.kelurahan,
        lokasi:
          p.lokasi ||
          `Balai Posyandu / RW ${p.rw || "01"}, ${p.kelurahan}, ${p.kecamatan}, Kota Tegal`,
        deskripsi: cleanDeskripsi,
        kontak: p.kontak || "0813-2233-4455",
        jadwal: p.jadwal || `Setiap Hari Rabu Minggu ke-2 Pukul 08.30 - 11.30 WIB`,
        rt: p.rt || null,
        rw: p.rw || null,
      };
    });

    const chunkSize = 50;
    let totalInserted = 0;

    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const { error } = await supabase
        .from("komunitas")
        .upsert(chunk, { onConflict: "id" });

      if (error) {
        throw error;
      }
      totalInserted += chunk.length;
    }

    return {
      success: true,
      insertedCount: totalInserted,
      message: `Berhasil meng-upsert ${totalInserted} Posyandu se-Kota Tegal ke database Supabase.`,
    };
  } catch (err: any) {
    console.error("Error seedPosyanduToSupabase:", err);
    return {
      success: false,
      insertedCount: 0,
      message: err.message || "Gagal menyemai data Posyandu ke Supabase.",
    };
  }
}

/**
 * Server Action: Trigger Penyemaian Data Posyandu
 */
export async function seedAllPosyanduTegalAction(): Promise<{
  success: boolean;
  insertedCount: number;
  message: string;
}> {
  const res = await seedPosyanduToSupabase();
  revalidatePath("/komunitas");
  return res;
}

/**
 * Server Action: Memeriksa dan menghapus data posyandu duplikat di setiap kelurahan pada database Supabase.
 * Menjaga 1 entri utama dan menghapus entri duplikat dengan nama & kelurahan yang sama.
 */
export async function cleanupDuplicatePosyanduAction(): Promise<{
  success: boolean;
  deletedCount: number;
  message: string;
}> {
  try {
    const supabase = await createClient();

    // 1. Ambil seluruh data posyandu dari tabel komunitas
    const { data: allPosyandu, error: fetchErr } = await supabase
      .from("komunitas")
      .select("id, nama, nama_komunitas, jenis, jenis_komunitas, kecamatan, kelurahan, lokasi, deskripsi, rw, rt, created_at")
      .or("jenis.eq.posyandu,jenis_komunitas.eq.posyandu")
      .order("created_at", { ascending: false });

    if (fetchErr) {
      throw fetchErr;
    }

    if (!allPosyandu || allPosyandu.length === 0) {
      return {
        success: true,
        deletedCount: 0,
        message: "Tidak ada data posyandu di database.",
      };
    }

    // 2. Kelompokkan berdasarkan Kelurahan & Nama Inti Posyandu
    const grouped = new Map<string, any[]>();
    for (const p of allPosyandu) {
      const rawName = p.nama || p.nama_komunitas || "";
      const coreName = extractCorePosyanduName(rawName).toLowerCase().replace(/\s+/g, " ");
      const normKel = (p.kelurahan || "").trim().toLowerCase();
      const key = `${normKel}::${coreName}`;
      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key)!.push(p);
    }

    // 3. Cari entri duplikat dan pilih entri dengan data paling lengkap sebagai master
    const duplicateIdsToDelete: string[] = [];
    for (const [key, items] of grouped.entries()) {
      if (items.length > 1) {
        items.sort((a, b) => {
          const scoreA = (a.lokasi ? 2 : 0) + (a.deskripsi ? 2 : 0) + (a.rw ? 1 : 0);
          const scoreB = (b.lokasi ? 2 : 0) + (b.deskripsi ? 2 : 0) + (b.rw ? 1 : 0);
          return scoreB - scoreA;
        });

        const master = items[0];
        const duplicates = items.slice(1);
        for (const dup of duplicates) {
          duplicateIdsToDelete.push(dup.id);
          // Pindahkan keanggotaan dari posyandu duplikat ke posyandu master jika ada
          try {
            await supabase
              .from("anggota_komunitas")
              .update({ komunitas_id: master.id })
              .eq("komunitas_id", dup.id);
          } catch { }
        }
      }
    }

    if (duplicateIdsToDelete.length === 0) {
      return {
        success: true,
        deletedCount: 0,
        message: `Pemeriksaan selesai: Seluruh nama Posyandu di setiap Kelurahan sudah unik (${SEED_POSYANDU_TEGAL.length} Posyandu, tidak ada duplikat).`,
      };
    }

    // 4. Bersihkan sisa relasi di tabel anggota_komunitas untuk id yang akan dihapus
    await supabase
      .from("anggota_komunitas")
      .delete()
      .in("komunitas_id", duplicateIdsToDelete);

    // 5. Hapus entri duplikat dari tabel komunitas
    const { error: deleteErr } = await supabase
      .from("komunitas")
      .delete()
      .in("id", duplicateIdsToDelete);

    if (deleteErr) {
      throw deleteErr;
    }

    revalidatePath("/komunitas");
    revalidatePath("/profil");

    return {
      success: true,
      deletedCount: duplicateIdsToDelete.length,
      message: `Berhasil membersihkan ${duplicateIdsToDelete.length} data Posyandu duplikat. Kini seluruh ${SEED_POSYANDU_TEGAL.length} Posyandu se-Kota Tegal telah rapi dan unik.`,
    };
  } catch (err: any) {
    console.error("Error cleanupDuplicatePosyanduAction:", err);
    return {
      success: false,
      deletedCount: 0,
      message: err.message || "Gagal membersihkan data posyandu duplikat.",
    };
  }
}

/**
 * Server Action: Menyemai seluruh data PAUD & Kesetaraan (TK, KB, RA, SPS, TPA, PKBM, SKB) resmi Kota Tegal ke tabel `komunitas` di Supabase
 */
export async function seedPaudToSupabase(): Promise<{
  success: boolean;
  insertedCount: number;
  message: string;
}> {
  try {
    const supabase = await createClient();

    const items = RAW_PAUD_PKBM_TEGAL.map((p) => ({
      id: toValidUUID(
        `kom-paud-${p.kecamatan.toLowerCase().replace(/\s+/g, "-")}-${p.kelurahan.toLowerCase().replace(/\s+/g, "-")}-${p.nama.toLowerCase().replace(/\s+/g, "-")}`
      ),
      nama: p.nama,
      nama_komunitas: p.nama,
      jenis: "satuan_paud",
      jenis_komunitas: "satuan_paud",
      kecamatan: p.kecamatan,
      kelurahan: p.kelurahan,
      lokasi:
        p.lokasi ||
        `Gedung ${p.nama}, ${p.kelurahan}, ${p.kecamatan}, Kota Tegal`,
      deskripsi:
        p.deskripsi ||
        `Lembaga PAUD & Pendidikan Kesetaraan (${p.nama}) menyelenggarakan layanan stimulasi tumbuh kembang anak usia dini, kesiapan belajar, pendidikan kesetaraan Paket A/B/C, dan parenting keluarga.`,
      kontak: p.kontak || "0813-5566-7788",
      jadwal: p.jadwal || "Senin s/d Jumat, Pukul 07.30 - 11.00 WIB",
      rt: p.rt || null,
      rw: p.rw || null,
      updated_at: new Date().toISOString(),
    }));

    const chunkSize = 50;
    let totalInserted = 0;

    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const { error } = await supabase
        .from("komunitas")
        .upsert(chunk, { onConflict: "id" });

      if (error) {
        throw error;
      }
      totalInserted += chunk.length;
    }

    return {
      success: true,
      insertedCount: totalInserted,
      message: `Berhasil meng-upsert ${totalInserted} Komunitas PAUD & Kesetaraan (TK, KB, RA, SPS, PKBM, SKB) se-Kota Tegal ke database Supabase.`,
    };
  } catch (err: any) {
    console.error("Error seedPaudToSupabase:", err);
    return {
      success: false,
      insertedCount: 0,
      message: err.message || "Gagal menyemai data PAUD & Kesetaraan ke Supabase.",
    };
  }
}

/**
 * Server Action: Trigger Penyemaian Data PAUD & Kesetaraan
 */
export async function seedAllPaudTegalAction(): Promise<{
  success: boolean;
  insertedCount: number;
  message: string;
}> {
  const res = await seedPaudToSupabase();
  revalidatePath("/komunitas");
  return res;
}

/**
 * Server Action: Menyemai seluruh Komunitas Warga Kita se-Kota Tegal (4 Kecamatan, 27 Kelurahan, dan 17 RW per Kelurahan) ke Supabase
 */
export async function seedWargaKitaToSupabase(options?: {
  includeRt?: boolean;
}): Promise<{
  success: boolean;
  insertedCount: number;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const includeRt = options?.includeRt ?? true;
    const items: any[] = [];

    // 1. 4 Komunitas Tingkat Kecamatan
    const kecamatans = ["Tegal Timur", "Tegal Barat", "Tegal Selatan", "Margadana"];
    kecamatans.forEach((kec) => {
      const id = toValidUUID(`kom-warga-${slugify(kec)}`);
      items.push({
        id,
        nama: `Warga Kecamatan: ${kec}`,
        nama_komunitas: `Warga Kecamatan: ${kec}`,
        jenis: "warga_kita",
        jenis_komunitas: "warga_kita",
        kecamatan: kec,
        kelurahan: "Semua Kelurahan",
        rt: null,
        rw: null,
        lokasi: `Kecamatan ${kec}, Kota Tegal`,
        deskripsi: `Komunitas paguyuban warga se-Kecamatan ${kec}, Kota Tegal.`,
        kontak: `Sekretariat Kecamatan ${kec}`,
        jadwal: "Pertemuan Komunitas Warga Tingkat Kecamatan",
        updated_at: new Date().toISOString(),
      });
    });

    // 2. 27 Komunitas Tingkat Kelurahan, 17 RW per Kelurahan, dan 17 RT per RW
    for (const [kecName, kecData] of Object.entries(KOTA_TEGAL_DATA)) {
      const kecSlug = slugify(kecName);
      for (const kelName of Object.keys(kecData.kelurahan)) {
        const kelSlug = slugify(kelName);
        const kelId = toValidUUID(`kom-warga-${kecSlug}-${kelSlug}`);
        items.push({
          id: kelId,
          nama: `Warga Kelurahan: ${kelName}, Kecamatan: ${kecName}`,
          nama_komunitas: `Warga Kelurahan: ${kelName}, Kecamatan: ${kecName}`,
          jenis: "warga_kita",
          jenis_komunitas: "warga_kita",
          kecamatan: kecName,
          kelurahan: kelName,
          rt: null,
          rw: null,
          lokasi: `Kantor Kelurahan ${kelName}, Kecamatan ${kecName}, Kota Tegal`,
          deskripsi: `Komunitas seluruh warga di wilayah Kelurahan ${kelName}, Kecamatan ${kecName}, Kota Tegal.`,
          kontak: `Sekretariat Kelurahan ${kelName}`,
          jadwal: "Forum Komunikasi Warga Kelurahan",
          updated_at: new Date().toISOString(),
        });

        // RW sesuai ketentuan kelurahan
        const rwTotal = getJumlahRwByKelurahan(kelName);
        for (let r = 1; r <= rwTotal; r++) {
          const rwStr = String(r).padStart(2, "0");
          const rwId = toValidUUID(`kom-warga-${kecSlug}-${kelSlug}-rw${rwStr}`);
          items.push({
            id: rwId,
            nama: `Warga RW: ${rwStr}, Kelurahan: ${kelName}, Kecamatan: ${kecName}`,
            nama_komunitas: `Warga RW: ${rwStr}, Kelurahan: ${kelName}, Kecamatan: ${kecName}`,
            jenis: "warga_kita",
            jenis_komunitas: "warga_kita",
            kecamatan: kecName,
            kelurahan: kelName,
            rt: null,
            rw: rwStr,
            lokasi: `Balai RW ${rwStr}, Kelurahan ${kelName}, Kecamatan ${kecName}, Kota Tegal`,
            deskripsi: `Komunitas rukun warga tingkat RW ${rwStr} Kelurahan ${kelName}, Kecamatan ${kecName}, Kota Tegal.`,
            kontak: `Pengurus RW ${rwStr}`,
            jadwal: "Rembug RW dan Pertemuan Warga Bulanan",
            updated_at: new Date().toISOString(),
          });

          // RT per RW sesuai ketentuan wilayah
          if (includeRt) {
            const rtTotal = getJumlahRtPerRwByKelurahan(kelName, rwStr);
            for (let t = 1; t <= rtTotal; t++) {
              const rtStr = String(t).padStart(2, "0");
              const rtId = toValidUUID(`kom-warga-${kecSlug}-${kelSlug}-rw${rwStr}-rt${rtStr}`);
              items.push({
                id: rtId,
                nama: `Warga RT: ${rtStr}, RW: ${rwStr}, Kelurahan: ${kelName}, Kecamatan: ${kecName}`,
                nama_komunitas: `Warga RT: ${rtStr}, RW: ${rwStr}, Kelurahan: ${kelName}, Kecamatan: ${kecName}`,
                jenis: "warga_kita",
                jenis_komunitas: "warga_kita",
                kecamatan: kecName,
                kelurahan: kelName,
                rt: rtStr,
                rw: rwStr,
                lokasi: `Lingkungan RT ${rtStr} / RW ${rwStr}, Kelurahan ${kelName}, Kecamatan ${kecName}, Kota Tegal`,
                deskripsi: `Komunitas paguyuban rukun tetangga warga RT ${rtStr} RW ${rwStr} Kelurahan ${kelName}, Kecamatan ${kecName}, Kota Tegal.`,
                kontak: `Pengurus RT ${rtStr} / RW ${rwStr}`,
                jadwal: "Pertemuan Rutin RT Bulanan",
                updated_at: new Date().toISOString(),
              });
            }
          }
        }
      }
    }

    const chunkSize = 250;
    let totalInserted = 0;

    for (let i = 0; i < items.length; i += chunkSize) {
      const chunk = items.slice(i, i + chunkSize);
      const { error } = await supabase
        .from("komunitas")
        .upsert(chunk, { onConflict: "id" });

      if (error) {
        throw error;
      }
      totalInserted += chunk.length;
    }

    const detailText = includeRt
      ? "4 Kecamatan, 27 Kelurahan, 167 RW, dan 1.712 RT"
      : "4 Kecamatan, 27 Kelurahan, dan 167 RW";

    return {
      success: true,
      insertedCount: totalInserted,
      message: `Berhasil menyiapkan ${totalInserted} Komunitas Warga (${detailText}) se-Kota Tegal ke database.`,
    };
  } catch (err: any) {
    console.error("Error seedWargaKitaToSupabase:", err);
    return {
      success: false,
      insertedCount: 0,
      message: err.message || "Gagal menyemai data Komunitas Warga ke database.",
    };
  }
}

/**
 * Server Action: Trigger Penyemaian Komunitas Warga Kita
 */
export async function seedAllWargaKitaTegalAction(options?: {
  includeRt?: boolean;
}): Promise<{
  success: boolean;
  insertedCount: number;
  message: string;
}> {
  const res = await seedWargaKitaToSupabase(options);
  revalidatePath("/komunitas");
  return res;
}

export interface KomunitasAuditSummary {
  totalKomunitas: number;
  posyandu: {
    total: number;
    standardTarget: number;
    isComplete: boolean;
  };
  paud: {
    total: number;
    standardTarget: number;
    isComplete: boolean;
  };
  warga: {
    total: number;
    kecamatanCount: number;
    kelurahanCount: number;
    rwCount: number;
    rtCount: number;
    standardKec: number;
    standardKel: number;
    standardRw: number;
    isComplete: boolean;
  };
  kecamatanBreakdown: {
    nama: string;
    total: number;
    posyandu: number;
    paud: number;
    warga: number;
  }[];
}

/**
 * Server Action: Mengambil ringkasan audit kesesuaian jumlah komunitas (Ground Truth vs Database)
 */
export async function getKomunitasAuditSummaryAction(): Promise<{
  success: boolean;
  data?: KomunitasAuditSummary;
  message?: string;
}> {
  try {
    const adminClient = createAdminClient();
    const supabase = adminClient || (await createClient());

    const allInvalidIds = [
      ...(INVALID_POSYANDU_IDS || []),
      ...(INVALID_PAUD_IDS || []),
      ...(INVALID_WARGA_IDS || []),
    ];
    const invalidSet = new Set(allInvalidIds);

    // Query exact database items efficiently in 1 single lightweight query
    const { data: allKomItems, error } = await supabase
      .from("komunitas")
      .select("id, jenis, kecamatan");

    if (error) {
      console.error("Error query audit komunitas:", error);
      return {
        success: false,
        message: error.message || "Gagal memuat ringkasan audit komunitas.",
      };
    }

    const items = (allKomItems || []).filter((k) => !invalidSet.has(k.id));

    const totalKomunitas = items.length;
    const posyanduCount = items.filter((k) => k.jenis === "posyandu").length;
    const paudCount = items.filter((k) => k.jenis === "satuan_paud").length;
    const wargaCount = items.filter((k) => k.jenis === "warga_kita").length;

    const kecamatanBreakdown = ["Tegal Timur", "Tegal Barat", "Tegal Selatan", "Margadana"].map((kec) => {
      const kecItems = items.filter((k) => k.kecamatan === kec);
      return {
        nama: kec,
        total: kecItems.length,
        posyandu: kecItems.filter((k) => k.jenis === "posyandu").length,
        paud: kecItems.filter((k) => k.jenis === "satuan_paud").length,
        warga: kecItems.filter((k) => k.jenis === "warga_kita").length,
      };
    });

    const standardPosyanduTarget = SEED_POSYANDU_TEGAL.length || 209;
    const standardPaudTarget = SEED_PAUD_PKBM_TEGAL.length || 219;

    const summary: KomunitasAuditSummary = {
      totalKomunitas,
      posyandu: {
        total: posyanduCount,
        standardTarget: standardPosyanduTarget,
        isComplete: posyanduCount >= standardPosyanduTarget,
      },
      paud: {
        total: paudCount,
        standardTarget: standardPaudTarget,
        isComplete: paudCount >= standardPaudTarget,
      },
      warga: {
        total: wargaCount,
        kecamatanCount: 4,
        kelurahanCount: 27,
        rwCount: 167,
        rtCount: 1712,
        standardKec: 4,
        standardKel: 27,
        standardRw: 167,
        isComplete: wargaCount > 0,
      },
      kecamatanBreakdown,
    };

    return {
      success: true,
      data: summary,
    };
  } catch (err: any) {
    console.error("Error getKomunitasAuditSummaryAction:", err);
    return {
      success: false,
      message: err.message || "Gagal memuat ringkasan audit komunitas.",
    };
  }
}

export interface GetKomunitasAdminListParams {
  jenis?: string;
  kecamatan?: string;
  kelurahan?: string;
  searchQuery?: string;
  sortBy?: "nama" | "jenis" | "kecamatan" | "kelurahan" | "created_at" | "jumlah_anggota";
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}

/**
 * Server Action: Mengambil daftar komunitas lengkap untuk Manajemen Admin
 */
export async function getKomunitasAdminListAction(params: GetKomunitasAdminListParams = {}): Promise<{
  success: boolean;
  data: KomunitasWithMembership[];
  totalCount: number;
  page: number;
  totalPages: number;
  message?: string;
}> {
  try {
    const adminClient = createAdminClient();
    const supabase = adminClient || (await createClient());
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 15));
    const offset = (page - 1) * limit;
    const sortBy = params.sortBy || "created_at";
    const isAsc = params.sortOrder === "asc";

    let query = supabase
      .from("komunitas")
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, kontak, jadwal, created_at", { count: "estimated" });

    const allInvalidIds = [
      ...(INVALID_POSYANDU_IDS || []),
      ...(INVALID_PAUD_IDS || []),
      ...(INVALID_WARGA_IDS || []),
    ];
    const invalidSet = new Set(allInvalidIds);

    if (params.jenis && params.jenis !== "semua") {
      if (params.jenis === "pkbm_skb" || params.jenis === "pkbm") {
        query = query.or("jenis.eq.pkbm_skb,nama.ilike.%pkbm%,nama.ilike.%skb%");
      } else {
        query = query.eq("jenis", params.jenis);
      }
    }
    if (params.kecamatan && params.kecamatan !== "semua") {
      query = query.eq("kecamatan", params.kecamatan);
    }
    if (params.kelurahan && params.kelurahan !== "semua") {
      query = query.eq("kelurahan", params.kelurahan);
    }
    if (params.searchQuery && params.searchQuery.trim()) {
      const sq = `%${params.searchQuery.trim()}%`;
      query = query.or(`nama.ilike.${sq},lokasi.ilike.${sq},kelurahan.ilike.${sq},kecamatan.ilike.${sq}`);
    }

    if (sortBy === "jumlah_anggota") {
      const { data: allRawKoms, count, error } = await query;
      if (error) {
        console.error("Error query getKomunitasAdminListAction (jumlah_anggota):", error);
        return {
          success: false,
          data: [],
          totalCount: 0,
          page: 1,
          totalPages: 1,
          message: error.message || "Gagal mengambil daftar komunitas.",
        };
      }

      const totalCount = count || (allRawKoms ? allRawKoms.length : 0);
      const totalPages = Math.max(1, Math.ceil(totalCount / limit));

      const komIds = (allRawKoms || []).map((k) => k.id);
      const countsMap: Record<string, number> = {};

      if (komIds.length > 0) {
        const { data: members } = await supabase
          .from("anggota_komunitas")
          .select("komunitas_id")
          .in("komunitas_id", komIds)
          .eq("status", "approved");

        if (members) {
          members.forEach((m) => {
            countsMap[m.komunitas_id] = (countsMap[m.komunitas_id] || 0) + 1;
          });
        }
      }

      const allItems: KomunitasWithMembership[] = (allRawKoms || [])
        .filter((item) => !isInvalidWargaCommunity(item) && !invalidSet.has(item.id) && !invalidSet.has(toValidUUID(item.id)))
        .map((item) => {
          const meta = extractKomunitasMetadata(item);
          let itemNama = item.nama || "Komunitas Tanpa Nama";
          let itemDeskripsi = item.deskripsi;
          let itemRw = item.rw;
          if (item.jenis === "posyandu") {
            const normId = toValidUUID(item.id);
            const bandungInfo = BANDUNG_POSYANDU_MAP[item.id] || BANDUNG_POSYANDU_MAP[normId];
            const kwInfo = KALINYAMAT_WETAN_POSYANDU_MAP[item.id] || KALINYAMAT_WETAN_POSYANDU_MAP[normId];
            const kkInfo = KALINYAMAT_KULON_POSYANDU_MAP[item.id] || KALINYAMAT_KULON_POSYANDU_MAP[normId];
            const kgInfo = KALIGANGSA_POSYANDU_MAP[item.id] || KALIGANGSA_POSYANDU_MAP[normId];
            const kratonInfo = KRATON_POSYANDU_MAP[item.id] || KRATON_POSYANDU_MAP[normId];
            const muararejaInfo = MUARAREJA_POSYANDU_MAP[item.id] || MUARAREJA_POSYANDU_MAP[normId];
            const krandonInfo = KRANDON_POSYANDU_MAP[item.id] || KRANDON_POSYANDU_MAP[normId];
            const pesurunganKidulInfo = PESURUNGAN_KIDUL_POSYANDU_MAP[item.id] || PESURUNGAN_KIDUL_POSYANDU_MAP[normId];
            const debongTengahInfo = DEBONG_TENGAH_POSYANDU_MAP[item.id] || DEBONG_TENGAH_POSYANDU_MAP[normId];
        const slerokInfo = SLEROK_POSYANDU_MAP[item.id] || SLEROK_POSYANDU_MAP[normId];
        const margadanaInfo = MARGADANA_POSYANDU_MAP[item.id] || MARGADANA_POSYANDU_MAP[normId];
        const tegalsariInfo = TEGALSARI_POSYANDU_MAP[item.id] || TEGALSARI_POSYANDU_MAP[normId];
        const randuguntingInfo = RANDUGUNTING_POSYANDU_MAP[item.id] || RANDUGUNTING_POSYANDU_MAP[normId];
        const mintaragenInfo = MINTARAGEN_POSYANDU_MAP[item.id] || MINTARAGEN_POSYANDU_MAP[normId];
        const kemandunganInfo = KEMANDUNGAN_POSYANDU_MAP[item.id] || KEMANDUNGAN_POSYANDU_MAP[normId];
        const cabawanInfo = CABAWAN_POSYANDU_MAP[item.id] || CABAWAN_POSYANDU_MAP[normId];
        const sumurpanggangInfo = SUMURPANGGANG_POSYANDU_MAP[item.id] || SUMURPANGGANG_POSYANDU_MAP[normId];
            if (bandungInfo) {
              itemNama = bandungInfo.nama;
              itemRw = bandungInfo.rw;
              item.rt = bandungInfo.rt;
            } else if (kwInfo) {
              itemNama = kwInfo.nama;
              itemRw = kwInfo.rw;
              item.rt = kwInfo.rt;
            } else if (kkInfo) {
              itemNama = kkInfo.nama;
              itemRw = kkInfo.rw;
            } else if (kgInfo) {
              itemNama = kgInfo.nama;
              itemRw = kgInfo.rw;
            } else if (kratonInfo) {
              itemNama = kratonInfo.nama;
              itemRw = kratonInfo.rw;
              item.rt = kratonInfo.rt;
            } else if (muararejaInfo) {
              itemNama = muararejaInfo.nama;
              itemRw = muararejaInfo.rw;
              item.rt = muararejaInfo.rt;
            } else if (krandonInfo) {
              itemNama = krandonInfo.nama;
              itemRw = krandonInfo.rw;
              item.rt = krandonInfo.rt;
            } else if (pesurunganKidulInfo) {
              itemNama = pesurunganKidulInfo.nama;
              itemRw = pesurunganKidulInfo.rw;
              item.rt = pesurunganKidulInfo.rt;
              if (pesurunganKidulInfo.deskripsi) itemDeskripsi = pesurunganKidulInfo.deskripsi;
              if (pesurunganKidulInfo.lokasi) item.lokasi = pesurunganKidulInfo.lokasi;
            } else if (debongTengahInfo) {
              itemNama = debongTengahInfo.nama;
              itemRw = debongTengahInfo.rw;
              item.rt = debongTengahInfo.rt;
              if (debongTengahInfo.deskripsi) itemDeskripsi = debongTengahInfo.deskripsi;
              if (debongTengahInfo.lokasi) item.lokasi = debongTengahInfo.lokasi;
            } else if (slerokInfo) {
              itemNama = slerokInfo.nama;
              itemRw = slerokInfo.rw;
              item.rt = slerokInfo.rt;
              if (slerokInfo.deskripsi) itemDeskripsi = slerokInfo.deskripsi;
              if (slerokInfo.lokasi) item.lokasi = slerokInfo.lokasi;
            } else if (margadanaInfo) {
              itemNama = margadanaInfo.nama;
              itemRw = margadanaInfo.rw;
              item.rt = margadanaInfo.rt;
              if (margadanaInfo.deskripsi) itemDeskripsi = margadanaInfo.deskripsi;
              if (margadanaInfo.lokasi) item.lokasi = margadanaInfo.lokasi;
            } else if (tegalsariInfo) {
              itemNama = tegalsariInfo.nama;
              itemRw = tegalsariInfo.rw;
              item.rt = tegalsariInfo.rt;
              if (tegalsariInfo.deskripsi) itemDeskripsi = tegalsariInfo.deskripsi;
              if (tegalsariInfo.lokasi) item.lokasi = tegalsariInfo.lokasi;
            } else if (randuguntingInfo) {
              itemNama = randuguntingInfo.nama;
              itemRw = randuguntingInfo.rw;
              item.rt = randuguntingInfo.rt;
              if (randuguntingInfo.deskripsi) itemDeskripsi = randuguntingInfo.deskripsi;
              if (randuguntingInfo.lokasi) item.lokasi = randuguntingInfo.lokasi;
            } else if (mintaragenInfo) {
              itemNama = mintaragenInfo.nama;
              itemRw = mintaragenInfo.rw;
              item.rt = mintaragenInfo.rt;
              if (mintaragenInfo.deskripsi) itemDeskripsi = mintaragenInfo.deskripsi;
              if (mintaragenInfo.lokasi) item.lokasi = mintaragenInfo.lokasi;
            } else if (kemandunganInfo) {
              itemNama = kemandunganInfo.nama;
              itemRw = kemandunganInfo.rw;
              item.rt = kemandunganInfo.rt;
              if (kemandunganInfo.deskripsi) itemDeskripsi = kemandunganInfo.deskripsi;
              if (kemandunganInfo.lokasi) item.lokasi = kemandunganInfo.lokasi;
            } else if (cabawanInfo) {
              itemNama = cabawanInfo.nama;
              itemRw = cabawanInfo.rw;
              item.rt = cabawanInfo.rt;
              if (cabawanInfo.deskripsi) itemDeskripsi = cabawanInfo.deskripsi;
              if (cabawanInfo.lokasi) item.lokasi = cabawanInfo.lokasi;
            } else if (sumurpanggangInfo) {
              itemNama = sumurpanggangInfo.nama;
              itemRw = sumurpanggangInfo.rw;
              item.rt = sumurpanggangInfo.rt;
              if (sumurpanggangInfo.deskripsi) itemDeskripsi = sumurpanggangInfo.deskripsi;
              if (sumurpanggangInfo.lokasi) item.lokasi = sumurpanggangInfo.lokasi;
            } else {
              const isBerjenjangItem =
                (itemNama || "").toLowerCase().includes("komunitas posyandu") ||
                (itemNama || "").toLowerCase().startsWith("komunitas") ||
                (typeof item.id === "string" && item.id.startsWith("kom-posyandu-")) ||
                isKomunitasBerjenjangPosyandu(item.id);

              if (isBerjenjangItem) {
                itemNama = (itemNama || "").replace(/^(posyandu\s+)+(komunitas\s+posyandu)/i, "$2");
              } else {
                const coreName = extractCorePosyanduName(itemNama);
                itemNama = coreName ? `Posyandu ${coreName}` : "Posyandu";
              }
            }
            if (itemDeskripsi) {
              itemDeskripsi = itemDeskripsi.replace(/Posyandu\s+Posyandu/gi, "Posyandu");
            }
            if (item.id === "7e363301-78ea-4310-84c2-94618d860cee" || (item.kelurahan?.toLowerCase() === "pesurungan lor" && itemNama?.toLowerCase().includes("anggrek"))) {
              if (!itemDeskripsi?.includes("(RT 01 s/d RT 07)")) {
                itemDeskripsi = "Layanan terpadu Posyandu Anggrek Pesurungan Lor cakupan sinkronisasi wilayah RW 03 (RT 01 s/d RT 07): penimbangan berat badan, tinggi badan, imunisasi, DDKS, dan PMT balita serta ibu hamil.";
              }
            }
            const canonicalRw = getPosyanduCakupanRw(item);
            if (canonicalRw && !kkInfo && !kgInfo) itemRw = canonicalRw;
          }

          return {
            id: item.id,
            nama: itemNama,
            jenis: item.jenis,
            kecamatan: meta.kecamatan || item.kecamatan,
            kelurahan: meta.kelurahan || item.kelurahan,
            rw: itemRw,
            rt: item.rt,
            lokasi: item.lokasi || "Kota Tegal",
            deskripsi: itemDeskripsi,
            kontak: item.kontak,
            jadwal: item.jadwal,
            created_at: item.created_at,
            jumlah_anggota: countsMap[item.id] || 0,
          };
        });

      allItems.sort((a, b) => {
        const diff = (a.jumlah_anggota || 0) - (b.jumlah_anggota || 0);
        return isAsc ? diff : -diff;
      });

      const items = allItems.slice(offset, offset + limit);

      return {
        success: true,
        data: items,
        totalCount,
        page,
        totalPages,
      };
    } else {
      if (sortBy === "nama") {
        query = query.order("nama", { ascending: isAsc, nullsFirst: false });
      } else if (sortBy === "jenis") {
        query = query.order("jenis", { ascending: isAsc, nullsFirst: false }).order("nama", { ascending: true });
      } else if (sortBy === "kecamatan") {
        query = query.order("kecamatan", { ascending: isAsc, nullsFirst: false }).order("kelurahan", { ascending: true });
      } else if (sortBy === "kelurahan") {
        query = query.order("kelurahan", { ascending: isAsc, nullsFirst: false }).order("nama", { ascending: true });
      } else {
        query = query.order("created_at", { ascending: isAsc, nullsFirst: false });
      }

      query = query.range(offset, offset + limit - 1);

      const { data: rawKoms, count, error } = await query;
      if (error) {
        console.error("Error query getKomunitasAdminListAction:", error);
        return {
          success: false,
          data: [],
          totalCount: 0,
          page: 1,
          totalPages: 1,
          message: error.message || "Gagal mengambil daftar komunitas.",
        };
      }

      const totalCount = count || 0;
      const totalPages = Math.max(1, Math.ceil(totalCount / limit));

      const komIds = (rawKoms || []).map((k) => k.id);
      const countsMap: Record<string, number> = {};

      if (komIds.length > 0) {
        const { data: members } = await supabase
          .from("anggota_komunitas")
          .select("komunitas_id")
          .in("komunitas_id", komIds)
          .eq("status", "approved");

        if (members) {
          members.forEach((m) => {
            countsMap[m.komunitas_id] = (countsMap[m.komunitas_id] || 0) + 1;
          });
        }
      }

      const items: KomunitasWithMembership[] = (rawKoms || [])
        .filter((item) => !isInvalidWargaCommunity(item) && !invalidSet.has(item.id) && !invalidSet.has(toValidUUID(item.id)))
        .map((item) => {
          const meta = extractKomunitasMetadata(item);
          let itemNama = item.nama || "Komunitas Tanpa Nama";
          let itemDeskripsi = item.deskripsi;
          let itemRw = item.rw;
          if (item.jenis === "posyandu") {
            const normId = toValidUUID(item.id);
            const bandungInfo = BANDUNG_POSYANDU_MAP[item.id] || BANDUNG_POSYANDU_MAP[normId];
            const kwInfo = KALINYAMAT_WETAN_POSYANDU_MAP[item.id] || KALINYAMAT_WETAN_POSYANDU_MAP[normId];
            const kkInfo = KALINYAMAT_KULON_POSYANDU_MAP[item.id] || KALINYAMAT_KULON_POSYANDU_MAP[normId];
            const kgInfo = KALIGANGSA_POSYANDU_MAP[item.id] || KALIGANGSA_POSYANDU_MAP[normId];
            const kratonInfo = KRATON_POSYANDU_MAP[item.id] || KRATON_POSYANDU_MAP[normId];
            const muararejaInfo = MUARAREJA_POSYANDU_MAP[item.id] || MUARAREJA_POSYANDU_MAP[normId];
            const krandonInfo = KRANDON_POSYANDU_MAP[item.id] || KRANDON_POSYANDU_MAP[normId];
            const pesurunganKidulInfo = PESURUNGAN_KIDUL_POSYANDU_MAP[item.id] || PESURUNGAN_KIDUL_POSYANDU_MAP[normId];
            const debongTengahInfo = DEBONG_TENGAH_POSYANDU_MAP[item.id] || DEBONG_TENGAH_POSYANDU_MAP[normId];
        const slerokInfo = SLEROK_POSYANDU_MAP[item.id] || SLEROK_POSYANDU_MAP[normId];
        const margadanaInfo = MARGADANA_POSYANDU_MAP[item.id] || MARGADANA_POSYANDU_MAP[normId];
        const tegalsariInfo = TEGALSARI_POSYANDU_MAP[item.id] || TEGALSARI_POSYANDU_MAP[normId];
        const randuguntingInfo = RANDUGUNTING_POSYANDU_MAP[item.id] || RANDUGUNTING_POSYANDU_MAP[normId];
        const mintaragenInfo = MINTARAGEN_POSYANDU_MAP[item.id] || MINTARAGEN_POSYANDU_MAP[normId];
        const kemandunganInfo = KEMANDUNGAN_POSYANDU_MAP[item.id] || KEMANDUNGAN_POSYANDU_MAP[normId];
        const cabawanInfo = CABAWAN_POSYANDU_MAP[item.id] || CABAWAN_POSYANDU_MAP[normId];
        const sumurpanggangInfo = SUMURPANGGANG_POSYANDU_MAP[item.id] || SUMURPANGGANG_POSYANDU_MAP[normId];
            if (bandungInfo) {
              itemNama = bandungInfo.nama;
              itemRw = bandungInfo.rw;
              item.rt = bandungInfo.rt;
            } else if (kwInfo) {
              itemNama = kwInfo.nama;
              itemRw = kwInfo.rw;
              item.rt = kwInfo.rt;
            } else if (kkInfo) {
              itemNama = kkInfo.nama;
              itemRw = kkInfo.rw;
            } else if (kgInfo) {
              itemNama = kgInfo.nama;
              itemRw = kgInfo.rw;
            } else if (kratonInfo) {
              itemNama = kratonInfo.nama;
              itemRw = kratonInfo.rw;
              item.rt = kratonInfo.rt;
            } else if (muararejaInfo) {
              itemNama = muararejaInfo.nama;
              itemRw = muararejaInfo.rw;
              item.rt = muararejaInfo.rt;
            } else if (krandonInfo) {
              itemNama = krandonInfo.nama;
              itemRw = krandonInfo.rw;
              item.rt = krandonInfo.rt;
            } else if (pesurunganKidulInfo) {
              itemNama = pesurunganKidulInfo.nama;
              itemRw = pesurunganKidulInfo.rw;
              item.rt = pesurunganKidulInfo.rt;
              if (pesurunganKidulInfo.deskripsi) itemDeskripsi = pesurunganKidulInfo.deskripsi;
              if (pesurunganKidulInfo.lokasi) item.lokasi = pesurunganKidulInfo.lokasi;
            } else if (debongTengahInfo) {
              itemNama = debongTengahInfo.nama;
              itemRw = debongTengahInfo.rw;
              item.rt = debongTengahInfo.rt;
              if (debongTengahInfo.deskripsi) itemDeskripsi = debongTengahInfo.deskripsi;
              if (debongTengahInfo.lokasi) item.lokasi = debongTengahInfo.lokasi;
            } else if (slerokInfo) {
              itemNama = slerokInfo.nama;
              itemRw = slerokInfo.rw;
              item.rt = slerokInfo.rt;
              if (slerokInfo.deskripsi) itemDeskripsi = slerokInfo.deskripsi;
              if (slerokInfo.lokasi) item.lokasi = slerokInfo.lokasi;
            } else if (margadanaInfo) {
              itemNama = margadanaInfo.nama;
              itemRw = margadanaInfo.rw;
              item.rt = margadanaInfo.rt;
              if (margadanaInfo.deskripsi) itemDeskripsi = margadanaInfo.deskripsi;
              if (margadanaInfo.lokasi) item.lokasi = margadanaInfo.lokasi;
            } else if (tegalsariInfo) {
              itemNama = tegalsariInfo.nama;
              itemRw = tegalsariInfo.rw;
              item.rt = tegalsariInfo.rt;
              if (tegalsariInfo.deskripsi) itemDeskripsi = tegalsariInfo.deskripsi;
              if (tegalsariInfo.lokasi) item.lokasi = tegalsariInfo.lokasi;
            } else if (randuguntingInfo) {
              itemNama = randuguntingInfo.nama;
              itemRw = randuguntingInfo.rw;
              item.rt = randuguntingInfo.rt;
              if (randuguntingInfo.deskripsi) itemDeskripsi = randuguntingInfo.deskripsi;
              if (randuguntingInfo.lokasi) item.lokasi = randuguntingInfo.lokasi;
            } else if (mintaragenInfo) {
              itemNama = mintaragenInfo.nama;
              itemRw = mintaragenInfo.rw;
              item.rt = mintaragenInfo.rt;
              if (mintaragenInfo.deskripsi) itemDeskripsi = mintaragenInfo.deskripsi;
              if (mintaragenInfo.lokasi) item.lokasi = mintaragenInfo.lokasi;
            } else if (kemandunganInfo) {
              itemNama = kemandunganInfo.nama;
              itemRw = kemandunganInfo.rw;
              item.rt = kemandunganInfo.rt;
              if (kemandunganInfo.deskripsi) itemDeskripsi = kemandunganInfo.deskripsi;
              if (kemandunganInfo.lokasi) item.lokasi = kemandunganInfo.lokasi;
            } else if (cabawanInfo) {
              itemNama = cabawanInfo.nama;
              itemRw = cabawanInfo.rw;
              item.rt = cabawanInfo.rt;
              if (cabawanInfo.deskripsi) itemDeskripsi = cabawanInfo.deskripsi;
              if (cabawanInfo.lokasi) item.lokasi = cabawanInfo.lokasi;
            } else if (sumurpanggangInfo) {
              itemNama = sumurpanggangInfo.nama;
              itemRw = sumurpanggangInfo.rw;
              item.rt = sumurpanggangInfo.rt;
              if (sumurpanggangInfo.deskripsi) itemDeskripsi = sumurpanggangInfo.deskripsi;
              if (sumurpanggangInfo.lokasi) item.lokasi = sumurpanggangInfo.lokasi;
            } else {
              const isBerjenjangItem =
                (itemNama || "").toLowerCase().includes("komunitas posyandu") ||
                (itemNama || "").toLowerCase().startsWith("komunitas") ||
                (typeof item.id === "string" && item.id.startsWith("kom-posyandu-")) ||
                isKomunitasBerjenjangPosyandu(item.id);

              if (isBerjenjangItem) {
                itemNama = (itemNama || "").replace(/^(posyandu\s+)+(komunitas\s+posyandu)/i, "$2");
              } else {
                const coreName = extractCorePosyanduName(itemNama);
                itemNama = coreName ? `Posyandu ${coreName}` : "Posyandu";
              }
            }
            if (itemDeskripsi) {
              itemDeskripsi = itemDeskripsi.replace(/Posyandu\s+Posyandu/gi, "Posyandu");
            }
            const canonicalRw = getPosyanduCakupanRw(item);
            if (canonicalRw && !kkInfo && !kgInfo) itemRw = canonicalRw;
          }

          return {
            id: item.id,
            nama: itemNama,
            jenis: item.jenis,
            kecamatan: meta.kecamatan || item.kecamatan,
            kelurahan: meta.kelurahan || item.kelurahan,
            rw: itemRw,
            rt: item.rt,
            lokasi: item.lokasi || "Kota Tegal",
            deskripsi: itemDeskripsi,
            kontak: item.kontak,
            jadwal: item.jadwal,
            created_at: item.created_at,
            jumlah_anggota: countsMap[item.id] || 0,
          };
        });

      return {
        success: true,
        data: items,
        totalCount,
        page,
        totalPages,
      };
    }
  } catch (err: any) {
    console.error("Error getKomunitasAdminListAction:", err);
    return {
      success: false,
      data: [],
      totalCount: 0,
      page: 1,
      totalPages: 1,
      message: err.message || "Gagal mengambil daftar komunitas.",
    };
  }
}

/**
 * Helper: Memverifikasi apakah pengguna berstatus Super Admin, Admin Pusat, atau Admin Kota Tegal
 */
async function verifyAdminKomunitasPermission(supabase: any, user: any): Promise<boolean> {
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email, peran")
    .eq("id", user.id)
    .maybeSingle();

  const userProfileCtx = {
    ...profile,
    id: user.id,
    email: profile?.email || user.email,
    nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
  };

  if (checkIsSuperAdmin(userProfileCtx) || checkIsAdminPusat(userProfileCtx)) {
    return true;
  }

  // Cek apakah peran di profil langsung menyebutkan Admin Kota
  const peranProfil = (profile?.peran || "").toLowerCase();
  if (peranProfil.includes("admin kota") || peranProfil.includes("admin_kota")) {
    return true;
  }

  // Cek keanggotaan Admin Kota Tegal di tabel anggota_komunitas
  const { data: kotaMemberships } = await supabase
    .from("anggota_komunitas")
    .select("peran, status, komunitas(nama, jenis)")
    .eq("user_id", user.id)
    .eq("status", "approved");

  const isAdminKota = (kotaMemberships || []).some((m: any) => {
    const peran = (m.peran || "").toLowerCase();
    const komNama = (m.komunitas?.nama || "").toLowerCase();
    return (
      peran.includes("admin kota") ||
      (komNama.includes("warga kota tegal") && isRoleAdmin(peran))
    );
  });

  return isAdminKota;
}

/**
 * Server Action: Menambah Komunitas Baru oleh Super Admin, Admin Pusat, dan Admin Kota
 */
export async function createKomunitasAdminAction(formData: FormData): Promise<{
  success: boolean;
  message: string;
  data?: any;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, message: "Akses ditolak: Anda harus masuk terlebih dahulu." };
    }

    const isAuthorized = await verifyAdminKomunitasPermission(supabase, user);
    if (!isAuthorized) {
      return {
        success: false,
        message: "Akses ditolak: Hanya Super Admin, Admin Pusat, dan Admin Kota yang dapat menambahkan komunitas baru.",
      };
    }

    const nama = formData.get("nama")?.toString()?.trim();
    const jenis = (formData.get("jenis")?.toString()?.trim() || "posyandu") as JenisKomunitas;
    const kecamatan = formData.get("kecamatan")?.toString()?.trim() || "";
    const kelurahan = formData.get("kelurahan")?.toString()?.trim() || "";
    const rw = formData.get("rw")?.toString()?.trim() || null;
    const rt = formData.get("rt")?.toString()?.trim() || null;
    const lokasi = formData.get("lokasi")?.toString()?.trim() || `${kelurahan}, ${kecamatan}, Kota Tegal`;
    const deskripsi = formData.get("deskripsi")?.toString()?.trim() || null;
    const kontak = formData.get("kontak")?.toString()?.trim() || null;
    const jadwal = formData.get("jadwal")?.toString()?.trim() || null;

    if (!nama) {
      return { success: false, message: "Nama komunitas wajib diisi." };
    }
    if (!kecamatan || !kelurahan) {
      return { success: false, message: "Kecamatan dan Kelurahan wajib dipilih." };
    }

    const cleanKec = kecamatan.toLowerCase().replace(/\s+/g, "-");
    const cleanKel = kelurahan.toLowerCase().replace(/\s+/g, "-");
    const cleanNama = nama.toLowerCase().replace(/\s+/g, "-");
    const id = toValidUUID(`kom-${jenis}-${cleanKec}-${cleanKel}-${cleanNama}-${Date.now()}`);

    const payload = {
      id,
      nama,
      nama_komunitas: nama,
      jenis,
      jenis_komunitas: jenis,
      kecamatan,
      kelurahan,
      rw,
      rt,
      lokasi,
      deskripsi,
      kontak,
      jadwal,
      created_by: user.id,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const adminClient = createAdminClient() || supabase;
    const { data: inserted, error: insertError } = await adminClient
      .from("komunitas")
      .insert(payload)
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, kontak, jadwal, created_by, created_at, updated_at")
      .single();

    if (insertError) {
      throw insertError;
    }

    revalidatePath("/komunitas");
    revalidatePath("/profil");

    return {
      success: true,
      message: `Komunitas "${nama}" berhasil ditambahkan!`,
      data: inserted,
    };
  } catch (err: any) {
    console.error("Error createKomunitasAdminAction:", err);
    return {
      success: false,
      message: err.message || "Gagal menambahkan komunitas baru.",
    };
  }
}

/**
 * Server Action: Mengubah Data Komunitas oleh Super Admin, Admin Pusat, dan Admin Kota
 */
export async function updateKomunitasAdminAction(
  komunitasId: string,
  formData: FormData
): Promise<{
  success: boolean;
  message: string;
  data?: any;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, message: "Akses ditolak: Anda harus masuk terlebih dahulu." };
    }

    const isAuthorized = await verifyAdminKomunitasPermission(supabase, user);
    if (!isAuthorized) {
      return {
        success: false,
        message: "Akses ditolak: Hanya Super Admin, Admin Pusat, dan Admin Kota yang dapat mengubah data komunitas.",
      };
    }

    const nama = formData.get("nama")?.toString()?.trim();
    const jenis = formData.get("jenis")?.toString()?.trim();
    const kecamatan = formData.get("kecamatan")?.toString()?.trim();
    const kelurahan = formData.get("kelurahan")?.toString()?.trim();
    const rw = formData.get("rw")?.toString()?.trim() || null;
    const rt = formData.get("rt")?.toString()?.trim() || null;
    const lokasi = formData.get("lokasi")?.toString()?.trim();
    const deskripsi = formData.get("deskripsi")?.toString()?.trim() || null;
    const kontak = formData.get("kontak")?.toString()?.trim() || null;
    const jadwal = formData.get("jadwal")?.toString()?.trim() || null;

    if (!nama) {
      return { success: false, message: "Nama komunitas wajib diisi." };
    }

    const updatePayload: any = {
      nama,
      nama_komunitas: nama,
      updated_at: new Date().toISOString(),
    };

    if (jenis) {
      updatePayload.jenis = jenis;
      updatePayload.jenis_komunitas = jenis;
    }
    if (kecamatan) updatePayload.kecamatan = kecamatan;
    if (kelurahan) updatePayload.kelurahan = kelurahan;
    updatePayload.rw = rw;
    updatePayload.rt = rt;
    if (lokasi) updatePayload.lokasi = lokasi;
    updatePayload.deskripsi = deskripsi;
    updatePayload.kontak = kontak;
    updatePayload.jadwal = jadwal;

    const adminClient = createAdminClient() || supabase;
    const { data: updated, error: updateError } = await adminClient
      .from("komunitas")
      .update(updatePayload)
      .eq("id", komunitasId)
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi, kontak, jadwal, created_by, created_at, updated_at")
      .single();

    if (updateError) {
      throw updateError;
    }

    revalidatePath("/komunitas");
    revalidatePath("/profil");

    return {
      success: true,
      message: `Data komunitas "${nama}" berhasil diperbarui!`,
      data: updated,
    };
  } catch (err: any) {
    console.error("Error updateKomunitasAdminAction:", err);
    return {
      success: false,
      message: err.message || "Gagal memperbarui data komunitas.",
    };
  }
}

/**
 * Server Action: Menghapus Komunitas oleh Super Admin, Admin Pusat, dan Admin Kota
 */
export async function deleteKomunitasAdminAction(komunitasId: string): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, message: "Akses ditolak: Anda harus masuk terlebih dahulu." };
    }

    const isAuthorized = await verifyAdminKomunitasPermission(supabase, user);
    if (!isAuthorized) {
      return {
        success: false,
        message: "Akses ditolak: Hanya Super Admin, Admin Pusat, dan Admin Kota yang dapat menghapus komunitas.",
      };
    }

    const adminClient = createAdminClient() || supabase;

    // 1. Bersihkan anggota terkait
    await adminClient
      .from("anggota_komunitas")
      .delete()
      .eq("komunitas_id", komunitasId);

    // 2. Hapus komunitas
    const { error } = await adminClient
      .from("komunitas")
      .delete()
      .eq("id", komunitasId);

    if (error) throw error;

    revalidatePath("/komunitas");
    revalidatePath("/profil");

    return {
      success: true,
      message: "Komunitas berhasil dihapus permanen.",
    };
  } catch (err: any) {
    console.error("Error deleteKomunitasAdminAction:", err);
    return {
      success: false,
      message: err.message || "Gagal menghapus komunitas.",
    };
  }
}

/**
 * Server Action: Mengaktifkan atau Menonaktifkan Kartu Layanan (Data Anak / Data ATS) oleh Super Admin & Admin Pusat
 */
export async function toggleKomunitasKartuLayananAction(
  komunitasId: string,
  kartu: "data_anak" | "data_ats",
  enable: boolean
): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return { success: false, message: "Akses ditolak: Anda harus masuk terlebih dahulu." };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const userProfileCtx = {
      ...profile,
      id: user.id,
      email: profile?.email || user.email,
      nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    };

    if (!checkIsSuperAdmin(userProfileCtx) && !checkIsAdminPusat(userProfileCtx)) {
      return {
        success: false,
        message: "Akses ditolak: Hanya Super Admin dan Admin Pusat yang dapat menambah atau mengubah kartu layanan komunitas.",
      };
    }

    const validId = toValidUUID(komunitasId);
    const { data: kom, error: fetchErr } = await supabase
      .from("komunitas")
      .select("id, deskripsi")
      .eq("id", validId)
      .maybeSingle();

    if (fetchErr || !kom) {
      return { success: false, message: "Komunitas tidak ditemukan di database." };
    }

    let currentDesc = kom.deskripsi || "";
    const tag = `[kartu:${kartu}]`;

    if (enable) {
      if (!currentDesc.includes(tag)) {
        currentDesc = `${tag} ${currentDesc}`.trim();
      }
    } else {
      currentDesc = currentDesc.replace(new RegExp(`\\[kartu:${kartu}\\]\\s*`, "g"), "").trim();
      currentDesc = currentDesc.replace(new RegExp(`\\[fitur:${kartu}\\]\\s*`, "g"), "").trim();
    }

    const { error: updateErr } = await supabase
      .from("komunitas")
      .update({
        deskripsi: currentDesc || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", validId);

    if (updateErr) {
      throw updateErr;
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath("/komunitas");

    const kartuNama = kartu === "data_anak" ? "Data Anak (0–6 Tahun)" : "Data ATS (Anak Tidak Sekolah)";
    return {
      success: true,
      message: `Kartu ${kartuNama} berhasil ${enable ? "diaktifkan" : "dinonaktifkan"}.`,
    };
  } catch (err: any) {
    console.error("Error toggleKomunitasKartuLayananAction:", err);
    return {
      success: false,
      message: err.message || "Gagal mengubah kartu layanan komunitas.",
    };
  }
}

export interface KomunitasBerjenjangItem {
  id: string;
  nama: string;
  jenis: string;
  kecamatan: string;
  kelurahan: string;
  rw?: string | null;
  rt?: string | null;
  lokasi?: string;
  jumlahAnggota: number;
  kaderCount: number;
  pengurusCount: number;
  wargaCount: number;
  dataAnakCount: number;
}

export interface KelurahanHierarchyGroup {
  kelurahan: string;
  totalKomunitas: number;
  totalAnggota: number;
  totalDataAnak: number;
  komunitasList: KomunitasBerjenjangItem[];
}

export interface KecamatanHierarchyGroup {
  kecamatan: string;
  totalKomunitas: number;
  totalAnggota: number;
  totalDataAnak: number;
  kelurahanList: KelurahanHierarchyGroup[];
}

export interface HierarchicalActiveKomunitasSummary {
  totalKomunitasBeranggota: number;
  totalSeluruhAnggota: number;
  totalDataAnak: number;
  byJenis: {
    posyandu: { totalKomunitas: number; totalAnggota: number };
    satuan_paud: { totalKomunitas: number; totalAnggota: number };
    warga_kita: { totalKomunitas: number; totalAnggota: number };
  };
  kecamatanList: KecamatanHierarchyGroup[];
}

/**
 * Server Action: Mengambil data hierarki berjenjang komunitas yang sudah memiliki anggota dan jumlahnya
 */
export async function getHierarchicalActiveKomunitasAction(): Promise<{
  success: boolean;
  data?: HierarchicalActiveKomunitasSummary;
  message?: string;
}> {
  try {
    const adminClient = createAdminClient();
    const supabase = adminClient || (await createClient());

    // 1. Ambil seluruh anggota_komunitas yang approved
    const { data: rawMembers, error: memberErr } = await supabase
      .from("anggota_komunitas")
      .select("id, komunitas_id, peran, status")
      .eq("status", "approved");

    if (memberErr) {
      console.error("Error getHierarchicalActiveKomunitasAction memberErr:", memberErr);
      return {
        success: true,
        data: {
          totalKomunitasBeranggota: 0,
          totalSeluruhAnggota: 0,
          totalDataAnak: 0,
          byJenis: {
            posyandu: { totalKomunitas: 0, totalAnggota: 0 },
            satuan_paud: { totalKomunitas: 0, totalAnggota: 0 },
            warga_kita: { totalKomunitas: 0, totalAnggota: 0 },
          },
          kecamatanList: [],
        },
      };
    }

    if (!rawMembers || rawMembers.length === 0) {
      return {
        success: true,
        data: {
          totalKomunitasBeranggota: 0,
          totalSeluruhAnggota: 0,
          totalDataAnak: 0,
          byJenis: {
            posyandu: { totalKomunitas: 0, totalAnggota: 0 },
            satuan_paud: { totalKomunitas: 0, totalAnggota: 0 },
            warga_kita: { totalKomunitas: 0, totalAnggota: 0 },
          },
          kecamatanList: [],
        },
      };
    }

    // 2. Kumpulkan komunitas_id unik dan statistik peran
    const komStatsMap: Record<
      string,
      {
        total: number;
        kader: number;
        pengurus: number;
        warga: number;
      }
    > = {};

    for (const m of rawMembers) {
      const kId = m.komunitas_id;
      if (!kId) continue;
      if (!komStatsMap[kId]) {
        komStatsMap[kId] = { total: 0, kader: 0, pengurus: 0, warga: 0 };
      }
      komStatsMap[kId].total += 1;

      const pLower = (m.peran || "").toLowerCase();
      if (
        pLower.includes("kader") ||
        pLower.includes("medis") ||
        pLower.includes("nakes") ||
        pLower.includes("bidan")
      ) {
        komStatsMap[kId].kader += 1;
      } else if (
        pLower.includes("pengurus") ||
        pLower.includes("admin") ||
        pLower.includes("ketua") ||
        pLower.includes("pengelola") ||
        pLower.includes("pimpinan") ||
        pLower.includes("kepala")
      ) {
        komStatsMap[kId].pengurus += 1;
      } else {
        komStatsMap[kId].warga += 1;
      }
    }

    const activeKomIds = Object.keys(komStatsMap);

    // 3. Ambil data anak per komunitas
    const { data: rawChildren } = activeKomIds.length > 0
      ? await supabase
        .from("data_anak")
        .select("komunitas_id")
        .in("komunitas_id", activeKomIds)
      : { data: [] };

    const dataAnakCountMap: Record<string, number> = {};
    if (rawChildren) {
      for (const ch of rawChildren) {
        if (ch.komunitas_id) {
          dataAnakCountMap[ch.komunitas_id] =
            (dataAnakCountMap[ch.komunitas_id] || 0) + 1;
        }
      }
    }

    // 4. Ambil detail komunitas dari tabel komunitas
    const { data: dbKomList } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, lokasi, deskripsi")
      .in("id", activeKomIds);

    const dbKomMap = new Map((dbKomList || []).map((k) => [k.id, k]));

    // 5. Susun array KomunitasBerjenjangItem
    const allActiveItems: KomunitasBerjenjangItem[] = [];
    let totalPosyanduKom = 0;
    let totalPosyanduAnggota = 0;
    let totalPaudKom = 0;
    let totalPaudAnggota = 0;
    let totalWargaKom = 0;
    let totalWargaAnggota = 0;
    let totalGlobalDataAnak = 0;

    for (const kId of activeKomIds) {
      const stats = komStatsMap[kId];
      let kom: any = dbKomMap.get(kId);

      if (!kom) {
        const seed = findOrGenerateKomunitasSeed(kId);
        if (seed) {
          kom = {
            id: kId,
            nama: seed.nama,
            jenis: seed.jenis,
            kecamatan: seed.kecamatan,
            kelurahan: seed.kelurahan,
            rw: seed.rw,
            rt: seed.rt,
            lokasi: seed.lokasi,
            deskripsi: (seed as any)?.deskripsi || null,
          };
        }
      }

      const meta = extractKomunitasMetadata(kom || { id: kId });
      let itemNama = kom?.nama || "Komunitas Tegal";
      const itemJenis = kom?.jenis || "posyandu";
      if (itemJenis === "posyandu") {
        const isBerjenjangItem =
          (itemNama || "").toLowerCase().includes("komunitas posyandu") ||
          (itemNama || "").toLowerCase().startsWith("komunitas") ||
          (typeof kId === "string" && kId.startsWith("kom-posyandu-")) ||
          isKomunitasBerjenjangPosyandu(kId);

        if (isBerjenjangItem) {
          itemNama = (itemNama || "").replace(/^(posyandu\s+)+(komunitas\s+posyandu)/i, "$2");
        } else {
          const coreName = extractCorePosyanduName(itemNama);
          if (coreName) itemNama = `Posyandu ${coreName}`;
        }
      }

      const rawKec = meta.kecamatan || kom?.kecamatan || "Kota Tegal";
      const rawKel = meta.kelurahan || kom?.kelurahan || "Umum";
      const childCount = dataAnakCountMap[kId] || 0;
      totalGlobalDataAnak += childCount;

      if (itemJenis === "posyandu") {
        totalPosyanduKom += 1;
        totalPosyanduAnggota += stats.total;
      } else if (itemJenis === "satuan_paud") {
        totalPaudKom += 1;
        totalPaudAnggota += stats.total;
      } else {
        totalWargaKom += 1;
        totalWargaAnggota += stats.total;
      }

      allActiveItems.push({
        id: kId,
        nama: itemNama,
        jenis: itemJenis,
        kecamatan: rawKec,
        kelurahan: rawKel,
        rw: kom?.rw || meta.rw || null,
        rt: kom?.rt || meta.rt || null,
        lokasi: kom?.lokasi || "Kota Tegal",
        jumlahAnggota: stats.total,
        kaderCount: stats.kader,
        pengurusCount: stats.pengurus,
        wargaCount: stats.warga,
        dataAnakCount: childCount,
      });
    }

    // 6. Urutkan item dari jumlah anggota terbanyak
    allActiveItems.sort((a, b) => b.jumlahAnggota - a.jumlahAnggota);

    // 7. Kelompokkan secara berjenjang (Kecamatan -> Kelurahan -> Komunitas)
    const kecamatanMap: Record<string, Record<string, KomunitasBerjenjangItem[]>> = {};

    for (const item of allActiveItems) {
      const kec = item.kecamatan || "Kota Tegal";
      const kel = item.kelurahan || "Umum";

      if (!kecamatanMap[kec]) {
        kecamatanMap[kec] = {};
      }
      if (!kecamatanMap[kec][kel]) {
        kecamatanMap[kec][kel] = [];
      }
      kecamatanMap[kec][kel].push(item);
    }

    // Standar urutan 4 kecamatan Kota Tegal
    const standardKecList = ["Tegal Timur", "Tegal Barat", "Tegal Selatan", "Margadana"];
    const allFoundKecNames = Object.keys(kecamatanMap).sort((a, b) => {
      const idxA = standardKecList.indexOf(a);
      const idxB = standardKecList.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

    const kecamatanHierarchy: KecamatanHierarchyGroup[] = allFoundKecNames.map(
      (kecName) => {
        const kelMap = kecamatanMap[kecName];
        const kelNames = Object.keys(kelMap).sort((a, b) => a.localeCompare(b));

        let kecTotalKom = 0;
        let kecTotalAnggota = 0;
        let kecTotalDataAnak = 0;

        const kelurahanList: KelurahanHierarchyGroup[] = kelNames.map((kelName) => {
          const list = kelMap[kelName];
          const kelTotalKom = list.length;
          const kelTotalAnggota = list.reduce(
            (sum, it) => sum + it.jumlahAnggota,
            0
          );
          const kelTotalDataAnak = list.reduce(
            (sum, it) => sum + it.dataAnakCount,
            0
          );

          kecTotalKom += kelTotalKom;
          kecTotalAnggota += kelTotalAnggota;
          kecTotalDataAnak += kelTotalDataAnak;

          return {
            kelurahan: kelName,
            totalKomunitas: kelTotalKom,
            totalAnggota: kelTotalAnggota,
            totalDataAnak: kelTotalDataAnak,
            komunitasList: list,
          };
        });

        return {
          kecamatan: kecName,
          totalKomunitas: kecTotalKom,
          totalAnggota: kecTotalAnggota,
          totalDataAnak: kecTotalDataAnak,
          kelurahanList,
        };
      }
    );

    return {
      success: true,
      data: {
        totalKomunitasBeranggota: allActiveItems.length,
        totalSeluruhAnggota: rawMembers.length,
        totalDataAnak: totalGlobalDataAnak,
        byJenis: {
          posyandu: { totalKomunitas: totalPosyanduKom, totalAnggota: totalPosyanduAnggota },
          satuan_paud: { totalKomunitas: totalPaudKom, totalAnggota: totalPaudAnggota },
          warga_kita: { totalKomunitas: totalWargaKom, totalAnggota: totalWargaAnggota },
        },
        kecamatanList: kecamatanHierarchy,
      },
    };
  } catch (err: any) {
    console.error("Error getHierarchicalActiveKomunitasAction:", err);
    return {
      success: false,
      data: {
        totalKomunitasBeranggota: 0,
        totalSeluruhAnggota: 0,
        totalDataAnak: 0,
        byJenis: {
          posyandu: { totalKomunitas: 0, totalAnggota: 0 },
          satuan_paud: { totalKomunitas: 0, totalAnggota: 0 },
          warga_kita: { totalKomunitas: 0, totalAnggota: 0 },
        },
        kecamatanList: [],
      },
      message: err.message || "Gagal memuat hierarki komunitas beranggota.",
    };
  }
}

import type { KontakKomunitasDetail } from "@/types/database";

/**
 * Server Action: Mengupdate Informasi Resmi & Operasional (Alamat Lokasi, Jadwal, Profil & Visi, dan Kontak Kader 6 Bidang)
 * Khusus Super Admin atau Admin / Pengurus / Kader Resmi Komunitas Terkait
 */
export async function updateKomunitasInformasiOperasional({
  komunitasId,
  lokasi,
  cakupan_wilayah,
  jadwal,
  deskripsi,
  kontakDetail,
}: {
  komunitasId: string;
  lokasi?: string;
  cakupan_wilayah?: string;
  jadwal?: string;
  deskripsi?: string;
  kontakDetail: KontakKomunitasDetail;
}): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk memperbarui data.",
      };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const userProfileCtx = {
      ...profile,
      id: user.id,
      email: profile?.email || user.email,
      nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    };
    const isSuperAdmin = checkIsSuperAdmin(userProfileCtx);
    const isUserAdminPusat = checkIsAdminPusat(userProfileCtx);
    const isSuperOrAdminPusat = isSuperAdmin || isUserAdminPusat;
    const dbKomunitasId = toValidUUID(komunitasId);

    // Cek wewenang Admin, Pengurus, Kader jika bukan Super Admin / Admin Pusat
    let hasAdminAuth = isSuperOrAdminPusat;
    if (!hasAdminAuth) {
      const { data: myMembership } = await supabase
        .from("anggota_komunitas")
        .select("peran, status")
        .eq("user_id", user.id)
        .eq("komunitas_id", dbKomunitasId)
        .eq("status", "approved")
        .maybeSingle();

      if (myMembership && isRoleAdmin(myMembership.peran)) {
        hasAdminAuth = true;
      }

      // Cek hierarki admin wilayah (Admin RT/RW/Kelurahan/Kecamatan/Kota)
      if (!hasAdminAuth) {
        const { data: userAdminMemberships } = await supabase
          .from("anggota_komunitas")
          .select("komunitas_id, peran, status")
          .eq("user_id", user.id)
          .eq("status", "approved");

        const approvedAdminMemberships = (userAdminMemberships || []).filter((m) =>
          isRoleAdmin(m.peran)
        );

        if (approvedAdminMemberships.length > 0) {
          const { data: targetKom } = await supabase
            .from("komunitas")
            .select("id, nama, jenis, kecamatan, kelurahan, rw, rt")
            .eq("id", dbKomunitasId)
            .maybeSingle();

          const targetData = targetKom || findOrGenerateKomunitasSeed(komunitasId);
          if (targetData) {
            const pageMeta = extractKomunitasMetadata(targetData);

            const adminKomIds = Array.from(
              new Set(approvedAdminMemberships.map((m) => m.komunitas_id).filter(Boolean))
            );
            const { data: allKomunitas } =
              adminKomIds.length > 0
                ? await supabase
                    .from("komunitas")
                    .select("id, nama, jenis, kecamatan, kelurahan, rw, rt")
                    .in("id", adminKomIds)
                : { data: [] };

            const komMap = new Map((allKomunitas || []).map((k) => [k.id, k]));

            for (const ca of approvedAdminMemberships) {
              const caKom = komMap.get(ca.komunitas_id) || findOrGenerateKomunitasSeed(ca.komunitas_id);
              const caMeta = extractKomunitasMetadata(caKom || { id: ca.komunitas_id });

              // Admin Kota / Kecamatan
              if (caMeta.kec === pageMeta.kec && !caMeta.hasKel && !caMeta.hasRw && !caMeta.hasRt) {
                hasAdminAuth = true;
                break;
              }
              // Admin Kelurahan
              if (caMeta.kec === pageMeta.kec && caMeta.kel === pageMeta.kel && !caMeta.hasRw && !caMeta.hasRt) {
                hasAdminAuth = true;
                break;
              }
              // Admin RW
              if (caMeta.kec === pageMeta.kec && caMeta.kel === pageMeta.kel && caMeta.rw === pageMeta.rw && !caMeta.hasRt) {
                hasAdminAuth = true;
                break;
              }
              // Admin RT
              if (caMeta.kec === pageMeta.kec && caMeta.kel === pageMeta.kel && caMeta.rw === pageMeta.rw && caMeta.rt === pageMeta.rt) {
                hasAdminAuth = true;
                break;
              }
            }
          }
        }
      }
    }

    if (!hasAdminAuth) {
      return {
        success: false,
        message:
          "Akses ditolak: Hanya Admin, Pengurus, Kader atau Super Admin yang berhak mengedit Informasi & Operasional.",
      };
    }

    // Pastikan komunitas sudah ada di database atau buat fallback seed
    const seedItem = findOrGenerateKomunitasSeed(komunitasId);
    if (cakupan_wilayah !== undefined) {
      kontakDetail.cakupan_wilayah = cakupan_wilayah.trim();
    }
    const serializedKontak = JSON.stringify(kontakDetail);

    const updatePayload: Record<string, any> = {
      id: dbKomunitasId,
      nama: seedItem?.nama || "Komunitas",
      nama_komunitas: seedItem?.nama || "Komunitas",
      jenis: seedItem?.jenis || "posyandu",
      jenis_komunitas: seedItem?.jenis || "posyandu",
      kecamatan: seedItem?.kecamatan || "Kota Tegal",
      kelurahan: seedItem?.kelurahan || "Semua Kelurahan",
      lokasi: lokasi?.trim() || seedItem?.lokasi || "Kota Tegal",
      jadwal: jadwal?.trim() || null,
      deskripsi: deskripsi?.trim() || null,
      kontak: serializedKontak,
      updated_at: new Date().toISOString(),
    };

    const { error: upsertErr } = await supabase
      .from("komunitas")
      .upsert(updatePayload, { onConflict: "id" });

    if (upsertErr) {
      throw upsertErr;
    }

    // Jika komunitas posyandu, otomatis sinkronkan seluruh anggotanya ke Warga Kita dan Posyandu Berjenjang
    if (seedItem?.jenis === "posyandu" || updatePayload.jenis === "posyandu") {
      try {
        await syncPosyanduCoverageToAllMembers(dbKomunitasId);
      } catch (syncMembersErr) {
        console.warn("Notice: syncPosyanduCoverageToAllMembers error:", syncMembersErr);
      }
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath("/komunitas");
    revalidatePath("/profil");

    return {
      success: true,
      message: "Informasi & Operasional berhasil disimpan!",
    };
  } catch (err: any) {
    console.error("Error updateKomunitasInformasiOperasional:", err);
    return {
      success: false,
      message: err.message || "Gagal menyimpan informasi operasional.",
    };
  }
}

export interface PaudKomunitasMemberSummary {
  id: string;
  rawId: string;
  nama: string;
  npsn?: string;
  jenisInstitusi: string;
  kecamatan: string;
  kelurahan: string;
  lokasi: string;
  kontak?: string;
  jadwal?: string;
  deskripsi?: string;
  totalAnggota: number;
  jumlahKepalaSekolah: number;
  jumlahGuru: number;
  jumlahOrangTua: number;
  jumlahKomite: number;
  jumlahLainnya: number;
  statusKeanggotaan: "sudah_beranggota" | "belum_beranggota";
  adminName?: string | null;
  adminRole?: string | null;
  sampleMembers?: {
    id: string;
    nama: string;
    peran: string;
    avatar_url?: string | null;
  }[];
}

export interface PaudKomunitasRekapTableData {
  summary: {
    totalLembaga: number;
    totalSudahBeranggota: number;
    totalBelumBeranggota: number;
    totalSeluruhAnggota: number;
    totalKepalaSekolah: number;
    totalGuru: number;
    totalOrangTua: number;
    totalKomite: number;
    totalLainnya: number;
    byJenisInstitusi: Record<
      string,
      { totalLembaga: number; sudahBeranggota: number; totalAnggota: number }
    >;
    byKecamatan: Record<
      string,
      { totalLembaga: number; sudahBeranggota: number; totalAnggota: number }
    >;
  };
  items: PaudKomunitasMemberSummary[];
}

/**
 * Server Action: Mengambil data tabel rekap keanggotaan 219 Satuan PAUD & PKBM Kota Tegal
 * dengan rincian peran (Kepala Sekolah, Guru PAUD, Orang Tua, Komite, dll) serta status keanggotaan.
 */
export async function getPaudKomunitasRekapTableAction(): Promise<{
  success: boolean;
  message?: string;
  data?: PaudKomunitasRekapTableData;
}> {
  try {
    const supabase = await createClient();

    // 1. Ambil seluruh anggota_komunitas yang approved
    const { data: rawMembers, error: memberErr } = await supabase
      .from("anggota_komunitas")
      .select("id, komunitas_id, user_id, peran, status, created_at")
      .eq("status", "approved");

    if (memberErr) {
      console.warn("Query anggota_komunitas error:", memberErr.message);
    }

    const membersList = rawMembers || [];

    // 2. Ambil profile user terkait
    const userIds = Array.from(
      new Set(membersList.map((m) => m.user_id).filter(Boolean))
    );
    const { data: profilesData } =
      userIds.length > 0
        ? await supabase
          .from("profiles")
          .select("id, nama_lengkap, email, avatar_url")
          .in("id", userIds)
        : { data: [] };

    const profileMap = new Map<string, any>(
      (profilesData || []).map((p: any) => [p.id, p])
    );

    // 3. Ambil data komunitas di DB jika ada
    const { data: dbPaudKomunitas } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, kecamatan, kelurahan, lokasi, kontak, jadwal, deskripsi")
      .eq("jenis", "satuan_paud");

    // 4. Kumpulkan anggota berdasarkan komunitas_id
    const membersByKomId: Record<string, any[]> = {};
    membersList.forEach((m) => {
      const kId = m.komunitas_id;
      if (!kId) return;
      if (!membersByKomId[kId]) {
        membersByKomId[kId] = [];
      }
      membersByKomId[kId].push(m);
    });

    // 5. Agregasi setiap 219 Master Satuan PAUD & PKBM
    const summaryByJenis: Record<
      string,
      { totalLembaga: number; sudahBeranggota: number; totalAnggota: number }
    > = {};
    const summaryByKec: Record<
      string,
      { totalLembaga: number; sudahBeranggota: number; totalAnggota: number }
    > = {};

    const items: PaudKomunitasMemberSummary[] = RAW_PAUD_PKBM_TEGAL.map(
      (item) => {
        const rawId = item.id || `kom-paud-${slugify(item.kecamatan)}-${slugify(item.kelurahan)}-${slugify(item.nama)}`;
        const validId = toValidUUID(rawId);

        // Kumpulkan candidate IDs yang mungkin match
        const matchingDbKoms = (dbPaudKomunitas || []).filter((k: any) => {
          if (k.id === item.id) return true;
          const kNama = (k.nama || "").toLowerCase().trim();
          const itNama = item.nama.toLowerCase().trim();
          const kKel = (k.kelurahan || "").toLowerCase().trim();
          const itKel = (item.kelurahan || "").toLowerCase().trim();
          return kNama === itNama && (kKel === itKel || !kKel || !itKel);
        });

        const candidateIds = new Set<string>([
          rawId,
          validId,
          item.id || "",
          ...matchingDbKoms.map((k: any) => k.id),
        ]);

        // Temukan seluruh anggota yang terdaftar di kandidat ID ini
        const matchedMembers: any[] = [];
        const seenMemberIds = new Set<string>();

        candidateIds.forEach((cid) => {
          if (!cid) return;
          const group = membersByKomId[cid] || [];
          group.forEach((gm) => {
            if (!seenMemberIds.has(gm.id)) {
              seenMemberIds.add(gm.id);
              matchedMembers.push(gm);
            }
          });
        });

        // Hitung rincian peran
        let jumlahKepalaSekolah = 0;
        let jumlahGuru = 0;
        let jumlahOrangTua = 0;
        let jumlahKomite = 0;
        let jumlahLainnya = 0;
        let adminName: string | null = null;
        let adminRole: string | null = null;

        const sampleMembers: {
          id: string;
          nama: string;
          peran: string;
          avatar_url?: string | null;
        }[] = [];

        matchedMembers.forEach((m) => {
          const prof = profileMap.get(m.user_id);
          const name =
            prof?.nama_lengkap || prof?.email || "Anggota Terdaftar";
          const pLower = (m.peran || "").toLowerCase().trim();

          if (
            pLower.includes("kepala") ||
            pLower.includes("pimpinan") ||
            pLower.includes("pengelola") ||
            pLower.includes("direktur")
          ) {
            jumlahKepalaSekolah += 1;
            if (!adminName) {
              adminName = name;
              adminRole = m.peran;
            }
          } else if (
            pLower.includes("guru") ||
            pLower.includes("pendidik") ||
            pLower.includes("tutor") ||
            pLower.includes("pengajar") ||
            pLower.includes("fasilitator")
          ) {
            jumlahGuru += 1;
          } else if (
            pLower.includes("orangtua") ||
            pLower.includes("orang tua") ||
            pLower.includes("wali") ||
            pLower.includes("ayah") ||
            pLower.includes("ibu") ||
            pLower.includes("bunda")
          ) {
            jumlahOrangTua += 1;
          } else if (pLower.includes("komite")) {
            jumlahKomite += 1;
          } else {
            jumlahLainnya += 1;
            if (
              !adminName &&
              (pLower.includes("admin") || pLower.includes("pengurus"))
            ) {
              adminName = name;
              adminRole = m.peran;
            }
          }

          if (sampleMembers.length < 8) {
            sampleMembers.push({
              id: m.id,
              nama: name,
              peran: m.peran || "Anggota",
              avatar_url: prof?.avatar_url || null,
            });
          }
        });

        const totalAnggota = matchedMembers.length;
        const statusKeanggotaan: "sudah_beranggota" | "belum_beranggota" =
          totalAnggota > 0 ? "sudah_beranggota" : "belum_beranggota";

        // Tentukan jenis institusi
        let jenisInstitusi = item.jenis_institusi || "PAUD";
        if (!item.jenis_institusi) {
          const upperNama = item.nama.toUpperCase();
          if (upperNama.startsWith("TK ")) jenisInstitusi = "TK";
          else if (upperNama.startsWith("KB ")) jenisInstitusi = "KB";
          else if (upperNama.startsWith("RA ")) jenisInstitusi = "RA";
          else if (upperNama.startsWith("PKBM ")) jenisInstitusi = "PKBM";
          else if (upperNama.startsWith("TPA ")) jenisInstitusi = "TPA";
          else if (upperNama.startsWith("SPS ") || upperNama.startsWith("POS PAUD")) jenisInstitusi = "SPS";
          else if (upperNama.startsWith("SKB ")) jenisInstitusi = "SKB";
        }

        // Agregasi per jenis
        if (!summaryByJenis[jenisInstitusi]) {
          summaryByJenis[jenisInstitusi] = {
            totalLembaga: 0,
            sudahBeranggota: 0,
            totalAnggota: 0,
          };
        }
        summaryByJenis[jenisInstitusi].totalLembaga += 1;
        if (totalAnggota > 0) {
          summaryByJenis[jenisInstitusi].sudahBeranggota += 1;
          summaryByJenis[jenisInstitusi].totalAnggota += totalAnggota;
        }

        // Agregasi per kecamatan
        const kec = item.kecamatan || "Kota Tegal";
        if (!summaryByKec[kec]) {
          summaryByKec[kec] = {
            totalLembaga: 0,
            sudahBeranggota: 0,
            totalAnggota: 0,
          };
        }
        summaryByKec[kec].totalLembaga += 1;
        if (totalAnggota > 0) {
          summaryByKec[kec].sudahBeranggota += 1;
          summaryByKec[kec].totalAnggota += totalAnggota;
        }

        return {
          id: validId,
          rawId,
          nama: item.nama,
          npsn: item.npsn,
          jenisInstitusi,
          kecamatan: item.kecamatan,
          kelurahan: item.kelurahan,
          lokasi: item.lokasi || `${item.kelurahan}, ${item.kecamatan}, Kota Tegal`,
          kontak: item.kontak,
          jadwal: item.jadwal,
          deskripsi: item.deskripsi,
          totalAnggota,
          jumlahKepalaSekolah,
          jumlahGuru,
          jumlahOrangTua,
          jumlahKomite,
          jumlahLainnya,
          statusKeanggotaan,
          adminName,
          adminRole,
          sampleMembers,
        };
      }
    );

    // Hitung total ringkasan global
    const totalLembaga = items.length;
    const totalSudahBeranggota = items.filter(
      (i) => i.statusKeanggotaan === "sudah_beranggota"
    ).length;
    const totalBelumBeranggota = totalLembaga - totalSudahBeranggota;
    const totalSeluruhAnggota = items.reduce(
      (sum, i) => sum + i.totalAnggota,
      0
    );
    const totalKepalaSekolah = items.reduce(
      (sum, i) => sum + i.jumlahKepalaSekolah,
      0
    );
    const totalGuru = items.reduce((sum, i) => sum + i.jumlahGuru, 0);
    const totalOrangTua = items.reduce((sum, i) => sum + i.jumlahOrangTua, 0);
    const totalKomite = items.reduce((sum, i) => sum + i.jumlahKomite, 0);
    const totalLainnya = items.reduce((sum, i) => sum + i.jumlahLainnya, 0);

    return {
      success: true,
      data: {
        summary: {
          totalLembaga,
          totalSudahBeranggota,
          totalBelumBeranggota,
          totalSeluruhAnggota,
          totalKepalaSekolah,
          totalGuru,
          totalOrangTua,
          totalKomite,
          totalLainnya,
          byJenisInstitusi: summaryByJenis,
          byKecamatan: summaryByKec,
        },
        items,
      },
    };
  } catch (err: any) {
    console.error("Error getPaudKomunitasRekapTableAction:", err);
    return {
      success: false,
      message: err.message || "Gagal memuat rekap tabel komunitas PAUD & PKBM.",
    };
  }
}

/**
 * Server Action: Sinkronkan seluruh anggota posyandu aktif ke Komunitas Warga Kita (RT, RW, Kelurahan, Kecamatan, Kota)
 * dan Komunitas Posyandu Berjenjang (Kelurahan, Kecamatan, Kota Tegal).
 */
export async function syncAllPosyanduMembersAction(): Promise<{
  success: boolean;
  totalMembers: number;
  totalSynced: number;
  message: string;
}> {
  return syncAllPosyanduMembers();
}

