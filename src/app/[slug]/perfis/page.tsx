import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { CompanyRoleList } from "@/features/company-roles/components/CompanyRoleList"

export const metadata: Metadata = { title: PAGE_TITLES.companyRoles }

export default function PerfisDaEmpresaPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <CompanyRoleList />
        </Suspense>
    )
}
