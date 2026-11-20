import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CoursePage } from "@/features/learning/components/CoursePage"

/** Título genérico enquanto o curso carrega; depois a aba mostra o título do curso (`useDocumentTitle`). */
export const metadata: Metadata = { title: "Curso" }

export default async function CursoPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <CoursePage slug={slug} />
        </Suspense>
    )
}
