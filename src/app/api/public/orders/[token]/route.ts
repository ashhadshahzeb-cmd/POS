import { publicRoute } from "@/server/http";
import { trackOrder } from "@/server/online";

export const GET = publicRoute({}, ({ params }) => trackOrder(params.token));
