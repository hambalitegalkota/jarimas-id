import { redirect } from "next/navigation";
import { CANONICAL_COMMUNITY_REDIRECTS, getKomunitasSlug } from "@/lib/community-slugs";

export const dynamic = "force-dynamic";

interface KotaTegalKelolaAnggotaPageProps {
  params: Promise<{
    slug: string;
  }>;
}

/**
 * Pengalihan sub-rute anggota ke tab kanonikal Komunitas
 */
export default async function KotaTegalKelolaAnggotaPage({
  params,
}: KotaTegalKelolaAnggotaPageProps) {
  const { slug } = await params;
  let targetSlug = slug;
  if (CANONICAL_COMMUNITY_REDIRECTS[slug]) {
    targetSlug = getKomunitasSlug(CANONICAL_COMMUNITY_REDIRECTS[slug]);
  }
  redirect(`/komunitas/${targetSlug}?subtab=anggota`);
}
