import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { archiveCourse } from "@/features/learning/services/course-service"

export const POST = learningRoute<{ slug: string }>(async ({ params, auth }) => ok(await archiveCourse(params.slug, auth)))
