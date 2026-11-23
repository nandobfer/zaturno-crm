import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanyDataPage } from "@/features/companies/components/CompanyDataPage"

export const metadata: Metadata = { title: PAGE_TITLES.companyData }

/** Uma aba do cadastro da empresa (`/{empresa}/empresa/tema`, ZC-27). */
export default function EmpresaAbaPage() {
    return <CompanyDataPage />
}
