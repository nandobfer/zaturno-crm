import {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    HeadBucketCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    CreateMultipartUploadCommand,
    UploadPartCommand,
    CompleteMultipartUploadCommand,
    AbortMultipartUploadCommand,
    DeleteObjectCommand,
    DeleteObjectsCommand,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { getIntegration } from "@/lib/integrations/config"
import { integrationDebug } from "@/lib/integrations/debug"
import { recordStorageUsage } from "./usage"
import type { StorageOperation } from "./usage-events"

/**
 * Serviço de storage do core.
 *
 * Exceção autorizada à imutabilidade do core: endpoint, região, bucket,
 * credenciais e expiração da URL assinada vêm da integração "Storage S3" (banco → `.env` →
 * default), resolvidos por chamada. O `S3Client` é recriado quando a configuração muda.
 */

const dbg = integrationDebug("storage_s3")

/**
 * Quem vai usar a URL assinada: `browser` (upload direto, logos, abrir mídia) assina com o
 * **Endpoint público** quando configurado; `server` (outros containers) assina com o
 * Endpoint interno. A assinatura SigV4 inclui o host, então não dá para trocar o host depois.
 */
export type SignedUrlAudience = "browser" | "server"

let cached: { version: string; client: S3Client; publicClient: S3Client; publicPrefix: string } | null = null

/**
 * Endpoint público atrás de proxy com subcaminho (ex.: `https://host/dev/minio`, com o nginx
 * removendo `/dev/minio` antes do MinIO): assina só com a origem — o MinIO confere a assinatura
 * sobre o caminho que ELE recebe (`/bucket/chave`) — e o subcaminho entra depois, só na URL.
 */
function splitPublicEndpoint(endpoint: string): { origin: string; prefix: string } {
    const url = new URL(endpoint)
    return { origin: url.origin, prefix: url.pathname.replace(/\/+$/, "") }
}

function withPublicPrefix(signed: string, prefix: string): string {
    if (!prefix) return signed
    const url = new URL(signed)
    url.pathname = `${prefix}${url.pathname}`
    return url.toString()
}

const makeClient = (endpoint: string, region: string, accessKeyId: string, secretAccessKey: string) =>
    new S3Client({ region, endpoint, credentials: { accessKeyId, secretAccessKey }, forcePathStyle: true /* MinIO */ })

async function getStorage(audience: SignedUrlAudience = "server"): Promise<{ client: S3Client; bucket: string; expiresIn: number; prefix: string }> {
    const { values, version } = await getIntegration("storage_s3")
    if (!values.accessKey || !values.secretKey || !values.endpoint) {
        dbg.error("Storage S3 sem endpoint ou credenciais configurados")
        throw new Error("S3 Client not initialized")
    }
    if (cached?.version !== version) {
        const publicEndpoint = values.publicEndpoint?.trim() || values.endpoint
        dbg.step("Criando cliente S3", { endpoint: values.endpoint, publicEndpoint, region: values.region, bucket: values.bucket })
        const client = makeClient(values.endpoint, values.region, values.accessKey, values.secretKey)
        const { origin, prefix } = splitPublicEndpoint(publicEndpoint)
        cached = {
            version,
            client,
            // Assinar não acessa a rede: o cliente público só gera URLs com o host do navegador.
            publicClient: publicEndpoint === values.endpoint ? client : makeClient(origin, values.region, values.accessKey, values.secretKey),
            publicPrefix: publicEndpoint === values.endpoint ? "" : prefix,
        }
    }
    return {
        client: audience === "browser" ? cached.publicClient : cached.client,
        bucket: values.bucket,
        expiresIn: values.signedUrlExpiresSeconds,
        prefix: audience === "browser" ? cached.publicPrefix : "",
    }
}

/** Expiração (segundos) aplicada às URLs assinadas. */
export const getSignedUrlExpiresIn = async (): Promise<number> =>
    (await getIntegration("storage_s3")).values.signedUrlExpiresSeconds

/**
 * Executa uma operação medida: registra o consumo (aba Consumo da integração) com duração,
 * resultado e volume conhecido, e devolve o resultado ou relança o erro original.
 */
async function measured<T>(
    usage: { operation: StorageOperation; key: string; audience?: SignedUrlAudience; bytes?: number | null },
    run: () => Promise<T>,
    bytesOf?: (result: T) => number | null | undefined,
): Promise<T> {
    const startedAt = Date.now()
    try {
        const result = await run()
        recordStorageUsage({ ...usage, ok: true, bytes: usage.bytes ?? bytesOf?.(result) ?? null, durationMs: Date.now() - startedAt })
        return result
    } catch (error) {
        recordStorageUsage({ ...usage, ok: false, error, bytes: null, durationMs: Date.now() - startedAt })
        throw error
    }
}

/** Tamanho do corpo enviado, quando dá para saber sem lê-lo. */
function bodySize(body: Buffer | Uint8Array | Blob | string): number | null {
    if (typeof body === "string") return Buffer.byteLength(body)
    if (body instanceof Uint8Array) return body.byteLength
    if (typeof Blob !== "undefined" && body instanceof Blob) return body.size
    return null
}

export const uploadFile = async (key: string, body: Buffer | Uint8Array | Blob | string, mimeType?: string) =>
    measured({ operation: "upload", key, bytes: bodySize(body) }, async () => {
        const { client, bucket } = await getStorage()
        dbg.request("Upload de arquivo", { bucket, key, mimeType })
        try {
            const result = await client.send(
                new PutObjectCommand({
                    Bucket: bucket,
                    Key: key,
                    Body: body,
                    ContentType: mimeType,
                }),
            )
            dbg.success("Upload concluído", { key, etag: result.ETag })
            return result
        } catch (error) {
            dbg.error("Falha no upload", error, { key })
            throw error
        }
    })

/**
 * URL assinada de GET. `downloadName` força o download com esse nome (Content-Disposition).
 * `audience` padrão `browser`; use `server` quando quem baixa é outro serviço.
 */
export const getFileUrl = async (key: string, options: { downloadName?: string; audience?: SignedUrlAudience; expiresIn?: number } = {}) => {
    const audience = options.audience ?? "browser"
    return measured({ operation: "download_url", key, audience }, async () => {
        const storage = await getStorage(audience)
        const { client, bucket, prefix } = storage
        const expiresIn = options.expiresIn ?? storage.expiresIn
        dbg.step("Gerando URL assinada", { bucket, key, expiresIn, audience })
        const command = new GetObjectCommand({
            Bucket: bucket,
            Key: key,
            ...(options.downloadName ? { ResponseContentDisposition: `attachment; filename*=UTF-8''${encodeURIComponent(options.downloadName)}` } : {}),
        })
        return withPublicPrefix(await getSignedUrl(client, command, { expiresIn }), prefix)
    })
}

/**
 * URL assinada de UPLOAD (PUT direto do navegador ao bucket), para arquivos maiores que o limite de
 * corpo da Vercel. O bucket precisa aceitar CORS de PUT a partir do domínio do CRM. `audience`
 * padrão `browser`; use `server` quando quem grava é outro serviço.
 * `size`: tamanho declarado do arquivo, quando conhecido (vira o volume gravado na medição).
 * `signSize`: o tamanho entra na assinatura (`content-length` assinado, STD-038) e o storage recusa um envio
 * de outro tamanho. Só para quem envia exatamente o arquivo declarado (o navegador manda `file.size`).
 */
export const getUploadUrl = async (key: string, mimeType: string, expiresIn = 600, audience: SignedUrlAudience = "browser", size?: number | null, options: { signSize?: boolean } = {}) =>
    measured({ operation: "upload_url", key, audience, bytes: size ?? null }, async () => {
        const { client, bucket, prefix } = await getStorage(audience)
        const contentLength = options.signSize && size ? size : undefined
        dbg.step("Gerando URL assinada de upload", { bucket, key, mimeType, expiresIn, audience, contentLength })
        return withPublicPrefix(await getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mimeType, ContentLength: contentLength }), { expiresIn }), prefix)
    })

export const getFileStream = async (key: string) =>
    measured(
        { operation: "read", key },
        async () => {
            const { client, bucket } = await getStorage()
            dbg.request("Leitura de arquivo", { bucket, key })
            try {
                const response = await client.send(
                    new GetObjectCommand({
                        Bucket: bucket,
                        Key: key,
                    }),
                )
                dbg.response("Arquivo lido", { key, contentType: response.ContentType, contentLength: response.ContentLength })
                return response
            } catch (error) {
                dbg.error("Falha ao ler arquivo", error, { key })
                throw error
            }
        },
        (response) => response.ContentLength,
    ).then((response) => response.Body)

export interface StoredFile {
    body: ReadableStream<Uint8Array> | null
    contentType: string | undefined
    contentLength: number | undefined
    lastModified: Date | undefined
}

/** Arquivo do storage como stream web, com tipo e tamanho (repasse do conteúdo por uma rota do CRM). */
export const getFileObject = async (key: string): Promise<StoredFile> =>
    measured(
        { operation: "read", key },
        async () => {
            const { client, bucket } = await getStorage()
            const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }))
            const body = response.Body as { transformToWebStream?: () => ReadableStream<Uint8Array> } | undefined
            return { body: body?.transformToWebStream?.() ?? null, contentType: response.ContentType, contentLength: response.ContentLength, lastModified: response.LastModified }
        },
        (file) => file.contentLength,
    )

/** Conteúdo inteiro de um arquivo pequeno (imagem do modelo de proposta, PDF da proposta). */
export const getFileBuffer = async (key: string): Promise<Buffer> => {
    const { body } = await getFileObject(key)
    if (!body) throw new Error("Arquivo sem conteúdo no storage")
    return Buffer.from(await new Response(body).arrayBuffer())
}

/** Metadados do arquivo (sem o conteúdo). */
export const headFile = async (key: string): Promise<Omit<StoredFile, "body">> =>
    measured({ operation: "head", key }, async () => {
        const { client, bucket } = await getStorage()
        const response = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))
        return { contentType: response.ContentType, contentLength: response.ContentLength, lastModified: response.LastModified }
    })

/** Inicia um envio em partes (vídeos grandes); devolve o `uploadId` que identifica o envio. */
export const createMultipartUpload = async (key: string, mimeType: string): Promise<string> =>
    measured({ operation: "multipart", key }, async () => {
        const { client, bucket } = await getStorage()
        const response = await client.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: mimeType }))
        if (!response.UploadId) throw new Error("O storage não devolveu o identificador do envio")
        return response.UploadId
    })

/** URL assinada de PUT de uma parte (1 a 10.000) do envio em partes, para o navegador. */
export const getUploadPartUrl = async (key: string, uploadId: string, partNumber: number, expiresIn = 3600) =>
    measured({ operation: "upload_url", key, audience: "browser" }, async () => {
        const { client, bucket, prefix } = await getStorage("browser")
        return withPublicPrefix(await getSignedUrl(client, new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber }), { expiresIn }), prefix)
    })

export interface UploadedPart {
    partNumber: number
    etag: string
}

/** Junta as partes enviadas no arquivo final. */
export const completeMultipartUpload = async (key: string, uploadId: string, parts: readonly UploadedPart[]): Promise<void> =>
    measured({ operation: "multipart", key }, async () => {
        const { client, bucket } = await getStorage()
        const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber)
        await client.send(
            new CompleteMultipartUploadCommand({
                Bucket: bucket,
                Key: key,
                UploadId: uploadId,
                MultipartUpload: { Parts: sorted.map((part) => ({ PartNumber: part.partNumber, ETag: part.etag })) },
            }),
        )
    })

/** Cancela um envio em partes e libera as partes já enviadas. */
export const abortMultipartUpload = async (key: string, uploadId: string): Promise<void> =>
    measured({ operation: "multipart", key }, async () => {
        const { client, bucket } = await getStorage()
        await client.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }))
    })

/** Apaga um arquivo (inexistente não é erro). */
export const deleteFile = async (key: string): Promise<void> =>
    measured({ operation: "delete", key }, async () => {
        const { client, bucket } = await getStorage()
        await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }))
    })

/** Apaga vários arquivos de uma vez (até 1.000 por chamada). */
export const deleteFiles = async (keys: readonly string[]): Promise<void> => {
    for (let i = 0; i < keys.length; i += 1000) {
        const chunk = keys.slice(i, i + 1000)
        await measured({ operation: "delete", key: chunk[0] ?? "" }, async () => {
            const { client, bucket } = await getStorage()
            await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true } }))
        })
    }
}

/** Confirma que o bucket existe e as credenciais têm acesso (teste de conexão; não é medido). */
export const checkBucket = async (): Promise<{ bucket: string }> => {
    const { client, bucket } = await getStorage()
    await client.send(new HeadBucketCommand({ Bucket: bucket }))
    return { bucket }
}

export interface ListedObject {
    key: string
    size: number
    /** Data da última gravação (ausente quando o provedor não informa). */
    lastModified?: Date
}

/**
 * Uma página da listagem do bucket (espaço ocupado da aba Consumo e limpezas; não é medida), opcionalmente
 * só sob um prefixo. `nextToken` `null` = fim da listagem.
 */
export const listObjectsPage = async (continuationToken?: string | null, prefix?: string): Promise<{ objects: ListedObject[]; nextToken: string | null }> => {
    const { client, bucket } = await getStorage()
    const response = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken ?? undefined, MaxKeys: 1000 }))
    const objects = (response.Contents ?? []).filter((item) => item.Key).map((item) => ({ key: item.Key as string, size: item.Size ?? 0, lastModified: item.LastModified }))
    return { objects, nextToken: response.IsTruncated ? (response.NextContinuationToken ?? null) : null }
}
