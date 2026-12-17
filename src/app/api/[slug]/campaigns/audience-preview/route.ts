import { ok } from "@/lib/api/responses"
import { parseBody, withCompanyRoute } from "@/lib/auth/company-route"
import { audiencePreviewSchema } from "@/features/campaigns/schemas"
import { audienceClassificadorSummary, audienceSample, computeAudience, revenueStatus } from "@/features/campaigns/services/audience-service"
import { withValidClientFields } from "@/features/campaigns/services/segment-client-fields"
import { purchaseHistoryStatus } from "@/features/purchase-history/services/purchase-history-service"
import { getPurchaseRules, usesRiskBand } from "@/features/clients/services/purchase-status-service"
import { purchaseWindowText } from "@/features/clients/constants"

/**
 * POST /api/{slug}/campaigns/audience-preview — público estimado e régua de exclusão em tempo real.
 * Com a oferta/produtos (`campanha`), traz também os indicados do Agente Classificador (se ligado). Traz
 * ainda (#197) quantos clientes cada filtro tira, o público por situação, as contagens por opção da
 * situação e por vendedor, a carteira restrita e a disponibilidade do faturamento.
 */
export const POST = withCompanyRoute(
    async ({ req, ctx }) => {
        const body = await parseBody(req, audiencePreviewSchema)
        if (!body.ok) return body.response
        const { campanha, ...input } = body.data
        const segment = await withValidClientFields(ctx.companyId, input)
        const [result, rules, faturamento] = await Promise.all([computeAudience(ctx, segment, campanha), getPurchaseRules(ctx.companyId), revenueStatus(ctx.companyId)])
        return ok({
            clientes: result.clientes,
            contatos: result.contatos,
            exclusoes: result.exclusoes,
            amostra: await audienceSample(ctx, result),
            classificador: await audienceClassificadorSummary(ctx, result),
            // A opção "Em risco" do filtro de situação de compra só aparece quando alguma regra tem a faixa.
            faixaEmRisco: usesRiskBand(rules),
            // Ajuda da situação de compra (#197): os prazos em uso (filial com regra própria usa a dela).
            prazosSituacao: `${purchaseWindowText(rules.empresa)}${rules.filiais.size ? " (filiais com regra própria usam a delas)" : ""}`,
            historicoCompras: purchaseHistoryStatus(result.historico),
            regrasCompraIgnoradas: result.regrasCompraIgnoradas,
            periodoCompraIgnorado: result.periodoCompraIgnorado,
            cotacaoCompraIgnorada: result.cotacaoCompraIgnorada,
            porFiltro: result.porFiltro,
            porSituacao: result.porSituacao,
            situacaoOpcoes: result.situacaoOpcoes,
            porVendedor: [...result.porVendedor].map(([vendedorId, clientes]) => ({ vendedorId, clientes })),
            carteiraRestrita: result.carteiraRestrita,
            faturamento,
        })
    },
    { permission: "campaigns.edit" },
)
