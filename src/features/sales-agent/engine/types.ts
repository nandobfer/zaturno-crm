import type { JevBand } from "@/lib/ai/jev-decisions"
import type { HandoffReason, InfoOrigin, NotOfferedReason, Play, PlaySituation, Segment } from "../constants"
import type { SalesAgentConfig } from "../schemas"
import type { CatalogFilters, CatalogSearchResult } from "../utils/catalog-search"
import type { AgentStockItem } from "@/features/stock/types"

/**
 * Contrato do motor do Agente Vendedor (módulo PURO de tipos). O mesmo motor roda no atendimento
 * real e no Simulador; só mudam as portas (persistência e envio).
 *
 * O que vai ao serviço de IA é SÓ o `AgentContext` (lista positiva): configuração, fichas ativas,
 * produtos ativos com atributos não internos (sem preço), histórico da conversa atual, cadastro do
 * contato e do cliente e o perfil de compra sem valores em dinheiro.
 */

export interface CatalogProduct {
    id: string
    nome: string
    descricao: string
    categoria: string
    /** Família (valor do atributo-família) — `null` sem família. */
    familia: string | null
    /** Só atributos NÃO internos, pelo rótulo. */
    atributos: Record<string, string>
}

export interface KnowledgeCard {
    familia: string
    paraQueServe: string
    quandoIndicar: string
    quandoNaoIndicar: string
    diferenciais: string[]
    faq: Array<{ pergunta: string; resposta: string }>
    familiaSuperior: string | null
}

export interface PurchaseProfile {
    segmento: Segment
    grupo: "jogadas" | "controle"
    /** Fonte de compras fora do ar neste atendimento (o agente atende sem histórico). */
    indisponivel: boolean
    ultimaCompra: string | null
    /** Itens mais comprados e compras de 24 meses: produto, família, atributos e data — sem valor, nota, filial, vendedor ou quantidade. */
    maisComprados: Array<{ descricao: string; produtoId: string | null; familia: string | null; atributos: Record<string, string>; ultima: string | null }>
    compras: Array<{ descricao: string; produtoId: string | null; familia: string | null; atributos: Record<string, string>; data: string }>
    /** Resumo da frota (orienta perguntas, NUNCA é citado). */
    frota: Array<{ segmento: string; quantidade: string }>
}

export interface HistoryLine {
    autor: "cliente" | "agente" | "vendedor" | "sistema"
    texto: string
    em: string
}

export interface AgentContext {
    empresa: { nome: string }
    config: SalesAgentConfig
    /** Instruções-base do uso "Agente Vendedor" (integração de IA). */
    instrucoesBase: string
    maxMessageLength: number
    /**
     * Blocos prontos das memórias (Engramind, formato `tagged`, ZC-2): `permanentes` = canal global +
     * canal da empresa; `contato` = canal do contato, com os ids `#…` que as ferramentas de memória usam.
     * Vazios sem memórias (ou com o Engramind fora do ar e sem cache).
     */
    memorias: { permanentes: string; contato: string }
    fichas: KnowledgeCard[]
    /** Atributos não internos do produto (rótulos e opções) para a qualificação e o filtro. */
    atributos: Array<{ chave: string; rotulo: string; tipo: string; opcoes: string[] }>
    familiaRotulo: string | null
    contato: { nome: string; primeiroNome: string; identificado: boolean; cargo: string | null }
    cliente: { nome: string; cidade: string | null; uf: string | null } | null
    lead: { etapa: string } | null
    campanha: { nome: string; mensagem: string } | null
    perfil: PurchaseProfile
    historico: HistoryLine[]
    /**
     * Cotação pelo agente (com "Pedido de cotação" desligado): `null` = pode enviar; texto = por
     * que não pode neste atendimento (ex.: contato sem cliente).
     */
    cotacaoIndisponivel: string | null
    /** A empresa tem fonte de estoque (issue #116): o agente ganha `consultar_estoque`. Ausente = sem estoque. */
    estoque?: boolean
    /** A empresa tem documento ativo e lido na base de conhecimento (issue #285): o agente ganha `consultar_base_conhecimento`. */
    baseConhecimento?: boolean
}

/** Trecho da base de conhecimento devolvido ao agente (o nome do documento vai só ao rastro). */
export interface KnowledgeSnippetView {
    documento: string
    origem: string
    texto: string
}

/** Consulta à base de conhecimento da empresa (só documentos ativos e lidos). */
export interface KnowledgePort {
    search(input: { pergunta: string; termos: readonly string[]; produtos: readonly string[] }): Promise<KnowledgeSnippetView[]>
}

/** Resultado de `buscar_substitutos`: só produtos com os mesmos valores nos atributos configurados (e com estoque, com a fonte). */
export type SubstituteResult = { ok: true; referencia: string | null; atributos: Record<string, string>; substitutos: CatalogProduct[] } | { ok: false; motivo: string }

export interface SubstituteFinder {
    find(input: { produtoId: string | null; atributos: Record<string, string> | null }): Promise<SubstituteResult>
}

export interface QualifiedInfo {
    perguntaId: string | null
    informacao: string
    valor: string
    origem: InfoOrigin
    confirmada: boolean
}

export interface ChosenProduct {
    productId: string
    nome: string
    quantidade: number | null
    ofertaExtra: boolean
}

export interface PlayRecord {
    jogada: Play
    situacao: PlaySituation
    motivo: NotOfferedReason | null
    detalhe: string
}

/**
 * Ferramenta usada pelo agente (busca, interpretação). Fica no atendimento e volta ao prompt nos
 * próximos turnos — a sessão do contato é persistente: o modelo sabe o que já buscou e achou.
 */
/** Preço de um produto como o agente pode informá-lo (preço de cotação na UF da filial). */
export interface PriceInfo {
    productId: string
    nome: string
    /** Preço final à vista (com a oferta, se houver); `null` = sem preço cadastrado. */
    preco: number | null
    /** Preço cheio (sem a oferta). */
    precoCheio: number | null
    oferta: string | null
    /** Demais condições de pagamento com preço (sem a oferta, que vale só à vista). */
    condicoes: Array<{ rotulo: string; parcelas: number; parcela: number; total: number }>
}

export interface QuotePreviewItem {
    productId: string
    nome: string
    /** SKU e unidade: a descrição do item na cotação ("SKU · nome"). */
    sku?: string
    unidade?: string
    /** Oferta aplicada (a validade da cotação não passa do fim dela). */
    ofertaId?: string | null
    quantidade: number
    precoUnitario: number
    precoTabela: number
    subtotal: number
    oferta: string | null
}

export type QuotePreview = { ok: true; itens: QuotePreviewItem[]; total: number; economia: number } | { ok: false; motivo: string }

/**
 * Preços e cotação (com os gatilhos desligados): no atendimento e no simulador calculam o preço de
 * verdade, sem gravar nada — a cotação é criada e enviada depois do turno, por quem chama.
 */
export interface CommercePort {
    prices(productIds: readonly string[]): Promise<PriceInfo[]>
    previewQuote(itens: ReadonlyArray<{ productId: string; quantidade: number }>): Promise<QuotePreview>
    /**
     * Estoque na filial do cliente (issue #116): só se há ou não (`disponivel`, `sem_estoque` ou
     * `indeterminado`), nunca a quantidade. `null` = a empresa não usa estoque.
     */
    stock?(productIds: readonly string[]): Promise<AgentStockItem[] | null>
}

/** Cotação pedida no turno (enviada depois da resposta). */
export interface QuoteRequest {
    itens: QuotePreviewItem[]
    total: number
    economia: number
}

export interface ToolRecord {
    ferramenta: string
    /** Entrada resumida (ex.: termo buscado). */
    entrada: string
    /** Resultado resumido (ex.: "Batata Frita (id 6ac0…)" ou "nenhum produto"). */
    resultado: string
    em: string
}

/** Quantas ferramentas recentes o atendimento guarda (as mais antigas saem). */
export const MAX_TOOL_RECORDS = 30

/** Estado do atendimento que o motor lê e devolve atualizado. */
export interface SessionState {
    apresentado: boolean
    qualificacao: QualifiedInfo[]
    considerados: string[]
    escolhidos: ChosenProduct[]
    jogadas: PlayRecord[]
    ofertaExtraFeita: boolean
    contadores: { foraEscopo: number; naoEntendeu: number; semAvanco: number; midiaNaoSuportada: number; mensagensCliente: number; mensagensAgente: number }
    ferramentas: ToolRecord[]
    /** Valores em reais consultados neste atendimento (os únicos que o agente pode citar). */
    precos: number[]
    /** Cotações pedidas neste atendimento (chave dos itens). */
    cotacoes: string[]
}

export const EMPTY_STATE: SessionState = {
    apresentado: false,
    qualificacao: [],
    considerados: [],
    escolhidos: [],
    jogadas: [],
    ofertaExtraFeita: false,
    contadores: { foraEscopo: 0, naoEntendeu: 0, semAvanco: 0, midiaNaoSuportada: 0, mensagensCliente: 0, mensagensAgente: 0 },
    ferramentas: [],
    precos: [],
    cotacoes: [],
}

/** Mensagem do cliente desde a última resposta do agente (agrupadas). */
export interface IncomingMessage {
    tipo: "texto" | "audio" | "foto" | "nao_suportada"
    texto: string | null
    /** Arquivo de áudio/foto já baixado (bytes) — `null` quando não deu para ler. */
    arquivo: { data: Uint8Array; mimeType: string } | null
    /**
     * Áudio com transcrição: `pronta` = o `texto` é a fala do cliente (sem arquivo);
     * `falha` = não foi possível transcrever (já com a nova tentativa). Ausente = sem transcrição.
     */
    transcricao?: "pronta" | "falha" | null
}

/** Resposta estruturada do modelo (ferramenta `responder`). */
export interface BrainDecision {
    mensagens: string[]
    qualificacao: Array<{ perguntaId: string | null; informacao: string; valor: string; origem: InfoOrigin; confirmada: boolean }>
    produtosConsiderados: string[]
    escolhidos: Array<{ productId: string; quantidade: number | null; ofertaExtra: boolean }>
    jogadas: Array<{ jogada: Play; situacao: PlaySituation; detalhe: string }>
    passagem: { motivo: HandoffReason; assunto: string | null } | null
    entendeu: boolean
    foraDoEscopo: boolean
    insatisfeito: boolean
    novaInformacaoObrigatoria: boolean
    /** Áudio ou foto que o modelo não conseguiu ler. */
    midiaIlegivel: "audio" | "foto" | null
}

export type MemoryEvent = { acao: "criada" | "atualizada" | "removida"; id: string; resumo: string }

/** Memórias do contato (ferramentas do agente): no atendimento gravam; no simulador ficam em memória. */
export interface ContactMemoryPort {
    create(texto: string): Promise<{ id: string; resumo: string }>
    update(id: string, texto: string): Promise<{ id: string; resumo: string } | null>
    remove(id: string): Promise<{ id: string; resumo: string } | null>
}

export interface CatalogPort {
    search(filters: CatalogFilters): Promise<CatalogSearchResult>
    byIds(ids: readonly string[]): Promise<CatalogProduct[]>
    /** Catálogo ativo inteiro (substitutos); ausente = sem substituto. */
    all?(): CatalogProduct[]
}

export interface BrainRequest {
    context: AgentContext
    state: SessionState
    incoming: IncomingMessage[]
    catalog: CatalogPort
    memory: ContactMemoryPort
    onMemory: (event: MemoryEvent) => void
    /** Produtos já apresentados neste atendimento (nome e id), para o modelo saber a que o cliente se refere. */
    apresentados: CatalogProduct[]
    /** Aviso do CRM para uma nova tentativa (ex.: o catálogo tem produtos compatíveis). */
    dica: string | null
    /** Cada ferramenta usada no turno (vai ao atendimento e ao painel do simulador). */
    onTool: (record: ToolRecord) => void
    /** Preços e cotação: `null` com os gatilhos ligados (as ferramentas nem são oferecidas). */
    commerce: CommercePort | null
    /** Pedido de envio da cotação (`enviar_cotacao`). */
    onQuote: (request: QuoteRequest) => void
    /** Base de conhecimento (`null` sem documento consultável: a ferramenta nem é oferecida). */
    knowledge?: KnowledgePort | null
    /** Substitutos (`null` sem atributos configurados: a ferramenta nem é oferecida). */
    substitutes?: SubstituteFinder | null
}

export type BrainResult = { ok: true; decision: BrainDecision } | { ok: false; error: string }

/** O "cérebro" (serviço de IA). Em testes, um falso devolve decisões prontas. */
export interface AgentBrain {
    decide(request: BrainRequest): Promise<BrainResult>
}

/** Resposta de uma pergunta dos pontos fixos, já na faixa. */
export interface JevQuestionResult {
    id: string
    rotulo: string
    /** Probabilidade de "sim" (0 a 1). */
    valor: number
    faixa: JevBand
}

export interface JevHandoff {
    motivo: HandoffReason
    assunto: string | null
}

/**
 * Veredito do JEV nos pontos fixos do turno, em três faixas: só o que veio "sim" ou "não" decide;
 * o "incerto" deixa valer o modelo de texto.
 */
export interface JevTurnVerdict {
    /**
     * Objeto = algum motivo "sim" (o primeiro na precedência); "continuar" = todos os motivos "não";
     * "indeterminado" = nenhum "sim" e algum "incerto".
     */
    passagem: JevHandoff | "continuar" | "indeterminado"
    /** Motivos com "não" seguro (desfazem a passagem do modelo por eles). */
    negados: JevHandoff[]
    /** `null` = incerto ou não perguntado (vale o modelo). */
    insatisfeito: boolean | null
    foraDoEscopo: boolean | null
    /** Rótulos das perguntas incertas. */
    incertos: string[]
    respostas: JevQuestionResult[]
    /** Versão que respondeu (`model` da resposta, ex.: jev-1.13.0). */
    modelo: string | null
    /** Resumo legível (rastro). */
    resumo: string
}

export interface DecisionRequest {
    context: AgentContext
    state: SessionState
    incoming: IncomingMessage[]
}

export type DecisionResult = { ok: true; verdict: JevTurnVerdict } | { ok: false; error: string } | { ok: "skipped" }

/** Porta das decisões nos pontos fixos (JEV). Ausente = desligado. */
export interface DecisionPort {
    decideTurn(request: DecisionRequest): Promise<DecisionResult>
}

export interface TurnResult {
    /** Mensagens ao cliente, na ordem (já com apresentação, cortadas e sem valores). */
    mensagens: string[]
    state: SessionState
    passagem: { motivo: HandoffReason; assunto: string | null } | null
    memorias: MemoryEvent[]
    /** Cotação a enviar depois das mensagens (`null` = nenhuma). */
    cotacao: QuoteRequest | null
    /** O que o painel do simulador mostra a cada resposta. */
    trace: { qualificadas: QualifiedInfo[]; considerados: CatalogProduct[]; jogadas: PlayRecord[]; gatilho: string | null; erro: string | null; ferramentas: ToolRecord[]; jev?: JevTrace | null; documentos?: string[] }
}

/** Decisões do JEV no turno, para o painel do Simulador. */
export interface JevTrace {
    modelo: string | null
    respostas: JevQuestionResult[]
    /** O que foi aplicado (ex.: "Passou por Pede preço", "Incerto: valeu o modelo"). */
    aplicado: string
    /** Falha do JEV (vale o modelo). */
    falha: string | null
}
