import { z } from "zod"
import { CONSENT_PURPOSES, MANUAL_CONSENT_SOURCES, INTERACTION_KINDS, JOURNEY_PAGE_SIZE, ORIGIN_CLASSES, RETENTION_LABELS, RETENTION_MAX_DAYS, type RetentionField } from "./constants"

export const CONSENT_TEXT_MIN = 20
export const CONSENT_TEXT_MAX = 2000
export const EVIDENCE_REF_MAX = 300

const term = (field: RetentionField) =>
    z
        .number({ error: `Informe ${RETENTION_LABELS[field]} em dias` })
        .int("Use um número inteiro de dias")
        .min(1, "O prazo precisa ser de ao menos 1 dia")
        .max(RETENTION_MAX_DAYS, `Use no máximo ${RETENTION_MAX_DAYS} dias`)

/** Os quatro prazos globais (formulário, API e consulta de impacto). */
export const retentionTermsSchema = z
    .strictObject({
        validadeAutorizacao: term("validadeAutorizacao"),
        retencaoEvidencias: term("retencaoEvidencias"),
        retencaoJornada: term("retencaoJornada"),
        retencaoComprovantes: term("retencaoComprovantes"),
    })
    .refine((terms) => terms.retencaoEvidencias <= terms.retencaoJornada, { path: ["retencaoEvidencias"], message: "As evidências não podem durar mais que a jornada a que pertencem" })

export const policyImpactSchema = z.strictObject({ versao: z.number().int().min(0), prazos: retentionTermsSchema })
export const policyUpdateSchema = policyImpactSchema.extend({ confirmacao: z.string().max(128).nullish() })
export type PolicyUpdateInput = z.infer<typeof policyUpdateSchema>

const consentText = z.string().trim().min(CONSENT_TEXT_MIN, `Escreva ao menos ${CONSENT_TEXT_MIN} caracteres`).max(CONSENT_TEXT_MAX, `Use no máximo ${CONSENT_TEXT_MAX} caracteres`)

const selection=z.array(z.string().regex(/^[a-f\d]{24}$/, "Evento inválido")).refine(ids=>new Set(ids).size===ids.length,"Evento repetido")
export const indicatorsSchema=z.strictObject({qualificados:selection, demonstracoes:selection})
export const marketingSettingsPatchSchema = z
    .strictObject({
        versao: z.number().int().min(0).describe("Versão lida da configuração (protege a edição concorrente)"),
        ativo: z.boolean().optional().describe("Liga ou desliga o módulo Marketing da empresa"),
        indicadores: indicatorsSchema.optional(),
        finalidades: z.array(z.enum(CONSENT_PURPOSES)).max(CONSENT_PURPOSES.length).optional().describe("Finalidades publicitárias habilitadas"),
        textos: z.strictObject({ atribuicao: consentText.optional(), compartilhamento: consentText.optional() }).optional().describe("Texto apresentado ao contato em cada finalidade; mudar cria uma versão nova"),
    })
    .refine((value) => value.indicadores !== undefined || value.ativo !== undefined || value.finalidades !== undefined || value.textos !== undefined, { message: "Informe o que mudar" })
export type MarketingSettingsPatch = z.infer<typeof marketingSettingsPatchSchema>

export const consentRegisterSchema = z.strictObject({
    finalidade: z.enum(CONSENT_PURPOSES, { error: "Escolha a finalidade" }),
    manifestacao: z.enum(["autorizada", "recusada"], { error: "Informe a manifestação do contato" }),
    fonte: z.enum(MANUAL_CONSENT_SOURCES, { error: "Informe como o contato se manifestou" }),
    manifestadaEm: z.iso.datetime({ offset: true, error: "Informe a data e a hora da manifestação" }).describe("Quando o contato se manifestou (ISO 8601)"),
    textoVersao: z.number().int().min(0).describe("Versão do texto apresentado ao contato (0 só em recusa sem texto)"),
    evidenciaRef: z.string().trim().min(3, "Diga onde está a prova da manifestação").max(EVIDENCE_REF_MAX, `Use no máximo ${EVIDENCE_REF_MAX} caracteres`).describe("Onde está a prova da manifestação"),
})
export type ConsentRegisterInput = z.infer<typeof consentRegisterSchema>

export const consentRevokeSchema = z.strictObject({ finalidade: z.enum(CONSENT_PURPOSES, { error: "Escolha a finalidade" }) })

export const journeyQuerySchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(JOURNEY_PAGE_SIZE) })

/** Filtros publicitários do funil (Kanban, Lista e ações por filtro). */
export const marketingFilterShape = {
    origemMarketing: z.enum(ORIGIN_CLASSES).optional().describe("Origem publicitária do lead"),
    campanhaMarketing: z.string().trim().min(1).max(210).optional().describe("Campanha publicitária (id de marketing_campanhas_listar)"),
    formularioMarketing: z.string().trim().min(1).max(100).optional().describe("Formulário da Meta (id de marketing_formularios_listar)"),
    tipoInteracao: z.enum(INTERACTION_KINDS).optional().describe("Se a origem ou a campanha é da aquisição ou de uma interação posterior"),
}
export interface MarketingLeadFilter {
    origemMarketing?: z.infer<typeof marketingFilterShape.origemMarketing>
    campanhaMarketing?: string
    formularioMarketing?: string
    tipoInteracao?: z.infer<typeof marketingFilterShape.tipoInteracao>
}
