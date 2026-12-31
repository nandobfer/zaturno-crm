import { referenceRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/whatsapp/referencias — referência que liga a visita autorizada à conversa do WhatsApp (ZC-97). */
export const POST = referenceRoute
export const OPTIONS = publicPreflight("POST")
