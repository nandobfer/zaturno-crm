import type { Metadata } from "next"
import { RoleFormPage } from "@/features/roles/components/RoleFormPage"

export const metadata: Metadata = { title: "Perfil" }

/** Uma aba do formulário de perfil (`/administracao/perfis/novo/permissoes`, ZC-27). */
export default async function PerfilAbaPage({ params }: { params: Promise<Record<string, string>> }) {
    const { id } = await params
    return <RoleFormPage roleId={id} />
}
