import { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminPortalContext } from "@/lib/admin-session";
import { getMarketProduk } from "@/app/actions/market";
import { AdminMarketClient } from "./admin-market-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kelola Produk Market | Portal Admin Jarimas",
  description: "Dashboard manajemen katalog dan stok produk Jarimas Market.",
};

export default async function AdminMarketPage() {
  const { user, isSuperOrAdminPusat } = await getAdminPortalContext();
  if (!user) {
    redirect("/login");
  }
  if (!isSuperOrAdminPusat) {
    redirect("/admin/verifikasi");
  }

  const { data: products } = await getMarketProduk();

  return <AdminMarketClient initialProducts={products} />;
}
