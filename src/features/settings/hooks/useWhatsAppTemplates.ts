/** Chaves do cache dos templates do WhatsApp (as listas das etapas ficam sob o mesmo prefixo). */
export const whatsAppTemplateKeys = {
    all: (slug: string) => ["settings", slug, "whatsapp", "templates"] as const,
}
