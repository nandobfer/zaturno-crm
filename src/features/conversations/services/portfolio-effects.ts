import { Types } from "mongoose"
import { OPEN_LEAD_FILTER } from "@/features/funnel/constants"
import { Client } from "@/lib/db/models/Client"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext, SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { publishLeadAssigned, recordLeadEvent } from "@/features/funnel/services/lead-access"
import { bolsaoMotivoForRelease, bolsaoTransition } from "@/features/clients/utils/client-bolsao"
import { bolsaoSet, readBolsaoMark } from "@/features/clients/services/client-bolsao-mark"
import { publishClientBolsaoChanged } from "@/features/clients/services/client-bolsao-events"
import { portfolioPush } from "@/features/clients/services/client-portfolio-store"
import { portfolioEventForMotivo } from "@/features/clients/utils/client-portfolio-history"
import { getSaleTrialSettings } from "@/features/portfolios/services/settings-service"
import { newSaleTrial, SALE_TRIAL_EVENTS, startsSaleTrial } from "@/features/portfolios/utils/sale-trial"

/**
 * Efeitos do Bolsão na carteira e no funil: o vendedor da carteira do cliente
 * (`Client.vendedorId`) e o responsável do lead em andamento. Troca auditada (antigo/novo) e
 * publicada, com a entrada no Histórico da carteira (issue #86). O vendedor é definido só no CRM.
 */

export interface Actor {
    userId: string
    authId?: string
}

export const SYSTEM_ACTOR: Actor = { userId: SYSTEM_USER }

const toId = (value: string | null) => (value ? new Types.ObjectId(value) : null)

/**
 * Grava o vendedor da carteira (e a marca do Bolsão de clientes: sem dono → desde quando, motivo e
 * dono anterior; com dono → limpa) e a troca no Histórico da carteira. Publica a entrada/saída do
 * Bolsão. Devolve se mudou.
 * Ganhar um dono novo reinicia a contagem da Devolução ao Bolsão (`carteiraContatoEm` = agora, issue #88);
 * `dias` vai no histórico da devolução por falta de contato ou sem venda. Toda troca encerra o Prazo para vender
 * cliente do Bolsão (`carteiraTeste`, issue #245); a saída do Bolsão para uma vendedora (Assumir, atribuir,
 * pedido) abre um novo, com o prazo vigente. `somenteSemVendedor`: só preenche a carteira vazia, conferido na gravação.
 */
export async function setClientSeller(
    companyId: string,
    clientId: string | Types.ObjectId,
    sellerId: string | null,
    actor: Actor,
    motivo: string,
    options: { dias?: number; somenteSemVendedor?: boolean } = {},
): Promise<boolean> {
    const client = await Client.findOne({ _id: clientId, companyId }).select("_id vendedorId filialId bolsao").lean()
    if (!client) return false
    const before = client.vendedorId ? String(client.vendedorId) : null
    if (before === sellerId || (options.somenteSemVendedor && before)) return false
    const now = new Date()
    const evento = portfolioEventForMotivo(motivo)
    const mark = bolsaoTransition({ before, after: sellerId, current: readBolsaoMark(client.bolsao), motivo: bolsaoMotivoForRelease(motivo), now, dias: options.dias })
    const trialSettings = !before && sellerId && SALE_TRIAL_EVENTS.has(motivo) ? await getSaleTrialSettings(companyId) : null
    const carteiraTeste = trialSettings && startsSaleTrial({ before, after: sellerId, motivo, settings: trialSettings }) ? newSaleTrial(trialSettings, now) : null
    const result = await Client.updateOne(
        { _id: client._id, companyId, vendedorId: client.vendedorId ?? null },
        {
            $set: { vendedorId: toId(sellerId), ...bolsaoSet(mark), carteiraAviso: null, carteiraTeste, ...(sellerId ? { carteiraContatoEm: now } : {}) },
            ...portfolioPush({ before, after: sellerId, evento, porId: actor.userId, now, dias: options.dias }),
            _auditContext: createAuditContext(actor.authId ?? actor.userId),
        },
    )
    // Outra gravação trocou o dono no meio do caminho: nada muda.
    if (!result.modifiedCount) return false
    await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Cliente", entidadeId: String(client._id), acao: "ATRIBUIR", antes: { vendedorId: before }, depois: { vendedorId: sellerId, motivo, evento } })
    if (!before !== !sellerId) await publishClientBolsaoChanged(companyId, { _id: client._id, filialId: client.filialId ?? null }, !sellerId)
    return true
}

/**
 * Responsável do lead em andamento (Prospecção, Lead, Venda quente) do cliente — ou, sem
 * cliente, do lead do contato. `onlyFrom`: só os leads que hoje são dessa pessoa (cobertura temporária,
 * issue #88). `onlyUnassignedIds`: só estes leads e só enquanto continuarem sem responsável e em andamento — a guarda vale
 * também na gravação, e a troca só é registrada e publicada quando a gravação aconteceu (ZC-90: lead da campanha "Agente
 * Atendente"). Devolve quantos leads mudaram.
 */
export async function reassignOpenLeads(
    companyId: string,
    owner: { clientId: Types.ObjectId | string | null; contactId: Types.ObjectId | string | null },
    responsavelId: string | null,
    actor: Actor,
    options: { onlyFrom?: string; onlyUnassignedIds?: ReadonlyArray<Types.ObjectId | string> } = {},
): Promise<number> {
    const match = owner.clientId ? { clientId: owner.clientId } : owner.contactId ? { clientId: null, contactId: owner.contactId } : null
    if (!match) return 0
    const unassigned = options.onlyUnassignedIds ? { responsavelId: null, ...OPEN_LEAD_FILTER } : null
    if (options.onlyUnassignedIds && !options.onlyUnassignedIds.length) return 0
    const from = options.onlyFrom
        ? { responsavelId: new Types.ObjectId(options.onlyFrom) }
        : options.onlyUnassignedIds
          ? { _id: { $in: options.onlyUnassignedIds.map((id) => new Types.ObjectId(String(id))) }, responsavelId: null }
          : {}
    const leads = (await Lead.find({ companyId, ...match, ...from, ...OPEN_LEAD_FILTER }).lean()) as ILead[]
    let changed = 0
    for (const lead of leads) {
        const before = lead.responsavelId ? String(lead.responsavelId) : null
        if (before === responsavelId) continue
        const written = await Lead.updateOne({ _id: lead._id, companyId, ...unassigned }, { $set: { responsavelId: toId(responsavelId), ultimaAtribuicaoEm: new Date() }, _auditContext: createAuditContext(actor.authId ?? actor.userId) })
        // Alguém definiu o responsável (ou o lead saiu do andamento) entre a leitura e a gravação: nada muda nem é registrado.
        if (unassigned && !written.modifiedCount) continue
        await recordLeadEvent({ companyId, leadId: lead._id, tipo: "responsavel", de: before, para: responsavelId, caminho: "atendimento", userId: actor.userId === SYSTEM_USER ? null : actor.userId })
        await recordAudit({ companyId, userId: actor.userId, authId: actor.authId, entidade: "Lead", entidadeId: String(lead._id), acao: "ATRIBUIR", antes: { responsavelId: before }, depois: { responsavelId, caminho: "atendimento" } })
        await publishLeadAssigned(lead, responsavelId)
        changed += 1
    }
    return changed
}
