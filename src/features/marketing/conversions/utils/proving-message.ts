import type { Types } from "mongoose"

/** Mensagem que pode comprovar um resultado (ZC-100): recebida do cliente, nesta conversa, do anúncio até o fato. */
export const provingMessage = (companyId: Types.ObjectId, conversationId: Types.ObjectId, desde: Date, ate: Date) => ({ companyId, conversationId, direcao: "entrada" as const, enviadaEm: { $gte: desde, $lte: ate } })
