import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { MyPlanView } from "@/features/company-plan/components/MyPlanView"

export const metadata: Metadata = { title: PAGE_TITLES.myPlan }

export default function MeuPlanoPage() {
    return <MyPlanView />
}
