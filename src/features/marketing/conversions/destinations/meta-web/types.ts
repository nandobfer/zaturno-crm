import type { AttentionCode, CheckResult, PixelMode, WebCheckKey, WebConnectionMode } from "./constants"

export interface MetaWebConnectionDto {
    id: string
    nome: string
    contaAnuncios: string
    empresaMetaId: string
    datasetId: string
    /** O valor nunca volta. */
    credencialConfigurada: boolean
    credencialEm: string
    sites: Array<{ id: string; nome: string; ativo: boolean }>
    /** Envia também os resultados de leads sem site de origem. */
    semSite: boolean
    pixel: { modo: PixelMode; pixelId: string | null }
    modo: WebConnectionMode
    ativadaEm: string | null
    atencao: { codigo: AttentionCode; texto: string; em: string } | null
    verificacao: { em: string; aprovada: boolean; itens: Array<{ chave: WebCheckKey; resultado: CheckResult }> } | null
    ultimoTeste: { em: string; resultado: "recebido" | "recusado" | "sem_confirmacao" } | null
    /** `formulario`: site ou formulário de um evento "Formulário enviado"; `null` nos demais. */
    mapeamentos: Array<{ eventoMeta: string; eventoId: string; eventoNome: string; ativo: boolean; formulario: string | null }>
    /** O que falta para ativar; vazio = pronto. */
    pendencias: string[]
    revisao: number
    atualizadoEm: string
}

export interface MetaWebOptionsDto {
    sites: Array<{ id: string; nome: string; ativo: boolean }>
    /** `formulario`: o evento só sai por um vínculo que atenda o site. */
    eventos: Array<{ id: string; nome: string; resumo: string; sugestao: string; compra: boolean; formulario: boolean; ativo: boolean }>
}

export interface MetaWebTestDto {
    resultado: "recebido" | "recusado" | "sem_confirmacao"
    mensagem: string
    conexao: MetaWebConnectionDto
}
