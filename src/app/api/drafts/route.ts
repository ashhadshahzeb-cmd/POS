import { listDrafts, saveDraft } from "@/server/orders";
import { route } from "@/server/http";
import { draftInput } from "@/server/schemas";

export const GET = route({ perm: "pos.use" }, () => listDrafts());
export const POST = route({ perm: "pos.use", body: draftInput }, ({ user, body }) => saveDraft(user, body));
