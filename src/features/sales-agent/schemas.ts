import { z } from "zod"
import {
    AGENT_QUOTE_DAYS_MAX,
    AGENT_QUOTE_DAYS_MIN,
    AGENT_TONES,
    CONTROL_GROUP_MAX,
    MAX_DIFFERENTIALS,
    MAX_FAQ,
    MAX_FORBIDDEN_TOPICS,
    MAX_QUESTIONS,
    NO_PROGRESS_DEFAULT,
    NO_PROGRESS_MAX,
    NO_PROGRESS_MIN,
    PLAYS,
    SEGMENTS,
    TRIGGER_REASONS,
    VOLUME_LIMIT_DEFAULT,
    type Play,
    type Segment,
    type TriggerReason,
} from "./constants"

/** Configuração do Agente Vendedor por empresa — mesmos schemas na tela e na API. */

const id = z.string().trim().min(1).max(40)
const optionalText = (max: number, label = "") => z.string().trim().max(max, `${label}Até ${max.toLocaleString("pt-BR")} caracteres`).default("")

export const generalSchema = z.object({
    nome: z.string().trim().min(2, "Informe ao menos 2 caracteres").max(40, "Até 40 caracteres"),
    apresentarComoAssistente: z.boolean().default(true),
    tom: z.enum(AGENT_TONES).default("cordial"),
    emojis: z.boolean().default(false),
    saudacao: optionalText(300),
    instrucoesEstilo: optionalText(1000),
    espelharFormalidade: z.boolean().default(true),
})
export type GeneralSettings = z.infer<typeof generalSchema>

export const questionSchema = z.object({
    id,
    informacao: z.string().trim().min(2, "Descreva a informação a obter").max(200, "Até 200 caracteres"),
    obrigatoria: z.boolean().default(false),
    /** Chave do atributo do produto que a resposta preenche (filtra o catálogo). */
    atributo: z.string().trim().max(40).nullable().default(null),
})
export type QualificationQuestion = z.infer<typeof questionSchema>
export const qualificationSchema = z.array(questionSchema).max(MAX_QUESTIONS, `Até ${MAX_QUESTIONS} perguntas`)

export const knowledgeSchema = z.object({
    /** Chave do atributo do tipo lista que agrupa os produtos em famílias. */
    familiaAtributo: z.string().trim().max(40).nullable().default(null),
    /**
     * Atributos que o substituto precisa manter (ex.: Medida, Aplicação), issue #285. Vazio = o agente
     * não oferece substituto. Configuração antiga, sem o campo, vale vazio (sem migração).
     */
    substitutoAtributos: z.array(z.string().trim().min(1).max(40)).max(10, "Até 10 atributos").default([]),
})

export const forbiddenTopicSchema = z.object({
    id,
    nome: z.string().trim().min(2, "Informe o nome").max(60, "Até 60 caracteres"),
    descricao: z.string().trim().max(200, "Até 200 caracteres").default(""),
})
const triggerToggles = z.object(Object.fromEntries(TRIGGER_REASONS.map((reason) => [reason, z.boolean().default(true)])) as Record<TriggerReason, z.ZodDefault<z.ZodBoolean>>)
const ALL_TRIGGERS_ON = Object.fromEntries(TRIGGER_REASONS.map((reason) => [reason, true])) as Record<TriggerReason, boolean>

export const topicsSchema = z.object({
    permitidos: optionalText(2000),
    proibidos: z.array(forbiddenTopicSchema).max(MAX_FORBIDDEN_TOPICS, `Até ${MAX_FORBIDDEN_TOPICS} assuntos`).default([]),
    /** Gatilhos de passagem ligados (configuração antiga, sem o campo, vale com todos ligados). */
    gatilhos: triggerToggles.default(ALL_TRIGGERS_ON),
    /** Validade (dias) da cotação enviada pelo agente; `null` = até o fim das ofertas. */
    cotacaoPrazoDias: z
        .number({ error: "Informe um número" })
        .int("Use um número inteiro")
        .min(AGENT_QUOTE_DAYS_MIN, `Mínimo ${AGENT_QUOTE_DAYS_MIN} dia`)
        .max(AGENT_QUOTE_DAYS_MAX, `Máximo ${AGENT_QUOTE_DAYS_MAX} dias`)
        .nullable()
        .default(null),
    insatisfeito: z.boolean().default(true),
    semAvanco: z
        .object({
            ativo: z.boolean().default(true),
            mensagens: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(NO_PROGRESS_MIN, `Mínimo ${NO_PROGRESS_MIN}`).max(NO_PROGRESS_MAX, `Máximo ${NO_PROGRESS_MAX}`).default(NO_PROGRESS_DEFAULT),
        })
        .default({ ativo: true, mensagens: NO_PROGRESS_DEFAULT }),
    /**
     * ZC-51: com uma pessoa respondendo (Atendimento ou celular, Meta ou WhatsApp Web), o agente para e a conversa segue a
     * regra da carteira (vendedor do cliente ou Bolsão). Ligado, substitui a regra R4 da instância. Configuração antiga
     * sem o campo vale desligado.
     */
    pararAoResponder: z.boolean().default(false),
    /**
     * ZC-69: não responder a robô determinístico (menu automático, resposta automática, chatbot de fluxo fixo), avaliado
     * antes de abrir o atendimento. `confirmarIa` = pergunta "é robô?" ao verificador da integração. Ambos ligados por
     * padrão; configuração antiga sem o campo vale ligada.
     */
    robo: z.object({ ignorar: z.boolean().default(true), confirmarIa: z.boolean().default(true) }).default({ ignorar: true, confirmarIa: true }),
})
export type TopicsSettings = z.infer<typeof topicsSchema>

const segmentInstructions = z.object(Object.fromEntries(SEGMENTS.map((segment) => [segment, z.string().trim().max(300, "Até 300 caracteres").default("")])) as Record<Segment, z.ZodDefault<z.ZodString>>)
const playToggles = z.object(Object.fromEntries(PLAYS.map((play) => [play, z.boolean().default(true)])) as Record<Play, z.ZodDefault<z.ZodBoolean>>)

export const opportunitiesSchema = z.object({
    instrucoes: segmentInstructions.default(Object.fromEntries(SEGMENTS.map((segment) => [segment, ""])) as Record<Segment, string>),
    jogadas: playToggles.default(Object.fromEntries(PLAYS.map((play) => [play, true])) as Record<Play, boolean>),
    atributoChave: z.string().trim().max(40).nullable().default(null),
    atributoComplementar: z.string().trim().max(40).nullable().default(null),
    limiteVolume: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(2, "Mínimo 2").default(VOLUME_LIMIT_DEFAULT),
    grupoControle: z.number({ error: "Informe um número" }).int("Use um número inteiro").min(0, "Mínimo 0%").max(CONTROL_GROUP_MAX, `Máximo ${CONTROL_GROUP_MAX}%`).default(0),
})
export type OpportunitiesSettings = z.infer<typeof opportunitiesSchema>

/** Configuração completa (sem o interruptor, que tem rota própria). */
export const salesAgentConfigSchema = z.object({
    geral: generalSchema,
    qualificacao: qualificationSchema,
    conhecimento: knowledgeSchema,
    assuntos: topicsSchema,
    oportunidades: opportunitiesSchema,
})
export type SalesAgentConfig = z.infer<typeof salesAgentConfigSchema>

export const DEFAULT_SALES_AGENT_CONFIG: SalesAgentConfig = {
    geral: { nome: "", apresentarComoAssistente: true, tom: "cordial", emojis: false, saudacao: "", instrucoesEstilo: "", espelharFormalidade: true },
    qualificacao: [],
    conhecimento: { familiaAtributo: null, substitutoAtributos: [] },
    assuntos: { permitidos: "", proibidos: [], gatilhos: { ...ALL_TRIGGERS_ON }, cotacaoPrazoDias: null, insatisfeito: true, semAvanco: { ativo: true, mensagens: NO_PROGRESS_DEFAULT }, pararAoResponder: false, robo: { ignorar: true, confirmarIa: true } },
    oportunidades: opportunitiesSchema.parse({}),
}

/**
 * Gravação de uma seção (cada aba salva a sua). O nome do agente pode ficar vazio enquanto o agente
 * está desligado: o rascunho da aba Geral usa `generalDraftSchema`.
 */
export const generalDraftSchema = generalSchema.extend({ nome: z.string().trim().max(40, "Até 40 caracteres") }).superRefine((value, ctx) => {
    if (value.nome.length === 1) ctx.addIssue({ code: "custom", path: ["nome"], message: "Informe ao menos 2 caracteres" })
})
export const salesAgentSectionSchema = z.object({
    geral: generalDraftSchema.optional(),
    qualificacao: qualificationSchema.optional(),
    conhecimento: knowledgeSchema.optional(),
    assuntos: topicsSchema.optional(),
    oportunidades: opportunitiesSchema.optional(),
})
export type SalesAgentSectionInput = z.infer<typeof salesAgentSectionSchema>

export const toggleSchema = z.object({
    ativo: z.boolean(),
    /** Desligar com conversas em andamento exige confirmação explícita. */
    confirmar: z.boolean().optional(),
})

// ── Fichas de conhecimento ───────────────────────────────────────────────────

export const cardInputSchema = z.object({
    paraQueServe: z.string().trim().min(2, "Descreva para que serve").max(1000, "Até 1.000 caracteres"),
    quandoIndicar: optionalText(1000),
    quandoNaoIndicar: optionalText(1000),
    diferenciais: z.array(z.string().trim().min(1, "Escreva o diferencial").max(200, "Até 200 caracteres")).max(MAX_DIFFERENTIALS, `Até ${MAX_DIFFERENTIALS} diferenciais`).default([]),
    faq: z
        .array(z.object({ pergunta: z.string().trim().min(2, "Escreva a pergunta").max(200, "Até 200 caracteres"), resposta: z.string().trim().min(1, "Escreva a resposta").max(500, "Até 500 caracteres") }))
        .max(MAX_FAQ, `Até ${MAX_FAQ} perguntas`)
        .default([]),
    familiaSuperior: z.string().trim().max(60).nullable().default(null),
    ativa: z.boolean().default(false),
})
export type CardInput = z.infer<typeof cardInputSchema>
