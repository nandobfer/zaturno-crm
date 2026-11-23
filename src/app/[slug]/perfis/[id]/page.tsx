import type { Metadata } from "next"
import { CompanyRoleFormPage } from "@/features/company-roles/components/CompanyRoleFormPage"

/** Título genérico enquanto o registro carrega; depois a aba mostra o nome (`useDocumentTitle`). */
export const metadata: Metadata = { title: "Perfil da empresa" }

export default async function PerfilDaEmpresaPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return <CompanyRoleFormPage roleId={id} />
}
