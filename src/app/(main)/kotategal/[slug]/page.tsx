import { redirect } from "next/navigation";
import { CANONICAL_COMMUNITY_REDIRECTS, getKomunitasSlug } from "@/lib/community-slugs";

export const dynamic = "force-dynamic";

interface KotaTegalKomunitasPageProps {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    subtab?: string;
    tab?: string;
  }>;
}

/**
 * Lightweight Redirector:
 * Mengalihkan rute vanity /kotategal/[slug] langsung ke rute kanonikal /komunitas/[slug].
 * Mencegah eksekusi query paralel ganda dan menjamin semua fitur selalu tersinkronisasi.
 */
export default async function KotaTegalKomunitasPage({
  params,
  searchParams,
}: KotaTegalKomunitasPageProps) {
  const { slug } = await params;
  const search = await searchParams;

  let targetSlug = slug;
  if (CANONICAL_COMMUNITY_REDIRECTS[slug]) {
    targetSlug = getKomunitasSlug(CANONICAL_COMMUNITY_REDIRECTS[slug]);
  }

  const queryParams = new URLSearchParams();
  if (search.subtab) queryParams.set("subtab", search.subtab);
  if (search.tab && !search.subtab) queryParams.set("subtab", search.tab);

  const queryString = queryParams.toString() ? `?${queryParams.toString()}` : "";
  redirect(`/komunitas/${targetSlug}${queryString}`);
}
