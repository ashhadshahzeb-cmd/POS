import { route } from "@/server/http";
import { deleteItem, updateItem } from "@/server/inventory";
import { itemBody } from "@/server/stock-schemas";

export const PATCH = route({ perm: "inventory.manage", body: itemBody }, ({ user, params, body }) => updateItem(user, params.id, body));
export const DELETE = route({ perm: "inventory.manage" }, ({ user, params }) => deleteItem(user, params.id));
