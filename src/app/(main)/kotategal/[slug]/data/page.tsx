import { redirect } from "next/navigation";
import { CANONICAL_COMMUNITY_REDIRECTS, getKomunitasSlug } from "@/lib/community-slugs";

export const dynamic = "force-dynamic";

interface KotaTegalDataAnakPageProps {
  params: Promise<{
    slug: string;
  }>;
}

/**
 * Pengalihan sub-rute data anak ke halaman kanonikal Komunitas
 */
export default async function KotaTegalDataAnakPage({
  params,
}: KotaTegalDataAnakPageProps) {
  const { slug } = await params;
  let targetSlug = slug;
  if (CANONICAL_COMMUNITY_REDIRECTS[slug]) {
    targetSlug = getKomunitasSlug(CANONICAL_COMMUNITY_REDIRECTS[slug]);
  }
  redirect(`/komunitas/${targetSlug}`);
}
