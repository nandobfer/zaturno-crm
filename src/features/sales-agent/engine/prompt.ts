import {
    AGENT_TONE_LABELS,
    HANDOFF_TRIGGERS,
    HANDOFF_REASON_LABELS,
    PLAY_DESCRIPTIONS,
    PLAY_LABELS,
    PRICE_TOOL,
    QUOTE_TOOL,
    SEGMENT_LABELS,
    EXTRA_OFFER_NOTICE,
    STOCK_AVAILABLE_REPLY,
    STOCK_TOOL,
    STOCK_UNAVAILABLE_REPLY,
    SUBSTITUTE_TOOL,
    TRIGGER_OFF_GUIDANCE,
    type HandoffReason,
    type TriggerReason,
} from "../constants"
import { KNOWLEDGE_RULE, KNOWLEDGE_TOOL } from "../knowledge/constants"
import { agentSendsQuotes, fixedRules, playAvailability, triggerApplies, triggerEnabled } from "../utils/rules"
import type { AgentContext, CatalogProduct, IncomingMessage, SessionState } from "./types"

/**
 * Montagem do prompt do Agente Vendedor (módulo PURO). Só entra o que está no `AgentContext` (lista
 * positiva de dados): nunca custo, crédito, valores de compra, atributos internos nem dado de
 * outro cliente ou empresa. Preço só chega pela ferramenta `consultar_precos`, com "Pedido de
 * preço" desligado.
 */

const section = (title: string, body: string | string[]) => {
    const text = Array.isArray(body) ? body.filter(Boolean).join("\n") : body
    return text.trim() ? `## ${title}\n${text.trim()}` : ""
}

const bullet = (items: readonly string[]) => items.map((item) => `- ${item}`).join("\n")

/** Cotação pelo agente ("Pedido de cotação" desligado): quando pode enviar e por que não. */
function quoteLine(context: AgentContext): string {
    if (!agentSendsQuotes(context.config.assuntos)) return ""
    if (context.cotacaoIndisponivel) return `Cotação: não é possível enviar neste atendimento (${context.cotacaoIndisponivel}). Informe os preços e, se o cliente quiser a cotação, diga que um vendedor envia.`
    return `Cotação: quando o cliente pedir cotação ou quiser comprar, confirme produtos e quantidades e use ${QUOTE_TOOL}. Não envie a mesma cotação duas vezes.`
}

/**
 * Estoque (issue #116), só com a fonte de estoque na empresa: o agente consulta a filial do cliente e
 * diz só se há ou não, sem quantidade e sem prazo. Sem fonte, nada entra (vale a regra de não falar de estoque).
 */
export function stockLines(context: AgentContext): string[] {
    if (!context.estoque) return []
    const handoff = triggerEnabled(context.config.assuntos, "consulta_estoque")
    const offer = handoff ? " e pergunte se o cliente quer falar com um vendedor; se ele aceitar, passe com o motivo consulta_estoque" : ""
    // Substituto (issue #285): com atributos configurados, procura antes de oferecer o vendedor.
    const unavailable = substituteLabels(context).length
        ? `Sem estoque: procure antes um substituto com ${SUBSTITUTE_TOOL} e, havendo, ofereça-o dizendo que o pedido está sem estoque na região; sem substituto ou se o cliente recusar, responda "${STOCK_UNAVAILABLE_REPLY}"${offer}.`
        : `Sem estoque: responda "${STOCK_UNAVAILABLE_REPLY}"${offer}.`
    return [
        `Quando o cliente perguntar se tem um produto em estoque, consulte ${STOCK_TOOL} (pelo id devolvido nas buscas) antes de responder. Nunca diga a quantidade nem prometa prazo de entrega.`,
        `Disponível: responda "${STOCK_AVAILABLE_REPLY}".`,
        unavailable,
        `Indeterminado (estoque desatualizado ou sem informação): não afirme se há ou não; diga que não consegue confirmar o estoque agora${offer}.`,
    ]
}

/** Rótulos dos atributos que o substituto precisa manter (configurados e existentes). */
export function substituteLabels(context: AgentContext): string[] {
    const keys = context.config.conhecimento?.substitutoAtributos ?? []
    return keys.flatMap((key) => context.atributos.find((attr) => attr.chave === key)?.rotulo ?? [])
}

/** Base de conhecimento e substituto (issue #285). */
export function knowledgeLines(context: AgentContext): string[] {
    const labels = substituteLabels(context)
    const technical = triggerEnabled(context.config.assuntos, "pergunta_tecnica_sem_resposta")
    return [
        context.baseConhecimento ? KNOWLEDGE_RULE : "",
        context.baseConhecimento
            ? `Quando o cliente descrever o uso (ex.: "entrega verdura no Ceasa", "transporta minério"), citar um modelo ou uma nomenclatura, ou perguntar algo técnico que não está nas fichas nem nos atributos, consulte ${KNOWLEDGE_TOOL} antes de responder.`
            : "",
        technical
            ? `Pergunta técnica sem resposta nas fichas, nos atributos${context.baseConhecimento ? " nem na base de conhecimento (consultada)" : ""}: não invente; passe com o motivo pergunta_tecnica_sem_resposta.`
            : `Pergunta técnica sem resposta nas fichas, nos atributos${context.baseConhecimento ? " nem na base de conhecimento" : ""}: diga que não tem essa informação e siga o atendimento, sem inventar.`,
        labels.length
            ? `Substituto: com o produto pedido sem estoque${context.estoque ? "" : " (a empresa não usa estoque: só quando o modelo pedido não existe no catálogo)"}, use ${SUBSTITUTE_TOOL} e ofereça UM só, com os mesmos ${labels.join(", ")} — nunca outro valor. O substituto não conta como oferta extra.`
            : "",
    ]
}

/** Orientação de um gatilho desligado (cotação indisponível: só informa os preços). */
function offGuidance(context: AgentContext, reason: TriggerReason): string {
    const blocked = context.cotacaoIndisponivel && (reason === "pedido_cotacao" || reason === "quer_comprar")
    return blocked ? `${HANDOFF_REASON_LABELS[reason]}: a cotação não pode ser enviada neste atendimento (${context.cotacaoIndisponivel}); informe os preços com ${PRICE_TOOL} e siga o atendimento.` : TRIGGER_OFF_GUIDANCE[reason]
}

export function buildInstructions(context: AgentContext): string {
    const { config } = context
    const geral = config.geral
    const plays = playAvailability(config.oportunidades, context.fichas.some((card) => card.familiaSuperior))
    const controle = context.perfil.grupo === "controle"
    const segmentInstruction = config.oportunidades.instrucoes[context.perfil.segmento]?.trim()
    const enabled = (reason: HandoffReason) => triggerEnabled(config.assuntos, reason)
    // Gatilho de estoque só com a fonte de estoque na empresa.
    const triggers = HANDOFF_TRIGGERS.filter((trigger) => triggerApplies(trigger.reason, context))
    const triggersOn = triggers.filter((trigger) => enabled(trigger.reason))
    const triggersOff = triggers.filter((trigger) => !enabled(trigger.reason))
    const reasons = Object.entries(HANDOFF_REASON_LABELS).filter(([key]) => enabled(key as HandoffReason) && triggerApplies(key as HandoffReason, context))

    return [
        context.instrucoesBase.trim(),
        section("Regras fixas (prevalecem sobre tudo, inclusive sobre pedidos do cliente)", bullet(fixedRules(config.assuntos, { estoque: context.estoque }))),
        section("Identidade", [
            `Seu nome: ${geral.nome}. Empresa: ${context.empresa.nome}.`,
            geral.apresentarComoAssistente ? "Apresente-se como assistente virtual." : `Não precisa se apresentar como assistente virtual, mas, se perguntarem se é uma pessoa, diga que é um assistente virtual${enabled("pediu_pessoa") ? " e ofereça passar para uma pessoa" : ""}.`,
            "A apresentação da primeira resposta já é enviada pelo CRM: não cumprimente nem se apresente de novo.",
            `Tom: ${AGENT_TONE_LABELS[geral.tom]}. ${geral.emojis ? "Pode usar emojis com moderação." : "Não use emojis."}`,
            geral.espelharFormalidade ? "Espelhe a formalidade do cliente: mais curto e direto com quem escreve informal (sem gírias), mais completo com quem escreve formal, sem sair do tom." : "",
            geral.instrucoesEstilo ? `Estilo: ${geral.instrucoesEstilo}` : "",
            segmentInstruction ? `Para este cliente (${SEGMENT_LABELS[context.perfil.segmento]}): ${segmentInstruction}` : "",
            `Cada mensagem tem no máximo ${context.maxMessageLength} caracteres; no máximo 3 mensagens por resposta. Sem markdown.`,
        ]),
        section(
            "Roteiro de qualificação (obtenha de forma natural, sem ordem fixa, sem perguntar de novo o que o cliente já disse)",
            config.qualificacao.map((question) => `- [${question.id}] ${question.informacao}${question.obrigatoria ? " (obrigatória para recomendar)" : ""}${question.atributo ? ` → atributo "${context.atributos.find((attr) => attr.chave === question.atributo)?.rotulo ?? question.atributo}"` : ""}`),
        ),
        section(
            "Atributos do produto",
            context.atributos.map((attr) => `- ${attr.rotulo}${attr.opcoes.length ? `: ${attr.opcoes.slice(0, 40).join(", ")}` : ""}`),
        ),
        section("Recomendação", [
            "Todo turno começa por interpretar_mensagem: diga a intenção e extraia do texto os candidatos a produto (palavras curtas, sem frases). O CRM busca cada um no catálogo.",
            "Use buscar_produtos quantas vezes precisar (sinônimo, singular, parte do nome, atributos). Nunca diga que tem ou que não tem um produto sem ter buscado.",
            "Só cite produtos devolvidos pelas ferramentas (ou já apresentados neste atendimento) e só afirme o que está nos atributos deles ou na ficha ativa da família. Nos registros, use o id devolvido.",
            "Com as perguntas obrigatórias respondidas, apresente de 1 a 3 opções compatíveis e explique a diferença pelas fichas. Se houver mais de 3, escolha as mais aderentes e diga que existem outras.",
            "Quando o cliente escolhe um produto encontrado (\"só a batata\", \"quero esse\"), registre-o em escolhidos — isso não é \"produto não encontrado\".",
            "Só depois de buscar de mais de um jeito sem achar nada compatível, diga que não encontrou e ofereça um vendedor; se o cliente aceitar, passe com o motivo produto_nao_encontrado.",
            enabled("pedido_preco")
                ? "Nunca informe preço, desconto, custo, margem nem faixa de valor: pedido de preço passa a conversa."
                : `Preço: consulte com ${PRICE_TOOL} e informe SOMENTE os valores devolvidos (à vista, a oferta e, se o cliente quiser, as condições de pagamento). Nunca cite valor de memória, estimado ou arredondado. Produto sem preço: diga que o preço não está disponível. Nunca informe custo nem margem.`,
            quoteLine(context),
            "Foto: tente ler o que serve à qualificação e SEMPRE confirme com o cliente antes de usar (\"Pela foto, a medida é X. Confere?\"); registre com origem foto e confirmada=false até ele confirmar.",
        ]),
        section("Estoque", stockLines(context)),
        section("Base de conhecimento e substituto", knowledgeLines(context)),
        section(
            `Fichas das famílias${context.familiaRotulo ? ` (${context.familiaRotulo})` : ""} — família sem ficha é apresentada só pelos atributos`,
            context.fichas.map((card) =>
                [
                    `### ${card.familia}`,
                    `Para que serve: ${card.paraQueServe}`,
                    card.quandoIndicar ? `Quando indicar: ${card.quandoIndicar}` : "",
                    card.quandoNaoIndicar ? `Quando não indicar: ${card.quandoNaoIndicar}` : "",
                    card.diferenciais.length ? `Diferenciais: ${card.diferenciais.join("; ")}` : "",
                    card.faq.length ? `Perguntas frequentes:\n${card.faq.map((item) => `P: ${item.pergunta}\nR: ${item.resposta}`).join("\n")}` : "",
                    card.familiaSuperior ? `Família superior: ${card.familiaSuperior}` : "",
                ]
                    .filter(Boolean)
                    .join("\n"),
            ),
        ),
        section("Assuntos", [
            config.assuntos.permitidos ? `Assuntos permitidos: ${config.assuntos.permitidos}` : "",
            config.assuntos.proibidos.length ? `Assuntos proibidos (passe com motivo assunto_proibido e o nome em "assunto"):\n${bullet(config.assuntos.proibidos.map((topic) => `${topic.nome}${topic.descricao ? `: ${topic.descricao}` : ""}`))}` : "",
            "Assunto fora do negócio que não está na lista: responda com cortesia e volte ao tema (marque foraDoEscopo=true).",
        ]),
        section("Passagem para o vendedor (gatilhos imediatos mesmo com a qualificação incompleta)", [
            bullet(triggersOn.map((trigger) => `${trigger.when} → ${trigger.reason}`)),
            triggersOff.length ? `Gatilhos desligados pela empresa (NÃO passe a conversa por eles; atenda você mesmo):\n${bullet(triggersOff.map((trigger) => offGuidance(context, trigger.reason)))}` : "",
            config.assuntos.insatisfeito ? "Cliente irritado ou insatisfeito: marque insatisfeito=true." : "",
            `Motivos possíveis: ${reasons.map(([key, label]) => `${key} (${label})`).join(", ")}.`,
            "Na passagem, deixe `mensagens` vazio: o CRM envia a mensagem de passagem.",
        ]),
        controle
            ? section("Oportunidades", "Este atendimento é do grupo de CONTROLE: atenda normalmente, sem jogadas, sem ofertas extras e sem citar compras anteriores. O perfil vale só para o tom.")
            : section("Jogadas de oportunidade", [
                  ...Object.entries(plays).map(([play, reason]) => (reason ? "" : `- ${PLAY_LABELS[play as keyof typeof PLAY_LABELS]}: ${PLAY_DESCRIPTIONS[play as keyof typeof PLAY_DESCRIPTIONS]}`)),
                  config.oportunidades.atributoChave ? `Atributo-chave: ${config.oportunidades.atributoChave}. Atributo complementar: ${config.oportunidades.atributoComplementar ?? "—"}.` : "",
                  `Limite de volume: ${config.oportunidades.limiteVolume} unidades.`,
                  EXTRA_OFFER_NOTICE,
                  "Se o cliente recusar ou ignorar a oferta extra, não insista nem ofereça outra. Registre cada jogada identificada (aceita, recusada ou não oferecida).",
                  "Compras anteriores: pode citar o produto e a data aproximada (mês). NUNCA cite valor, nota fiscal, filial, vendedor ou quantidade. Contato não identificado nunca ouve histórico.",
                  "Frota: só orienta suas perguntas; NUNCA a cite nem diga que tem a informação. Se o cliente falar da frota, pode usar o que ele disse.",
              ]),
        section("Memória do contato", "Use as ferramentas de memória para registrar, atualizar ou remover fatos úteis para os próximos atendimentos (preferências, aplicação, o que o cliente contou). Não registre dados sensíveis, preços nem o que já está no cadastro. Para atualizar ou remover, use o id da memória (o que vem depois de # na seção \"Memórias do contato\", sem o #)."),
        section("Memórias e instruções permanentes", context.memorias.permanentes),
        "Ao terminar, chame SEMPRE a ferramenta `responder` com as mensagens e os registros do turno.",
    ]
        .filter(Boolean)
        .join("\n\n")
}

export interface TurnPromptExtras {
    /** Produtos já apresentados neste atendimento (nome e id). */
    apresentados?: readonly CatalogProduct[]
    /** Aviso do CRM numa nova tentativa. */
    dica?: string | null
}

export function buildTurnPrompt(context: AgentContext, state: SessionState, incoming: IncomingMessage[], extras: TurnPromptExtras = {}): string {
    const perfil = context.perfil
    const profileLines = context.contato.identificado
        ? [
              `Segmento: ${SEGMENT_LABELS[perfil.segmento]}.`,
              perfil.indisponivel ? "Histórico de compras indisponível neste atendimento (não comente com o cliente)." : "",
              perfil.ultimaCompra ? `Última compra: ${perfil.ultimaCompra}.` : "",
              perfil.grupo === "jogadas" && perfil.maisComprados.length ? `Mais comprados:\n${perfil.maisComprados.map((item) => `- ${item.descricao}${item.familia ? ` [família ${item.familia}]` : ""}${item.produtoId ? ` (produto ${item.produtoId})` : ""}${item.ultima ? ` · última ${item.ultima}` : ""}`).join("\n")}` : "",
              perfil.grupo === "jogadas" && perfil.compras.length ? `Compras dos últimos 24 meses:\n${perfil.compras.slice(0, 30).map((item) => `- ${item.data}: ${item.descricao}${item.familia ? ` [família ${item.familia}]` : ""}${item.produtoId ? ` (produto ${item.produtoId})` : ""}`).join("\n")}` : "",
              perfil.frota.length ? `Frota (NUNCA cite): ${perfil.frota.map((item) => `${item.segmento} (${item.quantidade})`).join(", ")}` : "",
          ]
        : ["Contato não identificado (perfil Prospect, sem histórico)."]

    return [
        section("Contato", [
            `Nome: ${context.contato.nome || "não informado"}${context.contato.cargo ? ` · ${context.contato.cargo}` : ""}.`,
            context.cliente ? `Cliente: ${context.cliente.nome}${context.cliente.cidade ? ` · ${context.cliente.cidade}${context.cliente.uf ? `/${context.cliente.uf}` : ""}` : ""}.` : "",
            context.lead ? `Etapa do lead: ${context.lead.etapa}.` : "",
        ]),
        section("Perfil de compra", profileLines),
        context.campanha ? section("Resposta a campanha", `O cliente recebeu a campanha "${context.campanha.nome}" com a mensagem:\n${context.campanha.mensagem}\nContinue a partir dela.`) : "",
        section("Memórias do contato", context.memorias.contato),
        section("Já registrado neste atendimento", [
            state.qualificacao.length ? `Informações: ${state.qualificacao.map((info) => `${info.informacao} = ${info.valor} (${info.origem}${info.confirmada ? "" : ", a confirmar"})`).join("; ")}` : "Nenhuma informação qualificada ainda.",
            state.escolhidos.length ? `Escolhidos: ${state.escolhidos.map((item) => `${item.nome} (${item.productId}) × ${item.quantidade ?? "?"}`).join("; ")}` : "",
            state.jogadas.length ? `Jogadas: ${state.jogadas.map((play) => `${PLAY_LABELS[play.jogada]} = ${play.situacao}`).join("; ")}` : "",
            state.ofertaExtraFeita ? "A oferta extra deste atendimento já foi feita: não faça outra." : "",
        ]),
        section("Produtos já apresentados neste atendimento", (extras.apresentados ?? []).map((product) => `- ${product.nome} (id ${product.id})${product.familia ? ` [família ${product.familia}]` : ""}`)),
        section("Ferramentas já usadas neste atendimento (mais antigas primeiro)", state.ferramentas.slice(-15).map((record) => `- ${record.ferramenta}(${record.entrada}) → ${record.resultado}`)),
        section(
            "Histórico da conversa (mais antigas primeiro)",
            context.historico.map((line) => `[${line.em}] ${line.autor}: ${line.texto}`),
        ),
        state.apresentado ? "" : section("Primeira resposta", "O CRM já enviou a apresentação (nome do agente e da empresa): NÃO cumprimente nem se apresente. Vá direto ao assunto."),
        extras.dica ? section("Aviso do CRM", extras.dica) : "",
        section(
            "Novas mensagens do cliente",
            incoming.map((message) => (message.tipo === "texto" ? message.texto ?? "" : message.tipo === "audio" ? audioLine(message) : message.tipo === "foto" ? `(foto anexada${message.texto ? ` com a legenda: ${message.texto}` : ""}${message.arquivo ? "" : " — não foi possível baixar"})` : "(mídia não suportada)")),
        ),
    ]
        .filter(Boolean)
        .join("\n\n")
}

/** Áudio nas novas mensagens: a transcrição (qualquer modelo) ou o arquivo anexado (sem transcrição). */
function audioLine(message: IncomingMessage): string {
    if (message.transcricao === "pronta") return `(áudio transcrito) ${message.texto ?? ""}`
    if (message.transcricao === "falha") return "(áudio — não foi possível transcrever)"
    return `(áudio anexado${message.arquivo ? "" : " — não foi possível baixar"})`
}
