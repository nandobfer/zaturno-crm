import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { lessonViewers } from "@/features/learning/services/lesson-service"

/** GET — quantas pessoas já têm progresso na aula (confirma a troca do vídeo). */
export const GET = learningRoute<{ id: string }>(async ({ params }) => ok(await lessonViewers(params.id)))
