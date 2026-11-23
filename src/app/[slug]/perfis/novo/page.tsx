import type { Metadata } from "next"
import { CompanyRoleFormPage } from "@/features/company-roles/components/CompanyRoleFormPage"

export const metadata: Metadata = { title: "Novo perfil da empresa" }

export default function NovoPerfilDaEmpresaPage() {
    return <CompanyRoleFormPage />
}
