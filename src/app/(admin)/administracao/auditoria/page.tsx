import type { Metadata } from "next"
import { PAGE_TITLES } from "@/features/layout/page-titles"
import { AuditLogList } from "@/features/audit/components/AuditLogList"

export const metadata: Metadata = { title: PAGE_TITLES.audit }

export default function AuditoriaPage() {
    return <AuditLogList />
}
