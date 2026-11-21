"use client"

import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import { cn } from "@/lib/utils"

/** Tira a prop `node` (AST) que o react-markdown repassa e o DOM não aceita. */
function rest<P extends { node?: unknown }>(props: P): Omit<P, "node"> {
    const { node, ...others } = props
    void node
    return others
}

const components: Components = {
    h1: (props) => <h3 className="mb-100 mt-300 text-heading-small text-default first:mt-0" {...rest(props)} />,
    h2: (props) => <h4 className="mb-100 mt-300 text-heading-xsmall text-default first:mt-0" {...rest(props)} />,
    h3: (props) => <h5 className="mb-075 mt-200 text-heading-xxsmall text-default first:mt-0" {...rest(props)} />,
    h4: (props) => <h6 className="mb-075 mt-200 text-body-small font-semibold uppercase text-subtle first:mt-0" {...rest(props)} />,
    p: (props) => <p className="mb-100 last:mb-0" {...rest(props)} />,
    ul: (props) => <ul className="mb-100 list-disc space-y-050 pl-250 last:mb-0" {...rest(props)} />,
    ol: (props) => <ol className="mb-100 list-decimal space-y-050 pl-250 last:mb-0" {...rest(props)} />,
    li: (props) => <li {...rest(props)} />,
    a: (props) => <a className="text-brand underline underline-offset-2 hover:opacity-80" target="_blank" rel="noreferrer noopener" {...rest(props)} />,
    blockquote: (props) => <blockquote className="mb-100 border-l-2 border-brand pl-150 text-subtle" {...rest(props)} />,
    code: (props) => <code {...rest(props)} className={cn("rounded-050 bg-neutral px-050 font-code text-body-small", props.className)} />,
    pre: (props) => <pre className="mb-100 overflow-x-auto rounded-100 border border-default bg-neutral p-150 text-body-small [&>code]:bg-transparent [&>code]:p-0" {...rest(props)} />,
    table: (props) => (
        <div className="mb-100 overflow-x-auto">
            <table className="w-full border-collapse text-body-small" {...rest(props)} />
        </div>
    ),
    th: (props) => <th className="border border-default px-100 py-050 text-left font-semibold" {...rest(props)} />,
    td: (props) => <td className="border border-default px-100 py-050 align-top" {...rest(props)} />,
    hr: () => <hr className="my-150 border-default" />,
    // Imagens não entram nos textos legais: o texto alternativo fica no lugar.
    img: (props) => <span className="text-subtle">{typeof props.alt === "string" ? props.alt : ""}</span>,
}

/**
 * Markdown (GFM: tabelas, listas de tarefa, tachado) com os tokens do Design System (cópia do Ciliar, ZC-9). HTML cru é
 * ignorado (padrão do react-markdown) e links abrem em nova aba.
 */
export function Markdown({ children, className }: { children: string; className?: string }) {
    return (
        <div className={cn("break-words text-body text-default", className)}>
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
                {children}
            </ReactMarkdown>
        </div>
    )
}
