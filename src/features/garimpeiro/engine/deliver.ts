import { Types } from "mongoose"
import { z } from "zod"
import { Branch } from "@/lib/db/models/Branch"
import { Client } from "@/lib/db/models/Client"
import { Contact } from "@/lib/db/models/Contact"
import { GarimpeiroProspect } from "@/lib/db/models/GarimpeiroProspect"
import { GarimpeiroRun } from "@/lib/db/models/GarimpeiroRun"
import { recordAudit } from "@/lib/audit/record"
import { loggerFor } from "@/lib/logger"
import { clientInputSchema } from "@/features/clients/schemas"
import { buildCustomFieldValuesSchema, customFieldIssues } from "@/features/custom-fields/schemas"
import { createClient } from "@/features/clients/services/client-service"
import { addMemory } from "@/features/clients/services/memory-service"
import { createLead } from "@/features/funnel/services/lead-creation-service"
import { isCompanyMember } from "@/features/users/services/company-members"
import { PlanLimitError } from "@/features/company-plan/services/plan-limits"
import { CLIENT_DATA_FIELDS, CLIENT_MEMORY_MAX, GARIMPEIRO_ACTOR, type ClientDataField } from "../constants"
import { findDuplicate } from "../services/duplicates"
import { releaseQuota, reserveCompanyQuota } from "../services/plan"
import { pickBranchByAddress } from "../utils/branch-by-address"
import { fieldForFreeData, toCustomFieldInput } from "../utils/fillable-fields"
import { normalizeWhatsapp, prospectKey } from "../utils/scoring"
import { firstJevHit } from "../utils/reason-check"
import { discardByReason, refreshTurnReasons } from "./discard"
import { reasonVerdicts } from "./reason-jev"
import type { ClearedCandidate, GarimpeiroTurnState } from "./types"

/**
 * `cadastrar_empresa` do Agente Garimpeiro (ZC-50): a ÚNICA entrega do turno. O servidor confere tudo de novo —
 * candidata aprovada no turno, conferência dos motivos de desqualificação (ZC-66), dados obrigatórios, WhatsApp
 * confirmado, duplicidade e os motivos outra vez — reserva a empresa no plano
 * (três janelas, tudo ou nada), cadastra o cliente PJ (filial pelo endereço) e o lead na coluna de destino (responsável
 * padrão se ainda tiver acesso, senão sem responsável). Falha no meio desfaz o que foi feito e devolve a reserva.
 * Campos personalizados do cliente (ZC-54) entram em `campos`, validados pelo mesmo validador do cadastro ANTES da
 * reserva; o obrigatório da ficha é exigido como os demais obrigatórios.
 */

export const deliverInputSchema = z.object({
    nome: z.string().trim().min(2).max(200).describe("Nome da candidata como foi pontuada"),
    site: z.string().trim().max(300).nullable().describe("Site como foi pontuado (ou null)"),
    dados: z.object(Object.fromEntries(CLIENT_DATA_FIELDS.map((campo) => [campo, z.string().trim().max(200).nullable()])) as Record<ClientDataField, z.ZodNullable<z.ZodString>>).describe("Dados do cadastro por campo (null quando não encontrou)"),
    dadosLivres: z.array(z.object({ id: z.string().max(60), valor: z.string().trim().min(1).max(CLIENT_MEMORY_MAX) })).max(20).describe("Dados livres (id do dado e valor)"),
    campos: z
        .array(z.object({ chave: z.string().trim().min(1).max(40), valores: z.array(z.string().trim().max(500)).max(100) }))
        .max(50)
        .default([])
        .describe("Campos da ficha do cliente (chave e valores; lista múltipla aceita vários, os demais um só). Vazio quando a empresa não tem campos ou não há evidência"),
    memoriasFicha: z.array(z.string().trim().min(3).max(CLIENT_MEMORY_MAX)).min(1).max(5).describe(`Memórias curtas para a ficha do cliente (até ${CLIENT_MEMORY_MAX} caracteres cada)`),
})
export type DeliverInput = z.infer<typeof deliverInputSchema>

type DeliverResult = { ok: true; cliente: string; clientId: string; leadId: string | null; filial: string | null } | { ok: false; erro: string; faltando?: string[]; encerrar?: boolean }

const value = (input: DeliverInput, campo: ClientDataField) => input.dados[campo]?.trim() || null

export function missingRequired(state: Pick<GarimpeiroTurnState, "feature" | "camposFicha">, input: DeliverInput): string[] {
    const filled = new Set(input.campos.filter((item) => item.valores.some((valor) => valor.trim())).map((item) => item.chave))
    // Dado livre configurado que é um campo da ficha (mesma chave ou rótulo) vale como o próprio campo: exige `campos`.
    const asField = new Set<string>()
    const fixed = state.feature.dadosObrigatorios
        .filter((item) => {
            if (item.campo) return !value(input, item.campo)
            const field = fieldForFreeData(state.camposFicha, item)
            if (field) {
                asField.add(field.chave)
                return !filled.has(field.chave)
            }
            return !input.dadosLivres.some((free) => free.id === item.id && free.valor.trim())
        })
        .map((item) => item.rotulo)
    const fields = state.camposFicha.filter((def) => def.obrigatorio && !asField.has(def.chave) && !filled.has(def.chave)).map((def) => def.rotulo)
    return [...fixed, ...fields]
}

/**
 * Campos personalizados do cliente (ZC-54): convertidos e validados contra os campos preenchíveis do turno pelo mesmo
 * validador do cadastro. Recusa (antes de qualquer gravação) chave desconhecida, valor fora das opções ou inválido e
 * dado livre que é campo da ficha. Sem nada enviado, devolve `null` (o cadastro segue sem `campos`).
 */
export function customFieldValues(state: Pick<GarimpeiroTurnState, "feature" | "camposFicha">, input: DeliverInput): { ok: true; campos: Record<string, unknown> | null } | { ok: false; erro: string } {
    const items = [...state.feature.dadosObrigatorios, ...state.feature.dadosOpcionais]
    for (const free of input.dadosLivres) {
        const field = fieldForFreeData(state.camposFicha, { id: free.id, rotulo: items.find((item) => item.id === free.id)?.rotulo })
        if (field) return { ok: false, erro: `${field.rotulo} é um campo da ficha: envie em \`campos\` (chave \`${field.chave}\`), não em dados livres` }
    }
    const converted = toCustomFieldInput(state.camposFicha, input.campos)
    if (!converted.ok) return converted
    const parsed = buildCustomFieldValuesSchema(state.camposFicha).safeParse(converted.campos)
    if (!parsed.success) return { ok: false, erro: Object.values(customFieldIssues(parsed.error))[0] ?? "Campos da ficha inválidos" }
    const campos = Object.fromEntries(Object.entries(parsed.data).filter(([, valor]) => valor !== null))
    return { ok: true, campos: Object.keys(campos).length ? campos : null }
}

/**
 * Dados livres viram memórias da ficha no formato "rótulo: valor" (até 160 caracteres). Valor que não cabe com o
 * rótulo é recusado com a medida certa, antes de qualquer gravação — nunca cortado em silêncio.
 */
export function freeDataNotes(state: Pick<GarimpeiroTurnState, "feature">, input: DeliverInput): { ok: true; notas: string[] } | { ok: false; erro: string } {
    const items = [...state.feature.dadosObrigatorios, ...state.feature.dadosOpcionais]
    const notas: string[] = []
    for (const free of input.dadosLivres) {
        const rotulo = items.find((item) => item.id === free.id)?.rotulo ?? "Dado"
        const nota = `${rotulo}: ${free.valor}`
        if (nota.length > CLIENT_MEMORY_MAX) return { ok: false, erro: `O dado "${rotulo}" passa do limite da ficha: resuma o valor em até ${CLIENT_MEMORY_MAX - rotulo.length - 2} caracteres e cadastre de novo` }
        notas.push(nota)
    }
    return { ok: true, notas }
}

async function removeClient(state: GarimpeiroTurnState, clientId: string): Promise<void> {
    await Contact.deleteMany({ companyId: state.companyId, clientId })
    await Client.deleteOne({ _id: clientId, companyId: state.companyId })
    await recordAudit({ companyId: state.companyId, userId: GARIMPEIRO_ACTOR, authId: GARIMPEIRO_ACTOR, entidade: "Cliente", entidadeId: clientId, acao: "EXCLUIR", antes: { motivo: "O lead do cliente garimpado não foi criado: o cadastro foi desfeito" } })
}

/**
 * Motivos no momento do cadastro (ZC-66), antes da reserva: relidos agora (motivo novo que a conferência não cobriu →
 * conferir de novo) e, com o JEV ligado, a conferência final sobre o texto que o próprio agente escreveu (resumos,
 * memórias da ficha e dados livres). Encaixe → descarte registrado com o motivo; nada é gravado no CRM.
 */
async function reasonCheckAtDelivery(state: GarimpeiroTurnState, input: DeliverInput, resumo: string, cleared: ClearedCandidate | undefined, notas: string[]): Promise<DeliverResult | null> {
    const motivos = await refreshTurnReasons(state)
    if (!motivos.length) return null
    const checked = new Set(cleared?.motivos ?? [])
    if (motivos.some((item) => !checked.has(item.id))) {
        state.cleared.delete(prospectKey(input.nome, input.site))
        return { ok: false, erro: "A lista de motivos de desqualificação mudou durante a execução: confira os motivos de novo com conferir_motivos antes de cadastrar" }
    }
    const texto = [cleared?.resumo, resumo, ...input.memoriasFicha, ...notas].filter((part): part is string => Boolean(part?.trim())).join("\n")
    const hit = firstJevHit(motivos, await reasonVerdicts(state, texto, motivos))
    if (!hit) return null
    await discardByReason(state, { nome: input.nome, site: input.site, motivoId: hit.id, detalhe: "Conferência final no cadastro: o avaliador independente reconheceu o motivo no que foi escrito sobre a candidata" })
    loggerFor({ companyId: state.companyId, module: "garimpeiro", runId: String(state.runId) }).info({ motivoId: hit.id }, "[garimpeiro] Cadastro recusado por motivo de desqualificação")
    return { ok: false, erro: `A candidata se encaixa no motivo "${hit.texto}": o descarte foi registrado; siga para a próxima candidata` }
}

export async function deliverCompany(state: GarimpeiroTurnState, input: DeliverInput): Promise<DeliverResult> {
    const log = loggerFor({ companyId: state.companyId, module: "garimpeiro", runId: String(state.runId) })
    if (state.delivered) return { ok: false, erro: "Esta execução já entregou uma empresa: grave os aprendizados e encerre o turno", encerrar: true }
    if (state.signal.aborted) return { ok: false, erro: "O tempo do turno acabou", encerrar: true }
    const key = prospectKey(input.nome, input.site)
    const candidate = state.approved.get(key)
    if (!candidate) return { ok: false, erro: "Pontue a candidata com pontuar_candidata (e atinja a mínima) antes de cadastrar, com o mesmo nome e site" }
    const cleared = state.cleared.get(key)
    if (state.motivos.length && !cleared) return { ok: false, erro: "Confira os motivos de desqualificação com conferir_motivos antes de cadastrar, com o mesmo nome e site" }
    const faltando = missingRequired(state, input)
    if (faltando.length) return { ok: false, erro: "Faltam dados obrigatórios", faltando }
    const livres = freeDataNotes(state, input)
    if (!livres.ok) return { ok: false, erro: livres.erro }
    const campos = customFieldValues(state, input)
    if (!campos.ok) return { ok: false, erro: campos.erro }
    const whatsappRaw = value(input, "whatsapp")
    const whatsapp = whatsappRaw ? normalizeWhatsapp(whatsappRaw) : null
    if (whatsappRaw && (!whatsapp || !state.validWhatsapp.has(whatsapp))) return { ok: false, erro: "Confirme o WhatsApp com verificar_whatsapp antes de cadastrar (número não confirmado)" }
    const duplicate = await findDuplicate(state.companyId, { nome: input.nome, site: input.site, cnpj: value(input, "cnpj"), whatsapp })
    if (duplicate) return { ok: false, erro: duplicate }
    const barred = await reasonCheckAtDelivery(state, input, candidate.resumo, cleared, livres.notas)
    if (barred) return barred

    const nomeFantasia = value(input, "nomeFantasia") ?? input.nome
    const parsed = clientInputSchema.safeParse({
        tipoPessoa: "pj",
        documento: value(input, "cnpj"),
        razaoSocial: value(input, "razaoSocial") ?? "",
        nomeFantasia,
        cidade: value(input, "cidade") ?? "",
        uf: (value(input, "uf") ?? "").toUpperCase(),
        filialId: null,
        vendedorId: null,
        email: value(input, "email"),
        endereco: value(input, "logradouro") ? { logradouro: value(input, "logradouro") ?? "", complemento: value(input, "complemento") ?? "", bairro: value(input, "bairro") ?? "", cep: value(input, "cep") ?? "" } : null,
        contatos: whatsapp ? [{ nome: nomeFantasia.slice(0, 120), cargo: "", celular: whatsapp, principal: true }] : [],
        ...(campos.campos ? { campos: campos.campos } : {}),
    })
    if (!parsed.success) return { ok: false, erro: `Dados inválidos para o cadastro: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}` }

    let reservation
    try {
        reservation = await reserveCompanyQuota(state.companyId)
    } catch (error) {
        if (error instanceof PlanLimitError) return { ok: false, erro: error.message, encerrar: true }
        throw error
    }
    const branches = (await Branch.find({ companyId: state.companyId, ativa: true }).select("_id cidade uf ativa").lean()) as Array<{ _id: Types.ObjectId; cidade?: string; uf?: string; ativa: boolean }>
    const filialId = pickBranchByAddress(
        branches.map((branch) => ({ id: String(branch._id), cidade: branch.cidade, uf: branch.uf, ativa: branch.ativa })),
        { cidade: parsed.data.cidade, uf: parsed.data.uf },
    )
    let clientId: string
    try {
        const client = await createClient(state.ctx, { ...parsed.data, filialId }, { allowNoBranch: true, garimpagem: { runId: String(state.runId), em: new Date() } })
        clientId = client.id
        state.sideEffects = true
    } catch (error) {
        await releaseQuota(reservation)
        log.warn({ err: error }, "[garimpeiro] Cadastro do cliente garimpado recusado")
        return { ok: false, erro: error instanceof Error ? error.message : "O cadastro do cliente foi recusado" }
    }

    const responsavelId = state.settings.responsavelId && (await isCompanyMember(state.companyId, String(state.settings.responsavelId))) ? String(state.settings.responsavelId) : null
    let leadId: string | null = null
    try {
        const { lead } = await createLead({
            companyId: state.companyId,
            etapa: state.settings.colunaDestino!,
            clientId,
            filialId,
            responsavelId,
            origem: "garimpeiro",
            garimpagemRunId: state.runId,
            userId: null,
            authId: GARIMPEIRO_ACTOR,
        })
        leadId = String(lead._id)
    } catch (error) {
        log.error({ err: error, clientId }, "[garimpeiro] Lead do cliente garimpado não criado: desfazendo o cadastro")
        await removeClient(state, clientId).catch((undo: unknown) => log.error({ err: undo, clientId }, "[garimpeiro] Falha ao desfazer o cadastro"))
        await releaseQuota(reservation)
        return { ok: false, erro: "O lead não pôde ser criado no funil: o cadastro foi desfeito" }
    }

    const notas = [...input.memoriasFicha, ...livres.notas]
    for (const texto of notas) {
        await addMemory(state.ctx, clientId, texto).catch((error: unknown) => log.warn({ err: error, clientId }, "[garimpeiro] Memória da ficha não gravada"))
    }
    await GarimpeiroProspect.updateOne(
        { companyId: new Types.ObjectId(state.companyId), chave: key },
        { $set: { nome: input.nome, site: input.site, resultado: "entregue", motivo: null, detalhe: null, runId: state.runId, em: new Date() } },
        { upsert: true },
    )
    await GarimpeiroRun.updateOne({ _id: state.runId, "candidatas.nome": candidate.nome }, { $set: { "candidatas.$.entregue": true } })
    await GarimpeiroRun.updateOne({ _id: state.runId }, { $set: { filialId: filialId ? new Types.ObjectId(filialId) : null } })
    state.delivered = { clientId, leadId, nome: nomeFantasia }
    log.info({ clientId, leadId, filialId }, "[garimpeiro] Empresa entregue")
    return { ok: true, cliente: nomeFantasia, clientId, leadId, filial: filialId }
}
