import { z } from "zod"
import { MCP_DOMAINS, PERSONAL_TOKEN_ACCESS, PERSONAL_TOKEN_DEFAULT_EXPIRATION, PERSONAL_TOKEN_EXPIRATIONS } from "./constants"

/** Gerar token pessoal (formulário de "Meu perfil" e `POST /api/users/me/api-tokens`). */
export const personalTokenInputSchema = z.object({
    nome: z.string().trim().min(1, "Informe um nome para reconhecer o token").max(60, "Use até 60 caracteres"),
    acesso: z.enum(PERSONAL_TOKEN_ACCESS, { message: "Escolha o acesso do token" }),
    /** Vazio = todos os domínios. */
    dominios: z.array(z.enum(MCP_DOMAINS)).max(MCP_DOMAINS.length).default([]),
    expiracao: z.enum(PERSONAL_TOKEN_EXPIRATIONS, { message: "Escolha a validade do token" }).default(PERSONAL_TOKEN_DEFAULT_EXPIRATION),
    /** "Gerar outro": o token novo substitui este, que é revogado na mesma operação. */
    substituiTokenId: z.string().regex(/^[a-f0-9]{24}$/i, "Token inválido").optional(),
})

export type PersonalTokenInput = z.input<typeof personalTokenInputSchema>
export type PersonalTokenData = z.output<typeof personalTokenInputSchema>

/** Mensagem JSON-RPC 2.0 aceita por `POST /api/mcp` (documentação OpenAPI; o servidor confere em `protocol.ts`). */
export const mcpJsonRpcRequestSchema = z
    .object({
        jsonrpc: z.literal("2.0"),
        id: z.union([z.string(), z.number()]).optional().describe("Ausente = notificação (sem resposta)"),
        method: z.string().describe("initialize, ping, notifications/*, tools/list ou tools/call"),
        params: z.record(z.string(), z.unknown()).optional().describe("Em tools/call: { name, arguments }"),
    })
    .meta({ example: { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "clientes_listar", arguments: { empresa: "acme", busca: "transportes" } } } })

/** Resposta JSON-RPC 2.0 de `POST /api/mcp`. */
export const mcpJsonRpcResponseSchema = z.object({
    jsonrpc: z.literal("2.0"),
    id: z.union([z.string(), z.number(), z.null()]),
    result: z.unknown().optional(),
    error: z.object({ code: z.number(), message: z.string() }).optional(),
})
