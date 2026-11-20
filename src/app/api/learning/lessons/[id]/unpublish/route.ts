import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { unpublishLesson } from "@/features/learning/services/lesson-service"

export const POST = learningRoute<{ id: string }>(async ({ params, auth }) => ok(await unpublishLesson(params.id, auth)))
