import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { DomainError } from "@/lib/auth/company-route"
import { lessonContentSchema } from "@/features/learning/schemas/learning.schema"
import { publishLesson } from "@/features/learning/services/lesson-service"

/** POST — publica a aula. Com corpo (conteúdo da tela), salva antes; 422 com a lista do que falta. */
export const POST = learningRoute<{ id: string }>(async ({ req, params, auth }) => {
    const text = await req.text()
    let content
    if (text.trim()) {
        let raw: unknown
        try {
            raw = JSON.parse(text)
        } catch {
            throw new DomainError(400, "Corpo da requisição inválido", "INVALID_JSON")
        }
        const parsed = lessonContentSchema.safeParse(raw)
        if (!parsed.success) throw new DomainError(400, "Dados inválidos", "VALIDATION_ERROR", parsed.error.issues)
        content = parsed.data
    }
    return ok(await publishLesson(params.id, content, auth))
})
