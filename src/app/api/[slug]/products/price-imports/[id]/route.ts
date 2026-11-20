import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { cancelPriceImport } from "@/features/products/services/price-import-service"

export const runtime = "nodejs"

type Params = { id: string }

/** DELETE /api/{slug}/products/price-imports/{id} — cancela uma importação agendada (tira os preços dela dos produtos). */
export const DELETE = withCompanyRoute<Params>(async ({ ctx, params }) => ok(await cancelPriceImport(ctx, params.id)), { permission: "products.prices.import" })
