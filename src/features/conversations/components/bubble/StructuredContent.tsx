"use client"

import { ExternalLink, FileSpreadsheet, List, MapPin, MessageCircle, ShoppingCart, UserRound } from "lucide-react"
import { mapsUrl } from "@/lib/geo/maps-link"
import { formatPhone } from "@/features/clients/utils/phone"
import type { MessageDto } from "../../types"

/**
 * Cartões dos tipos estruturados (EVO-07-R03/EVO-09): localização, contatos, lista, botão com
 * link, pedido de localização, carrinho do catálogo e resposta de formulário (Flow).
 */

export function LocationCard({ message }: { message: MessageDto }) {
    const location = message.conteudo.localizacao
    if (!location) return null
    const href = location.url ?? mapsUrl(location.latitude, location.longitude)
    return (
        <a href={href} target="_blank" rel="noreferrer" className="block w-72 max-w-full overflow-hidden rounded-md bg-black/5 hover:bg-black/10" aria-label="Abrir localização no mapa">
            <div className="flex h-24 items-center justify-center bg-[linear-gradient(135deg,#dfe9d8_25%,#e8efe2_25%,#e8efe2_50%,#dfe9d8_50%,#dfe9d8_75%,#e8efe2_75%)] bg-[length:24px_24px]">
                <MapPin className="h-9 w-9 fill-red-500 text-red-700 drop-shadow" aria-hidden />
            </div>
            <div className="space-y-0.5 px-2.5 py-2">
                <p className="text-sm font-medium text-wa-text">{location.name ?? "Localização"}</p>
                {location.address && <p className="text-xs text-wa-muted">{location.address}</p>}
                <p className="flex items-center gap-1 text-xs text-wa-link">
                    <ExternalLink className="h-3 w-3" aria-hidden /> Abrir no mapa
                </p>
            </div>
        </a>
    )
}

export function ContactsCard({ message }: { message: MessageDto }) {
    const contacts = message.conteudo.contatos ?? []
    if (contacts.length === 0) return null
    return (
        <ul className="w-72 max-w-full divide-y divide-wa-border overflow-hidden rounded-md bg-black/5" aria-label="Contatos compartilhados">
            {contacts.map((contact, index) => {
                const phone = contact.telefones.find((item) => item.phone || item.waId)
                const digits = (phone?.waId ?? phone?.phone ?? "").replace(/\D/g, "")
                return (
                    <li key={`${contact.nome}-${index}`} className="flex items-center gap-2.5 px-2.5 py-2">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-wa-icon/30 text-white">
                            <UserRound className="h-6 w-6" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-wa-text">{contact.nome}</p>
                            {digits && <p className="truncate text-xs text-wa-muted">{formatPhone(digits)}</p>}
                            {(contact.empresa || contact.cargo) && <p className="truncate text-xs text-wa-muted">{[contact.cargo, contact.empresa].filter(Boolean).join(" · ")}</p>}
                        </div>
                        {digits && (
                            <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" className="shrink-0 text-wa-link" aria-label={`Conversar com ${contact.nome} no WhatsApp`}>
                                <MessageCircle className="h-4 w-4" aria-hidden />
                            </a>
                        )}
                    </li>
                )
            })}
        </ul>
    )
}

/** Rodapé das interativas: botão de lista, link e pedido de localização (só exibição). */
export function InteractiveFooter({ message }: { message: MessageDto }) {
    const content = message.conteudo
    const item = (icon: React.ReactNode, label: string) => (
        <div className="mt-1.5 flex items-center justify-center gap-1.5 border-t border-wa-border pt-1.5 text-[13px] font-medium text-wa-read">
            {icon}
            {label}
        </div>
    )
    if (message.tipo === "interactive_list" && content.lista) {
        const total = content.lista.sections.reduce((sum, section) => sum + section.rows.length, 0)
        return (
            <>
                {item(<List className="h-4 w-4" aria-hidden />, content.lista.buttonText)}
                <p className="mt-0.5 text-center text-[11px] text-wa-muted">{total} opções em {content.lista.sections.length} seção(ões)</p>
            </>
        )
    }
    if (message.tipo === "interactive_cta_url" && content.link) {
        return (
            <a href={content.link.url} target="_blank" rel="noreferrer">
                {item(<ExternalLink className="h-4 w-4" aria-hidden />, content.link.buttonText)}
            </a>
        )
    }
    if (message.tipo === "location_request") return item(<MapPin className="h-4 w-4" aria-hidden />, "Enviar localização")
    return null
}

const brl = (value: number, currency: string) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency || "BRL" }).format(value)

export function OrderCard({ message }: { message: MessageDto }) {
    const order = message.conteudo.pedido
    if (!order) return null
    const total = order.itens.reduce((sum, item) => sum + item.itemPrice * item.quantity, 0)
    return (
        <div className="w-72 max-w-full rounded-md bg-black/5 p-2.5">
            <p className="flex items-center gap-1.5 text-sm font-medium text-wa-text">
                <ShoppingCart className="h-4 w-4" aria-hidden /> Pedido do catálogo
            </p>
            <ul className="mt-1.5 space-y-0.5 text-xs text-wa-muted">
                {order.itens.map((item) => (
                    <li key={item.productRetailerId} className="flex justify-between gap-2">
                        <span className="truncate">
                            {item.quantity}× {item.productRetailerId}
                        </span>
                        <span className="tabular-nums">{brl(item.itemPrice * item.quantity, item.currency)}</span>
                    </li>
                ))}
            </ul>
            {order.itens[0] && <p className="mt-1.5 text-right text-xs font-semibold text-wa-text">Total {brl(total, order.itens[0].currency)}</p>}
        </div>
    )
}

export function FlowReplyCard({ message }: { message: MessageDto }) {
    const flow = message.conteudo.flow
    if (!flow) return null
    let fields: Array<[string, string]> = []
    try {
        const parsed = JSON.parse(flow.responseJson) as Record<string, unknown>
        fields = Object.entries(parsed)
            .filter(([key]) => key !== "flow_token")
            .map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)])
    } catch {
        fields = []
    }
    return (
        <div className="w-72 max-w-full rounded-md bg-black/5 p-2.5">
            <p className="flex items-center gap-1.5 text-sm font-medium text-wa-text">
                <FileSpreadsheet className="h-4 w-4" aria-hidden /> {flow.flowName ?? "Formulário respondido"}
            </p>
            <dl className="mt-1.5 space-y-0.5 text-xs">
                {fields.map(([key, value]) => (
                    <div key={key} className="flex gap-1.5">
                        <dt className="shrink-0 text-wa-muted">{key}:</dt>
                        <dd className="min-w-0 break-words text-wa-text">{value}</dd>
                    </div>
                ))}
            </dl>
        </div>
    )
}
