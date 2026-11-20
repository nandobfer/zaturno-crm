import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { StudentLessonPage } from "@/features/learning/components/student/StudentLessonPage"

/** Título genérico enquanto a aula carrega; depois a aba mostra o título da aula (`useDocumentTitle`). */
export const metadata: Metadata = { title: "Aula" }

export default async function AprenderAulaPage({ params }: { params: Promise<{ cursoSlug: string; aulaId: string }> }) {
    const { cursoSlug, aulaId } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <StudentLessonPage slug={cursoSlug} aulaId={aulaId} />
        </Suspense>
    )
}
