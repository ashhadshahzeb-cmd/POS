import { can } from "@/server/auth";
import { route } from "@/server/http";
import { saveAddon } from "@/server/menu";
import { addonBody } from "@/server/menu-schemas";

export const POST = route({ perm: "menu.manage", body: addonBody }, async ({ user, body }) => ({ id: (await saveAddon(user, null, body, can(user, "costs.view"))).id }));
