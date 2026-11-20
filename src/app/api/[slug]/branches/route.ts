import { ok } from "@/lib/api/responses"
import { withCompanyRoute } from "@/lib/auth/company-route"
import { dbConnect } from "@/lib/db"
import { Branch } from "@/lib/db/models/Branch"
import { regionNames } from "@/features/companies/services/region-service"

/**
 * GET /api/{slug}/branches — filiais ATIVAS da empresa para filtros e formulários. Quem tem o
 * escopo `filial` restrito recebe só as filiais do próprio vínculo (filtros nunca ampliam o
 * escopo — FR-013). Visão por recurso: `?para=clients|funnel|conversations|campaigns|offers|quotes`.
 * `?para=transfer`: destino da troca de filial do cliente — com `clients.branch.edit`, todas as filiais
 * ativas (o cliente pode ir para fora do escopo de quem troca); sem, o escopo de clientes.
 */
const VIEW_KEYS = {
    clients: "clients.view",
    funnel: "funnel.view",
    conversations: "conversations.view",
    campaigns: "campaigns.view",
    offers: "offers.view",
    dashboard: "dashboard.view",
    quotes: "quotes.view",
    portfolios: "portfolios.view",
} as const

export const GET = withCompanyRoute(
    async ({ req, ctx }) => {
        await dbConnect()
        const para = req.nextUrl.searchParams.get("para") as keyof typeof VIEW_KEYS | null
        const viewKey = (para && VIEW_KEYS[para]) || "clients.view"
        const filter: Record<string, unknown> = { companyId: ctx.companyId, ativa: true }
        if ((para as string) !== "transfer" || !ctx.can("clients.branch.edit")) {
            const scope = await ctx.scope(viewKey)
            const dim = scope.allowed ? scope.dimensions.filial : undefined
            if (!scope.allowed) filter._id = { $in: [] }
            else if (dim && dim.kind === "values") filter._id = { $in: dim.values.filter((value): value is string => typeof value === "string") }
        }
        const [branches, regions] = await Promise.all([Branch.find(filter).sort({ uf: 1, nome: 1 }).lean(), regionNames(ctx.companyId)])
        return ok(
            branches.map((branch) => {
                const regionalId = branch.regionalId ? String(branch.regionalId) : null
                return {
                    id: String(branch._id),
                    codigo: branch.codigo,
                    nome: branch.nome,
                    cidade: branch.cidade ?? "",
                    uf: branch.uf,
                    regionalId,
                    regional: regionalId ? regions.get(regionalId) ?? null : null,
                    endereco: branch.endereco ?? "",
                    latitude: branch.latitude ?? null,
                    longitude: branch.longitude ?? null,
                }
            }),
        )
    },
    { anyPermission: ["clients.view", "funnel.view", "conversations.view", "campaigns.view", "offers.view", "dashboard.view", "quotes.view", "portfolios.view"] },
)
