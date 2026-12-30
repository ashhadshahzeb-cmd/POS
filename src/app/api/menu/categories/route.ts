import { route } from "@/server/http";
import { saveCategory } from "@/server/menu";
import { categoryBody } from "@/server/menu-schemas";

export const POST = route({ perm: "menu.manage", body: categoryBody }, ({ user, body }) => saveCategory(user, null, body));
