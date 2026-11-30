import { z } from "zod"
import { landingPublishSchemaFor } from "@nandobfer/integracoes/landing"
import { agentPagesSchema, storedAgentPagesSchema } from "./agent-pages-schema"
import { agentsHighlightSchema, storedAgentsHighlightSchema } from "./agents-highlight-schema"
import { LANDING_LIMITS, LANDING_SECTION_IDS } from "./constants"
import { highlightsField, iconField, itemId, range, text } from "./schema-helpers"

/**
 * Conteúdo da página de apresentação (integração "Landing Page", ZC-14): o mesmo schema no editor, na API e no MCP.
 * Cada publicação grava um conteúdo inteiro, validado aqui, com as páginas dos agentes OBRIGATÓRIAS (ZC-58): publicar
 * sem elas nunca as troca pelas de fábrica. Só a leitura do que está gravado (`storedLandingContentSchema`) completa
 * uma versão anterior à ZC-58 com as páginas de fábrica.
 */

const features = range("recurso(s)", LANDING_LIMITS.features)
const steps = range("passo(s)", LANDING_LIMITS.steps)

const contentShape = {
    seo: z.strictObject({
        titulo: text("o título nos buscadores", LANDING_LIMITS.seoTitle),
        descricao: text("a descrição nos buscadores", LANDING_LIMITS.seoDescription),
    }),
    botoes: z.strictObject({
        testarAgora: text("o texto do botão", LANDING_LIMITS.label),
        entrar: text("o texto do botão", LANDING_LIMITS.label),
        acessarMeusCrms: text("o texto do botão", LANDING_LIMITS.label),
    }),
    inicio: z.strictObject({
        chamada: text("o sobretítulo", LANDING_LIMITS.title),
        titulo: text("o título", LANDING_LIMITS.title),
        destaque: text("o trecho em destaque", LANDING_LIMITS.title),
        subtitulo: text("o subtítulo", LANDING_LIMITS.text),
        destaques: highlightsField,
    }),
    recursos: z.strictObject({
        rotuloMenu: text("o nome no menu", LANDING_LIMITS.label),
        chamada: text("o sobretítulo", LANDING_LIMITS.title),
        titulo: text("o título", LANDING_LIMITS.title),
        descricao: text("a descrição", LANDING_LIMITS.text),
        itens: z
            .array(
                z.strictObject({
                    id: itemId,
                    icone: iconField,
                    titulo: text("o título do recurso", LANDING_LIMITS.title),
                    texto: text("o texto do recurso", LANDING_LIMITS.text),
                }),
            )
            .min(...features.min)
            .max(...features.max),
    }),
    passos: z.strictObject({
        rotuloMenu: text("o nome no menu", LANDING_LIMITS.label),
        chamada: text("o sobretítulo", LANDING_LIMITS.title),
        titulo: text("o título", LANDING_LIMITS.title),
        itens: z
            .array(z.strictObject({ id: itemId, titulo: text("o título do passo", LANDING_LIMITS.title), texto: text("o texto do passo", LANDING_LIMITS.text) }))
            .min(...steps.min)
            .max(...steps.max),
    }),
    planos: z.strictObject({
        rotuloMenu: text("o nome no menu", LANDING_LIMITS.label),
        chamada: text("o sobretítulo", LANDING_LIMITS.title),
        titulo: text("o título", LANDING_LIMITS.title),
        descricao: text("a descrição", LANDING_LIMITS.text),
        rotuloDestaque: text("o selo do plano em destaque", LANDING_LIMITS.label),
    }),
    convite: z.strictObject({
        titulo: text("o título", LANDING_LIMITS.title),
        texto: text("o texto", LANDING_LIMITS.text),
    }),
    rodape: z.strictObject({
        frase: text("a frase do rodapé", LANDING_LIMITS.text),
    }),
    /** Ordem das seções do meio da página (a do array) e quais aparecem. Cada seção exatamente uma vez. */
    secoes: z
        .array(z.strictObject({ id: z.enum(LANDING_SECTION_IDS, { error: "Seção inválida" }), visivel: z.boolean({ error: "Informe se a seção aparece" }) }))
        .refine((list) => list.length === LANDING_SECTION_IDS.length && LANDING_SECTION_IDS.every((id) => list.some((section) => section.id === id)), "Cada seção precisa aparecer uma vez na ordem"),
    particulas: z.strictObject({
        /** Rede de linhas do início, sobre o fundo de partículas da página. */
        redeNoInicio: z.boolean({ error: "Informe se a rede aparece no início" }),
    }),
}

export const landingContentSchema = z.strictObject({
    ...contentShape,
    /** Páginas dos agentes (ZC-58), com o menu "Agentes": obrigatórias na publicação. */
    agentes: agentPagesSchema,
    /** Destaque animado do botão "Agentes" do topo (ZC-61): obrigatório na publicação. */
    destaqueAgentes: agentsHighlightSchema,
})

/**
 * Leitura de uma versão gravada: sem `agentes` (ou sem uma página) ou sem `destaqueAgentes`, vale o de fábrica. Nunca
 * na entrada.
 */
export const storedLandingContentSchema = z.strictObject({
    ...contentShape,
    agentes: storedAgentPagesSchema,
    destaqueAgentes: storedAgentsHighlightSchema,
})

export type LandingContent = z.output<typeof landingContentSchema>
export type LandingContentInput = z.input<typeof landingContentSchema>

/** Publicação de uma nova versão (mesmo schema na tela e na API), montada pelo módulo `/landing` da biblioteca (ZC-76). */
export const landingPublishSchema = landingPublishSchemaFor(landingContentSchema, LANDING_LIMITS.notes)
export type LandingPublishInput = z.input<typeof landingPublishSchema>
