import type { Metadata } from "next"
import { RoleFormPage } from "@/features/roles/components/RoleFormPage"

/** Título genérico enquanto o registro carrega; depois a aba mostra o nome (`useDocumentTitle`). */
export const metadata: Metadata = { title: "Perfil" }

export default async function EditarPerfilPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return <RoleFormPage roleId={id} />
}
