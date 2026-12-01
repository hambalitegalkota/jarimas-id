"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { DataAnakSchema } from "@/lib/zod-schemas";
import { toValidUUID, isSuperAdmin as checkIsSuperAdmin, isAdminPusat as checkIsAdminPusat, isSuperOrAdminPusat, isRoleAdmin, maskNama } from "@/lib/utils";
import { toValidKomunitasUUID } from "@/lib/community-slugs";
import { extractKomunitasMetadata } from "@/lib/admin-helpers";
import { findOrGenerateKomunitasSeed, isKomunitasBerjenjangPosyandu } from "@/lib/constants/tegal-data";
import {
  serializeDataAnakAlasan,
  parseDataAnakDetails,
  isDataAnakMatchingKomunitas,
  isDataAtsRecord,
  isDummyDataAnak,
  isSchoolNameMatching,
  cleanBaseSchoolName,
  extractSchoolLevel,
  generateChildIdentityKey,
  extractSchoolNumberToken,
  isKomunitasLayananPaud,
  findPosyanduForChild,
  findPaudForChild,
  normalizeWilayah,
} from "@/lib/data-anak-helpers";
import { RAW_PAUD_PKBM_TEGAL } from "@/lib/constants/seed-paud-tegal";
import { SEED_RA_SYIARUL_ISLAM_STUDENTS } from "@/lib/constants/seed-ra-students";
import type {
  DataAnakItem,
  DdksRecord,
  JenisKomunitas,
} from "@/types/database";
import { invalidateRekapDataAnakCache } from "@/app/actions/rekap-data-anak";
import { invalidateCekProgresCache } from "@/app/actions/cek-progres";
import {
  withServerIdempotency,
  normalizeIdentityPart,
  isMatchingChildIdentity,
} from "@/lib/submission-guard";

const DATA_ANAK_COUNT_COLUMNS =
  "id,nama_lengkap,nama_sekolah,is_sekolah,alasan_sekolah,komunitas_id,status_approval,is_updated_by_paud,terakhir_diperbarui_at,diperbarui_oleh,created_at";

const DATA_ANAK_FULL_COLUMNS =
  "id,nama_lengkap,tanggal_lahir,jenis_kelamin,nama_orangtua,nomor_hp,tinggal_bersama,jarak_rumah_km,is_sekolah,nama_sekolah,alasan_sekolah,komunitas_id,status_approval,validated_by,validated_at,is_updated_by_paud,terakhir_diperbarui_at,diperbarui_oleh,created_by,created_at,updated_at";

let cachedTegalCityDataAnak: {
  timestamp: number;
  countOnly: boolean;
  data: any[];
} | null = null;
const CACHE_TEGAL_CITY_TTL_MS = 60 * 1000; // 60 detik

async function fetchPaginatedDataAnakSlice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  selectFields: string,
  filterMode: "sekolah" | "non_sekolah_kk"
): Promise<any[]> {
  const CHUNK_SIZE = 1000;
  const MAX_PAGES = 20;
  const rows: any[] = [];

  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * CHUNK_SIZE;
    const to = from + CHUNK_SIZE - 1;
    let q = supabase
      .from("data_anak")
      .select(selectFields)
      .neq("status_approval", "deleted");

    if (filterMode === "sekolah") {
      q = q.eq("is_sekolah", true);
    } else {
      q = q.eq("is_sekolah", false).ilike("alasan_sekolah", "%[KK_KAB:%");
    }

    const { data: chunk, error } = await q
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      throw error;
    }
    if (!chunk || chunk.length === 0) {
      break;
    }
    rows.push(...chunk);
    if (chunk.length < CHUNK_SIZE) {
      break;
    }
  }

  return rows;
}

async function fetchAllNonAtsChildrenCached(
  supabase: Awaited<ReturnType<typeof createClient>>,
  selectFields: string,
  countOnly: boolean
): Promise<any[]> {
  if (
    cachedTegalCityDataAnak &&
    Date.now() - cachedTegalCityDataAnak.timestamp < CACHE_TEGAL_CITY_TTL_MS &&
    cachedTegalCityDataAnak.data.length > 0 &&
    (!cachedTegalCityDataAnak.countOnly || countOnly)
  ) {
    return cachedTegalCityDataAnak.data;
  }

  const [sekolahRows, balitaNonSekolahRows] = await Promise.all([
    fetchPaginatedDataAnakSlice(supabase, selectFields, "sekolah"),
    fetchPaginatedDataAnakSlice(supabase, selectFields, "non_sekolah_kk"),
  ]);

  const mergedMap = new Map<string, any>();
  for (const row of sekolahRows) {
    mergedMap.set(row.id, row);
  }
  for (const row of balitaNonSekolahRows) {
    if (!mergedMap.has(row.id)) {
      mergedMap.set(row.id, row);
    }
  }
  const merged = Array.from(mergedMap.values());

  if (merged.length > 0) {
    cachedTegalCityDataAnak = {
      timestamp: Date.now(),
      countOnly,
      data: merged,
    };
  }

  return merged;
}

export async function invalidateTegalCityDataAnakCache() {
  cachedTegalCityDataAnak = null;
}

async function triggerDataAnakCacheInvalidation() {
  try {
    cachedTegalCityDataAnak = null;
    await Promise.allSettled([
      invalidateRekapDataAnakCache(),
      invalidateCekProgresCache(),
    ]);
  } catch (err) {
    console.warn("Cache invalidation warning:", err);
  }
}

/**
 * Server Action: Menyimpan Data Anak Baru beserta Record DDKS Awal
 */
function parseUsiaToDate(usiaStr?: string | null, tanggalLahirStr?: string | null): string {
  if (tanggalLahirStr && tanggalLahirStr.includes("-") && tanggalLahirStr.length >= 8) {
    return tanggalLahirStr;
  }
  
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  const raw = (usiaStr || tanggalLahirStr || "0").toString().trim();
  if (raw === "24>" || raw === ">24" || raw.includes(">")) {
    return `${currentYear - 25}-01-01`;
  }

  // Cek apakah ada format "X Tahun Y Bulan" atau "X Tahun" atau "Y Bulan"
  const tahunMatch = raw.match(/(\d+)\s*(?:thn|tahun)/i);
  const bulanMatch = raw.match(/(\d+)\s*(?:bln|bulan)/i);

  if (tahunMatch || bulanMatch) {
    const years = tahunMatch ? parseInt(tahunMatch[1], 10) : 0;
    const months = bulanMatch ? parseInt(bulanMatch[1], 10) : 0;
    const d = new Date(now);
    d.setFullYear(d.getFullYear() - years);
    d.setMonth(d.getMonth() - months);
    const yStr = d.getFullYear();
    const mStr = String(d.getMonth() + 1).padStart(2, "0");
    const dStr = String(d.getDate()).padStart(2, "0");
    return `${yStr}-${mStr}-${dStr}`;
  }

  const ageNum = parseInt(raw, 10);
  if (!isNaN(ageNum)) {
    const birthYear = currentYear - Math.max(0, ageNum);
    const mStr = String(currentMonth).padStart(2, "0");
    const dStr = String(currentDay).padStart(2, "0");
    return `${birthYear}-${mStr}-${dStr}`;
  }

  return `${currentYear}-${String(currentMonth).padStart(2, "0")}-${String(currentDay).padStart(2, "0")}`;
}

export async function createDataAnak(formData: FormData): Promise<{
  success: boolean;
  message: string;
  dataId?: string;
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
        message: "Silakan masuk terlebih dahulu untuk menambahkan data anak.",
      };
    }

    const komunitasId = formData.get("komunitasId")?.toString();
    const jenisKomunitas = (formData.get("jenisKomunitas")?.toString() ||
      "warga_kita") as JenisKomunitas;
    const komunitasNama = formData.get("komunitasNama")?.toString() || "";

    if (!komunitasId) {
      return {
        success: false,
        message: "Komunitas tujuan tidak valid.",
      };
    }

    // Verifikasi otorisasi: Hanya Admin Komunitas / Super Admin / Admin Pusat yang berhak menambah data anak
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const isSuperOrPusat = isSuperOrAdminPusat({
      ...profile,
      id: user.id,
      email: profile?.email || user.email,
      nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    });

    if (!isSuperOrPusat) {
      const validTargetKomId = toValidKomunitasUUID(komunitasId);
      const { data: member } = await supabase
        .from("anggota_komunitas")
        .select("peran, status")
        .eq("user_id", user.id)
        .eq("komunitas_id", validTargetKomId)
        .eq("status", "approved")
        .maybeSingle();

      const roleLower = (member?.peran || "").toLowerCase();
      const isCommunityAdmin =
        isRoleAdmin(roleLower) ||
        roleLower.includes("admin") ||
        roleLower.includes("kepala") ||
        roleLower.includes("guru") ||
        roleLower.includes("pendidik") ||
        roleLower.includes("tutor") ||
        roleLower.includes("pengelola") ||
        roleLower.includes("pengurus") ||
        roleLower.includes("kader") ||
        roleLower.includes("pimpinan") ||
        roleLower.includes("ketua");

      if (!member || member.status !== "approved" || !isCommunityAdmin) {
        return {
          success: false,
          message:
            "Akses ditolak: Hanya Admin Komunitas yang memiliki wewenang untuk menambahkan data anak.",
        };
      }
    }

    const namaLengkap = formData.get("namaLengkap")?.toString() || "";
    const usia = formData.get("usia")?.toString() || "";
    const tanggalLahirInput = formData.get("tanggalLahir")?.toString() || "";
    const tanggalLahir = parseUsiaToDate(usia, tanggalLahirInput);
    const jenisKelamin = formData.get("jenisKelamin")?.toString() || "L";
    const namaOrangtua = formData.get("namaOrangtua")?.toString() || "";
    const nomorHp = formData.get("nomorHp")?.toString() || "";
    const tinggalBersama = formData.get("tinggalBersama")?.toString() || "Orang Tua";
    const jarakRumahKm = parseFloat(
      formData.get("jarakRumahKm")?.toString() || "0"
    );

    // Alamat Sesuai KK
    const kkKabupaten = formData.get("kkKabupaten")?.toString()?.trim() || "Kota Tegal";
    const kkKecamatan = formData.get("kkKecamatan")?.toString()?.trim() || "";
    const kkKelurahan = formData.get("kkKelurahan")?.toString()?.trim() || "";
    const kkRw = formData.get("kkRw")?.toString()?.trim() || "";
    const kkRt = formData.get("kkRt")?.toString()?.trim() || "";
    const kkJalan = formData.get("kkJalan")?.toString()?.trim() || "";

    // Alamat Domisili
    const domisiliKabupaten =
      formData.get("domisiliKabupaten")?.toString()?.trim() || "Kota Tegal";
    const domisiliKecamatan = formData.get("domisiliKecamatan")?.toString()?.trim() || "";
    const domisiliKelurahan = formData.get("domisiliKelurahan")?.toString()?.trim() || "";
    const domisiliRw = formData.get("domisiliRw")?.toString()?.trim() || "";
    const domisiliRt = formData.get("domisiliRt")?.toString()?.trim() || "";
    const domisiliJalan = formData.get("domisiliJalan")?.toString()?.trim() || "";

    // Verifikasi jenis komunitas dari database: Satuan PAUD, PKBM Star of Tomorrow, dan SKB Kota Tegal berhak mendaftarkan peserta didik PAUD
    const validKomId = toValidKomunitasUUID(komunitasId);
    const { data: dbKom } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, jenis_institusi")
      .eq("id", validKomId)
      .maybeSingle();

    const isPaudKomunitas = isKomunitasLayananPaud(dbKom, komunitasNama, jenisKomunitas);

    const isSekolah = isPaudKomunitas;
    const namaSekolah = isPaudKomunitas
      ? (dbKom?.nama || komunitasNama || "Satuan PAUD")
      : "Belum Sekolah";
    let rawAlasanSekolah = formData.get("alasanSekolah")?.toString()?.trim() || "";

    if (isPaudKomunitas) {
      if (!rawAlasanSekolah) {
        rawAlasanSekolah = "Sudah Usia PAUD";
      }
    } else {
      if (!rawAlasanSekolah) {
        rawAlasanSekolah = "Belum Wajib (Masih Balita)";
      }
    }

    // Serialisasi Alamat KK & Domisili ke dalam alasan_sekolah
    const formattedAlasan = serializeDataAnakAlasan({
      alasanSekolah: rawAlasanSekolah,
      kkKabupaten,
      kkKecamatan,
      kkKelurahan,
      kkRw,
      kkRt,
      kkJalan,
      domisiliKabupaten,
      domisiliKecamatan,
      domisiliKelurahan,
      domisiliRw,
      domisiliRt,
      domisiliJalan,
    });

    // Validasi Zod Data Anak
    const validationResult = DataAnakSchema.safeParse({
      namaLengkap,
      usia,
      tanggalLahir,
      jenisKelamin,
      namaOrangtua,
      nomorHp,
      tinggalBersama,
      jarakRumahKm,
      isSekolah,
      namaSekolah,
      alasanSekolah: formattedAlasan,
      kkKabupaten,
      kkKecamatan,
      kkKelurahan,
      kkRw,
      kkRt,
      kkJalan,
      domisiliKabupaten,
      domisiliKecamatan,
      domisiliKelurahan,
      domisiliRw,
      domisiliRt,
      domisiliJalan,
    });

    if (!validationResult.success) {
      const firstError = validationResult.error.issues[0]?.message;
      return {
        success: false,
        message: firstError || "Periksa kembali kelengkapan data anak.",
      };
    }

    // Simpan ke Supabase Data Anak secara idempotent & cegah duplikasi wajar
    const idempotencyKey = formData.get("idempotencyKey")?.toString()?.trim() || null;
    const validTargetKomId = toValidKomunitasUUID(komunitasId);
    const signatureKey = `anak:create:${user.id}:${validTargetKomId}:${normalizeIdentityPart(namaLengkap)}:${tanggalLahir}`;

    return await withServerIdempotency({
      idempotencyKey: idempotencyKey ? `anak:create:${user.id}:${idempotencyKey}` : null,
      signatureKey,
      execute: async () => {
        // Cek apakah anak aktif dengan identitas yang sama sudah terdaftar di komunitas ini
        const { data: candidateDupes } = await supabase
          .from("data_anak")
          .select("id, nama_lengkap, tanggal_lahir, nama_orangtua, status_approval, alasan_sekolah, nama_sekolah, created_by, created_at")
          .eq("komunitas_id", validTargetKomId)
          .eq("tanggal_lahir", tanggalLahir)
          .limit(25);

        const activeDupe = (candidateDupes || []).find((row: any) => {
          const rawAlasan = String(row.alasan_sekolah || "");
          const isDeleted =
            row.status_approval === "deleted" || rawAlasan.includes("[DIHAPUS");
          const isMutasiOrKeluar =
            row.status_approval === "mutasi" ||
            row.status_approval === "keluar" ||
            rawAlasan.includes("[MUTASI") ||
            rawAlasan.includes("[KELUAR");
          if (isDeleted || isMutasiOrKeluar || isDataAtsRecord(row) || isDummyDataAnak(row)) {
            return false;
          }
          return isMatchingChildIdentity(row, {
            namaLengkap,
            tanggalLahir,
            namaOrangtua,
          });
        });

        if (activeDupe) {
          const createdAgeMs = Date.now() - new Date(activeDupe.created_at || 0).getTime();
          if (activeDupe.created_by === user.id && createdAgeMs >= 0 && createdAgeMs <= 2 * 60 * 1000) {
            return {
              success: true,
              message: "Data anak sudah tersimpan sebelumnya.",
              dataId: activeDupe.id,
            };
          }
          return {
            success: false,
            message:
              `Data anak "${namaLengkap.trim()}" dengan tanggal lahir yang sama sudah terdaftar aktif di komunitas ini. Gunakan menu Edit bila ingin memperbarui data.`,
          };
        }

        const nowIso = new Date().toISOString();
        const creatorName =
          user.user_metadata?.nama_lengkap ||
          user.user_metadata?.name ||
          user.email?.split("@")[0] ||
          "Pengurus";
        const alasanWithActionTags = `${formattedAlasan ? `${formattedAlasan} ` : ""}[SUMBER: TAMBAH_DATA_ANAK] [DITAMBAHKAN_PADA: ${nowIso}] [DITAMBAHKAN_OLEH: ${creatorName}]`.trim();

        const childPayload = {
          nama_lengkap: namaLengkap,
          tanggal_lahir: tanggalLahir,
          jenis_kelamin: jenisKelamin,
          nama_orangtua: namaOrangtua,
          nomor_hp: nomorHp,
          tinggal_bersama: tinggalBersama,
          jarak_rumah_km: jarakRumahKm,
          is_sekolah: isSekolah,
          nama_sekolah: namaSekolah,
          alasan_sekolah: alasanWithActionTags,
          komunitas_id: validTargetKomId,
          status_approval: "pending",
          created_by: user.id,
          created_at: nowIso,
        };

        const { data: insertedChild, error: insertChildError } = await supabase
          .from("data_anak")
          .insert(childPayload)
          .select("id")
          .single();

        if (insertChildError || !insertedChild) {
          return {
            success: false,
            message:
              "Gagal menyimpan data anak ke database: " +
              (insertChildError?.message || "Kesalahan tidak diketahui"),
          };
        }

        const newChildId = insertedChild.id;

        revalidatePath(`/komunitas/${komunitasId}/data`);
        revalidatePath(`/komunitas/${komunitasId}`);
        revalidatePath("/komunitas");
        revalidatePath("/data-anak");
        revalidatePath("/data-ats");
        revalidatePath("/profil");
        revalidatePath("/");

        await triggerDataAnakCacheInvalidation();

        return {
          success: true,
          message:
            "Data anak berhasil didaftarkan! Menunggu verifikasi Kader Posyandu / Pengurus RT.",
          dataId: newChildId,
        };
      },
    });
  } catch (err: any) {
    console.error("Error createDataAnak:", err);
    return {
      success: false,
      message: err.message || "Gagal menyimpan data anak.",
    };
  }
}

/**
 * Server Action: Validasi Lintas Komunitas Data Anak oleh Kader / Pengurus RT
 */
export async function validateDataAnak(dataAnakId: string): Promise<{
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
        message: "Akses ditolak: Anda harus masuk terlebih dahulu.",
      };
    }

    // Verifikasi otorisasi: Apakah user adalah Super Admin, Kader Posyandu, atau Pengurus RT
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const isSuperOrPusat = isSuperOrAdminPusat({
      ...profile,
      id: user.id,
      email: profile?.email || user.email,
      nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    });

    if (!isSuperOrPusat) {
      const { data: memberships } = await supabase
        .from("anggota_komunitas")
        .select("peran, status, komunitas_id, komunitas(id, nama, jenis, jenis_institusi)")
        .eq("user_id", user.id)
        .eq("status", "approved");

      const isAuthorizedValidator = (memberships || []).some((m: any) => {
        const role = (m.peran || "").toLowerCase();
        const kom = m.komunitas;
        const isPaudOrEquivalent = isKomunitasLayananPaud(kom, kom?.nama, kom?.jenis);

        // Jika anggota satuan PAUD resmi, PKBM Star of Tomorrow, atau SKB:
        if (isPaudOrEquivalent) {
          return (
            role.includes("admin") ||
            role.includes("kepala") ||
            role.includes("guru") ||
            role.includes("pendidik") ||
            role.includes("tutor") ||
            role.includes("pengelola") ||
            role.includes("pengurus") ||
            role.includes("pimpinan") ||
            role.includes("operator")
          );
        }

        // Posyandu & Warga Kita
        return (
          role.includes("kader") ||
          role.includes("pengurus") ||
          role.includes("nakes") ||
          role.includes("medis") ||
          role.includes("bidan") ||
          role.includes("admin") ||
          role.includes("ketua")
        );
      });

      if (!isAuthorizedValidator) {
        return {
          success: false,
          message:
            "Akses ditolak: Hanya Admin/Guru Satuan PAUD, PKBM, SKB, Kader Posyandu, atau Pengurus RT yang dapat memvalidasi data anak.",
        };
      }
    }

    // Perbarui status approval di database
    const nowIso = new Date().toISOString();
    const validatorName =
      user.user_metadata?.nama_lengkap ||
      user.user_metadata?.name ||
      user.email?.split("@")[0] ||
      "Verifikator";

    // Ambil data anak eksisting
    const { data: exChild } = await supabase
      .from("data_anak")
      .select("alasan_sekolah, edit_history")
      .eq("id", dataAnakId)
      .maybeSingle();

    const updatedAlasan = `${exChild?.alasan_sekolah || ""} [DIVERIFIKASI_PADA: ${nowIso}] [DIVERIFIKASI_OLEH: ${validatorName}]`.trim();
    let currentHistory = Array.isArray(exChild?.edit_history) ? [...exChild.edit_history] : [];
    currentHistory.push({
      waktu: nowIso,
      nama: validatorName,
      role: "Verifikator",
      komunitas: "",
      aksi: "validasi",
      catatan: "Data anak diverifikasi valid",
    });

    const { data: updatedChildData, error: updateError } = await supabase
      .from("data_anak")
      .update({
        status_approval: "approved",
        alasan_sekolah: updatedAlasan,
        edit_history: currentHistory,
        validated_by: user.id,
        validated_at: nowIso,
        updated_at: nowIso,
        is_updated_by_paud: true,
        terakhir_diperbarui_at: nowIso,
        terakhir_diperbarui_oleh_nama: validatorName,
        diperbarui_oleh: user.id,
      })
      .eq("id", dataAnakId)
      .select("komunitas_id")
      .single();

    if (updateError) {
      return {
        success: false,
        message: "Gagal memvalidasi data: " + updateError.message,
      };
    }

    // Pastikan validator otomatis tercatat di anggota_komunitas PAUD jika belum ada
    if (updatedChildData?.komunitas_id && user?.id) {
      try {
        await supabase.from("anggota_komunitas").upsert(
          {
            komunitas_id: updatedChildData.komunitas_id,
            user_id: user.id,
            peran: "Pendidik",
            status: "approved",
          },
          { onConflict: "komunitas_id,user_id", ignoreDuplicates: true }
        );
      } catch (e) {
        // Non-blocking
      }
    }

    revalidatePath("/cek-progres");
    revalidatePath("/komunitas");
    revalidatePath("/data-anak");
    revalidatePath("/data-ats");
    revalidatePath("/profil");
    revalidatePath("/");

    await triggerDataAnakCacheInvalidation();

    return {
      success: true,
      message:
        "Data anak berhasil divalidasi! Status kini terkonfirmasi di seluruh ekosistem Posyandu & PAUD.",
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Gagal memvalidasi data anak.",
    };
  }
}

/**
 * Server Action: Menambahkan Riwayat Pengukuran DDKS Baru (Khusus Kader / Nakes Posyandu)
 */
export async function addDdksRecord(_formData?: FormData): Promise<{
  success: boolean;
  message: string;
  record?: DdksRecord;
}> {
  return {
    success: false,
    message: "Fitur pencatatan DDTK / Rekam Medis dinonaktifkan.",
  };
}

/**
 * Server Action: Mengambil Data Anak Terkait Komunitas
 * Mendukung pemetaan lintas komunitas:
 * - Data yang di-input di PAUD akan muncul di Komunitas Kabupaten/Kota, Kecamatan, Kelurahan, RW, RT sesuai alamat KK / Domisili dan Komunitas Posyandu
 */
export async function getDataAnakByKomunitas(
  komunitasId: string,
  options?: {
    countOnly?: boolean;
    preloadedKomunitas?: any;
    isAdminOrKader?: boolean;
    currentUserMembership?: any;
  }
): Promise<{
  success: boolean;
  data: DataAnakItem[];
  stats?: {
    total: number;
    approved: number;
    pending: number;
  };
  canViewDetail?: boolean;
  isAuthenticated?: boolean;
  canValidate: boolean;
  canEditDdks?: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  isReadOnly: boolean;
  userRole?: string;
  message?: string;
}> {
  try {
    const supabase = await createClient();

    let canValidate = false;
    let canEditDdks = false;
    let canCreate = false;
    let canEdit = false;
    let canDelete = false;
    let isReadOnly = true;
    let userRole = "Pengunjung";
    let isAuthenticated = false;
    let canViewDetail = false;

    // 1. Ekstraksi metadata komunitas target
    let targetKomunitas: any = options?.preloadedKomunitas || null;
    if (!targetKomunitas) {
      const { data: dbKom } = await supabase
        .from("komunitas")
        .select("id, nama, nama_komunitas, jenis, jenis_komunitas, jenis_institusi, kecamatan, kelurahan, rw, rt, deskripsi, created_by")
        .eq("id", toValidKomunitasUUID(komunitasId))
        .maybeSingle();

      if (dbKom) {
        targetKomunitas = dbKom;
      } else {
        targetKomunitas = findOrGenerateKomunitasSeed(komunitasId);
      }
    }

    const targetMeta = extractKomunitasMetadata(
      targetKomunitas || { id: komunitasId }
    );
    const targetJenis = targetKomunitas?.jenis || "satuan_paud";

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        isAuthenticated = true;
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
        const isAdminPusat = checkIsAdminPusat(userProfileCtx);
        const isSuperOrPusat = isSuperAdmin || isAdminPusat;

        const dbKomunitasId = toValidKomunitasUUID(komunitasId);

        let member = options?.currentUserMembership;
        if (!member) {
          const { data: dbMember } = await supabase
            .from("anggota_komunitas")
            .select("peran, status")
            .eq("user_id", user.id)
            .eq("komunitas_id", dbKomunitasId)
            .eq("status", "approved")
            .maybeSingle();
          member = dbMember;
        }

        const isApprovedMember = Boolean(member && member.status === "approved");
        userRole = member?.peran || (isSuperAdmin ? "Super Admin" : isAdminPusat ? "Admin Pusat" : "Pengunjung");
        const roleLower = (member?.peran || "").toLowerCase();
        const isAdminRole = isRoleAdmin(roleLower);

        if (isSuperOrPusat) {
          // Super Admin & Admin Pusat: Hak akses penuh ke seluruh fitur dan data
          canCreate = true;
          canEdit = true;
          canDelete = true;
          canValidate = true;
          canEditDdks = true;
          isReadOnly = false;
          canViewDetail = true;
        } else if (isApprovedMember) {
          const cleanTargetNama = (targetKomunitas?.nama || "").toLowerCase();
          const isPkbmOrSkbTarget =
            targetJenis === "pkbm_skb" ||
            targetKomunitas?.jenis_institusi === "PKBM" ||
            targetKomunitas?.jenis_institusi === "SKB" ||
            cleanTargetNama.includes("pkbm") ||
            cleanTargetNama.includes("skb") ||
            cleanTargetNama.includes("sanggar kegiatan belajar");

          const isCommunityAdmin = Boolean(options?.isAdminOrKader || isAdminRole);

          if (isKomunitasLayananPaud(targetKomunitas, targetKomunitas?.nama, targetJenis) || isPkbmOrSkbTarget) {
            // Admin Komunitas PAUD / PKBM: Admin, Kepala Sekolah, Guru PAUD / Tutor PKBM / Pendidik / Pengurus
            const isPaudStaff =
              isCommunityAdmin ||
              roleLower.includes("admin") ||
              roleLower.includes("kepala") ||
              roleLower.includes("guru") ||
              roleLower.includes("pendidik") ||
              roleLower.includes("tutor") ||
              roleLower.includes("pengelola") ||
              roleLower.includes("pengurus");

            if (isPaudStaff) {
              // Admin Komunitas: Fitur Lengkap & Lihat Data Detail
              canViewDetail = true;
              canCreate = true;
              canEdit = true;
              canDelete = true;
              canValidate = true;
              canEditDdks = true;
              isReadOnly = false;
            } else {
              // Pengguna yang telah bergabung dalam komunitas: HANYA BISA MELIHAT SAJA
              canViewDetail = true;
              canCreate = false;
              canEdit = false;
              canDelete = false;
              canValidate = false;
              canEditDdks = false;
              isReadOnly = true;
            }
          } else if (targetJenis === "posyandu") {
            // Admin Komunitas Posyandu: Kader, Nakes, Bidan, Medis, Pengurus, Admin
            const isKader =
              isCommunityAdmin ||
              roleLower.includes("kader") ||
              roleLower.includes("medis") ||
              roleLower.includes("kesehatan") ||
              roleLower.includes("bidan") ||
              roleLower.includes("nakes") ||
              roleLower.includes("plkb") ||
              roleLower.includes("pkk") ||
              roleLower.includes("pengurus") ||
              roleLower.includes("admin");

            if (isKader) {
              // Admin Komunitas: Fitur Lengkap & Lihat Data Detail
              canViewDetail = true;
              canCreate = true;
              canEdit = true;
              canDelete = true;
              canValidate = true;
              canEditDdks = true;
              isReadOnly = false;
            } else {
              // Pengguna yang telah bergabung dalam komunitas: HANYA BISA MELIHAT SAJA
              canViewDetail = true;
              canCreate = false;
              canEdit = false;
              canDelete = false;
              canValidate = false;
              canEditDdks = false;
              isReadOnly = true;
            }
          } else {
            // Warga Kita (RT, RW, Kelurahan, Kecamatan, Kota Tegal)
            const isWargaAdmin =
              isCommunityAdmin ||
              roleLower.includes("admin") ||
              roleLower.includes("pengurus") ||
              roleLower.includes("ketua") ||
              roleLower.includes("kader") ||
              roleLower.includes("rt") ||
              roleLower.includes("rw") ||
              roleLower.includes("lurah");

            if (isWargaAdmin) {
              // Admin Komunitas: Fitur Lengkap & Lihat Data Detail
              canViewDetail = true;
              canCreate = true;
              canEdit = true;
              canDelete = true;
              canValidate = false;
              canEditDdks = true;
              isReadOnly = false;
            } else {
              // Pengguna yang telah bergabung dalam komunitas: HANYA BISA MELIHAT SAJA
              canViewDetail = true;
              canCreate = false;
              canEdit = false;
              canDelete = false;
              canValidate = false;
              canEditDdks = false;
              isReadOnly = true;
            }
          }
        } else {
          // Selain admin dan pengguna yang telah bergabung (Tamu/Publik, belum bergabung, atau pending):
          // Cek khusus Komunitas Posyandu Berjenjang: Jika pengguna adalah Kader/Admin di komunitas Posyandu manapun, berikan akses penuh!
          const isPosBerjenjangCheck =
            targetJenis === "posyandu" &&
            (isKomunitasBerjenjangPosyandu(targetKomunitas) || isKomunitasBerjenjangPosyandu(komunitasId));

          if (isPosBerjenjangCheck && user) {
            const { data: anyKaderList } = await supabase
              .from("anggota_komunitas")
              .select("peran")
              .eq("user_id", user.id)
              .eq("status", "approved")
              .limit(10);

            if (
              anyKaderList &&
              anyKaderList.some((m: any) => {
                const p = (m.peran || "").toLowerCase();
                return (
                  p.includes("kader") ||
                  p.includes("admin") ||
                  p.includes("nakes") ||
                  p.includes("bidan") ||
                  p.includes("pengurus")
                );
              })
            ) {
              canViewDetail = true;
              canValidate = true;
              canEditDdks = true;
              isReadOnly = false;
              userRole = "Kader Posyandu";
            } else {
              canViewDetail = false;
              canCreate = false;
              canEdit = false;
              canDelete = false;
              canValidate = false;
              canEditDdks = false;
              isReadOnly = true;
            }
          } else {
            canViewDetail = false;
            canCreate = false;
            canEdit = false;
            canDelete = false;
            canValidate = false;
            canEditDdks = false;
            isReadOnly = true;
          }
        }
      }
    } catch {
      // Tamu / Belum Login
      canViewDetail = false;
      canCreate = false;
      canEdit = false;
      canDelete = false;
      canValidate = false;
      canEditDdks = false;
      isReadOnly = true;
    }

    // 2. Query data_anak dari database (Targeted untuk Satuan PAUD & Paginasi penuh untuk wilayah)
    const validKomId = toValidKomunitasUUID(komunitasId);
    let dbChildren: any[] = [];
    let childError: any = null;

    const selectFields = options?.countOnly
      ? DATA_ANAK_COUNT_COLUMNS
      : DATA_ANAK_FULL_COLUMNS;

    const cleanKomNama = (targetKomunitas?.nama || "").toLowerCase();
    const isPkbmOrSkbTarget =
      targetJenis === "pkbm_skb" ||
      targetKomunitas?.jenis_institusi === "PKBM" ||
      targetKomunitas?.jenis_institusi === "SKB" ||
      cleanKomNama.includes("pkbm") ||
      cleanKomNama.includes("skb") ||
      cleanKomNama.includes("sanggar kegiatan belajar");

    if (isKomunitasLayananPaud(targetKomunitas, targetKomunitas?.nama, targetJenis) || isPkbmOrSkbTarget) {
      const rawPaudName = (targetKomunitas?.nama || "").trim();
      const numToken = extractSchoolNumberToken(rawPaudName);

      // Kumpulkan variasi frasa pencarian nama sekolah dari nama komunitas PAUD:
      // 1. Nama asli & tanpa prefix jenjang (KB, TK, PAUD TPQ, POS PAUD, SPS, TPA, RA, PKBM, SKB)
      // 2. Tanpa nama kelurahan / kecamatan jika tertera di nama komunitas (misal: "TK Nurul Huda Muarareja" -> "Nurul Huda")
      // 3. Toleransi tanda baca (petik satu/dua, backtick, titik, spasi)
      const searchPhrases = new Set<string>();
      if (rawPaudName) searchPhrases.add(rawPaudName);

      const prefixRegex = /^(KB|TK|TPA|SPS|RA|PKBM|SKB|POS PAUD|PAUD TPQ|PAUD|TPQ|KBI)[\s.]+/i;
      const cleanPrefix = rawPaudName.replace(prefixRegex, "").trim();
      if (cleanPrefix && cleanPrefix.length > 2) {
        searchPhrases.add(cleanPrefix);
        // Tambahkan variasi prefix yang relevan hanya untuk jenjang institusi yang sama
        const targetLvl = extractSchoolLevel(rawPaudName);
        if (targetLvl === "kb") {
          searchPhrases.add(`KB ${cleanPrefix}`);
          searchPhrases.add(`KBI ${cleanPrefix}`);
        } else if (targetLvl === "tk") {
          searchPhrases.add(`TK ${cleanPrefix}`);
          searchPhrases.add(`TKI ${cleanPrefix}`);
        } else if (targetLvl === "ra") {
          searchPhrases.add(`RA ${cleanPrefix}`);
        } else if (targetLvl === "tpa") {
          searchPhrases.add(`TPA ${cleanPrefix}`);
        } else if (targetLvl === "pos_paud") {
          searchPhrases.add(`POS PAUD ${cleanPrefix}`);
          searchPhrases.add(`SPS ${cleanPrefix}`);
          searchPhrases.add(`PAUD TPQ ${cleanPrefix}`);
        }
      }

      // Variasi tanpa kata "Iman" (misal: "Bina Iman Anak Sholeh" vs "Bina Anak Sholeh")
      if (cleanPrefix.toLowerCase().includes("iman")) {
        const noImanClean = cleanPrefix.replace(/\biman\b/gi, "").replace(/\s+/g, " ").trim();
        const noImanRaw = rawPaudName.replace(/\biman\b/gi, "").replace(/\s+/g, " ").trim();
        if (noImanClean.length > 2) searchPhrases.add(noImanClean);
        if (noImanRaw.length > 2) searchPhrases.add(noImanRaw);
      }

      // Variasi angka Romawi III <-> 111 (misal: "TK Kartika III-28" vs "TK Kartika 111-28")
      if (/\biii\b/i.test(cleanPrefix)) {
        searchPhrases.add(cleanPrefix.replace(/\biii\b/gi, "111"));
      }

      // Variasi tanpa nama kelurahan jika tertera di nama komunitas (misal: "TK Nurul Huda Muarareja" -> "TK Nurul Huda")
      // CATATAN PENTING: Hanya kelurahan (BUKAN kecamatan, karena kecamatan sering menjadi nama resmi sekolah misal "KB Aisyiyah Tegal Barat")
      const kel = normalizeWilayah(targetMeta?.rawKel || targetKomunitas?.kelurahan);
      if (kel && kel !== "semua" && kel !== "semua kelurahan" && kel !== "kota tegal") {
        const escapedKel = kel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const kelRegex = new RegExp(`\\b${escapedKel}\\b`, "gi");
        const rawNoLoc = rawPaudName.replace(kelRegex, "").replace(/\s+/g, " ").trim();
        const cleanNoLoc = cleanPrefix.replace(kelRegex, "").replace(/\s+/g, " ").trim();

        // Jangan izinkan frasa 1 kata yang terlalu umum sebagai wildcard bebas agar tidak menenggelamkan sekolah spesifik
        const genericOneWords = new Set([
          "aisyiyah", "pertiwi", "masyithoh", "ihsaniyah", "pembina", "kartini", "bina", "tunas", "harapan", "islam", "terpadu"
        ]);

        if (rawNoLoc && rawNoLoc.length > 3) {
          searchPhrases.add(rawNoLoc);
        }
        if (cleanNoLoc && cleanNoLoc.length > 3) {
          const words = cleanNoLoc.split(/\s+/).filter(Boolean);
          if (words.length >= 2 || !genericOneWords.has(cleanNoLoc.toLowerCase())) {
            searchPhrases.add(cleanNoLoc);
          }
        }
        // Variasi frasa nama sekolah + kelurahan dengan wildcard perantara (misal "POS PAUD KARTINI RW. VI SLEROK" vs "Pos PAUD Kartini Slerok")
        if (cleanNoLoc && cleanNoLoc.length > 2) {
          searchPhrases.add(`${cleanNoLoc}%${kel}`);
        }
        if (rawNoLoc && rawNoLoc.length > 2) {
          searchPhrases.add(`${rawNoLoc}%${kel}`);
        }
      }

      // Variasi toleransi tanda baca (petik satu/dua, backtick, kurung yang mengganggu PostgREST)
      const initialPhrases = Array.from(searchPhrases);
      for (const phrase of initialPhrases) {
        if (/[\`'’]/.test(phrase)) {
          searchPhrases.add(phrase.replace(/[\`'’]/g, " ").replace(/\s+/g, " ").trim());
          searchPhrases.add(phrase.replace(/[\`'’]/g, "%"));
          searchPhrases.add(phrase.replace(/[\`'’]/g, ""));
        }
        if (/[()]/.test(phrase)) {
          searchPhrases.add(phrase.replace(/[()]/g, " ").replace(/\s+/g, " ").trim());
          searchPhrases.add(phrase.replace(/[()]/g, "%"));
          searchPhrases.add(phrase.replace(/[()]/g, ""));
        }
        // Toleransi spasi <-> tanda hubung (misal "Mubtadi-ien" vs "Mubtadiien" vs "Mubtadi ien", "Al-Izzah" vs "Al Izzah")
        if (phrase.includes(" ")) {
          searchPhrases.add(phrase.replace(/\s+/g, "%"));
          searchPhrases.add(phrase.replace(/\s+/g, "-"));
        }
        if (phrase.includes("-")) {
          searchPhrases.add(phrase.replace(/-/g, "%"));
          searchPhrases.add(phrase.replace(/-/g, " "));
          searchPhrases.add(phrase.replace(/-/g, ""));
        }
      }

      // KATA KUNCI INTI: HANYA diekstrak dari cleanPrefix (nama spesifik sekolah, BUKAN dari nama dengan prefix jenjang seperti 'Pos PAUD')
      if (cleanPrefix && cleanPrefix.length > 2) {
        const coreWords = cleanPrefix.replace(/[()\-]/g, " ").split(/\s+/).filter((w: string) => w.length > 2);
        if (coreWords.length >= 2) {
          searchPhrases.add(`${coreWords[0]}%${coreWords[1]}`);
          // Potongan awalan kata kedua (misal "Hidayatul%Mubtadi" untuk menangani "Mubtadi-ien" dan "Mubtadiien")
          if (coreWords[1].length > 5) {
            searchPhrases.add(`${coreWords[0]}%${coreWords[1].slice(0, 6)}`);
          }
        }
      }

      // Saring frasa generik jenjang (misal 'Pos PAUD', 'PAUD TPQ', 'TK') agar tidak membanjiri query PostgREST
      const genericPrefixes = new Set([
        "pos", "paud", "tk", "kb", "tpa", "sps", "ra", "pkbm", "skb", "tpq", "pos paud", "paud tpq"
      ]);
      const isGenericPhrase = (p: string) => {
        const norm = p.toLowerCase().replace(/[%_\-\.\s]+/g, " ").trim();
        return genericPrefixes.has(norm);
      };

      // Bersihkan karakter pembatas sintaks PostgREST (.or() terganggu jika ada kurung atau koma)
      // dan pastikan tidak ada frasa yang hanya merupakan jenis jenjang generik seperti 'Pos PAUD'
      const validPhrases = Array.from(searchPhrases)
        .map((p) => p.replace(/[(),]/g, "%").replace(/%+/g, "%").trim())
        .filter((p) => {
          const pureChars = p.replace(/%/g, "").trim();
          if (pureChars.length < 3) return false;
          if (isGenericPhrase(p)) return false;
          return true;
        });

      const orConditions: string[] = [
        `komunitas_id.eq.${validKomId}`,
      ];
      if (
        targetKomunitas?.id &&
        targetKomunitas.id !== validKomId &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetKomunitas.id)
      ) {
        orConditions.push(`komunitas_id.eq.${targetKomunitas.id}`);
      }

      if (numToken) {
        // Jika PAUD memiliki nomor cabang (contoh: "I", "II", "1", "2"):
        // JANGAN gunakan trailing wildcard '%' langsung di belakang nomor cabang,
        // karena '%...I%' di SQL LIKE akan mencocokkan cabang IV, IX, XI, XII, XIII, II, III, dst.
        const numTokenLower = numToken.toLowerCase();
        const romanToArabic: Record<string, string> = {
          i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6",
          vii: "7", viii: "8", ix: "9", x: "10", xi: "11", xii: "12", xiii: "13"
        };
        const arabicToRoman: Record<string, string> = {
          "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V", "6": "VI",
          "7": "VII", "8": "VIII", "9": "IX", "10": "X", "11": "XI", "12": "XII", "13": "XIII"
        };

        const arabNum = romanToArabic[numTokenLower];
        const romanNum = arabicToRoman[numTokenLower];

        for (const phrase of validPhrases) {
          if (extractSchoolNumberToken(phrase)) {
            orConditions.push(`nama_sekolah.ilike.${phrase}`);
            orConditions.push(`nama_sekolah.ilike.%${phrase}`);
            orConditions.push(`nama_sekolah.ilike.%${phrase} %`);

            if (arabNum) {
              const phraseArab = phrase.replace(new RegExp(`\\b${numToken}\\b`, "i"), arabNum);
              orConditions.push(`nama_sekolah.ilike.${phraseArab}`);
              orConditions.push(`nama_sekolah.ilike.%${phraseArab}`);
              orConditions.push(`nama_sekolah.ilike.%${phraseArab} %`);
            }
            if (romanNum) {
              const phraseRoman = phrase.replace(new RegExp(`\\b${numToken}\\b`, "i"), romanNum);
              orConditions.push(`nama_sekolah.ilike.${phraseRoman}`);
              orConditions.push(`nama_sekolah.ilike.%${phraseRoman}`);
              orConditions.push(`nama_sekolah.ilike.%${phraseRoman} %`);
            }
          } else {
            // Frasa tanpa nomor cabang (misal nama dasar tanpa kelurahan)
            orConditions.push(`nama_sekolah.ilike.%${phrase}%`);
          }
        }
      } else {
        // Sekolah tanpa nomor cabang (misal: "TK Pembina", "KB Kartini", dsb.)
        for (const phrase of validPhrases) {
          orConditions.push(`nama_sekolah.ilike.%${phrase}%`);
        }
      }

      let query = supabase
        .from("data_anak")
        .select(selectFields)
        .order("created_at", { ascending: false });

      if (orConditions.length > 0) {
        query = query.or(orConditions.join(","));
      } else {
        query = query.eq("komunitas_id", validKomId);
      }

      const { data: paudDirect, error: paudDirectError } = await query.limit(3000);

      if (paudDirectError) {
        childError = paudDirectError;
      } else if (paudDirect) {
        dbChildren = paudDirect;
      }

      // Pemulihan otomatis untuk RA Syiarul Islam jika data database kosong / terhambat kuota
      if (
        (!dbChildren || dbChildren.length === 0) &&
        (validKomId === "3780dfe4-bed1-4e39-858b-c5d92049a017" || rawPaudName.toLowerCase().includes("syiarul islam"))
      ) {
        dbChildren = SEED_RA_SYIARUL_ISLAM_STUDENTS as any;
        childError = null;
      }
    } else {
      // Komunitas Posyandu, Warga Kita (RT/RW/Kelurahan/Kecamatan/Kota):
      // Gunakan cache terpaginasi seluruh data non-ATS agar tidak terpotong limit atau gagal karena perbedaan ejaan/cross-komunitas PAUD->Posyandu/RT
      try {
        const [cachedAll, directOwnRes] = await Promise.all([
          fetchAllNonAtsChildrenCached(
            supabase,
            selectFields,
            Boolean(options?.countOnly)
          ),
          supabase
            .from("data_anak")
            .select(selectFields)
            .eq("komunitas_id", validKomId)
            .neq("status_approval", "deleted")
            .order("created_at", { ascending: false })
            .limit(1000),
        ]);

        const combinedMap = new Map<string, any>();
        for (const row of cachedAll) {
          combinedMap.set(row.id, row);
        }
        for (const row of (directOwnRes.data || []) as any[]) {
          if (!combinedMap.has(row.id)) {
            combinedMap.set(row.id, row);
          }
        }
        dbChildren = Array.from(combinedMap.values());
      } catch (fetchErr: any) {
        childError = fetchErr;
      }
    }

    if (childError) {
      console.warn("Query data_anak error:", childError.message);
      const isRestrictedEgress =
        childError.message?.toLowerCase().includes("exceed_egress_quota") ||
        childError.message?.toLowerCase().includes("restricted");
      const userFacingMsg = isRestrictedEgress
        ? "Layanan database dibatasi sementara karena kuota transfer data Supabase tercapai (exceed_egress_quota). Silakan buka Dashboard Supabase untuk mengaktifkan spend cap atau upgrade plan."
        : "Gagal memuat data anak: " + childError.message;
      return {
        success: false,
        message: userFacingMsg,
        data: [],
        stats: { total: 0, approved: 0, pending: 0 },
        canViewDetail: false,
        isAuthenticated,
        canValidate,
        canEditDdks,
        canCreate,
        canEdit,
        canDelete,
        isReadOnly,
        userRole,
      };
    }

    // Filter ketat: Hanya data anak balita / PAUD (0–6 Tahun) yang BUKAN data ATS dan BUKAN data dummy
    const nonAtsChildren = (dbChildren || []).filter(
      (row: any) => !isDataAtsRecord(row) && !isDummyDataAnak(row)
    );

    if (!nonAtsChildren || nonAtsChildren.length === 0) {
      return {
        success: true,
        data: [],
        stats: { total: 0, approved: 0, pending: 0 },
        canViewDetail,
        isAuthenticated,
        canValidate,
        canEditDdks,
        canCreate,
        canEdit,
        canDelete,
        isReadOnly,
        userRole,
      };
    }

    // Petakan key identitas unik murid dari data ASLI database (sebelum sensor nama untuk pengunjung)
    // agar anak berbeda dengan inisial sama tidak tertelan/terhapus oleh deduplikasi
    const rawChildIdentityMap = new Map<string, string>();
    nonAtsChildren.forEach((row: any) => {
      rawChildIdentityMap.set(row.id, generateChildIdentityKey(row));
    });

    // 4. Format dan filter data_anak sesuai hierarki & interoperabilitas wilayah
    if (options?.countOnly) {
      const items: DataAnakItem[] = nonAtsChildren
        .map((row: any) => {
          const parsed = parseDataAnakDetails(
            row.alasan_sekolah,
            targetKomunitas || { id: row.komunitas_id }
          );

          return {
            id: row.id,
            nama_lengkap: row.nama_lengkap,
            tanggal_lahir: row.tanggal_lahir || "",
            jenis_kelamin: row.jenis_kelamin || "L",
            nama_orangtua: row.nama_orangtua || "",
            nomor_hp: row.nomor_hp || "",
            tinggal_bersama: row.tinggal_bersama || "Orang Tua",
            jarak_rumah_km: row.jarak_rumah_km || 0,
            is_sekolah: row.is_sekolah ?? true,
            nama_sekolah: row.nama_sekolah || "",
            alasan_sekolah: parsed.alasan,
            kk_kabupaten: parsed.kkKabupaten,
            kk_kecamatan: parsed.kkKecamatan,
            kk_kelurahan: parsed.kkKelurahan,
            kk_rw: parsed.kkRw,
            kk_rt: parsed.kkRt,
            kk_jalan: parsed.kkJalan,
            domisili_kabupaten: parsed.domisiliKabupaten,
            domisili_kecamatan: parsed.domisiliKecamatan,
            domisili_kelurahan: parsed.domisiliKelurahan,
            domisili_rw: parsed.domisiliRw,
            domisili_rt: parsed.domisiliRt,
            domisili_jalan: parsed.domisiliJalan,
            komunitas_id: row.komunitas_id,
            status_approval: row.status_approval || "pending",
            validated_by: row.validated_by,
            validated_at: row.validated_at,
            is_updated_by_paud: Boolean(row.is_updated_by_paud),
            terakhir_diperbarui_at: row.terakhir_diperbarui_at,
            diperbarui_oleh: row.diperbarui_oleh,
            terakhir_diperbarui_oleh_nama: null,
            terakhir_diperbarui_oleh_role: null,
            terakhir_diperbarui_oleh_komunitas: null,
            edit_history: parsed.editHistory || [],
            created_by: row.created_by,
            created_at: row.created_at,
            latest_ddks: null,
            ddks_history: [],
          };
        })
        .filter((item) => {
          return isDataAnakMatchingKomunitas(
            item,
            targetKomunitas,
            targetMeta,
            validKomId
          );
        });

      // Deduplikasi murid: utamakan record yang sudah approved / terverifikasi agar tidak menggandakan data
      const dedupedCountMap = new Map<string, DataAnakItem>();
      items.forEach((item) => {
        const key = rawChildIdentityMap.get(item.id) || generateChildIdentityKey(item);
        if (!key) return;
        const existing = dedupedCountMap.get(key);
        if (!existing) {
          dedupedCountMap.set(key, item);
        } else {
          if (item.status_approval === "approved" && existing.status_approval !== "approved") {
            dedupedCountMap.set(key, item);
          } else if (new Date(item.created_at).getTime() > new Date(existing.created_at).getTime() && existing.status_approval !== "approved") {
            dedupedCountMap.set(key, item);
          }
        }
      });
      const finalCountItems = Array.from(dedupedCountMap.values());

      const totalCount = finalCountItems.length;
      const approvedCount = finalCountItems.filter((c) => c.status_approval === "approved").length;
      const pendingCount = totalCount - approvedCount;

      return {
        success: true,
        data: finalCountItems,
        stats: {
          total: totalCount,
          approved: approvedCount,
          pending: pendingCount,
        },
        canViewDetail,
        isAuthenticated,
        canValidate,
        canEditDdks,
        canCreate: canViewDetail ? canCreate : false,
        canEdit: canViewDetail ? canEdit : false,
        canDelete: canViewDetail ? canDelete : false,
        isReadOnly,
        userRole,
      };
    }

    const childKomIds = [...new Set(dbChildren.map((c: any) => c.komunitas_id).filter(Boolean))];
    const missingKomIds = childKomIds.filter((cid: string) => !findOrGenerateKomunitasSeed(cid));
    const { data: missingDbKoms } = missingKomIds.length > 0
      ? await supabase.from("komunitas").select("id, nama, jenis, kecamatan, kelurahan, rw, rt").in("id", missingKomIds)
      : { data: [] };
    const dbKomMap = new Map((missingDbKoms || []).map((k: any) => [k.id, k]));

    // Ambil profil seluruh editor yang pernah memperbarui data anak
    const editorUserIds = [...new Set(nonAtsChildren.map((c: any) => c.diperbarui_oleh).filter(Boolean))];
    const { data: editorProfiles } = editorUserIds.length > 0
      ? await supabase.from("profiles").select("id, nama_lengkap, email, avatar_url").in("id", editorUserIds)
      : { data: [] };
    const editorProfileMap = new Map((editorProfiles || []).map((p: any) => [p.id, p]));

    const items: DataAnakItem[] = nonAtsChildren
      .map((row: any) => {
        const records: DdksRecord[] = (row.ddks_records || []).map((r: any) => ({
          ...r,
          recorded_by: r.recorded_by || r.dicatat_oleh || r.created_by || r.user_id,
        })).sort(
          (a: any, b: any) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );

        const childKomObj =
          dbKomMap.get(row.komunitas_id) ||
          findOrGenerateKomunitasSeed(row.komunitas_id) || {
            id: row.komunitas_id,
          };
        const parsed = parseDataAnakDetails(row.alasan_sekolah, childKomObj);

        const editorProf = row.diperbarui_oleh ? editorProfileMap.get(row.diperbarui_oleh) : null;
        const editorName = editorProf?.nama_lengkap || (row.is_updated_by_paud ? "Admin Satuan PAUD" : "Kader Posyandu");

        const editHistoryList = parsed.editHistory && parsed.editHistory.length > 0
          ? parsed.editHistory
          : (row.terakhir_diperbarui_at ? [
              {
                waktu: row.terakhir_diperbarui_at,
                nama: editorName,
                role: row.is_updated_by_paud ? "Admin Satuan PAUD" : "Kader Posyandu",
                komunitas: childKomObj?.nama || "Komunitas",
                jenisKomunitas: row.is_updated_by_paud ? "satuan_paud" : "posyandu",
              }
            ] : []);

        const latestHistory = editHistoryList[editHistoryList.length - 1];

        const rawAlasanStr = String(row.alasan_sekolah || "");
        const isDeleted =
          row.status_approval === "deleted" ||
          rawAlasanStr.includes("[DIHAPUS_PADA:") ||
          rawAlasanStr.includes("[DIHAPUS");
        const isMutasi =
          row.status_approval === "mutasi" ||
          row.status_approval === "keluar" ||
          rawAlasanStr.includes("[MUTASI");
        const isManualAdded =
          Boolean(row.created_by) ||
          rawAlasanStr.includes("[SUMBER: TAMBAH_DATA_ANAK]") ||
          rawAlasanStr.includes("[DITAMBAHKAN");

        const matchMutasiWaktu = rawAlasanStr.match(/\[MUTASI_PADA\s*:\s*([^\]]+)\]/i);
        const matchMutasiOleh = rawAlasanStr.match(/\[MUTASI_OLEH\s*:\s*([^\]]+)\]/i);
        const matchHapusWaktu = rawAlasanStr.match(/\[DIHAPUS_PADA\s*:\s*([^\]]+)\]/i);
        const matchHapusOleh = rawAlasanStr.match(/\[DIHAPUS_OLEH\s*:\s*([^\]]+)\]/i);

        return {
          id: row.id,
          nama_lengkap: canViewDetail ? row.nama_lengkap : maskNama(row.nama_lengkap, "Anak"),
          tanggal_lahir: row.tanggal_lahir,
          jenis_kelamin: row.jenis_kelamin,
          nama_orangtua: canViewDetail ? row.nama_orangtua : maskNama(row.nama_orangtua, "-"),
          nomor_hp: canViewDetail ? row.nomor_hp : null,
          tinggal_bersama: canViewDetail ? row.tinggal_bersama : null,
          jarak_rumah_km: row.jarak_rumah_km,
          is_sekolah: row.is_sekolah,
          nama_sekolah: row.nama_sekolah,
          alasan_sekolah: canViewDetail ? parsed.alasan : null,
          kk_kabupaten: parsed.kkKabupaten,
          kk_kecamatan: parsed.kkKecamatan,
          kk_kelurahan: parsed.kkKelurahan,
          kk_rw: canViewDetail ? parsed.kkRw : null,
          kk_rt: canViewDetail ? parsed.kkRt : null,
          kk_jalan: canViewDetail ? parsed.kkJalan : null,
          domisili_kabupaten: parsed.domisiliKabupaten,
          domisili_kecamatan: parsed.domisiliKecamatan,
          domisili_kelurahan: parsed.domisiliKelurahan,
          domisili_rw: canViewDetail ? parsed.domisiliRw : null,
          domisili_rt: canViewDetail ? parsed.domisiliRt : null,
          domisili_jalan: canViewDetail ? parsed.domisiliJalan : null,
          komunitas_id: row.komunitas_id,
          status_approval: isDeleted
            ? "deleted"
            : isMutasi
            ? "mutasi"
            : (row.status_approval || "pending"),
          is_manual_added: isManualAdded,
          mutasi_at: matchMutasiWaktu?.[1]?.trim() || (isMutasi ? row.updated_at : null),
          mutasi_oleh: matchMutasiOleh?.[1]?.trim() || null,
          deleted_at: matchHapusWaktu?.[1]?.trim() || (isDeleted ? row.updated_at : null),
          deleted_by: matchHapusOleh?.[1]?.trim() || null,
          validated_by: canViewDetail ? row.validated_by : null,
          validated_at: canViewDetail ? row.validated_at : null,
          is_updated_by_paud: Boolean(row.is_updated_by_paud),
          terakhir_diperbarui_at: canViewDetail ? (row.terakhir_diperbarui_at || latestHistory?.waktu || null) : null,
          diperbarui_oleh: canViewDetail ? row.diperbarui_oleh : null,
          terakhir_diperbarui_oleh_nama: canViewDetail ? (latestHistory?.nama || editorName || null) : null,
          terakhir_diperbarui_oleh_role: canViewDetail ? (latestHistory?.role || null) : null,
          terakhir_diperbarui_oleh_komunitas: canViewDetail ? (latestHistory?.komunitas || null) : null,
          edit_history: canViewDetail ? editHistoryList : [],
          created_by: canViewDetail ? row.created_by : null,
          created_at: row.created_at,
          latest_ddks: canViewDetail ? (records[0] || null) : null,
          ddks_history: canViewDetail ? records : [],
        };
      })
      .filter((item) => {
        return isDataAnakMatchingKomunitas(
          item,
          targetKomunitas,
          targetMeta,
          validKomId
        );
      });

    // Deduplikasi murid: utamakan record yang sudah approved / terverifikasi agar tidak menggandakan data
    const dedupedItemMap = new Map<string, DataAnakItem>();
    items.forEach((item) => {
      const key = rawChildIdentityMap.get(item.id) || generateChildIdentityKey(item);
      if (!key) return;
      const existing = dedupedItemMap.get(key);
      if (!existing) {
        dedupedItemMap.set(key, item);
      } else {
        if (item.status_approval === "approved" && existing.status_approval !== "approved") {
          dedupedItemMap.set(key, item);
        } else if (new Date(item.created_at).getTime() > new Date(existing.created_at).getTime() && existing.status_approval !== "approved") {
          dedupedItemMap.set(key, item);
        }
      }
    });
    const finalItems = Array.from(dedupedItemMap.values());

    const activeItems = finalItems.filter((c) => c.status_approval !== "deleted");
    const totalCount = activeItems.length;
    const approvedCount = activeItems.filter((c) => c.status_approval === "approved").length;
    const pendingCount = activeItems.filter((c) => c.status_approval === "pending").length;

    return {
      success: true,
      data: finalItems,
      stats: {
        total: totalCount,
        approved: approvedCount,
        pending: pendingCount,
      },
      canViewDetail,
      isAuthenticated,
      canValidate,
      canEditDdks,
      canCreate: canViewDetail ? canCreate : false,
      canEdit: canViewDetail ? canEdit : false,
      canDelete: canViewDetail ? canDelete : false,
      isReadOnly,
      userRole,
    };
  } catch (err: any) {
    console.error("Error getDataAnakByKomunitas:", err);
    return {
      success: false,
      message: err.message || "Gagal memuat data anak.",
      data: [],
      stats: { total: 0, approved: 0, pending: 0 },
      canViewDetail: false,
      isAuthenticated: false,
      canValidate: false,
      canEditDdks: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      isReadOnly: true,
      userRole: "Pengunjung",
    };
  }
}

/**
 * Server Action: Mengubah / Memperbarui Data Anak (Khusus Komunitas PAUD / Pengurus / Pembuat Data)
 */
export async function updateDataAnak(
  dataAnakId: string,
  formData: FormData
): Promise<{
  success: boolean;
  message: string;
  data?: DataAnakItem;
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
        message: "Silakan masuk terlebih dahulu untuk mengubah data anak.",
      };
    }

    const komunitasId = formData.get("komunitasId")?.toString();
    const jenisKomunitas = (formData.get("jenisKomunitas")?.toString() ||
      "satuan_paud") as JenisKomunitas;
    const komunitasNama = formData.get("komunitasNama")?.toString() || "";

    if (!komunitasId) {
      return {
        success: false,
        message: "Komunitas tujuan tidak valid.",
      };
    }

    // Ambil data anak target
    const { data: existingChild, error: fetchError } = await supabase
      .from("data_anak")
      .select("id, created_by, komunitas_id, alasan_sekolah, nama_sekolah, is_sekolah, is_updated_by_paud")
      .eq("id", dataAnakId)
      .maybeSingle();

    if (fetchError || !existingChild) {
      return {
        success: false,
        message: "Data anak tidak ditemukan atau telah dihapus.",
      };
    }

    // Cek otorisasi user
    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const isSuperOrPusat = isSuperOrAdminPusat({
      ...profile,
      id: user.id,
      email: profile?.email || user.email,
      nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    });
    const isCreator = existingChild.created_by === user.id;

    let userRoleTitle = isSuperOrPusat ? "Super Admin" : "Anggota";

    if (!isSuperOrPusat && !isCreator) {
      const { data: membership } = await supabase
        .from("anggota_komunitas")
        .select("peran, status")
        .eq("user_id", user.id)
        .eq("komunitas_id", toValidKomunitasUUID(komunitasId))
        .eq("status", "approved")
        .maybeSingle();

      const roleLower = (membership?.peran || "").toLowerCase();
      const isAuthorized =
        roleLower.includes("admin") ||
        roleLower.includes("kepala") ||
        roleLower.includes("guru") ||
        roleLower.includes("pendidik") ||
        roleLower.includes("tutor") ||
        roleLower.includes("pengelola") ||
        roleLower.includes("pengurus") ||
        roleLower.includes("pimpinan") ||
        roleLower.includes("kader");

      if (!isAuthorized) {
        return {
          success: false,
          message:
            "Akses ditolak: Hanya Admin/Kader Posyandu, Kepala Sekolah/Guru PAUD, atau penginput data yang dapat mengubah data anak.",
        };
      }

      userRoleTitle = membership?.peran || (roleLower.includes("kader") ? "Kader Posyandu" : "Admin");
    }

    const namaLengkap = formData.get("namaLengkap")?.toString() || "";
    const usia = formData.get("usia")?.toString() || "";
    const tanggalLahirInput = formData.get("tanggalLahir")?.toString() || "";
    const tanggalLahir = parseUsiaToDate(usia, tanggalLahirInput);
    const jenisKelamin = formData.get("jenisKelamin")?.toString() || "L";
    const namaOrangtua = formData.get("namaOrangtua")?.toString() || "";
    const nomorHp = formData.get("nomorHp")?.toString() || "";
    const tinggalBersama = formData.get("tinggalBersama")?.toString() || "Orang Tua";
    const jarakRumahKm = parseFloat(
      formData.get("jarakRumahKm")?.toString() || "0"
    );

    // Alamat Sesuai KK
    const kkKabupaten = formData.get("kkKabupaten")?.toString()?.trim() || "Kota Tegal";
    const kkKecamatan = formData.get("kkKecamatan")?.toString()?.trim() || "";
    const kkKelurahan = formData.get("kkKelurahan")?.toString()?.trim() || "";
    const kkRw = formData.get("kkRw")?.toString()?.trim() || "";
    const kkRt = formData.get("kkRt")?.toString()?.trim() || "";
    const kkJalan = formData.get("kkJalan")?.toString()?.trim() || "";

    // Alamat Domisili
    const domisiliKabupaten =
      formData.get("domisiliKabupaten")?.toString()?.trim() || "Kota Tegal";
    const domisiliKecamatan = formData.get("domisiliKecamatan")?.toString()?.trim() || "";
    const domisiliKelurahan = formData.get("domisiliKelurahan")?.toString()?.trim() || "";
    const domisiliRw = formData.get("domisiliRw")?.toString()?.trim() || "";
    const domisiliRt = formData.get("domisiliRt")?.toString()?.trim() || "";
    const domisiliJalan = formData.get("domisiliJalan")?.toString()?.trim() || "";

    // Verifikasi jenis komunitas dari database: Satuan PAUD, PKBM Star of Tomorrow, dan SKB Kota Tegal berhak mengelola peserta didik PAUD
    const validKomId = toValidKomunitasUUID(komunitasId);
    const { data: dbKom } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, jenis_institusi")
      .eq("id", validKomId)
      .maybeSingle();

    const isPaudKomunitas = isKomunitasLayananPaud(dbKom, komunitasNama, jenisKomunitas);

    // Resolusi Status Bersekolah & Nama Sekolah:
    // Kolaborasi PAUD & Posyandu: Jangan menimpa nama sekolah anak menjadi "Belum Sekolah" jika Posyandu mengedit anak yang sudah PAUD!
    const isSekolahForm = formData.get("isSekolah")?.toString();
    const namaSekolahForm = formData.get("namaSekolah")?.toString()?.trim();

    let isSekolah = isPaudKomunitas;
    let namaSekolah = isPaudKomunitas
      ? (namaSekolahForm || dbKom?.nama || komunitasNama || "Satuan PAUD")
      : "Belum Sekolah";

    if (isSekolahForm !== undefined) {
      isSekolah = isSekolahForm === "true";
      if (isSekolah) {
        namaSekolah =
          namaSekolahForm ||
          existingChild.nama_sekolah ||
          (isPaudKomunitas ? dbKom?.nama || komunitasNama : "Satuan PAUD");
      } else {
        namaSekolah = "Belum Sekolah";
      }
    } else if (existingChild.is_sekolah) {
      isSekolah = true;
      namaSekolah = existingChild.nama_sekolah || "Satuan PAUD";
    }

    let rawAlasanSekolah = formData.get("alasanSekolah")?.toString()?.trim() || "";

    if (isSekolah) {
      if (!rawAlasanSekolah) {
        rawAlasanSekolah = "Sudah Usia PAUD";
      }
    } else {
      if (!rawAlasanSekolah) {
        rawAlasanSekolah = "Belum Wajib (Masih Balita)";
      }
    }

    // Catat riwayat audit pengeditan kolaboratif (PAUD & Posyandu)
    const existingParsed = parseDataAnakDetails(existingChild.alasan_sekolah, dbKom);
    const editHistoryList = Array.isArray(existingParsed.editHistory) ? [...existingParsed.editHistory] : [];

    const editorRoleTitle = isSuperOrPusat
      ? "Super Admin"
      : isPaudKomunitas
      ? (userRoleTitle || "Admin / Guru PAUD")
      : (userRoleTitle || "Kader / Admin Posyandu");

    const editorKomunitasNama = dbKom?.nama || komunitasNama || (isPaudKomunitas ? "Satuan PAUD" : "Posyandu");

    editHistoryList.push({
      waktu: new Date().toISOString(),
      nama: profile?.nama_lengkap || user.user_metadata?.nama_lengkap || user.email || "Petugas",
      role: editorRoleTitle,
      komunitas: editorKomunitasNama,
      jenisKomunitas: isPaudKomunitas ? "satuan_paud" : (dbKom?.jenis || jenisKomunitas),
    });

    // Serialisasi Alamat KK, Domisili, dan Riwayat Pengeditan ke dalam alasan_sekolah
    const formattedAlasan = serializeDataAnakAlasan({
      alasanSekolah: rawAlasanSekolah,
      kkKabupaten,
      kkKecamatan,
      kkKelurahan,
      kkRw,
      kkRt,
      kkJalan,
      domisiliKabupaten,
      domisiliKecamatan,
      domisiliKelurahan,
      domisiliRw,
      domisiliRt,
      domisiliJalan,
      editHistory: editHistoryList,
    });

    // Validasi Zod Data Anak
    const validationResult = DataAnakSchema.safeParse({
      namaLengkap,
      usia,
      tanggalLahir,
      jenisKelamin,
      namaOrangtua,
      nomorHp,
      tinggalBersama,
      jarakRumahKm,
      isSekolah,
      namaSekolah,
      alasanSekolah: formattedAlasan,
      kkKabupaten,
      kkKecamatan,
      kkKelurahan,
      kkRw,
      kkRt,
      kkJalan,
      domisiliKabupaten,
      domisiliKecamatan,
      domisiliKelurahan,
      domisiliRw,
      domisiliRt,
      domisiliJalan,
    });

    if (!validationResult.success) {
      const firstError = validationResult.error.issues[0]?.message;
      return {
        success: false,
        message: firstError || "Periksa kembali kelengkapan data anak.",
      };
    }

    const validasiSekarang =
      formData.get("validasiSekarang")?.toString() === "true" ||
      formData.get("validasiSekarang")?.toString() === "1";
    const idempotencyKey = formData.get("idempotencyKey")?.toString()?.trim() || null;

    return await withServerIdempotency({
      idempotencyKey: idempotencyKey ? `anak:edit:${user.id}:${dataAnakId}:${idempotencyKey}` : null,
      signatureKey: `anak:edit-inflight:${user.id}:${dataAnakId}`,
      execute: async () => {
        const nowIso = new Date().toISOString();
        const updatePayload: Record<string, any> = {
          nama_lengkap: namaLengkap,
          tanggal_lahir: tanggalLahir,
          jenis_kelamin: jenisKelamin,
          nama_orangtua: namaOrangtua,
          nomor_hp: nomorHp,
          tinggal_bersama: tinggalBersama,
          jarak_rumah_km: jarakRumahKm,
          is_sekolah: isSekolah,
          nama_sekolah: namaSekolah,
          alasan_sekolah: formattedAlasan,
          updated_at: nowIso,
          is_updated_by_paud: isPaudKomunitas ? true : Boolean(existingChild.is_updated_by_paud),
          terakhir_diperbarui_at: nowIso,
          diperbarui_oleh: user.id,
          ...(validasiSekarang
            ? {
                status_approval: "approved",
                validated_by: user.id,
                validated_at: nowIso,
              }
            : {}),
        };

        const adminClient = createAdminClient();
        const clientToUse = adminClient || supabase;

        const { data: updatedChild, error: updateError } = await clientToUse
          .from("data_anak")
          .update(updatePayload)
          .eq("id", dataAnakId)
          .select(DATA_ANAK_FULL_COLUMNS)
          .single();

        if (updateError || !updatedChild) {
          return {
            success: false,
            message:
              "Gagal memperbarui data anak: " +
              (updateError?.message || "Kesalahan database"),
          };
        }

        // Pastikan validator/editor otomatis tercatat di anggota_komunitas PAUD jika belum ada
        const targetPaudId = updatedChild.komunitas_id || (komunitasId ? toValidKomunitasUUID(komunitasId) : null);
        if (targetPaudId && user?.id) {
          try {
            await supabase.from("anggota_komunitas").upsert(
              {
                komunitas_id: targetPaudId,
                user_id: user.id,
                peran: "Pendidik",
                status: "approved",
              },
              { onConflict: "komunitas_id,user_id", ignoreDuplicates: true }
            );
          } catch (e) {
            // Non-blocking
          }
        }

        revalidatePath(`/komunitas/${komunitasId}/data`);
        revalidatePath(`/komunitas/${komunitasId}`);
        revalidatePath("/cek-progres");
        revalidatePath("/komunitas");
        revalidatePath("/data-anak");
        revalidatePath("/data-ats");
        revalidatePath("/profil");
        revalidatePath("/");

        await triggerDataAnakCacheInvalidation();

        const parsedUpdated = parseDataAnakDetails(updatedChild.alasan_sekolah);
        const latestHistory = editHistoryList[editHistoryList.length - 1];

        return {
          success: true,
          message: validasiSekarang
            ? "Data anak berhasil disimpan dan divalidasi!"
            : "Data anak berhasil diperbarui!",
          data: {
            id: updatedChild.id,
            nama_lengkap: updatedChild.nama_lengkap,
            tanggal_lahir: updatedChild.tanggal_lahir,
            jenis_kelamin: updatedChild.jenis_kelamin,
            nama_orangtua: updatedChild.nama_orangtua,
            nomor_hp: updatedChild.nomor_hp,
            tinggal_bersama: updatedChild.tinggal_bersama,
            jarak_rumah_km: updatedChild.jarak_rumah_km,
            is_sekolah: updatedChild.is_sekolah,
            nama_sekolah: updatedChild.nama_sekolah,
            alasan_sekolah: parsedUpdated.alasan,
            kk_kabupaten: parsedUpdated.kkKabupaten,
            kk_kecamatan: parsedUpdated.kkKecamatan,
            kk_kelurahan: parsedUpdated.kkKelurahan,
            kk_rw: parsedUpdated.kkRw,
            kk_rt: parsedUpdated.kkRt,
            kk_jalan: parsedUpdated.kkJalan,
            domisili_kabupaten: parsedUpdated.domisiliKabupaten,
            domisili_kecamatan: parsedUpdated.domisiliKecamatan,
            domisili_kelurahan: parsedUpdated.domisiliKelurahan,
            domisili_rw: parsedUpdated.domisiliRw,
            domisili_rt: parsedUpdated.domisiliRt,
            domisili_jalan: parsedUpdated.domisiliJalan,
            komunitas_id: updatedChild.komunitas_id,
            status_approval: updatedChild.status_approval || "pending",
            validated_by: updatedChild.validated_by,
            validated_at: updatedChild.validated_at,
            is_updated_by_paud: Boolean(updatedChild.is_updated_by_paud),
            terakhir_diperbarui_at: updatedChild.terakhir_diperbarui_at,
            diperbarui_oleh: updatedChild.diperbarui_oleh,
            terakhir_diperbarui_oleh_nama: latestHistory?.nama || profile?.nama_lengkap || null,
            terakhir_diperbarui_oleh_role: latestHistory?.role || editorRoleTitle || null,
            terakhir_diperbarui_oleh_komunitas: latestHistory?.komunitas || editorKomunitasNama || null,
            edit_history: editHistoryList,
            created_by: updatedChild.created_by,
            created_at: updatedChild.created_at,
          },
        };
      },
    });
  } catch (err: any) {
    console.error("Error updateDataAnak:", err);
    return {
      success: false,
      message: err.message || "Gagal memperbarui data anak.",
    };
  }
}

/**
 * Server Action: Mencatat Mutasi Siswa / Pindah Sekolah Asal
 */
export async function mutasiDataAnak(
  dataAnakId: string,
  payload: {
    sekolahAsal: string;
    sekolahTujuan: string;
    jenisMutasi?: string;
    tanggalMutasi?: string;
    catatan?: string;
    komunitasId?: string;
  }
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
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk memproses mutasi siswa.",
      };
    }

    if (!payload.sekolahTujuan || payload.sekolahTujuan.trim().length < 2) {
      return {
        success: false,
        message: "Nama sekolah / satuan PAUD tujuan mutasi wajib diisi.",
      };
    }

    const { data: existingChild, error: fetchError } = await supabase
      .from("data_anak")
      .select("id, nama_lengkap, created_by, komunitas_id, alasan_sekolah, edit_history")
      .eq("id", dataAnakId)
      .maybeSingle();

    if (fetchError || !existingChild) {
      return {
        success: false,
        message: "Data anak tidak ditemukan atau sudah dihapus.",
      };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const actorName =
      profile?.nama_lengkap ||
      user.user_metadata?.nama_lengkap ||
      user.email?.split("@")[0] ||
      "Pengurus";
    const actorRole = profile?.is_super_admin ? "Admin Pusat" : "Pengurus Satuan PAUD";

    const mutasiTag = `[MUTASI: Asal: ${payload.sekolahAsal || "-"} | Tujuan: ${payload.sekolahTujuan} | Jenis: ${payload.jenisMutasi || "Pindah Sekolah"} | Catatan: ${payload.catatan || "-"}] [MUTASI_PADA: ${nowIso}] [MUTASI_OLEH: ${actorName}]`;
    const updatedAlasan = `${existingChild.alasan_sekolah || ""} ${mutasiTag}`.trim();

    let newHistory = Array.isArray(existingChild.edit_history) ? [...existingChild.edit_history] : [];
    newHistory.push({
      waktu: nowIso,
      nama: actorName,
      role: actorRole,
      komunitas: payload.komunitasId || existingChild.komunitas_id || "",
      aksi: "mutasi",
      catatan: `Mutasi dari ${payload.sekolahAsal || "PAUD asal"} ke ${payload.sekolahTujuan}`,
    });

    const updateFields: any = {
      status_approval: "mutasi",
      alasan_sekolah: updatedAlasan,
      edit_history: newHistory,
      updated_at: nowIso,
      terakhir_diperbarui_at: nowIso,
      terakhir_diperbarui_oleh_nama: actorName,
      terakhir_diperbarui_oleh_role: actorRole,
      diperbarui_oleh: user.id,
    };

    const { error: updateError } = await supabase
      .from("data_anak")
      .update(updateFields)
      .eq("id", dataAnakId);

    if (updateError) {
      return {
        success: false,
        message: "Gagal mencatat mutasi siswa: " + updateError.message,
      };
    }

    const targetKom = payload.komunitasId || existingChild.komunitas_id;
    if (targetKom) {
      revalidatePath(`/komunitas/${targetKom}/data`);
      revalidatePath(`/komunitas/${targetKom}`);
    }
    revalidatePath("/komunitas");
    revalidatePath("/data-anak");
    revalidatePath("/data-ats");
    await triggerDataAnakCacheInvalidation();

    return {
      success: true,
      message: `Mutasi siswa atas nama ${existingChild.nama_lengkap} ke ${payload.sekolahTujuan} berhasil dicatat.`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Gagal memproses mutasi siswa.",
    };
  }
}

/**
 * Server Action: Mencatat Status Keluar Anak dari Satuan PAUD
 */
export async function keluarDataAnak(
  dataAnakId: string,
  komunitasId: string,
  _payload?: {
    alasanKeluar?: string;
    catatan?: string;
  }
): Promise<{
  success: boolean;
  message: string;
}> {
  return deleteDataAnak(dataAnakId, komunitasId);
}

/**
 * Server Action: Menghapus Data Anak dari daftar aktif (Soft Delete)
 */
export async function deleteDataAnak(
  dataAnakId: string,
  komunitasId?: string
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
        message: "Silakan masuk terlebih dahulu untuk menghapus data anak.",
      };
    }

    const { data: existingChild, error: fetchError } = await supabase
      .from("data_anak")
      .select("id, nama_lengkap, created_by, komunitas_id, alasan_sekolah, edit_history")
      .eq("id", dataAnakId)
      .maybeSingle();

    if (fetchError || !existingChild) {
      return {
        success: false,
        message: "Data anak tidak ditemukan atau sudah dihapus.",
      };
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", user.id)
      .maybeSingle();

    const isSuperOrPusat = isSuperOrAdminPusat({
      ...profile,
      id: user.id,
      email: profile?.email || user.email,
      nama_lengkap: profile?.nama_lengkap || user.user_metadata?.nama_lengkap,
    });
    const isCreator = existingChild.created_by === user.id;

    if (!isSuperOrPusat && !isCreator) {
      const targetKomId = toValidKomunitasUUID(komunitasId || existingChild.komunitas_id);
      let isAuthorized = false;

      if (targetKomId) {
        const { data: membership } = await supabase
          .from("anggota_komunitas")
          .select("peran, status")
          .eq("user_id", user.id)
          .eq("komunitas_id", targetKomId)
          .eq("status", "approved")
          .maybeSingle();

        const roleLower = (membership?.peran || "").toLowerCase();
        isAuthorized =
          roleLower.includes("admin") ||
          roleLower.includes("kepala") ||
          roleLower.includes("guru") ||
          roleLower.includes("pendidik") ||
          roleLower.includes("tutor") ||
          roleLower.includes("pengelola") ||
          roleLower.includes("pengurus") ||
          roleLower.includes("pimpinan") ||
          roleLower.includes("kader");
      }

      if (!isAuthorized && existingChild.komunitas_id) {
        const childKomId = toValidKomunitasUUID(existingChild.komunitas_id);
        if (childKomId && childKomId !== targetKomId) {
          const { data: membershipChild } = await supabase
            .from("anggota_komunitas")
            .select("peran, status")
            .eq("user_id", user.id)
            .eq("komunitas_id", childKomId)
            .eq("status", "approved")
            .maybeSingle();

          const roleLower = (membershipChild?.peran || "").toLowerCase();
          isAuthorized =
            roleLower.includes("admin") ||
            roleLower.includes("kepala") ||
            roleLower.includes("guru") ||
            roleLower.includes("pendidik") ||
            roleLower.includes("tutor") ||
            roleLower.includes("pengelola") ||
            roleLower.includes("pengurus") ||
            roleLower.includes("pimpinan") ||
            roleLower.includes("kader");
        }
      }

      if (!isAuthorized) {
        return {
          success: false,
          message: "Akses ditolak: Anda tidak memiliki izin untuk menghapus data anak ini.",
        };
      }
    }

    const nowIso = new Date().toISOString();
    const deleterName =
      profile?.nama_lengkap ||
      user.user_metadata?.nama_lengkap ||
      user.email?.split("@")[0] ||
      "Pengurus";
    const deleterRole = isSuperOrPusat ? "Admin Pusat" : "Pengurus / Kader";

    const updatedAlasan = `${existingChild.alasan_sekolah || ""} [DIHAPUS_PADA: ${nowIso}] [DIHAPUS_OLEH: ${deleterName}]`.trim();

    let currentHistory = Array.isArray(existingChild.edit_history) ? [...existingChild.edit_history] : [];
    currentHistory.push({
      waktu: nowIso,
      nama: deleterName,
      role: deleterRole,
      komunitas: komunitasId || existingChild.komunitas_id || "",
      aksi: "hapus",
      catatan: "Data anak dinonaktifkan / dihapus dari daftar aktif",
    });

    const { error: softDeleteError } = await supabase
      .from("data_anak")
      .update({
        status_approval: "deleted",
        alasan_sekolah: updatedAlasan,
        edit_history: currentHistory,
        updated_at: nowIso,
        terakhir_diperbarui_at: nowIso,
        terakhir_diperbarui_oleh_nama: deleterName,
        terakhir_diperbarui_oleh_role: deleterRole,
        diperbarui_oleh: user.id,
      })
      .eq("id", dataAnakId);

    if (softDeleteError) {
      console.error("Gagal soft delete data anak:", softDeleteError);
      return {
        success: false,
        message: "Gagal menghapus data anak: " + softDeleteError.message,
      };
    }

    const targetKomId = komunitasId || existingChild.komunitas_id;
    if (targetKomId) {
      revalidatePath(`/komunitas/${targetKomId}/data`);
      revalidatePath(`/komunitas/${targetKomId}`);
    }
    revalidatePath("/komunitas");
    revalidatePath("/data-anak");
    revalidatePath("/data-ats");
    revalidatePath("/profil");
    revalidatePath("/cek-progres");
    revalidatePath("/");

    await triggerDataAnakCacheInvalidation();

    return {
      success: true,
      message: `Data anak ${existingChild.nama_lengkap} berhasil dihapus dari daftar aktif.`,
    };
  } catch (err: any) {
    console.error("Error deleteDataAnak:", err);
    return {
      success: false,
      message: err.message || "Gagal menghapus data anak.",
    };
  }
}

/**
 * Server Action: Memulihkan Data Anak yang sebelumnya Dihapus
 */
export async function restoreDataAnak(
  dataAnakId: string,
  komunitasId?: string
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
        message: "Silakan masuk terlebih dahulu untuk memulihkan data anak.",
      };
    }

    const { data: existingChild, error: fetchError } = await supabase
      .from("data_anak")
      .select("id, nama_lengkap, created_by, komunitas_id, alasan_sekolah, edit_history")
      .eq("id", dataAnakId)
      .maybeSingle();

    if (fetchError || !existingChild) {
      return {
        success: false,
        message: "Data anak tidak ditemukan.",
      };
    }

    const nowIso = new Date().toISOString();
    const cleanedAlasan = (existingChild.alasan_sekolah || "")
      .replace(/\[DIHAPUS_PADA\s*:\s*[^\]]+\]/gi, "")
      .replace(/\[DIHAPUS_OLEH\s*:\s*([^\]]+)\]/gi, "")
      .trim();

    const { error: restoreError } = await supabase
      .from("data_anak")
      .update({
        status_approval: "pending",
        alasan_sekolah: `${cleanedAlasan} [DIPULIHKAN_PADA: ${nowIso}]`.trim(),
        updated_at: nowIso,
        terakhir_diperbarui_at: nowIso,
        diperbarui_oleh: user.id,
      })
      .eq("id", dataAnakId);

    if (restoreError) {
      return {
        success: false,
        message: "Gagal memulihkan data anak: " + restoreError.message,
      };
    }

    const targetKom = komunitasId || existingChild.komunitas_id;
    if (targetKom) {
      revalidatePath(`/komunitas/${targetKom}/data`);
      revalidatePath(`/komunitas/${targetKom}`);
    }
    revalidatePath("/komunitas");
    revalidatePath("/data-anak");
    await triggerDataAnakCacheInvalidation();

    return {
      success: true,
      message: `Data anak ${existingChild.nama_lengkap} berhasil dipulihkan ke status Menunggu Validasi.`,
    };
  } catch (err: any) {
    return {
      success: false,
      message: err.message || "Gagal memulihkan data anak.",
    };
  }
}

/**
 * Server Action: Mencari kontak lembaga dan akun Admin/Kader mitra untuk koordinasi chat langsung antar Posyandu & PAUD
 */
export async function getCrossCommunityAdminForChatAction(params: {
  targetType: "paud" | "posyandu";
  namaSekolah?: string | null;
  kelurahan?: string | null;
  rw?: string | null;
  rt?: string | null;
  childId?: string | null;
  komunitasId?: string | null;
}): Promise<{
  success: boolean;
  message?: string;
  targetKomunitas: {
    id: string;
    nama: string;
    jenis: string;
    kontak?: string | null;
    lokasi?: string | null;
    kecamatan?: string | null;
    kelurahan?: string | null;
  } | null;
  adminUser: {
    id: string;
    nama_lengkap: string;
    email?: string | null;
    avatar_url?: string | null;
    peran?: string | null;
  } | null;
  allAdminsCount: number;
}> {
  try {
    const supabase = await createClient();

    let targetKom: any = null;

    if (params.targetType === "paud") {
      let nama = (params.namaSekolah || "").trim();
      if (!nama || nama.toLowerCase().includes("belum")) {
        // Coba cari PAUD di kelurahan anak jika sekolah belum diisi spesifik
        if (params.kelurahan) {
          const { data: paudNearby } = await supabase
            .from("komunitas")
            .select("id, nama, jenis, kontak, lokasi, kecamatan, kelurahan")
            .in("jenis", ["satuan_paud", "pkbm_skb"])
            .ilike("kelurahan", `%${params.kelurahan}%`)
            .limit(1)
            .maybeSingle();

          if (paudNearby) {
            targetKom = paudNearby;
          }
        }

        if (!targetKom) {
          return {
            success: false,
            message: "Data sekolah PAUD anak belum terdata. Pilih atau lengkapi nama sekolah di Edit Data terlebih dahulu.",
            targetKomunitas: null,
            adminUser: null,
            allAdminsCount: 0,
          };
        }
      }

      if (!targetKom) {
        // Cari di RAW_PAUD_PKBM_TEGAL
        const paudSeed = findPaudForChild(nama);
        if (paudSeed?.id) {
          const { data: dbKom } = await supabase
            .from("komunitas")
            .select("id, nama, jenis, kontak, lokasi, kecamatan, kelurahan")
            .eq("id", paudSeed.id)
            .maybeSingle();

          targetKom = dbKom || {
            id: paudSeed.id,
            nama: paudSeed.nama,
            jenis: "satuan_paud",
            kontak: paudSeed.kontak || null,
            lokasi: paudSeed.lokasi || null,
            kecamatan: paudSeed.kecamatan,
            kelurahan: paudSeed.kelurahan,
          };
        } else {
          // Cari di database komunitas jenis satuan_paud / pkbm_skb
          const { data: dbSearch } = await supabase
            .from("komunitas")
            .select("id, nama, jenis, kontak, lokasi, kecamatan, kelurahan")
            .or(`nama.ilike.%${nama}%,nama_komunitas.ilike.%${nama}%`)
            .in("jenis", ["satuan_paud", "pkbm_skb"])
            .limit(1)
            .maybeSingle();

          if (dbSearch) {
            targetKom = dbSearch;
          } else {
            targetKom = {
              id: "paud-general",
              nama: nama,
              jenis: "satuan_paud",
              kontak: null,
              lokasi: null,
              kecamatan: null,
              kelurahan: null,
            };
          }
        }
      }
    } else {
      // targetType === "posyandu"
      const match = findPosyanduForChild({
        domisili_kelurahan: params.kelurahan,
        domisili_rw: params.rw,
        domisili_rt: params.rt,
      });

      if (match.id) {
        const { data: dbKom } = await supabase
          .from("komunitas")
          .select("id, nama, jenis, kontak, lokasi, kecamatan, kelurahan")
          .eq("id", match.id)
          .maybeSingle();

        targetKom = dbKom || {
          id: match.id,
          nama: match.nama,
          jenis: "posyandu",
          kontak: match.kontak || null,
          lokasi: null,
          kecamatan: match.kecamatan,
          kelurahan: match.kelurahan,
        };
      } else {
        // Cari posyandu di kelurahan tersebut
        const { data: posDb } = await supabase
          .from("komunitas")
          .select("id, nama, jenis, kontak, lokasi, kecamatan, kelurahan")
          .eq("jenis", "posyandu")
          .ilike("kelurahan", `%${params.kelurahan || ""}%`)
          .limit(1)
          .maybeSingle();

        if (posDb) {
          targetKom = posDb;
        } else {
          targetKom = {
            id: "posyandu-general",
            nama: match.nama || `Posyandu Kel. ${params.kelurahan || "Wilayah"}`,
            jenis: "posyandu",
            kontak: match.kontak || null,
            lokasi: null,
            kecamatan: match.kecamatan,
            kelurahan: match.kelurahan,
          };
        }
      }
    }

    // Jika targetKomunitas memiliki ID valid di database, cari anggota admin/kader
    let adminUser: any = null;
    let allAdminsCount = 0;

    if (targetKom?.id && targetKom.id !== "paud-general" && targetKom.id !== "posyandu-general") {
      const validKomId = toValidKomunitasUUID(targetKom.id);
      const { data: members } = await supabase
        .from("anggota_komunitas")
        .select(`
          user_id,
          peran,
          profiles:user_id (
            id,
            nama_lengkap,
            email,
            avatar_url
          )
        `)
        .eq("komunitas_id", validKomId)
        .eq("status", "approved")
        .order("created_at", { ascending: true });

      if (members && members.length > 0) {
        // Prioritaskan peran Admin, Kepala Sekolah, Kader, Pengurus, Guru, Pendidik
        const adminMembers = members.filter((m: any) => {
          const p = (m.peran || "").toLowerCase();
          return (
            p.includes("admin") ||
            p.includes("kepala") ||
            p.includes("kader") ||
            p.includes("guru") ||
            p.includes("pengurus") ||
            p.includes("bidan") ||
            p.includes("pendidik") ||
            p.includes("tutor")
          );
        });

        allAdminsCount = adminMembers.length > 0 ? adminMembers.length : members.length;
        const chosen = adminMembers[0] || members[0];
        const prof = (chosen as any).profiles;

        if (prof) {
          adminUser = {
            id: prof.id,
            nama_lengkap: prof.nama_lengkap || "Pengurus Komunitas",
            email: prof.email,
            avatar_url: prof.avatar_url,
            peran: chosen.peran,
          };
        }
      }
    }

    return {
      success: true,
      targetKomunitas: targetKom,
      adminUser,
      allAdminsCount,
    };
  } catch (err: any) {
    console.error("Error getCrossCommunityAdminForChatAction:", err);
    return {
      success: false,
      message: err.message || "Gagal mencari data admin komunitas mitra.",
      targetKomunitas: null,
      adminUser: null,
      allAdminsCount: 0,
    };
  }
}




