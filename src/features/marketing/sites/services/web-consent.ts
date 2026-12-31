import { Types, type ClientSession } from "mongoose"
import { DomainError } from "@/lib/auth/company-route"
import { recordAudit } from "@/lib/audit/record"
import { inTransaction } from "@/lib/db/transaction"
import { SYSTEM_USER } from "@/lib/db/plugins/audit.plugin"
import { MarketingConsent, type IMarketingConsent } from "@/lib/db/models/MarketingConsent"
import type { IMarketingSite } from "@/lib/db/models/MarketingSite"
import { MarketingWebManifestation } from "@/lib/db/models/MarketingWebManifestation"
import type { IMarketingSettings } from "@/lib/db/models/MarketingSettings"
import { CONSENT_PURPOSES, type ConsentPurpose } from "../../constants"
import { closeConversions } from "../../conversions/services/conversion-privacy"
import { awaitDepartures } from "../../conversions/services/meta-departure"
import { closeInteractions } from "../../services/consent-effects"
import { closing } from "../../services/consent-service"
import { publishLeadOrigin } from "../../services/events"
import { getRetentionPolicy } from "../../services/policy-service"
import { isCollectionEnabled, loadMarketingSettings } from "../../services/settings-service"
import { newExpiry, type RetentionPolicy } from "../../utils/expiration"
import type { AttributionInput, ConsentProofInput, ConversionSignals, ServerSubmissionInput, VisitInput } from "../schemas"
import { withoutSharedSignals } from "../utils/visits"
import { discardByManifestation } from "./web-privacy"
import { opaqueId, readSigned, signPayload } from "./signing"

/**
 * Consentimento do visitante (ZC-94). O CRM valida a manifestação contra os textos da empresa e devolve um comprovante
 * assinado, com o horário do servidor. Ele autoriza só a origem dos envios que o trazem: nunca a situação geral do
 * contato, porque quem preenche o formulário pode digitar o telefone de outra pessoa.
 */
type Purposes = Partial<Record<ConsentPurpose, number>>
interface ProofPayload {
    /** Site da emissão. */
    s: string
    /** Endereço do site em que a escolha foi feita. */
    o: string
    /** Identificador opaco da manifestação. */
    m: string
    em: string
    f: Purposes
    r: string
}

/** Origem conferida, como fica cifrada no envio até a associação. */
export interface WebAttribution {
    manifestacaoId: string
    manifestadaEm: string
    textos: Purposes
    referencia: string
    visitas: VisitInput[]
    /** Sinais da conversão (ZC-99); envios anteriores não os têm. */
    sinais?: ConversionSignals | null
    /** E-mail do formulário, só com as duas autorizações: os campos somem antes de a origem ser associada. */
    email?: string | null
}

const CLOCK_SKEW_MS = 5 * 60_000

function authorizedPurposes(settings: Pick<IMarketingSettings, "finalidades" | "textos">, input: Pick<ConsentProofInput, "atribuicao" | "compartilhamento" | "textos">): Purposes {
    const granted: Purposes = {}
    for (const finalidade of CONSENT_PURPOSES) {
        if (!input[finalidade] || !settings.finalidades.includes(finalidade)) continue
        const versao = input.textos[finalidade]
        if (!versao || !settings.textos.some((text) => text.finalidade === finalidade && text.versao === versao)) {
            throw new DomainError(422, `Informe a versão do texto apresentado para "${finalidade}"`, "CONSENT_TEXT_UNKNOWN")
        }
        granted[finalidade] = versao
    }
    return granted
}

export interface ConsentProofDto {
    comprovante: string | null
    manifestacaoId: string | null
    manifestadaEm: string
    /** Finalidades que o comprovante cobre de fato: a empresa pode não usar todas as que o visitante aceitou. */
    finalidades: Record<ConsentPurpose, boolean>
}

/** Sem autorização de atribuição, ou com o Marketing desligado, não há comprovante: nada é capturado. */
export async function issueConsentProof(site: Pick<IMarketingSite, "companyId" | "publicId">, input: ConsentProofInput, endereco: string, now = new Date()): Promise<ConsentProofDto> {
    const none = { comprovante: null, manifestacaoId: null, manifestadaEm: now.toISOString(), finalidades: { atribuicao: false, compartilhamento: false } }
    const companyId = String(site.companyId)
    if (!input.atribuicao || !(await isCollectionEnabled(companyId))) return none
    const f = authorizedPurposes(await loadMarketingSettings(companyId), input)
    if (!f.atribuicao) return none
    const payload: ProofPayload = { s: site.publicId, o: endereco, m: opaqueId(), em: now.toISOString(), f, r: input.referencia }
    return { comprovante: signPayload("consentimento", { ...payload }), manifestacaoId: payload.m, manifestadaEm: payload.em, finalidades: { atribuicao: true, compartilhamento: Boolean(f.compartilhamento) } }
}

/** Só visitas posteriores à autorização e anteriores ao recebimento: nada é retroativo. */
const coveredVisits = (visits: readonly VisitInput[], from: Date, now: Date) =>
    visits.filter((visit) => new Date(visit.em) >= from && new Date(visit.em).getTime() <= now.getTime() + CLOCK_SKEW_MS)

function readProof(site: Pick<IMarketingSite, "publicId">, token: string): ProofPayload | null {
    const proof = readSigned<ProofPayload>("consentimento", token)
    return proof?.s === site.publicId ? proof : null
}

/** Endereço em que o comprovante foi emitido: a escolha de um endereço não vale como escolha de outro. */
export const proofAddress = (site: Pick<IMarketingSite, "publicId">, token: string) => readProof(site, token)?.o ?? null

/** Origem trazida pelo script; comprovante inválido descarta só a origem, nunca o envio. */
export function attributionFromProof(site: Pick<IMarketingSite, "publicId">, input: AttributionInput, now: Date): WebAttribution | null {
    const proof = readProof(site, input.comprovante)
    if (!proof?.f.atribuicao) return null
    return { manifestacaoId: proof.m, manifestadaEm: proof.em, textos: proof.f, referencia: proof.r, visitas: coveredVisits(input.visitas, new Date(proof.em), now), sinais: input.sinais ?? null }
}

/** Manifestação declarada pelo servidor do site, com a credencial privada. */
export async function attributionFromServer(site: Pick<IMarketingSite, "companyId" | "publicId">, input: Pick<ServerSubmissionInput, "submissaoId" | "consentimento" | "visitas" | "sinais">, now: Date): Promise<WebAttribution | null> {
    const consent = input.consentimento
    if (!consent?.atribuicao) return null
    const em = new Date(consent.manifestadaEm)
    if (em > now) throw new DomainError(422, "A manifestação não pode estar no futuro", "CONSENT_IN_FUTURE")
    const textos = authorizedPurposes(await loadMarketingSettings(String(site.companyId)), consent)
    if (!textos.atribuicao) return null
    return { manifestacaoId: serverManifestation(site.publicId, input.submissaoId), manifestadaEm: em.toISOString(), textos, referencia: consent.referencia, visitas: coveredVisits(input.visitas ?? [], em, now), sinais: input.sinais ?? null }
}

/** O que pode ser guardado agora: nada com a coleta desligada, e os sinais da Meta só com o compartilhamento em vigor. */
export async function permittedOrigin(companyId: string, origin: WebAttribution): Promise<WebAttribution | null> {
    if (!(await isCollectionEnabled(companyId))) return null
    const { finalidades } = await loadMarketingSettings(companyId)
    if (origin.textos.compartilhamento && finalidades.includes("compartilhamento") && !(await isSharingRevoked(companyId, origin.manifestacaoId))) return origin
    return { ...origin, visitas: origin.visitas.map(withoutSharedSignals), sinais: null }
}

/**
 * Autorização dentro do prazo e sem revogação. Escreve na manifestação, o mesmo registro da revogação: dentro de uma
 * transação, quem conclui depois vê o outro.
 */
export async function lockManifestation(companyId: Types.ObjectId, origin: Pick<WebAttribution, "manifestacaoId" | "manifestadaEm">, policy: RetentionPolicy, now: Date, session?: ClientSession): Promise<boolean> {
    const { venceEm } = newExpiry(policy, "validadeAutorizacao", new Date(origin.manifestadaEm))
    if (venceEm <= now) return false
    const manifestation = (await MarketingWebManifestation.findOneAndUpdate(
        { companyId, manifestacaoId: origin.manifestacaoId },
        { $inc: { usos: 1 }, $setOnInsert: { revogadaEm: null, expiraEm: venceEm } },
        { upsert: true, returnDocument: "after", session },
    ).lean()) as { revogadaEm: Date | null } | null
    return !manifestation?.revogadaEm
}

/** As mesmas finalidades, com os mesmos textos: só assim a escolha de um endereço aceita a origem de outro. */
export const sameChoice = (a: Pick<WebAttribution, "textos">, b: Pick<WebAttribution, "textos">) => a.textos.atribuicao === b.textos.atribuicao && a.textos.compartilhamento === b.textos.compartilhamento

/** Registra a travessia concluída na manifestação do destino. */
export async function recordCrossing(companyId: Types.ObjectId, destino: string, saida: string, session?: ClientSession): Promise<void> {
    await MarketingWebManifestation.updateOne({ companyId, manifestacaoId: destino }, { $addToSet: { travessias: saida } }, { session })
}

/** A manifestação do endereço recebeu, por travessia, a origem de todas estas? */
export async function hasCrossings(companyId: Types.ObjectId, destino: string, saidas: readonly string[]): Promise<boolean> {
    if (saidas.length === 0) return true
    const manifestation = (await MarketingWebManifestation.findOne({ companyId, manifestacaoId: destino }, "travessias").lean()) as { travessias?: string[] } | null
    return saidas.every((id) => manifestation?.travessias?.includes(id))
}

export const serverManifestation = (publicId: string, submissaoId: string) => `api:${publicId}:${submissaoId}`

export async function isManifestationRevoked(companyId: string, manifestacaoId: string): Promise<boolean> {
    return Boolean(await MarketingWebManifestation.exists({ companyId: new Types.ObjectId(companyId), manifestacaoId, revogadaEm: { $ne: null } }))
}

/** O contato retirou só o compartilhamento, diretamente à empresa: vale para todo envio deste comprovante. */
export async function isSharingRevoked(companyId: string, manifestacaoId: string, session?: ClientSession): Promise<boolean> {
    return Boolean(await MarketingWebManifestation.findOne({ companyId: new Types.ObjectId(companyId), manifestacaoId, compartilhamentoRevogadoEm: { $ne: null } }, "_id", { session }).lean())
}

/** Revogação feita no site: bloqueia na hora, mesmo com o Marketing desligado, e repetir não muda nada. */
export async function revokeFromSite(site: Pick<IMarketingSite, "_id" | "companyId" | "publicId">, manifestacaoId: string, now = new Date()): Promise<void> {
    const companyId = String(site.companyId)
    const policy = await getRetentionPolicy()
    const { ids, leads } = await inTransaction(async (session) => {
        const active = (await MarketingConsent.find({ companyId: site.companyId, $or: [{ manifestacaoId }, { manifestacoes: manifestacaoId }], estado: "autorizada" }, "_id", { session }).lean()) as Array<Pick<IMarketingConsent, "_id">>
        const ids = active.map((record) => record._id)
        await discardByManifestation(companyId, manifestacaoId, now, session)
        if (ids.length === 0) return { ids, leads: [] }
        await MarketingConsent.updateMany({ _id: { $in: ids }, companyId: site.companyId, estado: "autorizada" }, { $set: { estado: "revogada", encerramento: closing(policy, now, null) } }, { session })
        const leads = [...(await closeInteractions(companyId, ids, now, session)), ...(await closeConversions(companyId, ids, "autorizacao_encerrada", session))]
        return { ids, leads }
    })
    if (ids.length === 0) return
    await awaitDepartures(site.companyId, { consentIds: ids })
    await recordAudit({ companyId, userId: SYSTEM_USER, entidade: "MarketingAutorizacao", entidadeId: String(ids[0]), acao: "ATUALIZAR", antes: { estado: "autorizada" }, depois: { estado: "revogada", canal: "site", siteId: String(site._id), autorizacoesEncerradas: ids.length } })
    for (const lead of new Map(leads.map((item) => [String(item._id), item])).values()) await publishLeadOrigin(lead)
}

/** Comprovante assinado, ainda que vencido: quem tem o comprovante pode sempre revogar. */
export const manifestationOf = (site: Pick<IMarketingSite, "publicId">, token: string): string | null => readProof(site, token)?.m ?? null
