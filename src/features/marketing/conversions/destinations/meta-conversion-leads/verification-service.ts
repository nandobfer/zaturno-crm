import { randomUUID } from "crypto"
import { MarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { decryptSecret } from "@/lib/crypto/secretBox"
import { MarketingConversionDelivery, type IMarketingConversionDelivery as Delivery } from "@/lib/db/models/MarketingConversionDelivery"
import type { LeadConnection } from "@/lib/db/models/MarketingMetaConversionLeadsConnection"
import { observeStageAttempt } from "@/lib/analytics/metrics"
import { assertFullSendScope } from "../../../google-ads/services/authority"
import { assertCanManageLeadAds } from "../../../meta-lead-ads/services/access"
import { endDeparture } from "../../services/meta-departure"
import { findConnection, save, assertRevision, getConnectionOptions } from "./connection-service"
import { loadStage } from "./delivery-case"
import { authorize, freshContext } from "./delivery-service"
import { postStage, verifyAsset } from "./graph-client"
import { serializeStage } from "./payload"
import type { ConnectionTestInput } from "./schemas"

import { sameMapping } from "./mapping"
function credential(doc: LeadConnection) {
    try {
        return decryptSecret(doc.credencial)
    } catch {
        throw new DomainError(409, "Reconecte a credencial do conjunto de dados.")
    }
}
export async function verifyConnection(ctx: CompanyContext, id: string, revisao: number) {
    await assertCanManageLeadAds(ctx)
    const doc = await findConnection(ctx.companyId, id)
    assertRevision(doc, revisao)
    const current = sameMapping(doc, await getConnectionOptions(ctx))
    const result = await verifyAsset(`${doc.datasetId}?fields=id`, credential(doc))
    if (!result.ok && ["rede", "limite", "ambiguo"].includes(result.falha)) throw new DomainError(502, "A Meta não confirmou o acesso agora. Tente novamente.")
    const ok = result.ok && result.data.id === doc.datasetId && current
    return save(ctx, doc, "Verificação", {
        verificacao: { ok, em: new Date() },
        atencao: ok ? null : "Confira o conjunto de dados, a permissão de acesso, os formulários e eventos.",
        ...(!ok ? { modo: "pausado" as const, teste: null } : {}),
    })
}
export async function testConnection(ctx: CompanyContext, id: string, input: ConnectionTestInput) {
    await assertFullSendScope(ctx)
    const doc = await findConnection(ctx.companyId, id)
    assertRevision(doc, input.revisao)
    if (!doc.verificacao?.ok || doc.modo === "transmissao") throw new DomainError(409, "Pause a transmissão e verifique a conexão antes de testar.")
    const { companyId } = doc
    const delivery = await MarketingConversionDelivery.findOne({
        companyId,
        conexaoId: doc._id,
        modo: "simulacao",
        "formularioMeta.configuracao": doc.configuracao,
        "formularioMeta.receiptId": input.recebimentoId,
        "formularioMeta.ordem": 0,
    }).lean<Delivery>()
    const invalid = () =>
        new DomainError(409, "Use um lead de teste da ferramenta da Meta recebido após o cadastro, com as duas autorizações. Confira a permissão de listar testes do formulário.")
    if (!delivery) throw invalid()
    const row: Delivery = { ...delivery, modo: "validacao_externa" }
    const item = await loadStage(row, await freshContext(row))
    if (!item?.snapshot.avaliacao.elegivel || !item.identity || item.connection.revisao !== doc.revisao) throw invalid()
    const token = credential(doc)
    const checks = await verifyAsset(`${item.identity.formId}/test_leads?fields=id`, token)
    const leadId = item.identity.leadgenId
    if (
        !checks.ok ||
        !Array.isArray(checks.data.data) ||
        !checks.data.data.some((lead: unknown) => typeof lead === "object" && lead !== null && "id" in lead && lead.id === leadId)
    )
        throw invalid()
    const json = serializeStage(doc.etapas[0]!.nome, item.conversion.ocorridaEm, leadId, input.codigoTeste)
    const departure = randomUUID()
    const reservation = { companyId, _id: item.identity.receipt._id, "testesMeta.token": departure }
    const release = () => MarketingMetaReceipt.updateOne(reservation, { $pull: { testesMeta: { token: departure } } })
    let response: Awaited<ReturnType<typeof postStage>>
    try {
        await authorize(row, item, departure).catch(async () => {
            await release()
            throw new DomainError(409, "Teste indisponível ou já solicitado. Confira o resultado na Meta e use outro recebimento de teste.")
        })
        response = await postStage(doc.datasetId, token, json).catch(() => ({ tipo: "incerto", motivo: "sem_confirmacao" } as const))
        if (response.tipo === "aceito" || response.tipo === "incerto") {
            await MarketingMetaReceipt.updateOne(reservation, { $set: { "testesMeta.$.estado": response.tipo } })
        } else await release()
    } finally {
        await endDeparture(companyId, departure)
    }
    const resultado = response.tipo === "aceito" ? "recebido" : response.tipo === "incerto" ? "sem confirmação" : "recusado"
    observeStageAttempt("validacao_externa", response.tipo === "aceito" ? "aceito" : response.tipo === "incerto" ? "incerto" : "falha")
    return await save(ctx, doc, "Teste externo", {
        teste: { em: new Date(), resultado },
        ...(response.tipo === "suspenso" ? { verificacao: null, atencao: "Reconecte e confira a permissão de envio." } : {}),
    })
}
