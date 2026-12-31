import { revokeRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/consentimento/revogar — pelo comprovante ou, com a credencial privada, pelo envio (ZC-94). */
export const POST = revokeRoute
export const OPTIONS = publicPreflight("POST")
