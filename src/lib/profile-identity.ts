import { escapeIlikePattern, normalizeEmail } from "@/lib/utils";

export interface CandidateProfileIdentity {
  id: string;
  email?: string | null;
  nama_lengkap?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  is_super_admin?: boolean | null;
  is_admin_pusat?: boolean | null;
  created_at?: string | null;
}

/**
 * Mencari profil utama berdasarkan email secara aman (tahan spasi, huruf besar/kecil,
 * karakter wildcard `_`/`%`, serta kondisi duplikasi lama >1 baris tanpa gagal `maybeSingle`).
 */
export async function findPrimaryProfileByEmail<
  T extends CandidateProfileIdentity = CandidateProfileIdentity,
>(
  client: any,
  rawEmail: string,
  selectColumns: string
): Promise<{
  profile: T | null;
  duplicateCount: number;
}> {
  const normalizedEmail = normalizeEmail(rawEmail);
  if (!normalizedEmail) {
    return { profile: null, duplicateCount: 0 };
  }

  const pattern = `%${escapeIlikePattern(normalizedEmail)}%`;
  const { data: candidates, error } = await client
    .from("profiles")
    .select(selectColumns)
    .ilike("email", pattern)
    .order("created_at", { ascending: true })
    .limit(10);

  if (error || !candidates || candidates.length === 0) {
    return { profile: null, duplicateCount: 0 };
  }

  const exactMatches = (candidates as T[]).filter(
    (row) => normalizeEmail(row.email) === normalizedEmail
  );

  if (exactMatches.length === 0) {
    return { profile: null, duplicateCount: 0 };
  }

  if (exactMatches.length > 1) {
    console.warn(
      `[Audit Profil] Terdeteksi ${exactMatches.length} baris profil dengan email identik (${normalizedEmail}). Menggunakan profil utama paling relevan.`
    );
  }

  // Prioritaskan profil yang memiliki username (indikasi sudah diatur pengguna), lalu avatar, lalu terawal dibuat
  const sorted = [...exactMatches].sort((a, b) => {
    const aHasUsername = a.username ? 1 : 0;
    const bHasUsername = b.username ? 1 : 0;
    if (aHasUsername !== bHasUsername) return bHasUsername - aHasUsername;

    const aHasAvatar = a.avatar_url ? 1 : 0;
    const bHasAvatar = b.avatar_url ? 1 : 0;
    if (aHasAvatar !== bHasAvatar) return bHasAvatar - aHasAvatar;

    const aTime = a.created_at ? new Date(a.created_at).getTime() : Number.MAX_SAFE_INTEGER;
    const bTime = b.created_at ? new Date(b.created_at).getTime() : Number.MAX_SAFE_INTEGER;
    return aTime - bTime;
  });

  return {
    profile: sorted[0] || null,
    duplicateCount: exactMatches.length,
  };
}
