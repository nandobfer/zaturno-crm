"use client"

import type { MetaConnectionDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useMetaDiagnostics } from "../../hooks/useMetaWhatsApp"
import { DiagnosticsDialog } from "../meta/DiagnosticsDialog"

export function MetaDiagnosticsDialog({ connection, onClose }: { connection: MetaConnectionDto; onClose: () => void }) {
    return <DiagnosticsDialog nome={connection.nome} diagnostics={useMetaDiagnostics(connection.id)} onClose={onClose} />
}
