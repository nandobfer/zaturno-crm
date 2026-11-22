import type { McpDomain, PersonalTokenAccess } from "./constants"

/** Token pessoal como aparece na tela: só metadados e prefixo, nunca o valor nem o hash. */
export interface PersonalApiTokenDto {
    id: string
    nome: string
    prefixo: string
    acesso: PersonalTokenAccess
    /** Vazio = todos os domínios. */
    dominios: McpDomain[]
    criadoEm: string
    ultimoUsoEm: string | null
    expiraEm: string | null
}

/** Resposta de gerar: o valor completo só existe aqui. */
export interface CreatedPersonalApiToken {
    token: string
    item: PersonalApiTokenDto
}
