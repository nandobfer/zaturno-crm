import { Fragment, type ReactNode } from "react"
import { parseWhatsAppText, type WaBlock, type WaInline } from "@/features/whatsapp/utils/whatsapp-markdown"

interface WhatsAppFormattedTextProps {
    text: string
    /** `examples[n - 1]` substitui `{{n}}` quando `showExamples`. */
    examples?: readonly (string | null | undefined)[]
    showExamples?: boolean
}

const VARIABLE = /(\{\{\s*\d+\s*\}\})/g

function renderText(text: string, props: WhatsAppFormattedTextProps, key: string): ReactNode {
    return text.split(VARIABLE).map((part, index) => {
        const match = /^\{\{\s*(\d+)\s*\}\}$/.exec(part)
        if (!match) return part ? <Fragment key={`${key}-${index}`}>{part}</Fragment> : null
        const example = props.examples?.[Number(match[1]) - 1]?.trim()
        if (props.showExamples && example) return <Fragment key={`${key}-${index}`}>{example}</Fragment>
        return (
            <span key={`${key}-${index}`} data-variable className="rounded bg-information px-1 font-mono text-[12px] text-information">
                {part.replace(/\s/g, "")}
            </span>
        )
    })
}

function renderInline(nodes: WaInline[], props: WhatsAppFormattedTextProps, key: string): ReactNode {
    return nodes.map((node, index) => {
        const k = `${key}.${index}`
        switch (node.type) {
            case "text":
                return <Fragment key={k}>{renderText(node.text, props, k)}</Fragment>
            case "bold":
                return <strong key={k}>{renderInline(node.children, props, k)}</strong>
            case "italic":
                return <em key={k}>{renderInline(node.children, props, k)}</em>
            case "strike":
                return <s key={k}>{renderInline(node.children, props, k)}</s>
            case "code":
                return (
                    <code key={k} className="rounded bg-black/5 px-1 font-mono text-[12px]">
                        {renderText(node.text, props, k)}
                    </code>
                )
            case "mono":
                return (
                    <span key={k} className="font-mono text-[12px]">
                        {renderText(node.text, props, k)}
                    </span>
                )
        }
    })
}

function renderLines(lines: WaInline[][], props: WhatsAppFormattedTextProps, key: string): ReactNode {
    return lines.map((line, index) => (
        <Fragment key={`${key}-${index}`}>
            {index > 0 && <br />}
            {renderInline(line, props, `${key}-${index}`)}
        </Fragment>
    ))
}

function renderBlock(block: WaBlock, props: WhatsAppFormattedTextProps, key: string): ReactNode {
    switch (block.type) {
        case "paragraph":
            return <p key={key}>{renderLines(block.lines, props, key)}</p>
        case "quote":
            return (
                <blockquote key={key} className="border-l-4 border-wa-muted/40 pl-2 text-wa-muted">
                    {renderLines(block.lines, props, key)}
                </blockquote>
            )
        case "bullets":
            return (
                <ul key={key} className="list-disc pl-5">
                    {block.items.map((item, index) => (
                        <li key={index}>{renderInline(item, props, `${key}-${index}`)}</li>
                    ))}
                </ul>
            )
        case "numbered":
            return (
                <ol key={key} start={block.start} className="list-decimal pl-5">
                    {block.items.map((item, index) => (
                        <li key={index}>{renderInline(item, props, `${key}-${index}`)}</li>
                    ))}
                </ol>
            )
        case "mono":
            return (
                <pre key={key} className="whitespace-pre-wrap font-mono text-[12px]">
                    {renderText(block.text, props, key)}
                </pre>
            )
    }
}

/** Texto com a formatação do WhatsApp aplicada (negrito, itálico, tachado, código, listas, citação). */
export function WhatsAppFormattedText(props: WhatsAppFormattedTextProps) {
    return <>{parseWhatsAppText(props.text).map((block, index) => renderBlock(block, props, `b${index}`))}</>
}
