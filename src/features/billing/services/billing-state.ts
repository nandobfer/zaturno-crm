import { Types } from "mongoose"
import type { CompanyContext } from "@/lib/auth/context"
import { dbConnect } from "@/lib/db"
import { BillingSubscription, type IBillingSubscription } from "@/lib/db/models/BillingSubscription"
import { Company } from "@/lib/db/models/Company"
import { getPaymentsAvailability } from "@/lib/payments/resolve"
import type { BillingStateDto, BillingSubscriptionDto } from "../types"
import { getBillingData } from "./billing-data"
import { cutsImmediately } from "./event-processor"

/** Estado da cobrança da empresa para o Meu plano, a página de planos e o fluxo de assinatura (ZC-23). */

const iso = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null)

const ENDED_NOTICE_MS = 30 * 24 * 60 * 60 * 1000

export function toSubscriptionDto(sub: IBillingSubscription): BillingSubscriptionDto {
    return {
        id: String(sub._id),
        tipo: sub.tipo,
        planoId: sub.planoId,
        planoNome: sub.planoNome,
        ciclo: sub.ciclo,
        quantidade: sub.quantidade,
        valorCentavos: sub.valorCentavos,
        precoUnitarioCentavos: Math.round(sub.valorCentavos / Math.max(1, sub.quantidade)),
        estado: sub.estado,
        periodoInicio: iso(sub.periodoInicio)!,
        periodoFim: iso(sub.periodoFim)!,
        proximaCobranca: sub.estado === "ativa" || sub.estado === "em_retentativa" ? iso(sub.proximaCobranca ?? sub.periodoFim) : null,
        cancelamentoAgendadoPara: iso(sub.cancelamentoAgendadoPara),
        podeDesfazer: Boolean(sub.cancelamentoAgendadoPara) && !sub.enviadoAoGatewayEm && (sub.estado === "ativa" || sub.estado === "em_retentativa"),
        acessoAte: iso(sub.acessoAte),
        causa: sub.causa,
        trocaPendente: sub.trocaPendente ? { planoId: sub.trocaPendente.planoId, planoNome: sub.trocaPendente.planoNome, vigenteEm: iso(sub.trocaPendente.vigenteEm) } : null,
    }
}

/** Ainda dentro do acesso (renovando, em retentativa ou cancelada até o fim do período). */
function withinAccess(now: Date) {
    return { $or: [{ estado: { $in: ["ativa", "em_retentativa"] as ("ativa" | "em_retentativa")[] } }, { estado: "cancelada" as const, acessoAte: { $gt: now } }] }
}

export async function getBillingState(ctx: CompanyContext, now = new Date()): Promise<BillingStateDto> {
    await dbConnect()
    const companyId = new Types.ObjectId(ctx.companyId)
    const [availability, plan, seats, ended, company, dados] = await Promise.all([
        getPaymentsAvailability(),
        BillingSubscription.findOne({ companyId, tipo: "plano", vigente: true, ...withinAccess(now) }).lean<IBillingSubscription>(),
        BillingSubscription.find({ companyId, tipo: "vagas", ...withinAccess(now) }).sort({ createdAt: 1 }).lean<IBillingSubscription[]>(),
        BillingSubscription.findOne({ companyId, tipo: "plano", estado: "encerrada", updatedAt: { $gt: new Date(now.getTime() - ENDED_NOTICE_MS) } })
            .sort({ updatedAt: -1 })
            .lean<IBillingSubscription>(),
        Company.findById(ctx.companyId).select("planoSobreposto").lean<{ planoSobreposto?: boolean }>(),
        getBillingData(ctx.companyId),
    ])
    const encerramento =
        !plan && ended && cutsImmediately((ended.causa as Parameters<typeof cutsImmediately>[0]) ?? null, false)
            ? { causa: ended.causa, em: (ended.acessoAte ?? ended.canceladaEm ?? ended.updatedAt).toISOString() }
            : null
    return {
        disponivel: availability.disponivel,
        podeGerenciar: ctx.auth.can("company_plan.manage"),
        assinatura: plan ? toSubscriptionDto(plan) : null,
        encerramento,
        vagas: seats.map(toSubscriptionDto),
        dadosCobranca: dados,
        sobreposto: company?.planoSobreposto === true,
    }
}
