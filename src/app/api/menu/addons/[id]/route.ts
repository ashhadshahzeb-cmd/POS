import { can } from "@/server/auth";
import { route } from "@/server/http";
import { deleteAddon, saveAddon } from "@/server/menu";
import { addonBody } from "@/server/menu-schemas";

export const PUT = route({ perm: "menu.manage", body: addonBody }, async ({ user, params, body }) => ({ id: (await saveAddon(user, params.id, body, can(user, "costs.view"))).id }));
export const DELETE = route({ perm: "menu.manage" }, ({ user, params }) => deleteAddon(user, params.id));
