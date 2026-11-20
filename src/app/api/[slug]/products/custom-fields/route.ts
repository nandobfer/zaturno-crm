import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { getVisibleCustomFields } from "@/features/custom-fields/services/custom-field-service"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/{slug}/products/custom-fields — campos ATIVOS do produto, na ordem: o cadastro do produto monta os campos a partir deles. */
export const GET = withCompanyRoute(async ({ ctx }) => ok(await getVisibleCustomFields(ctx, "produtos")), { permission: "products.view" })
