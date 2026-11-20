/** Evento da trilha de auditoria como exibido na tela (nomes de usuário e empresa resolvidos). */
export interface AuditLogDto {
    id: string
    acao: string
    entidade: string
    entidadeId: string
    userId: string
    usuarioNome: string | null
    companyId: string | null
    empresaNome: string | null
    timestamp: string
    dadosAnteriores?: Record<string, unknown>
    dadosNovos?: Record<string, unknown>
}

export interface AuditLogPage {
    items: AuditLogDto[]
    total: number
    page: number
    limit: number
}
