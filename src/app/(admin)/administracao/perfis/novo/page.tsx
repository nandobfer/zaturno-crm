import type { Metadata } from "next"
import { RoleFormPage } from "@/features/roles/components/RoleFormPage"

/** Título genérico enquanto o registro carrega; depois a aba mostra o nome (`useDocumentTitle`). */
export const metadata: Metadata = { title: "Novo perfil" }

export default function NovoPerfilPage() {
    return <RoleFormPage />
}
