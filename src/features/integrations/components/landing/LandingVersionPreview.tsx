import { Lozenge } from "@/components/zaturno/lozenge"
import { LANDING_AGENT_IDS, LANDING_AGENT_LABELS, agentPagePath } from "@/features/landing/agents"
import { AGENTS_HIGHLIGHT_LABELS } from "@/features/landing/agents-highlight-schema"
import { LANDING_SECTION_LABELS } from "@/features/landing/constants"
import { agentsHighlightSummary } from "@/features/landing/utils/agents-highlight"
import type { LandingContent } from "@/features/landing/schemas"

function Block({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-050 border-t border-default pt-150 first:border-t-0 first:pt-0">
            <h3 className="text-body font-medium text-default">{title}</h3>
            <div className="flex flex-col gap-050 text-body text-subtle">{children}</div>
        </section>
    )
}

/** Leitura de uma versão: seções na ordem (visíveis ou escondidas), a rede do início e os textos de cada parte. */
export function LandingVersionPreview({ content }: { content: LandingContent }) {
    return (
        <div className="flex flex-col gap-150" data-testid="landing-version-preview">
            <Block title="Seções">
                <ol className="flex flex-col gap-050">
                    {content.secoes.map((section, index) => (
                        <li key={section.id} className="flex items-center gap-100">
                            {index + 1}. {LANDING_SECTION_LABELS[section.id]}
                            <Lozenge appearance={section.visivel ? "success" : undefined}>{section.visivel ? "Visível" : "Escondida"}</Lozenge>
                        </li>
                    ))}
                </ol>
                <p>Rede de partículas no início: {content.particulas.redeNoInicio ? "ligada" : "desligada"}</p>
                <p>Menu das páginas dos agentes: {content.agentes.menu.rotulo}</p>
                <p>Destaque do topo: {agentsHighlightSummary(content.destaqueAgentes, AGENTS_HIGHLIGHT_LABELS)}</p>
            </Block>
            <Block title="Início">
                <p>{content.inicio.chamada}</p>
                <p className="text-default">
                    {content.inicio.titulo} <span className="text-brand">{content.inicio.destaque}</span>
                </p>
                <p>{content.inicio.subtitulo}</p>
                {content.inicio.destaques.length > 0 && <p>Destaques: {content.inicio.destaques.map((item) => item.texto).join(" · ")}</p>}
            </Block>
            <Block title={`Recursos (menu: ${content.recursos.rotuloMenu})`}>
                <p className="text-default">{content.recursos.titulo}</p>
                <p>{content.recursos.descricao}</p>
                <ul className="list-disc pl-300">
                    {content.recursos.itens.map((item) => (
                        <li key={item.id}>
                            <span className="text-default">{item.titulo}</span>: {item.texto}
                        </li>
                    ))}
                </ul>
            </Block>
            <Block title={`Como funciona (menu: ${content.passos.rotuloMenu})`}>
                <p className="text-default">{content.passos.titulo}</p>
                <ol className="list-decimal pl-300">
                    {content.passos.itens.map((item) => (
                        <li key={item.id}>
                            <span className="text-default">{item.titulo}</span>: {item.texto}
                        </li>
                    ))}
                </ol>
            </Block>
            <Block title={`Planos (menu: ${content.planos.rotuloMenu})`}>
                <p className="text-default">{content.planos.titulo}</p>
                <p>{content.planos.descricao}</p>
                <p>Selo: {content.planos.rotuloDestaque}</p>
            </Block>
            <Block title="Convite final">
                <p className="text-default">{content.convite.titulo}</p>
                <p>{content.convite.texto}</p>
            </Block>
            {LANDING_AGENT_IDS.map((agent) => {
                const page = content.agentes[agent]
                return (
                    <Block key={agent} title={`${LANDING_AGENT_LABELS[agent]} (${agentPagePath(agent)}; menu: ${page.rotuloMenu})`}>
                        <p className="text-default">
                            {page.inicio.titulo} <span className="text-brand">{page.inicio.destaque}</span>
                        </p>
                        <p>{page.inicio.subtitulo}</p>
                        <p>Demonstração: {page.demonstracao.titulo}</p>
                        <p>Como funciona: {page.passos.itens.map((item) => item.titulo).join(" · ")}</p>
                        <p>Recursos: {page.recursos.itens.map((item) => item.titulo).join(" · ")}</p>
                        <p>Convite: {page.convite.titulo}</p>
                        <p>
                            {page.seo.titulo} — {page.seo.descricao}
                        </p>
                    </Block>
                )
            })}
            <Block title="Rodapé, botões e buscadores">
                <p>{content.rodape.frase}</p>
                <p>
                    Botões: {content.botoes.testarAgora} · {content.botoes.entrar} · {content.botoes.acessarMeusCrms}
                </p>
                <p>
                    {content.seo.titulo} — {content.seo.descricao}
                </p>
            </Block>
        </div>
    )
}
