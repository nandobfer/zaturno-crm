import { consentRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/consentimento — troca a manifestação do visitante por um comprovante assinado (ZC-94). */
export const POST = consentRoute
export const OPTIONS = publicPreflight("POST")
