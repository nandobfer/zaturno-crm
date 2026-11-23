import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CoursePage } from "@/features/learning/components/CoursePage"

export const metadata: Metadata = { title: "Curso" }

/** Uma aba do curso (`/administracao/cursos/{endereco}/aulas`, ZC-27); aba desconhecida cai em Dados. */
export default async function CursoAbaPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <CoursePage slug={slug} />
        </Suspense>
    )
}
