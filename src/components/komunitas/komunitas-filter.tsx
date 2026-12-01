"use client";

import { useState, useTransition, useEffect, useRef, useMemo } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  MapPin,
  Filter,
  RotateCcw,
  Search,
  X,
  Loader2,
  Users,
  HeartPulse,
  GraduationCap,
  BookOpen,
  Sparkles,
  ArrowUpDown,
} from "lucide-react";
import {
  DAFTAR_KECAMATAN_TEGAL,
  DAFTAR_RW_TEGAL,
  DAFTAR_RT_TEGAL,
  DAFTAR_BENTUK_PENDIDIKAN,
  getKelurahanByKecamatan,
  getRwListByKelurahan,
  getRtListByKelurahan,
  getJumlahRwByKelurahan,
  getJumlahRtPerRwByKelurahan,
} from "@/lib/constants/tegal-data";
import { cn } from "@/lib/utils";
import { UserMembershipBanner } from "@/components/komunitas/user-membership-banner";
import { KecamatanStatsCards } from "@/components/komunitas/kecamatan-stats-cards";
import type { KecamatanCommunityStat, UserJoinedCommunity } from "@/app/actions/komunitas-kecamatan-stats";

interface KomunitasFilterProps {
  currentTab?: string;
  currentSearch?: string;
  currentKecamatan?: string;
  currentKelurahan?: string;
  currentRw?: string;
  currentRt?: string;
  currentBentuk?: string;
  currentSort?: string;
  kecamatanStats?: KecamatanCommunityStat[];
  userCommunities?: UserJoinedCommunity[];
  isLoggedIn?: boolean;
}

export function KomunitasFilter({
  currentTab,
  currentSearch = "",
  currentKecamatan = "semua",
  currentKelurahan = "semua",
  currentRw = "semua",
  currentRt = "semua",
  currentBentuk = "semua",
  currentSort = "nama_asc",
  kecamatanStats = [],
  userCommunities = [],
  isLoggedIn = false,
}: KomunitasFilterProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [searchValue, setSearchValue] = useState(currentSearch);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  const activeTab = currentTab || searchParams.get("tab") || "warga_kita";
  const isWargaKita = activeTab === "warga_kita";

  // Sync state if URL search param changes from outside (e.g. browser back/forward)
  useEffect(() => {
    setSearchValue(currentSearch);
  }, [currentSearch]);

  const availableKelurahan =
    currentKecamatan && currentKecamatan !== "semua" && currentKecamatan !== "Kota Tegal"
      ? getKelurahanByKecamatan(currentKecamatan)
      : [];

  // Daftar RW dan RT dinamis sesuai kelurahan terpilih (hanya RW & RT bernomor untuk komunitas Warga Kita)
  const availableRwList = useMemo(() => {
    return getRwListByKelurahan(currentKelurahan).filter((rw) => rw !== "Belum Tahu");
  }, [currentKelurahan]);

  const availableRtList = useMemo(() => {
    return getRtListByKelurahan(currentKelurahan, currentRw).filter((rt) => rt !== "Belum Tahu");
  }, [currentKelurahan, currentRw]);

  const updateUrlParams = (updater: (params: URLSearchParams) => void) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("page"); // Reset to page 1 whenever filters or search query change
    updater(params);

    startTransition(() => {
      const qs = params.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  };

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchValue(val);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      updateUrlParams((params) => {
        if (val.trim()) {
          params.set("search", val.trim());
        } else {
          params.delete("search");
        }
      });
    }, 450);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    updateUrlParams((params) => {
      if (searchValue.trim()) {
        params.set("search", searchValue.trim());
      } else {
        params.delete("search");
      }
    });
  };

  const handleClearSearch = () => {
    setSearchValue("");
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    updateUrlParams((params) => {
      params.delete("search");
    });
  };

  const handleKecamatanChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    updateUrlParams((params) => {
      if (val === "semua") {
        params.delete("kecamatan");
        params.delete("kelurahan");
        params.delete("rw");
        params.delete("rt");
      } else {
        params.set("kecamatan", val);
        params.delete("kelurahan");
        params.delete("rw");
        params.delete("rt");
      }
    });
  };

  const handleKecamatanSelect = (val: string) => {
    updateUrlParams((params) => {
      if (val === "semua") {
        params.delete("kecamatan");
        params.delete("kelurahan");
        params.delete("rw");
        params.delete("rt");
      } else {
        params.set("kecamatan", val);
        params.delete("kelurahan");
        params.delete("rw");
        params.delete("rt");
      }
    });
  };

  const handleKelurahanChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    updateUrlParams((params) => {
      if (val === "semua") {
        params.delete("kelurahan");
        params.delete("rw");
        params.delete("rt");
      } else {
        params.set("kelurahan", val);
        const maxRw = getJumlahRwByKelurahan(val);
        const rwNum = parseInt(currentRw, 10);
        if (!isNaN(rwNum) && rwNum > maxRw) {
          params.delete("rw");
          params.delete("rt");
        } else {
          const maxRt = getJumlahRtPerRwByKelurahan(val);
          const rtNum = parseInt(currentRt, 10);
          if (!isNaN(rtNum) && rtNum > maxRt) {
            params.delete("rt");
          }
        }
      }
    });
  };

  const handleBentukChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    updateUrlParams((params) => {
      if (val === "semua") {
        params.delete("bentuk");
      } else {
        params.set("bentuk", val);
      }
    });
  };

  const handleRwChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    updateUrlParams((params) => {
      if (val === "semua") {
        params.delete("rw");
        params.delete("rt");
      } else {
        params.set("rw", val);
        const maxRt = getJumlahRtPerRwByKelurahan(currentKelurahan);
        const rtNum = parseInt(currentRt, 10);
        if (!isNaN(rtNum) && rtNum > maxRt) {
          params.delete("rt");
        }
      }
    });
  };

  const handleRtChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    updateUrlParams((params) => {
      if (val === "semua") {
        params.delete("rt");
      } else {
        params.set("rt", val);
      }
    });
  };

  const activeSort = searchParams.get("sort") || currentSort || "nama_asc";

  const handleSortChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    updateUrlParams((params) => {
      if (val && val !== "nama_asc") {
        params.set("sort", val);
      } else {
        params.delete("sort");
      }
    });
  };

  const handleReset = () => {
    setSearchValue("");
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    updateUrlParams((params) => {
      params.delete("search");
      params.delete("bentuk");
      params.delete("kecamatan");
      params.delete("kelurahan");
      params.delete("rw");
      params.delete("rt");
      params.delete("sort");
    });
  };

  const isPaudTab = activeTab === "satuan_paud";
  const isPkbmTab = activeTab === "pkbm_skb";

  const hasFilter =
    Boolean(currentSearch) ||
    currentKecamatan !== "semua" ||
    currentKelurahan !== "semua" ||
    ((isPaudTab || isPkbmTab) && currentBentuk !== "semua") ||
    (isWargaKita && (currentRw !== "semua" || currentRt !== "semua")) ||
    (activeTab === "posyandu" && activeSort !== "nama_asc");

  const searchPlaceholder = isWargaKita
    ? "Cari nama komunitas wilayah, kelurahan, atau jalan..."
    : activeTab === "posyandu"
    ? "Cari nama Posyandu atau kelurahan..."
    : isPkbmTab
    ? "Cari nama PKBM, SKB, atau kelurahan..."
    : "Cari nama PAUD, KB, TK, SPS, RA, TPA...";

  const welcomeConfig = useMemo(() => {
    switch (activeTab) {
      case "warga_kita":
        return {
          title: "Selamat Datang Di Komunitas Warga Kita",
          tag: "STRUKTUR WILAYAH KOTA TEGAL",
          desc: (
            <>
              Saat ini terdapat <strong className="text-foreground">1 Komunitas Kota Tegal</strong>, <strong className="text-foreground">4 Komunitas Kecamatan</strong>, <strong className="text-foreground">27 Komunitas Kelurahan</strong>, <strong className="text-foreground">167 Komunitas RW</strong> dan <strong className="text-foreground">1.712 Komunitas RT</strong>.
            </>
          ),
          prompt: "Komunitas mana yang akan anda kunjungi, silakan cari di sini atau gunakan filter di bawah ini.",
          icon: Users,
          iconBg: "bg-sky-600 text-white",
          tagColor: "text-sky-600 dark:text-sky-400",
          boxBorder: "border-sky-500/25 bg-sky-500/5",
        };
      case "posyandu":
        return {
          title: "Selamat Datang Di Komunitas Posyandu 6 SPM",
          tag: "ERA BARU POSYANDU 6 SPM • PERMENDAGRI NO. 13 TAHUN 2024",
          desc: (
            <>
              Menghimpun kader posyandu secara berjenjang dari <strong className="text-foreground">Tingkat Kota Tegal</strong>, <strong className="text-foreground">4 Komunitas Kecamatan</strong>, <strong className="text-foreground">27 Komunitas Kelurahan</strong>, hingga <strong className="text-foreground">209 Posyandu</strong> se-Kota Tegal yang mengintegrasikan pemenuhan 6 Bidang Standar Pelayanan Minimal (Pendidikan, Kesehatan, Pekerjaan Umum, Perumahan Rakyat, Trantibum Linmas, dan Sosial).
            </>
          ),
          prompt: "Komunitas Posyandu 6 SPM berjenjang atau Posyandu mana yang akan Anda kunjungi, silakan cari di sini atau gunakan filter di bawah ini.",
          icon: HeartPulse,
          iconBg: "bg-teal-700 text-white",
          tagColor: "text-teal-700 dark:text-teal-400",
          boxBorder: "border-teal-500/25 bg-teal-500/5",
        };
      case "satuan_paud":
        return {
          title: "Selamat Datang Di Komunitas PAUD",
          tag: "STRUKTUR KOMUNITAS PENDIDIK PAUD BERJENJANG KOTA TEGAL",
          desc: (
            <>
              Menghimpun pendidik PAUD secara berjenjang (Kota, Kecamatan, Kelurahan) yang dikelompokkan dalam <strong className="text-foreground">3 Bentuk PAUD (TK, RA, dan PAUD Non Formal)</strong> serta <strong className="text-foreground">Komunitas Terpadu</strong> yang menyatukan 208 Satuan PAUD se-Kota Tegal.
            </>
          ),
          prompt: "Komunitas PAUD berjenjang atau lembaga PAUD mana yang akan anda kunjungi, silakan cari di sini atau gunakan filter di bawah ini.",
          icon: GraduationCap,
          iconBg: "bg-emerald-700 text-white",
          tagColor: "text-emerald-700 dark:text-emerald-400",
          boxBorder: "border-emerald-500/25 bg-emerald-500/5",
        };
      case "pkbm_skb":
        return {
          title: "Selamat Datang Di Komunitas PKBM & SKB",
          tag: "PENDIDIKAN NONFORMAL & KESETARAAN KOTA TEGAL",
          desc: (
            <>
              Saat ini terdapat <strong className="text-foreground">12 PKBM</strong> dan <strong className="text-foreground">1 SKB Negeri Kota Tegal</strong> penyelenggara Pendidikan Kesetaraan (Paket A, B, C) serta penanganan Anak Tidak Sekolah (ATS).
            </>
          ),
          prompt: "Lembaga PKBM atau SKB mana yang akan anda kunjungi, silakan cari di sini atau gunakan filter di bawah ini.",
          icon: BookOpen,
          iconBg: "bg-amber-600 text-white",
          tagColor: "text-amber-600 dark:text-amber-400",
          boxBorder: "border-amber-500/25 bg-amber-500/5",
        };
      default:
        return null;
    }
  }, [activeTab]);

  return (
    <div className="rounded-lg border border-border bg-card p-4 sm:p-5 space-y-4 shadow-sm text-card-foreground">
      {/* 1. Header Sambutan Seragam untuk Seluruh Kategori Komunitas */}
      {welcomeConfig && (
        <div className={cn("rounded-lg border p-3.5 sm:p-4 space-y-2", welcomeConfig.boxBorder)}>
          <div className="flex items-center gap-2.5">
            <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-xs", welcomeConfig.iconBg)}>
              <welcomeConfig.icon className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-foreground">
                {welcomeConfig.title}
              </h2>
              <span className={cn("text-[11px] font-bold uppercase tracking-wider", welcomeConfig.tagColor)}>
                {welcomeConfig.tag}
              </span>
            </div>
          </div>

          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            {welcomeConfig.desc}
          </p>

          <p className="text-xs text-muted-foreground leading-relaxed">
            {welcomeConfig.prompt}
          </p>
        </div>
      )}

      {/* 2. Pemberitahuan Status Keanggotaan Pengguna */}
      <UserMembershipBanner
        currentTab={activeTab}
        isLoggedIn={isLoggedIn}
        userCommunities={userCommunities}
      />

      {/* 3. Kartu Ringkasan Wilayah 4 Kecamatan */}
      <KecamatanStatsCards
        currentTab={activeTab}
        currentKecamatan={currentKecamatan}
        stats={kecamatanStats}
        onSelectKecamatan={handleKecamatanSelect}
      />

      {/* 4. Search Bar */}
      <form onSubmit={handleSearchSubmit} className="relative">
        <div className="relative flex items-center">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted-foreground">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            value={searchValue}
            onChange={handleSearchChange}
            placeholder={searchPlaceholder}
            className="block w-full min-h-[44px] h-11 rounded-lg border border-border bg-background pl-10 pr-10 text-sm font-medium text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30"
          />
          {searchValue && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              aria-label="Bersihkan pencarian"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </form>

      {/* 3. Filter Dropdowns Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Filter className="h-3.5 w-3.5 text-primary" />
            <span>Filter Wilayah &amp; Kategori</span>
          </div>

          {hasFilter && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-xs font-bold text-destructive hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>

        <div
          className={cn(
            "grid gap-2.5 sm:gap-3",
            isWargaKita
              ? "grid-cols-2 sm:grid-cols-4"
              : isPaudTab || isPkbmTab || activeTab === "posyandu"
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-1 sm:grid-cols-2"
          )}
        >
          {/* Filter Bentuk Satuan Pendidikan (Khusus Satuan PAUD) */}
          {isPaudTab && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-muted-foreground block">
                Bentuk Satuan
              </label>
              <div className="relative">
                <select
                  value={currentBentuk}
                  onChange={handleBentukChange}
                  disabled={isPending}
                  className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-60 cursor-pointer"
                >
                  <option value="semua">Semua Bentuk (Menyatukan 3 Bentuk PAUD)</option>
                  <optgroup label="3 Bentuk Utama PAUD">
                    <option value="TK">TK - Taman Kanak-Kanak (75 Satuan)</option>
                    <option value="RA">RA - Raudhatul Athfal (18 Satuan)</option>
                    <option value="PNF">PAUD Non Formal (KB, SPS, TPA, PKBM, SKB - 115 Satuan)</option>
                  </optgroup>
                  <optgroup label="Rincian Satuan PAUD Non Formal">
                    <option value="KB">KB - Kelompok Bermain (58 Satuan)</option>
                    <option value="SPS">SPS - Pos PAUD / SPS (51 Satuan)</option>
                    <option value="TPA">TPA - Taman Penitipan Anak (4 Satuan)</option>
                    <option value="PKBM">PKBM - Star of Tomorrow (1 Satuan)</option>
                    <option value="SKB">SKB - Sanggar Kegiatan Belajar (1 Satuan)</option>
                  </optgroup>
                </select>
              </div>
            </div>
          )}

          {/* Filter Bentuk Lembaga Kesetaraan (Khusus PKBM & SKB) */}
          {isPkbmTab && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-muted-foreground block">
                Bentuk Lembaga
              </label>
              <div className="relative">
                <select
                  value={currentBentuk}
                  onChange={handleBentukChange}
                  disabled={isPending}
                  className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-60 cursor-pointer"
                >
                  <option value="semua">Semua Bentuk (13)</option>
                  <option value="PKBM">PKBM - Pusat Kegiatan Belajar (12)</option>
                  <option value="SKB">SKB - Sanggar Kegiatan Belajar (1)</option>
                </select>
              </div>
            </div>
          )}

          {/* Filter Kecamatan */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-muted-foreground block">
              Kecamatan
            </label>
            <div className="relative">
              <select
                value={currentKecamatan}
                onChange={handleKecamatanChange}
                disabled={isPending}
                className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-60 cursor-pointer"
              >
                <option value="semua">Semua Kecamatan</option>
                {(isWargaKita || activeTab === "posyandu" || isPaudTab) && (
                  <option value="Kota Tegal">🏙️ Tingkat Kota Tegal (Seluruh Kota)</option>
                )}
                {DAFTAR_KECAMATAN_TEGAL.map((kec) => (
                  <option key={kec} value={kec}>
                    Kecamatan {kec}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Filter Kelurahan */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-muted-foreground block">
              Kelurahan
            </label>
            <div className="relative">
              <select
                value={currentKelurahan}
                onChange={handleKelurahanChange}
                disabled={isPending || currentKecamatan === "semua" || currentKecamatan === "Kota Tegal"}
                className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-50 cursor-pointer"
              >
                <option value="semua">
                  {currentKecamatan === "semua"
                    ? "Pilih Kecamatan Dahulu"
                    : currentKecamatan === "Kota Tegal"
                    ? "Mencakup Seluruh Kelurahan"
                    : "Semua Kelurahan"}
                </option>
                {availableKelurahan.map((kel) => (
                  <option key={kel} value={kel}>
                    {kel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Urutkan Posyandu (Khusus Tab Posyandu) */}
          {activeTab === "posyandu" && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-muted-foreground flex items-center gap-1">
                <ArrowUpDown className="h-3 w-3 text-primary" />
                <span>Urutkan Posyandu</span>
              </label>
              <div className="relative">
                <select
                  value={activeSort}
                  onChange={handleSortChange}
                  disabled={isPending}
                  className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-60 cursor-pointer"
                >
                  <option value="nama_asc">Nama Posyandu (A - Z)</option>
                  <option value="rw_asc">Nomor RW (Terkecil - Terbesar)</option>
                  <option value="anggota_desc">Jumlah Anggota (Terbanyak)</option>
                  <option value="anak_desc">Jumlah Anak 0 - 6 Thn (Terbanyak)</option>
                  <option value="ats_desc">Jumlah ATS (Terbanyak)</option>
                </select>
              </div>
            </div>
          )}

          {/* Filter RW (Hanya untuk Warga Kita) */}
          {isWargaKita && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-muted-foreground block">
                RW
              </label>
              <div className="relative">
                <select
                  value={currentRw}
                  onChange={handleRwChange}
                  disabled={isPending || currentKecamatan === "Kota Tegal"}
                  className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-60 cursor-pointer"
                >
                  <option value="semua">
                    {currentKecamatan === "Kota Tegal"
                      ? "Mencakup Seluruh RW"
                      : "Semua RW"}
                  </option>
                  {availableRwList.map((rwNum) => (
                    <option key={rwNum} value={rwNum}>
                      RW {rwNum}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Filter RT (Hanya untuk Warga Kita) */}
          {isWargaKita && (
            <div className="space-y-1">
              <label className="text-[11px] font-bold uppercase text-muted-foreground block">
                RT
              </label>
              <div className="relative">
                <select
                  value={currentRt}
                  onChange={handleRtChange}
                  disabled={isPending || currentKecamatan === "Kota Tegal"}
                  className="w-full min-h-[42px] h-10 rounded-lg border border-border bg-background px-3 text-xs sm:text-sm font-medium text-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 disabled:opacity-60 cursor-pointer"
                >
                  <option value="semua">
                    {currentKecamatan === "Kota Tegal"
                      ? "Mencakup Seluruh RT"
                      : "Semua RT"}
                  </option>
                  {availableRtList.map((rtNum) => (
                    <option key={rtNum} value={rtNum}>
                      RT {rtNum}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      </div>

      {isPending && (
        <div className="flex items-center justify-center gap-2 pt-1 text-xs font-bold text-primary">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Memperbarui data komunitas...</span>
        </div>
      )}
    </div>
  );
}
