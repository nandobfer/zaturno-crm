import { Types, type ClientSession } from "mongoose"
import { Contact } from "@/lib/db/models/Contact"
import { Lead, type ILead } from "@/lib/db/models/Lead"
import { MarketingMetaForm, type IMarketingMetaForm, type IMetaFormConfig } from "@/lib/db/models/MarketingMetaForm"
import { MarketingMetaReceipt, type IMarketingMetaReceipt, type IMetaPendingField } from "@/lib/db/models/MarketingMetaReceipt"
import { createAuditContext } from "@/lib/db/plugins/audit.plugin"
import { inTransaction } from "@/lib/db/transaction"
import { recordAudit } from "@/lib/audit/record"
import { publishLeadAssigned, recordLeadEvent } from "@/features/funnel/services/lead-access"
import { createLead, findOpenLead } from "@/features/funnel/services/lead-creation-service"
import { getRetentionPolicy } from "../../services/policy-service"
import { LEAD_ADS_ACTOR } from "../constants"
import type { MappedPerson } from "../utils/mapping"
import { recoverableReceipts } from "../utils/retention"
import { chooseSeller } from "./distribution"
import { identifyPerson, type Identity } from "./person"

/**
 * Oportunidade da submissão (ZC-96, 3.9): o contato novo, o lead, a posição do rodízio e a resolução do recebimento são
 * gravados na mesma transação. Parar em qualquer ponto deixa tudo ou nada, então a retomada nunca cria outra
 * oportunidade nem encontra cadastro pela metade. A ficha só é completada depois, com a oportunidade já gravada.
 */

/** Outro executor assumiu, o recebimento foi cancelado no meio ou o prazo dele acabou. */
export class LostReceiptError extends Error {}
class TurnTakenError extends Error {}

const MAX_ATTEMPTS = 5
type ConfiguredForm = IMarketingMetaForm & { configuracao: IMetaFormConfig }
type Identified = Extract<Identity, { ok: true }>

interface OpenInput {
    receipt: IMarketingMetaReceipt
    form: ConfiguredForm
    pessoa: MappedPerson
    /** O que ainda vai para a ficha depois da oportunidade. */
    fichaPendente: IMetaPendingField[]
    camposPendentes: string[]
    at: () => Date
}

export type OpenResult = { ok: true; leadId: Types.ObjectId; criado: boolean } | { ok: false; motivo: Extract<Identity, { ok: false }>["motivo"] | "vendedor_indisponivel" }

/** Condição para gravar: a reserva ainda é desta execução e o prazo, pela política vigente agora, não acabou. */
export async function heldReceipt(receipt: IMarketingMetaReceipt, now: Date) {
    if (!receipt.token) throw new LostReceiptError()
    return { _id: receipt._id, companyId: receipt.companyId, token: receipt.token, ...recoverableReceipts(await getRetentionPolicy(), now) }
}

async function settle({ receipt, form, camposPendentes, fichaPendente, at }: OpenInput, pessoa: Pick<Identified, "client" | "contactId">, leadId: Types.ObjectId, criado: boolean, session?: ClientSession): Promise<void> {
    const now = at()
    const result = await MarketingMetaReceipt.updateOne(
        { ...(await heldReceipt(receipt, now)), leadId: null },
        { $set: { estado: "vinculado", motivo: null, camposPendentes, fichaPendente, leadId, contactId: pessoa.contactId, clientId: pessoa.client?._id ?? null, criado, origemPendente: true, resolvidaEm: now, configuracaoVersao: form.configuracao.versao } },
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
async function reuse(input: OpenInput, pessoa: Identified, open: ILead): Promise<void> {
    if (open.responsavelId) return inTransaction((session) => settle(input, pessoa, open._id, false, session))
    const chosen = await chooseSeller(input.form, { filialId: open.filialId ? String(open.filialId) : null, carteiraId: pessoa.client?.vendedorId ?? null })
    // Sem vendedor disponível, a oportunidade que já existe segue como estava.
    const responsavelId = chosen.ok ? chosen.responsavelId : null
    const companyId = String(open.companyId)
    const assigned = await inTransaction(async (session) => {
        await settle(input, pessoa, open._id, false, session)
        if (!responsavelId || !chosen.ok) return false
        const result = await Lead.updateOne(
            { _id: open._id, companyId: open.companyId, responsavelId: null, emAndamento: true },
            { $set: { responsavelId, ultimaAtribuicaoEm: input.at() }, _auditContext: createAuditContext(LEAD_ADS_ACTOR.id) },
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

async function createContact(_id: Types.ObjectId, companyId: Types.ObjectId, { nome, celular, telefone }: MappedPerson, session?: ClientSession): Promise<void> {
    const contact = new Contact({ _id, companyId, clientId: null, nome: nome!, celular, telefone, whatsappValido: true, origem: "cadastro", filialId: null })
    contact.set("_auditContext", createAuditContext(LEAD_ADS_ACTOR.id))
    await contact.save({ session })
}

export async function openOpportunity(input: OpenInput): Promise<OpenResult> {
    const { receipt } = input
    const companyId = String(receipt.companyId)
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
        const identity = await identifyPerson(companyId, input.pessoa)
        if (!identity.ok) return identity
        const { client } = identity
        const novoContato = !client && !identity.contactId ? new Types.ObjectId() : null
        const pessoa = { ...identity, contactId: identity.contactId ?? novoContato }
        const key = { clientId: client?._id ?? null, contactId: pessoa.contactId }
        try {
            const open = await findOpenLead(companyId, key)
            if (open) {
                await reuse(input, pessoa, open)
                return { ok: true, leadId: open._id, criado: false }
            }
            // O cliente que já existe fica na filial dele.
            const filial = client ? (client.filialId ?? null) : input.form.configuracao.filialId
            const filialId = filial ? String(filial) : null
            const chosen = await chooseSeller(input.form, { filialId, carteiraId: client?.vendedorId ?? null })
            if (!chosen.ok) return { ok: false, motivo: "vendedor_indisponivel" }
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
                    if (novoContato) await createContact(novoContato, receipt.companyId, input.pessoa, session)
                    await takeTurn(input.form, chosen.turno, session)
                    await settle(input, pessoa, saved._id, true, session)
                },
            })
            if (created) return { ok: true, leadId: lead._id, criado: true }
        } catch (error) {
            // Outra oportunidade pegou a vez, ou o mesmo celular acabou de ganhar contato: relê e tenta de novo.
            if (!(error instanceof TurnTakenError) && (error as { code?: number })?.code !== 11000) throw error
            const fresh = (await MarketingMetaForm.findById(input.form._id).select("posicaoRodizio").lean()) as Pick<IMarketingMetaForm, "posicaoRodizio"> | null
            input = { ...input, form: { ...input.form, posicaoRodizio: fresh?.posicaoRodizio ?? 0 } }
        }
    }
    throw new Error("Distribuição em disputa: a rotina tenta de novo")
}
