import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { CourseListPage } from "@/features/learning/components/CourseListPage"
import { PAGE_TITLES } from "@/features/layout/page-titles"

export const metadata: Metadata = { title: PAGE_TITLES.learningCourses }

export default function CursosPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <CourseListPage />
        </Suspense>
    )
}
