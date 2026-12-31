"use client"

/** Mensagem e link resultantes, com uma referência de exemplo. Só texto: nada abre o WhatsApp. */
export function WhatsAppButtonPreview({ mensagem, link }: { mensagem: string; link: string | null }) {
    return (
        <section className="space-y-2 rounded-lg border p-3 text-sm" aria-label="Prévia da mensagem">
            <h3 className="text-xs font-bold text-subtle">Prévia da mensagem</h3>
            <p className="wrap-anywhere whitespace-pre-wrap">{mensagem}</p>
            <p className="wrap-anywhere text-xs text-subtle">{link ?? "Escolha um número com telefone conhecido para ver o link."}</p>
            <p className="text-xs text-subtle">A referência permite identificar a campanha que trouxe o visitante. Se ele apagar ou alterar o código antes de enviar a mensagem, a origem poderá não ser identificada.</p>
        </section>
    )
}
