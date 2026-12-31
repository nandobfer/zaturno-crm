import { diagnosticRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/diagnostico — problema de instalação, sem dado do visitante (ZC-94). */
export const POST = diagnosticRoute
export const OPTIONS = publicPreflight("POST")
