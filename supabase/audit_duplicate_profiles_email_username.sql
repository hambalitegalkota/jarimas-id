-- ==============================================================================
-- AUDIT READ-ONLY: DUPLIKASI EMAIL & PERBEDAAN USERNAME / NAMA PROFIL
-- ==============================================================================
-- Catatan Keamanan:
-- - Seluruh kueri pada BAGIAN 1 dan BAGIAN 2 di bawah ini bersifat 100% READ-ONLY
--   (hanya SELECT) sehingga aman dijalankan kapan saja di Supabase SQL Editor
--   tanpa mengubah atau menghapus data apa pun.
-- - Lakukan pengecekan hasil audit terlebih dahulu sebelum melakukan tindakan
--   penggabungan (merge) atau penerapan UNIQUE INDEX pada BAGIAN 3.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- BAGIAN 1A: Daftar Email yang Muncul Lebih dari 1 Kali di public.profiles
-- (Termasuk email yang berbeda huruf besar/kecil atau memiliki spasi)
-- ------------------------------------------------------------------------------
WITH normalized_profiles AS (
  SELECT
    p.id,
    p.email AS raw_email,
    LOWER(TRIM(COALESCE(p.email, ''))) AS norm_email,
    p.nama_lengkap,
    p.username,
    LOWER(TRIM(COALESCE(p.username, ''))) AS norm_username,
    p.is_super_admin,
    p.is_admin_pusat,
    p.created_at,
    p.updated_at
  FROM public.profiles p
  WHERE p.email IS NOT NULL AND TRIM(p.email) <> ''
),
duplicate_emails AS (
  SELECT norm_email
  FROM normalized_profiles
  GROUP BY norm_email
  HAVING COUNT(*) > 1
)
SELECT
  np.norm_email AS email_ternormalisasi,
  np.id AS profile_id,
  np.raw_email AS email_tersimpan,
  np.nama_lengkap,
  np.username,
  np.is_super_admin,
  np.is_admin_pusat,
  np.created_at,
  np.updated_at,
  (SELECT COUNT(*) FROM public.anggota_komunitas ak WHERE ak.user_id = np.id) AS jml_komunitas,
  (SELECT COUNT(*) FROM public.kabar_jarimas kj WHERE kj.user_id = np.id) AS jml_kabar,
  (SELECT COUNT(*) FROM public.pesan_pribadi pp WHERE pp.sender_id = np.id OR pp.receiver_id = np.id) AS jml_pesan_pribadi,
  (SELECT COUNT(*) FROM public.pesan_grup pg WHERE pg.user_id = np.id) AS jml_pesan_grup,
  (SELECT COUNT(*) FROM public.laporan_kader_spm lk WHERE lk.user_id = np.id) AS jml_laporan_spm
FROM normalized_profiles np
JOIN duplicate_emails de ON de.norm_email = np.norm_email
ORDER BY np.norm_email ASC, np.created_at ASC;

-- ------------------------------------------------------------------------------
-- BAGIAN 1B: Ringkasan Kelompok Email Duplikat dengan Username / Nama Berbeda
-- ------------------------------------------------------------------------------
SELECT
  LOWER(TRIM(p.email)) AS email_ternormalisasi,
  COUNT(*) AS jumlah_profil,
  COUNT(DISTINCT COALESCE(NULLIF(TRIM(p.username), ''), '<kosong>')) AS variasi_username,
  COUNT(DISTINCT COALESCE(NULLIF(TRIM(p.nama_lengkap), ''), '<kosong>')) AS variasi_nama,
  ARRAY_AGG(p.id ORDER BY p.created_at ASC) AS daftar_profile_id,
  ARRAY_AGG(COALESCE(p.username, '-') ORDER BY p.created_at ASC) AS daftar_username,
  ARRAY_AGG(COALESCE(p.nama_lengkap, '-') ORDER BY p.created_at ASC) AS daftar_nama_lengkap
FROM public.profiles p
WHERE p.email IS NOT NULL AND TRIM(p.email) <> ''
GROUP BY LOWER(TRIM(p.email))
HAVING COUNT(*) > 1
ORDER BY jumlah_profil DESC, email_ternormalisasi ASC;

-- ------------------------------------------------------------------------------
-- BAGIAN 2A: Audit Sinkronisasi auth.users vs public.profiles
-- Mendeteksi kasus ID di auth.users berbeda dengan ID di public.profiles
-- untuk email yang sama, atau user auth yang punya email duplikat.
-- ------------------------------------------------------------------------------
SELECT
  LOWER(TRIM(COALESCE(au.email, p.email, ''))) AS email_ternormalisasi,
  au.id AS auth_user_id,
  au.email AS auth_email,
  au.raw_user_meta_data->>'nama_lengkap' AS auth_meta_nama,
  au.created_at AS auth_created_at,
  au.last_sign_in_at,
  p.id AS profile_id,
  p.email AS profile_email,
  p.nama_lengkap AS profile_nama,
  p.username AS profile_username,
  p.created_at AS profile_created_at,
  CASE
    WHEN au.id IS NULL THEN 'ORPHAN_PROFILE_WITHOUT_AUTH'
    WHEN p.id IS NULL THEN 'AUTH_WITHOUT_PROFILE'
    WHEN au.id <> p.id THEN 'ID_MISMATCH_SAME_EMAIL'
    ELSE 'OK'
  END AS status_sinkronisasi
FROM auth.users au
FULL OUTER JOIN public.profiles p
  ON LOWER(TRIM(COALESCE(au.email, ''))) = LOWER(TRIM(COALESCE(p.email, '')))
WHERE
  au.id IS NULL
  OR p.id IS NULL
  OR au.id <> p.id
ORDER BY email_ternormalisasi ASC, au.created_at ASC NULLS LAST;

-- ------------------------------------------------------------------------------
-- BAGIAN 2B: Audit Normalisasi Email & Username yang Belum Seragam
-- ------------------------------------------------------------------------------
SELECT
  p.id,
  p.email,
  p.username,
  p.nama_lengkap,
  CASE
    WHEN p.email IS NOT NULL AND p.email <> LOWER(TRIM(p.email)) THEN 'EMAIL_TIDAK_TERNORMALISASI'
    WHEN p.username IS NOT NULL AND p.username <> LOWER(TRIM(p.username)) THEN 'USERNAME_TIDAK_TERNORMALISASI'
    ELSE 'LAINNYA'
  END AS catatan
FROM public.profiles p
WHERE
  (p.email IS NOT NULL AND p.email <> LOWER(TRIM(p.email)))
  OR (p.username IS NOT NULL AND p.username <> LOWER(TRIM(p.username)));

-- ==============================================================================
-- BAGIAN 3 (OPSIONAL - JALANKAN HANYA SETELAH BAGIAN 1 MENGEMBALIKAN 0 BARIS DUPLIKAT)
-- ==============================================================================
-- 1. Normalisasi email yang sudah ada agar lowercase & bebas spasi:
-- UPDATE public.profiles
-- SET email = LOWER(TRIM(email))
-- WHERE email IS NOT NULL AND email <> LOWER(TRIM(email));
--
-- 2. Buat Unique Index case-insensitive pada email di public.profiles:
-- CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_unique_idx
--   ON public.profiles (LOWER(TRIM(email)))
--   WHERE email IS NOT NULL AND TRIM(email) <> '';
--
-- 3. Perbarui trigger handle_new_user() agar selalu menyimpan LOWER(TRIM(email))
--    dan tidak menimpa nama_lengkap profil yang sudah valid:
-- CREATE OR REPLACE FUNCTION public.handle_new_user()
-- RETURNS TRIGGER AS $$
-- DECLARE
--   norm_email TEXT := LOWER(TRIM(COALESCE(new.email, '')));
--   meta_name TEXT := NULLIF(TRIM(COALESCE(new.raw_user_meta_data->>'nama_lengkap', '')), '');
-- BEGIN
--   INSERT INTO public.profiles (id, nama_lengkap, email, is_super_admin)
--   VALUES (
--     new.id,
--     COALESCE(meta_name, split_part(norm_email, '@', 1)),
--     NULLIF(norm_email, ''),
--     CASE
--       WHEN norm_email = 'jarimas.id@gmail.com'
--         OR norm_email LIKE 'jarimas.id@%'
--         OR lower(COALESCE(meta_name, '')) LIKE '%jarimas indonesia%'
--       THEN TRUE
--       ELSE FALSE
--     END
--   )
--   ON CONFLICT (id) DO UPDATE SET
--     email = COALESCE(NULLIF(EXCLUDED.email, ''), profiles.email),
--     nama_lengkap = CASE
--       WHEN NULLIF(TRIM(COALESCE(profiles.nama_lengkap, '')), '') IS NULL THEN EXCLUDED.nama_lengkap
--       ELSE profiles.nama_lengkap
--     END,
--     is_super_admin = CASE
--       WHEN COALESCE(EXCLUDED.email, '') = 'jarimas.id@gmail.com'
--         OR COALESCE(EXCLUDED.email, '') LIKE 'jarimas.id@%'
--         OR lower(COALESCE(profiles.nama_lengkap, EXCLUDED.nama_lengkap, '')) LIKE '%jarimas indonesia%'
--       THEN TRUE
--       ELSE profiles.is_super_admin
--     END;
--   RETURN NEW;
-- END;
-- $$ LANGUAGE plpgsql SECURITY DEFINER;
