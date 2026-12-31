import { transferRedeemRoute } from "@/features/marketing/sites/server/public-handlers"
import { publicPreflight } from "@/features/marketing/sites/server/public-http"

/** POST …/transferencia/resgatar — entrega a origem uma vez, só no endereço de destino (ZC-94). */
export const POST = transferRedeemRoute
export const OPTIONS = publicPreflight("POST")
