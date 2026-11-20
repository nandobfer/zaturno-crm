import { Camera, FileText, Headphones, ListChecks, MapPin, Mic, ShoppingCart, SmilePlus, Sticker, UserRound, Video } from "lucide-react"

const CLASS = "h-3.5 w-3.5 shrink-0"

/** Ícone antes da prévia da última mensagem na lista (padrão do WhatsApp). */
export function PreviewIcon({ kind }: { kind: string | null }) {
    switch (kind) {
        case "media:image":
            return <Camera className={CLASS} aria-hidden />
        case "media:video":
            return <Video className={CLASS} aria-hidden />
        case "media:voice":
            return <Mic className={CLASS} aria-hidden />
        case "media:audio":
            return <Headphones className={CLASS} aria-hidden />
        case "media:document":
        case "media:other":
            return <FileText className={CLASS} aria-hidden />
        case "sticker":
            return <Sticker className={CLASS} aria-hidden />
        case "location":
        case "location_request":
            return <MapPin className={CLASS} aria-hidden />
        case "contacts":
            return <UserRound className={CLASS} aria-hidden />
        case "interactive_buttons":
        case "interactive_list":
        case "interactive_cta_url":
            return <ListChecks className={CLASS} aria-hidden />
        case "order":
            return <ShoppingCart className={CLASS} aria-hidden />
        case "reaction":
            return <SmilePlus className={CLASS} aria-hidden />
        default:
            return null
    }
}
