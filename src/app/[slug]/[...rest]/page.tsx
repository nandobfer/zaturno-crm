import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { ShellNotFound } from "@/features/layout/components/ShellNotFound"

export const metadata: Metadata = { title: PAGE_TITLES.notFound }

/** Endereço desconhecido numa empresa válida (o layout já resolveu slug e acesso). */
export default async function CompanyUnknownPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params
    return <ShellNotFound homeHref={`/${slug}`} />
}
