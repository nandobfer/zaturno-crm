import { AGENT_QUOTES_PER_SESSION, AUDIO_NOT_UNDERSTOOD, EXTRA_OFFER_PLAYS, PHOTO_NOT_UNDERSTOOD, UNCONFIRMED_PRICE_REPLY, UNSUPPORTED_MEDIA_REPLY, handoffReasonLabel, type HandoffReason } from "../constants"
import { agentSendsQuotes, agentTellsPrices, detectFixedTrigger, introduction, mentionsMoney, playOutcome, quoteItemsKey, splitMessages, stripLeadingGreeting, triggerApplies, triggerEnabled, unconfirmedMoney } from "../utils/rules"
import { applyJevVerdict, jevContinueHint, jevTrace, JEV_TURN_RECORD, triggerOffHint } from "../utils/jev-turn"
import { mergeQualification } from "../utils/qualification"
import { keepsReference, referenceValues, substituteCandidates } from "../utils/substitutes"
import { KNOWLEDGE_TOOL } from "../knowledge/constants"
import { substituteLabels } from "./prompt"
import {
    MAX_TOOL_RECORDS,
    type AgentBrain,
    type AgentContext,
    type BrainDecision,
    type BrainResult,
    type CatalogPort,
    type CatalogProduct,
    type CommercePort,
    type ContactMemoryPort,
    type DecisionPort,
    type DecisionResult,
    type JevTrace,
    type IncomingMessage,
    type KnowledgePort,
    type MemoryEvent,
    type PlayRecord,
    type QuoteRequest,
    type SessionState,
    type SubstituteFinder,
    type ToolRecord,
    type TurnResult,
} from "./types"

/**
 * Um turno do Agente Vendedor: recebe as mensagens agrupadas do cliente, consulta o modelo (com uma
 * nova tentativa) e aplica as regras que NÃO dependem do modelo — gatilhos de passagem ligados na
 * empresa, contadores de limite, oferta extra única, grupo de controle, apresentação, corte em até 3
 * mensagens e o filtro de valores em dinheiro (com "Pedido de preço" ligado, nenhum sai; desligado,
 * só os consultados no atendimento). A cotação pedida pelo agente volta em `cotacao`. Não grava
 * nada: quem chama persiste e envia (atendimento) ou descarta (simulador).
 *
 * Com o JEV ligado (`deps.jev`), os pontos fixos (motivos de passagem, insatisfeito, fora do escopo)
 * são consultados em paralelo ao modelo, em três faixas: "sim"/"não" seguros prevalecem sobre o
 * modelo; "incerto" e falha deixam valer o modelo. As regras fixas do CRM continuam prevalecendo.
 */

export interface TurnInput {
    context: AgentContext
    state: SessionState
    incoming: IncomingMessage[]
}

export interface TurnDeps {
    brain: AgentBrain
    catalog: CatalogPort
    memory: ContactMemoryPort
    /** Decisões com o JEV (ausente = desligado). */
    jev?: DecisionPort | null
    /** Preços e cotação (só usados com os gatilhos desligados na empresa). */
    commerce?: CommercePort | null
    /** Base de conhecimento da empresa (issue #285); só vale com `context.baseConhecimento`. */
    knowledge?: KnowledgePort | null
}

/** Quantos valores consultados o atendimento guarda. */
const MAX_PRICES = 100

/** Aviso da nova tentativa quando a resposta cita valor que não veio de `consultar_precos`. */
export function unconfirmedPriceHint(values: readonly number[]): string {
    const list = values.map((value) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })).join(", ")
    return `Sua resposta citou ${list}, que não veio de consultar_precos neste atendimento. Consulte o preço com consultar_precos e cite só o valor devolvido; sem preço, diga que não está disponível, sem estimar.`
}

const clone = (state: SessionState): SessionState => JSON.parse(JSON.stringify(state)) as SessionState

function applyChosen(state: SessionState, chosen: BrainDecision["escolhidos"], names: ReadonlyMap<string, string>) {
    for (const item of chosen) {
        if (!names.has(item.productId)) continue // nunca um produto que não está no catálogo ativo
        const index = state.escolhidos.findIndex((existing) => existing.productId === item.productId)
        const value = { productId: item.productId, nome: names.get(item.productId)!, quantidade: item.quantidade && item.quantidade > 0 ? item.quantidade : null, ofertaExtra: item.ofertaExtra }
        if (index >= 0) state.escolhidos[index] = { ...state.escolhidos[index]!, ...value, quantidade: value.quantidade ?? state.escolhidos[index]!.quantidade }
        else state.escolhidos.push(value)
    }
}

function applyPlays(state: SessionState, plays: BrainDecision["jogadas"], group: "jogadas" | "controle"): PlayRecord[] {
    const recorded: PlayRecord[] = []
    for (const play of plays) {
        const outcome = playOutcome({ play: play.jogada, group, extraOfferDone: state.ofertaExtraFeita, requested: play.situacao })
        const record: PlayRecord = { jogada: play.jogada, situacao: outcome.situacao, motivo: outcome.motivo, detalhe: play.detalhe ?? "" }
        if (EXTRA_OFFER_PLAYS.has(play.jogada) && outcome.situacao !== "nao_oferecida") state.ofertaExtraFeita = true
        const index = state.jogadas.findIndex((existing) => existing.jogada === play.jogada)
        if (index >= 0) state.jogadas[index] = record
        else state.jogadas.push(record)
        recorded.push(record)
    }
    return recorded
}

interface DecideHooks {
    onMemory: (event: MemoryEvent) => void
    onTool: (record: ToolRecord) => void
    onQuote: (request: QuoteRequest) => void
    commerce: CommercePort | null
    knowledge: KnowledgePort | null
    substitutes: SubstituteFinder | null
    apresentados: CatalogProduct[]
    dica: string | null
}

/** O que `buscar_substitutos` devolveu no turno (a conferência compara o escolhido com a referência). */
export interface SubstituteUse {
    referencia: string | null
    atributos: Record<string, string>
    ids: Set<string>
}

/**
 * Substitutos do turno (issue #285): o CRM só devolve produtos com os MESMOS valores nos atributos
 * configurados e, com a fonte de estoque, só os disponíveis. Sem fonte de estoque, só quando o modelo
 * pedido não existe no catálogo (sem produto de referência).
 */
function substituteFinder(context: AgentContext, catalog: CatalogPort, commerce: CommercePort | null, uses: SubstituteUse[]): SubstituteFinder | null {
    const labels = substituteLabels(context)
    if (labels.length === 0 || !catalog.all) return null
    const all = catalog.all.bind(catalog)
    return {
        async find({ produtoId, atributos }) {
            let source: Record<string, string> = atributos ?? {}
            let referencia: string | null = null
            if (produtoId) {
                const [product] = await catalog.byIds([produtoId])
                if (!product) return { ok: false, motivo: "O produto não está no catálogo ativo. Use o id devolvido pelas buscas." }
                if (!context.estoque) return { ok: false, motivo: "A empresa não usa estoque: substituto só quando o modelo pedido não existe no catálogo." }
                source = product.atributos
                referencia = product.id
            }
            const reference = referenceValues(source, labels)
            if (!reference) return { ok: false, motivo: `Sem ${labels.join(", ")} do produto pedido não dá para garantir o substituto.` }
            let candidates = substituteCandidates(all(), reference, referencia)
            if (context.estoque && commerce?.stock && candidates.length) {
                const stock = (await commerce.stock(candidates.slice(0, 30).map((product) => product.id))) ?? []
                const available = new Set(stock.filter((item) => item.resposta === "disponivel").map((item) => item.id))
                candidates = candidates.filter((product) => available.has(product.id))
            }
            const substitutos = candidates.slice(0, 5)
            uses.push({ referencia, atributos: reference, ids: new Set(substitutos.map((product) => product.id)) })
            return { ok: true, referencia, atributos: reference, substitutos }
        },
    }
}

/** Base de conhecimento do turno: guarda os documentos consultados (rastro do Simulador). */
function turnKnowledge(knowledge: KnowledgePort, documents: Set<string>): KnowledgePort {
    return {
        async search(input) {
            const found = await knowledge.search(input)
            for (const item of found) documents.add(item.documento)
            return found
        },
    }
}

/** Aviso da nova tentativa quando o modelo quis passar por "Pergunta técnica sem resposta" sem consultar a base. */
export const TECHNICAL_QUESTION_HINT = `Você ia passar a conversa por "Pergunta técnica sem resposta" sem consultar a base de conhecimento. Consulte ${KNOWLEDGE_TOOL} com a pergunta do cliente antes; só passe por pergunta_tecnica_sem_resposta se a resposta não estiver lá, nas fichas nem nos atributos.`

/**
 * Conferência do substituto: com `buscar_substitutos` usado no turno, o produto escolhido que não é o
 * pedido, não estava escolhido antes e não mantém os atributos da referência sai (medida diferente
 * nunca é substituto); o substituto devolvido pelo CRM nunca conta como oferta extra.
 */
export function checkSubstitutes(decision: BrainDecision, uses: readonly SubstituteUse[], products: ReadonlyMap<string, CatalogProduct>, alreadyChosen: ReadonlySet<string>): { decision: BrainDecision; removidos: string[] } {
    if (uses.length === 0) return { decision, removidos: [] }
    const removidos: string[] = []
    const escolhidos = decision.escolhidos.flatMap((item) => {
        if (uses.some((entry) => entry.ids.has(item.productId))) return [{ ...item, ofertaExtra: false }]
        const product = products.get(item.productId)
        const breaks = product && !alreadyChosen.has(item.productId) && uses.every((entry) => entry.referencia !== item.productId && !keepsReference(product, entry.atributos))
        if (product && breaks) {
            removidos.push(product.nome)
            return []
        }
        return [item]
    })
    return { decision: { ...decision, escolhidos }, removidos }
}

/**
 * Preços e cotação do turno: resolve os produtos pelo catálogo ativo (id ou nome), guarda os
 * valores consultados (os únicos que o agente pode citar) e aplica o limite de cotações do
 * atendimento e a cotação repetida.
 */
function turnCommerce(commerce: CommercePort, catalog: CatalogPort, state: SessionState, prices: number[]): CommercePort {
    const ids = async (refs: readonly string[]) => (await catalog.byIds(refs)).map((product) => product.id)
    return {
        async prices(refs) {
            const found = await ids(refs)
            if (found.length === 0) return []
            const result = await commerce.prices(found)
            for (const item of result) {
                if (item.preco !== null) prices.push(item.preco)
                if (item.precoCheio !== null) prices.push(item.precoCheio)
                for (const condicao of item.condicoes) prices.push(condicao.parcela, condicao.total)
            }
            return result
        },
        async previewQuote(itens) {
            const resolved: Array<{ productId: string; quantidade: number }> = []
            for (const item of itens) {
                const [product] = await catalog.byIds([item.productId])
                if (!product) return { ok: false, motivo: `Produto ${item.productId} não está no catálogo ativo. Use o id devolvido pelas buscas.` }
                resolved.push({ productId: product.id, quantidade: item.quantidade })
            }
            if (state.cotacoes.includes(quoteItemsKey(resolved))) return { ok: false, motivo: "Esta cotação já foi enviada neste atendimento." }
            if (state.cotacoes.length >= AGENT_QUOTES_PER_SESSION) return { ok: false, motivo: `Limite de ${AGENT_QUOTES_PER_SESSION} cotações neste atendimento: o vendedor envia as próximas.` }
            const preview = await commerce.previewQuote(resolved)
            if (preview.ok) {
                prices.push(preview.total, preview.economia)
                for (const item of preview.itens) prices.push(item.precoUnitario, item.precoTabela, item.subtotal)
            }
            return preview
        },
        ...(commerce.stock
            ? {
                  async stock(refs: readonly string[]) {
                      const found = await ids(refs)
                      return found.length ? commerce.stock!(found) : []
                  },
              }
            : {}),
    }
}

async function decideWithRetry(deps: TurnDeps, input: TurnInput, hooks: DecideHooks): Promise<BrainResult> {
    const request = { context: input.context, state: input.state, incoming: input.incoming, catalog: deps.catalog, memory: deps.memory, ...hooks }
    const first = await deps.brain.decide(request)
    if (first.ok) return first
    return deps.brain.decide(request)
}

/** Aviso da nova tentativa quando o modelo quis passar por "Produto não encontrado" e o catálogo tem candidatos. */
export function notFoundHint(products: readonly CatalogProduct[]): string {
    return `Você ia passar a conversa por "Produto não encontrado", mas o catálogo tem produtos compatíveis com o que o cliente escreveu: ${products.map((product) => `${product.nome} (id ${product.id})`).join("; ")}. Use-os: apresente ou registre o escolhido. Só passe por produto_nao_encontrado se nenhum deles servir ao que o cliente pediu.`
}

export async function runAgentTurn(input: TurnInput, deps: TurnDeps): Promise<TurnResult> {
    const { context } = input
    const state = clone(input.state)
    const memorias: MemoryEvent[] = []
    const max = context.maxMessageLength
    const group = context.perfil.grupo
    const clientText = input.incoming.map((message) => message.texto ?? "").join("\n").trim()
    // Passagem por estoque só com a fonte de estoque na empresa.
    const enabled = (reason: HandoffReason) => triggerEnabled(context.config.assuntos, reason) && triggerApplies(reason, context)
    state.contadores.mensagensCliente += input.incoming.length
    state.precos ??= []
    state.cotacoes ??= []
    const turnTools: ToolRecord[] = []
    const turnPrices: number[] = []
    let quoteRequest: QuoteRequest | null = null
    // Estoque (issue #116): com a fonte de estoque, o agente ganha consultar_estoque.
    const wantsCommerce = agentTellsPrices(context.config.assuntos) || agentSendsQuotes(context.config.assuntos) || context.estoque === true
    const commerce = deps.commerce && wantsCommerce ? turnCommerce(deps.commerce, deps.catalog, state, turnPrices) : null
    // Base de conhecimento e substituto (issue #285).
    const documents = new Set<string>()
    const knowledge = context.baseConhecimento && deps.knowledge ? turnKnowledge(deps.knowledge, documents) : null
    const substituteUses: SubstituteUse[] = []
    const substitutes = substituteFinder(context, deps.catalog, commerce, substituteUses)

    const finish = (mensagens: string[], passagem: TurnResult["passagem"], extra: Partial<TurnResult["trace"]> = {}): TurnResult => {
        const firstReply = !state.apresentado && mensagens.length > 0 && !passagem
        // Primeira resposta: a apresentação é do CRM — cumprimento do modelo no começo sai (uma saudação só).
        const body = firstReply ? mensagens.map((text, index) => (index === 0 ? stripLeadingGreeting(text) : text)).filter(Boolean) : mensagens
        const withIntro = firstReply ? [introduction(context.config.geral, context.contato.primeiroNome, context.empresa.nome, { withClosing: body.length === 0 }), ...body] : body
        if (withIntro.length) state.apresentado = true
        const out = withIntro.flatMap((text) => splitMessages(text, max)).slice(0, 3)
        state.contadores.mensagensAgente += out.length
        state.ferramentas = [...state.ferramentas, ...turnTools].slice(-MAX_TOOL_RECORDS)
        state.precos = [...new Set([...state.precos, ...turnPrices])].slice(-MAX_PRICES)
        // Cotação só sai com resposta ao cliente (na passagem, quem monta é a passagem).
        const cotacao = !passagem && out.length > 0 ? quoteRequest : null
        if (cotacao) state.cotacoes = [...state.cotacoes, quoteItemsKey(cotacao.itens)]
        return {
            mensagens: out,
            state,
            passagem,
            memorias,
            cotacao,
            trace: { qualificadas: state.qualificacao, considerados: [], jogadas: state.jogadas, gatilho: passagem ? handoffReasonLabel(passagem.motivo, passagem.assunto) : null, erro: null, ferramentas: turnTools, documentos: [...documents], ...extra },
        }
    }
    const handoff = (motivo: HandoffReason, assunto: string | null = null, extra: Partial<TurnResult["trace"]> = {}) => finish([], { motivo, assunto }, extra)

    // Vídeo, documento e outros: pede texto; na segunda vez seguida, passa ("Mídia não suportada").
    if (input.incoming.length > 0 && input.incoming.every((message) => message.tipo === "nao_suportada")) {
        state.contadores.midiaNaoSuportada += 1
        if (state.contadores.midiaNaoSuportada >= 2) return handoff("midia_nao_suportada")
        return finish([UNSUPPORTED_MEDIA_REPLY], null)
    }
    state.contadores.midiaNaoSuportada = 0

    // Áudios que não deu para transcrever (já com a nova tentativa), sem mais nada: a mensagem que já
    // existe, igual em todos os modelos (conta como não entendeu).
    if (input.incoming.length > 0 && input.incoming.every((message) => message.tipo === "audio" && message.transcricao === "falha")) {
        state.contadores.naoEntendeu += 1
        if (enabled("nao_entendeu") && state.contadores.naoEntendeu >= 2) return handoff("nao_entendeu")
        return finish([AUDIO_NOT_UNDERSTOOD], null)
    }

    const hooks: DecideHooks = {
        onMemory: (event) => memorias.push(event),
        onTool: (record) => turnTools.push(record),
        onQuote: (request) => (quoteRequest = request),
        commerce,
        knowledge,
        substitutes,
        apresentados: await deps.catalog.byIds(state.considerados),
        dica: null,
    }
    // O JEV julga a conversa, sem a minuta do modelo: roda em paralelo para não somar latência.
    const jevPromise: Promise<DecisionResult> | null = deps.jev
        ? deps.jev.decideTurn({ context, state: clone(state), incoming: input.incoming }).catch((error: unknown) => ({ ok: false as const, error: error instanceof Error ? error.message : "Falha ao consultar o JEV" }))
        : null
    let result = await decideWithRetry(deps, { ...input, state }, hooks)
    if (!result.ok) return handoff("agente_indisponivel", null, { erro: result.error })
    // Rede de segurança: antes de passar por "Produto não encontrado", o CRM busca com o texto do
    // cliente; achando candidatos, o modelo tenta de novo com eles (uma vez).
    if (result.decision.passagem?.motivo === "produto_nao_encontrado" && clientText) {
        const candidates = (await deps.catalog.search({ termo: clientText })).produtos
        if (candidates.length) {
            turnTools.push({ ferramenta: "conferencia_do_crm", entrada: `"${clientText.slice(0, 80)}"`, resultado: candidates.map((product) => `${product.nome} (id ${product.id})`).join("; "), em: new Date().toISOString() })
            const retry = await decideWithRetry(deps, { ...input, state }, { ...hooks, apresentados: [...hooks.apresentados, ...candidates], dica: notFoundHint(candidates) })
            if (retry.ok) result = retry
        }
    }
    // Conferência da pergunta técnica: com base de conhecimento, só passa por esse motivo depois de consultá-la.
    if (result.decision.passagem?.motivo === "pergunta_tecnica_sem_resposta" && knowledge && !turnTools.some((record) => record.ferramenta === KNOWLEDGE_TOOL)) {
        turnTools.push({ ferramenta: "conferencia_do_crm", entrada: "pergunta técnica sem resposta", resultado: "base de conhecimento não consultada: nova tentativa", em: new Date().toISOString() })
        const retry = await decideWithRetry(deps, { ...input, state }, { ...hooks, dica: TECHNICAL_QUESTION_HINT })
        if (retry.ok) result = retry
    }
    let decision = result.decision
    let jevTraceValue: JevTrace | null = null
    let jevVerdict: Parameters<typeof applyJevVerdict>[1] | null = null
    if (jevPromise) {
        const jev = await jevPromise
        const em = new Date().toISOString()
        if (jev.ok === true) {
            jevVerdict = jev.verdict
            const applied = applyJevVerdict(decision, jev.verdict)
            decision = applied.decision
            if (applied.retry) {
                // O modelo queria passar por um motivo que o JEV negou com segurança: nova tentativa
                // para responder ao cliente. Passagens decididas pelo código continuam valendo.
                const retry = await decideWithRetry(deps, { ...input, state }, { ...hooks, dica: jevContinueHint(applied.desfeito) })
                if (retry.ok) decision = applyJevVerdict(retry.decision, jev.verdict).decision
            }
            jevTraceValue = jevTrace(jev.verdict, applied.desfeito)
            turnTools.push({ ferramenta: JEV_TURN_RECORD, entrada: "pontos fixos do turno", resultado: `${jev.verdict.resumo} → ${jevTraceValue.aplicado}`, em })
        } else if (jev.ok === false) {
            jevTraceValue = { modelo: null, respostas: [], aplicado: "JEV indisponível: valeu o modelo", falha: jev.error }
            turnTools.push({ ferramenta: JEV_TURN_RECORD, entrada: "pontos fixos do turno", resultado: `JEV indisponível (decisão do modelo): ${jev.error}`, em })
        }
    }

    // Passagem do modelo por um gatilho desligado na empresa: nova tentativa para responder ao
    // cliente; se insistir, a passagem é descartada e valem as mensagens.
    if (decision.passagem && !enabled(decision.passagem.motivo)) {
        const retry = await decideWithRetry(deps, { ...input, state }, { ...hooks, dica: triggerOffHint(decision.passagem.motivo) })
        if (retry.ok) decision = jevVerdict ? applyJevVerdict(retry.decision, jevVerdict).decision : retry.decision
        if (decision.passagem && !enabled(decision.passagem.motivo)) decision = { ...decision, passagem: null }
    }

    // Com "Pedido de preço" desligado, só saem valores consultados no atendimento: valor de outra
    // origem pede nova tentativa; se insistir, a mensagem com ele não sai.
    if (!enabled("pedido_preco") && !decision.passagem) {
        const allowed = () => [...state.precos, ...turnPrices]
        const unknown = decision.mensagens.flatMap((text) => unconfirmedMoney(text, allowed()))
        if (unknown.length) {
            const retry = await decideWithRetry(deps, { ...input, state }, { ...hooks, dica: unconfirmedPriceHint(unknown) })
            if (retry.ok) {
                decision = jevVerdict ? applyJevVerdict(retry.decision, jevVerdict).decision : retry.decision
                if (decision.passagem && !enabled(decision.passagem.motivo)) decision = { ...decision, passagem: null }
            }
            const kept = decision.mensagens.filter((text) => unconfirmedMoney(text, allowed()).length === 0)
            if (kept.length < decision.mensagens.filter((text) => text.trim()).length) {
                turnTools.push({ ferramenta: "conferencia_de_preco", entrada: "valores da resposta", resultado: "valor não consultado retirado da resposta", em: new Date().toISOString() })
                decision = { ...decision, mensagens: kept.length ? kept : [UNCONFIRMED_PRICE_REPLY] }
            }
        }
    }

    const consideredProducts = decision.produtosConsiderados.length ? await deps.catalog.byIds([...new Set([...decision.produtosConsiderados, ...decision.escolhidos.map((item) => item.productId)])]) : await deps.catalog.byIds(decision.escolhidos.map((item) => item.productId))
    if (substituteUses.length) {
        const checked = checkSubstitutes(decision, substituteUses, new Map(consideredProducts.map((product) => [product.id, product])), new Set(state.escolhidos.map((item) => item.productId)))
        decision = checked.decision
        if (checked.removidos.length) turnTools.push({ ferramenta: "conferencia_de_substituto", entrada: "produtos escolhidos", resultado: `fora dos atributos exigidos, não registrado: ${checked.removidos.join("; ")}`, em: new Date().toISOString() })
    }
    const names = new Map(consideredProducts.map((product) => [product.id, product.nome]))
    state.qualificacao = mergeQualification(state.qualificacao, decision.qualificacao, context.config.qualificacao)
    state.considerados = [...new Set([...state.considerados, ...consideredProducts.map((product) => product.id)])]
    applyChosen(state, decision.escolhidos, names)
    applyPlays(state, decision.jogadas, group)
    const trace = { considerados: consideredProducts, jev: jevTraceValue }

    // Áudio ou foto ilegível: "Não consegui entender…" + "Pode me escrever?" (conta como não entendeu).
    if (decision.midiaIlegivel) {
        state.contadores.naoEntendeu += 1
        if (enabled("nao_entendeu") && state.contadores.naoEntendeu >= 2) return handoff("nao_entendeu", null, trace)
        return finish([decision.midiaIlegivel === "audio" ? AUDIO_NOT_UNDERSTOOD : PHOTO_NOT_UNDERSTOOD], null, trace)
    }

    // Gatilho do modelo; o detector no texto é a rede de segurança dos gatilhos ligados.
    const fixed = detectFixedTrigger(clientText, enabled)
    const trigger = decision.passagem ?? (fixed ? { motivo: fixed, assunto: null } : null)
    if (trigger) return handoff(trigger.motivo, trigger.assunto, trace)

    // Contadores de limite (consecutivos).
    state.contadores.naoEntendeu = decision.entendeu ? 0 : state.contadores.naoEntendeu + 1
    if (enabled("nao_entendeu") && state.contadores.naoEntendeu >= 2) return handoff("nao_entendeu", null, trace)
    state.contadores.foraEscopo = decision.foraDoEscopo ? state.contadores.foraEscopo + 1 : 0
    if (state.contadores.foraEscopo >= 3) return handoff("fora_escopo", null, trace)
    if (decision.insatisfeito && context.config.assuntos.insatisfeito) return handoff("cliente_insatisfeito", null, trace)
    state.contadores.semAvanco = decision.novaInformacaoObrigatoria ? 0 : state.contadores.semAvanco + input.incoming.length
    const semAvanco = context.config.assuntos.semAvanco
    if (semAvanco.ativo && state.contadores.semAvanco >= semAvanco.mensagens) return handoff("sem_avanco", null, trace)

    // Volume: quantidade ≥ limite num produto identificado (só no grupo com jogadas).
    const volume = context.config.oportunidades
    if (group === "jogadas" && volume.jogadas.volume && state.escolhidos.some((item) => (item.quantidade ?? 0) >= volume.limiteVolume)) return handoff("pedido_volume", null, trace)

    // Com "Pedido de preço" ligado, nunca sai valor em dinheiro: a resposta inteira é descartada e
    // a conversa vai ao vendedor.
    const mensagens = decision.mensagens.map((text) => text.trim()).filter(Boolean)
    if (enabled("pedido_preco") && mensagens.some(mentionsMoney)) return handoff("pedido_preco", null, trace)
    if (mensagens.length === 0) {
        quoteRequest = null
        state.contadores.naoEntendeu += 1
        if (enabled("nao_entendeu") && state.contadores.naoEntendeu >= 2) return handoff("nao_entendeu", null, trace)
        return finish(["Desculpe, não entendi. Pode me explicar de outro jeito?"], null, trace)
    }
    return finish(mensagens, null, trace)
}
