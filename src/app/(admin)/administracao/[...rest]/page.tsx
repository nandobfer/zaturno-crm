import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { ShellNotFound } from "@/features/layout/components/ShellNotFound"

export const metadata: Metadata = { title: PAGE_TITLES.notFound }

/** Endereço desconhecido dentro da administração: aviso dentro do shell, com o menu. */
export default function AdminUnknownPage() {
    return <ShellNotFound homeHref="/administracao/empresas" />
}
