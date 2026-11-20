"use client"

import type { ReactNode } from "react"
import { AppShell } from "./AppShell"
import { ADMIN_NAV } from "../navigation"

/** "Zaturno › Administração › {página}" no topo das telas da administração (#188). */
const ADMIN_TRAIL_ROOT = { label: "Administração", href: "/administracao" }

export function AdminShell({ children }: { children: ReactNode }) {
    return (
        <AppShell area="admin" sections={ADMIN_NAV} basePath="" navLabel="Menu da administração" homeHref="/" trailRoot={ADMIN_TRAIL_ROOT}>
            {children}
        </AppShell>
    )
}
