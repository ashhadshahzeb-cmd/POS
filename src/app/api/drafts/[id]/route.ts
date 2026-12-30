import { deleteDraft } from "@/server/orders";
import { route } from "@/server/http";

export const DELETE = route({ perm: "pos.use" }, ({ params }) => deleteDraft(params.id));
