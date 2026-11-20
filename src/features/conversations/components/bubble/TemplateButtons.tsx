import { Copy, ExternalLink, Phone, Reply } from "lucide-react"

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = { QUICK_REPLY: Reply, URL: ExternalLink, PHONE_NUMBER: Phone, COPY_CODE: Copy }

/** Botões do template enviado (só exibição: quem toca é o cliente, no WhatsApp). */
export function TemplateButtons({ buttons }: { buttons: Array<{ type: string; text: string; url?: string; phoneNumber?: string }> }) {
    return (
        <ul className="mt-1.5 grid gap-1 border-t border-wa-border pt-1.5" aria-label="Botões do template">
            {buttons.map((button, index) => {
                const Icon = ICONS[button.type] ?? Reply
                const label = (
                    <>
                        <Icon className="h-3.5 w-3.5" aria-hidden /> {button.text}
                    </>
                )
                return (
                    <li key={`${button.type}-${index}`} className="flex items-center justify-center gap-1 text-center text-[13px] font-medium text-wa-read">
                        {button.type === "URL" && button.url ? (
                            <a href={button.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                                {label}
                            </a>
                        ) : (
                            <span className="inline-flex items-center gap-1" title={button.phoneNumber}>
                                {label}
                            </span>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}
