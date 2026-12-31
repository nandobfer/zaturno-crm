import type { DeliveryStatus, Impediment } from "../../constants"
import type { AttentionCode, CheckKey, CheckResult, ConnectionMode, EvidenceChannel, MetaEvent } from "./constants"

export interface MetaConnectionDto {
    id: string
    nome: string
    numero: { id: string; titulo: string; ativo: boolean } | null
    whatsappNumberId: string
    wabaId: string
    contaAnuncios: string
    datasetId: string
    /** O valor nunca volta. */
    credencialConfigurada: boolean
    credencialEm: string
    modo: ConnectionMode
    ativadaEm: string | null
    atencao: { codigo: AttentionCode; texto: string; em: string } | null
    verificacao: { em: string; aprovada: boolean; itens: Array<{ chave: CheckKey; resultado: CheckResult }> } | null
    ultimoTeste: { em: string; resultado: "recebido" | "recusado" | "sem_confirmacao" } | null
    mapeamentos: Array<{ eventoMeta: MetaEvent; eventoId: string; eventoNome: string; ativo: boolean }>
    /** O que falta para ativar; vazio = pronto. */
    pendencias: string[]
    revisao: number
    atualizadoEm: string
}

export interface MetaConnectionOptionsDto {
    numeros: Array<{ id: string; titulo: string; wabaId: string; ativo: boolean }>
    eventos: Array<{ id: string; nome: string; resumo: string; eventoMeta: MetaEvent; ativo: boolean }>
}

export interface GuidedImpediment {
    codigo: Impediment
    texto: string
    orientacao: string | null
}

export interface MetaDiagnosticsDto {
    conexaoId: string
    dias: number
    /** Só das oportunidades ao alcance da pessoa; `null` = ela não vê o funil. */
    marcos: { total: number; simulados: number; aceitos: number; aguardando: number; pendentes: number; bloqueados: number; expirados: number; falhas: number; incertos: number } | null
    impedimentos: Array<GuidedImpediment & { quantidade: number }>
    ultimaTransmissaoEm: string | null
}

export interface MetaTestDto {
    resultado: "recebido" | "recusado" | "sem_confirmacao"
    mensagem: string
    conexao: MetaConnectionDto
}

/** Situação de uma conversão num destino externo. */
export interface ConversionDestinationDto {
    id: string
    canal: "meta_whatsapp" | "meta_web" | "meta_conversion_leads"
    formularioMeta?: { etapa: string; datasetId: string; proximaEm: string | null }
    conexaoId: string
    conexaoNome: string
    eventoMeta: string
    modo: "simulacao" | "transmissao"
    situacao: DeliveryStatus
    impedimentos: GuidedImpediment[]
    motivo: string | null
    transmitidaEm: string | null
    tentativas: number
    proximaTentativaEm: string | null
    /** Só nos envios de formulário com Pixel: a chave comum quando o envio foi avaliado. Não comprova a deduplicação. */
    chavePixel: "presente" | "ausente" | "divergente" | null
    podeReprocessar: boolean
    /** Tentativa incerta à espera de conferência; volta em `resolve`. */
    conferencia: string | null
    /** Envio de uma versão anterior do resultado, mostrado porque ainda impede o atual. */
    versaoAnterior: boolean
}

export interface ConversionEvidenceDto {
    /** O marco pode ser enviado à Meta e não foi enviado ainda. */
    editavel: boolean
    /** Canais que podem ser informados neste marco. */
    canais: EvidenceChannel[]
    atual: { canal: EvidenceChannel; confirmadaEm: string; confirmadaPorNome: string | null } | null
    conversas: Array<{ id: string; numero: string; ultimaMensagemEm: string | null }>
    mensagens: Array<{ id: string; texto: string; enviadaEm: string }>
    interacoes: Array<{ id: string; label: string; ocorridaEm: string }>
}

export interface MetaSimulationDto {
    conexaoId: string
    /** `null` = o vínculo não tinha este evento ligado quando o fato aconteceu. */
    eventoMeta: string | null
    situacao: "simulado" | "aguardando" | "bloqueado" | "expirado" | null
    impedimentos: GuidedImpediment[]
}
