import { publicRoute } from "@/server/http";
import { storefront } from "@/server/online";

export const GET = publicRoute({}, () => storefront());
