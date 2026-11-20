import { dbConnect } from "@/lib/db"
import { Quote, type IQuote } from "@/lib/db/models/Quote"
import type { CompanyContext } from "@/lib/auth/context"
import { loggerFor } from "@/lib/logger"
import { getClientCredit } from "@/features/data-sources/panels/service"
import type { QuoteCreditAlert, QuoteCreditDto } from "../types"
import { findScopedLead } from "./lead-access"

/**
 * Alerta de limite de crédito das cotações abertas (RN-013). NUNCA bloqueia: só informa. O limite
 * vem do painel de crédito da fonte dos clientes; sem vínculo ou com falha na consulta, não
 * há alerta. Quem não tem `clients.credit.view` vê só "acima do limite", sem valores (MSG-023).
 */

const round2 = (value: number) => Math.round(value * 100) / 100

/** Regra pura do alerta (sem I/O): limite nulo = não informado; zero = venda à vista. */
export function creditAlertFor(total: number, limite: number | null, verValores: boolean): QuoteCreditAlert | null {
    if (limite === null) return { tipo: "nao_informado" }
    if (limite <= 0) return { tipo: "sem_limite" }
    if (total <= limite) return null
    return verValores ? { tipo: "acima", excedente: round2(total - limite), limite } : { tipo: "acima", excedente: null, limite: null }
}

/**
 * Alertas das cotações abertas do lead e, com `total`, a avaliação de um total ainda não salvo (o
 * editor de cotação mostra o alerta enquanto o vendedor monta os itens, sem expor o limite a quem
 * não pode vê-lo).
 */
export async function quoteCredit(ctx: CompanyContext, leadId: string, total?: number): Promise<QuoteCreditDto> {
    await dbConnect()
    const lead = await findScopedLead(ctx, leadId, "quotes.view")
    const none: QuoteCreditDto = { disponivel: false, alertas: {}, avaliacao: null }
    if (!lead.clientId) return none
    const quotes = (await Quote.find({ companyId: ctx.companyId, leadId: lead._id, status: "aberta" }).select("_id total").lean()) as Pick<IQuote, "_id" | "total">[]
    if (quotes.length === 0 && total === undefined) return none
    try {
        const credit = await getClientCredit(ctx, String(lead.clientId))
        if (!credit.vinculado) return none
        const verValores = ctx.can("clients.credit.view")
        const alertas: Record<string, QuoteCreditAlert> = {}
        for (const quote of quotes) {
            const alert = creditAlertFor(quote.total, credit.limite, verValores)
            if (alert) alertas[String(quote._id)] = alert
        }
        return { disponivel: true, alertas, avaliacao: total === undefined ? null : creditAlertFor(total, credit.limite, verValores) }
    } catch (error) {
        // O alerta é informativo: a falha da fonte não pode travar a cotação.
        loggerFor({ companyId: ctx.companyId, userId: ctx.auth.userId }).warn({ err: error, leadId }, "[quotes] Crédito do cliente indisponível para o alerta")
        return none
    }
}
