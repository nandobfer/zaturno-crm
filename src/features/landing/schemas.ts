import { z } from "zod"
import { LANDING_FEATURE_ICONS, LANDING_LIMITS, LANDING_SECTION_IDS } from "./constants"

/**
 * Conteúdo da página de apresentação (integração "Landing Page", ZC-14): o mesmo schema no editor e na API. Cada
 * publicação grava um conteúdo inteiro, validado aqui.
 */

const text = (label: string, max: number) =>
    z
        .string({ error: `Informe ${label}` })
        .trim()
        .min(1, `Informe ${label}`)
        .max(max, `Use no máximo ${max} caracteres`)

const itemId = z.string({ error: "Item inválido" }).trim().min(1, "Item inválido").max(60, "Item inválido")

const range = (label: string, { min, max }: { min: number; max: number }) => ({
    min: [min, min === 1 ? `Mantenha ao menos 1 ${label}` : `Mantenha ao menos ${min} ${label}`] as const,
    max: [max, `Use no máximo ${max} ${label}`] as const,
})

const features = range("recurso(s)", LANDING_LIMITS.features)
const steps = range("passo(s)", LANDING_LIMITS.steps)

export const landingContentSchema = z.strictObject({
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
        destaques: z
            .array(z.strictObject({ id: itemId, texto: text("o destaque", LANDING_LIMITS.title) }))
            .max(LANDING_LIMITS.highlights.max, `Use no máximo ${LANDING_LIMITS.highlights.max} destaques`),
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
                    icone: z.enum(LANDING_FEATURE_ICONS, { error: "Escolha um ícone" }),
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
})

export type LandingContent = z.output<typeof landingContentSchema>
export type LandingContentInput = z.input<typeof landingContentSchema>

/** Publicação de uma nova versão (mesmo schema na tela e na API). */
export const landingPublishSchema = z.strictObject({
    conteudo: landingContentSchema,
    notas: z.string().trim().max(LANDING_LIMITS.notes, `Use no máximo ${LANDING_LIMITS.notes} caracteres`).default(""),
})
export type LandingPublishInput = z.input<typeof landingPublishSchema>
