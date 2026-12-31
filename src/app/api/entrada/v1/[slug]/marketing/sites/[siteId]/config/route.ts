import { configRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** GET /api/entrada/v1/{slug}/marketing/sites/{siteId}/config — configuração lida pelo script (ZC-94). */
export const GET = configRoute
export const OPTIONS = publicPreflight("GET")
