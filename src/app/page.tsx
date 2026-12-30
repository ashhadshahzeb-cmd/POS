import { redirect } from "next/navigation";
import { homeFor } from "@/lib/permissions";
import { currentUser } from "@/server/page-auth";

export default async function Home() {
  const user = await currentUser();
  redirect(user ? homeFor(user.permissions) : "/login");
}
