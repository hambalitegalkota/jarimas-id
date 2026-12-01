"use server";

import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import { toValidUUID, isAdminPusat, isAdminKota as checkIsAdminKota, isSuperOrAdminPusat, isSuperAdmin as checkIsSuperAdmin } from "@/lib/utils";
import { extractKomunitasMetadata } from "@/lib/admin-helpers";
import { findOrGenerateKomunitasSeed } from "@/lib/constants/tegal-data";
import type {
  GetRegisteredUsersResult,
  RegisteredUserItem,
  UserKomunitasAffiliation,
  PesanPribadi,
  Profile,
  IncomingMessageNotificationItem,
  KomunitasTierCategory,
  RekapWargaSatuKomunitas,
} from "@/types/database";

/**
 * Mengelompokkan komunitas ke dalam kategori hierarki wilayah / institusi:
 * - "rt": Warga Kita tingkat RT
 * - "rw": Warga Kita tingkat RW
 * - "kelurahan": Warga Kita tingkat Kelurahan
 * - "kecamatan": Warga Kita tingkat Kecamatan
 * - "kota": Warga Kita tingkat Kota Tegal
 * - "komunitas_lain": Posyandu, Satuan PAUD, PKBM & SKB, Kegiatan / Minat, dll.
 */
function getKomunitasTierCategory(kom: any): KomunitasTierCategory {
  if (!kom) return "komunitas_lain";
  const jenis = (kom.jenis || "").toLowerCase();
  if (jenis !== "warga_kita") {
    return "komunitas_lain";
  }

  const meta = extractKomunitasMetadata(kom);

  if (meta.hasRt || (kom.rt && kom.rt !== "00" && kom.rt !== "0" && kom.rt !== "")) {
    return "rt";
  }
  if (meta.hasRw || (kom.rw && kom.rw !== "00" && kom.rw !== "0" && kom.rw !== "")) {
    return "rw";
  }
  if (
    meta.hasKel ||
    (kom.kelurahan &&
      kom.kelurahan.toLowerCase() !== "semua kelurahan" &&
      kom.kelurahan.toLowerCase() !== "semua" &&
      kom.kelurahan.trim() !== "")
  ) {
    return "kelurahan";
  }
  if (
    (meta.rawKec &&
      meta.rawKec.toLowerCase() !== "kota tegal" &&
      meta.rawKec.toLowerCase() !== "semua" &&
      meta.rawKec.trim() !== "") ||
    (kom.kecamatan &&
      kom.kecamatan.toLowerCase() !== "kota tegal" &&
      kom.kecamatan.toLowerCase() !== "semua" &&
      kom.kecamatan.trim() !== "")
  ) {
    return "kecamatan";
  }

  return "kota";
}

/**
 * Mengambil daftar pengguna yang telah registrasi di Jarimas-ID.
 * - Pengguna reguler: HANYA menampilkan akun pengguna yang satu komunitas / bergabung dalam komunitas yang sama.
 * - Super Admin: Dapat melihat seluruh pengguna yang telah registrasi.
 * Fitur ini HANYA dapat diakses oleh pengguna yang sudah terautentikasi (login).
 */
export async function getRegisteredUsers(params?: {
  searchQuery?: string;
  tab?: "semua" | "teman" | "permintaan";
  category?: KomunitasTierCategory;
}): Promise<GetRegisteredUsersResult> {
  try {
    const supabase = await createClient();

    // 1. Verifikasi status autentikasi pengguna saat ini
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        isAuthenticated: false,
        isSuperAdmin: false,
        currentUserId: null,
        users: [],
        totalCount: 0,
        totalFriendsCount: 0,
        totalPendingRequestsCount: 0,
        userCommunitiesCount: 0,
      };
    }

    const currentUserId = user.id;

    // 2. Periksa status Super Admin, Admin Pusat & Admin Kota pengguna saat ini
    let isSuperAdmin = false;
    let isAdminPusatUser = false;
    let isAdminKotaUser = false;
    try {
      const { data: currentUserProfile } = await supabase
        .from("profiles")
        .select("id, is_super_admin, is_admin_pusat, is_admin_kota, nama_lengkap, email, peran")
        .eq("id", currentUserId)
        .maybeSingle();

      const userCtx = {
        ...currentUserProfile,
        id: currentUserId,
        email: currentUserProfile?.email || user.email,
        nama_lengkap: currentUserProfile?.nama_lengkap || user.user_metadata?.nama_lengkap,
      };
      isSuperAdmin = checkIsSuperAdmin(userCtx);
      isAdminPusatUser = !isSuperAdmin && isAdminPusat(userCtx);
      isAdminKotaUser = !isSuperAdmin && !isAdminPusatUser && checkIsAdminKota(userCtx);
    } catch {
      // Abaikan jika pengecekan profil terkendala
    }

    // 3. Ambil data keanggotaan komunitas seluruh pengguna untuk badge identitas & filter satu komunitas
    let communityMap: Record<string, UserKomunitasAffiliation[]> = {};
    const userCategoriesMap: Record<string, Set<KomunitasTierCategory>> = {};
    const myCommunityIds = new Set<string>();
    const sameCommunityUserIds = new Set<string>();

    try {
      // Supabase PostgREST membatasi maksimal 1000 baris per query,
      // lakukan batching bertahap (range) agar seluruh keanggotaan (2.900+ baris) terambil lengkap.
      let memberships: any[] = [];
      let from = 0;
      const step = 1000;
      while (true) {
        const { data: batch, error: batchErr } = await supabase
          .from("anggota_komunitas")
          .select(`
            id,
            user_id,
            komunitas_id,
            peran,
            status,
            komunitas (
              id,
              nama,
              jenis,
              kecamatan,
              kelurahan,
              rw,
              rt
            )
          `)
          .in("status", ["approved", "pending"])
          .range(from, from + step - 1);

        if (batchErr) {
          console.warn("Gagal mengambil batch anggota_komunitas:", batchErr);
          break;
        }
        if (!batch || batch.length === 0) break;
        memberships = memberships.concat(batch);
        if (batch.length < step) break;
        from += step;
      }

      if (memberships) {
        // Petakan keanggotaan per user & catat komunitas user saat ini
        memberships.forEach((m: any) => {
          if (!m.user_id || !m.komunitas) return;
          if (!communityMap[m.user_id]) {
            communityMap[m.user_id] = [];
          }
          communityMap[m.user_id].push({
            id: m.komunitas.id,
            anggota_id: m.id,
            nama: m.komunitas.nama || "Komunitas Warga",
            jenis: m.komunitas.jenis || "warga_kita",
            peran: m.peran || "Anggota",
            status: m.status || "approved",
            kecamatan: m.komunitas.kecamatan,
            kelurahan: m.komunitas.kelurahan,
            rw: m.komunitas.rw,
            rt: m.komunitas.rt,
          });

          // Petakan kategori tingkatan komunitas
          const tier = getKomunitasTierCategory(m.komunitas);
          if (!userCategoriesMap[m.user_id]) {
            userCategoriesMap[m.user_id] = new Set();
          }
          userCategoriesMap[m.user_id].add(tier);

          if (m.user_id === currentUserId && m.komunitas_id) {
            myCommunityIds.add(m.komunitas_id);
          }
        });

        // Urutkan komunitas agar Satuan PAUD & Posyandu tampil terdepan, disusul peran institusional
        Object.keys(communityMap).forEach((uid) => {
          communityMap[uid].sort((a, b) => {
            const getPriority = (item: any) => {
              if (item.jenis === "satuan_paud") return 1;
              if (item.jenis === "posyandu") return 2;
              if (item.jenis === "kegiatan") return 3;
              const pLower = (item.peran || "").toLowerCase();
              if (pLower.includes("admin") || pLower.includes("pengurus") || pLower.includes("ketua") || pLower.includes("kader") || pLower.includes("guru") || pLower.includes("pendidik")) return 4;
              return 5;
            };
            return getPriority(a) - getPriority(b);
          });
        });

        // Kumpulkan ID pengguna yang berada di komunitas yang sama dengan user saat ini
        memberships.forEach((m: any) => {
          if (m.user_id && m.komunitas_id && myCommunityIds.has(m.komunitas_id)) {
            sameCommunityUserIds.add(m.user_id);
          }
        });
      }
    } catch (commErr) {
      console.warn("Gagal memetakan komunitas user:", commErr);
    }

    const isCurrentAdminBidang = (communityMap[currentUserId] || []).some(
      (c) => (c.peran || "").toLowerCase().includes("admin bidang")
    );

    if (!isAdminKotaUser && !isSuperAdmin && !isAdminPusatUser) {
      isAdminKotaUser = (communityMap[currentUserId] || []).some((c) => {
        const p = (c.peran || "").toLowerCase();
        const nama = (c.nama || "").toLowerCase();
        return (
          p.includes("admin kota") ||
          p.includes("admin_kota") ||
          (nama.includes("warga kota tegal") && (p.includes("admin") || p.includes("pengurus")))
        );
      });
    }

    // 3b. Hitung rekapitulasi sebaran warga satu komunitas (Kota Tegal, Kecamatan, Kelurahan, RW, RT, Komunitas Lain)
    // Aturan penting: Warga yang sama hanya dihitung satu kali (tidak dihitung ganda jika terdaftar di beberapa komunitas)
    const kotaSet = new Set<string>();
    const kecSet = new Set<string>();
    const kelSet = new Set<string>();
    const rwSet = new Set<string>();
    const rtSet = new Set<string>();
    const lainSet = new Set<string>();
    const totalUniqueSet = new Set<string>();

    const targetRekapUserIds =
      isSuperAdmin || isAdminPusatUser || isAdminKotaUser || isCurrentAdminBidang || sameCommunityUserIds.size === 0
        ? new Set(Object.keys(userCategoriesMap))
        : sameCommunityUserIds;

    targetRekapUserIds.forEach((uid) => {
      if (uid === "66cb035a-5a95-469a-8df0-381b428cac7d") return;
      const catSet = userCategoriesMap[uid];
      if (!catSet || catSet.size === 0) return;
      totalUniqueSet.add(uid);
      if (catSet.has("kota")) kotaSet.add(uid);
      if (catSet.has("kecamatan")) kecSet.add(uid);
      if (catSet.has("kelurahan")) kelSet.add(uid);
      if (catSet.has("rw")) rwSet.add(uid);
      if (catSet.has("rt")) rtSet.add(uid);
      if (catSet.has("komunitas_lain")) lainSet.add(uid);
    });

    const rekapKomunitas: RekapWargaSatuKomunitas = {
      totalUnique: totalUniqueSet.size,
      kotaTegal: kotaSet.size,
      kecamatan: kecSet.size,
      kelurahan: kelSet.size,
      rw: rwSet.size,
      rt: rtSet.size,
      komunitasLain: lainSet.size,
    };

    // 4. Ambil profil pengguna sesuai hak akses:
    // - Super Admin, Admin Pusat, Admin Kota, Admin Bidang: Mengambil semua profil terdaftar
    // - User Reguler: HANYA mengambil profil pengguna yang satu komunitas
    let targetProfiles: any[] = [];
    if (isSuperAdmin || isAdminPusatUser || isAdminKotaUser || isCurrentAdminBidang) {
      const { data: profiles, error: profileErr } = await supabase
        .from("profiles")
        .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin, username, created_at")
        .order("created_at", { ascending: false })
        .limit(5000);

      if (profileErr) {
        console.warn("Gagal mengambil profiles untuk super admin / admin pusat:", profileErr);
      }
      targetProfiles = (profiles || []).filter((p: any) => {
        const email = (p.email || "").toLowerCase().trim();
        const name = (p.nama_lengkap || "").toLowerCase().trim();
        return (
          !email.includes("test_cleanup_bot") &&
          name !== "test cleanup" &&
          p.id !== "66cb035a-5a95-469a-8df0-381b428cac7d"
        );
      });
    } else {
      const userIdsToFetch = new Set<string>(sameCommunityUserIds);

      // Selalu sertakan akun Super Admin agar seluruh pengguna dapat menjalin percakapan dengan Super Admin
      try {
        const { data: superAdmins } = await supabase
          .from("profiles")
          .select("id")
          .or("is_super_admin.eq.true,email.eq.jarimas.id@gmail.com,email.ilike.%jarimas.id%");
        if (superAdmins) {
          superAdmins.forEach((sa: any) => userIdsToFetch.add(sa.id));
        }
      } catch {
        // Abaikan
      }

      if (userIdsToFetch.size > 0) {
        const { data: profiles, error: profileErr } = await supabase
          .from("profiles")
          .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin, username, created_at")
          .in("id", Array.from(userIdsToFetch))
          .order("created_at", { ascending: false })
          .limit(5000);

        if (profileErr) {
          console.warn("Gagal mengambil profiles satu komunitas:", profileErr);
        }
        targetProfiles = (profiles || []).filter((p: any) => {
          const email = (p.email || "").toLowerCase().trim();
          const name = (p.nama_lengkap || "").toLowerCase().trim();
          return (
            !email.includes("test_cleanup_bot") &&
            name !== "test cleanup" &&
            p.id !== "66cb035a-5a95-469a-8df0-381b428cac7d"
          );
        });
      } else {
        // User belum bergabung di komunitas manapun dan tidak ada super admin ditemukan
        targetProfiles = [];
      }
    }

    // 5. Ambil relasi pertemanan yang melibatkan user saat ini
    let friendshipsMap: Record<
      string,
      {
        id: string;
        status: string;
        requested_by: string;
      }
    > = {};

    let totalFriendsCount = 0;
    let totalPendingRequestsCount = 0;

    try {
      const { data: friendships } = await supabase
        .from("pertemanan")
        .select("id, user_id, friend_id, status, requested_by")
        .or(`user_id.eq.${currentUserId},friend_id.eq.${currentUserId}`);

      if (friendships) {
        friendships.forEach((f: any) => {
          const otherId = f.user_id === currentUserId ? f.friend_id : f.user_id;
          friendshipsMap[otherId] = {
            id: f.id,
            status: f.status,
            requested_by: f.requested_by,
          };

          if (f.status === "accepted") {
            totalFriendsCount++;
          } else if (f.status === "pending" && f.requested_by !== currentUserId) {
            totalPendingRequestsCount++;
          }
        });
      }
    } catch {
      // Graceful fallback jika tabel pertemanan belum dibuat
    }

    // 6. Ambil jumlah pesan belum terbaca untuk user saat ini
    let unreadMap: Record<string, number> = {};
    try {
      const { data: unreadList } = await supabase
        .from("pesan_pribadi")
        .select("sender_id")
        .eq("receiver_id", currentUserId)
        .eq("is_read", false);

      if (unreadList) {
        unreadList.forEach((m: any) => {
          unreadMap[m.sender_id] = (unreadMap[m.sender_id] || 0) + 1;
        });
      }
    } catch {
      // Graceful fallback jika tabel pesan_pribadi belum dibuat
    }

    // 7. Susun dan mapping daftar pengguna terdaftar
    let mappedUsers: RegisteredUserItem[] = targetProfiles.map((p) => {
      let friendship_status: RegisteredUserItem["friendship_status"] = "none";
      let friendship_id: string | null = null;

      if (p.id === currentUserId) {
        friendship_status = "self";
      } else if (friendshipsMap[p.id]) {
        const f = friendshipsMap[p.id];
        friendship_id = f.id;
        if (f.status === "accepted") {
          friendship_status = "accepted";
        } else if (f.status === "pending") {
          friendship_status =
            f.requested_by === currentUserId ? "pending_sent" : "pending_received";
        }
      }

      const userIsSuperAdmin = checkIsSuperAdmin(p);
      const userIsAdminPusat = !userIsSuperAdmin && isAdminPusat(p);
      const userAdminBidang = (communityMap[p.id] || [])
        .filter((c) => (c.peran || "").toLowerCase().includes("admin bidang"))
        .map((c) => c.peran.replace(/^Admin\s*/i, ""));

      return {
        id: p.id,
        nama_lengkap: p.nama_lengkap || "Warga Jarimas",
        username: p.username || null,
        email: p.email,
        nomor_hp: p.nomor_hp,
        avatar_url: p.avatar_url,
        is_super_admin: userIsSuperAdmin,
        is_admin_pusat: userIsAdminPusat,
        admin_bidang: userAdminBidang,
        created_at: p.created_at || new Date().toISOString(),
        komunitas_list: communityMap[p.id] || [],
        categories: Array.from(userCategoriesMap[p.id] || []),
        friendship_status,
        friendship_id,
        unread_messages_count: unreadMap[p.id] || 0,
      };
    });

    // 8. Filter berdasarkan pencarian jika ada
    if (params?.searchQuery) {
      const q = params.searchQuery.toLowerCase().trim();
      mappedUsers = mappedUsers.filter((u) => {
        const matchName = u.nama_lengkap.toLowerCase().includes(q);
        const matchUsername = u.username?.toLowerCase().includes(q);
        const matchEmail = u.email?.toLowerCase().includes(q);
        const matchCommunity = u.komunitas_list?.some(
          (c) =>
            c.nama.toLowerCase().includes(q) ||
            c.peran.toLowerCase().includes(q) ||
            c.kecamatan?.toLowerCase().includes(q) ||
            c.kelurahan?.toLowerCase().includes(q)
        );
        return matchName || matchUsername || matchEmail || matchCommunity;
      });
    }

    // 9. Filter berdasarkan tab
    if (params?.tab === "teman") {
      mappedUsers = mappedUsers.filter((u) => u.friendship_status === "accepted");
    } else if (params?.tab === "permintaan") {
      mappedUsers = mappedUsers.filter((u) => u.friendship_status === "pending_received");
    }

    // 10. Filter berdasarkan kategori tingkatan komunitas jika ada
    if (params?.category) {
      mappedUsers = mappedUsers.filter((u) => u.categories?.includes(params.category!));
    }

    // Hitung total orang lain (kecuali diri sendiri)
    const otherUsersCount = targetProfiles.filter((p) => p.id !== currentUserId).length;

    return {
      isAuthenticated: true,
      isSuperAdmin,
      isAdminPusat: isAdminPusatUser,
      currentUserId,
      users: mappedUsers,
      totalCount: totalUniqueSet.size > 0 ? totalUniqueSet.size : otherUsersCount,
      totalFriendsCount,
      totalPendingRequestsCount,
      userCommunitiesCount: myCommunityIds.size,
      rekapKomunitas,
    };
  } catch (err) {
    console.error("Error pada getRegisteredUsers:", err);
    return {
      isAuthenticated: false,
      isSuperAdmin: false,
      currentUserId: null,
      users: [],
      totalCount: 0,
      totalFriendsCount: 0,
      totalPendingRequestsCount: 0,
      userCommunitiesCount: 0,
      rekapKomunitas: {
        totalUnique: 0,
        kotaTegal: 0,
        kecamatan: 0,
        kelurahan: 0,
        rw: 0,
        rt: 0,
        komunitasLain: 0,
      },
    };
  }
}

/**
 * Server Action: Mengirim permintaan pertemanan ke pengguna lain
 */
export async function sendFriendRequest(targetUserId: string): Promise<{
  success: boolean;
  message: string;
  friendshipId?: string;
}> {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk menambah teman.",
      };
    }

    if (user.id === targetUserId) {
      return {
        success: false,
        message: "Anda tidak dapat menambahkan diri sendiri sebagai teman.",
      };
    }

    // Periksa hak akses Super Admin / Admin Pusat
    let isCurrentSuperAdmin = false;
    try {
      const { data: myProfile } = await supabase
        .from("profiles")
        .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
        .eq("id", user.id)
        .maybeSingle();
      const myCtx = {
        ...myProfile,
        id: user.id,
        email: myProfile?.email || user.email,
        nama_lengkap: myProfile?.nama_lengkap || user.user_metadata?.nama_lengkap,
      };
      isCurrentSuperAdmin = checkIsSuperAdmin(myCtx) || isAdminPusat(myCtx);
    } catch {
      // Abaikan
    }

    const { data: targetProfile } = await supabase
      .from("profiles")
      .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
      .eq("id", targetUserId)
      .maybeSingle();

    const isTargetSuperAdmin = checkIsSuperAdmin(targetProfile) || isAdminPusat(targetProfile);

    // Cek apakah pengirim atau target adalah Admin Bidang (memiliki hak komunikasi bebas tanpa batas)
    const { data: adminBidangCheck } = await supabase
      .from("anggota_komunitas")
      .select("id, user_id, peran")
      .in("user_id", [user.id, targetUserId])
      .ilike("peran", "%Admin Bidang%")
      .eq("status", "approved");

    const hasAdminBidangAccess = (adminBidangCheck || []).length > 0;

    // Jika bukan super admin, bukan admin pusat, dan bukan admin bidang, validasi kesamaan komunitas
    if (!isCurrentSuperAdmin && !isTargetSuperAdmin && !hasAdminBidangAccess) {
      const { data: myComms } = await supabase
        .from("anggota_komunitas")
        .select("komunitas_id")
        .eq("user_id", user.id)
        .eq("status", "approved");

      const myCommIds = (myComms || []).map((c: any) => c.komunitas_id);

      const { data: targetComms } = await supabase
        .from("anggota_komunitas")
        .select("komunitas_id")
        .eq("user_id", targetUserId)
        .eq("status", "approved");

      const targetCommIds = new Set((targetComms || []).map((c: any) => c.komunitas_id));
      const sharesCommunity = myCommIds.some((id: string) => targetCommIds.has(id));

      if (!sharesCommunity) {
        return {
          success: false,
          message: "Anda hanya dapat menambahkan teman yang berada dalam komunitas yang sama.",
        };
      }
    }

    // Cek apakah sudah ada pertemanan yang tersimpan
    const { data: existing } = await supabase
      .from("pertemanan")
      .select("id, status, requested_by")
      .or(
        `and(user_id.eq.${user.id},friend_id.eq.${targetUserId}),and(user_id.eq.${targetUserId},friend_id.eq.${user.id})`
      )
      .maybeSingle();

    if (existing) {
      if (existing.status === "accepted") {
        return {
          success: true,
          message: "Anda dan pengguna ini sudah berteman.",
          friendshipId: existing.id,
        };
      }
      if (existing.status === "pending") {
        if (existing.requested_by === user.id) {
          return {
            success: true,
            message: "Permintaan pertemanan sudah terkirim sebelumnya.",
            friendshipId: existing.id,
          };
        } else {
          // Lawan bicara telah mengirim request, otomatis accept
          const { error: updateErr } = await supabase
            .from("pertemanan")
            .update({ status: "accepted", updated_at: new Date().toISOString() })
            .eq("id", existing.id);

          if (updateErr) {
            return {
              success: false,
              message: "Gagal menerima permintaan pertemanan: " + updateErr.message,
            };
          }

          revalidatePath("/");
          return {
            success: true,
            message: "Permintaan pertemanan diterima! Anda sekarang berteman.",
            friendshipId: existing.id,
          };
        }
      }
    }

    // Insert permintaan baru
    const { data: inserted, error: insertErr } = await supabase
      .from("pertemanan")
      .insert({
        user_id: user.id,
        friend_id: targetUserId,
        status: "pending",
        requested_by: user.id,
      })
      .select("id")
      .single();

    if (insertErr) {
      return {
        success: false,
        message: "Gagal mengirim permintaan pertemanan: " + insertErr.message,
      };
    }

    revalidatePath("/");
    return {
      success: true,
      message: "Permintaan pertemanan berhasil dikirim!",
      friendshipId: inserted?.id,
    };
  } catch (err: any) {
    console.error("Error sendFriendRequest:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan sistem saat menambah teman.",
    };
  }
}

/**
 * Server Action: Menjawab permintaan pertemanan (Terima, Tolak, atau Batal)
 */
export async function respondFriendRequest(
  friendshipId: string,
  action: "accept" | "reject" | "cancel"
): Promise<{
  success: boolean;
  message: string;
}> {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Sesi login telah berakhir.",
      };
    }

    if (action === "accept") {
      const { error } = await supabase
        .from("pertemanan")
        .update({
          status: "accepted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", friendshipId);

      if (error) {
        return { success: false, message: "Gagal menerima pertemanan: " + error.message };
      }

      revalidatePath("/");
      return { success: true, message: "Permintaan pertemanan berhasil diterima!" };
    }

    // Jika reject atau cancel, hapus baris pertemanan
    const { error } = await supabase.from("pertemanan").delete().eq("id", friendshipId);

    if (error) {
      return { success: false, message: "Gagal membatalkan pertemanan: " + error.message };
    }

    revalidatePath("/");
    return {
      success: true,
      message:
        action === "cancel"
          ? "Permintaan pertemanan dibatalkan."
          : "Permintaan pertemanan ditolak.",
    };
  } catch (err: any) {
    console.error("Error respondFriendRequest:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat memproses permintaan pertemanan.",
    };
  }
}

import {
  JARIMAS_BOT_ID,
  JARIMAS_BOT_NAME,
} from "@/types/database";

/**
 * Helper: Memastikan profil bot / sistem resmi "Jarimas" tersedia di tabel profiles
 */
export async function ensureJarimasBotProfile(supabaseClient?: any): Promise<void> {
  try {
    const supabase = supabaseClient || (await createClient());
    await supabase.from("profiles").upsert(
      {
        id: JARIMAS_BOT_ID,
        nama_lengkap: JARIMAS_BOT_NAME,
        email: "official@jarimas.id",
        is_super_admin: false,
        avatar_url: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
  } catch (err) {
    console.warn("Gagal memastikan profil bot Jarimas:", err);
  }
}

/**
 * Server Action: Mengirimkan salam pembuka dari Jarimas Indonesia kepada pengguna
 * Format: "Selamat datang di jarimas.id, mari bergabung dengan komunitas, berbagi kabar dan memulai percakapan yang menyenangkan disini, terimakasih sudah berkunjung"
 */
export async function sendJarimasWelcomeGreeting(
  userId: string,
  userName?: string
): Promise<{ success: boolean; message?: string }> {
  try {
    if (!userId || userId === JARIMAS_BOT_ID) {
      return { success: false, message: "User ID tidak valid." };
    }

    const supabase = await createClient();

    // 1. Dapatkan profil akun Super Admin Jarimas Indonesia (jarimas.id@gmail.com)
    let jarimasSenderId = JARIMAS_BOT_ID;
    try {
      const { data: jarimasAdmin } = await supabase
        .from("profiles")
        .select("id, email, nama_lengkap, is_super_admin")
        .or("email.eq.jarimas.id@gmail.com,email.ilike.%jarimas.id%,nama_lengkap.ilike.%Jarimas Indonesia%")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (jarimasAdmin?.id) {
        jarimasSenderId = jarimasAdmin.id;
      }
    } catch {
      // Abaikan jika query terkendala, gunakan JARIMAS_BOT_ID
    }

    // Jika yang login adalah akun Jarimas Indonesia itu sendiri, tidak perlu kirim salam ke diri sendiri
    if (userId === jarimasSenderId || userId === JARIMAS_BOT_ID) {
      return { success: true };
    }

    // Pastikan fallback profil bot Jarimas tersedia jika senderId adalah bot
    if (jarimasSenderId === JARIMAS_BOT_ID) {
      await ensureJarimasBotProfile(supabase);
    }

    // 2. Cek apakah sudah pernah ada pesan dari Jarimas ke pengguna ini (cegah duplikasi pesan)
    const { data: existingMsg } = await supabase
      .from("pesan_pribadi")
      .select("id")
      .or(
        `and(sender_id.eq.${jarimasSenderId},receiver_id.eq.${userId}),and(sender_id.eq.${JARIMAS_BOT_ID},receiver_id.eq.${userId})`
      )
      .limit(1)
      .maybeSingle();

    if (existingMsg) {
      return { success: true, message: "Pesan pembuka sudah pernah dikirim sebelumnya." };
    }

    // Pesan pembuka resmi sesuai permintaan
    const greetingText =
      "Selamat datang di jarimas.id, mari bergabung dengan komunitas, berbagi kabar dan memulai percakapan yang menyenangkan disini, terimakasih sudah berkunjung";

    // Kirim pesan salam pembuka dari Jarimas ke user
    const { error } = await supabase.from("pesan_pribadi").insert({
      sender_id: jarimasSenderId,
      receiver_id: userId,
      pesan: greetingText,
      is_read: false,
      created_at: new Date().toISOString(),
    });

    if (error) {
      console.warn("Gagal insert salam pembuka Jarimas:", error.message);
      return { success: false, message: error.message };
    }

    revalidatePath("/kabar");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    console.warn("Error sendJarimasWelcomeGreeting:", err);
    return { success: false, message: err?.message };
  }
}

/**
 * Server Action: Mengambil riwayat percakapan pribadi dengan pengguna target
 */
export async function getPrivateConversation(targetUserId: string): Promise<{
  success: boolean;
  message?: string;
  messages: PesanPribadi[];
  targetUser?: Profile | null;
  currentUserId?: string | null;
}> {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk membaca percakapan.",
        messages: [],
      };
    }

    const currentUserId = user.id;

    // 1. Ambil data profil target (Mendukung Akun Resmi Jarimas, Super Admin, dan Warga)
    let targetProfile: any = null;
    if (targetUserId === JARIMAS_BOT_ID) {
      await ensureJarimasBotProfile(supabase);
      targetProfile = {
        id: JARIMAS_BOT_ID,
        nama_lengkap: JARIMAS_BOT_NAME,
        email: "official@jarimas.id",
        is_super_admin: false,
        avatar_url: null,
      };
    } else {
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin")
        .eq("id", targetUserId)
        .maybeSingle();

      targetProfile = prof;
    }

    // 2. Ambil riwayat pesan antara kedua pengguna
    const { data: rawMessages, error: msgErr } = await supabase
      .from("pesan_pribadi")
      .select(`
        id,
        sender_id,
        receiver_id,
        pesan,
        is_read,
        created_at,
        updated_at
      `)
      .or(
        `and(sender_id.eq.${currentUserId},receiver_id.eq.${targetUserId}),and(sender_id.eq.${targetUserId},receiver_id.eq.${currentUserId})`
      )
      .order("created_at", { ascending: true });

    if (msgErr) {
      console.warn("Gagal mengambil riwayat pesan:", msgErr);
      return {
        success: true,
        messages: [],
        targetUser: targetProfile,
        currentUserId,
      };
    }

    // 3. Tandai pesan dari target ke user saat ini sebagai sudah dibaca (is_read = true)
    try {
      await supabase
        .from("pesan_pribadi")
        .update({ is_read: true })
        .eq("sender_id", targetUserId)
        .eq("receiver_id", currentUserId)
        .eq("is_read", false);
    } catch {
      // Non-blocking update
    }

    return {
      success: true,
      messages: (rawMessages || []) as PesanPribadi[],
      targetUser: targetProfile,
      currentUserId,
    };
  } catch (err: any) {
    console.error("Error getPrivateConversation:", err);
    return {
      success: false,
      message: err?.message || "Gagal memuat percakapan.",
      messages: [],
    };
  }
}

/**
 * Server Action: Mengirim pesan pribadi ke pengguna lain
 * - Super Admin dapat mengirim pesan ke siapa saja.
 * - Pengguna reguler dapat mengirim pesan ke sesama anggota komunitas yang sama, ke Super Admin, atau ke Bot Jarimas.
 */
export async function sendPrivateMessage(params: {
  receiverId: string;
  pesan: string;
}): Promise<{
  success: boolean;
  message: string;
  data?: PesanPribadi;
}> {
  try {
    const { receiverId, pesan } = params;
    const cleanPesan = (pesan || "").trim();

    if (!cleanPesan) {
      return {
        success: false,
        message: "Pesan tidak boleh kosong.",
      };
    }

    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk mengirim pesan.",
      };
    }

    if (user.id === receiverId) {
      return {
        success: false,
        message: "Anda tidak dapat mengirim pesan ke diri sendiri.",
      };
    }

    // Periksa status Super Admin / Admin Pusat pengirim dan penerima
    let isCurrentSuperAdmin = false;
    try {
      const { data: myProfile } = await supabase
        .from("profiles")
        .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
        .eq("id", user.id)
        .maybeSingle();
      const myCtx = {
        ...myProfile,
        id: user.id,
        email: myProfile?.email || user.email,
        nama_lengkap: myProfile?.nama_lengkap || user.user_metadata?.nama_lengkap,
      };
      isCurrentSuperAdmin = checkIsSuperAdmin(myCtx) || isAdminPusat(myCtx);
    } catch {
      // Abaikan
    }

    let isTargetSuperAdmin = false;
    if (receiverId === JARIMAS_BOT_ID) {
      await ensureJarimasBotProfile(supabase);
      isTargetSuperAdmin = true;
    } else {
      const { data: targetProfile } = await supabase
        .from("profiles")
        .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
        .eq("id", receiverId)
        .maybeSingle();
      isTargetSuperAdmin = checkIsSuperAdmin(targetProfile) || isAdminPusat(targetProfile);
    }

    // Jika bukan Super Admin, penerima bukan Super Admin, dan bukan Bot Jarimas:
    // Pastikan keduanya tergabung dalam setidaknya 1 komunitas yang sama
    if (!isCurrentSuperAdmin && !isTargetSuperAdmin && receiverId !== JARIMAS_BOT_ID) {
      const { data: myComms } = await supabase
        .from("anggota_komunitas")
        .select("komunitas_id")
        .eq("user_id", user.id)
        .eq("status", "approved");

      const myCommIds = (myComms || []).map((c: any) => c.komunitas_id);

      const { data: targetComms } = await supabase
        .from("anggota_komunitas")
        .select("komunitas_id")
        .eq("user_id", receiverId)
        .eq("status", "approved");

      const targetCommIds = new Set((targetComms || []).map((c: any) => c.komunitas_id));
      const sharesCommunity = myCommIds.some((id: string) => targetCommIds.has(id));

      if (!sharesCommunity) {
        return {
          success: false,
          message: "Anda hanya dapat mengirim pesan ke sesama warga satu komunitas.",
        };
      }
    }

    const { data: inserted, error: insertErr } = await supabase
      .from("pesan_pribadi")
      .insert({
        sender_id: user.id,
        receiver_id: receiverId,
        pesan: cleanPesan,
        is_read: false,
      })
      .select("id, sender_id, receiver_id, pesan, is_read, created_at")
      .single();

    if (insertErr) {
      const isTableMissing =
        insertErr.message?.includes("does not exist") ||
        insertErr.code === "42P01";
      return {
        success: false,
        message: isTableMissing
          ? "Tabel database 'pesan_pribadi' belum dibuat di Supabase. Silakan jalankan skrip SQL migration di Supabase SQL Editor."
          : "Gagal mengirim pesan: " + insertErr.message,
      };
    }

    revalidatePath("/kabar");
    revalidatePath("/");

    return {
      success: true,
      message: "Pesan berhasil dikirim.",
      data: inserted as PesanPribadi,
    };
  } catch (err: any) {
    console.error("Error sendPrivateMessage:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat mengirim pesan.",
    };
  }
}

/**
 * Server Action: Mengambil daftar percakapan terbaru (Inbox 1-on-1 Direct Chat)
 */
export async function getRecentConversations(): Promise<{
  success: boolean;
  message?: string;
  conversations: import("@/types/database").RecentConversationItem[];
  currentUserId?: string | null;
}> {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu.",
        conversations: [],
        currentUserId: null,
      };
    }

    const currentUserId = user.id;

    // Ambil semua pesan yang melibatkan user saat ini
    const { data: messages, error } = await supabase
      .from("pesan_pribadi")
      .select("id, sender_id, receiver_id, pesan, is_read, created_at")
      .or(`sender_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`)
      .order("created_at", { ascending: false });

    if (error || !messages) {
      return {
        success: true,
        conversations: [],
        currentUserId,
      };
    }

    // Kelompokkan per partner
    const partnerMap: Record<
      string,
      {
        lastMessage: string;
        lastMessageAt: string;
        unreadCount: number;
        isLastMessageMine: boolean;
      }
    > = {};

    messages.forEach((msg) => {
      const partnerId = msg.sender_id === currentUserId ? msg.receiver_id : msg.sender_id;
      if (!partnerMap[partnerId]) {
        partnerMap[partnerId] = {
          lastMessage: msg.pesan,
          lastMessageAt: msg.created_at,
          unreadCount: 0,
          isLastMessageMine: msg.sender_id === currentUserId,
        };
      }
      if (msg.receiver_id === currentUserId && !msg.is_read) {
        partnerMap[partnerId].unreadCount += 1;
      }
    });

    // 1. Dapatkan profil akun Super Admin Jarimas Indonesia
    let jarimasSenderId = JARIMAS_BOT_ID;
    try {
      const { data: jarimasAdmin } = await supabase
        .from("profiles")
        .select("id")
        .or("email.eq.jarimas.id@gmail.com,email.ilike.%jarimas.id%,nama_lengkap.ilike.%Jarimas Indonesia%")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (jarimasAdmin?.id) {
        jarimasSenderId = jarimasAdmin.id;
      }
    } catch {
      // fallback
    }

    const hasJarimasConversation =
      Boolean(partnerMap[jarimasSenderId]) || Boolean(partnerMap[JARIMAS_BOT_ID]);
    const isJarimasUser =
      currentUserId === jarimasSenderId || currentUserId === JARIMAS_BOT_ID;

    if (!hasJarimasConversation && !isJarimasUser) {
      await sendJarimasWelcomeGreeting(currentUserId);
      // Re-query setelah insert salam pembuka pertama
      const { data: updatedMessages } = await supabase
        .from("pesan_pribadi")
        .select("id, sender_id, receiver_id, pesan, is_read, created_at")
        .or(`sender_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`)
        .order("created_at", { ascending: false });

      if (updatedMessages && updatedMessages.length > 0) {
        updatedMessages.forEach((msg) => {
          const partnerId = msg.sender_id === currentUserId ? msg.receiver_id : msg.sender_id;
          if (!partnerMap[partnerId]) {
            partnerMap[partnerId] = {
              lastMessage: msg.pesan,
              lastMessageAt: msg.created_at,
              unreadCount: 0,
              isLastMessageMine: msg.sender_id === currentUserId,
            };
          }
          if (msg.receiver_id === currentUserId && !msg.is_read) {
            partnerMap[partnerId].unreadCount += 1;
          }
        });
      }
    }

    const finalPartnerIds = Object.keys(partnerMap);
    if (finalPartnerIds.length === 0) {
      return {
        success: true,
        conversations: [],
        currentUserId,
      };
    }

    // Ambil profil seluruh partner (Termasuk Super Admin dan Akun resmi Jarimas)
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, nama_lengkap, email, avatar_url, is_super_admin")
      .in("id", finalPartnerIds);

    let allPartnerProfiles = [...(profiles || [])];

    // Pastikan profil Jarimas ada di list
    if (partnerMap[JARIMAS_BOT_ID] && !allPartnerProfiles.some((p) => p.id === JARIMAS_BOT_ID)) {
      allPartnerProfiles.push({
        id: JARIMAS_BOT_ID,
        nama_lengkap: JARIMAS_BOT_NAME,
        email: "official@jarimas.id",
        is_super_admin: false,
        avatar_url: null,
      });
    }

    // Ambil afiliasi komunitas partner untuk identitas peran yang akurat
    const { data: partnerAffiliations } = await supabase
      .from("anggota_komunitas")
      .select(`
        user_id,
        peran,
        komunitas (
          id,
          nama,
          jenis
        )
      `)
      .in("user_id", finalPartnerIds)
      .eq("status", "approved");

    const partnerCommMap: Record<string, { role: string; commName: string }> = {};
    if (partnerAffiliations) {
      partnerAffiliations.forEach((a: any) => {
        if (a.user_id && a.komunitas?.nama && !partnerCommMap[a.user_id]) {
          partnerCommMap[a.user_id] = {
            role: a.peran || "Anggota",
            commName: a.komunitas.nama,
          };
        }
      });
    }

    // Ambil pertemanan untuk partner
    const { data: friendships } = await supabase
      .from("pertemanan")
      .select("id, user_id, friend_id, status, requested_by")
      .or(`user_id.eq.${currentUserId},friend_id.eq.${currentUserId}`);

    const fMap: Record<string, { id: string; status: string; requested_by: string }> = {};
    if (friendships) {
      friendships.forEach((f) => {
        const other = f.user_id === currentUserId ? f.friend_id : f.user_id;
        fMap[other] = { id: f.id, status: f.status, requested_by: f.requested_by };
      });
    }

    const conversations: import("@/types/database").RecentConversationItem[] = allPartnerProfiles.map(
      (p) => {
        const info = partnerMap[p.id];
        const f = fMap[p.id];
        const isJarimasBot = p.id === JARIMAS_BOT_ID;
        const isJarimasAccount = p.id === jarimasSenderId || checkIsSuperAdmin(p);
        const commInfo = partnerCommMap[p.id];
        let friendshipStatus: import("@/types/database").RecentConversationItem["friendshipStatus"] =
          isJarimasBot || isJarimasAccount ? "accepted" : "none";

        if (f) {
          if (f.status === "accepted") friendshipStatus = "accepted";
          else if (f.status === "pending") {
            friendshipStatus = f.requested_by === currentUserId ? "pending_sent" : "pending_received";
          }
        }

        let partnerRole = "Warga";
        let partnerCommunity: string | undefined = undefined;

        if (isJarimasBot) {
          partnerRole = "Layanan Komunitas Warga";
          partnerCommunity = "Sistem Informasi & Bantuan Warga";
        } else if (p.is_super_admin) {
          partnerRole = "Super Admin";
          partnerCommunity = "Administrator Utama Jarimas";
        } else if (commInfo) {
          partnerRole = commInfo.role;
          partnerCommunity = commInfo.commName;
        }

        return {
          partnerId: p.id,
          partnerName: isJarimasBot ? JARIMAS_BOT_NAME : (p.nama_lengkap || "Warga Jarimas"),
          partnerAvatar: p.avatar_url,
          partnerRole,
          partnerCommunity,
          lastMessage: info?.lastMessage || "",
          lastMessageAt: info?.lastMessageAt || new Date().toISOString(),
          unreadCount: info?.unreadCount || 0,
          isLastMessageMine: info?.isLastMessageMine || false,
          friendshipStatus,
          friendshipId: f?.id || null,
        };
      }
    );

    // Urutkan berdasarkan waktu pesan terakhir menurun
    conversations.sort(
      (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
    );

    return {
      success: true,
      conversations,
      currentUserId,
    };
  } catch (err: any) {
    console.error("Error getRecentConversations:", err);
    return {
      success: false,
      message: err?.message || "Gagal memuat percakapan terbaru.",
      conversations: [],
    };
  }
}

/**
 * Server Action: Mengambil daftar ruang obrolan grup komunitas
 * - Super Admin: Melihat seluruh ruang obrolan grup komunitas.
 * - Pengguna reguler: HANYA melihat ruang obrolan grup dari komunitas yang telah diikuti (status approved).
 */
export async function getGroupChatRooms(): Promise<{
  success: boolean;
  message?: string;
  rooms: import("@/types/database").GrupChatRoom[];
  currentUserId?: string | null;
  isSuperAdmin?: boolean;
  isAdminPusat?: boolean;
  canManageGrupKegiatan?: boolean;
}> {
  try {
    const supabase = await createClient();
    const adminClient = createAdminClient();
    const clientToUse = adminClient || supabase;

    let currentUserId: string | null = null;
    let isSuperAdmin = false;
    let isAdminPusatUser = false;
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
        const userCtx = {
          ...prof,
          id: user.id,
          email: prof?.email || user.email,
          nama_lengkap: prof?.nama_lengkap || user.user_metadata?.nama_lengkap,
        };
        isSuperAdmin = checkIsSuperAdmin(userCtx);
        isAdminPusatUser = !isSuperAdmin && isAdminPusat(userCtx);
      }
    } catch {
      // Tamu
    }

    const canManageKegiatan = isSuperAdmin || isAdminPusatUser;

    // 1. Ambil seluruh grup kegiatan (jenis = 'kegiatan')
    const { data: dbKegiatanGroups } = await clientToUse
      .from("komunitas")
      .select(`
        id,
        nama,
        jenis,
        deskripsi,
        logo_url,
        kecamatan,
        kelurahan,
        rw,
        rt,
        created_at,
        created_by
      `)
      .eq("jenis", "kegiatan")
      .order("created_at", { ascending: false });

    // 2. Ambil profil pembuat grup kegiatan untuk menampilkan nama pembuat
    const creatorIds = Array.from(
      new Set(
        (dbKegiatanGroups || [])
          .map((g: any) => g.created_by)
          .filter((id: any): id is string => Boolean(id))
      )
    );
    const { data: creatorProfiles } =
      creatorIds.length > 0
        ? await clientToUse
            .from("profiles")
            .select("id, nama_lengkap, is_admin_pusat, is_super_admin")
            .in("id", creatorIds)
        : { data: [] };
    const creatorMap = new Map<string, any>((creatorProfiles || []).map((p: any) => [p.id, p]));

    // 3. Ambil keanggotaan user saat ini & jumlah anggota
    const { data: memberCounts } = await clientToUse
      .from("anggota_komunitas")
      .select("komunitas_id, user_id, status")
      .eq("status", "approved");

    const countMap: Record<string, number> = {};
    const myMembershipSet = new Set<string>();

    if (memberCounts) {
      memberCounts.forEach((m: any) => {
        countMap[m.komunitas_id] = (countMap[m.komunitas_id] || 0) + 1;
        if (currentUserId && m.user_id === currentUserId) {
          myMembershipSet.add(m.komunitas_id);
          const u = toValidUUID(m.komunitas_id);
          if (u) myMembershipSet.add(u);
        }
      });
    }

    // 4. Ambil komunitas umum (Posyandu, Warga Kita, PAUD, PKBM)
    // Pastikan SEMUA komunitas yang diikuti atau dibuat oleh user selalu dimuat tanpa terpotong batas alfabetis
    const myKomIds = Array.from(myMembershipSet);
    let communityList: any[] = [];

    if (isSuperAdmin) {
      const { data: allComms } = await clientToUse
        .from("komunitas")
        .select(`
          id,
          nama,
          jenis,
          deskripsi,
          logo_url,
          kecamatan,
          kelurahan,
          rw,
          rt
        `)
        .neq("jenis", "kegiatan")
        .order("nama", { ascending: true })
        .limit(100);
      communityList = allComms || [];
    } else {
      const query = clientToUse
        .from("komunitas")
        .select(`
          id,
          nama,
          jenis,
          deskripsi,
          logo_url,
          kecamatan,
          kelurahan,
          rw,
          rt
        `)
        .neq("jenis", "kegiatan");

      if (myKomIds.length > 0) {
        query.or(`id.in.(${myKomIds.join(",")})${currentUserId ? `,created_by.eq.${currentUserId}` : ""}`);
      } else if (currentUserId) {
        query.eq("created_by", currentUserId);
      } else {
        query.limit(20);
      }

      const { data: userComms } = await query.order("nama", { ascending: true });
      communityList = userComms || [];
    }

    // Filter grup kegiatan yang relevan:
    // - Super Admin & Admin Pusat: melihat SEMUA grup kegiatan untuk kemudahan monitoring & kelola
    // - Pengguna umum: HANYA grup kegiatan di mana mereka telah diundang / berstatus approved atau mereka pembuatnya
    const relevantKegiatan = (dbKegiatanGroups || []).filter((g: any) => {
      if (canManageKegiatan) return true;
      if (currentUserId && g.created_by === currentUserId) return true;
      return myMembershipSet.has(g.id);
    });

    // Filter komunitas reguler
    let relevantCommunities = communityList;
    if (!isSuperAdmin) {
      relevantCommunities = communityList.filter((c: any) => {
        const cUuid = toValidUUID(c.id);
        return myMembershipSet.has(c.id) || myMembershipSet.has(cUuid);
      });
    }

    // 5. Ambil pesan terakhir dari grup
    const lastMsgMap: Record<string, { pesan: string; sender_name: string; sender_id?: string; created_at: string }> = {};
    try {
      const { data: lastMessages } = await clientToUse
        .from("pesan_grup")
        .select(`
          komunitas_id,
          user_id,
          pesan,
          created_at,
          profiles (
            nama_lengkap
          )
        `)
        .order("created_at", { ascending: false });

      if (lastMessages) {
        lastMessages.forEach((lm: any) => {
          if (!lastMsgMap[lm.komunitas_id]) {
            lastMsgMap[lm.komunitas_id] = {
              pesan: lm.pesan,
              sender_name: lm.profiles?.nama_lengkap || "Warga",
              sender_id: lm.user_id,
              created_at: lm.created_at,
            };
          }
        });
      }
    } catch {
      // Fallback
    }

    // Format Grup Kegiatan Rooms (Prioritas Atas)
    const kegiatanRooms: import("@/types/database").GrupChatRoom[] = relevantKegiatan.map((g: any) => {
      const creatorProf = g.created_by ? creatorMap.get(g.created_by) : null;
      const creatorName =
        creatorProf?.nama_lengkap ||
        (creatorProf?.is_super_admin ? "Super Admin" : "Admin Pusat");
      const totalAnggota = Math.max(countMap[g.id] || 0, g.created_by ? 1 : 0);
      const isMember = myMembershipSet.has(g.id) || (Boolean(currentUserId) && g.created_by === currentUserId);

      return {
        id: g.id,
        nama: g.nama || "Percakapan Grup Kegiatan",
        jenis: "kegiatan",
        deskripsi: g.deskripsi,
        logo_url: g.logo_url,
        kecamatan: g.kecamatan,
        kelurahan: g.kelurahan,
        rw: g.rw,
        rt: g.rt,
        jumlah_anggota: totalAnggota,
        last_message: lastMsgMap[g.id] || null,
        is_member: isMember,
        created_by: g.created_by || null,
        creator_name: creatorName,
        is_kegiatan: true,
      };
    });

    // Format Regular Community Rooms
    const regularRooms: import("@/types/database").GrupChatRoom[] = relevantCommunities.map((c) => {
      const cUuid = toValidUUID(c.id);
      const totalAnggota = (countMap[c.id] || 0) + (countMap[cUuid] || 0);
      const isMember = myMembershipSet.has(c.id) || myMembershipSet.has(cUuid);

      return {
        id: c.id,
        nama: c.nama || "Grup Komunitas",
        jenis: c.jenis || "warga_kita",
        deskripsi: c.deskripsi,
        logo_url: c.logo_url,
        kecamatan: c.kecamatan,
        kelurahan: c.kelurahan,
        rw: c.rw,
        rt: c.rt,
        jumlah_anggota: totalAnggota,
        last_message: lastMsgMap[c.id] || lastMsgMap[cUuid] || null,
        is_member: isMember,
        is_kegiatan: false,
      };
    });

    // Urutkan: Grup Kegiatan di bagian atas, disusul Grup Komunitas reguler
    const rooms = [...kegiatanRooms, ...regularRooms];

    return {
      success: true,
      rooms,
      currentUserId,
      isSuperAdmin,
      isAdminPusat: isAdminPusatUser,
      canManageGrupKegiatan: canManageKegiatan,
    };
  } catch (err: any) {
    console.error("Error getGroupChatRooms:", err);
    return {
      success: false,
      message: err?.message || "Gagal memuat grup komunitas.",
      rooms: [],
      isSuperAdmin: false,
      isAdminPusat: false,
      canManageGrupKegiatan: false,
    };
  }
}

/**
 * Server Action: Mengambil riwayat pesan grup komunitas
 */
export async function getGroupMessages(komunitasId: string): Promise<{
  success: boolean;
  message?: string;
  messages: import("@/types/database").PesanGrup[];
  komunitas?: import("@/types/database").Komunitas | null;
  currentUserId?: string | null;
}> {
  try {
    const supabase = await createClient();
    const dbKomunitasId = toValidUUID(komunitasId);

    let currentUserId: string | null = null;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) currentUserId = user.id;
    } catch {
      // Tamu
    }

    // Ambil data info komunitas
    const { data: community } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, kecamatan, kelurahan, rw, rt, logo_url, deskripsi")
      .in("id", [komunitasId, dbKomunitasId])
      .maybeSingle();

    let activeCommunity = community;
    if (!activeCommunity) {
      const seedItem =
        findOrGenerateKomunitasSeed(komunitasId) ||
        findOrGenerateKomunitasSeed(dbKomunitasId);
      if (seedItem) {
        activeCommunity = {
          id: dbKomunitasId,
          nama: seedItem.nama,
          jenis: seedItem.jenis,
          kecamatan: seedItem.kecamatan,
          kelurahan: seedItem.kelurahan,
          rw: seedItem.rw || null,
          rt: seedItem.rt || null,
          logo_url: null,
          deskripsi: seedItem.deskripsi || null,
        } as any;
      }
    }

    // Ambil peranan anggota di komunitas ini untuk role badge
    const { data: memberRoles } = await supabase
      .from("anggota_komunitas")
      .select("user_id, peran, peran_diajukan, status")
      .in("komunitas_id", [komunitasId, dbKomunitasId]);

    const roleMap: Record<string, string> = {};
    if (memberRoles) {
      memberRoles.forEach((mr) => {
        roleMap[mr.user_id] = mr.peran || "Pengunjung";
      });
    }

    // Ambil riwayat pesan grup
    const { data: rawMessages, error } = await supabase
      .from("pesan_grup")
      .select(`
        id,
        komunitas_id,
        user_id,
        pesan,
        created_at,
        updated_at,
        profiles (
          id,
          nama_lengkap,
          avatar_url,
          is_super_admin
        )
      `)
      .in("komunitas_id", [komunitasId, dbKomunitasId])
      .order("created_at", { ascending: true })
      .limit(150);

    if (error) {
      console.warn("Gagal getGroupMessages:", error);
      return {
        success: true,
        messages: [],
        komunitas: activeCommunity as any,
        currentUserId,
      };
    }

    const formattedMessages = (rawMessages || []).map((m: any) => ({
      ...m,
      user_role:
        roleMap[m.user_id] ||
        (checkIsSuperAdmin(m.profiles) ? "Super Admin" : isAdminPusat(m.profiles) ? "Admin Pusat" : "Anggota"),
    }));

    return {
      success: true,
      messages: formattedMessages as any,
      komunitas: activeCommunity as any,
      currentUserId,
    };
  } catch (err: any) {
    console.error("Error getGroupMessages:", err);
    return {
      success: false,
      message: err?.message || "Gagal mengambil pesan grup.",
      messages: [],
    };
  }
}

/**
 * Server Action: Mengirim pesan ke grup komunitas
 */
export async function sendGroupMessage(params: {
  komunitasId: string;
  pesan: string;
}): Promise<{
  success: boolean;
  message: string;
  data?: import("@/types/database").PesanGrup;
}> {
  try {
    const { komunitasId, pesan } = params;
    const cleanPesan = (pesan || "").trim();
    const dbKomunitasId = toValidUUID(komunitasId);

    if (!cleanPesan) {
      return {
        success: false,
        message: "Pesan grup tidak boleh kosong.",
      };
    }

    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Silakan masuk terlebih dahulu untuk mengirim pesan ke grup.",
      };
    }

    // Periksa status Super Admin / Admin Pusat atau keanggotaan komunitas
    let isSuperAdmin = false;
    try {
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, is_super_admin, is_admin_pusat, nama_lengkap, email")
        .eq("id", user.id)
        .maybeSingle();
      const userCtx = {
        ...prof,
        id: user.id,
        email: prof?.email || user.email,
        nama_lengkap: prof?.nama_lengkap || user.user_metadata?.nama_lengkap,
      };
      isSuperAdmin = checkIsSuperAdmin(userCtx) || isAdminPusat(userCtx);
    } catch {
      // Abaikan
    }

    if (!isSuperAdmin) {
      const { data: membership } = await supabase
        .from("anggota_komunitas")
        .select("id, peran")
        .eq("user_id", user.id)
        .in("komunitas_id", [komunitasId, dbKomunitasId])
        .eq("status", "approved")
        .maybeSingle();

      if (!membership) {
        // Cek juga apakah pengguna adalah pembuat/pengelola komunitas
        const { data: createdKom } = await supabase
          .from("komunitas")
          .select("id")
          .in("id", [komunitasId, dbKomunitasId])
          .eq("created_by", user.id)
          .maybeSingle();

        if (!createdKom) {
          return {
            success: false,
            message: "Anda hanya dapat mengirim pesan ke grup komunitas yang telah Anda ikuti.",
          };
        }
      }
    }

    // Pastikan komunitas terdaftar di tabel public.komunitas untuk menghindari foreign key violation
    const clientToEnsureKom = createAdminClient() || supabase;
    const { data: existingKom } = await clientToEnsureKom
      .from("komunitas")
      .select("id")
      .eq("id", dbKomunitasId)
      .maybeSingle();

    if (!existingKom) {
      const seedItem =
        findOrGenerateKomunitasSeed(komunitasId) ||
        findOrGenerateKomunitasSeed(dbKomunitasId);

      await clientToEnsureKom.from("komunitas").upsert(
        {
          id: dbKomunitasId,
          nama: seedItem?.nama || "Komunitas",
          nama_komunitas: seedItem?.nama || "Komunitas",
          jenis: seedItem?.jenis || "posyandu",
          jenis_komunitas: seedItem?.jenis || "posyandu",
          kecamatan: seedItem?.kecamatan || "Kota Tegal",
          kelurahan: seedItem?.kelurahan || "Semua Kelurahan",
          rt: seedItem?.rt || null,
          rw: seedItem?.rw || null,
          lokasi: seedItem?.lokasi || "Kota Tegal",
          deskripsi: seedItem?.deskripsi || "",
          kontak: seedItem?.kontak || null,
          jadwal: seedItem?.jadwal || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    }

    let { data: inserted, error: insertErr } = await supabase
      .from("pesan_grup")
      .insert({
        komunitas_id: dbKomunitasId,
        user_id: user.id,
        pesan: cleanPesan,
      })
      .select(`
        id,
        komunitas_id,
        user_id,
        pesan,
        created_at,
        profiles (
          id,
          nama_lengkap,
          avatar_url,
          is_super_admin
        )
      `)
      .single();

    // Auto-heal: Jika masih terjadi kegagalan foreign key constraint (code 23503 atau contains foreign key)
    if (insertErr && (insertErr.code === "23503" || insertErr.message?.includes("foreign key"))) {
      const seedItem =
        findOrGenerateKomunitasSeed(komunitasId) ||
        findOrGenerateKomunitasSeed(dbKomunitasId);

      await clientToEnsureKom.from("komunitas").upsert(
        {
          id: dbKomunitasId,
          nama: seedItem?.nama || "Komunitas",
          nama_komunitas: seedItem?.nama || "Komunitas",
          jenis: seedItem?.jenis || "posyandu",
          jenis_komunitas: seedItem?.jenis || "posyandu",
          kecamatan: seedItem?.kecamatan || "Kota Tegal",
          kelurahan: seedItem?.kelurahan || "Semua Kelurahan",
          rt: seedItem?.rt || null,
          rw: seedItem?.rw || null,
          lokasi: seedItem?.lokasi || "Kota Tegal",
          deskripsi: seedItem?.deskripsi || "",
          kontak: seedItem?.kontak || null,
          jadwal: seedItem?.jadwal || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      const retryRes = await supabase
        .from("pesan_grup")
        .insert({
          komunitas_id: dbKomunitasId,
          user_id: user.id,
          pesan: cleanPesan,
        })
        .select(`
          id,
          komunitas_id,
          user_id,
          pesan,
          created_at,
          profiles (
            id,
            nama_lengkap,
            avatar_url,
            is_super_admin
          )
        `)
        .single();

      inserted = retryRes.data;
      insertErr = retryRes.error;
    }

    if (insertErr) {
      const isTableMissing =
        insertErr.message?.includes("does not exist") ||
        insertErr.code === "42P01";
      return {
        success: false,
        message: isTableMissing
          ? "Tabel database 'pesan_grup' belum dibuat di Supabase. Silakan jalankan skrip SQL migration di Supabase SQL Editor."
          : "Gagal mengirim pesan grup: " + insertErr.message,
      };
    }

    revalidatePath(`/komunitas/${komunitasId}`);
    revalidatePath(`/komunitas/${dbKomunitasId}`);
    revalidatePath("/kabar");

    return {
      success: true,
      message: "Pesan grup terkirim.",
      data: inserted as any,
    };
  } catch (err: any) {
    console.error("Error sendGroupMessage:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat mengirim pesan ke grup.",
    };
  }
}

/**
 * Server Action: Mengambil ringkasan pesan masuk belum terbaca untuk Global Notification System
 */
/**
 * Mengambil detail pesan grup & profil pengirim untuk notifikasi realtime
 */
export async function getGroupMessageNotificationInfo(
  komunitasId: string,
  senderId: string
): Promise<{
  success: boolean;
  isMember: boolean;
  groupName?: string;
  groupJenis?: string;
  senderName?: string;
  senderAvatar?: string | null;
  senderRole?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, isMember: false };
    }

    const cUuid = toValidUUID(komunitasId);
    const lookupIds = Array.from(new Set([komunitasId, cUuid].filter(Boolean)));

    // Ambil info grup komunitas / kegiatan
    const { data: kom } = await supabase
      .from("komunitas")
      .select("id, nama, jenis, created_by")
      .in("id", lookupIds)
      .maybeSingle();

    if (!kom) {
      return { success: false, isMember: false };
    }

    // Periksa keanggotaan user saat ini di grup
    const isCreator = Boolean(kom.created_by && kom.created_by === user.id);
    let isMember = isCreator;

    if (!isMember) {
      const { data: membership } = await supabase
        .from("anggota_komunitas")
        .select("status")
        .in("komunitas_id", lookupIds)
        .eq("user_id", user.id)
        .eq("status", "approved")
        .maybeSingle();

      isMember = Boolean(membership);
    }

    if (!isMember) {
      // Cek apakah user adalah Super Admin / Admin Pusat
      const { data: prof } = await supabase
        .from("profiles")
        .select("is_super_admin, is_admin_pusat")
        .eq("id", user.id)
        .maybeSingle();
      if (prof?.is_super_admin || prof?.is_admin_pusat) {
        isMember = true;
      }
    }

    // Ambil info profil pengirim & perannya di komunitas
    const [{ data: senderProf }, { data: senderMember }] = await Promise.all([
      supabase
        .from("profiles")
        .select("nama_lengkap, avatar_url")
        .eq("id", senderId)
        .maybeSingle(),
      supabase
        .from("anggota_komunitas")
        .select("peran")
        .in("komunitas_id", lookupIds)
        .eq("user_id", senderId)
        .eq("status", "approved")
        .maybeSingle(),
    ]);

    const senderRole =
      senderMember?.peran ||
      (kom.jenis === "kegiatan" ? "Anggota Kegiatan" : "Warga Komunitas");

    return {
      success: true,
      isMember,
      groupName: kom.nama,
      groupJenis: kom.jenis,
      senderName: senderProf?.nama_lengkap || "Warga Jarimas",
      senderAvatar: senderProf?.avatar_url || null,
      senderRole,
    };
  } catch (err: any) {
    console.error("Error getGroupMessageNotificationInfo:", err);
    return { success: false, isMember: false };
  }
}

export async function getUnreadMessagesSummary(
  lastReadGroupMap?: Record<string, string>
): Promise<{
  success: boolean;
  totalUnread: number;
  totalUnreadDirect: number;
  totalUnreadGroup: number;
  groupUnreadCounts: Record<string, number>;
  memberGroupIds?: string[];
  currentUserId?: string | null;
  unreadList: IncomingMessageNotificationItem[];
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: true,
        totalUnread: 0,
        totalUnreadDirect: 0,
        totalUnreadGroup: 0,
        groupUnreadCounts: {},
        currentUserId: null,
        unreadList: [],
      };
    }

    const currentUserId = user.id;

    // 1. Ambil pesan pribadi yang belum dibaca (is_read = false) untuk user saat ini
    const { data: unreadRows, error } = await supabase
      .from("pesan_pribadi")
      .select("id, sender_id, receiver_id, pesan, created_at, is_read")
      .eq("receiver_id", currentUserId)
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(30);

    const directUnreadCount = unreadRows?.length || 0;
    const senderIds = Array.from(new Set((unreadRows || []).map((r) => r.sender_id)));

    // Fetch sender profiles
    const { data: profiles } = senderIds.length > 0
      ? await supabase
          .from("profiles")
          .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin")
          .in("id", senderIds)
      : { data: [] };

    const profileMap: Record<string, any> = {};
    if (profiles) {
      profiles.forEach((p) => {
        profileMap[p.id] = p;
      });
    }

    // Pastikan Bot Jarimas
    if (senderIds.includes(JARIMAS_BOT_ID) && !profileMap[JARIMAS_BOT_ID]) {
      profileMap[JARIMAS_BOT_ID] = {
        id: JARIMAS_BOT_ID,
        nama_lengkap: JARIMAS_BOT_NAME,
        email: "official@jarimas.id",
        is_super_admin: false,
        avatar_url: null,
      };
    }

    // Fetch affiliations for senders
    const { data: affiliations } = senderIds.length > 0
      ? await supabase
          .from("anggota_komunitas")
          .select(`
            user_id,
            peran,
            komunitas (
              id,
              nama,
              jenis
            )
          `)
          .in("user_id", senderIds)
          .eq("status", "approved")
      : { data: [] };

    const affMap: Record<string, string> = {};
    if (affiliations) {
      affiliations.forEach((a: any) => {
        if (a.user_id && a.komunitas?.nama && !affMap[a.user_id]) {
          affMap[a.user_id] = `${a.peran || "Anggota"} ${a.komunitas.nama}`;
        }
      });
    }

    const directUnreadList: IncomingMessageNotificationItem[] = (unreadRows || []).map((row) => {
      const isBot = row.sender_id === JARIMAS_BOT_ID;
      const prof = profileMap[row.sender_id];
      const senderName = isBot
        ? JARIMAS_BOT_NAME
        : (prof?.nama_lengkap || "Warga Jarimas");
      const senderRole = isBot
        ? "Layanan Komunitas Warga"
        : (affMap[row.sender_id] || "Warga");

      return {
        id: row.id,
        senderId: row.sender_id,
        senderName,
        senderAvatar: prof?.avatar_url || null,
        senderRole,
        senderCommunity: isBot ? "Pusat Bantuan & Notifikasi Warga" : affMap[row.sender_id],
        pesan: row.pesan,
        createdAt: row.created_at,
        isGroup: false,
        partnerUser: {
          id: row.sender_id,
          nama_lengkap: senderName,
          email: prof?.email || null,
          nomor_hp: prof?.nomor_hp || null,
          avatar_url: prof?.avatar_url || null,
          is_super_admin: false,
          created_at: row.created_at,
          friendship_status: isBot ? "accepted" : "none",
        },
      };
    });

    // 2. Ambil grup/komunitas yang diikuti oleh user saat ini
    const { data: myMemberships } = await supabase
      .from("anggota_komunitas")
      .select("komunitas_id, created_at")
      .eq("user_id", currentUserId)
      .eq("status", "approved");

    const { data: myCreatedKom } = await supabase
      .from("komunitas")
      .select("id, created_at")
      .eq("created_by", currentUserId);

    const memberJoinMap: Record<string, string> = {};
    const relevantGroupIdsSet = new Set<string>();

    (myMemberships || []).forEach((m: any) => {
      if (m.komunitas_id) {
        relevantGroupIdsSet.add(m.komunitas_id);
        const u = toValidUUID(m.komunitas_id);
        if (u) relevantGroupIdsSet.add(u);
        if (m.created_at) {
          memberJoinMap[m.komunitas_id] = m.created_at;
          if (u) memberJoinMap[u] = m.created_at;
        }
      }
    });

    (myCreatedKom || []).forEach((k: any) => {
      if (k.id) {
        relevantGroupIdsSet.add(k.id);
        const u = toValidUUID(k.id);
        if (u) relevantGroupIdsSet.add(u);
        if (k.created_at) {
          memberJoinMap[k.id] = k.created_at;
          if (u) memberJoinMap[u] = k.created_at;
        }
      }
    });

    const relevantGroupIds = Array.from(relevantGroupIdsSet);

    const groupUnreadCounts: Record<string, number> = {};
    const groupUnreadList: IncomingMessageNotificationItem[] = [];

    if (relevantGroupIds.length > 0) {
      const { data: groupMsgs } = await supabase
        .from("pesan_grup")
        .select(`
          id,
          komunitas_id,
          user_id,
          pesan,
          created_at,
          profiles (
            id,
            nama_lengkap,
            avatar_url
          ),
          komunitas (
            id,
            nama,
            jenis
          )
        `)
        .in("komunitas_id", relevantGroupIds)
        .neq("user_id", currentUserId)
        .order("created_at", { ascending: false })
        .limit(100);

      if (groupMsgs) {
        groupMsgs.forEach((gm: any) => {
          const komId = gm.komunitas_id;
          const validKomId = toValidUUID(komId);
          const lastRead =
            lastReadGroupMap?.[komId] ||
            (validKomId ? lastReadGroupMap?.[validKomId] : undefined);

          let isUnread = false;
          if (lastRead) {
            isUnread = new Date(gm.created_at).getTime() > new Date(lastRead).getTime();
          } else {
            // Jika belum ada riwayat baca di browser ini:
            // Pesan dianggap unread jika dikirim setelah pengguna bergabung,
            // atau dalam jendela aktif (7 hari terakhir).
            const joinTimeStr = memberJoinMap[komId] || (validKomId ? memberJoinMap[validKomId] : undefined);
            const joinTime = joinTimeStr ? new Date(joinTimeStr).getTime() : 0;
            const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
            const baselineTime = Math.max(joinTime, sevenDaysAgo);
            isUnread = new Date(gm.created_at).getTime() > baselineTime;
          }

          if (isUnread) {
            groupUnreadCounts[komId] = (groupUnreadCounts[komId] || 0) + 1;
            if (validKomId && validKomId !== komId) {
              groupUnreadCounts[validKomId] = (groupUnreadCounts[validKomId] || 0) + 1;
            }
            groupUnreadList.push({
              id: gm.id,
              senderId: gm.user_id,
              senderName: gm.profiles?.nama_lengkap || "Warga",
              senderAvatar: gm.profiles?.avatar_url || null,
              senderRole: "Anggota Grup",
              senderCommunity: gm.komunitas?.nama || "Grup Komunitas",
              pesan: gm.pesan,
              createdAt: gm.created_at,
              isGroup: true,
              groupId: komId,
              groupName: gm.komunitas?.nama || "Grup",
              groupType: gm.komunitas?.jenis || "kegiatan",
            });
          }
        });
      }
    }

    const totalUnreadGroup = groupUnreadList.length;
    const totalUnread = directUnreadCount + totalUnreadGroup;

    const unreadList = [...directUnreadList, ...groupUnreadList].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return {
      success: true,
      totalUnread,
      totalUnreadDirect: directUnreadCount,
      totalUnreadGroup,
      groupUnreadCounts,
      memberGroupIds: relevantGroupIds,
      currentUserId,
      unreadList,
    };
  } catch (err: any) {
    console.error("Error getUnreadMessagesSummary:", err);
    return {
      success: false,
      totalUnread: 0,
      totalUnreadDirect: 0,
      totalUnreadGroup: 0,
      groupUnreadCounts: {},
      unreadList: [],
    };
  }
}

/**
 * Server Action: Mengambil profil lengkap user target untuk instant open chat modal
 */
export async function getUserProfileForChat(targetUserId: string): Promise<{
  success: boolean;
  user: RegisteredUserItem | null;
}> {
  try {
    const supabase = await createClient();

    if (targetUserId === JARIMAS_BOT_ID) {
      await ensureJarimasBotProfile(supabase);
      return {
        success: true,
        user: {
          id: JARIMAS_BOT_ID,
          nama_lengkap: JARIMAS_BOT_NAME,
          email: "official@jarimas.id",
          nomor_hp: null,
          avatar_url: null,
          is_super_admin: false,
          created_at: new Date().toISOString(),
          komunitas_list: [
            {
              id: "jarimas-official",
              nama: "Pusat Layanan & Bantuan Jarimas",
              jenis: "warga_kita",
              peran: "Layanan Komunitas Warga",
            },
          ],
          friendship_status: "accepted",
        },
      };
    }

    const { data: prof, error } = await supabase
      .from("profiles")
      .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin, is_admin_pusat, created_at")
      .eq("id", targetUserId)
      .maybeSingle();

    if (error || !prof) {
      return { success: false, user: null };
    }

    // Ambil komunitas
    const { data: affiliations } = await supabase
      .from("anggota_komunitas")
      .select(`
        peran,
        komunitas (
          id,
          nama,
          jenis,
          kecamatan,
          kelurahan,
          rw,
          rt
        )
      `)
      .eq("user_id", targetUserId)
      .eq("status", "approved");

    const komunitasList: UserKomunitasAffiliation[] = (affiliations || [])
      .filter((a: any) => a.komunitas)
      .map((a: any) => ({
        id: a.komunitas.id,
        nama: a.komunitas.nama || "Komunitas",
        jenis: a.komunitas.jenis || "warga_kita",
        peran: a.peran || "Anggota",
        kecamatan: a.komunitas.kecamatan,
        kelurahan: a.komunitas.kelurahan,
        rw: a.komunitas.rw,
        rt: a.komunitas.rt,
      }));

    return {
      success: true,
      user: {
        id: prof.id,
        nama_lengkap: prof.nama_lengkap || "Warga",
        email: prof.email,
        nomor_hp: prof.nomor_hp,
        avatar_url: prof.avatar_url,
        is_super_admin: checkIsSuperAdmin(prof),
        is_admin_pusat: isAdminPusat(prof),
        created_at: prof.created_at || new Date().toISOString(),
        komunitas_list: komunitasList,
        friendship_status: "accepted",
      },
    };
  } catch (err: any) {
    console.error("Error getUserProfileForChat:", err);
    return { success: false, user: null };
  }
}

/**
 * Server Action: Menandai seluruh pesan dari pengirim tertentu sebagai terbaca
 */
export async function markConversationAsRead(senderId: string): Promise<{
  success: boolean;
  message?: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, message: "Belum login." };
    }

    const { error } = await supabase
      .from("pesan_pribadi")
      .update({ is_read: true })
      .eq("sender_id", senderId)
      .eq("receiver_id", user.id)
      .eq("is_read", false);

    if (error) {
      return { success: false, message: error.message };
    }

    revalidatePath("/kabar");
    revalidatePath("/");
    return { success: true };
  } catch (err: any) {
    console.error("Error markConversationAsRead:", err);
    return { success: false, message: err?.message };
  }
}

/**
 * Server Action: Menandai seluruh percakapan (pribadi dan grup) sebagai sudah dibaca / dibersihkan
 */
export async function markAllMessagesAsReadAction(): Promise<{
  success: boolean;
  message?: string;
  clearedGroupIds: string[];
  readTimestamp: string;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        message: "Belum login.",
        clearedGroupIds: [],
        readTimestamp: new Date().toISOString(),
      };
    }

    const currentUserId = user.id;
    const nowIso = new Date().toISOString();

    // 1. Tandai semua pesan pribadi yang ditujukan ke user ini menjadi is_read = true
    await supabase
      .from("pesan_pribadi")
      .update({ is_read: true })
      .eq("receiver_id", currentUserId)
      .eq("is_read", false);

    // 2. Ambil seluruh komunitas/grup yang relevan bagi user saat ini
    const [{ data: memberships }, { data: createdKom }] = await Promise.all([
      supabase
        .from("anggota_komunitas")
        .select("komunitas_id")
        .eq("user_id", currentUserId)
        .eq("status", "approved"),
      supabase
        .from("komunitas")
        .select("id")
        .eq("created_by", currentUserId),
    ]);

    const groupIds = Array.from(
      new Set(
        [
          ...(memberships || []).map((m: any) => m.komunitas_id),
          ...(createdKom || []).map((k: any) => k.id),
        ].filter(Boolean)
      )
    );

    revalidatePath("/kabar");
    revalidatePath("/");

    return {
      success: true,
      message: "Seluruh notifikasi percakapan berhasil dibersihkan.",
      clearedGroupIds: groupIds,
      readTimestamp: nowIso,
    };
  } catch (err: any) {
    console.error("Error markAllMessagesAsReadAction:", err);
    return {
      success: false,
      message: err?.message || "Gagal membersihkan notifikasi.",
      clearedGroupIds: [],
      readTimestamp: new Date().toISOString(),
    };
  }
}

// In-Memory Cache untuk Rekapitulasi Partisipasi Warga
let cachedRekapWargaKomunitas: {
  timestamp: number;
  data: import("@/types/database").RekapitulasiWargaKomunitasResult;
} | null = null;
const REKAP_WARGA_CACHE_TTL_MS = 60 * 1000; // 60 detik

export async function invalidateRekapitulasiWargaKomunitasCache(): Promise<void> {
  cachedRekapWargaKomunitas = null;
}

/**
 * Server Action: Mengambil ringkasan rekapitulasi partisipasi warga:
 * 1. Jumlah warga yang telah registrasi di Jarimas-ID
 * 2. Jumlah warga yang telah tergabung dalam Komunitas Posyandu
 * 3. Jumlah warga yang telah tergabung dalam Komunitas PAUD (Satuan PAUD)
 */
export async function getRekapitulasiWargaKomunitas(): Promise<
  import("@/types/database").RekapitulasiWargaKomunitasResult
> {
  try {
    if (
      cachedRekapWargaKomunitas &&
      Date.now() - cachedRekapWargaKomunitas.timestamp < REKAP_WARGA_CACHE_TTL_MS
    ) {
      return cachedRekapWargaKomunitas.data;
    }

    const supabase = await createClient();

    // 1 & 2. Ambil total pengguna dan data keanggotaan komunitas secara paralel
    const [{ count: userCount, error: userErr }, { data: memberships, error: memErr }] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .neq("id", JARIMAS_BOT_ID),
        supabase
          .from("anggota_komunitas")
          .select(`
            user_id,
            komunitas_id,
            status,
            komunitas (
              id,
              jenis
            )
          `)
          .eq("status", "approved"),
      ]);

    if (userErr) {
      console.warn("Gagal menghitung profiles registrasi:", userErr.message);
    }
    if (memErr) {
      console.warn("Gagal mengambil keanggotaan komunitas:", memErr.message);
    }

    const posyanduUserSet = new Set<string>();
    const paudUserSet = new Set<string>();
    const pkbmSkbUserSet = new Set<string>();
    const wargaKitaUserSet = new Set<string>();
    const posyanduIdSet = new Set<string>();
    const paudIdSet = new Set<string>();
    const pkbmSkbIdSet = new Set<string>();
    const wargaKitaIdSet = new Set<string>();

    if (memberships) {
      memberships.forEach((m: any) => {
        if (!m.user_id || !m.komunitas) return;
        const jenis = m.komunitas.jenis;
        if (jenis === "posyandu") {
          posyanduUserSet.add(m.user_id);
          if (m.komunitas.id) posyanduIdSet.add(m.komunitas.id);
        } else if (jenis === "satuan_paud") {
          paudUserSet.add(m.user_id);
          if (m.komunitas.id) paudIdSet.add(m.komunitas.id);
        } else if (jenis === "pkbm_skb") {
          pkbmSkbUserSet.add(m.user_id);
          if (m.komunitas.id) pkbmSkbIdSet.add(m.komunitas.id);
        } else {
          // Komunitas Warga Kita / RT
          wargaKitaUserSet.add(m.user_id);
          if (m.komunitas.id) wargaKitaIdSet.add(m.komunitas.id);
        }
      });
    }

    const result: import("@/types/database").RekapitulasiWargaKomunitasResult = {
      totalRegisteredUsers: userCount || 0,
      totalWargaPosyandu: posyanduUserSet.size,
      totalWargaPaud: paudUserSet.size,
      totalWargaPkbmSkb: pkbmSkbUserSet.size,
      totalWargaRt: wargaKitaUserSet.size,
      totalWargaWargaKita: wargaKitaUserSet.size,
      totalKomunitasPosyandu: posyanduIdSet.size,
      totalKomunitasPaud: paudIdSet.size,
      totalKomunitasPkbmSkb: pkbmSkbIdSet.size,
      totalKomunitasRt: wargaKitaIdSet.size,
      totalKomunitasWargaKita: wargaKitaIdSet.size,
    };

    cachedRekapWargaKomunitas = {
      timestamp: Date.now(),
      data: result,
    };

    return result;
  } catch (err) {
    console.error("Error getRekapitulasiWargaKomunitas:", err);
    return {
      totalRegisteredUsers: 0,
      totalWargaPosyandu: 0,
      totalWargaPaud: 0,
      totalWargaPkbmSkb: 0,
      totalWargaRt: 0,
      totalWargaWargaKita: 0,
      totalKomunitasPosyandu: 0,
      totalKomunitasPaud: 0,
      totalKomunitasPkbmSkb: 0,
      totalKomunitasRt: 0,
      totalKomunitasWargaKita: 0,
    };
  }
}

async function queryAdminPusatProfile(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<RegisteredUserItem | null> {
  // 1. Cari profil yang memiliki is_admin_pusat = true atau email jarimas.id@gmail.com
  const { data: adminPusat } = await supabase
    .from("profiles")
    .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin, is_admin_pusat")
    .or("is_admin_pusat.eq.true,email.eq.jarimas.id@gmail.com")
    .limit(1)
    .maybeSingle();

  if (adminPusat) {
    return {
      id: adminPusat.id,
      nama_lengkap: adminPusat.nama_lengkap || "Admin Pusat Jarimas Indonesia",
      email: adminPusat.email,
      nomor_hp: adminPusat.nomor_hp,
      avatar_url: adminPusat.avatar_url,
      is_super_admin: Boolean(adminPusat.is_super_admin),
      is_admin_pusat: true,
      created_at: new Date().toISOString(),
      komunitas_list: [
        { id: "pusat", nama: "Admin Pusat Jarimas Indonesia", jenis: "warga_kita", peran: "Admin Pusat" },
      ],
    };
  }

  // 2. Fallback ke Super Admin jika akun admin pusat belum diset
  const { data: superAdmin } = await supabase
    .from("profiles")
    .select("id, nama_lengkap, email, nomor_hp, avatar_url, is_super_admin")
    .eq("is_super_admin", true)
    .limit(1)
    .maybeSingle();

  if (superAdmin) {
    return {
      id: superAdmin.id,
      nama_lengkap: superAdmin.nama_lengkap || "Admin Pusat Jarimas Indonesia",
      email: superAdmin.email,
      nomor_hp: superAdmin.nomor_hp,
      avatar_url: superAdmin.avatar_url,
      is_super_admin: true,
      is_admin_pusat: true,
      created_at: new Date().toISOString(),
      komunitas_list: [
        { id: "pusat", nama: "Admin Pusat Jarimas Indonesia", jenis: "warga_kita", peran: "Admin Pusat" },
      ],
    };
  }

  return null;
}

/**
 * Server Action: Mengambil profil Admin Pusat untuk fitur "Tanya Admin"
 */
export async function getAdminPusatProfile(): Promise<RegisteredUserItem | null> {
  try {
    const supabase = await createClient();
    return await queryAdminPusatProfile(supabase);
  } catch (err) {
    console.error("Error getAdminPusatProfile:", err);
    return null;
  }
}

/**
 * Server Action: Memverifikasi sesi aktif dari cookie server sekaligus mengambil profil Admin Pusat.
 * Dipakai oleh TanyaAdminButton agar status login selalu konsisten dengan sesi server (header).
 */
export async function getTanyaAdminSessionContext(): Promise<{
  currentUserId: string | null;
  adminProfile: RegisteredUserItem | null;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { currentUserId: null, adminProfile: null };
    }

    const adminProfile = await queryAdminPusatProfile(supabase);
    return {
      currentUserId: user.id,
      adminProfile,
    };
  } catch (err) {
    console.error("Error getTanyaAdminSessionContext:", err);
    return { currentUserId: null, adminProfile: null };
  }
}
