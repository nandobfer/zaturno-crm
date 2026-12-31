import { z } from "zod"
import { EVENT_NAME_PATTERN } from "../conversions/destinations/meta-web/constants"
import { normalizeOrigin } from "./utils/origins"
import { CONFIRMATION_MODES, CREDENTIAL_OPERATIONS, FORM_FIELDS, FORM_ID_PATTERN, SCRIPT_PROBLEMS, SITE_LIMITS, type FormField } from "./constants"

const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Id inválido")
const versao = z.number().int().min(1).describe("Versão lida (protege a edição concorrente)")

const siteOrigin = z
    .string()
    .trim()
    .max(300)
    .transform((value, ctx) => {
        const origin = normalizeOrigin(value)
        if (origin) return origin
        ctx.addIssue({ code: "custom", message: "Informe o endereço completo, com https:// e sem caminho" })
        return z.NEVER
    })

const siteShape = {
    nome: z.string().trim().min(2, "Informe o nome do site").max(SITE_LIMITS.nome, `Use no máximo ${SITE_LIMITS.nome} caracteres`),
    origens: z
        .array(siteOrigin)
        .min(1, "Informe ao menos um domínio")
        .max(SITE_LIMITS.origens, `Use no máximo ${SITE_LIMITS.origens} domínios`)
        .transform((items) => [...new Set(items)])
        .describe("Endereços autorizados, com protocolo e porta (ex.: https://www.empresa.com.br). O primeiro é o principal"),
}
export const siteCreateSchema = z.strictObject(siteShape)
export type SiteCreateInput = z.input<typeof siteCreateSchema>
export type SiteCreateData = z.output<typeof siteCreateSchema>
export const siteUpdateSchema = z.strictObject({ versao, nome: siteShape.nome.optional(), origens: siteShape.origens.optional(), ativo: z.boolean().optional().describe("true recebe; false pausa os envios do site") })
export type SiteUpdateInput = z.input<typeof siteUpdateSchema>
export type SiteUpdateData = z.output<typeof siteUpdateSchema>

const confirmacao = z.string().min(20).max(600).describe("Prova assinada e de uso único devolvida por /credential/confirmation")
export const credentialConfirmationSchema = z.strictObject({ operacao: z.enum(CREDENTIAL_OPERATIONS) })
export const credentialIssueSchema = z.strictObject({ operacao: z.enum(["emitir", "trocar"]), confirmacao })
export const credentialRevokeSchema = z.strictObject({ confirmacao })

const externalName = z.string().trim().max(SITE_LIMITS.campoExterno, `Use no máximo ${SITE_LIMITS.campoExterno} caracteres`)
const mappingSchema = z.strictObject(Object.fromEntries(FORM_FIELDS.map((field) => [field, externalName.default("")])) as Record<FormField, z.ZodDefault<typeof externalName>>)

const formBase = z.strictObject({
    nome: z.string().trim().min(2, "Informe o nome do formulário").max(SITE_LIMITS.nome),
    identificador: z.string().trim().regex(FORM_ID_PATTERN, "Use letras minúsculas, números, hífen ou sublinhado").describe("Identificador usado no código do site; não muda depois"),
    seletor: z.string().trim().max(SITE_LIMITS.seletor).default("").describe("Seletor CSS do formulário; vazio usa data-zaturno-form"),
    confirmacao: z.enum(CONFIRMATION_MODES, { error: "Escolha a forma de confirmação" }),
    confirmacaoValor: z.string().trim().max(200).default("").describe("Caminho da página de confirmação ou nome do evento do GTM"),
    mapeamento: mappingSchema.describe("Nome do campo do site para cada campo do CRM"),
    filialId: objectId.nullable().default(null).describe("Filial de destino; obrigatória quando a empresa tem filiais"),
    etapa: z.string().trim().min(1, "Escolha a coluna do funil").max(60).describe("Chave da coluna inicial do funil"),
})

type FormRule = Pick<z.output<typeof formBase>, "confirmacao" | "confirmacaoValor" | "mapeamento">
/** Regras entre campos, usadas na criação e sobre o resultado da edição. */
export function formRuleIssue(form: FormRule): { path: string; message: string } | null {
    if (form.confirmacao === "pagina_sucesso" && !/^\/[^\s?#]*$/.test(form.confirmacaoValor)) return { path: "confirmacaoValor", message: "Informe o caminho da página, começando com /" }
    if (form.confirmacao === "gtm" && !/^[\w.:-]{1,100}$/.test(form.confirmacaoValor)) return { path: "confirmacaoValor", message: "Informe o nome do evento do dataLayer" }
    if (form.confirmacao !== "api" && !form.mapeamento.celular && !form.mapeamento.telefone && !form.mapeamento.email) return { path: "mapeamento.celular", message: "Mapeie o celular, o telefone ou o e-mail" }
    return null
}
export const formCreateSchema = formBase.superRefine((value, ctx) => {
    const issue = formRuleIssue(value)
    if (issue) ctx.addIssue({ code: "custom", path: issue.path.split("."), message: issue.message })
})
export type FormCreateInput = z.input<typeof formCreateSchema>
export type FormCreateData = z.output<typeof formCreateSchema>
export const formUpdateSchema = z.strictObject({
    versao,
    nome: formBase.shape.nome.optional(),
    seletor: z.string().trim().max(SITE_LIMITS.seletor).optional(),
    confirmacao: formBase.shape.confirmacao.optional(),
    confirmacaoValor: z.string().trim().max(200).optional(),
    mapeamento: mappingSchema.optional(),
    filialId: objectId.nullable().optional(),
    etapa: formBase.shape.etapa.optional(),
    ativo: z.boolean().optional().describe("true recebe; false pausa o formulário"),
})
export type FormUpdateData = z.output<typeof formUpdateSchema>

const fieldValue = z.string().trim().max(SITE_LIMITS.valor)
/** Só os campos suportados: nunca filial, responsável, lead ou o formulário inteiro. */
export const submissionFieldsSchema = z.strictObject({ nome: fieldValue.optional(), celular: fieldValue.optional(), telefone: fieldValue.optional(), email: fieldValue.optional(), cargo: fieldValue.optional() })
export type SubmissionFields = z.output<typeof submissionFieldsSchema>

export const formTestSchema = z.strictObject({ campos: submissionFieldsSchema.describe("Dados fictícios; nada é gravado") })

const utm = z.string().max(SITE_LIMITS.utm).nullish()
const click = z.string().max(SITE_LIMITS.clique).nullish()
const reference = z.strictObject({ id: utm, nome: utm })
/** Uma visita publicitária autorizada. Sem URL completa: só o caminho da página de entrada. */
export const visitSchema = z.strictObject({
    id: z.string().regex(/^[\w-]{8,64}$/),
    em: z.iso.datetime({ offset: true }).describe("Momento da visita"),
    pagina: z.string().max(200).regex(/^\/[^?#]*$/).nullish().describe("Caminho da página, sem parâmetros"),
    utm: z.strictObject({ source: utm, medium: utm, campaign: utm, term: utm, content: utm, id: utm }).partial().default({}),
    conjunto: reference.partial().nullish(),
    anuncio: reference.partial().nullish(),
    cliques: z.strictObject({ gclid: click, gbraid: click, wbraid: click, fbclid: click, fbc: click, fbp: click }).partial().default({}),
})
export type VisitInput = z.output<typeof visitSchema>

/** Botão de WhatsApp (ZC-97). */
const buttonBase = z.strictObject({
    nome: z.string().trim().min(2, "Informe o nome do botão").max(SITE_LIMITS.nome),
    identificador: z.string().trim().regex(FORM_ID_PATTERN, "Use letras minúsculas, números, hífen ou sublinhado").describe("Identificador usado no atributo data-zaturno-whatsapp; não muda depois"),
    seletor: z.string().trim().max(SITE_LIMITS.seletor).default("").describe("Seletor CSS dos links; vazio usa data-zaturno-whatsapp"),
    whatsappNumberId: objectId.describe("Número da Meta ou instância de WhatsApp Web da empresa"),
    mensagem: z.string().trim().max(SITE_LIMITS.mensagemWhatsapp, `Use no máximo ${SITE_LIMITS.mensagemWhatsapp} caracteres`).default("").describe("Mensagem inicial quando o link do site não tem texto"),
})
export const buttonCreateSchema = buttonBase
export type ButtonCreateInput = z.input<typeof buttonCreateSchema>
export type ButtonCreateData = z.output<typeof buttonCreateSchema>
export const buttonUpdateSchema = z.strictObject({
    versao,
    nome: buttonBase.shape.nome.optional(),
    seletor: z.string().trim().max(SITE_LIMITS.seletor).optional(),
    whatsappNumberId: objectId.optional(),
    mensagem: z.string().trim().max(SITE_LIMITS.mensagemWhatsapp, `Use no máximo ${SITE_LIMITS.mensagemWhatsapp} caracteres`).optional(),
    ativo: z.boolean().optional().describe("true identifica as conversas; false pausa o botão"),
})
export type ButtonUpdateInput = z.input<typeof buttonUpdateSchema>
export type ButtonUpdateData = z.output<typeof buttonUpdateSchema>
export const buttonTestSchema = z.strictObject({ texto: z.string().max(SITE_LIMITS.mensagemWhatsapp).optional().describe("Texto que o link do site já teria; vazio usa a mensagem do botão") })
export type ButtonTestData = z.output<typeof buttonTestSchema>

/** Sinais do visitante no envio (ZC-99): só com o compartilhamento autorizado. Do visitante, nunca do servidor do site. */
export const conversionSignalsSchema = z.strictObject({
    em: z.iso.datetime({ offset: true }).nullish().describe("Quando o site aceitou o formulário; sem ele, vale o recebimento"),
    pagina: z.string().max(400).regex(/^https?:\/\/[^/?#@\s]+\/[^?#\s]*$/).nullish().describe("Endereço da página do formulário, sem parâmetros nem fragmento"),
    navegador: z.string().trim().min(1).max(512).nullish().describe("User-Agent do visitante"),
    fbc: click.describe("Cookie _fbc do visitante"),
    fbp: click.describe("Cookie _fbp do visitante"),
    pixel: z
        .strictObject({ id: z.string().regex(/^\d{5,25}$/).describe("Pixel que mede o envio"), evento: z.string().regex(EVENT_NAME_PATTERN).describe("Nome do evento no Pixel") })
        .nullish()
        .describe("Só quando o Pixel do site mede este envio com o submissaoId como eventID. Precisa ser o Pixel e o evento do vínculo da Meta Ads"),
})
export type ConversionSignals = z.output<typeof conversionSignalsSchema>

const signed = z.string().min(20).max(2000)
export const attributionSchema = z.strictObject({ comprovante: signed.describe("Comprovante devolvido por /consentimento"), visitas: z.array(visitSchema).max(SITE_LIMITS.visitas), sinais: conversionSignalsSchema.nullish() })
export type AttributionInput = z.output<typeof attributionSchema>

const submissionId = z.string().regex(/^[\w-]{16,64}$/, "Use de 16 a 64 letras, números, hífen ou sublinhado").describe("Identificador opaco e estável do envio; repita-o nas retentativas e nos dois canais")

/** Corpo do script. */
export const captureSchema = z
    .strictObject({
        sessao: signed,
        submissaoId: submissionId,
        campos: submissionFieldsSchema.optional(),
        complemento: signed.optional().describe("No lugar de `campos`: recibo do envio já aceito, para acrescentar só a origem"),
        atribuicao: attributionSchema.nullish(),
    })
    .refine((value) => Boolean(value.campos) !== Boolean(value.complemento), { message: "Envie `campos` ou `complemento`" })
export type CaptureInput = z.output<typeof captureSchema>

/** Pedido de referência do script. O número, a empresa e o contato nunca vêm do navegador. */
export const referenceSchema = z.strictObject({
    sessao: signed,
    botao: z.string().regex(FORM_ID_PATTERN).describe("Identificador do botão"),
    solicitacao: submissionId.describe("Identificador opaco do pedido; repeti-lo devolve a mesma referência"),
    atribuicao: attributionSchema,
    outrosComprovantes: z.array(signed).max(SITE_LIMITS.origens).default([]).describe("Demais autorizações que cobrem as visitas, quando a origem veio de outro endereço do site"),
})
export type ReferenceInput = z.output<typeof referenceSchema>

const consentTexts = z.strictObject({ atribuicao: z.number().int().min(1).nullish(), compartilhamento: z.number().int().min(1).nullish() })
const consentFields = {
    atribuicao: z.boolean().describe("Atribuição publicitária interna"),
    compartilhamento: z.boolean().default(false).describe("Compartilhamento com plataformas de anúncios"),
    textos: consentTexts.default({}).describe("Versão do texto apresentado em cada finalidade autorizada"),
    referencia: z.string().trim().min(3).max(200).describe("Onde está a prova da manifestação no site (ex.: id do registro no CMP)"),
}
export const consentProofSchema = z.strictObject({ sessao: signed, ...consentFields })
export type ConsentProofInput = z.output<typeof consentProofSchema>

/** Pacote dos campos ocultos, repassado como veio pelo servidor do site. */
const packedAttribution = z
    .string()
    .max(40_000)
    .transform((value, ctx) => {
        if (!value.trim()) return null
        try {
            const parsed = attributionSchema.safeParse(JSON.parse(value))
            if (parsed.success) return parsed.data
        } catch {
            // Cai no erro abaixo.
        }
        ctx.addIssue({ code: "custom", message: "Pacote de origem inválido: repasse o campo oculto sem alterar" })
        return z.NEVER
    })
export const serverSubmissionSchema = z
    .strictObject({
        submissaoId: submissionId,
        campos: submissionFieldsSchema,
        atribuicao: z.union([attributionSchema, packedAttribution]).nullish().describe("Objeto do script ou o texto do campo oculto zaturno_atribuicao"),
        consentimento: z.strictObject({ ...consentFields, manifestadaEm: z.iso.datetime({ offset: true }) }).nullish().describe("Manifestação obtida pelo servidor do site, quando não há comprovante do script"),
        visitas: z.array(visitSchema).max(SITE_LIMITS.visitas).optional().describe("Visitas cobertas por `consentimento`"),
        sinais: conversionSignalsSchema.nullish().describe("Sinais do visitante cobertos por `consentimento`"),
    })
    .refine((value) => !(value.atribuicao && value.consentimento), { path: ["consentimento"], message: "Envie `atribuicao` ou `consentimento`, não os dois" })
    .refine((value) => !value.visitas?.length || value.consentimento, { path: ["visitas"], message: "As visitas precisam de `consentimento`" })
    .refine((value) => !value.sinais || value.consentimento, { path: ["sinais"], message: "Os sinais precisam de `consentimento`" })
export type ServerSubmissionInput = z.output<typeof serverSubmissionSchema>

export const webRevokeSchema = z
    .strictObject({ comprovante: signed.optional().describe("Comprovante da autorização, guardado pelo script"), submissaoId: submissionId.optional().describe("Só com a credencial privada: envio cuja autorização será revogada") })
    .refine((value) => Boolean(value.comprovante) !== Boolean(value.submissaoId), { message: "Envie `comprovante` ou `submissaoId`" })
export type WebRevokeInput = z.output<typeof webRevokeSchema>

export const diagnosticSchema = z
    .strictObject({
        sessao: signed,
        problemas: z.array(z.enum(SCRIPT_PROBLEMS)).max(SCRIPT_PROBLEMS.length).default([]),
        formulario: z.string().regex(FORM_ID_PATTERN).optional().describe("Formulário em que o problema aconteceu, quando houver um"),
        botoes: z.array(z.string().regex(FORM_ID_PATTERN)).max(50).default([]).describe("Botões de WhatsApp encontrados na página"),
    })
    .refine((value) => value.problemas.length > 0 || value.botoes.length > 0, { path: ["problemas"], message: "Informe um problema ou um botão encontrado" })

const transferCode = z.string().regex(/^[\w-]{32,64}$/).describe("Código aleatório criado pelo script; vale para uma autorização e por poucos minutos")
/** Origem levada a outro endereço autorizado do mesmo site: na URL vai só o código. */
export const transferSchema = z.strictObject({
    sessao: signed,
    codigo: transferCode,
    destino: siteOrigin.describe("Endereço autorizado que vai receber a origem"),
    expiraEm: z.iso.datetime({ offset: true }).describe("Fim do armazenamento no navegador de saída"),
    atribuicao: attributionSchema,
})
export type TransferInput = z.output<typeof transferSchema>
export const transferRedeemSchema = z.strictObject({ sessao: signed, codigo: transferCode, comprovante: signed.describe("Comprovante emitido no endereço de destino: a origem só sai com as mesmas finalidades e textos"), aplicada: z.boolean().default(false).describe("`true` depois de guardar a origem recebida: encerra o código") })
export type TransferRedeemInput = z.output<typeof transferRedeemSchema>

export const pendingQuerySchema = z.object({ siteId: objectId.optional(), formId: objectId.optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) })
export type PendingQuery = z.output<typeof pendingQuerySchema>
export const pendingResolveSchema = z.discriminatedUnion("acao", [
    z.strictObject({ acao: z.literal("escolher_contato"), contactId: objectId }),
    z.strictObject({ acao: z.literal("corrigir_celular"), celular: z.string().trim().min(8, "Informe o celular com DDD").max(30) }),
    z.strictObject({ acao: z.literal("descartar") }),
])
export type PendingResolveInput = z.output<typeof pendingResolveSchema>
