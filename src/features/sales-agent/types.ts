import type { AiFeatureAvailability } from "@/features/ai/types"
import type { HandoffReason, Play, PlaySituation, NotOfferedReason, Segment, SessionStatus, InfoOrigin } from "./constants"
import type { SalesAgentConfig } from "./schemas"
import type { MissingItem } from "./utils/rules"

/** Atributo do produto disponível nas abas (para roteiro, família e jogadas). */
export interface AgentAttributeDto {
    chave: string
    rotulo: string
    tipo: string
    opcoes: string[]
    interno: boolean
}

export interface SalesAgentSettingsDto {
    ativo: boolean
    /** A empresa tem fonte de estoque (issue #116): mostra o gatilho "Consulta de estoque". */
    estoque: boolean
    config: SalesAgentConfig
    /** O que falta para ligar (vazio = pode ligar). */
    faltando: MissingItem[]
    ia: AiFeatureAvailability
    /** ZC-69: a integração tem verificador "é robô?" disponível (sem ele, valem só os sinais do CRM). */
    roboIa: { disponivel: boolean }
    /** Dias de retenção dos logs do Simulador (integração IA › Agente Atendente, ZC-70). */
    simuladorRetencaoDias: number
    /** Conversas com o agente agora (confirmação ao desligar). */
    conversasAtivas: number
    atributos: AgentAttributeDto[]
    produtosAtivos: number
    /** Clientes por segmento (aba Oportunidades). */
    segmentos: Record<Segment, number>
    updatedAt: string | null
}

export interface KnowledgeCardDto {
    id: string | null
    familia: string
    /** Produtos ativos da família. */
    produtos: number
    paraQueServe: string
    quandoIndicar: string
    quandoNaoIndicar: string
    diferenciais: string[]
    faq: Array<{ pergunta: string; resposta: string }>
    familiaSuperior: string | null
    ativa: boolean
    sugeridaPorIa: boolean
    atualizadaEm: string | null
}

export interface KnowledgeCardsDto {
    familiaAtributo: { chave: string; rotulo: string } | null
    fichas: KnowledgeCardDto[]
}

/** Estado do agente na conversa (selo do cabeçalho e ação "Devolver ao agente"). */
export interface ConversationAgentDto {
    status: "atendendo" | "passada" | null
    motivo: string | null
    agenteNome: string | null
    ligado: boolean
    podeDevolver: boolean
    devolverBloqueio: string | null
    /** Mostra o botão "Devolver ao agente" (responsável, ou quem responde conversas de outra pessoa). */
    podeVerDevolver: boolean
    sessao: AgentSessionDto | null
}

export interface AgentSessionDto {
    id: string
    conversationId: string
    contato: string
    status: SessionStatus
    segmento: Segment
    grupo: "jogadas" | "controle"
    iniciadoEm: string
    encerradoEm: string | null
    duracaoMin: number | null
    mensagens: number
    qualificacao: Array<{ informacao: string; valor: string; origem: InfoOrigin; confirmada: boolean }>
    escolhidos: Array<{ productId: string; nome: string; quantidade: number | null; ofertaExtra: boolean }>
    jogadas: Array<{ jogada: Play; situacao: PlaySituation; motivo: NotOfferedReason | null; detalhe: string }>
    motivo: HandoffReason | null
    motivoTexto: string | null
    destino: { tipo: "vendedor" | "bolsao"; nome: string | null } | null
    encerramento: string | null
    cotacao: { id: string; codigo: string | null } | null
    perfilIndisponivel: boolean
    resumo: { necessidade: string; objecoes: string[]; opcoesApresentadas: string[]; texto: string } | null
}
