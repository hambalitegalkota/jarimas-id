import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Normalisasi alamat email (trim + lowercase) untuk konsistensi pencocokan & penyimpanan.
 */
export function normalizeEmail(email?: string | null): string {
  return (email || "").trim().toLowerCase();
}

/**
 * Normalisasi username (trim, lowercase, tanpa awalan @).
 */
export function normalizeUsername(username?: string | null): string {
  return (username || "").trim().toLowerCase().replace(/^@+/, "");
}

/**
 * Escape karakter wildcard SQL LIKE (% dan _ dan \) sebelum dipass ke .ilike().
 */
export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Convert any string identifier (e.g. "kom-posyandu-1", "kom-warga-1") into a valid, deterministic UUID format.
 * If the input is already a valid UUID, returns it normalized in lowercase.
 */
export function toValidUUID(input?: string | null): string {
  if (!input || typeof input !== "string") {
    return "00000000-0000-4000-8000-000000000000";
  }

  const trimmed = input.trim();
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  // 128-bit deterministic hash from string using multiple prime seeds
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let h3 = 0x9e3779b9;
  let h4 = 0x1b873593;

  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ (code >> 2), 1597334677);
    h3 = Math.imul(h3 ^ (code << 3), 3849203117);
    h4 = Math.imul(h4 ^ (code + i), 2246822507);
  }

  const hex1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const hex2 = (h2 >>> 0).toString(16).padStart(8, "0");
  const hex3 = (h3 >>> 0).toString(16).padStart(8, "0");
  const hex4 = (h4 >>> 0).toString(16).padStart(8, "0");

  const fullHex = `${hex1}${hex2}${hex3}${hex4}`;

  // Format as standard UUID v4: 8-4-4-4-12
  const p1 = fullHex.substring(0, 8);
  const p2 = fullHex.substring(8, 12);
  const p3 = "4" + fullHex.substring(13, 16);
  const p4 = "8" + fullHex.substring(17, 20);
  const p5 = fullHex.substring(20, 32);

  return `${p1}-${p2}-${p3}-${p4}-${p5}`.toLowerCase();
}

/**
 * Menyamarkan nama (anak maupun orang tua) untuk pengguna yang belum registrasi di aplikasi
 * atau yang belum memiliki hak akses detail identitas:
 * Memberikan tanda bintang 3 setelah huruf nama depan (misal: "SHINTA NUR RACHMAH" -> "S***", "TIKA MUSTIKA" -> "T***").
 */
export function maskNama(nama?: string | null, fallback = "-"): string {
  if (!nama || !nama.trim()) return fallback;
  const trimmed = nama.trim();
  const lower = trimmed.toLowerCase();
  if (
    trimmed === "-" ||
    trimmed === "0" ||
    lower === "belum tahu" ||
    lower === "tidak diketahui" ||
    lower === "belum ada"
  ) {
    return fallback;
  }
  // Jika nama sudah disamarkan sebelumnya (misal "S***"), kembalikan langsung
  if (trimmed.endsWith("***") && trimmed.length <= 5) {
    return trimmed;
  }
  // Ambil karakter huruf/alfanumerik pertama
  const match = trimmed.match(/[a-zA-Z0-9]/);
  const firstChar = match ? match[0].toUpperCase() : trimmed.charAt(0).toUpperCase();
  return `${firstChar}***`;
}

/**
 * Normalisasi nilai peran untuk tipe data enum Postgres user_role_enum
 * Postgres user_role_enum bertipe lowercase: 'kader' | 'pengurus' | 'anggota' | 'super_admin'
 */
export function normalizeRoleForDb(peran: string): string {
  const p = (peran || "").toLowerCase().trim();
  if (
    p.includes("kader") ||
    p.includes("medis") ||
    p.includes("kesehatan") ||
    p.includes("nakes") ||
    p.includes("bidan") ||
    p.includes("plkb") ||
    p.includes("pkk")
  ) {
    return "kader";
  }
  if (
    p.includes("pengurus") ||
    p.includes("pendidik") ||
    p.includes("kependidikan") ||
    p.includes("admin") ||
    p.includes("ketua") ||
    p.includes("kepala")
  ) {
    return "pengurus";
  }
  if (p === "super admin" || p === "super_admin") {
    return "super_admin";
  }
  return "anggota";
}

/**
 * Format tampilan teks peran untuk antarmuka pengguna (Title Case / Bahasa Indonesia)
 */
export function formatPeranDisplay(peran?: string | null): string {
  if (!peran) return "Anggota";
  const p = peran.trim();
  const pLower = p.toLowerCase();
  if (pLower === "kader") return "Kader";
  if (pLower === "pengurus") return "Pengurus";
  if (pLower === "anggota") return "Anggota";
  if (pLower === "super_admin" || pLower === "super admin") return "Super Admin";
  if (pLower === "admin_pusat" || pLower === "admin pusat") return "Admin Pusat";
  if (pLower === "penduduk") return "Penduduk";
  if (
    pLower === "penduduk berdomisili luar kota" ||
    pLower === "penduduk domisili di luar" ||
    pLower === "penduduk domisili diluar"
  ) {
    return "Penduduk Berdomisili Luar Kota";
  }
  if (pLower === "pendatang") return "Pendatang";
  if (pLower === "pengunjung") return "Pengunjung";
  if (pLower === "tenaga medis" || pLower === "medis") return "Tenaga Medis";
  if (pLower === "tenaga kesehatan" || pLower === "nakes") return "Tenaga Kesehatan";
  if (pLower === "plkb") return "PLKB";
  if (pLower === "pkk") return "PKK";
  if (pLower === "guru paud" || pLower === "guru") return "Guru PAUD";
  if (pLower === "kepala sekolah" || pLower === "kepala paud") return "Kepala Sekolah";
  if (pLower === "orangtua/wali murid" || pLower === "wali murid") return "Orangtua/Wali Murid";
  if (pLower === "komite") return "Komite";
  if (pLower === "alumni") return "Alumni";
  if (pLower === "tim pembina" || pLower === "pembina") return "Tim Pembina";
  if (pLower === "pendamping") return "Pendamping";
  if (pLower === "mitra") return "Mitra";
  if (pLower === "admin kelurahan") return "Admin Kelurahan";
  if (pLower === "admin") return "Admin";
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/**
 * Mengecek apakah pengguna memiliki status peran Super Admin (Root Administrator Platform JARIMAS)
 * Super Admin memiliki hak akses penuh (bypass mutlak) ke seluruh komunitas, data anak usia dini, ATS,
 * laporan kader, persetujuan admin berjenjang, dan tata kelola akun.
 */
export function isSuperAdmin(profileOrUser?: {
  is_super_admin?: boolean;
  is_admin_pusat?: boolean;
  nama_lengkap?: string | null;
  email?: string | null;
  id?: string | null;
} | null): boolean {
  if (!profileOrUser) return false;

  const email = (profileOrUser.email || "").toLowerCase().trim();
  const name = (profileOrUser.nama_lengkap || "").toLowerCase().trim();

  // Akun Jarimas Indonesia adalah ADMIN PUSAT, BUKAN Super Admin!
  // Akun Ali Hambali Hidayat adalah WARGA BIASA.
  if (
    email === "jarimas.id@gmail.com" ||
    email.startsWith("jarimas.id") ||
    email.includes("jarimas.id@") ||
    email === "admin@jarimas.id" ||
    name === "jarimas indonesia" ||
    name === "jarimas" ||
    email === "kreasi.hambali@gmail.com"
  ) {
    return false;
  }

  // SUPER ADMIN HANYA AKUN HAMBALI HIDAYAT (hambali.tegalkota@gmail.com)
  if (
    email === "hambali.tegalkota@gmail.com" ||
    profileOrUser.id === "00000000-0000-0000-0000-000000000001"
  ) {
    return true;
  }

  if (name === "hambali hidayat" && email !== "kreasi.hambali@gmail.com") {
    return true;
  }

  // Jika kolom is_super_admin di database aktif dan bukan akun Jarimas Indonesia atau Ali Hambali
  if (profileOrUser.is_super_admin === true) return true;

  return false;
}

/**
 * Mengecek apakah pengguna merupakan Super Admin platform yang terlindungi (Hambali Hidayat).
 * Akun ini memiliki status permanen tertinggi dan kebal dari pencabutan status oleh admin manapun.
 */
export function isProtectedSuperAdmin(profileOrUser?: {
  is_super_admin?: boolean;
  nama_lengkap?: string | null;
  email?: string | null;
  id?: string | null;
} | null): boolean {
  if (!profileOrUser) return false;
  const email = (profileOrUser.email || "").toLowerCase().trim();
  const name = (profileOrUser.nama_lengkap || "").toLowerCase().trim();

  if (
    email === "jarimas.id@gmail.com" ||
    email.startsWith("jarimas.id") ||
    name === "jarimas indonesia" ||
    email === "kreasi.hambali@gmail.com"
  ) {
    return false;
  }

  if (
    email === "hambali.tegalkota@gmail.com" ||
    profileOrUser.id === "00000000-0000-0000-0000-000000000001"
  ) {
    return true;
  }

  if (name === "hambali hidayat" && email !== "kreasi.hambali@gmail.com") {
    return true;
  }

  return isSuperAdmin(profileOrUser);
}

/**
 * Mengecek apakah pengguna memiliki status peran Admin Pusat (Manajerial Global di bawah Super Admin)
 * Akun resmi Admin Pusat adalah Jarimas Indonesia (jarimas.id@gmail.com).
 */
export function isAdminPusat(profileOrUser?: {
  is_admin_pusat?: boolean;
  is_super_admin?: boolean;
  nama_lengkap?: string | null;
  email?: string | null;
  id?: string | null;
} | null): boolean {
  if (!profileOrUser) return false;
  if (isSuperAdmin(profileOrUser)) return false; // Super Admin adalah tingkatan di atas Admin Pusat

  const email = (profileOrUser.email || "").toLowerCase().trim();
  const name = (profileOrUser.nama_lengkap || "").toLowerCase().trim();

  // Akun Resmi Admin Pusat Platform: Jarimas Indonesia
  if (
    email === "jarimas.id@gmail.com" ||
    email.includes("jarimas.id@") ||
    email.startsWith("jarimas.id") ||
    email === "admin@jarimas.id" ||
    name === "jarimas indonesia" ||
    name === "jarimas"
  ) {
    return true;
  }

  if (profileOrUser.is_admin_pusat === true) return true;
  return false;
}

/**
 * Mengecek apakah pengguna memiliki status peran Admin Kota (khususnya Kota Tegal)
 */
export function isAdminKota(profileOrUser?: {
  is_admin_kota?: boolean;
  is_admin_pusat?: boolean;
  is_super_admin?: boolean;
  peran?: string | null;
  nama_lengkap?: string | null;
  email?: string | null;
  id?: string | null;
} | null): boolean {
  if (!profileOrUser) return false;
  if (isSuperAdmin(profileOrUser) || isAdminPusat(profileOrUser)) return false;

  if (profileOrUser.is_admin_kota === true) return true;

  const email = (profileOrUser.email || "").toLowerCase().trim();
  if (email.startsWith("adminkota.") || email.includes("adminkota@jarimas.id")) {
    return true;
  }

  const peran = (profileOrUser.peran || "").toLowerCase();
  if (peran.includes("admin kota") || peran.includes("admin_kota")) {
    return true;
  }

  return false;
}

/**
 * Mengecek apakah pengguna memiliki hak akses penuh tingkat atas (Super Admin atau Admin Pusat)
 */
export function isSuperOrAdminPusat(profileOrUser?: {
  is_admin_pusat?: boolean;
  is_super_admin?: boolean;
  nama_lengkap?: string | null;
  email?: string | null;
  id?: string | null;
} | null): boolean {
  if (!profileOrUser) return false;
  return isSuperAdmin(profileOrUser) || isAdminPusat(profileOrUser);
}

/**
 * Mengecek apakah pengguna memiliki hak akses manajerial wilayah tingkat atas (Super Admin, Admin Pusat, atau Admin Kota)
 */
export function isSuperOrAdminPusatOrKota(profileOrUser?: {
  is_admin_kota?: boolean;
  is_admin_pusat?: boolean;
  is_super_admin?: boolean;
  peran?: string | null;
  nama_lengkap?: string | null;
  email?: string | null;
  id?: string | null;
} | null): boolean {
  if (!profileOrUser) return false;
  return isSuperAdmin(profileOrUser) || isAdminPusat(profileOrUser) || isAdminKota(profileOrUser);
}

/**
 * Mengecek apakah pengguna memiliki peran sebagai Admin Bidang (SPM) tertentu atau umum
 */
export function isAdminBidang(
  profileOrRole?: any,
  targetBidang?: string
): boolean {
  if (!profileOrRole) return false;

  // Jika input adalah string peran langsung
  if (typeof profileOrRole === "string") {
    const p = profileOrRole.toLowerCase();
    if (!p.includes("admin bidang") && !p.includes("admin_bidang")) return false;
    if (!targetBidang) return true;
    return p.includes(targetBidang.toLowerCase().replace(/_/g, " "));
  }

  // Jika berupa array string (admin_bidang)
  if (Array.isArray(profileOrRole.admin_bidang) && profileOrRole.admin_bidang.length > 0) {
    if (!targetBidang) return true;
    const targetClean = targetBidang.toLowerCase().replace(/_/g, "");
    return profileOrRole.admin_bidang.some((b: string) =>
      b.toLowerCase().replace(/_/g, "").includes(targetClean)
    );
  }

  // Cek pada list komunitas
  if (Array.isArray(profileOrRole.komunitas_list)) {
    return profileOrRole.komunitas_list.some((c: any) => {
      const p = (c.peran || "").toLowerCase();
      if (!p.includes("admin bidang") && !p.includes("admin_bidang")) return false;
      if (!targetBidang) return true;
      return p.includes(targetBidang.toLowerCase().replace(/_/g, " "));
    });
  }

  return false;
}

/**
 * Mengecek apakah peran tertentu merupakan peran Admin / Pengurus / Kader
 */
export function isRoleAdmin(peran?: string | null): boolean {
  if (!peran) return false;
  const p = peran.toLowerCase().trim();
  if (
    p === "anggota" ||
    p === "warga" ||
    p === "penduduk" ||
    p === "pendatang" ||
    p === "pengunjung" ||
    p === "mitra" ||
    p === "pendamping" ||
    p === "penduduk berdomisili luar kota" ||
    p === "penduduk domisili diluar" ||
    p === "penduduk domisili di luar"
  ) {
    return false;
  }
  return (
    p.includes("admin") ||
    p.includes("pengurus") ||
    p.includes("kader") ||
    p.includes("ketua") ||
    p.includes("pengelola") ||
    p.includes("pimpinan") ||
    p.includes("super_admin") ||
    p.includes("super admin") ||
    p.includes("admin_pusat") ||
    p.includes("admin pusat") ||
    p.includes("admin bidang") ||
    p.includes("admin_bidang") ||
    p.includes("nakes") ||
    p.includes("bidan") ||
    p.includes("kepala") ||
    p.includes("guru") ||
    p.includes("tenaga") ||
    p.includes("pendidik") ||
    p.includes("tutor") ||
    p.includes("instruktur") ||
    p.includes("pamong")
  );
}

/**
 * Mengecek apakah peran memiliki hak akses penuh ke seluruh unsur Profil Data Komunitas
 * Sesuai regulasi: data lengkap hanya dapat dilihat oleh Admin Komunitas Warga Kita (di level RT),
 * Admin PAUD, dan Admin/Kader Posyandu.
 */
export function hasFullProfilDataAccess(
  peran?: string | null,
  isAdminOrKader: boolean = false
): boolean {
  if (isAdminOrKader) return true;
  if (!peran) return false;
  return isRoleAdmin(peran);
}

/**
 * Format angka numerik ke format mata uang Rupiah Indonesia (IDR)
 */
export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Mengecek apakah pengguna memiliki hak akses penuh (Membuat, Mengedit, Mendelet) Data Anak di Komunitas
 * - Di Satuan PAUD: Admin, Kepala Sekolah, Guru PAUD / Pendidik, Super Admin -> Full Access
 * - Di Satuan PAUD: Orangtua/Wali Murid, Komite, Alumni -> Read Only
 * - Di Posyandu: Kader, Tenaga Kesehatan/Medis, Bidan, Pengurus, Super Admin -> Full Access
 * - Di Warga Kita (RT/RW/Kelurahan): Pengurus RT, Penduduk, Super Admin -> Full Access
 */
export function canManageDataAnakInKomunitas(
  jenisKomunitas?: string | null,
  peran?: string | null,
  isSuperAdmin: boolean = false
): { canCreate: boolean; canEdit: boolean; canDelete: boolean; isReadOnly: boolean } {
  if (isSuperAdmin) {
    return { canCreate: true, canEdit: true, canDelete: true, isReadOnly: false };
  }
  if (!peran) {
    return { canCreate: false, canEdit: false, canDelete: false, isReadOnly: true };
  }

  const p = peran.toLowerCase().trim();
  if (p.includes("admin pusat") || p.includes("admin_pusat") || p.includes("super admin") || p.includes("super_admin")) {
    return { canCreate: true, canEdit: true, canDelete: true, isReadOnly: false };
  }

  // Admin Bidang memiliki hak akses melihat detail seluruh data (Read-Only), tidak bisa tambah/edit/hapus
  if (p.includes("admin bidang") || p.includes("admin_bidang")) {
    return { canCreate: false, canEdit: false, canDelete: false, isReadOnly: true };
  }

  const jenis = (jenisKomunitas || "").toLowerCase().trim();

  if (jenis === "satuan_paud" || jenis === "pkbm_skb") {
    // Admin, Kepala Sekolah / PKBM, Guru PAUD / Tutor / Pamong Belajar -> Full Access
    const isEducationStaff =
      p.includes("admin") ||
      p.includes("kepala") ||
      p.includes("guru") ||
      p.includes("pendidik") ||
      p.includes("tutor") ||
      p.includes("instruktur") ||
      p.includes("pamong") ||
      p.includes("pengelola") ||
      p.includes("pengurus");

    if (isEducationStaff) {
      return { canCreate: true, canEdit: true, canDelete: true, isReadOnly: false };
    }

    // Orangtua/Wali Murid, Komite, Alumni, Warga Belajar, Pengunjung -> Read Only
    return { canCreate: false, canEdit: false, canDelete: false, isReadOnly: true };
  }

  if (jenis === "posyandu") {
    const isPosyanduStaff =
      p.includes("kader") ||
      p.includes("medis") ||
      p.includes("kesehatan") ||
      p.includes("bidan") ||
      p.includes("nakes") ||
      p.includes("plkb") ||
      p.includes("pkk") ||
      p.includes("pengurus") ||
      p.includes("admin");

    if (isPosyanduStaff) {
      return { canCreate: true, canEdit: true, canDelete: true, isReadOnly: false };
    }
    return { canCreate: false, canEdit: false, canDelete: false, isReadOnly: true };
  }

  // Warga Kita (RT, RW, Kelurahan, Kecamatan)
  const isWargaOrPengurus =
    p.includes("penduduk") ||
    p.includes("pengurus") ||
    p.includes("admin") ||
    p.includes("kader") ||
    p.includes("ketua") ||
    p.includes("pendatang");

  if (isWargaOrPengurus) {
    return { canCreate: true, canEdit: true, canDelete: true, isReadOnly: false };
  }

  return { canCreate: false, canEdit: false, canDelete: false, isReadOnly: true };
}

import type { KontakKomunitasDetail, KaderBidangItem, JadwalPosyanduDetail } from "@/types/database";

/**
 * Format nomor HP / WhatsApp menjadi tautan wa.me yang valid
 */
export function formatWhatsAppUrl(phone?: string | null, text?: string): string | null {
  if (!phone) return null;
  let clean = phone.replace(/\D/g, "");
  if (!clean) return null;
  if (clean.startsWith("0")) {
    clean = "62" + clean.slice(1);
  } else if (!clean.startsWith("62")) {
    clean = "62" + clean;
  }
  const encodedText = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${clean}${encodedText}`;
}

/**
 * Mengurai string kontak komunitas menjadi objek KontakKomunitasDetail lengkap
 */
export function parseKontakKomunitas(rawKontak?: string | null): KontakKomunitasDetail {
  const emptyKader = (): KaderBidangItem => ({ nama: "", wa: "" });
  const result: KontakKomunitasDetail = {
    utama: "",
    cakupan_wilayah: "",
    kader_pendidikan: emptyKader(),
    kader_kesehatan: emptyKader(),
    kader_pekerjaan_umum: emptyKader(),
    kader_perumahan_rakyat: emptyKader(),
    kader_trantipbumlinmas: emptyKader(),
    kader_sosial: emptyKader(),
  };

  if (!rawKontak) return result;

  const trimmed = rawKontak.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      result.utama = parsed.utama || parsed.telepon || "";
      if (parsed.cakupan_wilayah) {
        result.cakupan_wilayah = parsed.cakupan_wilayah;
      }
      if (parsed.google_maps_url) {
        result.google_maps_url = parsed.google_maps_url;
      }
      if (parsed.kader_pendidikan) {
        result.kader_pendidikan = {
          nama: parsed.kader_pendidikan.nama || "",
          wa: parsed.kader_pendidikan.wa || "",
        };
      }
      if (parsed.kader_kesehatan) {
        result.kader_kesehatan = {
          nama: parsed.kader_kesehatan.nama || "",
          wa: parsed.kader_kesehatan.wa || "",
        };
      }
      if (parsed.kader_pekerjaan_umum) {
        result.kader_pekerjaan_umum = {
          nama: parsed.kader_pekerjaan_umum.nama || "",
          wa: parsed.kader_pekerjaan_umum.wa || "",
        };
      }
      if (parsed.kader_perumahan_rakyat) {
        result.kader_perumahan_rakyat = {
          nama: parsed.kader_perumahan_rakyat.nama || "",
          wa: parsed.kader_perumahan_rakyat.wa || "",
        };
      }
      if (parsed.kader_trantipbumlinmas) {
        result.kader_trantipbumlinmas = {
          nama: parsed.kader_trantipbumlinmas.nama || "",
          wa: parsed.kader_trantipbumlinmas.wa || "",
        };
      }
      if (parsed.kader_sosial) {
        result.kader_sosial = {
          nama: parsed.kader_sosial.nama || "",
          wa: parsed.kader_sosial.wa || "",
        };
      }
      return result;
    } catch {
      // Fallback
    }
  }

  result.utama = rawKontak;
  return result;
}

/**
 * Mengurai string jadwal posyandu menjadi rincian jadwal balita, lansia, dan remaja
 */
export function parseJadwalPosyandu(rawJadwal?: string | null): JadwalPosyanduDetail {
  const defaultBalita = "Setiap Hari Rabu Minggu ke-2 Pukul 08.30 - 11.30 WIB";
  const defaultLansia = "Setiap Hari Sabtu Minggu ke-1 Pukul 08.30 - 11.00 WIB";
  const defaultRemaja = "Setiap Hari Minggu Minggu ke-3 Pukul 09.00 - 11.30 WIB";

  if (!rawJadwal) {
    return {
      balita: defaultBalita,
      lansia: defaultLansia,
      remaja: defaultRemaja,
    };
  }

  const trimmed = rawJadwal.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      return {
        balita: parsed.balita || defaultBalita,
        lansia: parsed.lansia || defaultLansia,
        remaja: parsed.remaja || defaultRemaja,
      };
    } catch {
      // fallback ke default
    }
  }

  // Jika format teks biasa lama (biasanya adalah jadwal posyandu balita)
  return {
    balita: trimmed || defaultBalita,
    lansia: defaultLansia,
    remaja: defaultRemaja,
  };
}

/**
 * Menyimpan objek jadwal posyandu menjadi string JSON
 */
export function serializeJadwalPosyandu(jadwal: {
  balita?: string | null;
  lansia?: string | null;
  remaja?: string | null;
}): string {
  return JSON.stringify({
    balita: (jadwal.balita || "").trim(),
    lansia: (jadwal.lansia || "").trim(),
    remaja: (jadwal.remaja || "").trim(),
  });
}

/**
 * Mengurai cakupan wilayah layanan posyandu (RW dan RT yang dilayani)
 */
export function parseCakupanWilayah(komunitas?: {
  id?: string | null;
  nama?: string | null;
  cakupan_wilayah?: string | null;
  kontak?: string | null;
  rw?: string | null;
  rt?: string | null;
  kelurahan?: string | null;
} | null): string {
  if (!komunitas) return "";

  // 1. Ekstraksi custom cakupan_wilayah jika ada dan bukan default lama yang hanya menyebut 1 RT
  let customCakupan = "";
  if (komunitas.cakupan_wilayah && komunitas.cakupan_wilayah.trim()) {
    customCakupan = komunitas.cakupan_wilayah.trim();
  } else if (komunitas.kontak) {
    const trimmed = komunitas.kontak.trim();
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed.cakupan_wilayah && String(parsed.cakupan_wilayah).trim()) {
          customCakupan = String(parsed.cakupan_wilayah).trim();
        }
      } catch {}
    }
  }

  const kelClean = (komunitas.kelurahan || "").toLowerCase().replace(/^(kelurahan|kel\.)\s+/i, "").trim();
  const namaClean = (komunitas.nama || "").toLowerCase();
  let rw = komunitas.rw ? String(komunitas.rw).replace(/\D/g, "").padStart(2, "0") : "";
  const rt = komunitas.rt ? String(komunitas.rt).replace(/\D/g, "").padStart(2, "0") : "";

  // Khusus Kalinyamat Kulon: Sinkronisasi Posyandu Melati 1-4 dengan RW resmi
  if (kelClean.includes("kalinyamat kulon") || namaClean.includes("kalinyamat kulon") || (namaClean.includes("melati") && kelClean.includes("kalinyamat"))) {
    if (namaClean.includes("melati 1") || namaClean.includes("melati i") || namaClean.includes("melati 01")) rw = "01";
    else if (namaClean.includes("melati 2") || namaClean.includes("melati ii") || namaClean.includes("melati 02") || namaClean.includes("melati kulon")) rw = "02";
    else if (namaClean.includes("melati 3") || namaClean.includes("melati iii") || namaClean.includes("melati 03")) rw = "03";
    else if (namaClean.includes("melati 4") || namaClean.includes("melati iv") || namaClean.includes("melati 04")) rw = "04";
  }

  // Khusus Kaligangsa: Sinkronisasi Posyandu dengan RW resmi
  if (kelClean.includes("kaligangsa") || namaClean.includes("kaligangsa")) {
    if (namaClean.includes("anggrek")) rw = "01";
    else if (namaClean.includes("bougenville")) rw = "02";
    else if (namaClean.includes("cempaka")) rw = "03";
    else if (namaClean.includes("melati")) rw = "04";
    else if (namaClean.includes("dahlia")) rw = "05";
    else if (namaClean.includes("flamboyan")) rw = "06";
    else if (namaClean.includes("rosela")) rw = "07";
  }

  // Khusus Krandon: Sinkronisasi Posyandu dengan RW resmi
  if (kelClean.includes("krandon") || namaClean.includes("krandon")) {
    if (namaClean.includes("berlian")) rw = "01";
    else if (namaClean.includes("intan")) rw = "02";
    else if (namaClean.includes("mutiara")) rw = "03";
    else if (namaClean.includes("permata")) rw = "04";
  }

  // Khusus Pesurungan Kidul: Sinkronisasi Posyandu Melati 5 dengan RW 06
  if (
    komunitas.id === "5128e73f-508b-4787-8667-a691c6d133ac" ||
    ((kelClean.includes("pesurungan kidul") || namaClean.includes("pesurungan kidul")) &&
      (namaClean.includes("melati 5") || namaClean.includes("melati v") || namaClean.includes("melati 05")))
  ) {
    rw = "06";
  }

  // Khusus Debong Tengah: Sinkronisasi Posyandu dengan RW resmi
  if (kelClean.includes("debong tengah") || namaClean.includes("debong tengah")) {
    if (namaClean.includes("anggrek 1")) rw = "01";
    else if (namaClean.includes("anggrek 2")) rw = "02";
    else if (namaClean.includes("lengkeng")) rw = "02";
    else if (namaClean.includes("teratai")) rw = "03";
    else if (namaClean.includes("anyelir a")) rw = "04";
    else if (namaClean.includes("anyelir b")) rw = "04";
    else if (namaClean.includes("bougenvil")) rw = "05";
    else if (namaClean.includes("tulip")) rw = "06";
  }

  // Pemetaan Khusus Kelurahan yang sudah disesuaikan cakupan RW & RT-nya:
  // Kalinyamat Kulon (Kecamatan Margadana)
  if (kelClean.includes("kalinyamat kulon") || namaClean.includes("kalinyamat kulon") || (namaClean.includes("melati") && kelClean.includes("kalinyamat"))) {
    const rtMapKalinyamatKulon: Record<string, number> = {
      "01": 8,
      "02": 8,
      "03": 7,
      "04": 4,
    };
    const count = rtMapKalinyamatKulon[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")}, RW Belum Tahu dan RT Belum Tahu)`;
    }
  }

  // 1. Kaligangsa (Kecamatan Margadana)
  if (kelClean.includes("kaligangsa") || namaClean.includes("kaligangsa")) {
    const rtMapKaligangsa: Record<string, number> = {
      "01": 6,
      "02": 6,
      "03": 7,
      "04": 9,
      "05": 4,
      "06": 3,
      "07": 3,
    };
    const count = rtMapKaligangsa[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")}, RW Belum Tahu dan RT Belum Tahu)`;
    }
  }

  // Jika customCakupan sudah ada dan bukan format lama "Melayani Warga RW xx (RT xx)", gunakan customCakupan
  // Khusus Kelurahan Pesurungan Kidul (Posyandu Melati 5)
  if (
    komunitas.id === "5128e73f-508b-4787-8667-a691c6d133ac" ||
    ((kelClean.includes("pesurungan kidul") || namaClean.includes("pesurungan kidul")) &&
      (namaClean.includes("melati 5") || namaClean.includes("melati v") || namaClean.includes("melati 05")))
  ) {
    return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
  }

  // Khusus Kelurahan Krandon (Kecamatan Margadana)
  if (kelClean.includes("krandon") || namaClean.includes("krandon")) {
    if (namaClean.includes("berlian")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05), RW 08 dan RW - RT Tidak Tahu";
    }
    if (namaClean.includes("intan")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("mutiara")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("permata")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    const rtMapKrandon: Record<string, number> = {
      "01": 5,
      "02": 7,
      "03": 5,
      "04": 7,
    };
    const count = rtMapKrandon[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // Khusus Kelurahan Debong Tengah (Kecamatan Tegal Selatan)
  if (kelClean.includes("debong tengah") || namaClean.includes("debong tengah")) {
    if (namaClean.includes("anggrek 1")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("anggrek 2")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("lengkeng")) {
      return "Melayani Warga RW 02 (RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("teratai")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("anyelir a")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("anyelir b")) {
      return "Melayani Warga RW 04 (RT 04, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("bougenvil") || namaClean.includes("bougenville")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("tulip")) {
      return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    const rtMapDebongTengah: Record<string, number> = {
      "01": 5,
      "02": 6,
      "03": 5,
      "04": 7,
      "05": 6,
      "06": 6,
    };
    const count = rtMapDebongTengah[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // Khusus Kelurahan Slerok (Kecamatan Tegal Timur)
  if (kelClean.includes("slerok") || namaClean.includes("slerok")) {
    if (namaClean.includes("abimanyu")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("bima 1") || (namaClean.includes("bima i") && !namaClean.includes("bima ii"))) {
      return "Melayani Warga RW 02 (RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("bima 2") || namaClean.includes("bima ii")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("subali")) {
      return "Melayani Warga RW 02 (RT 08, RT 11, RT 12 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sukosrono") || namaClean.includes("sukrosono")) {
      return "Melayani Warga RW 02 (RT 09, RT 10 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("arjuna 1") || (namaClean.includes("arjuna i") && !namaClean.includes("arjuna ii"))) {
      return "Melayani Warga RW 03 (RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("arjuna 2") || namaClean.includes("arjuna ii")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("srikandi")) {
      return "Melayani Warga RW 03 (RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sumbodro 1") || (namaClean.includes("sumbodro i") && !namaClean.includes("sumbodro ii"))) {
      return "Melayani Warga RW 04 (RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sumbodro 2") || namaClean.includes("sumbodro ii")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("werkudoro 1") || (namaClean.includes("werkudoro i") && !namaClean.includes("werkudoro ii"))) {
      return "Melayani Warga RW 05 (RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("werkudoro 2") || namaClean.includes("werkudoro ii")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("nakula 1") || (namaClean.includes("nakula i") && !namaClean.includes("nakula ii"))) {
      return "Melayani Warga RW 06 (RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("nakula 2") || namaClean.includes("nakula ii")) {
      return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Randugunting (Kecamatan Tegal Selatan)
  if (kelClean.includes("randugunting") || namaClean.includes("randugunting")) {
    if (namaClean.includes("ketilang")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("merpati")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("puter")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("nuri")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("gelatik")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("ababil")) {
      return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kasuari")) {
      return "Melayani Warga RW 07 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("cendrawasih")) {
      return "Melayani Warga RW 08 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("rajawali")) {
      return "Melayani Warga RW 09 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("garuda b") || namaClean.includes("garuda 2") || namaClean.includes("garuda ii")) {
      return "Melayani Warga RW 10 (RT 01, RT 02 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("garuda a") || namaClean.includes("garuda 1") || namaClean.includes("garuda i") || namaClean.includes("garuda")) {
      return "Melayani Warga RW 10 (RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09, RT 10 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("meliwis") || namaClean.includes("mliwis")) {
      return "Melayani Warga RW 11 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("merak")) {
      return "Melayani Warga RW 12 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Mintaragen (Kecamatan Tegal Timur)
  if (kelClean.includes("mintaragen") || namaClean.includes("mintaragen")) {
    if (namaClean.includes("anyelir")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("mawar")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("teratai")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kenanga")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("bougenville")) {
      return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("flamboyan")) {
      return "Melayani Warga RW 07 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("anggrek")) {
      return "Melayani Warga RW 08 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09, RT 10 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sedap malam")) {
      return "Melayani Warga RW 09 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("seruni")) {
      return "Melayani Warga RW 10 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09, RT 10, RT 11, RT 12, RT 13, RT 14 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("nusa indah a") || namaClean.includes("nusa indah 1") || namaClean.includes("nusa indah i")) {
      return "Melayani Warga RW 11 (RT 01, RT 02, RT 03, RT 06, RT 07, RT 08, RT 09, RT 11, RT 12, RT 13 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("nusa indah b") || namaClean.includes("nusa indah 2") || namaClean.includes("nusa indah ii")) {
      return "Melayani Warga RW 11 (RT 04, RT 05, RT 07, RT 10, RT 14, RT 15 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Kemandungan (Kecamatan Tegal Barat)
  if (kelClean.includes("kemandungan") || namaClean.includes("kemandungan")) {
    if (namaClean.includes("seruni")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("cempaka")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Pesurungan Kidul (Kecamatan Tegal Barat)
  if (kelClean.includes("pesurungan kidul") || namaClean.includes("pesurungan kidul")) {
    if (namaClean.includes("melati 3") || namaClean.includes("melati iii")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati 6") || namaClean.includes("melati vi")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati 1") || namaClean.includes("melati i\b") || namaClean.includes("melati i ")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati 2") || namaClean.includes("melati ii")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati 4") || namaClean.includes("melati iv")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati 5") || namaClean.includes("melati v")) {
      return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Cabawan (Kecamatan Margadana)
  if (kelClean.includes("cabawan") || namaClean.includes("cabawan")) {
    if (namaClean.includes("anggrek") || namaClean.includes("anggerk")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("bougenville")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("cempaka")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("dahlia")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("edelweis")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Sumurpanggang (Kecamatan Margadana)
  if (
    kelClean.includes("sumurpanggang") ||
    namaClean.includes("sumurpanggang") ||
    (komunitas && (
      komunitas.id === "f64f79b1-d0c0-47a0-839b-d4a1d3af81ca" ||
      komunitas.id === "3cb9dc88-a8c9-4ca6-8853-034d18c2758c" ||
      komunitas.id === "a8320fd1-50f9-4fa4-8424-66251b05c43b" ||
      komunitas.id === "5b56f9df-bd53-4737-8d60-63d1deed57bc" ||
      komunitas.id === "9fc4a2ac-7f04-49cf-81ae-2e550df9fb53" ||
      komunitas.id === "80b08ccc-bd53-4737-81ee-f66964d92227"
    ))
  ) {
    if (komunitas?.id === "f64f79b1-d0c0-47a0-839b-d4a1d3af81ca" || namaClean.includes("mawar")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (komunitas?.id === "3cb9dc88-a8c9-4ca6-8853-034d18c2758c" || namaClean.includes("cempaka")) {
      return "Melayani Warga RW 01 (RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (komunitas?.id === "a8320fd1-50f9-4fa4-8424-66251b05c43b" || namaClean.includes("manggis")) {
      return "Melayani Warga RW 01 (RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (komunitas?.id === "5b56f9df-bd53-4737-8d60-63d1deed57bc" || namaClean.includes("ragasela")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (komunitas?.id === "9fc4a2ac-7f04-49cf-81ae-2e550df9fb53" || namaClean.includes("melati")) {
      return "Melayani Warga RW 02 (RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (komunitas?.id === "80b08ccc-bd53-4737-81ee-f66964d92227" || namaClean.includes("nur hikmah") || namaClean.includes("nurhikmah")) {
      return "Melayani Warga RW 02 (RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Muarareja (Kecamatan Tegal Barat)
  if (kelClean.includes("muarareja") || namaClean.includes("muarareja")) {
    if (namaClean.includes("mawar")) {
      return "Melayani Warga RW 01 (RT 01, RT 03, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("dahlia")) {
      return "Melayani Warga RW 01 (RT 02 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("anggrek")) {
      return "Melayani Warga RW 01 (RT 02, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("nusa indah")) {
      return "Melayani Warga RW 02 (RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("cempaka")) {
      return "Melayani Warga RW 02 (RT 01, RT 04 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kemuning")) {
      return "Melayani Warga RW 03 (RT 03, RT 05 dan RW - RT Tidak Tahu)";
    }
    const rtMapMuarareja: Record<string, number> = {
      "01": 5,
      "02": 5,
      "03": 5,
    };
    const count = rtMapMuarareja[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // Khusus Kelurahan Kraton (Kecamatan Tegal Barat)
  if (kelClean.includes("kraton") || namaClean.includes("kraton")) {
    if (namaClean.includes("nusa indah")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("mawar a") || (namaClean.includes("mawar") && !namaClean.includes("mawar b"))) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("mawar b")) {
      return "Melayani Warga RW 02 (RT 03, RT 06, RT 07, RT 08, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kenanga a") || (namaClean.includes("kenanga") && !namaClean.includes("kenanga b"))) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kenanga b")) {
      return "Melayani Warga RW 03 (RT 04, RT 05, RT 06, RT 07 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("astika a")) {
      return "Melayani Warga RW 04 (RT 01, RT 02, RT 03, RT 09 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("astika b")) {
      return "Melayani Warga RW 04 (RT 04, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("astika c")) {
      return "Melayani Warga RW 04 (RT 05, RT 10 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kartini a")) {
      return "Melayani Warga RW 05 (RT 03, RT 07, RT 09, RT 10, RT 11 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("kartini b")) {
      return "Melayani Warga RW 05 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sekar indah a")) {
      return "Melayani Warga RW 06 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sekar indah b")) {
      return "Melayani Warga RW 06 (RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("mayang sari") || namaClean.includes("mayangsari")) {
      return "Melayani Warga RW 07 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("seruni")) {
      return "Melayani Warga RW 08 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("dewi sartika") || namaClean.includes("sartika")) {
      return "Melayani Warga RW 09 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
  }

  // Khusus Kelurahan Mangkukusuman (Kecamatan Tegal Timur)
  if (kelClean.includes("mangkukusuman") || namaClean.includes("mangkukusuman")) {
    if (namaClean.includes("kenanga")) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("cempaka")) {
      return "Melayani Warga RW 01 (RT 06, RT 07, RT 08, RT 09, RT 10 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("melati")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09, RT 10 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("fatmawati")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04, RT 05, RT 06, RT 07, RT 08, RT 09, RT 10, RT 11 dan RW - RT Tidak Tahu)";
    }
    const rtMapMangkukusuman: Record<string, number> = {
      "01": 10,
      "02": 10,
      "03": 11,
      "04": 14,
    };
    const count = rtMapMangkukusuman[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  const isOldSingleRtFormat = customCakupan && /^Melayani\s+Warga\s+RW\s+\d+\s*\(RT\s+\d+\)$/i.test(customCakupan);
  if (customCakupan && !isOldSingleRtFormat) {
    return customCakupan;
  }

  // 2. Tunon (Kecamatan Tegal Selatan)
  if (kelClean.includes("tunon") || namaClean.includes("tunon")) {
    const rtMapTunon: Record<string, number> = {
      "01": 6,
      "02": 6,
      "03": 4,
      "04": 5,
    };
    const count = rtMapTunon[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // 3. Keturen (Kecamatan Tegal Selatan)
  if (kelClean.includes("keturen") || namaClean.includes("keturen")) {
    if (namaClean.includes("kemuning") && (namaClean.includes("selatan") || namaClean.includes("iii selatan") || namaClean.includes("3 selatan"))) {
      return `Melayani Warga RW 03 (RT 01, RT 05 dan RW - RT Tidak Tahu)`;
    }
    if (namaClean.includes("kemuning") && (namaClean.includes("utara") || namaClean.includes("iii utara") || namaClean.includes("3 utara"))) {
      return `Melayani Warga RW 03 (RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)`;
    }
    const rtMapKeturen: Record<string, number> = {
      "01": 6,
      "02": 7,
      "03": 5,
      "04": 5,
    };
    const count = rtMapKeturen[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // 4. Debong Kulon (Kecamatan Tegal Selatan)
  if (kelClean.includes("debong kulon") || (namaClean.includes("debong kulon") && !kelClean.includes("debong lor") && !kelClean.includes("debong kidul"))) {
    if (namaClean.includes("mawar")) {
      return `Melayani Warga RW 01 (RT 03, RT 04, RT 06 dan RW - RT Tidak Tahu)`;
    }
    if (namaClean.includes("cempaka")) {
      return `Melayani Warga RW 01 (RT 01, RT 02, RT 05 dan RW - RT Tidak Tahu)`;
    }
    const rtMapDebongKulon: Record<string, number> = {
      "01": 6,
      "02": 5,
      "03": 5,
      "04": 4,
    };
    const count = rtMapDebongKulon[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // 5. Debong Lor (Kecamatan Tegal Barat)
  if (kelClean.includes("debong lor") || namaClean.includes("debong lor")) {
    if (
      namaClean.includes("seruni 1") ||
      namaClean.includes("seruni i") ||
      (namaClean.includes("seruni") && !namaClean.includes("seruni 2") && !namaClean.includes("seruni ii"))
    ) {
      return "Melayani Warga RW 01 (RT 01, RT 02, RT 03, RT 07, RT 08 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("seruni 2") || namaClean.includes("seruni ii")) {
      return "Melayani Warga RW 01 (RT 04, RT 05, RT 06 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("sartika")) {
      return "Melayani Warga RW 02 (RT 01, RT 02, RT 03, RT 04, RT 05 dan RW - RT Tidak Tahu)";
    }
    if (namaClean.includes("mawar")) {
      return "Melayani Warga RW 03 (RT 01, RT 02, RT 03, RT 04 dan RW - RT Tidak Tahu)";
    }
    const rtMapDebongLor: Record<string, number> = {
      "01": 8,
      "02": 5,
      "03": 4,
    };
    const count = rtMapDebongLor[rw];
    if (count) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // 6. Debong Kidul (Kecamatan Tegal Selatan)
  if (kelClean.includes("debong kidul") || namaClean.includes("debong kidul")) {
    const count = 5;
    if (rw) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // 7. Pesurungan Lor (Kecamatan Margadana)
  if (kelClean.includes("pesurungan lor") || namaClean.includes("pesurungan lor")) {
    const count = 7;
    if (rw) {
      const rtList = Array.from({ length: count }, (_, i) => `RT ${String(i + 1).padStart(2, "0")}`);
      return `Melayani Warga RW ${rw} (${rtList.join(", ")} dan RW - RT Tidak Tahu)`;
    }
  }

  // 7b. Kelurahan Margadana (Kecamatan Margadana)
  if (
    kelClean === "margadana" ||
    (kelClean.includes("margadana") && !kelClean.includes("pesurungan") && !kelClean.includes("cabawan") && !kelClean.includes("kaligangsa") && !kelClean.includes("krandon") && !kelClean.includes("sumurpanggang")) ||
    (namaClean.includes("margadana") && !namaClean.includes("kecamatan"))
  ) {
    if (
      komunitas.id === "85b90e85-83c5-4691-8362-e44de02b34d0" ||
      namaClean.includes("cempaka 1") ||
      namaClean.includes("cempaka i") ||
      (namaClean.includes("cempaka") && !namaClean.includes("cempaka 2") && !namaClean.includes("cempaka ii"))
    ) {
      return "Melayani Warga RW 05 (RT 01 s/d RT 05)";
    }
    if (
      komunitas.id === "4d300340-6b98-45f4-8185-8d357922e61b" ||
      namaClean.includes("cempaka 2") ||
      namaClean.includes("cempaka ii")
    ) {
      return "Melayani Warga RW 05 (RT 06 s/d RT 08)";
    }
  }

  // 7c. Kelurahan Tegalsari (Kecamatan Tegal Barat)
  if (kelClean.includes("tegalsari") || namaClean.includes("tegalsari")) {
    if (
      komunitas.id === "cd1adf7b-5be1-4c26-8f3f-99b1c2242d80" ||
      namaClean.includes("tunas bahari")
    ) {
      return "Melayani Warga RW 01 (RT 01 s/d RT 10)";
    }
    if (
      komunitas.id === "491d1393-f6af-4440-823f-394dd302750a" ||
      namaClean.includes("mekarsari")
    ) {
      return "Melayani Warga RW 31 (RT 01 s/d RT 09)";
    }
    if (
      komunitas.id === "b9eb4b9f-b56b-4b87-8640-ed815ace953c" ||
      namaClean.includes("anggrek ungu") ||
      namaClean.includes("anggrek unggu")
    ) {
      return "Melayani Warga RW 12 (RT 01 s/d RT 05)";
    }
  }

  // 8. Kelurahan Umum / Default Fallback
  if (rw && rt) {
    return `Melayani Warga RW ${rw} (RT ${rt})`;
  } else if (rw) {
    return `Melayani Seluruh Warga RW ${rw}`;
  } else if (komunitas.kelurahan) {
    return `Melayani Seluruh Warga Kelurahan ${komunitas.kelurahan}`;
  }

  return "Melayani Warga Lingkungan Sekitar";
}

export interface PreciseAgeResult {
  years: number;
  months: number;
  days: number;
  isEstimated: boolean;
}

/**
 * Format string tanggal dari database / API menjadi format standar YYYY-MM-DD untuk <input type="date" />.
 */
export function formatDateForDateInput(val?: string | null): string {
  if (!val) return "";
  const trimmed = val.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const d = new Date(trimmed);
  if (isNaN(d.getTime())) return "";
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Menghitung usia secara presisi (tahun, bulan, dan hari) dari tanggal lahir relatif terhadap tanggal saat ini.
 */
export function calculatePreciseAge(
  birthDateInput?: string | null,
  referenceDate = new Date()
): PreciseAgeResult {
  if (!birthDateInput) {
    return { years: 0, months: 0, days: 0, isEstimated: true };
  }

  const str = birthDateInput.trim();
  if (str === "24>" || str === ">24" || str === "25>" || str === ">25" || str.includes(">")) {
    return { years: 25, months: 0, days: 0, isEstimated: true };
  }

  // Jika hanya angka bulat (misal "3" atau "10")
  if (/^\d{1,2}$/.test(str)) {
    const num = parseInt(str, 10);
    return { years: Math.max(0, num), months: 0, days: 0, isEstimated: true };
  }

  let birthDate: Date;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const [y, m, d] = str.slice(0, 10).split("-").map(Number);
    birthDate = new Date(y, m - 1, d);
  } else {
    birthDate = new Date(str);
  }

  if (isNaN(birthDate.getTime())) {
    const yearMatch = str.match(/\b(19\d{2}|20\d{2})\b/);
    if (yearMatch) {
      const y = parseInt(yearMatch[1], 10);
      const estYears = Math.max(0, referenceDate.getFullYear() - y);
      return { years: estYears, months: 0, days: 0, isEstimated: true };
    }
    return { years: 0, months: 0, days: 0, isEstimated: true };
  }

  let years = referenceDate.getFullYear() - birthDate.getFullYear();
  let months = referenceDate.getMonth() - birthDate.getMonth();
  let days = referenceDate.getDate() - birthDate.getDate();

  if (days < 0) {
    const prevMonthLastDay = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      0
    ).getDate();
    days += prevMonthLastDay;
    months--;
  }

  if (months < 0) {
    months += 12;
    years--;
  }

  if (years < 0) {
    years = 0;
    months = 0;
    days = 0;
  }

  return { years, months, days, isEstimated: false };
}

/**
 * Format tampilan usia publik:
 * - mode "tahun": contoh "3 Tahun", "10 Tahun", "> 24 Tahun"
 * - mode "tahun_bulan": contoh "3 Tahun 4 Bulan", "5 Bulan", "< 1 Bulan"
 */
export function formatAgeDisplay(
  birthDateInput?: string | null,
  options?: {
    mode?: "tahun" | "tahun_bulan";
    rawUsia?: string | null;
    short?: boolean;
  }
): string {
  const mode = options?.mode || "tahun";
  const short = options?.short ?? false;

  const inputToUse =
    birthDateInput &&
    birthDateInput.trim() !== "-" &&
    birthDateInput.trim() !== "0"
      ? birthDateInput
      : options?.rawUsia;

  if (!inputToUse || !inputToUse.trim()) return "-";

  const { years, months, isEstimated } = calculatePreciseAge(inputToUse);

  if (years >= 25) {
    return "> 24 Tahun";
  }

  if (mode === "tahun") {
    return `${years} Tahun`;
  }

  // mode === "tahun_bulan"
  if (isEstimated && months === 0) {
    return `${years} Tahun`;
  }

  const thnLabel = short ? "Thn" : "Tahun";
  const blnLabel = short ? "Bln" : "Bulan";

  if (years === 0 && months === 0) {
    return short ? "< 1 Bln" : "< 1 Bulan";
  }

  if (years === 0) {
    return `${months} ${blnLabel}`;
  }

  if (months === 0) {
    return `${years} ${thnLabel}`;
  }

  return `${years} ${thnLabel} ${months} ${blnLabel}`;
}






