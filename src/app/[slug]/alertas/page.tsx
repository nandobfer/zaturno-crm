import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { AlertsView } from "@/features/alerts/components/AlertsView"

export const metadata: Metadata = { title: PAGE_TITLES.alerts }

export default function AlertasPage() {
    return <AlertsView />
}
