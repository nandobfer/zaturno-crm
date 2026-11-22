import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanyDataPage } from "@/features/companies/components/CompanyDataPage"

export const metadata: Metadata = { title: PAGE_TITLES.companyData }

export default function EmpresaPage() {
    return <CompanyDataPage />
}
