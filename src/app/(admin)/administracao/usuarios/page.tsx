import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { UserList } from "@/features/users/components/UserList"

export const metadata: Metadata = { title: PAGE_TITLES.users }

export default function UsuariosPage() {
    return <UserList />
}
