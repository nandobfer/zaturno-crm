/** Situação do webhook da Meta para a tela da integração (puro: cliente e servidor). */
export interface MetaWebhookStatusDto {
    /** Endereço a cadastrar na Meta (somente leitura, derivado da URL base do app). */
    url: string
    ultimoEvento: { em: string; resultado: string; detalhe: string | null; processadoEm: string | null } | null
    assinaturaInvalida: { em: string; total: number } | null
}
