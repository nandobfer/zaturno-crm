import mongoose, { Schema, type Model } from "mongoose"

/**
 * Trilha de auditoria (coleção capped, como no Smart Desk).
 *
 * `companyId` é OPCIONAL: ausente = evento global (empresas, usuários, cargos, integrações).
 * Eventos de uma empresa SEMPRE levam o `companyId`.
 */

export const ACOES_AUDITORIA = [
    "LOGIN",
    "LOGOUT",
    "CRIAR",
    "ATUALIZAR",
    "EXCLUIR",
    "MOVER",
    "ATRIBUIR",
    "APROVAR",
    "DEVOLVER",
    "ABORTAR",
    "IMPORTAR",
    "OPT_OUT",
    "EXECUTAR",
    "SIMULACAO_INICIO",
    "SIMULACAO_TROCA",
    "SIMULACAO_FIM",
    "EMITIR",
    "ENVIAR",
    "CANCELAR",
    "RESPONDER",
    "EXPORTAR",
    "TRANSFERIR",
    "ENCERRAR",
    "RECUSAR",
    "ATENDER",
    "CHECKIN",
    "CHECKOUT",
    "PUBLICAR",
    "ARQUIVAR",
    "RESTAURAR",
    "INICIAR",
    "CONCLUIR",
    "RECOMECAR",
    "ACEITAR",
    "AGENDAR_CANCELAMENTO",
    "DESFAZER_CANCELAMENTO",
    // Guias de primeiros passos (ZC-24).
    "ATIVAR",
    "DESATIVAR",
    "ATIVAR_VERSAO",
    "DESTACAR",
    // Central de integrações (ZC-71): valor salvo de um campo privado exibido na tela (sem o valor).
    "REVELAR_SEGREDO",
    // "Esqueci minha senha" (ZC-78): pedido do link e redefinição pelo link (sem token, hash nem senha).
    "SOLICITAR_REDEFINICAO_SENHA",
    "REDEFINIR_SENHA",
    // Convite por e-mail e confirmação de cadastro (ZC-82, módulo Autenticação da lib): sem token, senha nem e-mail.
    "ENVIAR_CONVITE",
    "ACEITAR_CONVITE",
    "ENVIAR_CONFIRMACAO_CADASTRO",
] as const

export type AcaoAuditoria = (typeof ACOES_AUDITORIA)[number]

export interface IAuditLog {
    companyId?: mongoose.Types.ObjectId | null
    userId: string
    authId?: string
    entidade: string
    entidadeId: string
    acao: AcaoAuditoria
    timestamp: Date
    dadosAnteriores?: Record<string, unknown>
    dadosNovos?: Record<string, unknown>
    ipAddress?: string
    userAgent?: string
    /** Marcador de "visualizar como" quando a ação ocorreu durante uma simulação. */
    simulacao?: Record<string, unknown> | null
    /** Origem da ação quando não veio da interface: `{ canal: "mcp", tokenId, tokenPrefixo, ferramenta }` (ZC-19) ou `{ canal: "assistente", sessaoId, ferramenta }` (ZC-20). */
    origem?: Record<string, unknown> | null
}

const AuditLogSchema = new Schema<IAuditLog>(
    {
        companyId: { type: Schema.Types.ObjectId, ref: "Company", default: null },
        userId: { type: String, required: true },
        authId: { type: String },
        entidade: { type: String, required: true },
        entidadeId: { type: String, required: true },
        acao: { type: String, enum: ACOES_AUDITORIA, required: true },
        timestamp: { type: Date, default: Date.now },
        dadosAnteriores: { type: Schema.Types.Mixed },
        dadosNovos: { type: Schema.Types.Mixed },
        ipAddress: { type: String },
        userAgent: { type: String },
        simulacao: { type: Schema.Types.Mixed, default: undefined },
        origem: { type: Schema.Types.Mixed, default: undefined },
    },
    {
        capped: { size: 100 * 1024 * 1024, max: 500_000 },
        timestamps: false,
        collection: "audit_logs",
    },
)

AuditLogSchema.index({ companyId: 1, timestamp: -1 })
AuditLogSchema.index({ companyId: 1, entidade: 1, entidadeId: 1, timestamp: -1 })
AuditLogSchema.index({ userId: 1, timestamp: -1 })

export const AuditLog: Model<IAuditLog> =
    (mongoose.models.AuditLog as Model<IAuditLog>) || mongoose.model<IAuditLog>("AuditLog", AuditLogSchema)
