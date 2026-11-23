import type { AuthContext } from "@/lib/auth/context"
import { availabilityOf, loadAiFeature } from "@/features/ai/server/settings"
import { normalizeAssistantAvatar } from "../avatar"
import type { AssistantStatusDto } from "../types"

/** Situação do assistente para a pessoa (FAB e chat). Sem provedor, modelo nem motivo técnico. */
export async function getAssistantStatus(auth: AuthContext): Promise<AssistantStatusDto> {
    const { settings } = await loadAiFeature("assistant")
    const availability = await availabilityOf("assistant", settings)
    return { available: settings.enabled && availability.available, enabled: settings.enabled, displayName: settings.displayName, fabColor: settings.fabColor, avatar: normalizeAssistantAvatar(settings.avatar), canConfigure: auth.can("integrations.ai.edit") }
}
