import { z } from "zod"
import { LANDING_LIMITS } from "./constants"
import { highlightsField, iconField, itemId, range, scoreField, text } from "./schema-helpers"

/**
 * Conteúdo das páginas dos agentes (ZC-58), dentro do conteúdo da integração "Landing Page". Aqui ficam as partes
 * SEM o valor de fábrica; `agent-pages-schema.ts` junta tudo com os `.default(...)` (o conteúdo de fábrica tipa por
 * estas partes, sem ciclo de tipos).
 */

const { label, title, text: long, seoTitle, seoDescription } = LANDING_LIMITS

const features = range("recurso(s)", LANDING_LIMITS.features)
const steps = range("passo(s)", LANDING_LIMITS.steps)
const messages = range("mensagem(ns)", LANDING_LIMITS.demoMessages)
const clients = range("cliente(s)", LANDING_LIMITS.demoClients)
const scenes = range("cena(s)", LANDING_LIMITS.demoScenes)
const actions = range("ação(ões)", LANDING_LIMITS.demoActions)
const candidates = range("candidata(s)", LANDING_LIMITS.demoCandidates)

const iconItem = (what: string) => z.strictObject({ id: itemId, icone: iconField, titulo: text(`o título do ${what}`, title), texto: text(`o texto do ${what}`, long) })

/** Partes comuns de toda página de agente; `roteiro` é o da demonstração de cada um. */
function agentPage<R extends z.ZodType>(roteiro: R) {
    return z.strictObject({
        seo: z.strictObject({
            titulo: text("o título nos buscadores", seoTitle),
            descricao: text("a descrição nos buscadores", seoDescription),
        }),
        rotuloMenu: text("o nome no menu Agentes", label),
        inicio: z.strictObject({
            chamada: text("o sobretítulo", title),
            titulo: text("o título", title),
            destaque: text("o trecho em destaque", title),
            subtitulo: text("o subtítulo", long),
            destaques: highlightsField,
        }),
        demonstracao: z.strictObject({
            rotuloMenu: text("o nome no menu do topo", label),
            chamada: text("o sobretítulo", title),
            titulo: text("o título", title),
            descricao: text("a descrição", long),
            roteiro,
        }),
        passos: z.strictObject({
            rotuloMenu: text("o nome no menu do topo", label),
            chamada: text("o sobretítulo", title),
            titulo: text("o título", title),
            itens: z
                .array(iconItem("passo"))
                .min(...steps.min)
                .max(...steps.max),
        }),
        recursos: z.strictObject({
            rotuloMenu: text("o nome no menu do topo", label),
            chamada: text("o sobretítulo", title),
            titulo: text("o título", title),
            descricao: text("a descrição", long),
            itens: z
                .array(iconItem("recurso"))
                .min(...features.min)
                .max(...features.max),
        }),
        convite: z.strictObject({
            titulo: text("o título", title),
            texto: text("o texto", long),
        }),
    })
}

export const ATTENDANT_MESSAGE_AUTHORS = ["cliente", "agente", "aviso"] as const
export type AttendantMessageAuthor = (typeof ATTENDANT_MESSAGE_AUTHORS)[number]

/** Conversa no WhatsApp: o cliente escreve, o agente responde e o aviso marca a passagem ao vendedor. */
const attendantScript = z.strictObject({
    contato: text("o nome do contato", label),
    mensagens: z
        .array(
            z.strictObject({
                id: itemId,
                autor: z.enum(ATTENDANT_MESSAGE_AUTHORS, { error: "Escolha quem envia" }),
                texto: text("o texto da mensagem", long),
            }),
        )
        .min(...messages.min)
        .max(...messages.max),
})

/** Base classificada: nota, classe, sinal (ex.: momento de recompra) e se foi indicado na campanha. */
const classifierScript = z.strictObject({
    clientes: z
        .array(
            z.strictObject({
                id: itemId,
                nome: text("o nome do cliente", title),
                classe: text("a classe", label),
                nota: scoreField,
                sinal: text("o sinal", label),
                indicado: z.boolean({ error: "Informe se é indicado" }),
            }),
        )
        .min(...clients.min)
        .max(...clients.max),
})

/** Pedidos em linguagem natural que viram ações no CRM e uma resposta. */
const assistantScript = z.strictObject({
    cenas: z
        .array(
            z.strictObject({
                id: itemId,
                pedido: text("o pedido", long),
                acoes: z
                    .array(z.strictObject({ id: itemId, texto: text("a ação", title) }))
                    .min(...actions.min)
                    .max(...actions.max),
                resposta: text("a resposta", long),
            }),
        )
        .min(...scenes.min)
        .max(...scenes.max),
})

/** Busca na web, candidatas pontuadas e a aprovada que vira cliente + lead. */
const prospectorScript = z.strictObject({
    busca: text("a busca", title),
    candidatas: z
        .array(
            z.strictObject({
                id: itemId,
                nome: text("o nome da empresa", title),
                local: text("a cidade", label),
                nota: scoreField,
                aprovada: z.boolean({ error: "Informe se é aprovada" }),
            }),
        )
        .min(...candidates.min)
        .max(...candidates.max)
        .refine((list) => list.some((item) => item.aprovada), "Marque ao menos uma candidata como aprovada"),
    resultado: z.strictObject({
        titulo: text("o título do resultado", title),
        texto: text("o texto do resultado", long),
    }),
})

export const agentMenuSchema = z.strictObject({ rotulo: text("o nome do menu", label) })
export const attendantPageSchema = agentPage(attendantScript)
export const classifierPageSchema = agentPage(classifierScript)
export const assistantPageSchema = agentPage(assistantScript)
export const prospectorPageSchema = agentPage(prospectorScript)

export type AgentMenuContent = z.output<typeof agentMenuSchema>
export type AttendantPage = z.output<typeof attendantPageSchema>
export type ClassifierPage = z.output<typeof classifierPageSchema>
export type AssistantPage = z.output<typeof assistantPageSchema>
export type ProspectorPage = z.output<typeof prospectorPageSchema>
export type AgentPageContent = AttendantPage | ClassifierPage | AssistantPage | ProspectorPage

export interface AgentPagesContent {
    menu: AgentMenuContent
    atendente: AttendantPage
    classificador: ClassifierPage
    assistente: AssistantPage
    garimpeiro: ProspectorPage
}
