import { consumeQuota, PlanLimitError, releaseQuota, type QuotaReservation } from "@/features/company-plan/services/plan-limits"
import { randomUUID } from "node:crypto"
import { Types } from "mongoose"
import { dbConnect } from "@/lib/db"
import { AgentSession, type IAgentSession } from "@/lib/db/models/AgentSession"
import { Contact, type IContact } from "@/lib/db/models/Contact"
import { Conversation, type IConversation } from "@/lib/db/models/Conversation"
import { Message, type IMessage } from "@/lib/db/models/Message"
import { loggerFor } from "@/lib/logger"
import { runAfterResponse } from "@/lib/after-response"
import { getFileBuffer } from "@/lib/storage/s3"
import { isOptedOut } from "@/features/conversations/services/contact-opt-out"
import { downloadInboundMedia } from "@/features/conversations/services/message-media-service"
import { loadAiFeature } from "@/features/ai/server/settings"
import { agentStages } from "@/features/funnel/board"
import { getFunnelBoard } from "@/features/funnel/services/funnel-board-service"
import { createKnowledgePort } from "../knowledge/search-service"
import { createAiBrain } from "../engine/ai-brain"
import { runAgentTurn } from "../engine/run-turn"
import type { AgentBrain, IncomingMessage, SessionState, ToolRecord } from "../engine/types"
import { checkRobotMessage, needsRobotAi, robotToolRecord, type RobotCheckInput, type RobotVerdict } from "../engine/robot-check"
import { ROBOT_HISTORY_LIMIT, ROBOT_STALE_MS, type RobotLine } from "../utils/jev-robot"
import { recordConversationEvent } from "@/features/conversations/services/conversation-events"
import { createRobotCheckPort } from "./robot-check-service"
import { AGENT_QUOTE_FAILED_REPLY } from "../constants"
import { agentEligibility, isReturnedAwaitingClient } from "../utils/rules"
import { sendAgentQuote } from "./agent-quote-service"
import { createCommercePort } from "./commerce-service"
import { sendAgentMessages } from "./agent-messages"
import { buildAgentContext, openLeadFor } from "./context-service"
import { contactMemoryPort } from "./contact-memory-service"
import { handoffToSeller } from "./handoff-service"
import { agentBrainSettings, agentJevPort } from "./agent-ai-settings"
import { endSession, findActiveSession, openSession, releaseReturnedConversation } from "./session-service"
import { loadSalesAgentSettings, salesAgentAiAvailability } from "./settings-service"

/**
 * Atendimento real do Agente Vendedor, chamado pela mensagem recebida (depois do opt-out e do
 * funil). Sem fila nem worker: a resposta é preparada em `runAfterResponse` (igual na Vercel e no
 * Docker). Mensagens em sequência dentro da janela de agrupamento recebem uma resposta só: cada
 * mensagem troca o `turno.token`, e só o turno com o token atual responde. Antes de enviar, o
 * atendimento é conferido de novo — conversa assumida no meio do caminho descarta a resposta.
 */

const WINDOW_MS = 24 * 60 * 60 * 1000
const MAX_INCOMING = 10

let brainFactory: (settings: Parameters<typeof createAiBrain>[0]) => AgentBrain = createAiBrain
/** Testes: troca o cérebro (serviço de IA) por um falso. */
export function setAgentBrainFactory(factory: typeof brainFactory | null) {
    brainFactory = factory ?? createAiBrain
}

let sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
export function setAgentSleep(fn: ((ms: number) => Promise<void>) | null) {
    sleep = fn ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
}

const stateOf = (session: IAgentSession): SessionState => ({
    apresentado: session.apresentado,
    qualificacao: session.qualificacao.map((info) => ({ ...info })),
    considerados: session.considerados.map(String),
    escolhidos: session.escolhidos.map((item) => ({ productId: String(item.productId), nome: item.nome, quantidade: item.quantidade, ofertaExtra: item.ofertaExtra })),
    jogadas: session.jogadas.map((play) => ({ ...play })),
    ofertaExtraFeita: session.ofertaExtraFeita,
    contadores: { ...session.contadores },
    ferramentas: (session.ferramentas ?? []).map((record) => ({ ...record })),
    precos: [...(session.precos ?? [])],
    cotacoes: [...(session.cotacoes ?? [])],
})

export type AgentInboundOutcome = "agente" | "fora" | "ignorada"

let robotPortFactory: typeof createRobotCheckPort = createRobotCheckPort
/** Testes: troca o verificador "é robô?" por um falso. */
export function setRobotCheckPortFactory(factory: typeof robotPortFactory | null) {
    robotPortFactory = factory ?? createRobotCheckPort
}

/**
 * O agente atende esta mensagem? `agente` = sim (o passo da regra da carteira NÃO roda: a conversa
 * fica sem responsável e fora do Bolsão até a passagem); `fora` = o fluxo segue como hoje;
 * `ignorada` = remetente automático (ZC-69): nada abre, nada consome e a conversa fica como estava (sem carteira).
 */
export async function handleInboundForAgent(conversationInput: IConversation, message: IMessage): Promise<AgentInboundOutcome> {
    await dbConnect()
    const companyId = String(conversationInput.companyId)
    const conversation = ((await Conversation.findById(conversationInput._id).lean()) as IConversation | null) ?? conversationInput
    const [settings, ia, lead, contact, board] = await Promise.all([
        loadSalesAgentSettings(companyId),
        salesAgentAiAvailability(),
        openLeadFor(companyId, conversation),
        Contact.findOne({ _id: conversation.contactId, companyId }).lean() as Promise<IContact | null>,
        getFunnelBoard(companyId),
    ])
    const optOut = contact ? await isOptedOut(companyId, contact) : false
    let session = await findActiveSession(companyId, conversation._id)
    const eligibility = agentEligibility({
        agentOn: settings.ativo,
        aiAvailable: ia.available,
        responsavelId: conversation.responsavelId ? String(conversation.responsavelId) : null,
        optOut,
        leadStage: lead?.etapa ?? null,
        agentStages: agentStages(board),
        agentStatus: session ? "atendendo" : (conversation.agente?.status ?? null),
        pausedUntil: conversation.agentePausadoAte ?? null,
    })
    // R4 (ZC-47): pausado porque alguém respondeu pelo celular — o atendimento continua aberto, sem resposta do agente.
    if (!eligibility.eligible && eligibility.reason === "pausado") {
        loggerFor({ companyId }).info({ conversationId: String(conversation._id) }, "[sales-agent] Agente pausado: respondida pelo celular")
        return session ? "agente" : "fora"
    }
    if (!eligibility.eligible) {
        loggerFor({ companyId }).info({ conversationId: String(conversation._id), motivo: eligibility.reason, etapa: lead?.etapa ?? null }, "[sales-agent] Agente não atende esta mensagem")
        // Atendimento aberto que deixou de valer: encerra sem mensagem (opt-out, etapa, agente desligado).
        const encerramento = eligibility.reason === "opt_out" ? "opt_out" : eligibility.reason === "etapa" ? "etapa" : eligibility.reason === "responsavel" ? "assumida" : "desligado"
        if (session) await endSession(session, { status: "encerrado", encerramento })
        // Devolvida ao agente que deixou de ser dele antes desta mensagem: a marca sai e a regra da carteira roda.
        else if (isReturnedAwaitingClient(conversation.agente)) await releaseReturnedConversation(companyId, conversation._id, encerramento)
        return "fora"
    }
    // ZC-69: robô determinístico é avaliado ANTES de abrir o atendimento (D1, dono em 27/11/2026) — não consome o plano.
    if (settings.config.assuntos.robo.ignorar) {
        const verdict = await checkInboundRobot(companyId, conversation, message, settings.config.assuntos.robo.confirmarIa)
        if (verdict.ignorada) {
            await recordConversationEvent({ companyId, conversationId: conversation._id, tipo: "agente_robo", dados: { motivo: verdict.motivo, messageId: String(message._id), filialId: conversation.filialId ? String(conversation.filialId) : null, leadId: lead?._id ? String(lead._id) : null } })
            loggerFor({ companyId }).info({ conversationId: String(conversation._id), motivo: verdict.motivo, ia: verdict.ia?.resposta ?? null }, "[sales-agent] Remetente automático: o agente não responde")
            return "ignorada"
        }
    }
    // Janela de 24 h sem mensagem: o atendimento antigo encerra; a nova mensagem abre outro.
    if (session && message.enviadaEm && new Date(message.enviadaEm).getTime() - new Date(session.ultimaMensagemEm).getTime() > WINDOW_MS) {
        await endSession(session, { status: "encerrado", encerramento: "inatividade" })
        session = null
    }
    if (!session) {
        // Esta mensagem já abriu um atendimento (outro executor do encaminhamento dela, ZC-90): nada a fazer nem a consumir.
        if (await AgentSession.exists({ companyId: conversation.companyId, aberturaMensagemId: message._id })) return "agente"
        const reservation = await reserveAgentConversation(companyId, conversation)
        if (!reservation) return "fora"
        try {
            session = await openSession(conversation, { agentName: settings.config.geral.nome, leadId: lead?._id ?? null, controlPercent: settings.config.oportunidades.grupoControle, campanhaId: await campaignOfMessage(companyId, message), aberturaMensagemId: message._id })
        } catch (error) {
            await releaseQuota(reservation)
            // Índice único por mensagem: outro executor abriu o atendimento dela no meio do caminho — a cota volta e fica o dele.
            if ((error as { code?: number }).code === 11000) {
                loggerFor({ companyId }).info({ conversationId: String(conversation._id), messageId: String(message._id) }, "[sales-agent] Atendimento desta mensagem já aberto por outro executor")
                return "agente"
            }
            throw error
        }
    } else if (!session.campanhaId) {
        // Resposta a uma campanha num atendimento já aberto sem campanha (ZC-90): o atendimento passa a contar para ela.
        // Atendimento que já tinha outra campanha fica com a dele.
        const campanhaId = await campaignOfMessage(companyId, message)
        if (campanhaId) {
            await AgentSession.updateOne({ _id: session._id, campanhaId: null }, { $set: { campanhaId } })
            session = { ...session, campanhaId }
        }
    }
    const token = randomUUID()
    await AgentSession.updateOne({ _id: session._id }, { $set: { "turno.token": token, "turno.desde": session.turno?.token ? session.turno.desde : new Date(), ultimaMensagemEm: new Date() } })
    const sessionId = session._id
    runAfterResponse("sales-agent-turn", () => runScheduledTurn(companyId, conversation._id, sessionId, token))
    return "agente"
}

/**
 * Checagem de robô da mensagem recebida (ZC-69). A mensagem fica "avaliando" enquanto a IA confere (o turno já agendado
 * não a lê) e termina "ignorada" ou "liberada" (com a resposta da IA, que vai ao rastro do turno).
 */
async function checkInboundRobot(companyId: string, conversation: IConversation, message: IMessage, confirmarIa: boolean): Promise<RobotVerdict> {
    const input = await robotInputFor(companyId, conversation._id, message)
    const port = confirmarIa ? robotPortFactory((await loadAiFeature("sales-agent")).settings, companyId) : null
    const options = { confirmarIa, port }
    const asks = needsRobotAi(input, options)
    if (asks) await Message.updateOne({ _id: message._id, companyId }, { $set: { agenteRobo: { status: "avaliando", motivo: null, ia: null, em: new Date() } } })
    let verdict: RobotVerdict | null = null
    let recorded = !asks
    try {
        verdict = await checkRobotMessage(input, options)
        if (asks || verdict.ignorada) {
            await Message.updateOne({ _id: message._id, companyId }, { $set: { agenteRobo: { status: verdict.ignorada ? "ignorada" : "liberada", motivo: verdict.motivo, ia: verdict.ia, em: new Date() } } })
        }
        recorded = true
    } finally {
        // Falha depois da marca: a mensagem nunca fica presa em "avaliando" (volta ao turno como liberada).
        if (!recorded) {
            const ia = { fonte: port!.fonte, modelo: null, resposta: "indisponivel" as const, valor: null, falha: "Checagem de robô interrompida" }
            await Message.updateOne({ _id: message._id, companyId }, { $set: { agenteRobo: { status: "liberada", motivo: null, ia, em: new Date() } } }).catch(() => undefined)
        }
    }
    if (verdict.ia) loggerFor({ companyId }).info({ conversationId: String(conversation._id), fonte: verdict.ia.fonte, resposta: verdict.ia.resposta, falha: verdict.ia.falha }, "[sales-agent] Checagem de robô")
    return verdict
}

const lineAuthor = (autor: IMessage["autor"]): RobotLine["autor"] | null => (autor === "cliente" ? "cliente" : autor === "agente" ? "agente" : autor === "usuario" ? "vendedor" : null)

/** Mensagem anterior do cliente, se houve resposta entre as duas e as últimas falas em texto (estado da IA). */
async function robotInputFor(companyId: string, conversationId: Types.ObjectId, message: IMessage): Promise<RobotCheckInput> {
    const before = (await Message.find({ companyId, conversationId, _id: { $ne: message._id }, enviadaEm: { $lte: message.enviadaEm ?? new Date() } })
        .sort({ enviadaEm: -1 })
        .limit(ROBOT_HISTORY_LIMIT + 10)
        .lean()) as IMessage[]
    const previousIndex = before.findIndex((item) => item.direcao === "entrada")
    const previous = previousIndex >= 0 ? before[previousIndex]! : null
    const historico = [...before].reverse().flatMap((item): RobotLine[] => {
        const autor = lineAuthor(item.autor)
        const texto = item.conteudo?.texto?.trim()
        return autor && texto ? [{ autor, texto }] : []
    })
    return {
        tipo: message.tipo,
        texto: message.conteudo?.texto ?? null,
        anterior: previous ? { tipo: previous.tipo, texto: previous.conteudo?.texto ?? null } : null,
        respostaEntre: previous ? before.slice(0, previousIndex).some((item) => item.direcao === "saida") : false,
        historico: historico.slice(-ROBOT_HISTORY_LIMIT),
        ultimaMensagemAgente: [...historico].reverse().find((line) => line.autor === "agente")?.texto ?? null,
    }
}

/** Respostas da IA na checagem de robô das mensagens do turno (rastro `checagem_robo`). */
function robotRecordsOf(messages: readonly IMessage[]): ToolRecord[] {
    return messages.flatMap((message) => {
        const check = message.agenteRobo
        if (!check?.ia || check.status !== "liberada") return []
        return [robotToolRecord({ ignorada: false, motivo: null, ia: check.ia }, new Date(check.em))]
    })
}

/**
 * Atendimento NOVO consome as conversas do Agente Vendedor por dia e por mês do plano (ZC-12; vale a que bater
 * primeiro). Sem saldo, o agente não abre o atendimento e a conversa segue no Atendimento como com o agente desligado
 * (a marca de devolvida ao agente sai). Retomada dentro das 24 h e atendimentos já abertos não passam por aqui.
 */
async function reserveAgentConversation(companyId: string, conversation: IConversation): Promise<QuotaReservation | null> {
    try {
        return await consumeQuota(companyId, [
            { feature: "agente_conversas_mes", n: 1 },
            { feature: "agente_conversas_dia", n: 1 },
        ])
    } catch (error) {
        if (!(error instanceof PlanLimitError)) throw error
        loggerFor({ companyId }).info({ conversationId: String(conversation._id), ...error.limit }, "[sales-agent] Limite do plano atingido: o agente não abre atendimento novo")
        if (isReturnedAwaitingClient(conversation.agente)) await releaseReturnedConversation(companyId, conversation._id, "limite_plano")
        return null
    }
}

/**
 * Campanha da mensagem que abre o atendimento: a resposta do cliente a uma mensagem da campanha
 * (`Message.campanhaId`, gravado por `recordCampaignReply` antes de o agente ser chamado).
 */
export async function campaignOfMessage(companyId: string, message: Pick<IMessage, "_id" | "campanhaId">): Promise<Types.ObjectId | null> {
    if (message.campanhaId) return message.campanhaId
    const fresh = (await Message.findOne({ _id: message._id, companyId }).select("campanhaId").lean()) as Pick<IMessage, "campanhaId"> | null
    return fresh?.campanhaId ?? null
}

/** Mensagens do cliente desde a última resposta (agente ou pessoa), mais antigas primeiro. */
async function pendingMessages(companyId: string, conversationId: Types.ObjectId): Promise<IMessage[]> {
    const lastOut = (await Message.findOne({ companyId, conversationId, direcao: "saida" }).sort({ enviadaEm: -1 }).select("enviadaEm").lean()) as Pick<IMessage, "enviadaEm"> | null
    // ZC-69: mensagem em avaliação ou ignorada pela checagem de robô não entra no turno. "Avaliando" antigo (processo
    // reiniciado no meio) volta a entrar; liberada depois da última resposta entra mesmo recebida antes dela (o turno que
    // respondeu não a leu porque estava em avaliação).
    const stale = new Date(Date.now() - ROBOT_STALE_MS)
    const robotFilter = { $or: [{ "agenteRobo.status": { $nin: ["avaliando", "ignorada"] } }, { "agenteRobo.status": "avaliando", "agenteRobo.em": { $lt: stale } }] }
    const afterLastOut = lastOut ? { $or: [{ enviadaEm: { $gt: lastOut.enviadaEm } }, { "agenteRobo.status": "liberada", "agenteRobo.em": { $gt: lastOut.enviadaEm } }] } : null
    const filter: Record<string, unknown> = { companyId, conversationId, direcao: "entrada", $and: [robotFilter, ...(afterLastOut ? [afterLastOut] : [])] }
    const rows = (await Message.find(filter)
        .sort({ enviadaEm: -1 })
        .limit(MAX_INCOMING)
        .lean()) as IMessage[]
    return rows.reverse()
}

async function toIncoming(message: IMessage, supports: { audio: boolean; image: boolean }): Promise<IncomingMessage> {
    if (message.tipo === "text" || message.tipo === "button_reply" || message.tipo === "flow_reply") return { tipo: "texto", texto: message.conteudo?.texto ?? "", arquivo: null }
    const kind = message.tipo === "media" ? message.conteudo?.midia?.mediaType : null
    if (kind !== "audio" && kind !== "image") return { tipo: "nao_suportada", texto: message.conteudo?.texto ?? null, arquivo: null }
    const tipo = kind === "audio" ? "audio" : "foto"
    // Áudio transcrito: o agente lê a transcrição com qualquer modelo, sem o arquivo.
    const transcricao = tipo === "audio" ? message.conteudo?.midia?.transcricao : null
    if (transcricao?.status === "pronta" && transcricao.texto?.trim()) return { tipo, texto: transcricao.texto.trim(), arquivo: null, transcricao: "pronta" }
    if (transcricao) return { tipo, texto: null, arquivo: null, transcricao: "falha" }
    if ((tipo === "audio" && !supports.audio) || (tipo === "foto" && !supports.image)) return { tipo, texto: message.conteudo?.texto ?? null, arquivo: null }
    let current = message
    // O arquivo ainda não chegou ao storage: baixa agora (uma tentativa).
    if (current.conteudo?.midia?.status !== "disponivel" || !current.conteudo.midia.storageKey) current = await downloadInboundMedia(current)
    const key = current.conteudo?.midia?.storageKey
    if (current.conteudo?.midia?.status !== "disponivel" || !key) return { tipo, texto: message.conteudo?.texto ?? null, arquivo: null }
    try {
        const buffer = await getFileBuffer(key)
        return { tipo, texto: message.conteudo?.texto ?? null, arquivo: { data: new Uint8Array(buffer), mimeType: current.conteudo.midia.mimeType ?? (tipo === "audio" ? "audio/ogg" : "image/jpeg") } }
    } catch {
        return { tipo, texto: message.conteudo?.texto ?? null, arquivo: null }
    }
}

const TRANSCRIPTION_POLL_MS = 1500

const isTranscribing = (message: IMessage) => {
    const status = message.conteudo?.midia?.transcricao?.status
    return status === "pendente" || status === "processando"
}

/**
 * O agente só responde depois que os áudios do agrupamento terminam de transcrever (com a nova
 * tentativa). Passado o prazo, o que ainda não terminou conta como falha. `null` = o turno deixou
 * de valer durante a espera (nova mensagem, conversa assumida).
 */
async function waitForTranscriptions(companyId: string, conversationId: Types.ObjectId, sessionId: Types.ObjectId, token: string): Promise<IMessage[] | null> {
    let pending = await pendingMessages(companyId, conversationId)
    if (!pending.some(isTranscribing)) return pending
    const { settings } = await loadAiFeature("transcription")
    const deadline = Date.now() + (settings.timeoutSeconds * 2 + 15) * 1000
    while (pending.some(isTranscribing) && Date.now() < deadline) {
        await sleep(TRANSCRIPTION_POLL_MS)
        if (!(await stillCurrent(companyId, conversationId, sessionId, token))) return null
        pending = await pendingMessages(companyId, conversationId)
    }
    return pending
}

/** A resposta em preparo ainda vale? (mesmo token, atendimento ativo e conversa sem responsável). */
async function stillCurrent(companyId: string, conversationId: Types.ObjectId, sessionId: Types.ObjectId, token: string): Promise<IAgentSession | null> {
    const [session, conversation] = await Promise.all([
        AgentSession.findOne({ _id: sessionId, companyId, status: "ativo", "turno.token": token }).lean() as Promise<IAgentSession | null>,
        Conversation.findById(conversationId).select("responsavelId").lean() as Promise<Pick<IConversation, "responsavelId"> | null>,
    ])
    return session && conversation && !conversation.responsavelId ? session : null
}

export async function runScheduledTurn(companyId: string, conversationId: Types.ObjectId, sessionId: Types.ObjectId, token: string): Promise<"respondido" | "descartado" | "passado"> {
    const log = loggerFor({ companyId })
    const feature = await loadAiFeature("sales-agent")
    await sleep(feature.settings.groupingSeconds * 1000)
    let session = await stillCurrent(companyId, conversationId, sessionId, token)
    if (!session) return "descartado"
    const pending = await waitForTranscriptions(companyId, conversationId, sessionId, token)
    if (!pending) return "descartado"
    const conversation = (await Conversation.findById(conversationId).lean()) as IConversation

    const settings = await loadSalesAgentSettings(companyId)
    const provider = feature.settings.provider
    if (!provider || !feature.settings.model) return "descartado"
    const { AI_PROVIDERS } = await import("@/lib/ai/providers")
    const def = AI_PROVIDERS.find((item) => item.id === provider)!
    const incoming = await Promise.all(pending.map((message) => toIncoming(message, { audio: def.supportsAudio, image: def.supportsImage })))
    const { context, catalog } = await buildAgentContext({ companyId, conversation, segmento: session.segmento, grupo: session.grupo, excludeMessageIds: pending.map((message) => String(message._id)) })
    if (context.perfil.indisponivel && !session.perfilIndisponivel) await AgentSession.updateOne({ _id: session._id }, { $set: { perfilIndisponivel: true } })

    const brain = brainFactory(agentBrainSettings(feature.settings, companyId))
    const result = await runAgentTurn(
        { context, state: { ...stateOf(session), ferramentas: [...stateOf(session).ferramentas, ...robotRecordsOf(pending)] }, incoming },
        { brain, catalog, memory: contactMemoryPort(conversation, session._id), jev: agentJevPort(feature.settings, companyId), commerce: createCommercePort(companyId, conversation.clientId ?? null), knowledge: createKnowledgePort(companyId) },
    )

    // Conferência antes de enviar: assumida/encerrada no meio do caminho → descarta.
    session = await stillCurrent(companyId, conversationId, sessionId, token)
    if (!session) {
        log.info({ conversationId: String(conversationId) }, "[sales-agent] Resposta descartada: atendimento mudou durante o preparo")
        return "descartado"
    }
    const state = result.state
    await AgentSession.updateOne(
        { _id: session._id },
        {
            $set: {
                apresentado: state.apresentado,
                qualificacao: state.qualificacao,
                considerados: state.considerados.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id)),
                escolhidos: state.escolhidos.map((item) => ({ ...item, productId: new Types.ObjectId(item.productId) })),
                jogadas: state.jogadas,
                ofertaExtraFeita: state.ofertaExtraFeita,
                contadores: state.contadores,
                ferramentas: state.ferramentas,
                precos: state.precos,
                cotacoes: state.cotacoes,
                "turno.token": null,
                "turno.desde": null,
            },
        },
    )
    const agentName = settings.config.geral.nome
    if (result.mensagens.length) await sendAgentMessages(conversation, { textos: result.mensagens, agenteNome: agentName, sessionId: session._id })
    let passagem = result.passagem
    if (result.cotacao) {
        // A cotação sai depois da resposta; sem conseguir, quem envia é o vendedor.
        const sent = await sendAgentQuote({ session, conversation, request: result.cotacao, agentName, prazoDias: settings.config.assuntos.cotacaoPrazoDias ?? null })
        if (!sent.ok) {
            await sendAgentMessages(conversation, { textos: [AGENT_QUOTE_FAILED_REPLY], agenteNome: agentName, sessionId: session._id })
            passagem = { motivo: "pedido_cotacao", assunto: null }
        }
    }
    if (passagem) {
        const fresh = (await AgentSession.findById(session._id).lean()) as IAgentSession
        await handoffToSeller({
            session: fresh,
            conversation,
            motivo: passagem.motivo,
            assunto: passagem.assunto,
            agentName,
            considerados: (await catalog.byIds(state.considerados)).map((product) => product.nome),
            frota: context.perfil.frota,
        })
        return "passado"
    }
    return "respondido"
}
