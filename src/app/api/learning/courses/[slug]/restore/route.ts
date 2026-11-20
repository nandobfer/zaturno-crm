import { ok } from "@/lib/api/responses"
import { learningRoute } from "@/features/learning/services/route"
import { restoreCourse } from "@/features/learning/services/course-service"

export const POST = learningRoute<{ slug: string }>(async ({ params, auth }) => ok(await restoreCourse(params.slug, auth)))
