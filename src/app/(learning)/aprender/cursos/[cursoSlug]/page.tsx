import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { StudentCoursePage } from "@/features/learning/components/student/StudentCoursePage"

/** Título genérico enquanto o curso carrega; depois a aba mostra o título do curso (`useDocumentTitle`). */
export const metadata: Metadata = { title: "Curso" }

export default async function AprenderCursoPage({ params }: { params: Promise<{ cursoSlug: string }> }) {
    const { cursoSlug } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <StudentCoursePage slug={cursoSlug} />
        </Suspense>
    )
}
