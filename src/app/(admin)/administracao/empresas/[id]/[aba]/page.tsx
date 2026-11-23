import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { CompanyDetailPage } from "@/features/companies/components/CompanyDetailPage"

export const metadata: Metadata = { title: "Empresa" }

/** Uma aba do cadastro da empresa na administração (`/administracao/empresas/{id}/filiais`, ZC-27). */
export default async function EmpresaAbaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    // Empresa nova não tem abas.
    if (id === "nova") notFound()
    return <CompanyDetailPage id={id} />
}
