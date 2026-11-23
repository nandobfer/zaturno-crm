import { ok } from "@/lib/api/responses"
import { withAuthRoute } from "@/lib/auth/route"
import { listTokenCompanies } from "@/features/mcp/server/company-resolver"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/integrations/guides/empresas — empresas que o editor acessa, para abrir a prévia e o modo de seleção na tela real. */
export const GET = withAuthRoute(async ({ auth }) => ok(await listTokenCompanies(auth)), { permission: "integrations.guides.edit" })
