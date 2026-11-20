"use client"

import type { RefObject } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { Bug } from "lucide-react"
import { Card } from "@/components/zaturno/card"
import type { IntegrationId } from "@/lib/integrations/catalog"
import { IntegrationDebugConsole } from "../IntegrationDebugConsole"

interface LogsPanelProps {
    id: IntegrationId
    visible: boolean
    debugHeight: number | null | undefined
    logsCardRef: RefObject<HTMLDivElement | null>
    maximized: boolean
    onMaximizedChange: (maximized: boolean) => void
}

/** Painel lateral de logs (modo debug), fixo na área visível e maximizável. */
export function LogsPanel({ id, visible, debugHeight, logsCardRef, maximized, onMaximizedChange }: LogsPanelProps) {
    return (
        <AnimatePresence>
            {visible && (
                <motion.aside
                    key="debug"
                    initial={{ opacity: 0, x: 32 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 32 }}
                    transition={{ type: "spring", stiffness: 260, damping: 28 }}
                    className="sticky top-0 min-w-0"
                    style={{ height: debugHeight ? Math.max(debugHeight, 360) : undefined }}
                    data-testid="integration-debug-panel"
                >
                    {/* O `aside` fica na grade como placeholder; maximizar redimensiona só a moldura do Card. */}
                    <div ref={logsCardRef} className="h-full min-h-[360px]">
                        <Card className="h-full">
                            <IntegrationDebugConsole
                                integrationId={id}
                                className="min-h-0 flex-1"
                                consoleClassName="min-h-0 flex-1"
                                maximized={maximized}
                                onMaximizedChange={onMaximizedChange}
                                title={
                                    <h2 className="flex items-center gap-2 text-heading-small">
                                        <Bug className="size-4 text-icon-warning" aria-hidden /> Logs
                                    </h2>
                                }
                            />
                        </Card>
                    </div>
                </motion.aside>
            )}
        </AnimatePresence>
    )
}
