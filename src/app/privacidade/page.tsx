import type { Metadata } from "next"
import { PublicLegalPage } from "@/features/legal/components/PublicLegalPage"
import { getCurrentLegal } from "@/features/legal/services/legal-service"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Política de privacidade" }

/** Política de privacidade (página pública, ZC-9): a versão vigente publicada na integração Termos e privacidade. */
export default async function PrivacidadePage() {
    return <PublicLegalPage title="Política de privacidade" legal={await getCurrentLegal()} pick="politicaPrivacidade" />
}
