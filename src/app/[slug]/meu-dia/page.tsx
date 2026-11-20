import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { MyDayView } from "@/features/my-day/components/MyDayView"

export const metadata: Metadata = { title: PAGE_TITLES.myDay }

export default function MeuDiaPage() {
    return <MyDayView />
}
