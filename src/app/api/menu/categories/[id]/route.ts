import { route } from "@/server/http";
import { deleteCategory, saveCategory } from "@/server/menu";
import { categoryBody } from "@/server/menu-schemas";

export const PUT = route({ perm: "menu.manage", body: categoryBody }, ({ user, params, body }) => saveCategory(user, params.id, body));
export const DELETE = route({ perm: "menu.manage" }, ({ user, params }) => deleteCategory(user, params.id));
