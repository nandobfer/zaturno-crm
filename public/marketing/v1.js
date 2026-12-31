/*!
 * Zaturno Marketing v1 (ZC-94): consentimento, origem publicitária e confirmação de formulários.
 * Nunca impede o envio original do site: toda falha fica contida aqui. Nada publicitário é lido nem guardado antes da
 * autorização, que o site informa a cada página. Uso: window.zaturnoMarketing = window.zaturnoMarketing || []; zaturnoMarketing.push(["consentimento", {...}]).
 */
;(function () {
    "use strict"
    var tag = document.currentScript || document.querySelector('script[data-site][src*="/marketing/v1.js"]')
    if (!tag) return
    var SITE = tag.getAttribute("data-site")
    var EMPRESA = tag.getAttribute("data-empresa")
    if (!SITE || !EMPRESA) return
    var API = new URL(tag.src, location.href).origin + "/api/entrada/v1/" + encodeURIComponent(EMPRESA) + "/marketing/sites/" + encodeURIComponent(SITE)
    var STORE_KEY = "zaturno:origem:" + SITE
    var PENDING_KEY = "zaturno:envio:" + SITE
    var PENDING_MS = 30 * 60 * 1000
    var RELOAD_MS = 30 * 60 * 1000
    var DAY_MS = 86400000
    var MAX_VISITS = 20
    var TRANSFER = "zt_origem"
    var UTMS = ["source", "medium", "campaign", "term", "content", "id"]
    var CLICKS = ["gclid", "gbraid", "wbraid", "fbclid"]

    function safe(run, fallback) {
        try {
            return run()
        } catch {
            return fallback
        }
    }

    var instances = (window.__zaturnoMarketing = window.__zaturnoMarketing || {})
    if (instances[SITE]) {
        safe(function () {
            instances[SITE].problema("instalacao_duplicada")
        })
        return
    }

    var config = null
    var clockOffset = 0
    var configPromise = null
    var consentSeq = 0
    /* A escolha atual do visitante, informada pelo site nesta página. A autorização guardada sozinha não basta. */
    var allowed = false
    var claimPromise = null
    var lastAttempt = {}
    var sent = {}
    var reported = {}
    var waiting = []
    var memory = {}

    /* Armazenamento: cai para a memória da página quando o navegador bloqueia. */
    function read(area, key) {
        var raw = safe(function () {
            return window[area].getItem(key)
        }, null)
        if (raw === null || raw === undefined) raw = memory[area + key] || null
        return raw ? safe(function () { return JSON.parse(raw) }, null) : null
    }
    function write(area, key, value) {
        var raw = value === null ? null : JSON.stringify(value)
        try {
            if (raw === null) window[area].removeItem(key)
            else window[area].setItem(key, raw)
            delete memory[area + key]
        } catch {
            memory[area + key] = raw
            problem("armazenamento_indisponivel")
        }
    }

    /* `crypto.randomUUID` só existe em contexto seguro. */
    function newId() {
        var id = safe(function () { return crypto.randomUUID() }, null)
        if (id) return id
        var bytes = safe(function () { return Array.prototype.slice.call(crypto.getRandomValues(new Uint8Array(16))) }, null)
        if (!bytes) {
            bytes = []
            for (var i = 0; i < 16; i++) bytes.push(Math.floor(Math.random() * 256))
        }
        return bytes.map(function (byte) { return (byte + 256).toString(16).slice(1) }).join("")
    }
    function now() {
        return Date.now() + clockOffset
    }

    /* Rede: texto simples evita o preflight e sobrevive à troca de página (`keepalive`). */
    function post(path, body) {
        return fetch(API + path, { method: "POST", mode: "cors", credentials: "omit", keepalive: true, headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) })
    }
    function loadConfig(force) {
        if (configPromise && !force) return configPromise
        var store = read("localStorage", STORE_KEY)
        var query = store && store.m ? "?manifestacao=" + encodeURIComponent(store.m) : ""
        configPromise = fetch(API + "/config" + query, { mode: "cors", credentials: "omit" })
            .then(function (response) {
                if (!response.ok) throw new Error("config")
                return response.json()
            })
            .then(function (result) {
                config = result.data
                clockOffset = Date.parse(config.agora) - Date.now()
                var current = read("localStorage", STORE_KEY)
                if (current && (!config.coleta || (config.manifestacaoRevogada && store && current.m === store.m))) clearOrigin()
                return config
            })
        configPromise.catch(function () { configPromise = null })
        return configPromise
    }
    /* A sessão do script vence: renova uma vez e repete. */
    function postWithSession(path, build) {
        return loadConfig().then(function () {
            return post(path, build(config.sessao)).then(function (response) {
                if (response.status !== 401) return response
                return loadConfig(true).then(function () { return post(path, build(config.sessao)) })
            })
        })
    }
    function problem(category, formId) {
        var key = category + ":" + (formId || "")
        if (reported[key]) return
        reported[key] = true
        safe(function () {
            postWithSession("/diagnostico", function (sessao) {
                var body = { sessao: sessao, problemas: [category] }
                if (/^[a-z0-9][a-z0-9_-]{1,59}$/.test(formId || "")) body.formulario = formId
                return body
            }).catch(function () {})
        })
    }

    /* Consentimento e origem */
    function storedOrigin() {
        var store = read("localStorage", STORE_KEY)
        if (!store || !store.c) return null
        if (!(store.exp > now())) {
            clearOrigin()
            return null
        }
        return store
    }
    /* Origem que pode ser usada agora: coleta ligada na empresa e autorização confirmada nesta página. */
    function originStore() {
        return allowed && config && config.coleta ? storedOrigin() : null
    }
    function clearOrigin() {
        write("localStorage", STORE_KEY, null)
        var all = pendings()
        var ids = Object.keys(all)
        if (ids.length) {
            ids.forEach(function (id) { delete all[id].a })
            write("sessionStorage", PENDING_KEY, all)
        }
        fillAll()
    }
    function sendRevocations() {
        var key = STORE_KEY + ":revogar"
        var queue = read("localStorage", key) || []
        queue.forEach(function (comprovante) {
            post("/consentimento/revogar", { comprovante: comprovante })
                .then(function (response) {
                    if (response.status === 429 || response.status >= 500) return
                    var rest = (read("localStorage", key) || []).filter(function (item) { return item !== comprovante })
                    write("localStorage", key, rest.length ? rest : null)
                })
                .catch(function () {})
        })
    }
    function revoke() {
        consentSeq++
        allowed = false
        var store = read("localStorage", STORE_KEY)
        clearOrigin()
        if (!store || !store.c) return
        var key = STORE_KEY + ":revogar"
        write("localStorage", key, (read("localStorage", key) || []).concat(store.c, store.o || []))
        sendRevocations()
    }
    function consent(input) {
        input = input || {}
        if (!input.atribuicao) return revoke()
        var seq = ++consentSeq
        loadConfig()
            .then(claim)
            .then(function (pack) {
                if (seq !== consentSeq || !config.coleta) return
                var share = Boolean(input.compartilhamento) && Boolean(config.compartilhamento)
                var given = input.textos || {}
                var textos = { atribuicao: given.atribuicao || config.textos.atribuicao }
                if (share) textos.compartilhamento = given.compartilhamento || config.textos.compartilhamento
                var signature = JSON.stringify([share, textos])
                var store = storedOrigin()
                /* Mudou a escolha: a autorização anterior deixa de valer antes de pedir a nova. */
                if (store && store.k !== signature) {
                    revoke()
                    seq = consentSeq
                }
                if (pack) adopt(pack, share, textos, signature)
                if (storedOrigin()) {
                    allowed = true
                    return captureVisit()
                }
                return postWithSession("/consentimento", function (sessao) {
                    return { sessao: sessao, atribuicao: true, compartilhamento: share, textos: textos, referencia: String(input.referencia || "").slice(0, 200) }
                })
                    .then(function (response) { return response.ok ? response.json() : null })
                    .then(function (result) {
                        if (!result || !result.data.comprovante) return
                        /* Revogado enquanto a resposta chegava. */
                        if (seq !== consentSeq) {
                            post("/consentimento/revogar", { comprovante: result.data.comprovante }).catch(function () {})
                            return
                        }
                        var days = Math.min(config.armazenamentoDias, input.validadeDias > 0 ? input.validadeDias : config.armazenamentoDias)
                        var start = Date.parse(result.data.manifestadaEm)
                        /* Vale o que o CRM concedeu, não o que foi pedido. */
                        var granted = Boolean(result.data.finalidades && result.data.finalidades.compartilhamento)
                        write("localStorage", STORE_KEY, { c: result.data.comprovante, m: result.data.manifestacaoId, em: start, exp: start + days * DAY_MS, k: signature, share: granted, v: [] })
                        allowed = true
                        captureVisit()
                    })
            })
            .catch(function () {})
    }

    /* Travessia entre endereços do mesmo site: na URL vai só um código aleatório, de uso único. */
    function takeIncoming() {
        var parts = location.search.slice(1).split("&")
        var found = parts.filter(function (part) { return part.indexOf(TRANSFER + "=") === 0 })[0]
        if (!found) return null
        var rest = parts.filter(function (part) { return part.indexOf(TRANSFER + "=") !== 0 }).join("&")
        history.replaceState(history.state, "", location.pathname + (rest ? "?" + rest : "") + location.hash)
        var code = found.slice(TRANSFER.length + 1)
        return /^[\w-]{32,64}$/.test(code) ? code : null
    }
    /* A página de saída grava enquanto esta abre: tenta de novo por pouco tempo. */
    function redeem(code, attempt) {
        return postWithSession("/transferencia/resgatar", function (sessao) { return { sessao: sessao, codigo: code } })
            .then(function (response) { return response.ok ? response.json() : null })
            .then(function (result) {
                if (!result || result.data.origem || attempt >= 3) return result && result.data.origem
                return new Promise(function (resolve) { setTimeout(resolve, 400) }).then(function () { return redeem(code, attempt + 1) })
            })
    }
    /* Só depois da autorização neste endereço. */
    function claim() {
        if (!incoming || !config.coleta) return null
        claimPromise = claimPromise || redeem(incoming, 0).catch(function () { return null })
        return claimPromise
    }
    /* A origem recebida só entra se a escolha daqui for a mesma de lá. */
    function adopt(pack, share, textos, signature) {
        if (Boolean(pack.textos.compartilhamento) !== share || pack.textos.atribuicao !== textos.atribuicao) return
        if (share && pack.textos.compartilhamento !== textos.compartilhamento) return
        var received = {
            c: pack.comprovante, m: pack.manifestacaoId, em: Date.parse(pack.manifestadaEm), exp: Date.parse(pack.expiraEm), k: signature, share: share,
            v: pack.visitas.map(function (visit) { return { s: "", t: Date.parse(visit.em), d: visit } }),
        }
        var own = storedOrigin()
        if (own) {
            /* O comprovante mais antigo cobre as visitas dos dois; o outro é revogado junto, se for o caso. */
            var older = own.em <= received.em ? own : received
            var newer = older === own ? received : own
            var known = own.v.map(function (item) { return item.d.id })
            var visits = own.v.concat(received.v.filter(function (item) { return known.indexOf(item.d.id) < 0 }))
            visits.sort(function (a, b) { return a.t - b.t })
            if (visits.length > MAX_VISITS) visits.splice(1, visits.length - MAX_VISITS)
            received = { c: older.c, m: older.m, em: older.em, exp: older.exp, k: signature, share: share, v: visits, o: own.o || [] }
            if (newer.m !== older.m && received.o.indexOf(newer.c) < 0) received.o = received.o.concat(newer.c)
        }
        write("localStorage", STORE_KEY, received)
    }
    /* Devolve o endereço com o código, só para outro endereço autorizado deste site e com origem a levar. */
    function handoff(url) {
        return safe(function () {
            var store = originStore()
            var target = new URL(url, location.href)
            if (!store || !store.v.length || target.origin === location.origin || (config.destinos || []).indexOf(target.origin) < 0) return url
            var code = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(24)), function (byte) { return (byte + 256).toString(16).slice(1) }).join("")
            var pack = attribution()
            postWithSession("/transferencia", function (sessao) {
                return { sessao: sessao, codigo: code, destino: target.origin, expiraEm: new Date(store.exp).toISOString(), atribuicao: pack }
            }).catch(function () {})
            var parts = target.href.split("#")
            return parts[0] + (parts[0].indexOf("?") < 0 ? "?" : "&") + TRANSFER + "=" + code + (parts.length > 1 ? "#" + parts.slice(1).join("#") : "")
        }, url)
    }
    function onLinkClick(event) {
        safe(function () {
            if (event.type === "auxclick" && event.button !== 1) return
            var link = event.target.closest ? event.target.closest("a[href]") : null
            if (!link || typeof link.href !== "string") return
            var next = handoff(link.href)
            if (next === link.href) return
            var original = link.getAttribute("href")
            link.setAttribute("href", next)
            /* O navegador já leu o endereço: o link da página volta ao que era. */
            setTimeout(function () { if (link.getAttribute("href") === next) link.setAttribute("href", original) }, 0)
        })
    }
    function cookie(name) {
        var match = safe(function () { return document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)")) }, null)
        return match ? safe(function () { return decodeURIComponent(match[1]) }, null) : null
    }
    function captureVisit() {
        var store = originStore()
        if (!store) return
        var params = new URLSearchParams(location.search)
        function value(name, max) {
            var text = params.get(name)
            return text && text.length <= max ? text : null
        }
        var visit = { utm: {}, cliques: {} }
        var found = false
        UTMS.forEach(function (name) {
            var text = value("utm_" + name, 200)
            if (text) { visit.utm[name] = text; found = true }
        })
        CLICKS.forEach(function (name) {
            var text = value(name, 500)
            if (text) { visit.cliques[name] = text; found = true }
        })
        ;["conjunto", "anuncio"].forEach(function (name) {
            var id = value("zt_" + name + "_id", 200)
            var nome = value("zt_" + name, 200)
            if (id || nome) { visit[name] = { id: id, nome: nome }; found = true }
        })
        /* Sem parâmetro novo, a origem anterior continua valendo. */
        if (!found) return fillAll()
        var signature = JSON.stringify(visit)
        var last = store.v[store.v.length - 1]
        if (last && last.s === signature && now() - last.t < RELOAD_MS) return fillAll()
        if (store.share) {
            ;["fbc", "fbp"].forEach(function (name) {
                var text = cookie("_" + name)
                if (text && text.length <= 500) visit.cliques[name] = text
            })
        }
        var at = Math.max(now(), store.em)
        visit.id = newId()
        visit.em = new Date(at).toISOString()
        visit.pagina = location.pathname.slice(0, 200)
        store.v.push({ s: signature, t: at, d: visit })
        /* Guarda sempre a primeira e as mais recentes. */
        if (store.v.length > MAX_VISITS) store.v.splice(1, store.v.length - MAX_VISITS)
        write("localStorage", STORE_KEY, store)
        fillAll()
    }
    function attribution() {
        var store = originStore()
        return store ? { comprovante: store.c, visitas: store.v.map(function (item) { return item.d }) } : null
    }

    /* Formulários */
    function forms() {
        return config && config.ativo ? config.formularios : []
    }
    function formById(id) {
        return forms().filter(function (item) { return item.id === id })[0] || null
    }
    function matches(element, form) {
        if (element.getAttribute("data-zaturno-form") === form.id) return true
        return Boolean(form.seletor) && safe(function () { return element.matches(form.seletor) }, false)
    }
    function elementsOf(form) {
        var selector = '[data-zaturno-form="' + form.id + '"]'
        var list = Array.prototype.slice.call(document.querySelectorAll(selector))
        if (form.seletor) {
            safe(function () {
                Array.prototype.forEach.call(document.querySelectorAll(form.seletor), function (item) {
                    if (list.indexOf(item) < 0) list.push(item)
                })
            })
        }
        return list
    }
    function named(element, name) {
        return Array.prototype.filter.call(element.querySelectorAll("input, select, textarea"), function (field) { return field.name === name || field.id === name })
    }
    /* Só os campos mapeados; senha nunca é lida, mesmo mapeada. */
    function readFields(element, form) {
        var values = {}
        Object.keys(form.mapeamento).forEach(function (field) {
            var name = form.mapeamento[field]
            if (!name) return
            var found = named(element, name).filter(function (item) { return item.type !== "password" && item.type !== "file" })
            if (!found.length) return problem("campo_nao_encontrado", form.id)
            var chosen = found.filter(function (item) { return (item.type !== "radio" && item.type !== "checkbox") || item.checked })[0]
            var text = chosen ? String(chosen.value || "").trim() : ""
            if (text) values[field] = text.slice(0, 300)
        })
        return values
    }
    function setHidden(element, name, value, create) {
        var field = named(element, name)[0]
        if (!field && create) {
            field = document.createElement("input")
            field.type = "hidden"
            field.name = name
            element.appendChild(field)
        }
        if (field) field.value = value
    }
    function fill(element, form, id) {
        var create = form.confirmacao === "api"
        var pack = attribution()
        setHidden(element, "zaturno_atribuicao", pack ? JSON.stringify(pack) : "", create)
        var current = named(element, "zaturno_submissao")[0]
        if (id || create || current) setHidden(element, "zaturno_submissao", id || (current && current.value) || newId(), create)
    }
    function fillAll() {
        safe(function () {
            forms().forEach(function (form) {
                elementsOf(form).forEach(function (element) {
                    if (element.tagName === "FORM") fill(element, form, null)
                })
            })
        })
    }
    function pendings() {
        var all = read("sessionStorage", PENDING_KEY) || {}
        Object.keys(all).forEach(function (id) {
            if (Date.now() - all[id].t > PENDING_MS) delete all[id]
        })
        return all
    }
    function savePending(id, value) {
        var all = pendings()
        if (value) all[id] = value
        else delete all[id]
        write("sessionStorage", PENDING_KEY, Object.keys(all).length ? all : null)
    }
    /* Tentativas do formulário ainda sem confirmação, da mais nova para a mais antiga. */
    function openAttempts(formId) {
        var all = pendings()
        return Object.keys(all)
            .filter(function (id) { return all[id].f === formId && !all[id].ok })
            .sort(function (a, b) { return all[b].n - all[a].n })
    }
    /* Cada tentativa tem o próprio identificador; repetir os mesmos dados sem confirmação reaproveita o mesmo. */
    function prepare(form, element) {
        var id = newId()
        if (form.confirmacao !== "api") {
            var campos = readFields(element, form)
            var all = pendings()
            var content = JSON.stringify(campos)
            var open = openAttempts(form.id)
            id = open.filter(function (item) { return JSON.stringify(all[item].campos) === content })[0] || id
            var newest = open.length ? all[open[0]].n : 0
            /* `a`: a origem autorizada no momento do envio, para a página de confirmação que abre antes do aviso de cookies. */
            savePending(id, { f: form.id, campos: campos, t: Date.now(), n: newest + 1, a: attribution() })
        }
        lastAttempt[form.id] = id
        fill(element, form, id)
        return id
    }
    function send(id, pending) {
        sent[id] = true
        postWithSession("/formularios/" + encodeURIComponent(pending.f) + "/captura", function (sessao) {
            var current = pendings()[id]
            return { sessao: sessao, submissaoId: id, campos: pending.campos, atribuicao: config.coleta ? attribution() || (current && current.a) || null : null }
        })
            .then(function (response) {
                /* Limite ou falha do CRM: fica guardado e a próxima página tenta de novo. */
                if (response.status === 429 || response.status >= 500) return
                savePending(id, null)
            })
            .catch(function () {})
    }
    /* Só depois do sucesso do formulário, e só a tentativa que o site aceitou. */
    function confirm(formId, data, byPage) {
        loadConfig()
            .then(function () {
                if (!config.ativo) return
                var form = formById(formId)
                if (!form) return problem("formulario_nao_encontrado", formId)
                if (form.confirmacao === "api") return
                var all = pendings()
                var open = openAttempts(formId)
                var id = (data && data.submissaoId) || null
                if (id && (sent[id] || (all[id] && all[id].ok))) return
                if (data && data.campos) {
                    id = id || (open.length === 1 ? open[0] : newId())
                    all[id] = { f: formId, campos: data.campos, t: Date.now(), n: 0, a: attribution() }
                } else if (!id) {
                    if (!open.length) {
                        if (Object.keys(all).some(function (item) { return all[item].f === formId && all[item].ok })) return
                        return problem("confirmacao_sem_dados", formId)
                    }
                    /* Com mais de uma em aberto não dá para saber qual foi aceita: nenhuma é enviada no lugar da outra. */
                    if (open.length > 1 && !byPage) return problem("confirmacao_ambigua", formId)
                    id = open[0]
                    /* Quem chegou à página de sucesso foi o último envio; os anteriores não foram aceitos. */
                    open.slice(1).forEach(function (item) { savePending(item, null) })
                }
                var pending = all[id]
                if (!pending || pending.f !== formId) return problem("confirmacao_sem_dados", formId)
                pending.ok = true
                savePending(id, pending)
                send(id, pending)
            })
            .catch(function () {})
    }
    function trimPath(path) {
        return path.length > 1 ? path.replace(/\/+$/, "") : path
    }
    function checkSuccessPage() {
        forms().forEach(function (form) {
            if (form.confirmacao !== "pagina_sucesso" || trimPath(form.confirmacaoValor) !== trimPath(location.pathname)) return
            /* Abrir a página de agradecimento sem um envio antes não confirma nada. */
            if (openAttempts(form.id).length) confirm(form.id, null, true)
        })
    }
    function onSubmit(event) {
        safe(function () {
            var element = event.target
            if (!element || element.tagName !== "FORM") return
            forms().forEach(function (form) {
                if (matches(element, form)) prepare(form, element)
            })
        })
    }

    /* Google Tag Manager: observa o dataLayer sem mudar o que ele devolve. */
    function readLayerEvent(entry) {
        safe(function () {
            if (!entry || typeof entry.event !== "string") return
            forms().forEach(function (form) {
                if (form.confirmacao === "gtm" && form.confirmacaoValor === entry.event) confirm(form.id, entry.zaturno)
            })
        })
    }
    function watchDataLayer() {
        var layer = (window.dataLayer = window.dataLayer || [])
        var original = layer.push
        layer.push = function () {
            var result = original.apply(this, arguments)
            Array.prototype.forEach.call(arguments, readLayerEvent)
            return result
        }
    }
    function onNavigate() {
        safe(function () {
            captureVisit()
            checkSuccessPage()
        })
    }
    /* Aplicações de página única. */
    function watchHistory() {
        ;["pushState", "replaceState"].forEach(function (name) {
            var original = history[name]
            history[name] = function () {
                var result = original.apply(this, arguments)
                setTimeout(onNavigate, 0)
                return result
            }
        })
        window.addEventListener("popstate", function () { setTimeout(onNavigate, 0) })
    }

    var api = {
        consentimento: consent,
        revogar: revoke,
        confirmar: function (formId, data) { confirm(formId, data) },
        /* Identificador do último envio preparado: leia no evento `submit` e devolva na confirmação. */
        envio: function (formId) { return lastAttempt[formId] || null },
        /* Para redirecionamento por código a outro endereço do mesmo site. */
        transferir: handoff,
        /* Para formulário enviado por código, sem o evento `submit`: devolve o identificador do envio. */
        preparar: function (formId, element) {
            var form = formById(formId)
            return form && element ? prepare(form, element) : null
        },
        atribuicao: attribution,
        pronto: function (callback) {
            if (config) callback()
            else waiting.push(callback)
        },
    }
    instances[SITE] = { problema: problem }
    function run(command) {
        safe(function () {
            var name = command && command[0]
            if (Object.prototype.hasOwnProperty.call(api, name)) api[name].apply(null, Array.prototype.slice.call(command, 1))
        })
    }

    var incoming = safe(takeIncoming, null)
    safe(function () {
        document.addEventListener("submit", onSubmit, true)
        document.addEventListener("click", onLinkClick, true)
        document.addEventListener("auxclick", onLinkClick, true)
    })
    safe(watchHistory)
    safe(watchDataLayer)
    var queued = window.zaturnoMarketing
    window.zaturnoMarketing = api
    api.push = function () {
        Array.prototype.forEach.call(arguments, run)
    }
    if (Array.isArray(queued)) queued.forEach(run)
    safe(sendRevocations)
    safe(function () {
        loadConfig()
            .then(function () {
                /* Descarta a origem vencida mesmo sem nova escolha. */
                storedOrigin()
                onNavigate()
                fillAll()
                var all = pendings()
                Object.keys(all).forEach(function (id) { if (all[id].ok) send(id, all[id]) })
                waiting.splice(0).forEach(function (callback) { safe(callback) })
            })
            .catch(function () {})
    })
})()
