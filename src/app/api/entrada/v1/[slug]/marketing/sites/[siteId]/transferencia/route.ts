import { transferRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/transferencia — guarda a origem para outro endereço autorizado do site (ZC-94). */
export const POST = transferRoute
export const OPTIONS = publicPreflight("POST")
