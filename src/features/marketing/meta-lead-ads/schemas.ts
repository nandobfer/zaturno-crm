import { z } from "zod"
import { CONSENT_PURPOSES } from "../constants"
import { CUSTOM_TARGET_PREFIX, DISTRIBUTIONS, FALLBACK_DISTRIBUTIONS, FIXED_TARGETS, RECEIPT_STATES } from "./constants"

/** Contratos dos formulários da Meta (ZC-96): os mesmos na API, na tela e nas ferramentas. */

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Identificador inválido")
const metaKey = z.string().trim().min(1).max(500)

export const authorizationCompleteSchema = z.strictObject({ sessaoId: objectId, code: z.string().trim().min(1, "A Meta não devolveu o código").max(2000) })
export const pageConnectSchema = z.strictObject({ sessaoId: objectId, pageId: z.string().regex(/^\d{1,40}$/, "Escolha a página") })

const target = z
    .string()
    .trim()
    .max(80)
    .refine((value) => (FIXED_TARGETS as readonly string[]).includes(value) || (value.startsWith(CUSTOM_TARGET_PREFIX) && value.length > CUSTOM_TARGET_PREFIX.length), "Escolha um campo do CRM")

export const metaFormConfigSchema = z
    .strictObject({
        campos: z.array(z.strictObject({ pergunta: metaKey, destino: target })).max(100).describe("Pergunta do formulário (chave) e campo do CRM que ela preenche"),
        autorizacoes: z
            .array(z.strictObject({ aviso: metaKey, finalidade: z.enum(CONSENT_PURPOSES) }))
            .max(CONSENT_PURPOSES.length)
            .describe("Caixa de autorização do formulário (chave) e a finalidade publicitária que ela comprova"),
        coluna: z.string().trim().min(1, "Escolha a coluna do funil").max(40).describe("Coluna do funil em que a oportunidade nasce"),
        filialId: objectId.nullable().describe("Filial de destino; obrigatória quando a empresa tem filiais"),
        distribuicao: z.enum(DISTRIBUTIONS, { error: "Escolha a distribuição" }).describe("Quem recebe a oportunidade"),
        alternativa: z.enum(FALLBACK_DISTRIBUTIONS).nullable().describe("Só com `carteira`: quem recebe quando o cliente não tem vendedor disponível"),
        vendedorId: objectId.nullable().describe("Vendedor definido (distribuição ou alternativa `fixo`)"),
        rodizio: z.array(objectId).max(100).describe("Vendedores do rodízio, na ordem (distribuição ou alternativa `rodizio`)"),
    })
    .superRefine((value, ctx) => {
        const issue = (path: PropertyKey[], message: string) => ctx.addIssue({ code: "custom", path, message })
        const uses = (mode: string) => value.distribuicao === mode || (value.distribuicao === "carteira" && value.alternativa === mode)
        const targets = value.campos.map((item) => item.destino)
        if (new Set(targets).size !== targets.length) issue(["campos"], "Cada campo do CRM pode receber só uma pergunta")
        if (new Set(value.campos.map((item) => item.pergunta)).size !== value.campos.length) issue(["campos"], "Cada pergunta pode ir para um só campo")
        if (!targets.includes("celular") && !targets.includes("documento")) issue(["campos"], "Relacione o celular ou o CPF/CNPJ: sem um deles não há como identificar a pessoa")
        else if (targets.includes("celular") && !targets.includes("nome")) issue(["campos"], "Relacione também o nome do contato")
        if (new Set(value.autorizacoes.map((item) => item.finalidade)).size !== value.autorizacoes.length) issue(["autorizacoes"], "Cada finalidade aceita uma só caixa de autorização")
        if (new Set(value.autorizacoes.map((item) => item.aviso)).size !== value.autorizacoes.length) issue(["autorizacoes"], "Cada caixa comprova uma só finalidade")
        if (value.distribuicao === "carteira" && !value.alternativa) issue(["alternativa"], "Escolha quem recebe quando não houver vendedor da carteira")
        if (uses("fixo") && !value.vendedorId) issue(["vendedorId"], "Escolha o vendedor")
        if (uses("rodizio") && value.rodizio.length === 0) issue(["rodizio"], "Escolha ao menos um vendedor para o rodízio")
        if (new Set(value.rodizio).size !== value.rodizio.length) issue(["rodizio"], "Vendedor repetido no rodízio")
    })
export type MetaFormConfigInput = z.infer<typeof metaFormConfigSchema>

const versao = z.number().int().min(0).describe("Versão lida do formulário (protege a edição concorrente)")
export const metaFormConfigureSchema = z.strictObject({ versao, configuracao: metaFormConfigSchema })
export const metaFormActiveSchema = z.strictObject({ versao, ativo: z.boolean().describe("`true` passa a receber; `false` pausa") })
export const metaFormSimulateSchema = z.strictObject({
    configuracao: metaFormConfigSchema.optional().describe("Configuração a testar; sem ela, vale a gravada"),
    respostas: z
        .array(z.strictObject({ pergunta: metaKey, valor: z.string().max(500) }))
        .max(100)
        .describe("Respostas fictícias; nada é gravado nem enviado à Meta"),
})
export type MetaFormSimulateInput = z.infer<typeof metaFormSimulateSchema>

export const metaReceiptQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    estado: z.enum(RECEIPT_STATES).optional().describe("Situação do recebimento"),
    pendentes: z.stringbool().optional().describe("Só o que espera alguma correção"),
    formularioId: objectId.optional().describe("Formulário (id de marketing_meta_formularios_listar)"),
})
export type MetaReceiptQuery = z.infer<typeof metaReceiptQuerySchema>

/** Handshake do webhook. */
export const leadAdsVerifyQuerySchema = z.object({
    "hub.mode": z.literal("subscribe").meta({ description: "Sempre `subscribe`" }),
    "hub.verify_token": z.string().min(1).meta({ description: "Token de verificação dos formulários na integração Meta" }),
    "hub.challenge": z.string().min(1).max(500).meta({ description: "Valor devolvido em texto puro quando o token confere" }),
})

/** Os ids chegam como texto ou número; número acima do limite seguro já virou texto (`parseLosslessJson`). */
const metaId = z
    .union([z.string(), z.number().int()])
    .transform(String)
    .refine((value) => /^\d{1,40}$/.test(value), "Identificador inválido")

export const leadgenValueSchema = z.object({
    leadgen_id: metaId.meta({ description: "Submissão, em texto ou número" }),
    page_id: metaId.meta({ description: "Página" }),
    form_id: metaId.meta({ description: "Formulário" }),
    created_time: z.coerce.number().int().positive().meta({ description: "Hora da submissão (segundos desde 1970)" }),
})
export type LeadgenValue = z.infer<typeof leadgenValueSchema>

export const leadAdsWebhookSchema = z
    .object({
        object: z.literal("page"),
        entry: z.array(z.object({ id: z.union([z.string(), z.number()]).transform(String), changes: z.array(z.object({ field: z.string(), value: z.unknown() })).default([]) })),
    })
    .meta({
        example: {
            object: "page",
            entry: [{ id: "100000000000001", time: 1767225600, changes: [{ field: "leadgen", value: { leadgen_id: "900000000000000001", page_id: "100000000000001", form_id: "200000000000002", created_time: 1767225600 } }] }],
        },
    })

export const WEBHOOK_OUTCOMES = ["recebido", "assinatura_invalida", "corpo_grande", "corpo_invalido", "indisponivel"] as const
export const leadAdsWebhookResponseSchema = z.object({ received: z.boolean(), outcome: z.enum(WEBHOOK_OUTCOMES) })
