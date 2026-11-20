import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { MyLearningPage } from "@/features/learning/components/student/MyLearningPage"

export const metadata: Metadata = { title: PAGE_TITLES.myLearning }

export default function AprenderMeuAprendizadoPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <MyLearningPage />
        </Suspense>
    )
}
