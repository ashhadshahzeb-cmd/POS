import { can } from "@/server/auth";
import { route } from "@/server/http";
import { saveProduct } from "@/server/menu";
import { productBody } from "@/server/menu-schemas";

export const POST = route({ perm: "menu.manage", body: productBody }, async ({ user, body }) => ({ id: (await saveProduct(user, null, body, can(user, "costs.view"))).id }));
