import { Types } from "mongoose"
import { z } from "zod"
import { dbConnect } from "@/lib/db"
import { Client } from "@/lib/db/models/Client"
import { userDisplayNames } from "@/features/users/services/user-display-names"
import { DomainError } from "@/lib/auth/company-route"
import type { CompanyContext } from "@/lib/auth/context"
import { loadAiFeature } from "@/features/ai/server/settings"
import { decideConversationOwner } from "@/features/conversations/services/conversation-assignment"
import { createKnowledgePort } from "../knowledge/search-service"
import { createAiBrain } from "../engine/ai-brain"
import { runAgentTurn } from "../engine/run-turn"
import { EMPTY_STATE, type AgentBrain, type SessionState, type TurnResult } from "../engine/types"
import { handoffReasonLabel, QUOTE_REASONS } from "../constants"
import { salesAgentConfigSchema } from "../schemas"
import { firstName, handoffMessage, quoteItemsFrom } from "../utils/rules"
import { buildHandoffSummary } from "../utils/summary"
import { buildAgentContext } from "./context-service"
import { inMemoryContactMemoryPort } from "./contact-memory-service"
import { createCommercePort } from "./commerce-service"
import { simulatedQuoteDocument } from "./simulated-quote"
import type { QuotePreviewDto } from "@/features/funnel/types"
import { agentBrainSettings, agentJevPort } from "./agent-ai-settings"
import { assertCanConfigure, salesAgentAiAvailability } from "./settings-service"
import { segmentFor } from "./context-service"

/**
 * Simulador (Configurações › Agente Vendedor): o MESMO motor do atendimento, com a configuração
 * em edição, sem enviar mensagem nem gravar nada (conversa, lead, cotação, memória). O estado da
 * conversa simulada vive no navegador e volta a cada mensagem.
 */

const stateSchema: z.ZodType<SessionState> = z.object({
    apresentado: z.boolean(),
    qualificacao: z.array(z.object({ perguntaId: z.string().nullable(), informacao: z.string(), valor: z.string(), origem: z.enum(["texto", "audio", "foto"]), confirmada: z.boolean() })),
    considerados: z.array(z.string()),
    escolhidos: z.array(z.object({ productId: z.string(), nome: z.string(), quantidade: z.number().nullable(), ofertaExtra: z.boolean() })),
    jogadas: z.array(z.object({ jogada: z.enum(["recompra", "familia_certa", "completar_conjunto", "subir_familia", "reativacao", "volume"]), situacao: z.enum(["aceita", "recusada", "nao_oferecida"]), motivo: z.enum(["limite", "controle", "passagem"]).nullable(), detalhe: z.string() })),
    ofertaExtraFeita: z.boolean(),
    contadores: z.object({ foraEscopo: z.number(), naoEntendeu: z.number(), semAvanco: z.number(), midiaNaoSuportada: z.number(), mensagensCliente: z.number(), mensagensAgente: z.number() }),
    // A sessão simulada também guarda as ferramentas usadas (como o atendimento real).
    ferramentas: z.array(z.object({ ferramenta: z.string().max(60), entrada: z.string().max(400), resultado: z.string().max(2000), em: z.string().max(40) })).max(60).default([]),
    precos: z.array(z.number()).max(200).default([]),
    cotacoes: z.array(z.string().max(2000)).max(20).default([]),
}) as unknown as z.ZodType<SessionState>

export const simulateSchema = z.object({
    config: salesAgentConfigSchema.optional(),
    /** Cliente cadastrado para simular o perfil de compra; `null` = contato não identificado. */
    clientId: z.string().regex(/^[a-f\d]{24}$/i).nullable().default(null),
    grupo: z.enum(["jogadas", "controle"]).default("jogadas"),
    historico: z.array(z.object({ autor: z.enum(["cliente", "agente"]), texto: z.string().max(4000) })).max(60).default([]),
    mensagem: z.string().trim().min(1, "Escreva a mensagem").max(4000),
    estado: stateSchema.optional(),
    memorias: z.array(z.object({ id: z.string(), texto: z.string(), resumo: z.string().optional() })).max(20).default([]),
})
export type SimulateInput = z.infer<typeof simulateSchema>

export interface SimulateResult {
    mensagens: string[]
    estado: SessionState
    memorias: Array<{ id: string; texto: string; resumo: string }>
    painel: TurnResult["trace"] & { segmento: string; grupo: "jogadas" | "controle"; perfilIndisponivel: boolean }
    /** Cotação que o agente enviaria, com o conteúdo do PDF (nada é criado nem enviado no simulador). */
    cotacao: (NonNullable<TurnResult["cotacao"]> & { documento: QuotePreviewDto }) | null
    passagem: null | { motivo: string; destino: string; mensagem: string; resumo: string; cotacao: Array<{ nome: string; quantidade: number; aConfirmar: boolean }> | null }
}

let simulatorBrain: ((settings: Parameters<typeof createAiBrain>[0]) => AgentBrain) | null = null
/** Testes: cérebro falso. */
export function setSimulatorBrain(factory: typeof simulatorBrain) {
    simulatorBrain = factory
}

export async function simulateTurn(ctx: CompanyContext, input: SimulateInput): Promise<SimulateResult> {
    await assertCanConfigure(ctx)
    await dbConnect()
    const ia = await salesAgentAiAvailability()
    if (!ia.available) throw new DomainError(409, ia.reason ?? "O serviço de IA está indisponível", "AI_UNAVAILABLE")
    const feature = await loadAiFeature("sales-agent")
    const client = input.clientId ? await Client.findOne({ _id: input.clientId, companyId: ctx.companyId }).select("_id razaoSocial nomeFantasia").lean() : null
    if (input.clientId && !client) throw new DomainError(404, "Cliente não encontrado")
    const clientId = client ? (client._id as Types.ObjectId) : null
    const segmento = await segmentFor(ctx.companyId, clientId)
    const fakeConversation = { _id: new Types.ObjectId(), contactId: new Types.ObjectId(), clientId }
    const { context, catalog } = await buildAgentContext({
        companyId: ctx.companyId,
        conversation: fakeConversation,
        segmento,
        grupo: input.grupo,
        configOverride: input.config,
        contactMemories: input.memorias.map((memory) => ({ id: memory.id, texto: memory.texto })),
        history: input.historico.map((line) => ({ autor: line.autor, texto: line.texto, em: "simulação" })),
    })
    context.contato = { nome: client ? (client.nomeFantasia || client.razaoSocial) : "Cliente simulado", primeiroNome: "", identificado: Boolean(client), cargo: null }
    const memory = inMemoryContactMemoryPort(input.memorias)
    const factory = simulatorBrain ?? createAiBrain
    const brain = factory(agentBrainSettings(feature.settings, ctx.companyId, "sales-agent"))
    const jevPort = agentJevPort(feature.settings, ctx.companyId)
    const result = await runAgentTurn({ context, state: input.estado ?? EMPTY_STATE, incoming: [{ tipo: "texto", texto: input.mensagem, arquivo: null }] }, { brain, catalog, memory, jev: jevPort, commerce: createCommercePort(ctx.companyId, clientId), knowledge: createKnowledgePort(ctx.companyId) })

    let passagem: SimulateResult["passagem"] = null
    if (result.passagem) {
        const decision = clientId ? await decideConversationOwner({ companyId: new Types.ObjectId(ctx.companyId), clientId, filialId: null }, { origem: "agente" }) : null
        const sellerId = decision?.tipo === "atribuir" ? decision.userId : null
        const sellerName = sellerId ? ((await userDisplayNames([sellerId])).get(sellerId) ?? null) : null
        const motivo = handoffReasonLabel(result.passagem.motivo, result.passagem.assunto)
        const canQuote = QUOTE_REASONS.has(result.passagem.motivo) && result.state.escolhidos.length > 0 && Boolean(clientId)
        const names = new Map(result.state.escolhidos.map((item) => [item.productId, item.nome]))
        const cotacao = canQuote ? quoteItemsFrom(result.state.escolhidos).map((item) => ({ nome: names.get(item.productId) ?? item.productId, quantidade: item.quantidade, aConfirmar: item.aConfirmar })) : null
        const summary = buildHandoffSummary({
            motivo,
            segmento,
            grupo: input.grupo,
            qualificacao: result.state.qualificacao,
            considerados: (await catalog.byIds(result.state.considerados)).map((product) => product.nome),
            escolhidos: result.state.escolhidos,
            jogadas: result.state.jogadas,
            perfilIndisponivel: context.perfil.indisponivel,
            frota: context.perfil.frota,
            semCliente: !clientId,
            indisponivel: result.passagem.motivo === "agente_indisponivel",
            cotacao: cotacao ? "(simulada)" : null,
        })
        passagem = { motivo, destino: sellerName ?? "Bolsão", mensagem: handoffMessage({ sellerFirstName: sellerName ? firstName(sellerName) : null, now: new Date(), motivo: result.passagem.motivo }), resumo: summary.texto, cotacao }
    }
    const cotacao = result.cotacao
        ? { ...result.cotacao, documento: await simulatedQuoteDocument({ ctx, clientId, contatoNome: context.contato.nome, request: result.cotacao, prazoDias: context.config.assuntos.cotacaoPrazoDias ?? null }) }
        : null
    return {
        mensagens: result.mensagens,
        estado: result.state,
        memorias: memory.list(),
        painel: { ...result.trace, segmento, grupo: input.grupo, perfilIndisponivel: context.perfil.indisponivel },
        cotacao,
        passagem,
    }
}
