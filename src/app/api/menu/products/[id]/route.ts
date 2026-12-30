import { z } from "zod";
import { can } from "@/server/auth";
import { route } from "@/server/http";
import { deleteProduct, saveProduct, setAvailability } from "@/server/menu";
import { productBody } from "@/server/menu-schemas";

export const PUT = route({ perm: "menu.manage", body: productBody }, async ({ user, params, body }) => ({ id: (await saveProduct(user, params.id, body, can(user, "costs.view"))).id }));
export const PATCH = route({ perm: ["menu.manage", "menu.availability"], body: z.object({ isAvailable: z.boolean() }) }, async ({ user, params, body }) => { await setAvailability(user, params.id, body.isAvailable); });
export const DELETE = route({ perm: "menu.manage" }, ({ user, params }) => deleteProduct(user, params.id));
