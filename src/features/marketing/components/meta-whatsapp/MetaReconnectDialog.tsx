"use client"

import type { MetaConnectionDto } from "../../conversions/destinations/meta-whatsapp/types"
import { useReconnectMeta } from "../../hooks/useMetaWhatsApp"
import { ReconnectDialog } from "../meta/ReconnectDialog"

export function MetaReconnectDialog({ connection, onClose }: { connection: MetaConnectionDto; onClose: () => void }) {
    return <ReconnectDialog connection={connection} reconnect={useReconnectMeta()} onClose={onClose} />
}
