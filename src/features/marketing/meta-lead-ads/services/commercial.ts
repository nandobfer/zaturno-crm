import type { ClientSession, Types } from "mongoose"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingMetaForm, type IMarketingMetaForm, type IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaReceipt, type IMarketingMetaReceipt } from "@/lib/db/models/MarketingMetaReceipt"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { inTransaction } from "@/lib/db/transaction"
import { recordAudit } from "@/lib/audit/record"
import { publishLeadAssigned, recordLeadEvent } from "@/features/funnel/services/lead-access"
import { createLead, findOpenLead } from "@/features/funnel/services/lead-creation-service"
import { LEAD_ADS_ACTOR } from "../constants"
import { chooseSeller } from "./distribution"
import type { ResolvedPerson } from "./person"

/**
 * Oportunidade da submissão (ZC-96, 3.9): o lead, a posição do rodízio e a resolução do recebimento são gravados na mesma
 * transação. Parar em qualquer ponto deixa tudo ou nada, então a retomada nunca cria outra oportunidade.
 */

/** Outro executor assumiu, ou o recebimento foi cancelado no meio. */
export class LostReceiptError extends Error {}
class TurnTakenError extends Error {}

const MAX_TURNS = 5
type ConfiguredForm = IMarketingMetaForm & { configuracao: IMetaFormConfig }

interface OpenInput {
    receipt: IMarketingMetaReceipt
    form: ConfiguredForm
    pessoa: ResolvedPerson
    camposPendentes: string[]
    now: Date
}

async function settle({ receipt, form, pessoa, camposPendentes, now }: OpenInput, leadId: Types.ObjectId, criado: boolean, session?: ClientSession): Promise<void> {
    const result = await MarketingMetaReceipt.updateOne(
        { _id: receipt._id, companyId: receipt.companyId, token: receipt.token, leadId: null },
        { $set: { estado: "vinculado", motivo: null, gravandoAte: null, camposPendentes, leadId, contactId: pessoa.contactId, clientId: pessoa.client?._id ?? null, criado, origemPendente: true, resolvidaEm: now, configuracaoVersao: form.configuracao.versao } },
        { session },
    )
    if (result.matchedCount === 0) throw new LostReceiptError()
}

async function takeTurn(form: ConfiguredForm, turno: { de: number; para: number } | null, session?: ClientSession): Promise<void> {
    if (!turno) return
    const result = await MarketingMetaForm.updateOne({ _id: form._id, companyId: form.companyId, posicaoRodizio: turno.de }, { $set: { posicaoRodizio: turno.para } }, { session })
    if (result.matchedCount === 0) throw new TurnTakenError()
}

/** Lead em andamento: mantém etapa e responsável; só a vaga vazia é preenchida. */
async function reuse(input: OpenInput, open: ILead): Promise<void> {
    if (open.responsavelId) return inTransaction((session) => settle(input, open._id, false, session))
    const chosen = await chooseSeller(input.form, { filialId: open.filialId ? String(open.filialId) : null, carteiraId: input.pessoa.client?.vendedorId ?? null })
    // Sem vendedor disponível, a oportunidade que já existe segue como estava.
    const responsavelId = chosen.ok ? chosen.responsavelId : null
    const companyId = String(open.companyId)
    const assigned = await inTransaction(async (session) => {
        await settle(input, open._id, false, session)
        if (!responsavelId || !chosen.ok) return false
        const result = await Lead.updateOne(
            { _id: open._id, companyId: open.companyId, responsavelId: null, emAndamento: true },
            { $set: { responsavelId, ultimaAtribuicaoEm: input.now }, _auditContext: createAuditContext(LEAD_ADS_ACTOR.id) },
            { session },
        )
        if (result.matchedCount === 0) return false
        await takeTurn(input.form, chosen.turno, session)
        await recordLeadEvent({ companyId, leadId: open._id, tipo: "responsavel", de: null, para: responsavelId, caminho: "meta_lead_ads", userId: null }, session)
        return true
    })
    if (!assigned) return
    await recordAudit({ companyId, userId: LEAD_ADS_ACTOR.id, authId: LEAD_ADS_ACTOR.id, entidade: "Lead", entidadeId: String(open._id), acao: "ATUALIZAR", antes: { responsavelId: null }, depois: { responsavelId } })
    await publishLeadAssigned(open, responsavelId)
}

/** Há oportunidade aberta ou vendedor para uma nova: conferido antes de gravar a pessoa. */
export async function hasDestination(form: ConfiguredForm, { client, contactId }: Pick<ResolvedPerson, "client" | "contactId">): Promise<boolean> {
    if ((client || contactId) && (await findOpenLead(String(form.companyId), { clientId: client?._id ?? null, contactId }))) return true
    const filial = client ? (client.filialId ?? null) : form.configuracao.filialId
    return (await chooseSeller(form, { filialId: filial ? String(filial) : null, carteiraId: client?.vendedorId ?? null })).ok
}

/** `null` = nenhum vendedor configurado pode receber. */
export async function openOpportunity(input: OpenInput): Promise<{ leadId: Types.ObjectId; criado: boolean } | null> {
    const { receipt, pessoa } = input
    const companyId = String(receipt.companyId)
    const key = { clientId: pessoa.client?._id ?? null, contactId: pessoa.contactId }
    for (let attempt = 0; attempt < MAX_TURNS; attempt++) {
        try {
            const open = await findOpenLead(companyId, key)
            if (open) {
                await reuse(input, open)
                return { leadId: open._id, criado: false }
            }
            // O cliente que já existe fica na filial dele.
            const filial = pessoa.client ? (pessoa.client.filialId ?? null) : input.form.configuracao.filialId
            const filialId = filial ? String(filial) : null
            const chosen = await chooseSeller(input.form, { filialId, carteiraId: pessoa.client?.vendedorId ?? null })
            if (!chosen.ok) return null
            const { lead, created } = await createLead({
                companyId,
                etapa: input.form.configuracao.coluna,
                ...key,
                filialId,
                responsavelId: chosen.responsavelId,
                origem: "meta_lead_ads",
                userId: null,
                authId: LEAD_ADS_ACTOR.id,
                juntoCom: async (saved, session) => {
                    await takeTurn(input.form, chosen.turno, session)
                    await settle(input, saved._id, true, session)
                },
            })
            if (created) return { leadId: lead._id, criado: true }
        } catch (error) {
            if (!(error instanceof TurnTakenError)) throw error
            // Outra oportunidade pegou a vez: relê a posição e escolhe de novo.
            const fresh = (await MarketingMetaForm.findById(input.form._id).select("posicaoRodizio").lean()) as Pick<IMarketingMetaForm, "posicaoRodizio"> | null
            input = { ...input, form: { ...input.form, posicaoRodizio: fresh?.posicaoRodizio ?? 0 } }
        }
    }
    throw new Error("Distribuição em disputa: a rotina tenta de novo")
}
