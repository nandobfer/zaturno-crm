import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { StudentNotFound } from "@/features/learning/components/student/StudentNotFound"

export const metadata: Metadata = { title: PAGE_TITLES.notFound }

/** Endereço desconhecido dentro do Aprender: aviso dentro da moldura, com o menu. */
export default function AprenderUnknownPage() {
    return <StudentNotFound />
}
