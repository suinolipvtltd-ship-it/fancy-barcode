import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import PosTerminal from "@/components/PosTerminal";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Point of Sale",
};

export default async function PosPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return <PosTerminal />;
}
