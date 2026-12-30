import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { homeFor, type Permission } from "@/lib/permissions";
import { actorFromToken, can, COOKIE } from "./auth";
import { hasDatabase } from "./db";

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || !hasDatabase()) return null;
  return actorFromToken(token);
});

/** Guards a page. Every staff page calls this; hiding a link is never the only protection. */
export async function requirePage(...anyOf: Permission[]) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword) redirect("/change-password");
  if (anyOf.length && !anyOf.some((p) => can(user, p))) redirect(homeFor(user.permissions));
  return user;
}
