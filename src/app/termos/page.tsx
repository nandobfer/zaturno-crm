import type { Metadata } from "next"
import { PublicLegalPage } from "@/features/legal/components/PublicLegalPage"
import { getCurrentLegal } from "@/features/legal/services/legal-service"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Termos de uso" }

/** Termos de uso (página pública, ZC-9): a versão vigente publicada na integração Termos e privacidade. */
export default async function TermosPage() {
    return <PublicLegalPage title="Termos de uso" legal={await getCurrentLegal()} pick="termosDeUso" />
}
