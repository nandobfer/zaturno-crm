import type { SearchEngineId } from "@/lib/web-search/registry"
import type { DiscardReason, DisqualifyAction, EnableRequirement, GarimpeiroRunResult, GarimpeiroRunStatus, GarimpeiroSettingsTab } from "./constants"

/** DTOs do Agente Garimpeiro (ZC-50): nada de segredo, prompt ou nome de provedor. */

export interface GarimpeiroCriterionDto {
    id: string
    nome: string
    descricao: string
    peso: number
    arquivado: boolean
    /** Já pontuou uma empresa: não pode ser excluído (só arquivado). */
    usado: boolean
}

export interface GarimpeiroPendencyDto {
    codigo: EnableRequirement
    mensagem: string
    destino: { aba: GarimpeiroSettingsTab | "global"; campo?: string }
}

export interface GarimpeiroAvailabilityDto {
    available: boolean
    reason: string | null
}

export interface GarimpeiroSettingsDto {
    /** Interruptor da empresa (o que a tela mostra). */
    ativo: boolean
    /** Interruptor global (Integrações › IA). */
    global: boolean
    plano: GarimpeiroAvailabilityDto
    criterios: GarimpeiroCriterionDto[]
    totalPossivel: number
    ativos: number
    pontuacaoMinima: number | null
    colunaDestino: string | null
    responsavelId: string | null
    /** O responsável padrão foi desativado ou perdeu o acesso: os próximos leads nascem sem responsável. */
    responsavelInvalido: boolean
    desqualificacao: { acao: DisqualifyAction; coluna: string | null }
    /** A coluna de "Mover" não existe mais (ou deixou de ser andamento): a ação vale como "Manter". */
    desqualificacaoAviso: string | null
    /** Motores de busca da configuração global, na ordem das tentativas (principal e reservas, ZC-85), e se cada um está pronto. */
    motoresBusca: Array<{ id: SearchEngineId; label: string; pronto: boolean }>
    /** O que falta para ligar (vazio = pode ligar). */
    pendencias: GarimpeiroPendencyDto[]
    ultimaExecucaoEm: string | null
    updatedAt: string | null
}

export interface GarimpeiroReasonDto {
    id: string
    texto: string
    textoOriginal: string | null
    origem: "agente" | "pessoa"
    autor: string | null
    criadoEm: string
    arquivado: boolean
    barradas: number
}

export interface GarimpeiroDisqualifiedDto {
    leadId: string
    clientId: string | null
    cliente: string
    motivo: string
    motivoId: string
    acao: DisqualifyAction
    por: string | null
    em: string
}

export interface GarimpeiroScoreDto {
    criterioId: string
    nome: string
    peso: number
    atende: boolean
    fonte: "jev" | "modelo"
    justificativa: string
}

export interface GarimpeiroCandidateDto {
    nome: string
    site: string | null
    pontuacao: GarimpeiroScoreDto[]
    total: number
    minima: number
    /** `motivoTexto`: texto do motivo de desqualificação que barrou (ZC-66), resolvido no detalhe da execução. */
    descarte: { motivo: DiscardReason; detalhe: string; motivoId: string | null; motivoTexto: string | null } | null
    entregue: boolean
}

export interface GarimpeiroRunDto {
    id: string
    empresa: { id: string; nome: string; slug: string } | null
    status: GarimpeiroRunStatus
    origem: "agendada" | "manual"
    resultado: GarimpeiroRunResult | null
    motivoRecusa: string | null
    /** Vezes que a mesma recusa se repetiu nos ciclos seguintes (0 = só esta). */
    repeticoes: number
    resumo: string | null
    queuedAt: string
    startedAt: string | null
    finishedAt: string | null
    durationMs: number | null
    entregue: { clientId: string; nome: string; leadId: string | null } | null
    candidatas: GarimpeiroCandidateDto[]
    consumo: { tokensEntrada: number; tokensSaida: number; buscas: number; paginas: number; custoBuscaUsd: number; jev: number }
    erro: string | null
}

export interface GarimpeiroRunsPageDto {
    items: GarimpeiroRunDto[]
    total: number
    page: number
    pageSize: number
}

/** Opções do diálogo "Desqualificar" no funil. */
export interface GarimpeiroDisqualifyOptionsDto {
    acao: DisqualifyAction
    /** Coluna de "Mover" (o arrastar para ela abre o diálogo); `null` nas outras ações. */
    coluna: string | null
    aviso: string | null
    motivos: Array<{ id: string; texto: string; barradas: number }>
}

/** Lead garimpado no DTO do funil (card e ficha). */
export interface LeadGarimpagemDto {
    runId: string
    desqualificacao: { motivoId: string; texto: string; acao: DisqualifyAction; em: string } | null
}
