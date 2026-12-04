import { Types } from "mongoose"
import { generateAi } from "@/lib/ai/generate"
import { loggerFor } from "@/lib/logger"
import { AssistantSession } from "@/lib/db/models/Assistant"
import type { AssistantFeatureSettings } from "@/features/ai/schemas"
import { ASSISTANT_TITLE_USAGE } from "../constants"
import { fallbackSessionTitle } from "../friendly"
import { parseTitleOutput } from "../history"
import { publishSessionUpdated } from "./sessions"

/**
 * Subagente de título e resumo (cópia do `titler.ts` do Agente Opex): roda depois de cada turno com o modelo de
 * título (ou o principal). Título manual fica; o resumo continua sendo atualizado. Falha no primeiro turno →
 * "Conversa de dd/MM". `companyId` é a empresa do turno (`identity.companyId`, a da tela de onde a mensagem saiu), não
 * a da criação da conversa: o título usa o mesmo usuário final e o mesmo consumo da resposta (ZC-84).
 */
export async function refreshSessionTitle(sessionId: string, userId: string, companyId: string | null, settings: AssistantFeatureSettings, turn: { userText: string; assistantText: string }): Promise<void> {
    const session = await AssistantSession.findById(new Types.ObjectId(sessionId)).select({ title: 1, titleSource: 1, summary: 1, createdAt: 1 }).lean()
    if (!session) return
    const provider = settings.title.provider ?? settings.provider
    const model = settings.title.provider ? settings.title.model : settings.model
    let parsed: { title: string; summary: string } | null = null
    if (provider && model) {
        const prompt = [`Resumo anterior: ${session.summary || "(nenhum)"}`, `Pessoa: ${turn.userText.slice(0, 2000)}`, `Assistente: ${turn.assistantText.slice(0, 4000)}`].join("\n\n")
        const result = await generateAi({ provider, model, variant: settings.title.provider ? settings.title.variant : settings.variant, instructions: settings.titleInstructions, prompt, timeoutMs: 20_000, usage: { feature: ASSISTANT_TITLE_USAGE, ...(companyId ? { companyId } : {}) } })
        if (result.ok) parsed = parseTitleOutput(result.text)
        else loggerFor({ module: "assistant", userId }).info({ sessionId }, "[assistant] título automático indisponível")
    }
    const set: Record<string, unknown> = {}
    if (parsed?.summary) set.summary = parsed.summary
    if (session.titleSource !== "manual") {
        if (parsed?.title) set.title = parsed.title
        else if (!session.title) set.title = fallbackSessionTitle(new Date(session.createdAt))
    }
    if (Object.keys(set).length === 0) return
    await AssistantSession.updateOne({ _id: session._id }, { $set: set })
    await publishSessionUpdated(userId, sessionId)
}
