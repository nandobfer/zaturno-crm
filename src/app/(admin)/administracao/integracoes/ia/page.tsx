import { redirect } from "next/navigation"
import { integrationPath } from "@/lib/integrations/catalog"

/** Atalho `/administracao/integracoes/ia` → página da integração "Inteligência artificial". */
export default function IaRedirectPage() {
    redirect(integrationPath("ai"))
}
