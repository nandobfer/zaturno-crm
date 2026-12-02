import type { Metadata } from "next"
import { PublicDataDeletionPage } from "@/features/legal/components/PublicDataDeletionPage"

export const metadata: Metadata = {
    title: "Exclusão de conta e de dados",
    description: "Como pedir a exclusão da sua conta e dos seus dados do Zaturno CRM.",
    robots: { index: true, follow: true },
}

/** Instruções públicas de exclusão de conta e de dados (ZC-80, requisito de Tech Provider da Meta). */
export default function ExclusaoDeDadosPage() {
    return <PublicDataDeletionPage />
}
