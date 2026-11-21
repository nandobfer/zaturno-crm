import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanyHub } from "@/features/companies/components/hub/CompanyHub"

export const metadata: Metadata = { title: PAGE_TITLES.companies }

/** Cadastro de empresas (#12): o mesmo hub do início, com todas as empresas e o recorte administrativo. */
export default function EmpresasPage() {
    return <CompanyHub mode="admin" />
}
