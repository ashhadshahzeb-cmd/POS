import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Wordmark } from "@/components/brand";
import { currentUser } from "@/server/page-auth";
import { PasswordForm } from "./form";

export const metadata: Metadata = { title: "Change password" };
export default async function ChangePasswordPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <main className="grid min-h-dvh place-items-center bg-chrome p-4">
      <div className="w-full max-w-sm">
        <Wordmark className="mb-6 justify-center text-chrome-ink" />
        <div className="rounded-2xl bg-surface p-6">
          <h1 className="text-xl font-bold">Change your password</h1>
          <p className="mt-1 mb-5 text-ink-2">{user.mustChangePassword ? "Your account has a temporary password. Choose your own to continue." : "You will be signed out everywhere and asked to sign in again."}</p>
          <PasswordForm />
        </div>
      </div>
    </main>
  );
}
