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
import { checkRobotMessage, robotToolRecord, type RobotCheckInput, type RobotVerdict } from "../engine/robot-check"
import { ROBOT_HISTORY_LIMIT } from "../utils/jev-robot"
import { createRobotCheckPort } from "./robot-check-service"
import { createSimulationCollector, failureOf, type SimulationCollector } from "./simulation-log/collector"
import { scheduleSimulationLog } from "./simulation-log/record"

/**
 * Simulador (Configurações › Agente Atendente): o MESMO motor do atendimento, com a configuração
 * em edição, sem enviar mensagem nem gravar conversa, lead, cotação, proposta ou memória. O estado da
 * conversa simulada vive no navegador e volta a cada mensagem. A única gravação é o log técnico do turno (ZC-70,
 * `sales_agent_simulation_logs`, retenção da integração IA › Agente Atendente): toda resposta autorizada gera um
 * registro, inclusive as falhas (R2, dono em 27/11/2026), e falhar ao gravar nunca muda a resposta.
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

/** Motivo gravado no log quando a entrada simulada é `nao_suportada` (mensagem de botão ou lista de outro robô). */
export const SIMULATED_UNSUPPORTED_REASON = "mensagem_interativa_botao_ou_lista"

export const simulateSchema = z.object({
    config: salesAgentConfigSchema.optional(),
    /** Cliente cadastrado para simular o perfil de compra; `null` = contato não identificado. */
    clientId: z.string().regex(/^[a-f\d]{24}$/i).nullable().default(null),
    grupo: z.enum(["jogadas", "controle"]).default("jogadas"),
    historico: z.array(z.object({ autor: z.enum(["cliente", "agente"]), texto: z.string().max(4000) })).max(60).default([]),
    /** ZC-69 (D5): `nao_suportada` simula a mensagem de botão ou lista de outro robô (sem texto). */
    tipo: z.enum(["texto", "nao_suportada"]).default("texto"),
    mensagem: z.string().trim().max(4000).default(""),
    estado: stateSchema.optional(),
    memorias: z.array(z.object({ id: z.string(), texto: z.string(), resumo: z.string().optional() })).max(20).default([]),
    /** ZC-70: agrupa os turnos da mesma conversa simulada no log (ausente = um por turno). */
    sessaoId: z.string().trim().min(1).max(64).optional(),
    turno: z.number().int().min(1).max(10_000).optional(),
}).superRefine((value, ctx) => {
    if (value.tipo === "texto" && !value.mensagem) ctx.addIssue({ code: "custom", path: ["mensagem"], message: "Escreva a mensagem" })
})
export type SimulateInput = z.input<typeof simulateSchema>

export interface SimulateResult {
    mensagens: string[]
    estado: SessionState
    memorias: Array<{ id: string; texto: string; resumo: string }>
    /** `robo`: checagem de robô (ZC-69); `ignorada` = o agente não respondeu. */
    painel: TurnResult["trace"] & { segmento: string; grupo: "jogadas" | "controle"; perfilIndisponivel: boolean; robo?: RobotVerdict | null }
    /** Cotação que o agente enviaria, com o conteúdo do PDF (nada é criado nem enviado no simulador). */
    cotacao: (NonNullable<TurnResult["cotacao"]> & { documento: QuotePreviewDto }) | null
    passagem: null | { motivo: string; destino: string; mensagem: string; resumo: string; cotacao: Array<{ nome: string; quantidade: number; aConfirmar: boolean }> | null }
}

let simulatorBrain: ((settings: Parameters<typeof createAiBrain>[0]) => AgentBrain) | null = null
/** Testes: cérebro falso. */
export function setSimulatorBrain(factory: typeof simulatorBrain) {
    simulatorBrain = factory
}

let simulatorRobotPort: typeof createRobotCheckPort = createRobotCheckPort
/** Testes: verificador "é robô?" falso. */
export function setSimulatorRobotPortFactory(factory: typeof createRobotCheckPort | null) {
    simulatorRobotPort = factory ?? createRobotCheckPort
}

/**
 * Checagem de robô no Simulador (ZC-69): a MESMA do atendimento, com a configuração em edição. A repetição compara com a
 * última fala do cliente no histórico simulado.
 */
function simulatorRobotInput(input: z.infer<typeof simulateSchema>): RobotCheckInput {
    const lastClient = input.historico.map((line) => line.autor).lastIndexOf("cliente")
    return {
        tipo: input.tipo === "nao_suportada" ? "unsupported" : "text",
        texto: input.tipo === "nao_suportada" ? null : input.mensagem,
        anterior: lastClient >= 0 ? { tipo: "text", texto: input.historico[lastClient]!.texto } : null,
        respostaEntre: lastClient >= 0 && input.historico.slice(lastClient + 1).some((line) => line.autor === "agente"),
        historico: input.historico.slice(-ROBOT_HISTORY_LIMIT).map((line) => ({ autor: line.autor, texto: line.texto })),
        ultimaMensagemAgente: [...input.historico].reverse().find((line) => line.autor === "agente")?.texto ?? null,
    }
}

export async function simulateTurn(ctx: CompanyContext, rawInput: SimulateInput): Promise<SimulateResult> {
    const input = simulateSchema.parse(rawInput)
    await assertCanConfigure(ctx)
    // Daqui em diante, toda resposta (sucesso ou erro) gera exatamente um registro no log (R2).
    const collector = createSimulationCollector({
        companyId: ctx.companyId,
        userId: ctx.auth?.userId ?? null,
        perfis: (ctx.auth?.roles ?? []).map((role) => role.nome || role.slug || role.id),
        viewAs: Boolean(ctx.auth?.viewAs),
        sessaoId: input.sessaoId ?? new Types.ObjectId().toHexString(),
        turno: input.turno ?? null,
        configOrigem: input.config ? "editor" : "salva",
    })
    collector.draft.entrada = {
        tipo: input.tipo,
        // A única origem de `nao_suportada` no Simulador é a ação "Simular mensagem de botão ou lista" (ZC-69, D5).
        motivo: input.tipo === "nao_suportada" ? SIMULATED_UNSUPPORTED_REASON : null,
        mensagem: input.mensagem, historico: input.historico, clientId: input.clientId, grupo: input.grupo, memorias: input.memorias, estadoEntrada: input.estado ?? EMPTY_STATE }
    try {
        const result = await runSimulation(ctx, input, collector)
        collector.draft.resultado = { ...collector.draft.resultado, mensagens: result.mensagens, estadoSaida: result.estado, memoriasSaida: result.memorias, painel: result.painel, passagem: result.passagem, cotacao: result.cotacao ? { ...result.cotacao, documento: quoteDocumentForLog(result.cotacao.documento) } : null }
        collector.draft.ferramentas = result.painel.ferramentas
        return result
    } catch (error) {
        collector.draft.falha = failureOf(error, collector.draft.etapa)
        throw error
    } finally {
        scheduleSimulationLog(collector.draft)
    }
}

/** Documento da cotação simulada no log: itens, preços e total, sem logo nem imagens. */
function quoteDocumentForLog(documento: QuotePreviewDto): unknown {
    const strip = (value: unknown): unknown => {
        if (Array.isArray(value)) return value.map(strip)
        if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([key]) => !/logo|imagem|image|foto/i.test(key)).map(([key, item]) => [key, strip(item)]))
        return value
    }
    return strip(documento)
}

async function runSimulation(ctx: CompanyContext, input: z.infer<typeof simulateSchema>, collector: SimulationCollector): Promise<SimulateResult> {
    const draft = collector.draft
    draft.etapa = "disponibilidade"
    await dbConnect()
    const ia = await salesAgentAiAvailability()
    if (!ia.available) throw new DomainError(409, ia.reason ?? "O serviço de IA está indisponível", "AI_UNAVAILABLE")
    const feature = await loadAiFeature("sales-agent")
    const ai = feature.settings
    draft.modelo = {
        provider: ai.provider ?? null,
        model: ai.model ?? null,
        variant: ai.variant ?? null,
        temperature: ai.temperature ?? null,
        maxOutputTokens: ai.maxOutputTokens ?? null,
        timeoutSeconds: ai.timeoutSeconds ?? null,
        fallbacks: ai.fallbacks ?? [],
        jev: ai.jev ?? null,
        robo: ai.robo ? { fonte: ai.robo.fonte, provider: ai.robo.provider, model: ai.robo.model, variant: ai.robo.variant } : null,
    }
    draft.etapa = "cliente"
    const client = input.clientId ? await Client.findOne({ _id: input.clientId, companyId: ctx.companyId }).select("_id razaoSocial nomeFantasia").lean() : null
    if (input.clientId && !client) throw new DomainError(404, "Cliente não encontrado")
    const clientId = client ? (client._id as Types.ObjectId) : null
    draft.entrada.cliente = client ? { id: String(client._id), nome: client.nomeFantasia || client.razaoSocial } : null
    draft.etapa = "contexto"
    const segmento = await segmentFor(ctx.companyId, clientId)
    draft.entrada.segmento = segmento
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
    draft.config = context.config
    draft.entrada.perfilIndisponivel = context.perfil.indisponivel
    const memory = inMemoryContactMemoryPort(input.memorias)
    const factory = simulatorBrain ?? createAiBrain
    // O embrulho registra cada chamada ao modelo; o observador, o prompt e as tentativas (ZC-70).
    const brain = collector.wrapBrain(factory({ ...agentBrainSettings(feature.settings, ctx.companyId, "sales-agent"), observe: collector.observer }))
    const jevPort = agentJevPort(feature.settings, ctx.companyId)
    const estado = input.estado ?? EMPTY_STATE
    const painelBase = { segmento, grupo: input.grupo, perfilIndisponivel: context.perfil.indisponivel }
    const robotConfig = context.config.assuntos.robo
    let robo: RobotVerdict | null = null
    if (robotConfig.ignorar) {
        draft.etapa = "robo"
        robo = await checkRobotMessage(simulatorRobotInput(input), { confirmarIa: robotConfig.confirmarIa, port: robotConfig.confirmarIa ? simulatorRobotPort(feature.settings, ctx.companyId) : null })
        if (robo.ignorada) {
            // Remetente automático: o agente não responde e o estado do atendimento simulado não muda.
            return {
                mensagens: [],
                estado,
                memorias: memory.list(),
                painel: { qualificadas: estado.qualificacao, considerados: [], jogadas: estado.jogadas, gatilho: null, erro: null, ferramentas: [robotToolRecord(robo)], documentos: [], jev: null, robo, ...painelBase },
                cotacao: null,
                passagem: null,
            }
        }
    }
    draft.etapa = "motor"
    const result = await runAgentTurn({ context, state: estado, incoming: [input.tipo === "nao_suportada" ? { tipo: "nao_suportada", texto: null, arquivo: null } : { tipo: "texto", texto: input.mensagem, arquivo: null }] }, { brain, catalog, memory, jev: jevPort, commerce: createCommercePort(ctx.companyId, clientId), knowledge: createKnowledgePort(ctx.companyId) })
    if (robo?.ia) result.trace.ferramentas = [robotToolRecord(robo), ...result.trace.ferramentas]
    // Tudo o que o motor já produziu vai ao log agora: se a passagem ou a cotação falharem depois, a trilha fica.
    draft.resultado = {
        mensagens: result.mensagens,
        estadoSaida: result.state,
        memoriasSaida: memory.list(),
        painel: { ...result.trace, ...painelBase, robo },
        passagemMotor: result.passagem,
        cotacaoPedido: result.cotacao,
        memoriasEventos: result.memorias,
    }
    draft.ferramentas = result.trace.ferramentas
    draft.etapa = "passagem"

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
    draft.etapa = "cotacao"
    const cotacao = result.cotacao
        ? { ...result.cotacao, documento: await simulatedQuoteDocument({ ctx, clientId, contatoNome: context.contato.nome, request: result.cotacao, prazoDias: context.config.assuntos.cotacaoPrazoDias ?? null }) }
        : null
    return {
        mensagens: result.mensagens,
        estado: result.state,
        memorias: memory.list(),
        painel: { ...result.trace, ...painelBase, robo },
        cotacao,
        passagem,
    }
}
