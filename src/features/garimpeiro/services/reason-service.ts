import { Types } from "mongoose"
import { z } from "zod"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { GarimpeiroReason, type IGarimpeiroReason } from "@/lib/db/models/GarimpeiroReason"
import { Lead } from "@/lib/db/models/Lead"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { recordAudit } from "@/lib/audit/record"
import { generateAi } from "@/lib/ai/generate"
import { loggerFor } from "@/lib/logger"
import { fallbackChoices } from "@/features/ai/schemas"
import { loadAiFeature } from "@/features/ai/server/settings"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { GARIMPEIRO_ACTOR, GARIMPEIRO_REASON_AUDIT_ENTITY, GARIMPEIRO_REASONS_EVENT, REASONS_LIST_MAX, REASON_TEXT_MAX } from "../constants"
import type { ReasonInput } from "../schemas"
import type { GarimpeiroReasonDto } from "../types"
import { reasonTextRegex } from "../utils/reason-text"
import { prospectKey } from "../utils/scoring"
import { publishGarimpeiroEvent } from "./events"
import { assertCanConfigure, assertCanView } from "./settings-service"

/**
 * Motivos de desqualificação do Agente Garimpeiro (ZC-50): a fonte única que o agente consulta para não trazer empresas
 * parecidas. Nascem do cadastro manual (ZC-52) ou de uma desqualificação no funil. Arquivar tira o motivo do prompt mas
 * não devolve as empresas já barradas. A redação e a deduplicação dos motivos nascidos no funil rodam depois da
 * resposta (uso "Resumo"); se a IA falhar, fica o texto da pessoa.
 */

const reasonDto = (reason: IGarimpeiroReason, names: Map<string, string>): GarimpeiroReasonDto => ({
    id: String(reason._id),
    texto: reason.texto,
    textoOriginal: reason.textoOriginal ?? null,
    origem: reason.origem,
    autor: reason.autorId === GARIMPEIRO_ACTOR ? "Agente Garimpeiro" : (names.get(reason.autorId) ?? null),
    criadoEm: new Date(reason.criadoEm).toISOString(),
    arquivado: reason.arquivado,
    barradas: reason.barradas ?? 0,
})

export async function listReasons(ctx: CompanyContext, options: { incluirArquivados?: boolean } = {}): Promise<GarimpeiroReasonDto[]> {
    assertCanView(ctx)
    return readReasons(ctx.companyId, options)
}

/** Motivos ativos para o diálogo "Desqualificar" do funil (a rota exige `funnel.move` ou `funnel.mark_lost`). */
export const listActiveReasonsForFunnel = (ctx: CompanyContext) => readReasons(ctx.companyId, {})

async function readReasons(companyId: string, options: { incluirArquivados?: boolean }): Promise<GarimpeiroReasonDto[]> {
    await dbConnect()
    const ctx = { companyId }
    const rows = (await GarimpeiroReason.find({ companyId: new Types.ObjectId(ctx.companyId), mescladoEm: null, ...(options.incluirArquivados ? {} : { arquivado: false }) })
        .sort({ arquivado: 1, criadoEm: -1 })
        .limit(REASONS_LIST_MAX)
        .lean()) as IGarimpeiroReason[]
    const names = await userDisplayNames([...new Set(rows.map((row) => row.autorId).filter((id) => Types.ObjectId.isValid(id)))])
    return rows.map((row) => reasonDto(row, names))
}

export async function setReasonArchived(ctx: CompanyContext, reasonId: string, arquivado: boolean): Promise<GarimpeiroReasonDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    if (!Types.ObjectId.isValid(reasonId)) throw new DomainError(404, "Motivo não encontrado", "NOT_FOUND")
    const reason = (await GarimpeiroReason.findOne({ _id: reasonId, companyId: new Types.ObjectId(ctx.companyId), mescladoEm: null }).lean()) as IGarimpeiroReason | null
    if (!reason) throw new DomainError(404, "Motivo não encontrado", "NOT_FOUND")
    if (reason.arquivado !== arquivado) {
        await GarimpeiroReason.updateOne({ _id: reason._id }, { $set: { arquivado, arquivadoEm: arquivado ? new Date() : null } })
        await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_REASON_AUDIT_ENTITY, entidadeId: reasonId, acao: "ATUALIZAR", antes: { arquivado: reason.arquivado }, depois: { arquivado, texto: reason.texto } })
        await publishGarimpeiroEvent(ctx.companyId, GARIMPEIRO_REASONS_EVENT, {})
    }
    return listReasons(ctx, { incluirArquivados: true })
}

// ── Cadastro e edição manual (ZC-52) ───────────────────────────────────────────

const DUPLICATE_MESSAGE = "Esse motivo já está cadastrado"

/** Texto repetido de um motivo ativo (não arquivado nem mesclado) → 409 com o erro no campo e o id do existente. */
async function assertTextAvailable(companyId: string, texto: string, exceptId?: Types.ObjectId): Promise<void> {
    const existing = (await GarimpeiroReason.findOne({ companyId: new Types.ObjectId(companyId), arquivado: false, mescladoEm: null, texto: reasonTextRegex(texto), ...(exceptId ? { _id: { $ne: exceptId } } : {}) }).lean()) as IGarimpeiroReason | null
    if (existing) throw new DomainError(409, DUPLICATE_MESSAGE, "REASON_ALREADY_EXISTS", { fieldErrors: [{ field: "texto", reason: DUPLICATE_MESSAGE }], motivoId: String(existing._id) })
}

/**
 * Cadastra um motivo à mão (tela, MCP e Agente Assistente), sem esperar uma desqualificação. O texto da pessoa é
 * intencional e final: NÃO passa pela redação da IA (`refineReason` é só dos motivos nascidos no funil).
 */
export async function createReasonManually(ctx: CompanyContext, input: ReasonInput): Promise<GarimpeiroReasonDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const texto = input.texto.trim()
    await assertTextAvailable(ctx.companyId, texto)
    const created = await GarimpeiroReason.create({ companyId: new Types.ObjectId(ctx.companyId), texto, textoOriginal: null, origem: "pessoa", autorId: ctx.auth.userId, criadoEm: new Date(), barradas: 0 })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_REASON_AUDIT_ENTITY, entidadeId: String(created._id), acao: "CRIAR", depois: { texto, origem: "pessoa" } })
    await publishGarimpeiroEvent(ctx.companyId, GARIMPEIRO_REASONS_EVENT, {})
    return listReasons(ctx, { incluirArquivados: true })
}

/**
 * Edita o texto de um motivo (arquivado ou não; mesclado nunca). A origem não muda; no motivo redigido pelo agente,
 * o texto anterior vai para `textoOriginal` se ele estiver vazio. Os leads já barrados passam a mostrar o texto novo.
 */
export async function updateReasonText(ctx: CompanyContext, reasonId: string, input: string): Promise<GarimpeiroReasonDto[]> {
    await assertCanConfigure(ctx)
    await dbConnect()
    if (!Types.ObjectId.isValid(reasonId)) throw new DomainError(404, "Motivo não encontrado", "NOT_FOUND")
    const company = new Types.ObjectId(ctx.companyId)
    const reason = (await GarimpeiroReason.findOne({ _id: reasonId, companyId: company, mescladoEm: null }).lean()) as IGarimpeiroReason | null
    if (!reason) throw new DomainError(404, "Motivo não encontrado", "NOT_FOUND")
    const texto = input.trim()
    if (texto === reason.texto) return listReasons(ctx, { incluirArquivados: true })
    await assertTextAvailable(ctx.companyId, texto, reason._id)
    const keepOriginal = reason.origem === "agente" && !reason.textoOriginal
    await GarimpeiroReason.updateOne({ _id: reason._id }, { $set: { texto, ...(keepOriginal ? { textoOriginal: reason.texto } : {}) } })
    await Lead.updateMany({ companyId: company, "garimpagem.desqualificacao.motivoId": reason._id }, { $set: { "garimpagem.desqualificacao.texto": texto } })
    await recordAudit({ companyId: ctx.companyId, userId: ctx.auth.userId, authId: ctx.auth.authId, entidade: GARIMPEIRO_REASON_AUDIT_ENTITY, entidadeId: reasonId, acao: "ATUALIZAR", antes: { texto: reason.texto }, depois: { texto } })
    await publishGarimpeiroEvent(ctx.companyId, GARIMPEIRO_REASONS_EVENT, {})
    return listReasons(ctx, { incluirArquivados: true })
}

// ── Redação e deduplicação (depois da resposta) ────────────────────────────────────

const refineSchema = z.object({ texto: z.string().trim().min(3).max(REASON_TEXT_MAX), igualA: z.string().nullable() })

export const REFINE_INSTRUCTIONS = `Você organiza os motivos pelos quais uma empresa garimpada foi desqualificada (não serve como cliente).
Receba o motivo novo escrito por uma pessoa e a lista dos motivos existentes (id e texto).
- Se o motivo novo tem o MESMO sentido de um existente, responda com o id dele em "igualA".
- Senão, reescreva o motivo novo como regra curta e geral (até ${REASON_TEXT_MAX} caracteres), em português do Brasil, que sirva para reconhecer empresas parecidas, e responda "igualA": null.
Responda SOMENTE um JSON: {"texto": "...", "igualA": "<id ou null>"}.`

export function parseRefinement(text: string, existingIds: ReadonlySet<string>): { texto: string; igualA: string | null } | null {
    const raw = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim()
    try {
        const parsed = refineSchema.safeParse(JSON.parse(raw))
        if (!parsed.success) return null
        return { texto: parsed.data.texto, igualA: parsed.data.igualA && existingIds.has(parsed.data.igualA) ? parsed.data.igualA : null }
    } catch {
        return null
    }
}

/** Mescla o rascunho num motivo existente: os vínculos (leads e clientes barrados) passam para o existente. */
async function mergeInto(companyId: string, draft: IGarimpeiroReason, target: IGarimpeiroReason): Promise<void> {
    const company = new Types.ObjectId(companyId)
    await Lead.updateMany({ companyId: company, "garimpagem.desqualificacao.motivoId": draft._id }, { $set: { "garimpagem.desqualificacao.motivoId": target._id, "garimpagem.desqualificacao.texto": target.texto } })
    await Client.updateMany({ companyId: company, "garimpagem.barrada.motivoId": draft._id }, { $set: { "garimpagem.barrada.motivoId": target._id } })
    await GarimpeiroProspect.updateMany({ companyId: company, motivoId: draft._id }, { $set: { motivoId: target._id } })
    await GarimpeiroReason.updateOne({ _id: target._id }, { $inc: { barradas: draft.barradas ?? 0 } })
    await GarimpeiroReason.updateOne({ _id: draft._id }, { $set: { mescladoEm: new Date(), mescladoNo: target._id } })
    await recordAudit({ companyId, userId: GARIMPEIRO_ACTOR, authId: GARIMPEIRO_ACTOR, entidade: GARIMPEIRO_REASON_AUDIT_ENTITY, entidadeId: String(draft._id), acao: "ATUALIZAR", antes: { texto: draft.texto }, depois: { mescladoNo: String(target._id), texto: target.texto } })
}

export async function refineReason(companyId: string, reasonId: string): Promise<"merged" | "rewritten" | "kept"> {
    const log = loggerFor({ companyId, module: "garimpeiro" })
    await dbConnect()
    const draft = (await GarimpeiroReason.findOne({ _id: reasonId, companyId: new Types.ObjectId(companyId), origem: "pessoa", mescladoEm: null }).lean()) as IGarimpeiroReason | null
    if (!draft) return "kept"
    const { settings } = await loadAiFeature("summary")
    if (!settings.enabled || !settings.provider || !settings.model) return "kept"
    const others = (await GarimpeiroReason.find({ companyId: new Types.ObjectId(companyId), _id: { $ne: draft._id }, arquivado: false, mescladoEm: null }).sort({ criadoEm: -1 }).limit(150).lean()) as IGarimpeiroReason[]
    const result = await generateAi({
        provider: settings.provider,
        model: settings.model,
        variant: settings.variant,
        temperature: settings.temperature,
        maxOutputTokens: settings.maxOutputTokens,
        fallbacks: fallbackChoices(settings.fallbacks),
        instructions: REFINE_INSTRUCTIONS,
        prompt: JSON.stringify({ novo: draft.texto, existentes: others.map((item) => ({ id: String(item._id), texto: item.texto })) }),
        timeoutMs: 30_000,
        usage: { feature: "garimpeiro", companyId },
    })
    if (!result.ok) {
        log.warn({ reasonId, err: result.error }, "[garimpeiro] Redação do motivo falhou: fica o texto da pessoa")
        return "kept"
    }
    const refined = parseRefinement(result.text, new Set(others.map((item) => String(item._id))))
    if (!refined) return "kept"
    if (refined.igualA) {
        await mergeInto(companyId, draft, others.find((item) => String(item._id) === refined.igualA)!)
        await publishGarimpeiroEvent(companyId, GARIMPEIRO_REASONS_EVENT, {})
        return "merged"
    }
    // `texto: draft.texto`: se a pessoa editou o motivo enquanto a IA redigia, a edição manual vale (ZC-52).
    const updated = await GarimpeiroReason.updateOne({ _id: draft._id, origem: "pessoa", mescladoEm: null, texto: draft.texto }, { $set: { texto: refined.texto, textoOriginal: draft.texto, origem: "agente" } })
    if (!updated.modifiedCount) return "kept"
    await Lead.updateMany({ companyId: new Types.ObjectId(companyId), "garimpagem.desqualificacao.motivoId": draft._id }, { $set: { "garimpagem.desqualificacao.texto": refined.texto } })
    await recordAudit({ companyId, userId: GARIMPEIRO_ACTOR, authId: GARIMPEIRO_ACTOR, entidade: GARIMPEIRO_REASON_AUDIT_ENTITY, entidadeId: String(draft._id), acao: "ATUALIZAR", antes: { texto: draft.texto }, depois: { texto: refined.texto, origem: "agente" } })
    await publishGarimpeiroEvent(companyId, GARIMPEIRO_REASONS_EVENT, {})
    return "rewritten"
}

// ── Leitura para o turno do agente (ZC-66) ─────────────────────────────────────────

/** Teto de motivos ativos levados ao turno (prompt, conferência e cadastro). */
export const TURN_REASONS_MAX = 200
export const REASON_EXAMPLES_MAX = 3
const EXAMPLE_SIGNAL_MAX = 120
const EXAMPLE_SCAN_MAX = 1_000

export interface ReasonExample {
    nome: string
    sinal: string | null
}

/** Motivos ativos (não arquivados nem mesclados), do mais recente: a lista que o turno confere. */
export async function activeReasonRefs(companyId: string): Promise<Array<{ id: string; texto: string }>> {
    await dbConnect()
    const rows = (await GarimpeiroReason.find({ companyId: new Types.ObjectId(companyId), arquivado: false, mescladoEm: null }).sort({ criadoEm: -1 }).limit(TURN_REASONS_MAX).select("texto").lean()) as Array<{ _id: Types.ObjectId; texto: string }>
    return rows.map((row) => ({ id: String(row._id), texto: row.texto }))
}

/**
 * Até 3 empresas já barradas por motivo, da mais recente e sem repetir o nome: leads desqualificados no funil (nome do
 * cliente) e candidatas descartadas pelo agente com aquele motivo (nome e o detalhe do descarte como sinal).
 */
export async function reasonExamples(companyId: string, ids: readonly string[]): Promise<Map<string, ReasonExample[]>> {
    const result = new Map<string, ReasonExample[]>()
    const valid = ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id))
    if (!valid.length) return result
    await dbConnect()
    const company = new Types.ObjectId(companyId)
    const [leads, prospects] = await Promise.all([
        Lead.find({ companyId: company, "garimpagem.desqualificacao.motivoId": { $in: valid } })
            .sort({ "garimpagem.desqualificacao.em": -1 })
            .limit(EXAMPLE_SCAN_MAX)
            .select("clientId garimpagem.desqualificacao.motivoId garimpagem.desqualificacao.em")
            .lean() as Promise<Array<{ clientId?: Types.ObjectId | null; garimpagem?: { desqualificacao?: { motivoId: Types.ObjectId; em: Date } | null } | null }>>,
        GarimpeiroProspect.find({ companyId: company, resultado: "descartada", motivoId: { $in: valid } }).sort({ em: -1 }).limit(EXAMPLE_SCAN_MAX).select("nome detalhe motivoId em").lean(),
    ])
    const clientIds = leads.map((row) => row.clientId).filter((id): id is Types.ObjectId => Boolean(id))
    const clients = clientIds.length ? ((await Client.find({ companyId: company, _id: { $in: clientIds } }).select("razaoSocial nomeFantasia").lean()) as Array<{ _id: Types.ObjectId; razaoSocial: string; nomeFantasia?: string | null }>) : []
    const names = new Map(clients.map((row) => [String(row._id), row.nomeFantasia || row.razaoSocial]))
    const entries = [
        ...leads.flatMap((row) => {
            const item = row.garimpagem?.desqualificacao
            const nome = row.clientId ? names.get(String(row.clientId)) : undefined
            return item && nome ? [{ motivoId: String(item.motivoId), em: new Date(item.em).getTime(), nome, sinal: null }] : []
        }),
        ...prospects.map((row) => ({ motivoId: String(row.motivoId), em: new Date(row.em).getTime(), nome: row.nome, sinal: row.detalhe?.trim() ? row.detalhe.trim().slice(0, EXAMPLE_SIGNAL_MAX) : null })),
    ].sort((a, b) => b.em - a.em)
    const seen = new Set<string>()
    for (const entry of entries) {
        const list = result.get(entry.motivoId) ?? []
        const key = `${entry.motivoId}:${prospectKey(entry.nome)}`
        if (list.length >= REASON_EXAMPLES_MAX || seen.has(key)) continue
        seen.add(key)
        list.push({ nome: entry.nome, sinal: entry.sinal })
        result.set(entry.motivoId, list)
    }
    return result
}

/** Texto de cada motivo pelo id (arquivado vale; mesclado vale o texto do motivo que o absorveu). */
export async function reasonTexts(companyId: string, ids: readonly string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => Types.ObjectId.isValid(id))
    const result = new Map<string, string>()
    if (!valid.length) return result
    await dbConnect()
    const company = new Types.ObjectId(companyId)
    const rows = (await GarimpeiroReason.find({ companyId: company, _id: { $in: valid } }).select("texto mescladoNo").lean()) as Array<{ _id: Types.ObjectId; texto: string; mescladoNo?: Types.ObjectId | null }>
    const targets = rows.map((row) => row.mescladoNo).filter((id): id is Types.ObjectId => Boolean(id))
    const merged = targets.length ? ((await GarimpeiroReason.find({ companyId: company, _id: { $in: targets } }).select("texto").lean()) as Array<{ _id: Types.ObjectId; texto: string }>) : []
    const mergedText = new Map(merged.map((row) => [String(row._id), row.texto]))
    for (const row of rows) result.set(String(row._id), (row.mescladoNo && mergedText.get(String(row.mescladoNo))) || row.texto)
    return result
}
