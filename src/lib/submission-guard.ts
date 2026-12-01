/**
 * Helper bersama untuk penjagaan anti-duplikasi & idempotency pengiriman form Data Anak & Data ATS.
 */

const IDEMPOTENCY_TTL_MS = 5 * 60 * 1000; // 5 menit
const MAX_CACHE_ENTRIES = 500;

interface CachedResultEntry<T> {
  value: T;
  expiresAt: number;
}

const completedResults = new Map<string, CachedResultEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function pruneExpiredCache() {
  const now = Date.now();
  for (const [key, entry] of completedResults.entries()) {
    if (entry.expiresAt <= now) {
      completedResults.delete(key);
    }
  }
  if (completedResults.size > MAX_CACHE_ENTRIES) {
    const excess = completedResults.size - MAX_CACHE_ENTRIES;
    let removed = 0;
    for (const key of completedResults.keys()) {
      completedResults.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeIdentityPart(val?: string | null): string {
  return String(val ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function isMatchingChildIdentity(
  row: {
    nama_lengkap?: string | null;
    tanggal_lahir?: string | null;
    nama_orangtua?: string | null;
  },
  target: {
    namaLengkap: string;
    tanggalLahir: string;
    namaOrangtua?: string | null;
  }
): boolean {
  const rowName = normalizeIdentityPart(row.nama_lengkap);
  const targetName = normalizeIdentityPart(target.namaLengkap);
  if (!rowName || !targetName || rowName !== targetName) {
    return false;
  }

  const rowDob = String(row.tanggal_lahir || "").trim().slice(0, 10);
  const targetDob = String(target.tanggalLahir || "").trim().slice(0, 10);
  if (!rowDob || !targetDob || rowDob !== targetDob) {
    return false;
  }

  const rowParent = normalizeIdentityPart(row.nama_orangtua);
  const targetParent = normalizeIdentityPart(target.namaOrangtua);
  if (rowParent && rowParent !== "-" && targetParent && targetParent !== "-") {
    return rowParent === targetParent;
  }

  return true;
}

/**
 * Menjalankan mutasi server secara idempotent:
 * - Membalas hasil yang sudah sukses jika `idempotencyKey` sama dikirim ulang.
 * - Menggabungkan (coalesce) eksekusi yang sedang berjalan (`inFlight`) untuk `idempotencyKey`
 *   atau `signatureKey` yang identik agar double-click / submit bersamaan tidak membuat baris ganda.
 */
export async function withServerIdempotency<T extends { success: boolean }>(params: {
  idempotencyKey?: string | null;
  signatureKey?: string | null;
  execute: () => Promise<T>;
}): Promise<T> {
  const cleanKey = (params.idempotencyKey || "").trim();
  const cleanSig = (params.signatureKey || "").trim();

  if (completedResults.size > 200) {
    pruneExpiredCache();
  }

  if (cleanKey) {
    const cached = completedResults.get(cleanKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value as T;
    }
    if (cached) {
      completedResults.delete(cleanKey);
    }

    const inFlightByKey = inFlightRequests.get(cleanKey);
    if (inFlightByKey) {
      return (await inFlightByKey) as T;
    }
  }

  if (cleanSig) {
    const inFlightBySig = inFlightRequests.get(cleanSig);
    if (inFlightBySig) {
      return (await inFlightBySig) as T;
    }
  }

  const promise = params
    .execute()
    .then((result) => {
      if (cleanKey && result.success) {
        completedResults.set(cleanKey, {
          value: result,
          expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
        });
      }
      return result;
    })
    .finally(() => {
      if (cleanKey) inFlightRequests.delete(cleanKey);
      if (cleanSig) inFlightRequests.delete(cleanSig);
    });

  if (cleanKey) inFlightRequests.set(cleanKey, promise);
  if (cleanSig) inFlightRequests.set(cleanSig, promise);

  return promise;
}
