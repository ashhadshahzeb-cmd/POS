import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/brand";
import { homeFor } from "@/lib/permissions";
import { hasDatabase } from "@/server/db";
import { currentUser } from "@/server/page-auth";
import { LoginForm } from "./form";

export const metadata: Metadata = { title: "Staff sign in" };
export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect(user.mustChangePassword ? "/change-password" : homeFor(user.permissions));
  return (
    <main className="grid min-h-dvh place-items-center bg-chrome p-4">
      <div className="w-full max-w-sm">
        <Wordmark className="mb-6 justify-center text-chrome-ink" />
        <div className="rounded-2xl bg-surface p-6">
          <h1 className="mb-5 text-xl font-bold">Staff sign in</h1>
          {!hasDatabase() && <p className="mb-5 rounded-lg bg-amber-soft p-3 text-sm text-amber" role="status"><strong className="block">No database connected</strong>Signing in will work once DATABASE_URL is set and the setup steps in the README are done.</p>}
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
