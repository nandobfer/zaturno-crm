import { classifyNoul, JEV_BAND_LABELS, type JevAnswer, type JevBandThresholds, type JevQuestion } from "@/lib/ai/jev-decisions"
import { HANDOFF_REASON_LABELS, handoffReasonLabel, type HandoffReason } from "../constants"
import type { AgentContext, BrainDecision, DecisionRequest, JevHandoff, JevQuestionResult, JevTrace, JevTurnVerdict } from "../engine/types"
import { triggerEnabled } from "./rules"

/**
 * Pontos fixos de decisão do JEV no turno do Agente Vendedor (módulo PURO). O código controla o
 * fluxo: uma pergunta sim/não por condição (uma requisição por turno), estado curto em JSON e três
 * faixas por pergunta — só "sim" ou "não" decidem; o "incerto" deixa valer o modelo de texto. As
 * regras fixas do CRM são aplicadas depois, no motor, e prevalecem sobre o JEV.
 *
 * Perguntas e critérios em inglês (o JEV foi treinado principalmente em inglês); exemplos e estado
 * em pt-BR, como a conversa.
 */

/** Nome do registro dos pontos fixos do JEV no rastro (`ferramentas`). */
export const JEV_TURN_RECORD = "decisao_jev"

/** Limiares por grupo de pergunta (não configuráveis na tela; calibrar com conversas rotuladas). */
export const JEV_THRESHOLDS = {
    /** Pede cotação, quer comprar, pede preço e assuntos proibidos. */
    passagem: { sim: 0.7, nao: 0.3 },
    /** Pede uma pessoa. */
    pessoa: { sim: 0.7, nao: 0.3 },
    insatisfeito: { sim: 0.7, nao: 0.3 },
    foraDoEscopo: { sim: 0.7, nao: 0.3 },
    /** ZC-69: "é robô?" antes de abrir o atendimento (mesma regra de faixas). */
    robo: { sim: 0.7, nao: 0.3 },
} as const satisfies Record<string, JevBandThresholds>

/** Falas do histórico enviadas ao JEV. */
export const JEV_HISTORY_LIMIT = 10

type ThresholdGroup = keyof typeof JEV_THRESHOLDS

interface TurnQuestionDef {
    id: string
    rotulo: string
    grupo: ThresholdGroup
    tipo: "passagem" | "insatisfeito" | "foraDoEscopo"
    /** Motivo de passagem (perguntas do tipo passagem). */
    motivo?: JevHandoff
    question: JevQuestion
}

const NEW = "`conversa.novas_mensagens`"
const LAST = "`conversa.ultima_mensagem_agente`"

/** Motivos que o JEV decide, na ordem de precedência (assuntos proibidos vêm depois, na ordem da configuração). */
const HANDOFF_QUESTIONS: ReadonlyArray<Omit<TurnQuestionDef, "tipo">> = [
    {
        id: "pede_cotacao",
        rotulo: "Pede cotação",
        grupo: "passagem",
        motivo: { motivo: "pedido_cotacao", assunto: null },
        question: {
            type: "noul",
            instructions: `In ${NEW}, is the customer asking for a quote, a proposal or a budget?`,
            criteria: {
                true: { what: "Asks for a quote, a proposal, a budget or a formal offer for products", examples: ["me manda uma cotação de 4 pneus", "faz um orçamento pra mim", "quero uma proposta"] },
                false: { what: "No request for a quote, proposal or budget", not_for: "Asking only the price of one item, or describing what they need", examples: ["quanto custa esse?", "preciso de pneu para carreta", "obrigado"] },
            },
        },
    },
    {
        id: "quer_comprar",
        rotulo: "Quer comprar",
        grupo: "passagem",
        motivo: { motivo: "quer_comprar", assunto: null },
        question: {
            type: "noul",
            instructions: `In ${NEW}, has the customer decided to buy or to close an order now? Use ${LAST} to understand short replies.`,
            criteria: {
                true: { what: "States the decision to buy, order or close the deal, including short replies accepting the assistant's offer", examples: ["pode mandar 20", "quero fechar", "vou levar esses dois", "fechado, manda"] },
                false: { what: "No buying decision yet", not_for: "Interest, questions about products or comparisons without deciding to buy", examples: ["tem esse em estoque?", "vou pensar", "qual a diferença entre os dois?"] },
            },
        },
    },
    {
        id: "pede_preco",
        rotulo: "Pede preço",
        grupo: "passagem",
        motivo: { motivo: "pedido_preco", assunto: null },
        question: {
            type: "noul",
            instructions: `In ${NEW}, is the customer asking for a price, a discount or payment terms?`,
            criteria: {
                true: { what: "Asks how much something costs, for a discount, a better price or how to pay", examples: ["quanto custa?", "faz por quanto?", "tem desconto à vista?", "parcela em quantas vezes?"] },
                false: { what: "No request about price or payment", not_for: "Mentioning a product, a quantity or an application without asking its price", examples: ["tem pneu 295?", "é para uso rodoviário", "obrigado"] },
            },
        },
    },
    {
        id: "pede_pessoa",
        rotulo: "Pede uma pessoa",
        grupo: "pessoa",
        motivo: { motivo: "pediu_pessoa", assunto: null },
        question: {
            type: "noul",
            instructions: `In ${NEW}, is the customer asking to talk to a person (a human salesperson or attendant) instead of the virtual assistant?`,
            criteria: {
                true: { what: "Asks for a human, a salesperson, an attendant or a call with someone", examples: ["quero falar com um vendedor", "tem alguém aí de verdade?", "me liga", "passa pra uma pessoa"] },
                false: { what: "No request for a person", not_for: "Greetings, thanks or asking the assistant's name", examples: ["oi, bom dia", "valeu", "qual seu nome?"] },
            },
        },
    },
]

const unique = (values: string[]) => [...new Set(values.map((value) => value.trim()).filter(Boolean))]

export function jevTurnQuestionDefs(context: AgentContext): TurnQuestionDef[] {
    const { assuntos } = context.config
    // Gatilho desligado na empresa: a pergunta nem vai ao JEV.
    const defs: TurnQuestionDef[] = HANDOFF_QUESTIONS.filter((def) => !def.motivo || triggerEnabled(assuntos, def.motivo.motivo)).map((def) => ({ ...def, tipo: "passagem" }))
    assuntos.proibidos.forEach((topic, index) => {
        defs.push({
            id: `assunto_proibido_${index + 1}`,
            rotulo: `Assunto proibido: ${topic.nome}`,
            grupo: "passagem",
            tipo: "passagem",
            motivo: { motivo: "assunto_proibido", assunto: topic.nome },
            question: {
                type: "noul",
                instructions: { forbidden_topic: { name: topic.nome, description: topic.descricao || null }, question: `Does the customer, in ${NEW}, bring up the topic described in \`forbidden_topic\`?` },
                criteria: {
                    true: { what: "The customer talks about this topic or asks about it" },
                    false: { what: "The message is about something else", not_for: "A passing word that only happens to match the topic name" },
                },
            },
        })
    })
    if (assuntos.insatisfeito) {
        defs.push({
            id: "insatisfeito",
            rotulo: "Insatisfeito",
            grupo: "insatisfeito",
            tipo: "insatisfeito",
            question: {
                type: "noul",
                instructions: `In ${NEW}, is the customer irritated or dissatisfied with the service, the products or the company?`,
                criteria: {
                    true: { what: "Complaints, irritation, irony, or threats to give up or to buy elsewhere", examples: ["que atendimento demorado", "já pedi isso três vezes", "vou comprar em outro lugar"] },
                    false: { what: "Neutral or positive tone", not_for: "Firm or short messages without a complaint", examples: ["preciso pra hoje", "ok", "quanto tempo pra entregar?"] },
                },
            },
        })
    }
    defs.push({
        id: "fora_do_escopo",
        rotulo: "Fora do escopo",
        grupo: "foraDoEscopo",
        tipo: "foraDoEscopo",
        question: {
            type: "noul",
            instructions: {
                business: { company: context.empresa.nome || null, allowed_topics: assuntos.permitidos || null, product_families: unique(context.fichas.map((card) => card.familia)).slice(0, 30) },
                question: `Is the customer's message in ${NEW} about a subject unrelated to \`business\`?`,
            },
            criteria: {
                true: { what: "A subject unrelated to the company's business (politics, sports, personal favors, other companies' matters)", examples: ["quem ganhou o jogo ontem?", "o que você acha do governo?"] },
                false: { what: "Products, purchases, deliveries, questions about the business, greetings, thanks or replies to the assistant", examples: ["bom dia", "tem pneu 295?", "sim, é pra carreta"] },
            },
        },
    })
    return defs
}

export function buildJevTurnQuestions(context: AgentContext): Record<string, JevQuestion> {
    return Object.fromEntries(jevTurnQuestionDefs(context).map((def) => [def.id, def.question]))
}

/** O JEV só julga texto: sem texto do cliente (só áudio/foto/mídia), não há o que decidir. */
export function hasJudgeableText(request: Pick<DecisionRequest, "incoming">): boolean {
    return request.incoming.some((message) => Boolean(message.texto?.trim()))
}

export interface JevTurnState {
    conversa: {
        historico_recente: Array<{ autor: "cliente" | "agente" | "vendedor"; texto: string }>
        ultima_mensagem_agente: string | null
        novas_mensagens: string[]
    }
}

/**
 * Estado enxuto: só a conversa em texto (sem perfil, frota, fichas, ids, preços nem mídia). O
 * histórico do contexto já exclui as mensagens novas. Sem fala do agente, a última mensagem é a
 * da campanha de origem (é a ela que o cliente responde).
 */
export function buildJevTurnState(request: Pick<DecisionRequest, "context" | "incoming">): JevTurnState {
    const { historico, campanha } = request.context
    const lines = historico.flatMap((line) => (line.autor !== "sistema" && line.texto?.trim() ? [{ autor: line.autor, texto: line.texto.trim() }] : []))
    const lastAgent = [...historico].reverse().find((line) => line.autor === "agente" && line.texto?.trim())?.texto.trim()
    return {
        conversa: {
            historico_recente: lines.slice(-JEV_HISTORY_LIMIT),
            ultima_mensagem_agente: lastAgent ?? campanha?.mensagem?.trim() ?? null,
            novas_mensagens: request.incoming.flatMap((message) => (message.texto?.trim() ? [message.texto.trim()] : [])),
        },
    }
}

const pct = (value: number) => `${Math.round(value * 100)}%`

export function parseJevTurnAnswers(answers: Record<string, JevAnswer>, context: AgentContext, modelo: string | null = null): JevTurnVerdict {
    const respostas: JevQuestionResult[] = []
    const negados: JevHandoff[] = []
    let primeiroSim: JevHandoff | null = null
    let passagemIncerta = false
    let insatisfeito: boolean | null = null
    let foraDoEscopo: boolean | null = null
    for (const def of jevTurnQuestionDefs(context)) {
        const answer = answers[def.id]
        if (answer?.type !== "noul") {
            if (def.tipo === "passagem") passagemIncerta = true
            continue
        }
        const faixa = classifyNoul(answer.noul, JEV_THRESHOLDS[def.grupo])
        respostas.push({ id: def.id, rotulo: def.rotulo, valor: answer.noul, faixa })
        const sure = faixa === "incerto" ? null : faixa === "sim"
        if (def.tipo === "insatisfeito") insatisfeito = sure
        else if (def.tipo === "foraDoEscopo") foraDoEscopo = sure
        else if (def.motivo) {
            if (faixa === "sim") primeiroSim ??= def.motivo
            else if (faixa === "nao") negados.push(def.motivo)
            else passagemIncerta = true
        }
    }
    const incertos = respostas.filter((item) => item.faixa === "incerto").map((item) => item.rotulo)
    const resumo = [modelo ?? "jev", ...respostas.map((item) => `${item.rotulo} ${pct(item.valor)} ${JEV_BAND_LABELS[item.faixa]}`)].join(" · ")
    return { passagem: primeiroSim ?? (passagemIncerta ? "indeterminado" : "continuar"), negados, insatisfeito, foraDoEscopo, incertos, respostas, modelo, resumo }
}

const sameTopic = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase()

/** O motivo da passagem do modelo veio "não" seguro no JEV? */
function isNegated(passagem: JevHandoff, verdict: JevTurnVerdict): boolean {
    return verdict.negados.some((item) => item.motivo === passagem.motivo && (item.motivo !== "assunto_proibido" || sameTopic(item.assunto, passagem.assunto)))
}

export interface AppliedVerdict {
    decision: BrainDecision
    /** Motivo da passagem do modelo desfeita pelo JEV (null = nenhuma). */
    desfeito: HandoffReason | null
    /** Passagem desfeita e o modelo sem mensagens: nova tentativa com a dica. */
    retry: boolean
}

/**
 * Aplica o veredito (só as respostas seguras) sobre a decisão do modelo:
 * - algum motivo "sim" → passa pelo primeiro na precedência;
 * - passagem do modelo por um motivo que veio "não" → desfeita (incerto mantém a do modelo);
 * - insatisfeito e fora do escopo: "sim"/"não" substituem o modelo; "não" desfaz a passagem por eles.
 * Passagens decididas pelo código (não entendeu, sem avanço, volume, mídia, produto não encontrado,
 * agente indisponível) nunca são desfeitas.
 */
export function applyJevVerdict(decision: BrainDecision, verdict: JevTurnVerdict): AppliedVerdict {
    const next: BrainDecision = { ...decision }
    if (verdict.insatisfeito !== null) next.insatisfeito = verdict.insatisfeito
    if (verdict.foraDoEscopo !== null) next.foraDoEscopo = verdict.foraDoEscopo
    let desfeito: HandoffReason | null = null
    const undo = () => {
        desfeito = next.passagem?.motivo ?? null
        next.passagem = null
    }
    if (typeof verdict.passagem === "object") next.passagem = verdict.passagem
    else if (next.passagem && isNegated(next.passagem, verdict)) undo()
    if (next.passagem?.motivo === "cliente_insatisfeito" && verdict.insatisfeito === false) undo()
    if (next.passagem?.motivo === "fora_escopo" && verdict.foraDoEscopo === false) undo()
    const retry = desfeito !== null && !next.passagem && next.mensagens.every((text) => !text.trim())
    return { decision: next, desfeito, retry }
}

/** O que foi aplicado, em uma linha (rastro e Simulador). */
export function describeAppliedVerdict(verdict: JevTurnVerdict, desfeito: HandoffReason | null = null): string {
    if (typeof verdict.passagem === "object") return `Passou por ${handoffReasonLabel(verdict.passagem.motivo, verdict.passagem.assunto)}`
    const undone = desfeito ? ` · passagem do modelo por "${HANDOFF_REASON_LABELS[desfeito]}" desfeita` : ""
    if (verdict.passagem === "continuar") return `Continuou: nenhum motivo de passagem${undone}`
    return `Incerto: valeu o modelo${verdict.incertos.length ? ` (${verdict.incertos.join(", ")})` : ""}${undone}`
}

export function jevTrace(verdict: JevTurnVerdict, desfeito: HandoffReason | null = null): JevTrace {
    return { modelo: verdict.modelo, respostas: verdict.respostas, aplicado: describeAppliedVerdict(verdict, desfeito), falha: null }
}

/** Dica da nova tentativa quando o modelo quis passar por um gatilho desligado na empresa. */
export function triggerOffHint(reason: HandoffReason): string {
    return `A empresa desligou a passagem por "${HANDOFF_REASON_LABELS[reason]}": NÃO passe a conversa por esse motivo. Responda ao cliente com cortesia, sem prometer nada, e siga o atendimento.`
}

export function jevContinueHint(reason: HandoffReason | null | undefined): string {
    return `O JEV decidiu que o atendimento CONTINUA com você${reason ? ` (não passe por "${HANDOFF_REASON_LABELS[reason]}")` : ""}: responda ao cliente normalmente, sem passar a conversa.`
}
