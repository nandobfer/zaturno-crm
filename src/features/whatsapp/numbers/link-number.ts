import type { Types } from "mongoose"
import { Campaign } from "@/lib/db/models/Campaign"
import { Conversation } from "@/lib/db/models/Conversation"
import { PortfolioSettings } from "@/lib/db/models/PortfolioSettings"
import { SalesSettings } from "@/lib/db/models/SalesSettings"

/**
 * Liga a um número da empresa tudo o que ainda está SEM número (ZC-37): conversas, campanhas, resumo matinal,
 * lembrete de visita e o envio de propostas e cotações. Usado pela migração (o número único de antes) e quando a
 * empresa cadastra o PRIMEIRO número (as conversas antigas sem número passam a responder por ele). Só preenche o
 * que está vazio: nunca troca um número já escolhido. O resumo matinal (ligado por padrão) e o envio de propostas e
 * cotações nascem gravados quando a empresa ainda não tem a configuração, para continuar saindo pelo número de antes;
 * as Visitas (desligadas por padrão) só recebem o número quando já estão configuradas.
 */
export async function linkUnassignedToNumber(companyId: Types.ObjectId, numberId: Types.ObjectId): Promise<{ conversas: number; campanhas: number; configuracoes: number }> {
    const empty = (field: string) => ({ $or: [{ [field]: null }, { [field]: { $exists: false } }] })
    const conversas = await Conversation.updateMany({ companyId, ...empty("whatsappNumberId") }, { $set: { whatsappNumberId: numberId } })
    const campanhas = await Campaign.updateMany({ companyId, ...empty("whatsappNumberId") }, { $set: { whatsappNumberId: numberId } })
    let configuracoes = 0
    const portfolio = (await PortfolioSettings.findOne({ companyId }).select("resumoMatinal").lean()) as { resumoMatinal?: { whatsappNumberId?: unknown } | null } | null
    if (!portfolio?.resumoMatinal) {
        const summary = { ativo: true, horario: "07:00", dias: [1, 2, 3, 4, 5], template: null, whatsappNumberId: numberId }
        const resumo = portfolio
            ? await PortfolioSettings.updateOne({ companyId, ...empty("resumoMatinal") }, { $set: { resumoMatinal: summary } })
            : await PortfolioSettings.updateOne({ companyId }, { $setOnInsert: { companyId, resumoMatinal: summary } }, { upsert: true })
        configuracoes += resumo.modifiedCount + resumo.upsertedCount
    } else if (!portfolio.resumoMatinal.whatsappNumberId) {
        configuracoes += (await PortfolioSettings.updateOne({ companyId, ...empty("resumoMatinal.whatsappNumberId") }, { $set: { "resumoMatinal.whatsappNumberId": numberId } })).modifiedCount
    }
    configuracoes += (await PortfolioSettings.updateMany({ companyId, visitas: { $type: "object" }, ...empty("visitas.whatsappNumberId") }, { $set: { "visitas.whatsappNumberId": numberId } })).modifiedCount
    const vendas = await SalesSettings.updateOne({ companyId, ...empty("envioDocumentos") }, { $set: { envioDocumentos: { whatsappNumberId: numberId, regra: "conversa_recente" } }, $setOnInsert: { companyId } }, { upsert: true }).catch(
        // Já existe documento com `envioDocumentos` escolhido: o upsert colide no índice único e nada muda.
        (error: unknown) => {
            if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) throw error
            return { modifiedCount: 0, upsertedCount: 0 }
        },
    )
    configuracoes += vendas.modifiedCount + vendas.upsertedCount
    return { conversas: conversas.modifiedCount, campanhas: campanhas.modifiedCount, configuracoes }
}
