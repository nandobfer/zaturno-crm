import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { archiveLesson } from "@/features/learning/services/lesson-service"

export const POST = learningRoute<{ id: string }>(async ({ params, auth }) => ok(await archiveLesson(params.id, auth)))
