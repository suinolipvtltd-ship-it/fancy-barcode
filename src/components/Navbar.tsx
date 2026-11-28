import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { logout } from "@/app/actions/auth";

export default async function Navbar() {
  const user = await getSessionUser();

  if (!user) return null;

  return (
    <nav className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="text-sm font-semibold text-gray-900">
            Barcode Generator
          </Link>
          <Link
            href="/pos"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            POS
          </Link>
          <Link
            href="/products"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Products
          </Link>
          <Link
            href="/designer"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Label Designer
          </Link>
          <Link
            href="/reminders"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Reminders
          </Link>
          <Link
            href="/crm"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Customers
          </Link>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-xs text-gray-500">{user.email}</span>
          <form action={logout}>
            <button
              type="submit"
              className="rounded border border-gray-300 px-3 py-1 text-xs text-gray-600 hover:bg-gray-50"
            >
              Sign Out
            </button>
          </form>
        </div>
      </div>
    </nav>
  );
}
