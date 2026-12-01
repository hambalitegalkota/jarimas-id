"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient, createAdminClient } from "@/utils/supabase/server";
import {
  RegisterSchema,
  LoginSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema,
} from "@/lib/zod-schemas";
import { sendJarimasWelcomeGreeting } from "@/app/actions/pertemanan";
import { findPrimaryProfileByEmail } from "@/lib/profile-identity";
import { isSuperAdmin as checkIsSuperAdmin, normalizeEmail, toValidUUID } from "@/lib/utils";
import type { AuthActionState } from "@/types/database";

const NETWORK_ERROR_MESSAGE =
  "Gagal terhubung ke server Supabase. Pastikan file .env.local sudah diisi dengan benar dan server Next.js telah di-restart.";

/**
 * Server Action: Registrasi Pengguna Baru
 */
export async function registerUser(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  try {
    const rawData = {
      namaLengkap: formData.get("namaLengkap"),
      email: formData.get("email"),
      password: formData.get("password"),
    };

    // Validasi data dengan Zod
    const validationResult = RegisterSchema.safeParse(rawData);
    if (!validationResult.success) {
      const formattedErrors: Record<string, string[]> = {};
      for (const issue of validationResult.error.issues) {
        const field = issue.path[0] as string;
        if (!formattedErrors[field]) {
          formattedErrors[field] = [];
        }
        formattedErrors[field].push(issue.message);
      }
      return {
        success: false,
        message: "Mohon periksa kembali formulir pendaftaran Anda.",
        errors: formattedErrors,
      };
    }

    const { namaLengkap, email, password } = validationResult.data;
    const normalizedEmail = normalizeEmail(email);

    let supabase;
    try {
      supabase = await createClient();
    } catch (clientErr: any) {
      return {
        success: false,
        message: NETWORK_ERROR_MESSAGE,
      };
    }

    const adminClient = createAdminClient() || supabase;

    // Cegah pendaftaran ulang dengan alamat email yang sama di public.profiles
    try {
      const { profile: existingProfileByEmail } = await findPrimaryProfileByEmail(
        adminClient,
        normalizedEmail,
        "id, email, nama_lengkap, username"
      );
      if (existingProfileByEmail) {
        return {
          success: false,
          message:
            "Email ini sudah terdaftar pada akun lain. Silakan masuk melalui halaman Login atau gunakan fitur Lupa Kata Sandi.",
        };
      }
    } catch (precheckErr) {
      console.warn("Pre-check duplikasi email registrasi note:", precheckErr);
    }

    // Panggil Supabase Auth SignUp di dalam try-catch
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: {
          nama_lengkap: namaLengkap,
        },
      },
    });

    if (authError) {
      let errorMessage = "Terjadi kesalahan saat mendaftar. Silakan coba lagi.";
      const errorMsg = authError.message || "";

      if (
        errorMsg.includes("fetch failed") ||
        errorMsg.includes("ENOTFOUND") ||
        errorMsg.includes("ECONNREFUSED") ||
        errorMsg.includes("Failed to fetch") ||
        errorMsg.includes("TypeError") ||
        errorMsg.includes("network")
      ) {
        errorMessage = NETWORK_ERROR_MESSAGE;
      } else if (
        errorMsg.includes("User already registered") ||
        authError.status === 422 ||
        (authError as any).code === "user_already_exists"
      ) {
        errorMessage =
          "Email ini sudah terdaftar. Silakan gunakan email lain atau masuk.";
      } else if (errorMsg.includes("Password")) {
        errorMessage = "Format kata sandi tidak memenuhi kriteria keamanan.";
      } else if (
        errorMsg.toLowerCase().includes("rate limit") ||
        authError.status === 429
      ) {
        errorMessage =
          "Batas pengiriman email verifikasi Supabase telah tercapai (maksimal 3-4 email per jam pada layanan bawaan). Silakan tunggu beberapa saat, atau nonaktifkan 'Confirm email' di Dashboard Supabase agar pendaftaran langsung aktif.";
      } else {
        errorMessage = errorMsg;
      }

      return {
        success: false,
        message: errorMessage,
      };
    }

    // Jika user berhasil dibuat, sinkronkan profil pengguna menggunakan adminClient
    if (authData.user) {
      try {
        const isSuper = checkIsSuperAdmin({
          email: normalizedEmail,
          nama_lengkap: namaLengkap,
          id: authData.user.id,
        });
        const { data: existingOwnProfile } = await adminClient
          .from("profiles")
          .select("id, nama_lengkap")
          .eq("id", authData.user.id)
          .maybeSingle();

        await adminClient.from("profiles").upsert(
          {
            id: authData.user.id,
            nama_lengkap: existingOwnProfile?.nama_lengkap || namaLengkap,
            email: normalizedEmail,
            is_super_admin: isSuper,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

        // Setiap pengguna yang mendaftar dan belum bergabung ke komunitas manapun ditetapkan statusnya sebagai Pengunjung di Komunitas Warga Kota Tegal
        const kotaTegalId = toValidUUID("kom-warga-kota-tegal");
        await adminClient.from("anggota_komunitas").upsert(
          {
            user_id: authData.user.id,
            komunitas_id: kotaTegalId,
            peran: "Pengunjung",
            status: "approved",
            peran_diajukan: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,komunitas_id" }
        );
      } catch (profileErr) {
        console.warn("Gagal menyinkronkan profil pengguna:", profileErr);
      }
    }

    const isAutoConfirmed = Boolean(authData.session || authData.user?.email_confirmed_at);
    return {
      success: true,
      message: isAutoConfirmed
        ? "Pendaftaran berhasil! Akun Anda telah aktif dan siap digunakan. Silakan masuk."
        : "Pendaftaran berhasil! Akun Anda telah dibuat. Silakan masuk ke halaman login.",
    };
  } catch (err: any) {
    console.error("Error pada registerUser:", err);
    const errMessage = err?.message || "";

    if (
      errMessage.includes("Supabase Environment Variables tidak ditemukan") ||
      errMessage.includes("fetch failed") ||
      errMessage.includes("ENOTFOUND") ||
      errMessage.includes("ECONNREFUSED") ||
      errMessage.includes("Failed to fetch") ||
      errMessage.includes("TypeError")
    ) {
      return {
        success: false,
        message: NETWORK_ERROR_MESSAGE,
      };
    }

    return {
      success: false,
      message:
        errMessage || "Terjadi kesalahan pada sistem saat registrasi.",
    };
  }
}

/**
 * Server Action: Login Pengguna
 */
export async function loginUser(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  try {
    const rawData = {
      email: formData.get("email"),
      password: formData.get("password"),
    };

    // Validasi data dengan Zod
    const validationResult = LoginSchema.safeParse(rawData);
    if (!validationResult.success) {
      const formattedErrors: Record<string, string[]> = {};
      for (const issue of validationResult.error.issues) {
        const field = issue.path[0] as string;
        if (!formattedErrors[field]) {
          formattedErrors[field] = [];
        }
        formattedErrors[field].push(issue.message);
      }
      return {
        success: false,
        message: "Email atau kata sandi tidak boleh kosong.",
        errors: formattedErrors,
      };
    }

    const { email, password } = validationResult.data;
    const normalizedEmail = normalizeEmail(email);

    let supabase;
    try {
      supabase = await createClient();
    } catch (clientErr: any) {
      return {
        success: false,
        message: NETWORK_ERROR_MESSAGE,
      };
    }

    let authUserId: string | null = null;
    let authUserEmail = normalizedEmail;
    let authUserName = "";
    const isGmailUser = normalizedEmail.endsWith("@gmail.com");

    const adminClient = createAdminClient() || supabase;

    // Coba login dengan password jika password diisi
    if (password && password.trim().length > 0) {
      const { data: authData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        });

      if (!signInError && authData?.user) {
        authUserId = authData.user.id;
        authUserEmail = normalizeEmail(authData.user.email || normalizedEmail);
        authUserName = authData.user.user_metadata?.nama_lengkap || "";
      } else {
        // Jika password salah / invalid, tetapi pengguna adalah akun Gmail atau sudah ada di profiles,
        // alihkan secara otomatis ke Direct Passwordless Login agar user tidak tertahan password lama
        const { profile: profCheck } = await findPrimaryProfileByEmail(
          adminClient,
          normalizedEmail,
          "id, nama_lengkap, email, username, avatar_url, created_at"
        );

        if (!isGmailUser && !profCheck) {
          let errorMessage = "Email atau kata sandi yang Anda masukkan salah.";
          const errorMsg = signInError?.message || "";

          if (
            errorMsg.includes("fetch failed") ||
            errorMsg.includes("ENOTFOUND") ||
            errorMsg.includes("ECONNREFUSED") ||
            errorMsg.includes("Failed to fetch") ||
            errorMsg.includes("TypeError")
          ) {
            errorMessage = NETWORK_ERROR_MESSAGE;
          } else if (errorMsg.includes("Email not confirmed")) {
            errorMessage =
              "Email Anda belum dikonfirmasi. Silakan periksa kotak masuk email Anda.";
          }

          return {
            success: false,
            message: errorMessage,
          };
        }
      }
    }

    // Jika belum login (karena password tidak diisi atau password lama tidak cocok tapi email terdaftar/Gmail)
    if (!authUserId) {
      // 1. Cek apakah pengguna sudah memiliki data di public.profiles (aman terhadap wildcard _ & duplikasi lama)
      const { profile: existingProfile } = await findPrimaryProfileByEmail(
        adminClient,
        normalizedEmail,
        "id, nama_lengkap, email, username, avatar_url, is_super_admin, is_admin_pusat, created_at"
      );

      // Jika bukan Gmail dan belum pernah terdaftar di profiles, minta masukkan password
      if (!isGmailUser && !existingProfile) {
        return {
          success: false,
          message:
            "Email belum terdaftar. Silakan daftar terlebih dahulu atau masukkan kata sandi yang benar.",
        };
      }

      const displayName =
        existingProfile?.nama_lengkap ||
        normalizedEmail.split("@")[0].replace(/[._-]/g, " ");

      // 2. Coba generate link login terlebih dahulu
      let linkRes = await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email: normalizedEmail,
      });

      // 3. Jika belum terdaftar di auth.users, buat akun auth dengan ID yang konsisten
      //    Hindari membuat akun auth baru tanpa ID jika createUser gagal karena sudah ada/konflik
      if (linkRes.error || !linkRes.data?.properties?.hashed_token) {
        try {
          const createPayload: any = {
            email: normalizedEmail,
            email_confirm: true,
            user_metadata: {
              nama_lengkap: displayName,
            },
          };

          if (existingProfile?.id) {
            createPayload.id = existingProfile.id;
          }

          const { error: createAuthErr } =
            await adminClient.auth.admin.createUser(createPayload);

          if (createAuthErr) {
            console.warn("Auto-create auth user note:", createAuthErr.message);
          }
        } catch (createErr: any) {
          console.warn("Auto-create auth user note:", createErr);
        }

        // Generate ulang magic link token
        linkRes = await adminClient.auth.admin.generateLink({
          type: "magiclink",
          email: normalizedEmail,
        });
      }

      if (!linkRes.data?.properties?.hashed_token) {
        const errDetail = linkRes.error?.message || "Token tidak dapat dibuat";
        console.error("Gagal generate magic link token:", linkRes.error);
        return {
          success: false,
          message: `Gagal membuat sesi login instan: ${errDetail}. Silakan coba lagi.`,
        };
      }

      // 4. Verifikasi OTP langsung di server Next.js untuk membuat sesi cookie di browser
      let verifyRes = await supabase.auth.verifyOtp({
        token_hash: linkRes.data.properties.hashed_token,
        type: "magiclink",
      });

      if ((verifyRes.error || !verifyRes.data?.user) && linkRes.data?.properties?.email_otp) {
        const fallbackRes = await supabase.auth.verifyOtp({
          email: email.toLowerCase(),
          token: linkRes.data.properties.email_otp,
          type: "magiclink",
        });
        if (!fallbackRes.error && fallbackRes.data?.user) {
          verifyRes = fallbackRes;
        }
      }

      const verifyData = verifyRes.data;
      const verifyErr = verifyRes.error;

      if (verifyErr || !verifyData?.user) {
        console.error("Gagal verifikasi OTP login instan:", verifyErr);
        return {
          success: false,
          message: "Gagal mengaktifkan sesi login. Silakan coba lagi.",
        };
      }

      authUserId = verifyData.user.id;
      authUserEmail = normalizeEmail(verifyData.user.email || normalizedEmail);
      authUserName = displayName;

      // Sinkronkan ke public.profiles tanpa menimpa nama pengguna yang sudah tersimpan
      try {
        const { data: existingById } = await adminClient
          .from("profiles")
          .select("id, nama_lengkap, is_admin_pusat")
          .eq("id", authUserId)
          .maybeSingle();

        if (existingProfile && existingProfile.id !== authUserId) {
          console.warn(
            `[Audit Profil] Auth ID (${authUserId}) berbeda dengan Profile ID (${existingProfile.id}) untuk email ${normalizedEmail}.`
          );
        }

        const resolvedName =
          existingById?.nama_lengkap ||
          existingProfile?.nama_lengkap ||
          displayName;

        const isSuper = checkIsSuperAdmin({
          email: normalizedEmail,
          nama_lengkap: resolvedName,
          id: authUserId,
        });

        await adminClient.from("profiles").upsert(
          {
            id: authUserId,
            nama_lengkap: resolvedName,
            email: normalizedEmail,
            is_super_admin: isSuper,
            is_admin_pusat:
              existingById?.is_admin_pusat ||
              existingProfile?.is_admin_pusat ||
              normalizedEmail.includes("jarimas.id"),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );
      } catch (profSyncErr) {
        console.warn("Sinkronisasi profil profile non-blocking error:", profSyncErr);
      }
    }

    // Kirim salam pembuka dari akun Jarimas setiap kali pengguna berhasil login
    if (authUserId) {
      try {
        const { data: prof } = await adminClient
          .from("profiles")
          .select("nama_lengkap")
          .eq("id", authUserId)
          .maybeSingle();

        const greetingName = prof?.nama_lengkap || authUserName || "";
        await sendJarimasWelcomeGreeting(authUserId, greetingName);
      } catch (greetErr) {
        console.warn("Gagal mengirim salam pembuka Jarimas saat login:", greetErr);
      }
    }

    // Pengecekan Komunitas & Smart Redirection:
    // Pengguna yang sudah bergabung ke komunitas langsung diarahkan ke komunitasnya tanpa verifikasi apapun!
    let redirectDestination = "/";

    if (authUserId) {
      const isSuper = checkIsSuperAdmin({
        email: authUserEmail,
        nama_lengkap: authUserName,
        id: authUserId,
      });

      if (!isSuper) {
        const { data: memberships } = await adminClient
          .from("anggota_komunitas")
          .select("komunitas_id, status, peran")
          .eq("user_id", authUserId)
          .eq("status", "approved");

        // Cari komunitas spesifik (bukan sekadar pengunjung umum Kota Tegal)
        const specificCommunity = memberships?.find(
          (m: any) =>
            m.komunitas_id !== toValidUUID("kom-warga-kota-tegal") &&
            m.peran?.toLowerCase() !== "pengunjung"
        );

        if (specificCommunity?.komunitas_id) {
          // Langsung buka komunitasnya tanpa verifikasi tambahan!
          redirectDestination = `/komunitas/${specificCommunity.komunitas_id}`;
        } else if (memberships && memberships.length > 0) {
          // Jika ada komunitas terdaftar lainnya
          redirectDestination = `/komunitas/${memberships[0].komunitas_id}`;
        } else {
          // Bagi pengguna yang baru registrasi dan belum bergabung ke komunitasnya,
          // arahkan untuk memilih dan bergabung ke komunitas
          redirectDestination = "/komunitas";
        }
      }
    }

    revalidatePath("/", "layout");
    redirect(redirectDestination);

  } catch (err: any) {
    if (
      err?.message === "NEXT_REDIRECT" ||
      err?.digest?.startsWith("NEXT_REDIRECT")
    ) {
      throw err;
    }

    console.error("Error pada loginUser:", err);
    const errMessage = err?.message || "";

    if (
      errMessage.includes("Supabase Environment Variables tidak ditemukan") ||
      errMessage.includes("fetch failed") ||
      errMessage.includes("ENOTFOUND") ||
      errMessage.includes("ECONNREFUSED") ||
      errMessage.includes("Failed to fetch") ||
      errMessage.includes("TypeError")
    ) {
      return {
        success: false,
        message: NETWORK_ERROR_MESSAGE,
      };
    }

    return {
      success: false,
      message: errMessage || "Terjadi kesalahan saat masuk.",
    };
  }

  return { success: false, message: "" };
}

/**
 * Server Action: Login / Registrasi Instan Menggunakan Google One Tap Credential (JWT)
 */
export async function loginWithGoogleOneTap(
  credential: string
): Promise<AuthActionState> {
  try {
    if (!credential) {
      return { success: false, message: "Kredensial Google tidak ditemukan." };
    }

    const parts = credential.split(".");
    if (parts.length !== 3) {
      return { success: false, message: "Format token Google tidak valid." };
    }

    let payload: any;
    try {
      payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8")
      );
    } catch {
      return { success: false, message: "Gagal memproses token autentikasi Google." };
    }

    const googleEmail = normalizeEmail(payload.email as string);
    const isEmailVerified = Boolean(payload.email_verified);
    const googleName =
      (payload.name as string)?.trim() ||
      googleEmail.split("@")[0].replace(/[._-]/g, " ");
    const googlePicture = (payload.picture as string)?.trim() || null;

    if (!googleEmail || !isEmailVerified) {
      return {
        success: false,
        message: "Email Google tidak terverifikasi atau tidak valid.",
      };
    }

    let supabase;
    try {
      supabase = await createClient();
    } catch {
      return { success: false, message: NETWORK_ERROR_MESSAGE };
    }

    const adminClient = createAdminClient() || supabase;

    // 1. Cek apakah ada profil yang sudah terdaftar untuk email ini
    const { profile: existingProfile } = await findPrimaryProfileByEmail(
      adminClient,
      googleEmail,
      "id, nama_lengkap, email, avatar_url, username, is_super_admin, is_admin_pusat, created_at"
    );

    // 2. Generate Magic Link Token terlebih dahulu
    let linkRes = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: googleEmail,
    });

    // 3. Jika belum terdaftar di auth.users, buat akun auth dengan ID konsisten tanpa fallback ganda tanpa ID
    if (linkRes.error || !linkRes.data?.properties?.hashed_token) {
      try {
        const createPayload: any = {
          email: googleEmail,
          email_confirm: true,
          user_metadata: {
            nama_lengkap: existingProfile?.nama_lengkap || googleName,
            avatar_url: existingProfile?.avatar_url || googlePicture,
          },
        };

        if (existingProfile?.id) {
          createPayload.id = existingProfile.id;
        }

        const { error: createErr } =
          await adminClient.auth.admin.createUser(createPayload);

        if (createErr) {
          console.warn("Google auto-create note:", createErr.message);
        }
      } catch (cErr) {
        console.warn("Google auto-create note:", cErr);
      }

      linkRes = await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email: googleEmail,
      });
    }

    if (!linkRes.data?.properties?.hashed_token) {
      return {
        success: false,
        message: "Gagal membuat sesi login instan Google.",
      };
    }

    // 4. Verifikasi OTP langsung di server Next.js untuk membuat sesi cookie di browser
    let verifyRes = await supabase.auth.verifyOtp({
      token_hash: linkRes.data.properties.hashed_token,
      type: "magiclink",
    });

    if ((verifyRes.error || !verifyRes.data?.user) && linkRes.data?.properties?.email_otp) {
      const fallbackRes = await supabase.auth.verifyOtp({
        email: googleEmail,
        token: linkRes.data.properties.email_otp,
        type: "magiclink",
      });
      if (!fallbackRes.error && fallbackRes.data?.user) {
        verifyRes = fallbackRes;
      }
    }

    const verifyData = verifyRes.data;
    const verifyErr = verifyRes.error;

    if (verifyErr || !verifyData?.user) {
      return {
        success: false,
        message: "Gagal memverifikasi sesi login Google.",
      };
    }

    const activeUserId = verifyData.user.id;
    let resolvedGreetingName = googleName;

    // 5. Sinkronkan profil pengguna di public.profiles tanpa menimpa nama/username existing
    try {
      const { data: existingById } = await adminClient
        .from("profiles")
        .select("id, nama_lengkap, avatar_url, is_admin_pusat")
        .eq("id", activeUserId)
        .maybeSingle();

      if (existingProfile && existingProfile.id !== activeUserId) {
        console.warn(
          `[Audit Profil] Google One Tap Auth ID (${activeUserId}) berbeda dengan Profile ID (${existingProfile.id}) untuk email ${googleEmail}.`
        );
      }

      resolvedGreetingName =
        existingById?.nama_lengkap || existingProfile?.nama_lengkap || googleName;

      const isSuper = checkIsSuperAdmin({
        email: googleEmail,
        nama_lengkap: resolvedGreetingName,
        id: activeUserId,
      });

      await adminClient.from("profiles").upsert(
        {
          id: activeUserId,
          nama_lengkap: resolvedGreetingName,
          email: googleEmail,
          avatar_url:
            existingById?.avatar_url || existingProfile?.avatar_url || googlePicture,
          is_super_admin: isSuper,
          is_admin_pusat:
            existingById?.is_admin_pusat ||
            existingProfile?.is_admin_pusat ||
            googleEmail.includes("jarimas.id"),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );
    } catch (profSyncErr) {
      console.warn("Google profile sync non-blocking note:", profSyncErr);
    }

    // Kirim salam pembuka Jarimas
    try {
      await sendJarimasWelcomeGreeting(activeUserId, resolvedGreetingName);
    } catch {}

    revalidatePath("/", "layout");
    return {
      success: true,
      message: "Berhasil masuk dengan akun Google!",
    };
  } catch (err: any) {
    console.error("Error pada loginWithGoogleOneTap:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat masuk dengan Google.",
    };
  }
}

/**
 * Server Action: Logout Pengguna
 */
export async function logoutUser(): Promise<void> {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.warn("Logout error:", err);
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

/**
 * Server Action: Permintaan Lupa Kata Sandi (Kirim Tautan ke Email)
 */
export async function forgotPasswordUser(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  try {
    const rawData = {
      email: formData.get("email"),
    };

    const validationResult = ForgotPasswordSchema.safeParse(rawData);
    if (!validationResult.success) {
      const formattedErrors: Record<string, string[]> = {};
      for (const issue of validationResult.error.issues) {
        const field = issue.path[0] as string;
        if (!formattedErrors[field]) {
          formattedErrors[field] = [];
        }
        formattedErrors[field].push(issue.message);
      }
      return {
        success: false,
        message: "Format email tidak valid.",
        errors: formattedErrors,
      };
    }

    const { email } = validationResult.data;

    let supabase;
    try {
      supabase = await createClient();
    } catch {
      return {
        success: false,
        message: NETWORK_ERROR_MESSAGE,
      };
    }

    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://jarimas.id").replace(/\/$/, "");
    const redirectTo = `${siteUrl}/auth/callback?next=/reset-password`;

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo,
    });

    if (resetError) {
      console.warn("Gagal mengirim email reset password:", resetError.message);
      return {
        success: false,
        message:
          resetError.message.includes("rate limit")
            ? "Terlalu banyak permintaan reset kata sandi. Mohon tunggu beberapa saat sebelum mencoba lagi."
            : resetError.message || "Gagal mengirim tautan atur ulang kata sandi.",
      };
    }

    return {
      success: true,
      message:
        "Tautan untuk mengatur ulang kata sandi telah dikirim ke email Anda. Silakan periksa Kotak Masuk (atau folder Spam) email Anda.",
    };
  } catch (err: any) {
    console.error("Error pada forgotPasswordUser:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat memproses permintaan lupa kata sandi.",
    };
  }
}

/**
 * Server Action: Reset Kata Sandi Baru
 */
export async function resetPasswordUser(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  try {
    const rawData = {
      password: formData.get("password"),
      confirmPassword: formData.get("confirmPassword"),
    };

    const validationResult = ResetPasswordSchema.safeParse(rawData);
    if (!validationResult.success) {
      const formattedErrors: Record<string, string[]> = {};
      for (const issue of validationResult.error.issues) {
        const field = issue.path[0] as string;
        if (!formattedErrors[field]) {
          formattedErrors[field] = [];
        }
        formattedErrors[field].push(issue.message);
      }
      return {
        success: false,
        message: "Periksa kembali kata sandi baru yang dimasukkan.",
        errors: formattedErrors,
      };
    }

    const { password } = validationResult.data;

    let supabase;
    try {
      supabase = await createClient();
    } catch {
      return {
        success: false,
        message: NETWORK_ERROR_MESSAGE,
      };
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      console.warn("Gagal memperbarui kata sandi:", updateError.message);
      return {
        success: false,
        message:
          updateError.message.includes("same_password")
            ? "Kata sandi baru tidak boleh sama dengan kata sandi sebelumnya."
            : updateError.message || "Gagal memperbarui kata sandi.",
      };
    }

    return {
      success: true,
      message: "Kata sandi Anda berhasil diperbarui! Silakan masuk dengan kata sandi baru Anda.",
    };
  } catch (err: any) {
    console.error("Error pada resetPasswordUser:", err);
    return {
      success: false,
      message: err?.message || "Terjadi kesalahan saat mengatur ulang kata sandi.",
    };
  }
}

