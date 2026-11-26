import { z } from "zod"
import { PURCHASE_PROFILE_LIMITS, PURCHASE_STATUSES, PURCHASE_TAGS, PURCHASE_WINDOW_MAX_MONTHS } from "./constants"
import { UF_LIST } from "@/features/companies/schemas"
import { isValidCnpj, isValidCpf, normalizeDocument } from "./utils/document"
import { normalizeLandline, normalizePhone } from "./utils/phone"
import { CLIENT_BOLSAO_MOTIVOS } from "./utils/client-bolsao"
import { PORTFOLIO_ALERTS, PORTFOLIO_ORDERS, PORTFOLIO_VIEWS } from "@/features/portfolio/constants"
import { REPURCHASE_STATUSES } from "@/features/classificador/constants"
import { IMPORTANCE_LEVELS } from "@/features/client-importance/constants"
import { hasEmoji } from "@/lib/text/emoji"
import { CLIENT_NAME_MIN, clientNameIssues, nameFromFantasia, resolveClientName } from "./utils/client-name"

/** Schemas de clientes, contatos e memórias — os MESMOS na API e nos formulários (pt-BR). */

export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")

/**
 * Documento opcional (ZC-43): vazio ou `null` vira `null` (cliente sem CNPJ/CPF); preenchido é validado e sai só com
 * dígitos. Ausente (`undefined`) continua ausente: na edição parcial, não mexe no documento.
 */
export const documentoSchema = z
    .string()
    .trim()
    .nullable()
    .optional()
    .refine((value) => !value || normalizeDocument(value) !== null, "CNPJ ou CPF inválido")
    .transform((value) => (value === undefined ? undefined : value ? normalizeDocument(value)! : null))

export const celularSchema = z
    .string()
    .trim()
    .min(1, "Informe o celular")
    .refine((value) => normalizePhone(value).e164 !== null, "Telefone inválido: informe DDD e número")
    .transform((value) => normalizePhone(value).e164!)

const ufSchema = z.union([z.enum(UF_LIST, { message: "UF inválida" }), z.literal("")])

/** Celular do contato (canal de WhatsApp), opcional: vazio = sem celular. Fixo vai no outro campo. */
export const contactCelularSchema = z
    .string()
    .trim()
    .refine((value) => value === "" || normalizePhone(value).e164 !== null, "Telefone inválido: informe DDD e número")
    .refine((value) => value === "" || normalizeLandline(value) === null, "É um telefone fixo: informe no campo Telefone fixo")
    .nullable()
    .transform((value) => (value ? normalizePhone(value).e164! : null))

/** Telefone fixo do contato (sem WhatsApp), opcional: vazio = sem fixo. */
export const contactTelefoneSchema = z
    .string()
    .trim()
    .refine((value) => value === "" || normalizeLandline(value) !== null, "Telefone fixo inválido: informe DDD e os 8 dígitos")
    .nullable()
    .transform((value) => (value ? normalizeLandline(value)! : null))

const contactBaseSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(120, "Máximo de 120 caracteres"),
    cargo: z.string().trim().max(80, "Máximo de 80 caracteres"),
    celular: contactCelularSchema.optional(),
    telefone: contactTelefoneSchema.optional(),
    principal: z.boolean(),
})

/** Contato: nome e ao menos um telefone — celular (WhatsApp) e/ou fixo. */
export const contactInputSchema = contactBaseSchema.refine((value) => Boolean(value.celular || value.telefone), {
    path: ["celular"],
    message: "Informe o celular ou o telefone fixo",
    // Junto com os erros dos outros campos (validação em tempo real).
    when: () => true,
})
export type ContactInput = z.input<typeof contactInputSchema>
export type ContactData = z.output<typeof contactInputSchema>

/** Celular que recebe WhatsApp: fixo ou número sem WhatsApp é recusado. */
export const whatsappCelularSchema = z
    .string()
    .trim()
    .min(1, "Informe o celular")
    .refine((value) => normalizePhone(value).e164 !== null, "Telefone inválido: informe DDD e número")
    .refine((value) => normalizePhone(value).e164 === null || normalizeLandline(value) === null, "É um telefone fixo: informe um celular com WhatsApp")
    .refine((value) => normalizePhone(value).e164 === null || normalizeLandline(value) !== null || normalizePhone(value).whatsappValido, "Não é um celular de WhatsApp: informe DDD e o celular")
    .transform((value) => normalizePhone(value).e164!)

/** "+ Novo número" da nova conversa: nome e celular de WhatsApp. */
export const newConversationContactSchema = z.object({
    nome: contactBaseSchema.shape.nome,
    cargo: contactBaseSchema.shape.cargo.default(""),
    celular: whatsappCelularSchema,
})
export type NewConversationContactInput = z.input<typeof newConversationContactSchema>
export type NewConversationContactData = z.output<typeof newConversationContactSchema>

/** Edição parcial; o serviço garante que o contato não fica sem nenhum telefone. */
export const contactUpdateSchema = contactBaseSchema.partial()
export type ContactUpdate = z.output<typeof contactUpdateSchema>

/** Contato da fonte: só nome e cargo (celular e fixo vêm da fonte). */
export const contactNameSchema = contactBaseSchema.pick({ nome: true, cargo: true })
export type ContactNameInput = z.input<typeof contactNameSchema>

export const MAX_CLIENT_CONTACTS = 20

/**
 * Contatos informados no cadastro: nome e celular (WhatsApp) obrigatórios, sem celular repetido.
 * Sai com EXATAMENTE um principal (o marcado; senão, o primeiro).
 */
export const clientContactsSchema = z
    .array(contactInputSchema)
    .max(MAX_CLIENT_CONTACTS, `Máximo de ${MAX_CLIENT_CONTACTS} contatos`)
    .superRefine((contatos, ctx) => {
        const seen = new Set<string>()
        contatos.forEach((contato, index) => {
            if (!contato.celular) return
            if (seen.has(contato.celular)) ctx.addIssue({ code: "custom", path: [index, "celular"], message: "Celular repetido neste cadastro" })
            seen.add(contato.celular)
        })
    })
    .transform((contatos) => {
        const principal = Math.max(0, contatos.findIndex((contato) => contato.principal))
        return contatos.map((contato, index) => ({ ...contato, principal: index === principal }))
    })

export const TIPO_PESSOA = ["pf", "pj"] as const
export type TipoPessoa = (typeof TIPO_PESSOA)[number]

const filialIdSchema = z.string().regex(/^[a-f0-9]{24}$/i, "Selecione a filial").nullable()

/** E-mail opcional: vazio vira `null`; sai em minúsculas. */
export const clientEmailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .max(150, "Máximo de 150 caracteres")
    .refine((value) => value === "" || z.email().safeParse(value).success, "E-mail inválido")
    .nullable()
    .transform((value) => value || null)

/**
 * Endereço opcional (o número vai junto do logradouro). CEP com ou sem máscara sai
 * com 8 dígitos. Sem nenhum campo preenchido vira `null`; com algum, o logradouro é obrigatório.
 */
export const clientAddressSchema = z
    .object({
        logradouro: z.string().trim().max(120, "Máximo de 120 caracteres"),
        complemento: z.string().trim().max(60, "Máximo de 60 caracteres"),
        bairro: z.string().trim().max(60, "Máximo de 60 caracteres"),
        cep: z
            .string()
            .trim()
            .transform((value) => value.replace(/\D/g, ""))
            .refine((value) => value === "" || value.length === 8, "CEP inválido: informe os 8 dígitos"),
    })
    .superRefine((value, ctx) => {
        if (!value.logradouro && (value.complemento || value.bairro || value.cep)) {
            ctx.addIssue({ code: "custom", path: ["logradouro"], message: "Informe o logradouro e o número" })
        }
    })
    .transform((value) => (value.logradouro ? value : null))
    .nullable()

/** Razão social e fantasia sem emoji (issue #138); a mesma regra vale na importação por planilha. */
const NO_EMOJI = "Não use emojis neste campo"

const clientBaseSchema = z.object({
    documento: documentoSchema,
    /** Vazio passa aqui: a obrigatoriedade depende do tipo de pessoa (`clientNameIssues`). */
    razaoSocial: z
        .string()
        .trim()
        .max(200, "Máximo de 200 caracteres")
        .refine((value) => value === "" || value.length >= CLIENT_NAME_MIN, `Informe ao menos ${CLIENT_NAME_MIN} caracteres`)
        .refine((value) => !hasEmoji(value), NO_EMOJI),
    nomeFantasia: z.string().trim().max(200, "Máximo de 200 caracteres").refine((value) => !hasEmoji(value), NO_EMOJI).nullable(),
    cidade: z.string().trim().max(120, "Máximo de 120 caracteres"),
    uf: ufSchema,
    /** Opcional: empresa sem filiais não tem filial; com filiais, o servidor exige uma. */
    filialId: filialIdSchema,
    vendedorId: objectIdSchema.nullable(),
    /** Opcionais: quem não informa (planilha, cadastro rápido) fica sem e-mail/endereço. */
    email: clientEmailSchema.optional(),
    endereco: clientAddressSchema.optional(),
    /** Campos personalizados (`{ chave: valor }`): validados no servidor contra os campos da empresa. */
    campos: z.record(z.string(), z.unknown()).optional(),
})

const always = () => true

/** O documento informado bate com o tipo de pessoa (vazio = sem documento, sempre aceito). */
export function documentMatchesTipo(documento: string | null | undefined, tipoPessoa: TipoPessoa): boolean {
    if (!documento) return true
    return tipoPessoa === "pf" ? isValidCpf(documento) : isValidCnpj(documento)
}

export const documentTipoMessage = (tipoPessoa: TipoPessoa) => (tipoPessoa === "pf" ? "Informe um CPF válido" : "Informe um CNPJ válido")

type NameValue = { tipoPessoa: TipoPessoa; razaoSocial: string; nomeFantasia: string | null }
const nameIssue = (field: "razaoSocial" | "nomeFantasia", value: NameValue) => clientNameIssues(value).find((issue) => issue.field === field)
/** Regra de nome por campo, com a mensagem de `clientNameIssues` (junto dos outros erros: validação em tempo real). */
const nameRule = (field: "razaoSocial" | "nomeFantasia") => ({
    path: [field],
    when: always,
    error: (issue: { input?: unknown }) => nameIssue(field, issue.input as NameValue)?.message,
})

/**
 * Cadastro (manual ou rápido). O tipo de pessoa é gravado (ZC-43) e o documento é opcional nos dois tipos.
 * Pessoa física: CPF (se informado) + nome completo obrigatório (guardado em `razaoSocial`), sem nome fantasia.
 * Pessoa jurídica: CNPJ (se informado) + razão social OU nome fantasia; sem razão social, a fantasia vai também
 * para `razaoSocial` (`resolveClientName`).
 */
function buildClientInputSchema({ exigeFilial }: { exigeFilial: boolean }) {
    return clientBaseSchema
        .extend({
            tipoPessoa: z.enum(TIPO_PESSOA, { message: "Selecione o tipo de pessoa" }),
            documento: z.string().trim().nullable().optional(),
            contatos: clientContactsSchema.default([]),
        })
        .refine((value) => value.tipoPessoa !== "pf" || documentMatchesTipo(value.documento, "pf"), { path: ["documento"], message: documentTipoMessage("pf"), when: always })
        .refine((value) => value.tipoPessoa !== "pj" || documentMatchesTipo(value.documento, "pj"), { path: ["documento"], message: documentTipoMessage("pj"), when: always })
        .refine((value) => !nameIssue("razaoSocial", value), nameRule("razaoSocial"))
        .refine((value) => !nameIssue("nomeFantasia", value), nameRule("nomeFantasia"))
        .refine((value) => !exigeFilial || Boolean(value.filialId), { path: ["filialId"], message: "Selecione a filial", when: always })
        .transform((value) => {
            const nomeFantasia = value.tipoPessoa === "pf" ? null : value.nomeFantasia || null
            return {
                ...value,
                documento: value.documento ? normalizeDocument(value.documento) : null,
                razaoSocial: resolveClientName({ tipoPessoa: value.tipoPessoa, razaoSocial: value.razaoSocial, nomeFantasia }),
                razaoSocialDaFantasia: nameFromFantasia({ tipoPessoa: value.tipoPessoa, razaoSocial: value.razaoSocial, nomeFantasia }),
                nomeFantasia,
            }
        })
}

export const clientInputSchema = buildClientInputSchema({ exigeFilial: false })
export type ClientInput = z.input<typeof clientInputSchema>
export type ClientData = z.output<typeof clientInputSchema>

/**
 * Variante do formulário quando a empresa possui filiais: a filial passa a ser obrigatória (o
 * servidor aplica a mesma regra em `assertClientPlacement`).
 */
export const clientInputWithBranchSchema = buildClientInputSchema({ exigeFilial: true })

/**
 * Edição parcial. `tipoPessoa` só troca em cliente sem documento; documento × tipo, nome por tipo e a cópia da
 * fantasia são conferidos no servidor (`updateClient`), que conhece o cadastro atual.
 */
export const clientUpdateSchema = clientBaseSchema.partial().extend({ tipoPessoa: z.enum(TIPO_PESSOA, { message: "Selecione o tipo de pessoa" }).optional() })
export type ClientUpdate = z.output<typeof clientUpdateSchema>

export const BRANCH_CHANGE_REASON_MIN = 10
export const BRANCH_CHANGE_REASON_MAX = 500

/** Troca manual da filial do cliente: a nova filial e o motivo (fica no histórico do cliente). */
export const clientBranchChangeSchema = z.object({
    filialId: objectIdSchema,
    motivo: z
        .string()
        .trim()
        .min(BRANCH_CHANGE_REASON_MIN, `Explique o motivo em pelo menos ${BRANCH_CHANGE_REASON_MIN} caracteres`)
        .max(BRANCH_CHANGE_REASON_MAX, `O motivo pode ter até ${BRANCH_CHANGE_REASON_MAX} caracteres`),
})
export type ClientBranchChange = z.output<typeof clientBranchChangeSchema>

export const MEMORY_MIN = 10
export const MEMORY_MAX = 160
export const MAX_ACTIVE_MEMORIES = 8

export const memoryInputSchema = z.object({
    texto: z
        .string()
        .trim()
        .min(MEMORY_MIN, `A memória precisa de ao menos ${MEMORY_MIN} caracteres`)
        .max(MEMORY_MAX, `A memória pode ter no máximo ${MEMORY_MAX} caracteres`),
})
export type MemoryInput = z.infer<typeof memoryInputSchema>

const dayParam = z.iso.date({ error: "Data inválida (use AAAA-MM-DD)" }).optional()
const periodOrder = (value: { compraDe?: string; compraAte?: string }) => !value.compraDe || !value.compraAte || value.compraDe <= value.compraAte
const PERIOD_ORDER_ERROR = { message: "A data inicial do período da última compra deve ser anterior à final", path: ["compraAte"] }

/** Filtros da lista de clientes (tela, exportação): sem cursor nem página. */
const clientListFilterFields = z.object({
    busca: z.string().trim().max(120).optional(),
    filial: z.array(objectIdSchema).optional(),
    vendedor: z.array(z.union([objectIdSchema, z.literal("sem")])).optional(),
    /** Situação de compra (`PURCHASE_STATUSES`): ativo, em risco, inativo ou sem compra registrada. */
    compras: z.array(z.enum(PURCHASE_STATUSES)).optional(),
    /** Perfil de compra (`PURCHASE_TAGS`): várias juntas trazem quem tem qualquer uma. */
    perfil: z.array(z.enum(PURCHASE_TAGS)).optional(),
    /** Filtros por campo personalizado (`encodeFieldFilter`: `chave~in~A|B`, `chave~fx~10~20`…). */
    campos: z.array(z.string().max(2000)).max(30).optional(),
    /** Agente Classificador (só valem com ele ligado): classe (`sem_classe` incluso) e situação de recompra. */
    classe: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    recompra: z.array(z.enum(REPURCHASE_STATUSES)).optional(),
    /** Importância do cliente (issue #87): Alta, Média, Baixa e Sem compra. */
    importancia: z.array(z.enum(IMPORTANCE_LEVELS)).optional(),
    /** Período da última compra, dias inclusivos `AAAA-MM-DD`; uma ponta só = limite aberto. */
    compraDe: dayParam,
    compraAte: dayParam,
})
export const clientListFiltersSchema = clientListFilterFields.refine(periodOrder, PERIOD_ORDER_ERROR)
export type ClientListFiltersQuery = z.infer<typeof clientListFiltersSchema>

export const clientListQuerySchema = clientListFilterFields
    .extend({
        cursor: z.string().max(400).optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
    })
    .refine(periodOrder, PERIOD_ORDER_ERROR)
export type ClientListQuery = z.infer<typeof clientListQuerySchema>

/** Exportação da lista: planilha completa ou lista no formato da campanha. */
export const CLIENT_EXPORT_FORMATS = ["completa", "campanha"] as const
export type ClientExportFormat = (typeof CLIENT_EXPORT_FORMATS)[number]
/** Teto da planilha completa (a de campanha para no limite da lista importada). */
export const CLIENT_EXPORT_MAX = 20_000

/** Clientes exportados: os marcados na lista ou todos os do filtro (refeito no servidor, no escopo). */
export const clientSelectionSchema = z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("ids"), ids: z.array(objectIdSchema).min(1, "Selecione ao menos um cliente").max(CLIENT_EXPORT_MAX) }),
    z.object({ tipo: z.literal("filtro"), filtros: clientListFiltersSchema }),
])
export const clientExportSchema = z.object({ formato: z.enum(CLIENT_EXPORT_FORMATS), selecao: clientSelectionSchema })
export type ClientExportInput = z.infer<typeof clientExportSchema>
export type ClientExportBody = z.input<typeof clientExportSchema>

/** Bolsão de clientes (issue #50): clientes sem dono no escopo de filial, com os filtros das abas Bolsão. */
export const clientBolsaoQuerySchema = z.object({
    busca: z.string().trim().max(120).optional(),
    cidade: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    motivo: z.array(z.enum(CLIENT_BOLSAO_MOTIVOS)).optional(),
    filial: z.array(objectIdSchema).optional(),
    /** "Com conversa esperando" (`1`): só quem tem conversa no Bolsão do Atendimento. */
    esperando: z.enum(["1"]).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type ClientBolsaoQuery = z.infer<typeof clientBolsaoQuerySchema>

/** Minha carteira (issue #49): visão (Minha / Da equipe), busca, situação de compra, vendedor (só na equipe) e ordem. */
export const portfolioQuerySchema = z.object({
    visao: z.enum(PORTFOLIO_VIEWS).default("minha"),
    busca: z.string().trim().max(120).optional(),
    compras: z.array(z.enum(PURCHASE_STATUSES)).optional(),
    /** Vendedores da equipe (ignorado na visão "Minha"). */
    vendedor: z.array(objectIdSchema).max(100).optional(),
    classe: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    recompra: z.array(z.enum(REPURCHASE_STATUSES)).optional(),
    importancia: z.array(z.enum(IMPORTANCE_LEVELS)).optional(),
    ordem: z.enum(PORTFOLIO_ORDERS).default("prioridade"),
    /** Alertas (issue #89): "Com tarefa atrasada". */
    alerta: z.array(z.enum(PORTFOLIO_ALERTS)).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).default(0),
    limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type PortfolioQuery = z.infer<typeof portfolioQuerySchema>

const monthsSchema = z
    .number({ message: "Informe o número de meses" })
    .int("Use um número inteiro de meses")
    .min(1, "Mínimo de 1 mês")
    .max(PURCHASE_WINDOW_MAX_MONTHS, `Máximo de ${PURCHASE_WINDOW_MAX_MONTHS} meses`)

/** Prazos da situação de compra (empresa ou filial): ativo até X meses, inativo depois de Y (X <= Y; iguais = sem "Em risco"). */
export const purchaseWindowSchema = z
    .object({ ativoMeses: monthsSchema, inativoMeses: monthsSchema })
    .refine((value) => value.ativoMeses <= value.inativoMeses, { message: "O prazo de inativo não pode ser menor que o de ativo", path: ["inativoMeses"] })

/** PUT `/settings/purchase-status`: `filialId` nulo = empresa; `regra` nula = volta ao padrão (empresa) ou à regra da empresa (filial). */
export const purchaseWindowUpdateSchema = z.object({
    filialId: objectIdSchema.nullable(),
    regra: purchaseWindowSchema.nullable(),
})
export type PurchaseWindowUpdate = z.infer<typeof purchaseWindowUpdateSchema>

const bounded = (limits: { min: number; max: number }, unit: string) =>
    z
        .number({ message: "Informe um número" })
        .int("Use um número inteiro")
        .min(limits.min, `Mínimo de ${limits.min} ${unit}`)
        .max(limits.max, `Máximo de ${limits.max} ${unit}`)

/** PUT `/settings/purchase-profile`: as tags de perfil de compra da empresa (`PurchaseProfile`). */
export const purchaseProfileSchema = z.object({
    compraFrequente: z.object({ ativo: z.boolean(), dias: bounded(PURCHASE_PROFILE_LIMITS.frequenteDias, "dias") }),
    esfriando: z.object({ ativo: z.boolean() }),
    novoCliente: z.object({ ativo: z.boolean(), dias: bounded(PURCHASE_PROFILE_LIMITS.novoDias, "dias") }),
    toleranciaPct: bounded(PURCHASE_PROFILE_LIMITS.toleranciaPct, "%"),
})
export type PurchaseProfileInput = z.infer<typeof purchaseProfileSchema>
