import { route } from "@/server/http";
import { dashboard } from "@/server/dashboard";

export const GET = route({ perm: "dashboard.view" }, ({ user }) => dashboard(user));
