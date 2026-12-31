import type { Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { LeadEvent } from "@/lib/db/models/LeadEvent"
import { recordAudit } from "@/lib/audit/record"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { publishCompanyEvent } from "@/lib/pusher/channels"
import type { CompanyContext } from "@/lib/auth/context"
import { DomainError } from "@/lib/auth/company-route"
import type { JoinedWrite } from "@/lib/db/joined-write"
import { inTransaction } from "@/lib/db/transaction"
import { linkJourney, mergeJourney } from "@/features/marketing/services/journey-merge"
import { publishLeadMoved, recordLeadEvent } from "./lead-access"
import { autoMove } from "./lead-automation"
import { createLead, findOpenLead } from "./lead-creation-service"
import { getFunnelBoard } from "./funnel-board-service"
import { repliedEntryStage } from "../board"

/**
 * Lead do contato não identificado ao VINCULAR o contato a um cliente:
 * - o cliente não tem lead em andamento → o lead do contato passa a ser do cliente (cliente,
 *   filial e, sem responsável, o vendedor do cliente);
 * - o cliente já tem lead em andamento → MESCLA: o histórico do lead do contato vai para o lead
 *   do cliente e o lead do contato é removido (um lead ativo por cliente);
 * - "Vincular e converter em lead": o lead resultante na coluna de entrada vai para a coluna da resposta
 *   do cliente (caminho `vinculo`; de fábrica, Prospecção → Lead); sem lead nenhum, cria o lead do
 *   cliente já na coluna da resposta (sem ela, na de entrada).
 */

export interface AttachLeadInput {
    /** Contato não identificado que foi vinculado. */
    contactId: Types.ObjectId
    /** Contato final no cliente (o mesmo, ou o existente com o mesmo celular). */
    targetContactId: Types.ObjectId
    client: { _id: Types.ObjectId; filialId: Types.ObjectId | null; vendedorId?: Types.ObjectId | null; optOut?: unknown }
    converter: boolean
    /** Gravação que só vale junto com a passagem do lead, na mesma transação; sem lead a passar, é feita sozinha. */
    juntoCom?: JoinedWrite
}

export interface AttachLeadResult {
    leadId: string | null
    mesclado: boolean
}

async function publishLeadRemoved(lead: ILead) {
    await publishCompanyEvent({
        companyId: String(lead.companyId),
        filialId: lead.filialId ? String(lead.filialId) : null,
        event: "lead-updated",
        payload: { leadId: String(lead._id), removido: true },
    })
}

/** O lead do contato já saiu por outro vínculo: a transação é desfeita e nada muda. */
const alreadyLinked = () => new DomainError(409, "Este contato acabou de ser vinculado por outra pessoa. Atualize e tente novamente.", "ALREADY_LINKED")

async function mergeInto(ctx: CompanyContext, temp: ILead, target: ILead, juntoCom?: JoinedWrite): Promise<ILead> {
    // O temporário só sai junto com a troca dos vínculos dele (ZC-93): ou tudo é gravado, ou nada.
    const merged = await inTransaction(async (session) => {
        // Remover vem primeiro: de dois vínculos simultâneos, só quem remove o temporário fica com o histórico dele.
        const removed = await Lead.deleteOne({ _id: temp._id, companyId: ctx.companyId, clientId: null }, { session })
        if (removed.deletedCount === 0) throw alreadyLinked()
        await LeadEvent.updateMany({ companyId: ctx.companyId, leadId: temp._id }, { $set: { leadId: target._id } }, { session })
        await mergeJourney(ctx.companyId, temp._id, { leadId: target._id, clientId: target.clientId }, session)
        const absorbed = [...(temp.mensagemOrigemId ? [temp.mensagemOrigemId] : []), ...(temp.mensagensAbsorvidas ?? [])]
        const forms = [...(temp.submissaoOrigemId ? [temp.submissaoOrigemId] : []), ...(temp.submissoesAbsorvidas ?? [])]
        // Redirecionamento durável: uma mensagem em processamento ainda pode gravar o id do temporário depois daqui.
        await Lead.updateOne(
            { _id: target._id, companyId: ctx.companyId },
            { $addToSet: { leadsAbsorvidos: { $each: [temp._id, ...(temp.leadsAbsorvidos ?? [])] }, ...(absorbed.length > 0 ? { mensagensAbsorvidas: { $each: absorbed } } : {}), ...(forms.length > 0 ? { submissoesAbsorvidas: { $each: forms } } : {}) } },
            { session },
        )
        await recordLeadEvent({ companyId: ctx.companyId, leadId: target._id, tipo: "mescla", de: String(temp._id), para: String(target._id), caminho: "vinculo", userId: ctx.auth.userId }, session)
        await juntoCom?.(session)
        if (target.responsavelId || !temp.responsavelId) return target
        return (await Lead.findOneAndUpdate(
            { _id: target._id, companyId: ctx.companyId },
            { $set: { responsavelId: temp.responsavelId }, _auditContext: createAuditContext(ctx.auth.authId) },
            { returnDocument: "after", session },
        ).lean()) as ILead
    })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Lead",
        entidadeId: String(temp._id),
        acao: "EXCLUIR",
        antes: { etapa: temp.etapa, contactId: temp.contactId ? String(temp.contactId) : null },
        depois: { mescladoEm: String(target._id), motivo: "vinculo_contato" },
    })
    await publishLeadRemoved(temp)
    await publishLeadMoved(merged)
    return merged
}

async function transfer(ctx: CompanyContext, temp: ILead, input: AttachLeadInput): Promise<ILead> {
    const responsavelId = temp.responsavelId ?? input.client.vendedorId ?? null
    const updated = await inTransaction(async (session) => {
        const lead = (await Lead.findOneAndUpdate(
            { _id: temp._id, companyId: ctx.companyId, clientId: null },
            {
                $set: { clientId: input.client._id, contactId: input.targetContactId, filialId: input.client.filialId, responsavelId },
                _auditContext: createAuditContext(ctx.auth.authId),
            },
            { returnDocument: "after", session },
        ).lean()) as ILead | null
        if (!lead) throw alreadyLinked()
        await linkJourney(ctx.companyId, temp._id, { clientId: input.client._id, contactId: input.targetContactId }, session)
        await recordLeadEvent({ companyId: ctx.companyId, leadId: temp._id, tipo: "vinculo", de: null, para: String(input.client._id), caminho: "vinculo", userId: ctx.auth.userId }, session)
        await input.juntoCom?.(session)
        return lead
    })
    await recordAudit({
        companyId: ctx.companyId,
        userId: ctx.auth.userId,
        authId: ctx.auth.authId,
        entidade: "Lead",
        entidadeId: String(temp._id),
        acao: "ATUALIZAR",
        antes: { clientId: null },
        depois: { clientId: String(input.client._id), filialId: input.client.filialId ? String(input.client.filialId) : null },
    })
    await publishLeadMoved(updated)
    return updated
}

export async function attachContactLeadToClient(ctx: CompanyContext, input: AttachLeadInput): Promise<AttachLeadResult> {
    const temp = await findOpenLead(ctx.companyId, { contactId: input.contactId })
    const clientLead = await findOpenLead(ctx.companyId, { clientId: input.client._id })
    let lead: ILead | null = null
    let mesclado = false

    if (temp && clientLead) {
        lead = await mergeInto(ctx, temp, clientLead, input.juntoCom)
        mesclado = true
    } else if (temp) {
        lead = await transfer(ctx, temp, input)
    } else {
        if (input.juntoCom) await inTransaction(input.juntoCom)
        lead = clientLead
    }

    if (input.converter && !input.client.optOut) {
        const board = await getFunnelBoard(ctx.companyId)
        const { entrada, resposta } = board.automacoes
        if (!lead) {
            lead = (
                await createLead({
                    companyId: ctx.companyId,
                    etapa: repliedEntryStage(board),
                    clientId: input.client._id,
                    contactId: input.targetContactId,
                    filialId: input.client.filialId,
                    responsavelId: input.client.vendedorId ?? null,
                    origem: "manual",
                    userId: ctx.auth.userId,
                    authId: ctx.auth.authId,
                })
            ).lead
        } else if (resposta && lead.etapa === entrada) {
            lead = (await autoMove(ctx.companyId, lead, resposta, ctx.auth.userId, "vinculo", board)) ?? lead
        }
    }
    return { leadId: lead ? String(lead._id) : null, mesclado }
}
