import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanyUserList } from "@/features/company-users/components/CompanyUserList"

export const metadata: Metadata = { title: PAGE_TITLES.companyUsers }

export default function UsuariosPage() {
    return <CompanyUserList />
}
