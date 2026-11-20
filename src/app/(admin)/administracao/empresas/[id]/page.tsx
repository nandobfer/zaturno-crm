import type { Metadata } from "next"
import { CompanyDetailPage } from "@/features/companies/components/CompanyDetailPage"

/** Título genérico enquanto a empresa carrega; depois a aba mostra o nome (`useDocumentTitle`). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
    const { id } = await params
    return { title: id === "nova" ? "Nova empresa" : "Empresa" }
}

export default async function EmpresaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return <CompanyDetailPage id={id === "nova" ? null : id} />
}
