import { extractKomunitasMetadata } from "@/lib/admin-helpers";
import { isAnyKomunitasBerjenjang } from "@/lib/constants/tegal-data";

export type KomunitasScopeCategory = "ruang_kerja" | "rekap_wilayah" | "kegiatan";

export interface KomunitasTierDisplay {
  scopeCategory: KomunitasScopeCategory;
  /** Lencana pembeda utama: "Ruang Kerja" | "Rekap Wilayah" | "Grup Kegiatan" */
  scopeBadge: string;
  /** Label jenjang singkat tanpa nama wilayah: Simpul RT, Satuan Layanan, Rekap RW, Rekap Kelurahan, Rekap Kecamatan, Rekap Kota */
  tierKindLabel: string;
  /** Label jenjang lengkap dengan nama wilayah bila tersedia */
  tierLabelWithWilayah: string;
  /** Khusus judul dasbor rekap kota */
  cityDashboardTitle: string;
  /** Kelas CSS lencana pembeda ringkas */
  scopeBadgeClassName: string;
  /** Kelas CSS lencana jenjang spesifik */
  tierBadgeClassName: string;
}

const RUANG_KERJA_BADGE_CLASS =
  "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800";

const REKAP_WILAYAH_BADGE_CLASS =
  "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800";

const KEGIATAN_BADGE_CLASS =
  "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800";

/**
 * Helper terpusat untuk menghasilkan label tampilan jenjang komunitas & lencana pembeda
 * ("Ruang Kerja" vs "Rekap Wilayah") tanpa mengubah nilai enum/string internal database.
 */
export function getKomunitasTierDisplay(kom: any): KomunitasTierDisplay {
  const jenis = (kom?.jenis || "").toLowerCase().trim();
  const namaLower = (kom?.nama || "").toLowerCase().trim();
  const komId = typeof kom?.id === "string" ? kom.id : "";

  if (jenis === "kegiatan") {
    return {
      scopeCategory: "kegiatan",
      scopeBadge: "Grup Kegiatan",
      tierKindLabel: "Grup Kegiatan",
      tierLabelWithWilayah: "Grup Kegiatan",
      cityDashboardTitle: "Grup Kegiatan",
      scopeBadgeClassName: KEGIATAN_BADGE_CLASS,
      tierBadgeClassName: KEGIATAN_BADGE_CLASS,
    };
  }

  const meta = extractKomunitasMetadata(kom);
  const isBerjenjang =
    isAnyKomunitasBerjenjang(kom) ||
    namaLower.includes("komunitas posyandu") ||
    namaLower.includes("komunitas paud") ||
    komId.startsWith("kom-posyandu-") ||
    komId.startsWith("kom-paud-");

  // 1. Ruang Kerja: Simpul RT
  const isSimpulRt =
    jenis === "warga_kita" &&
    (meta.hasRt ||
      Boolean(
        kom?.rt &&
          String(kom.rt).trim() !== "" &&
          String(kom.rt).trim().toLowerCase() !== "semua" &&
          String(kom.rt).trim() !== "00"
      ));

  if (isSimpulRt) {
    const rtNum = meta.rt || String(kom?.rt || "").trim();
    return {
      scopeCategory: "ruang_kerja",
      scopeBadge: "Ruang Kerja",
      tierKindLabel: "Simpul RT",
      tierLabelWithWilayah: rtNum ? `Simpul RT ${rtNum}` : "Simpul RT",
      cityDashboardTitle: "Simpul RT",
      scopeBadgeClassName: RUANG_KERJA_BADGE_CLASS,
      tierBadgeClassName: RUANG_KERJA_BADGE_CLASS,
    };
  }

  // 2. Ruang Kerja: Satuan Layanan (Posyandu unit, PAUD unit, PKBM, SKB)
  const isSatuanLayanan =
    (jenis === "posyandu" && !isBerjenjang) ||
    (jenis === "satuan_paud" && !isBerjenjang) ||
    jenis === "pkbm_skb";

  if (isSatuanLayanan) {
    const unitCategory =
      jenis === "posyandu"
        ? "Posyandu"
        : jenis === "pkbm_skb"
        ? "PKBM/SKB"
        : "PAUD";

    return {
      scopeCategory: "ruang_kerja",
      scopeBadge: "Ruang Kerja",
      tierKindLabel: "Satuan Layanan",
      tierLabelWithWilayah: `Satuan Layanan ${unitCategory}`,
      cityDashboardTitle: `Satuan Layanan ${unitCategory}`,
      scopeBadgeClassName: RUANG_KERJA_BADGE_CLASS,
      tierBadgeClassName: RUANG_KERJA_BADGE_CLASS,
    };
  }

  // 3. Rekap Wilayah: RW, Kelurahan, Kecamatan, atau Kota Tegal (Warga Kita non-RT & forum berjenjang)
  if (jenis === "warga_kita" && meta.hasRw) {
    const rwNum = meta.rw || String(kom?.rw || "").trim();
    return {
      scopeCategory: "rekap_wilayah",
      scopeBadge: "Rekap Wilayah",
      tierKindLabel: "Rekap RW",
      tierLabelWithWilayah: rwNum ? `Rekap RW ${rwNum}` : "Rekap RW",
      cityDashboardTitle: rwNum ? `Rekap RW ${rwNum}` : "Rekap RW",
      scopeBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
      tierBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
    };
  }

  if (
    meta.hasKel &&
    meta.rawKel &&
    meta.rawKel.toLowerCase() !== "semua kelurahan"
  ) {
    return {
      scopeCategory: "rekap_wilayah",
      scopeBadge: "Rekap Wilayah",
      tierKindLabel: "Rekap Kelurahan",
      tierLabelWithWilayah: `Rekap Kelurahan ${meta.rawKel}`,
      cityDashboardTitle: `Rekap Kelurahan ${meta.rawKel}`,
      scopeBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
      tierBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
    };
  }

  if (
    meta.rawKec &&
    meta.rawKec !== "Kota Tegal" &&
    meta.rawKec.toLowerCase() !== "semua"
  ) {
    return {
      scopeCategory: "rekap_wilayah",
      scopeBadge: "Rekap Wilayah",
      tierKindLabel: "Rekap Kecamatan",
      tierLabelWithWilayah: `Rekap Kecamatan ${meta.rawKec}`,
      cityDashboardTitle: `Rekap Kecamatan ${meta.rawKec}`,
      scopeBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
      tierBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
    };
  }

  return {
    scopeCategory: "rekap_wilayah",
    scopeBadge: "Rekap Wilayah",
    tierKindLabel: "Rekap Kota",
    tierLabelWithWilayah: "Rekap Kota Tegal",
    cityDashboardTitle: "Dasbor Rekap Kota",
    scopeBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
    tierBadgeClassName: REKAP_WILAYAH_BADGE_CLASS,
  };
}

/**
 * Pemetaan label singkat kartu jenjang Warga Kita (RT/RW/Kelurahan/Kecamatan)
 * tanpa mengubah nilai `label` internal pada data tier.
 */
export function getWargaTierDisplayMeta(
  internalLabel: "RT" | "RW" | "Kelurahan" | "Kecamatan" | "Kota"
): {
  displayLabel: string;
  scopeBadge: "Ruang Kerja" | "Rekap Wilayah";
  isRuangKerja: boolean;
} {
  switch (internalLabel) {
    case "RT":
      return {
        displayLabel: "Simpul RT",
        scopeBadge: "Ruang Kerja",
        isRuangKerja: true,
      };
    case "RW":
      return {
        displayLabel: "Rekap RW",
        scopeBadge: "Rekap Wilayah",
        isRuangKerja: false,
      };
    case "Kelurahan":
      return {
        displayLabel: "Rekap Kelurahan",
        scopeBadge: "Rekap Wilayah",
        isRuangKerja: false,
      };
    case "Kecamatan":
      return {
        displayLabel: "Rekap Kecamatan",
        scopeBadge: "Rekap Wilayah",
        isRuangKerja: false,
      };
    case "Kota":
    default:
      return {
        displayLabel: "Rekap Kota",
        scopeBadge: "Rekap Wilayah",
        isRuangKerja: false,
      };
  }
}
