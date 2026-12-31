import type { IMetaFormDisclaimer, IMetaFormQuestion } from "@/lib/db/models/MarketingMetaForm"
import { REQUIRED_SCOPES } from "../constants"
import { leadGraph, leadGraphList, type LeadGraphResult } from "./client"

/** Operações da Graph usadas pelos formulários (ZC-96). Todo id sai como texto. */

interface App {
    appId: string
    appSecret: string
}

export interface AuthorizedPage {
    id: string
    nome: string
    token: string
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "")
const textOrNull = (value: unknown): string | null => text(value) || null

/** Código da Meta → token. Tenta o de longa duração: o token de página herda a validade dele. */
export async function exchangeLeadAdsCode(code: string, app: App): Promise<LeadGraphResult<string>> {
    const credentials = { client_id: app.appId, client_secret: app.appSecret }
    const first = await leadGraph<{ access_token?: string }>("oauth/access_token", { label: "Trocar código", query: { ...credentials, code } })
    if (!first.ok) return first
    const token = text(first.data.access_token)
    if (!token) return { ok: false, falha: "temporaria" }
    const extended = await leadGraph<{ access_token?: string }>("oauth/access_token", { label: "Estender acesso", query: { ...credentials, grant_type: "fb_exchange_token", fb_exchange_token: token } })
    return { ok: true, data: (extended.ok && text(extended.data.access_token)) || token }
}

/** Permissões exigidas que a pessoa não concedeu. */
export async function missingScopes(token: string, app: App): Promise<LeadGraphResult<string[]>> {
    const result = await leadGraph<{ data?: { scopes?: string[] } }>("debug_token", { label: "Conferir permissões", query: { input_token: token, access_token: `${app.appId}|${app.appSecret}` } })
    if (!result.ok) return result
    const granted = new Set(result.data.data?.scopes ?? [])
    return { ok: true, data: REQUIRED_SCOPES.filter((scope) => !granted.has(scope)) }
}

export async function listAuthorizedPages(token: string): Promise<LeadGraphResult<AuthorizedPage[]>> {
    const result = await leadGraphList<{ id?: unknown; name?: unknown; access_token?: unknown }>("me/accounts", { label: "Listar páginas", token, query: { fields: "id,name,access_token" } })
    if (!result.ok) return result
    return { ok: true, data: result.data.map((item) => ({ id: text(item.id), nome: text(item.name) || "Página sem nome", token: text(item.access_token) })).filter((item) => item.id && item.token) }
}

/** Campos do webhook que o app já assina na página (`null` = o app não está instalado nela). */
export async function subscribedFields(pageId: string, token: string, appId: string): Promise<LeadGraphResult<string[] | null>> {
    const result = await leadGraphList<{ id?: unknown; subscribed_fields?: string[] }>(`${pageId}/subscribed_apps`, { label: "Conferir assinatura", token })
    if (!result.ok) return result
    const own = result.data.find((item) => text(item.id) === appId)
    return { ok: true, data: own ? (own.subscribed_fields ?? []) : null }
}

/** Assinar substitui a lista inteira do app na página: os campos que já existiam vão junto. */
export async function subscribeLeadgen(pageId: string, token: string, appId: string): Promise<LeadGraphResult<boolean>> {
    const before = await subscribedFields(pageId, token, appId)
    if (!before.ok) return before
    if (before.data?.includes("leadgen")) return { ok: true, data: true }
    const saved = await leadGraph(`${pageId}/subscribed_apps`, { label: "Assinar formulários", method: "POST", token, query: { subscribed_fields: [...(before.data ?? []), "leadgen"].join(",") } })
    if (!saved.ok) return saved
    const after = await subscribedFields(pageId, token, appId)
    return after.ok ? { ok: true, data: Boolean(after.data?.includes("leadgen")) } : after
}

/** Tira só o `leadgen`; os outros campos assinados pelo app continuam. */
export async function unsubscribeLeadgen(pageId: string, token: string, appId: string): Promise<void> {
    const current = await subscribedFields(pageId, token, appId)
    if (!current.ok || !current.data?.includes("leadgen")) return
    const rest = current.data.filter((field) => field !== "leadgen")
    await leadGraph(`${pageId}/subscribed_apps`, { label: "Encerrar assinatura", token, ...(rest.length ? { method: "POST" as const, query: { subscribed_fields: rest.join(",") } } : { method: "DELETE" as const }) })
}

export interface MetaFormStructure {
    formId: string
    nome: string
    situacaoMeta: string
    perguntas: IMetaFormQuestion[]
    avisos: IMetaFormDisclaimer[]
}

interface RawForm {
    id?: unknown
    name?: unknown
    status?: unknown
    questions?: Array<{ key?: unknown; label?: unknown; type?: unknown; options?: Array<{ key?: unknown; value?: unknown }> }>
    legal_content?: { custom_disclaimer?: { checkboxes?: Array<{ key?: unknown; text?: unknown; is_checked_by_default?: unknown }> } }
}

const FORM_FIELDS = "id,name,status,questions,legal_content{custom_disclaimer}"

function toForm(raw: RawForm): MetaFormStructure {
    return {
        formId: text(raw.id),
        nome: text(raw.name) || "Formulário sem nome",
        situacaoMeta: text(raw.status),
        perguntas: (raw.questions ?? [])
            .map((item) => ({ chave: text(item.key), rotulo: text(item.label), tipo: text(item.type), opcoes: (item.options ?? []).map((option) => ({ chave: text(option.key), valor: text(option.value) })) }))
            .filter((item) => item.chave),
        avisos: (raw.legal_content?.custom_disclaimer?.checkboxes ?? [])
            .map((item) => ({ chave: text(item.key), texto: text(item.text), premarcada: item.is_checked_by_default === true }))
            .filter((item) => item.chave),
    }
}

export async function listPageForms(pageId: string, token: string): Promise<LeadGraphResult<MetaFormStructure[]>> {
    const result = await leadGraphList<RawForm>(`${pageId}/leadgen_forms`, { label: "Listar formulários", token, query: { fields: FORM_FIELDS } })
    return result.ok ? { ok: true, data: result.data.map(toForm).filter((form) => form.formId) } : result
}

export async function readForm(formId: string, token: string): Promise<LeadGraphResult<MetaFormStructure>> {
    const result = await leadGraph<RawForm>(formId, { label: "Ler formulário", token, query: { fields: FORM_FIELDS } })
    if (!result.ok) return result
    // Sem as perguntas, a resposta não descreve o formulário: não substitui a estrutura guardada.
    return Array.isArray(result.data.questions) ? { ok: true, data: { ...toForm(result.data), formId } } : { ok: false, falha: "temporaria" }
}

export interface MetaSubmission {
    formId: string | null
    criadaEm: Date | null
    respostas: Array<{ pergunta: string; valores: string[] }>
    /** Caixas de autorização respondidas; a ausente não prova nada. */
    autorizacoes: Array<{ aviso: string; marcada: boolean }>
    /** Só o que a Meta informou; nada é deduzido. */
    plataforma: string | null
    organica: boolean | null
    campanha: { id: string; nome: string | null } | null
    conjunto: { id: string; nome: string | null } | null
    anuncio: { id: string; nome: string | null } | null
}

interface RawLead {
    created_time?: unknown
    form_id?: unknown
    field_data?: Array<{ name?: unknown; values?: unknown[] }>
    custom_disclaimer_responses?: Array<{ checkbox_key?: unknown; is_checked?: unknown }>
    platform?: unknown
    is_organic?: unknown
    [key: string]: unknown
}

const BASE_FIELDS = "id,created_time,form_id,field_data,custom_disclaimer_responses"
const AD_FIELDS = "platform,is_organic,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name"

/** `is_checked` chega como "1"/"" ou booleano. */
const isChecked = (value: unknown) => value === true || value === 1 || value === "1" || value === "true"

function toSubmission(raw: RawLead): MetaSubmission {
    const reference = (prefix: string) => {
        const id = textOrNull(raw[`${prefix}_id`])
        return id ? { id, nome: textOrNull(raw[`${prefix}_name`]) } : null
    }
    const criadaEm = new Date(text(raw.created_time).replace(/([+-]\d{2})(\d{2})$/, "$1:$2"))
    return {
        formId: textOrNull(raw.form_id),
        criadaEm: Number.isNaN(criadaEm.getTime()) ? null : criadaEm,
        respostas: (raw.field_data ?? []).map((item) => ({ pergunta: text(item.name), valores: (item.values ?? []).map(text).filter(Boolean) })).filter((item) => item.pergunta),
        autorizacoes: (raw.custom_disclaimer_responses ?? []).map((item) => ({ aviso: text(item.checkbox_key), marcada: isChecked(item.is_checked) })).filter((item) => item.aviso),
        plataforma: textOrNull(raw.platform),
        organica: typeof raw.is_organic === "boolean" ? raw.is_organic : null,
        campanha: reference("campaign"),
        conjunto: reference("adset"),
        anuncio: reference("ad"),
    }
}

/** Os dados do anúncio exigem acesso à conta de anúncios: sem ele, o pedido comercial ainda é lido, sem a campanha. */
export async function readSubmission(leadgenId: string, token: string): Promise<LeadGraphResult<MetaSubmission>> {
    const id = encodeURIComponent(leadgenId)
    const full = await leadGraph<RawLead>(id, { label: "Consultar lead", token, query: { fields: `${BASE_FIELDS},${AD_FIELDS}` } })
    if (full.ok) return { ok: true, data: toSubmission(full.data) }
    if (full.falha === "temporaria") return full
    const basic = await leadGraph<RawLead>(id, { label: "Consultar lead sem anúncio", token, query: { fields: BASE_FIELDS } })
    return basic.ok ? { ok: true, data: toSubmission(basic.data) } : basic
}
