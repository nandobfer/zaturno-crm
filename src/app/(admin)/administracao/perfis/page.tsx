import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { RoleList } from "@/features/roles/components/RoleList"

export const metadata: Metadata = { title: PAGE_TITLES.roles }

export default function PerfisPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <RoleList />
        </Suspense>
    )
}
