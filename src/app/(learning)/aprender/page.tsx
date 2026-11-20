import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { StudentHomePage } from "@/features/learning/components/student/StudentHomePage"

export const metadata: Metadata = { title: PAGE_TITLES.learning }

export default function AprenderPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <StudentHomePage />
        </Suspense>
    )
}
