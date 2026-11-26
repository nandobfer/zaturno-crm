"use client"

import { motion, useReducedMotion } from "framer-motion"
import { BadgeCheck, Smartphone } from "lucide-react"
import { cn } from "@/lib/utils"
import { guideTarget } from "@/features/guides/catalog/targets"
import type { WhatsAppChannelTab } from "../../tabs"

const CHANNELS: ReadonlyArray<{ id: WhatsAppChannelTab; label: string; icon: typeof BadgeCheck }> = [
    { id: "meta", label: "Meta API", icon: BadgeCheck },
    { id: "web", label: "WhatsApp Web", icon: Smartphone },
]

/**
 * Abas de canal do WhatsApp (ZC-47, R1): "Meta API" (Números da empresa, Templates e Custos — destacada em qualquer uma
 * delas) e "WhatsApp Web" (instâncias pela Evolution). O destaque desliza entre as abas (Framer Motion).
 */
export function WhatsAppChannelTabs({ value, onChange }: { value: WhatsAppChannelTab; onChange: (tab: WhatsAppChannelTab) => void }) {
    const reduceMotion = useReducedMotion()
    return (
        <div role="tablist" aria-label="Canal do WhatsApp" className="flex w-full gap-1 border-b" {...guideTarget("whatsapp.canais")}>
            {CHANNELS.map(({ id, label, icon: Icon }) => {
                const selected = id === value
                return (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        data-channel={id}
                        onClick={() => !selected && onChange(id)}
                        className={cn(
                            "relative inline-flex items-center gap-1.5 px-3 pb-2 pt-1 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                            selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                        )}
                    >
                        <Icon className={cn("h-4 w-4", selected && "text-primary")} aria-hidden /> {label}
                        {selected && (
                            <motion.span
                                layoutId={reduceMotion ? undefined : "whatsapp-channel-indicator"}
                                className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-primary"
                                transition={{ duration: 0.2, ease: "easeOut" }}
                            />
                        )}
                    </button>
                )
            })}
        </div>
    )
}
