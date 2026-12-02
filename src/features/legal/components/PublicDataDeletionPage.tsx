import { DeleteAccountSection } from "@/features/users/components/profile/DeleteAccountSection"
import { DATA_DELETION_CONTENT } from "../data-deletion"
import { PublicDocumentShell } from "./PublicDocumentShell"

/**
 * Página pública `/exclusao-de-dados` (ZC-80): instruções para excluir a conta e os dados, a URL informada à Meta no
 * requisito de Tech Provider. Reusa o bloco da aba Segurança do Meu perfil, em modo instruções.
 */
export function PublicDataDeletionPage() {
    return (
        <PublicDocumentShell title={DATA_DELETION_CONTENT.tituloPagina} subtitle="Instruções para pedir a exclusão da sua conta e dos seus dados do Zaturno CRM.">
            <DeleteAccountSection variant="publica" />
        </PublicDocumentShell>
    )
}
