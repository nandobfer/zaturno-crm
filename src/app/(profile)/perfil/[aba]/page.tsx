import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { ProfileView } from "@/features/users/components/profile/ProfileView"

export const metadata: Metadata = { title: PAGE_TITLES.profile }

/** Uma aba do perfil (`/perfil/seguranca`, ZC-27); aba que a pessoa não vê redireciona. */
export default function PerfilAbaPage() {
    return <ProfileView />
}
