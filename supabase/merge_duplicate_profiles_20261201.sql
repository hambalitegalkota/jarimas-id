-- ==============================================================================
-- MIGRASI AMAN: PENGGABUNGAN (MERGE) 24 EMAIL DUPLIKAT (26 BARIS PROFIL SEKUNDER)
-- ==============================================================================
-- Berdasarkan hasil audit Query 1A (50 baris) & Query 2A:
-- - Seluruh 24 email duplikat hanya memiliki 1 auth.users aktif (primary_id).
-- - Profil duplikat (duplicate_id) akan digabungkan seluruh relasi & data terbaiknya
--   ke primary_id dalam 1 transaksi atomik (BEGIN ... COMMIT), baru baris
--   duplicate_id dihapus dari public.profiles.
-- - Kasus 1d827e22-9253-486a-a948-3fac6d01ae38 (admin.jarimas@tegal.go.id vs
--   derliaanggriani@gmail.com) & 70497ffc-6efd-45c6-905b-9aae6622e978
--   (srirejeki182214@gmail.com) BUKAN duplikat email, sehingga TIDAK disentuh.
-- ==============================================================================

BEGIN;

CREATE TEMP TABLE _profile_merge_map (
  duplicate_id UUID PRIMARY KEY,
  primary_id UUID NOT NULL,
  preferred_nama TEXT NOT NULL
) ON COMMIT DROP;

INSERT INTO _profile_merge_map (duplicate_id, primary_id, preferred_nama) VALUES
  ('37107389-0ed2-4582-91ba-a65af4cb4972', '35c8cee3-dea0-4a95-9167-50f2a96c972e', 'Anis Bae'),
  ('b495df3d-7696-48e2-b323-b794c44cff22', '03e79881-8b12-40bb-b2bd-c59bc945a70e', 'Anggit Setiana'),
  ('c5ae6a87-57ca-43f4-9dac-3fc6f9a8e2c2', '8087a3d2-8a40-45d7-b037-8c779cd1f893', 'Siti sopiah'),
  ('4492b064-30f0-438b-82de-8a8a5bc03fad', '2e8b33a0-b543-43bd-b735-1407bd2b5b45', 'Elma teana nopiantika'),
  ('2fa04593-4649-4bf0-8ba5-d82a0d50cbd7', 'b676369d-bf77-48c3-a1c2-c58e78aeeeae', 'Muji sugi harti'),
  ('2bfe5c48-06c9-45ac-b925-4e1b5f75d5f5', '787fcc1a-c95e-4cc7-8a90-fa343e62acb5', 'Tri Rahayu Hartono'),
  ('e05947cc-42ed-4b30-9513-864490179a3e', 'b6dbe716-3185-46fd-96c4-52f36d6d99ec', 'Farkhanah Dian'),
  ('22c76f96-af5f-4990-b2ec-1ae599f6ab85', 'b6dbe716-3185-46fd-96c4-52f36d6d99ec', 'Farkhanah Dian'),
  ('d1e51daa-b4fb-438c-8d7e-64f3b0809ae7', 'a90dc14a-2d9f-4c1f-b45d-38959707fe55', 'Nur chikmah'),
  ('bb1bf3aa-4cb0-4e1c-a886-d3099733191f', 'e5b67f7d-f21c-44b6-a500-78995b3b7db2', 'Junaenah'),
  ('1e729af1-f5b8-4a4d-983a-13a0253c6838', 'e78247cc-38b9-4a75-981f-f9a7d3101211', 'Jarimas Indonesia'),
  ('46de6479-8726-4506-ba56-9826740c427f', 'abe0cc5a-351c-4a78-adec-fdfd2182ea9f', 'Widiya Anisah'),
  ('b7fba0da-b4e6-4486-97be-619df3cf21a7', '73407e79-6681-44d7-9f56-0aa8824d1b99', 'Laela Nur Fitriana'),
  ('9f315fb4-8ecb-4d4d-8f41-6577bfc1cf89', '79c4ea10-b1b0-4ed2-8e39-e6cc35811c82', 'Warneli'),
  ('38678354-b517-43c7-a7f3-5d94c33a6d6f', '8d7a89c0-fac0-4098-9414-900942b7191b', 'Nurani Nofiyanti'),
  ('587073a7-9b2c-45c6-a38b-f446971bfadd', '7d0bf132-ea14-4e08-a88a-824c1fc71bea', 'NUR KHAFIDOH'),
  ('59bd3649-5149-4c6e-9589-ac3d2a4e3cae', '2632d041-b15d-42ec-ad54-8dfcc37e2253', 'Oon Nurjanah'),
  ('b65b859b-005a-4608-8fb6-e846d5db0a72', 'd4814f92-3277-4bee-affa-b37d7fa61941', 'Siti Fatimah'),
  ('00e81782-3c0c-44fa-8fd3-5d7dbe965a75', '8d1672b5-c4a6-4f02-b65d-11f0a3e4e61f', 'Restyawan Rom Suksanto'),
  ('0e423651-dc46-42aa-aa71-55330b8b5286', '82a96f0e-b40a-4a51-a84b-39bcb868ea52', 'Setyani Budi Herawati'),
  ('23da6008-180b-4ed1-bf1f-423f4ed95bcc', 'ad3187b9-fd21-4d9b-a0bf-c49580f8e06e', 'SITI NUR LAILA'),
  ('b5a3cbf4-6b71-4a53-89c9-3680369dcc7e', '66cede51-bf4b-4c72-865a-08078f1163de', 'Rejeki'),
  ('f770c188-874d-4d12-928d-9ae3f41ceaae', '8a8f968a-2baf-4146-bc3e-54cacb66d28d', 'Efie sugiarti'),
  ('0bcdd332-d868-4086-9013-85dfe95eb16c', '726bb6e9-80a7-46c8-b292-8ad9d697f601', 'Suniani'),
  ('3390ef64-9eb6-4eeb-90f3-4e195228da60', '726bb6e9-80a7-46c8-b292-8ad9d697f601', 'Suniani'),
  ('665f6de9-f094-40cf-9a11-0b52efe06007', '263bfcb1-5656-4eff-acdb-6ef840a4de15', 'Vivi Nurhayati');

-- Hanya proses pasangan yang primary_id dan duplicate_id-nya benar-benar ada
DELETE FROM _profile_merge_map m
WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = m.primary_id)
   OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = m.duplicate_id);

-- 1. Lengkapi metadata terbaik pada primary_id (nama asli, avatar, bio, nomor_hp, flag admin)
UPDATE public.profiles p
SET
  nama_lengkap = m.preferred_nama,
  email = LOWER(TRIM(p.email)),
  nomor_hp = COALESCE(NULLIF(TRIM(p.nomor_hp), ''), NULLIF(TRIM(d.nomor_hp), '')),
  avatar_url = COALESCE(NULLIF(TRIM(p.avatar_url), ''), NULLIF(TRIM(d.avatar_url), '')),
  bio = COALESCE(NULLIF(TRIM(p.bio), ''), NULLIF(TRIM(d.bio), '')),
  nomor_wa = COALESCE(NULLIF(TRIM(p.nomor_wa), ''), NULLIF(TRIM(d.nomor_wa), '')),
  instagram_username = COALESCE(NULLIF(TRIM(p.instagram_username), ''), NULLIF(TRIM(d.instagram_username), '')),
  is_admin_pusat = (COALESCE(p.is_admin_pusat, FALSE) OR COALESCE(d.is_admin_pusat, FALSE)),
  updated_at = now()
FROM _profile_merge_map m
JOIN public.profiles d ON d.id = m.duplicate_id
WHERE p.id = m.primary_id;

-- 2. Sinkronkan keanggotaan komunitas (pertahankan peran non-anggota terbaik, lalu hindari bentrok UNIQUE)
UPDATE public.anggota_komunitas ak_pri
SET
  peran = ak_dup.peran,
  status = CASE WHEN ak_dup.status = 'approved' THEN 'approved' ELSE ak_pri.status END,
  updated_at = now()
FROM _profile_merge_map m
JOIN public.anggota_komunitas ak_dup ON ak_dup.user_id = m.duplicate_id
WHERE ak_pri.user_id = m.primary_id
  AND ak_pri.komunitas_id = ak_dup.komunitas_id
  AND LOWER(COALESCE(ak_pri.peran, '')) IN ('anggota', 'pengunjung', '')
  AND LOWER(COALESCE(ak_dup.peran, '')) NOT IN ('anggota', 'pengunjung', '');

DELETE FROM public.anggota_komunitas ak_dup
USING _profile_merge_map m
WHERE ak_dup.user_id = m.duplicate_id
  AND EXISTS (
    SELECT 1 FROM public.anggota_komunitas ak_pri
    WHERE ak_pri.user_id = m.primary_id
      AND ak_pri.komunitas_id = ak_dup.komunitas_id
  );

UPDATE public.anggota_komunitas ak
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE ak.user_id = m.duplicate_id;

UPDATE public.anggota_komunitas ak
SET approved_by = m.primary_id
FROM _profile_merge_map m
WHERE ak.approved_by = m.duplicate_id;

-- 3. Pindahkan kepemilikan komunitas, kabar, reaksi (bebas bentrok UNIQUE), komentar
UPDATE public.komunitas k
SET created_by = m.primary_id
FROM _profile_merge_map m
WHERE k.created_by = m.duplicate_id;

UPDATE public.kabar_jarimas kj
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE kj.user_id = m.duplicate_id;

DELETE FROM public.reaksi_kabar rk_dup
USING _profile_merge_map m
WHERE rk_dup.user_id = m.duplicate_id
  AND EXISTS (
    SELECT 1 FROM public.reaksi_kabar rk_pri
    WHERE rk_pri.user_id = m.primary_id
      AND rk_pri.kabar_id = rk_dup.kabar_id
  );

UPDATE public.reaksi_kabar rk
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE rk.user_id = m.duplicate_id;

UPDATE public.komentar_kabar kk
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE kk.user_id = m.duplicate_id;

-- 4. Pindahkan data_anak, ddks_records, market_pesanan
UPDATE public.data_anak da
SET created_by = m.primary_id
FROM _profile_merge_map m
WHERE da.created_by = m.duplicate_id;

UPDATE public.data_anak da
SET validated_by = m.primary_id
FROM _profile_merge_map m
WHERE da.validated_by = m.duplicate_id;

UPDATE public.ddks_records dr
SET dicatat_oleh = m.primary_id
FROM _profile_merge_map m
WHERE dr.dicatat_oleh = m.duplicate_id;

UPDATE public.ddks_records dr
SET recorded_by = m.primary_id
FROM _profile_merge_map m
WHERE dr.recorded_by = m.duplicate_id;

UPDATE public.market_pesanan mp
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE mp.user_id = m.duplicate_id;

-- 5. Pindahkan pertemanan (jaga CHECK user_id <> friend_id & UNIQUE(user_id, friend_id))
DELETE FROM public.pertemanan pt
USING _profile_merge_map m
WHERE (pt.user_id = m.duplicate_id AND pt.friend_id = m.primary_id)
   OR (pt.user_id = m.primary_id AND pt.friend_id = m.duplicate_id);

DELETE FROM public.pertemanan pt_dup
USING _profile_merge_map m
WHERE pt_dup.user_id = m.duplicate_id
  AND EXISTS (
    SELECT 1 FROM public.pertemanan pt_pri
    WHERE pt_pri.user_id = m.primary_id
      AND pt_pri.friend_id = pt_dup.friend_id
  );

UPDATE public.pertemanan pt
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE pt.user_id = m.duplicate_id;

DELETE FROM public.pertemanan pt_dup
USING _profile_merge_map m
WHERE pt_dup.friend_id = m.duplicate_id
  AND EXISTS (
    SELECT 1 FROM public.pertemanan pt_pri
    WHERE pt_pri.friend_id = m.primary_id
      AND pt_pri.user_id = pt_dup.user_id
  );

UPDATE public.pertemanan pt
SET friend_id = m.primary_id
FROM _profile_merge_map m
WHERE pt.friend_id = m.duplicate_id;

UPDATE public.pertemanan pt
SET requested_by = m.primary_id
FROM _profile_merge_map m
WHERE pt.requested_by = m.duplicate_id;

-- 6. Pindahkan pesan_pribadi (hapus self-chat jika antar duplikat sendiri agar aman dari CHECK sender_id <> receiver_id)
DELETE FROM public.pesan_pribadi pp
USING _profile_merge_map m
WHERE (pp.sender_id = m.duplicate_id AND pp.receiver_id = m.primary_id)
   OR (pp.sender_id = m.primary_id AND pp.receiver_id = m.duplicate_id);

UPDATE public.pesan_pribadi pp
SET sender_id = m.primary_id
FROM _profile_merge_map m
WHERE pp.sender_id = m.duplicate_id;

UPDATE public.pesan_pribadi pp
SET receiver_id = m.primary_id
FROM _profile_merge_map m
WHERE pp.receiver_id = m.duplicate_id;

UPDATE public.pesan_grup pg
SET user_id = m.primary_id
FROM _profile_merge_map m
WHERE pg.user_id = m.duplicate_id;

-- 7. Pindahkan tabel opsional jika sudah ada di DB produksi
DO $$
BEGIN
  IF to_regclass('public.admin_bidang') IS NOT NULL THEN
    DELETE FROM public.admin_bidang ab_dup
    USING _profile_merge_map m
    WHERE ab_dup.user_id = m.duplicate_id
      AND EXISTS (
        SELECT 1 FROM public.admin_bidang ab_pri
        WHERE ab_pri.user_id = m.primary_id
          AND ab_pri.bidang = ab_dup.bidang
      );

    UPDATE public.admin_bidang ab
    SET user_id = m.primary_id
    FROM _profile_merge_map m
    WHERE ab.user_id = m.duplicate_id;

    UPDATE public.admin_bidang ab
    SET assigned_by = m.primary_id
    FROM _profile_merge_map m
    WHERE ab.assigned_by = m.duplicate_id;
  END IF;

  IF to_regclass('public.laporan_kader_spm') IS NOT NULL THEN
    UPDATE public.laporan_kader_spm lk
    SET user_id = m.primary_id
    FROM _profile_merge_map m
    WHERE lk.user_id = m.duplicate_id;
  END IF;
END $$;

-- 8. Hapus baris duplicate_id dari public.profiles setelah semua relasi dipindah
DELETE FROM public.profiles p
USING _profile_merge_map m
WHERE p.id = m.duplicate_id;

-- 9. Normalisasi semua email & username tersisa agar siap untuk unique index
UPDATE public.profiles
SET email = LOWER(TRIM(email))
WHERE email IS NOT NULL AND email <> LOWER(TRIM(email));

UPDATE public.profiles
SET username = LOWER(TRIM(username))
WHERE username IS NOT NULL AND username <> LOWER(TRIM(username));

COMMIT;
