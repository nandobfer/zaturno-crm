import type { WhatsAppWebConnection } from "@/features/whatsapp/evolution/constants"

/**
 * Etapas do assistente de criação e conexão de uma instância de WhatsApp Web (ZC-47). Módulo PURO.
 * Rótulo → Forma de conexão (QR code ou código de pareamento) → Conectar → Conectada.
 * Reconectar uma instância existente começa em "Forma de conexão".
 */
export const INSTANCE_WIZARD_STEPS = ["rotulo", "modo", "conectar", "conectada"] as const
export type InstanceWizardStep = (typeof INSTANCE_WIZARD_STEPS)[number]
export type ConnectMode = "qr" | "pairing"

export const INSTANCE_WIZARD_LABELS: Record<InstanceWizardStep, string> = {
    rotulo: "Rótulo",
    modo: "Forma de conexão",
    conectar: "Conectar",
    conectada: "Conectada",
}

export const INSTANCE_WIZARD_DESCRIPTIONS: Record<InstanceWizardStep, string> = {
    rotulo: "Dê um nome para a instância. Ele aparece nos seletores de número e no selo das conversas.",
    modo: "Escolha como conectar o celular: lendo um QR code ou digitando um código no WhatsApp.",
    conectar: "Abra o WhatsApp no celular, toque em Dispositivos conectados e conecte um dispositivo.",
    conectada: "Pronto! O celular está conectado e já recebe e envia mensagens pelo CRM.",
}

/** Etapa em que o assistente deve estar, dado o estado ao vivo da instância (a conexão pode chegar a qualquer momento). */
export function stepForState(current: InstanceWizardStep, state: WhatsAppWebConnection | null | undefined): InstanceWizardStep {
    if (state === "connected" && current !== "rotulo") return "conectada"
    return current
}

/** Maior etapa navegável pelo stepper: depois de criada, não se volta ao rótulo; conectada, só a última. */
export function maxReachableStep(step: InstanceWizardStep, created: boolean): number {
    if (step === "conectada") return INSTANCE_WIZARD_STEPS.indexOf("conectada")
    if (!created) return 0
    return INSTANCE_WIZARD_STEPS.indexOf(step)
}

/** Segundos restantes de um QR code (0 = expirado, aguardando o próximo). */
export function qrSecondsLeft(expiresAt: string, now: number): number {
    return Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000))
}
