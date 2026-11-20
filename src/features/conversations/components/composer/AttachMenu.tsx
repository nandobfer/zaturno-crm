"use client"

import { useRef, useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { Camera, CreditCard, FileCheck, FileText, Headphones, Images, LayoutGrid, ListChecks, MapPin, Package, Plus, ShoppingBag, Sticker, UserRound, Workflow } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { ACCEPT, type AttachKind } from "../../utils/attachments"

interface AttachMenuProps {
    disabled?: boolean
    onFiles: (files: File[], kind: AttachKind) => void
    onContact: () => void
    onLocation: () => void
    onInteractive: () => void
    /** Templates aprovados (só com permissão de enviar template). */
    onTemplate?: () => void
}

type Item = { key: string; label: string; icon: React.ComponentType<{ className?: string }>; tone: string; pending?: string }

const ITEMS: Item[] = [
    { key: "document", label: "Documento", icon: FileText, tone: "text-violet-500" },
    { key: "media", label: "Fotos e vídeos", icon: Images, tone: "text-blue-500" },
    { key: "camera", label: "Câmera", icon: Camera, tone: "text-pink-500" },
    { key: "audio", label: "Áudio", icon: Headphones, tone: "text-orange-500" },
    { key: "contact", label: "Contato", icon: UserRound, tone: "text-sky-600" },
    { key: "location", label: "Localização", icon: MapPin, tone: "text-emerald-600" },
    { key: "sticker", label: "Figurinha", icon: Sticker, tone: "text-teal-500" },
    { key: "interactive", label: "Mensagem interativa", icon: ListChecks, tone: "text-amber-500" },
]

const TEMPLATE_ITEM: Item = { key: "template", label: "Template", icon: FileCheck, tone: "text-primary" }

/** Tipos que dependem de configuração na WABA (Commerce Manager, Flow publicado, pagamentos). */
const IN_DEVELOPMENT: Item[] = [
    { key: "catalog", label: "Catálogo", icon: ShoppingBag, tone: "text-slate-400", pending: "Depende de um catálogo ligado à conta do WhatsApp (Commerce Manager)." },
    { key: "product", label: "Produto", icon: Package, tone: "text-slate-400", pending: "Depende de um catálogo ligado à conta do WhatsApp (Commerce Manager)." },
    { key: "carousel", label: "Carrossel", icon: LayoutGrid, tone: "text-slate-400", pending: "Carrossel de produtos e cartões em definição." },
    { key: "flow", label: "Formulário (Flow)", icon: Workflow, tone: "text-slate-400", pending: "Depende de um WhatsApp Flow publicado no WhatsApp Manager." },
    { key: "payment", label: "Cobrança Pix/boleto", icon: CreditCard, tone: "text-slate-400", pending: "Depende dos pagamentos habilitados na conta e de um provedor de Pix no CRM." },
]

type InputKind = AttachKind | "camera"

function HiddenFileInput({ kind, inputRef, onFiles }: { kind: InputKind; inputRef: React.RefObject<HTMLInputElement | null>; onFiles: AttachMenuProps["onFiles"] }) {
    return (
        <input
            ref={inputRef}
            type="file"
            className="hidden"
            multiple={kind === "media" || kind === "document"}
            accept={kind === "camera" ? "image/jpeg,image/png" : ACCEPT[kind]}
            {...(kind === "camera" ? { capture: "environment" as const } : {})}
            data-testid={`attach-input-${kind}`}
            onChange={(event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ""
                if (files.length) onFiles(files, kind === "camera" ? "media" : kind)
            }}
        />
    )
}

/** Menu "+" do compositor (WhatsApp Web): arquivos, contato, localização e interativas. */
export function AttachMenu({ disabled, onFiles, onContact, onLocation, onInteractive, onTemplate }: AttachMenuProps) {
    const reduceMotion = useReducedMotion()
    const [open, setOpen] = useState(false)
    const documentInput = useRef<HTMLInputElement>(null)
    const mediaInput = useRef<HTMLInputElement>(null)
    const cameraInput = useRef<HTMLInputElement>(null)
    const audioInput = useRef<HTMLInputElement>(null)
    const stickerInput = useRef<HTMLInputElement>(null)
    const choose = (key: string) => {
        setOpen(false)
        if (key === "contact") return onContact()
        if (key === "location") return onLocation()
        if (key === "interactive") return onInteractive()
        if (key === "template") return onTemplate?.()
        const input = key === "document" ? documentInput : key === "media" ? mediaInput : key === "camera" ? cameraInput : key === "audio" ? audioInput : stickerInput
        input.current?.click()
    }

    return (
        <>
            <HiddenFileInput kind="document" inputRef={documentInput} onFiles={onFiles} />
            <HiddenFileInput kind="media" inputRef={mediaInput} onFiles={onFiles} />
            <HiddenFileInput kind="camera" inputRef={cameraInput} onFiles={onFiles} />
            <HiddenFileInput kind="audio" inputRef={audioInput} onFiles={onFiles} />
            <HiddenFileInput kind="sticker" inputRef={stickerInput} onFiles={onFiles} />
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                    <button
                        type="button"
                        disabled={disabled}
                        aria-label="Anexar"
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-wa-icon transition-colors hover:bg-black/5 hover:text-wa-text disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <motion.span animate={{ rotate: open && !reduceMotion ? 45 : 0 }} transition={{ duration: 0.18 }} className="inline-flex">
                            <Plus className="h-6 w-6" aria-hidden />
                        </motion.span>
                    </button>
                </PopoverTrigger>
                <PopoverContent side="top" align="start" className="w-60 rounded-2xl p-1.5">
                    <AnimatePresence>
                        <motion.ul initial="hidden" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.025 } } }} className="grid gap-0.5" role="menu" aria-label="Anexar">
                            {[...ITEMS, ...(onTemplate ? [TEMPLATE_ITEM] : []), ...IN_DEVELOPMENT].map((item) => {
                                const Icon = item.icon
                                return (
                                    <motion.li key={item.key} variants={{ hidden: { opacity: 0, y: reduceMotion ? 0 : 6 }, visible: { opacity: 1, y: 0 } }} role="none" title={item.pending}>
                                        <button
                                            type="button"
                                            role="menuitem"
                                            disabled={Boolean(item.pending)}
                                            aria-disabled={Boolean(item.pending)}
                                            onClick={() => choose(item.key)}
                                            className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors", item.pending ? "cursor-not-allowed text-muted-foreground" : "hover:bg-muted")}
                                        >
                                            <Icon className={cn("h-5 w-5 shrink-0", item.tone)} aria-hidden />
                                            <span className="flex-1">{item.label}</span>
                                            {item.pending && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold">Em desenvolvimento</span>}
                                        </button>
                                    </motion.li>
                                )
                            })}
                        </motion.ul>
                    </AnimatePresence>
                </PopoverContent>
            </Popover>
        </>
    )
}
