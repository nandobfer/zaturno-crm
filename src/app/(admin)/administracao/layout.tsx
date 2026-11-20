import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { getAuthEntry } from "@/lib/auth/server"
import { AdminShell } from "@/features/layout/components/AdminShell"
import { AccessNotGranted } from "@/features/auth/components/AccessNotGranted"

/** Administração GLOBAL (fora do `/[slug]`): empresas, usuários, perfis, integrações e auditoria. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
    const entry = await getAuthEntry()
    if (entry.status === "signed-out") redirect("/sign-in")
    if (entry.status === "no-profile") return <AccessNotGranted />
    return <AdminShell>{children}</AdminShell>
}
