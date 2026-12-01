import { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminPortalContext } from "@/lib/admin-session";
import { getSemuaPesanan } from "@/app/actions/admin-market";
import { AdminPesananClient } from "./admin-pesanan-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kelola Transaksi & Resi | Portal Admin Jarimas",
  description: "Dashboard manajemen pesanan masuk dan pengiriman sarana Jarimas Market.",
};

export default async function AdminPesananPage() {
  const { user, isSuperOrAdminPusat } = await getAdminPortalContext();
  if (!user) {
    redirect("/login");
  }
  if (!isSuperOrAdminPusat) {
    redirect("/admin/verifikasi");
  }

  const { data: pesanan } = await getSemuaPesanan();

  return <AdminPesananClient initialPesanan={pesanan} />;
}
