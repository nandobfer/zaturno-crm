import type { Metadata } from "next"
import { Suspense } from "react"
import { Skeleton } from "@/components/zaturno/skeleton"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { StudentCoursesPage } from "@/features/learning/components/student/StudentCoursesPage"

export const metadata: Metadata = { title: PAGE_TITLES.learningCourses }

export default function AprenderCursosPage() {
    return (
        <Suspense fallback={<Skeleton shape="rect" height="24rem" />}>
            <StudentCoursesPage />
        </Suspense>
    )
}
