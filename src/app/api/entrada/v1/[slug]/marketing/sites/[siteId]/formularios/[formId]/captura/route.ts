import { captureRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/formularios/{formId}/captura — envio confirmado pelo navegador (ZC-94). */
export const POST = captureRoute
export const OPTIONS = publicPreflight("POST")
