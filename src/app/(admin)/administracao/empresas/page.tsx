import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanyList } from "@/features/companies/components/CompanyList"

export const metadata: Metadata = { title: PAGE_TITLES.companies }

export default function EmpresasPage() {
    return <CompanyList />
}
