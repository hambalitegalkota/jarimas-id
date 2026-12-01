import { redirect } from "next/navigation";
import { CANONICAL_COMMUNITY_REDIRECTS, getKomunitasSlug } from "@/lib/community-slugs";

export const dynamic = "force-dynamic";

interface KotaTegalDataAtsPageProps {
  params: Promise<{
    slug: string;
  }>;
}

/**
 * Pengalihan sub-rute ATS ke tab kanonikal Komunitas
 */
export default async function KotaTegalDataAtsPage({
  params,
}: KotaTegalDataAtsPageProps) {
  const { slug } = await params;
  let targetSlug = slug;
  if (CANONICAL_COMMUNITY_REDIRECTS[slug]) {
    targetSlug = getKomunitasSlug(CANONICAL_COMMUNITY_REDIRECTS[slug]);
  }
  redirect(`/komunitas/${targetSlug}?subtab=ats`);
}
