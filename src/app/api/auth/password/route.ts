import { z } from "zod";
import { route } from "@/server/http";
import { changeOwnPassword } from "@/server/staff";

export const POST = route({ body: z.object({ current: z.string().min(1).max(200), next: z.string().min(8, "Use at least 8 characters").max(200) }) },
  ({ user, body }) => changeOwnPassword(user, body.current, body.next));
