// ═══════════════════════════════════════════════════════════════════════════
//  TUTU MARKET: web pública con todos los autos del stock de Ruthina
//
//  Lo público NUNCA muestra: precio, teléfono, origen, notas ni ubicación.
//  Solo: marca, modelo, versión, año, km, color y fotos.
//
//  Fotos, en este orden:
//   1. Fotos reales de la unidad (columna stock.fotos, o links .jpg/.png/.webp en las notas).
//   2. Si no tiene: FOTO DE REFERENCIA DEL MODELO, sacada de Wikimedia Commons
//      (fotos reales con licencia libre, que se pueden publicar dando el crédito).
//      La web la marca como "Foto del modelo, no es la unidad" y muestra autor y licencia.
//   3. Si Commons no tiene nada del modelo: dibujo genérico con el aviso.
//
//  Las fotos de referencia se buscan en segundo plano (una por vez, sin trabar la web) y
//  quedan guardadas en la tabla market_ref por marca+modelo: cada modelo se busca una sola vez.
//
//    GET  /market                     -> la web (public/market.html)
//    GET  /api/market/autos           -> lista pública (sin precio)
//    GET  /api/market/autos/:id       -> un auto (sin precio)
//    POST /api/market/fotos/:id       -> cargar fotos reales {fotos:[url,...]}       (header x-market-key)
//    POST /api/market/fotos-wa        -> foto que mandó un cliente por WhatsApp {telefono, mime, base64} (header x-market-key)
//                                        La manda el bot de venta/consignación (tutu-ventas). Se guarda en market_fotos
//                                        y se muestra en el auto del stock que tenga ese mismo teléfono.
//    GET  /api/market/foto/:id        -> sirve una foto guardada
//    POST /api/market/ref/descartar   -> "esta foto no corresponde" {marca, modelo, url} (header x-market-key)
//    POST /api/market/ref/rebuscar    -> volver a buscar {marca, modelo} o todo {}     (header x-market-key)
//    GET  /api/market/ref/estado      -> cuántos modelos tienen foto de referencia
//
//  Variables opcionales en Railway:
//    MARKET_KEY             clave para cargar fotos (si no está, usa IMPORT_KEY)
//    MARKET_SOLO_TUTU=1     mostrar solo autos propios (ocultar los que vienen de grupos de reventa)
//    MARKET_WHATSAPP        número de contacto que muestra la web (por defecto 5493515171111)
//    MARKET_FOTOS_REF=1     prender las fotos de referencia de internet (apagadas por defecto)
// ═══════════════════════════════════════════════════════════════════════════
const path = require('path')
const fetch = require('node-fetch')

// telefono se lee solo para unir las fotos de WhatsApp: NUNCA sale en la respuesta pública (ver publico())
const CAMPOS_PUBLICOS = 'id, marca, modelo, version, anio, km, color, estado, fotos, notas, origen, telefono, ref_proveedor, descripcion, created_at'
// Mismo número escrito de distintas formas (+54 9 351..., 0351..., 351...) -> últimos 10 dígitos
const telNorm = t => String(t || '').replace(/\D/g, '').slice(-10)
const UA = 'TutuMarket/1.0 (+https://tutuautomotores.com)'
const REF_DESDE = new Date('2026-11-27T16:30:00Z') // cambiar cuando se mejore la búsqueda, para reintentar los modelos que quedaron sin foto

function driveDirecto(url) {
  const m = String(url).match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/)
  return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200` : url
}

function fotosDe(row) {
  let lista = []
  try {
    const f = JSON.parse(row.fotos || '[]')
    if (Array.isArray(f)) lista = f
  } catch (e) {
    lista = String(row.fotos || '').split(/[\s,]+/)
  }
  const enNotas = String(row.notas || '').match(/https?:\/\/\S+?\.(?:jpe?g|png|webp)(?:\?\S*)?/gi) || []
  return [...new Set([...lista, ...enNotas].map(s => String(s).trim()).filter(s => /^https?:\/\//.test(s)).map(driveDirecto))].slice(0, 12)
}

// ── Fotos de referencia (Wikimedia Commons) ─────────────────────────────────
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
// Modelo "limpio": las dos primeras palabras (en Ruthina a veces viene con la versión pegada)
const modeloBase = m => norm(m).split(' ').filter(w => !/^\d\.\d$/.test(w)).slice(0, 2).join(' ')
const claveRef = (marca, modelo) => norm(marca) + '|' + modeloBase(modelo)

const MALAS = /\b(interior|interieur|innenraum|cockpit|dashboard|tablero|engine|motor|moteur|trunk|baul|boot|kofferraum|door|puerta|seat|asiento|wheel|rueda|llanta|rim|logo|badge|emblem|emblema|insignia|steering|volante|detail|detalle|headlight|faro|taillight|grille|parrilla|tc2000|tc 2000|turismo carretera|rally|rallye|race|racing|carrera|competicion|stock car|wrc|dakar|crash|accidente|choque|wreck|police|policia|patrullero|taxi|remis|ambulance|ambulancia|bomberos|model|maqueta|toy|juguete|matchbox|hot wheels|lego|brochure|folleto|advert|publicidad|poster|drawing|sketch|render|patent|concept|prototype|prototipo|mule|camouflage|camuflado)\b/
const BUENAS = /\b(front|frontal|frente|three quarter|3 4|vista|side|lateral|left|right|izquierda|derecha)\b/

function puntajeTipo(titulo, w, h, tipo) {
  const t = norm(titulo.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''))
  if (!tipo.palabras.test(t) || MALAS_TIPO.test(t)) return -1
  if (!w || !h || w < 800 || w / h < 1.2) return -1
  let p = 10
  if (BUENAS.test(t)) p += 3
  if (/\b(race|racing|championship|campeonato|grand national|trophy|rider|pilote|piloto|track|pista)\b/.test(t)) p -= 4 // mejor la moto sola que una carrera
  const y = (t.match(/\b(20[0-4]\d)\b/) || [])[1]
  if (y) p += 1 // fotos actuales antes que viejas
  if (/\b(motorcycle|motorbike|bike|moto)\b/.test(t)) p += 2 // que el título hable de la moto, no de una persona
  return p
}

function puntaje(titulo, w, h, marca, modelo, anio) {
  const t = norm(titulo.replace(/^File:/, '').replace(/\.[a-z]+$/i, ''))
  const [m1, m2] = modeloBase(modelo).split(' ')
  if (!m1 || !t.includes(norm(marca).split(' ')[0])) return -1
  if (!new RegExp('\\b' + m1 + '\\b').test(t)) return -1   // el modelo tiene que estar sí o sí
  if (MALAS.test(t)) return -1
  if (!w || !h || w < 640 || w / h < 1.15) return -1 // solo apaisadas: un frente recortado o una vertical no sirve de tapa
  let p = 10
  if (m2 && new RegExp('\\b' + m2 + '\\b').test(t)) p += 5   // "Gol Trend", "Ranger Raptor": mejor si coincide también
  if (BUENAS.test(t)) p += 4
  if (/\brear|trasera|heck|back\b/.test(t)) p -= 3
  if (/cropped|recortad/.test(t)) p += 1
  const y = (t.match(/\b(19[89]\d|20[0-4]\d)\b/) || [])[1]
  const ya = parseInt(anio)
  if (y && ya) p += Math.max(0, 6 - Math.abs(Number(y) - ya)) // la foto más cerca del año del auto
  return p
}

// ── Motos ───────────────────────────────────────────────────────────────────
// Marcas que en Argentina son (casi) solo motos. Honda, Suzuki y Shineray hacen autos también: esos se detectan por el modelo.
const MARCAS_MOTO = /^(zanella|motomel|gilera|corven|keller|mondial|guerrero|bajaj|ktm|benelli|royal enfield|beta|jawa|hero|tvs|siambretta|vespa|ducati|harley|harley davidson|triumph|husqvarna|kymco|sym|cfmoto|cf moto|voge|brava|okinoi|appia|yamaha|kawasaki|rouser|dayun|motomel skua|leonardo|sanyang|aprilia|mv agusta|piaggio|zontes|haojue|loncin|lifan)\b/
const PALABRAS_MOTO = /\b(moto|motocicleta|enduro|cross|motocross|trail|motard|scooter|cuatri\w*|quad|atv|naked|\d{2,4} ?cc|wave|biz|tornado|twister|xr ?\d+|crf ?\d*|cg ?\d+|ybr|xtz|ttr|fz ?\d*|dominar|rouser|duke|ninja|cb ?\d+|skua|blitz|zb ?\d+|zr ?\d+|smash|patagonian)\b/
const esMoto = (marca, modelo, version) => MARCAS_MOTO.test(norm(marca)) || PALABRAS_MOTO.test(norm(`${modelo} ${version}`))
// Tipo de moto para buscar una foto ilustrativa cuando no hay del modelo exacto
function tipoMoto(modelo, version) {
  const t = norm(`${modelo} ${version}`)
  if (/\b(enduro|cross|motocross|trail|motard|xr ?\d+|crf|xtz|ttr|tornado|skua)\b/.test(t)) return { clave: 'enduro', q: 'enduro motorcycle', palabras: /\b(enduro|dirt bike|motocross|trail|dual sport|crf|xr|ktm exc|wr)\b/ }
  if (/\b(scooter|vespa|biz|cub|wave)\b/.test(t)) return { clave: 'scooter', q: 'scooter motorcycle', palabras: /\b(scooter|vespa|motor scooter|underbone|cub)\b/ }
  if (/\b(cuatri\w*|quad|atv)\b/.test(t)) return { clave: 'cuatri', q: 'quad ATV', palabras: /\b(atv|quad|quad bike|all terrain vehicle)\b/ }
  return { clave: 'calle', q: 'motorcycle parked', palabras: /\b(motorcycle|motorbike|moto)\b/ }
}
const MALAS_TIPO = /\b(crash|accidente|choque|wreck|logo|badge|emblem|toy|juguete|lego|drawing|sketch|poster|brochure|police|policia|engine|motor|dashboard|cockpit|wheel|rueda|seat|asiento|helmet|casco|museum|museo|vintage|antique|classic|clasica|sign|license|exhaust|escape|cockpit|tablero|1[89]\d\ds?)\b/

const sinHtml = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)

async function buscarCommons(marca, modelo, anio, descartadas, tipo) {
  const q = tipo ? `${tipo.q} filetype:bitmap` : `${marca} ${modeloBase(modelo).split(' ')[0]} filetype:bitmap`
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: '6', gsrsearch: q, gsrlimit: '40',
    prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiextmetadatafilter: 'LicenseShortName|Artist|UsageTerms', iiurlwidth: '1200'
  })
  const r = await fetch(url, { headers: { 'User-Agent': UA }, timeout: 15000 })
  if (!r.ok) throw new Error('Commons ' + r.status)
  const j = await r.json()
  const pages = Object.values((j.query && j.query.pages) || {})
  const cand = []
  for (const p of pages) {
    const ii = (p.imageinfo || [])[0]; if (!ii) continue
    const lic = sinHtml(ii.extmetadata && ii.extmetadata.LicenseShortName && ii.extmetadata.LicenseShortName.value)
    if (!/^(cc0|public domain|dominio publico|pd|cc[ -]by)/i.test(lic)) continue // solo licencias libres conocidas
    const src = (ii.thumburl || ii.url || '').replace(/[?&]utm_[^&]*/g, '').replace(/\?$/, '')
    if (!src || (descartadas || []).includes(src)) continue
    const s = tipo ? puntajeTipo(p.title, ii.width, ii.height, tipo) : puntaje(p.title, ii.width, ii.height, marca, modelo, anio)
    if (s < 0) continue
    cand.push({ s, idx: p.index || 99, nivel: tipo ? 'tipo' : 'modelo', url: src, autor: sinHtml(ii.extmetadata.Artist && ii.extmetadata.Artist.value) || 'Autor en Wikimedia Commons', licencia: lic, pagina: ii.descriptionurl })
  }
  cand.sort((a, b) => b.s - a.s || a.idx - b.idx)
  return cand.slice(0, 3).map(({ s, idx, ...c }) => c)
}

module.exports = function (app, pool, prov) {
  pool.query(`ALTER TABLE stock ADD COLUMN IF NOT EXISTS fotos TEXT DEFAULT ''`)
    .then(() => console.log('✅ Market: columna fotos lista'))
    .catch(e => console.error('Market fotos:', e.message))
  pool.query(`CREATE TABLE IF NOT EXISTS market_fotos (
      id SERIAL PRIMARY KEY, telefono TEXT NOT NULL, mime TEXT DEFAULT 'image/jpeg', data BYTEA NOT NULL,
      hash TEXT, origen TEXT DEFAULT 'whatsapp', creado TIMESTAMP DEFAULT NOW())`)
    .then(() => pool.query(`CREATE INDEX IF NOT EXISTS market_fotos_tel ON market_fotos (telefono)`))
    .then(() => pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS market_fotos_hash ON market_fotos (telefono, hash)`))
    // Filtro de fotos: solo se muestran las que la IA confirma que son de un vehículo (estado = 'ok').
    // Las fotos que ya estaban quedan 'pendiente' y se revisan solas en segundo plano.
    .then(() => pool.query(`ALTER TABLE market_fotos ADD COLUMN IF NOT EXISTS estado TEXT DEFAULT 'pendiente'`))
    .then(() => pool.query(`ALTER TABLE market_fotos ADD COLUMN IF NOT EXISTS motivo TEXT`))
    .then(() => pool.query(`ALTER TABLE market_fotos ADD COLUMN IF NOT EXISTS intentos INT DEFAULT 0`))
    // Ángulo de la foto (frente, costado, atrás, interior...): la del frente va siempre de portada
    .then(() => pool.query(`ALTER TABLE market_fotos ADD COLUMN IF NOT EXISTS vista TEXT`))
    // A qué auto del stock pertenece la foto (un mismo cliente puede cargar varios autos)
    .then(() => pool.query(`ALTER TABLE market_fotos ADD COLUMN IF NOT EXISTS stock_id INT`))
    .then(() => pool.query(`ALTER TABLE stock ADD COLUMN IF NOT EXISTS descripcion TEXT DEFAULT ''`))
    .catch(e => console.error('Market fotos WA:', e.message))
  pool.query(`CREATE TABLE IF NOT EXISTS market_ref (
      clave TEXT PRIMARY KEY, fotos TEXT DEFAULT '[]', descartadas TEXT DEFAULT '[]', buscado_en TIMESTAMP DEFAULT NOW())`)
    .catch(e => console.error('Market ref:', e.message))

  // Fotos de internet (Wikimedia) APAGADAS por defecto: los vehículos sin fotos del dueño muestran una silueta.
  // Para volver a usarlas: MARKET_FOTOS_REF=1 en Railway.
  const refActivo = () => process.env.MARKET_FOTOS_REF === '1'
  const cache = new Map()      // clave -> fotos[] (copia en memoria de market_ref)
  const cola = new Map()       // clave -> {marca, modelo, anio}
  let trabajando = false

  async function cargarCache() {
    try {
      const r = await pool.query(`SELECT clave, fotos, buscado_en FROM market_ref`)
      for (const row of r.rows) {
        const f = JSON.parse(row.fotos || '[]')
        // Las búsquedas que no encontraron nada se reintentan a los 15 días
        if (!f.length && Date.now() - new Date(row.buscado_en).getTime() > 15 * 864e5) continue
        if (!f.length && new Date(row.buscado_en) < REF_DESDE) continue // búsquedas vacías de versiones anteriores (antes no se buscaban motos por tipo)
        cache.set(row.clave, f)
      }
    } catch (e) { console.error('Market ref cache:', e.message) }
  }
  const listo = cargarCache()

  function encolar(row) {
    if (!refActivo()) return
    const k = claveRef(row.marca, row.modelo)
    if (!modeloBase(row.modelo) || cache.has(k) || cola.has(k)) return
    cola.set(k, { marca: row.marca, modelo: row.modelo, anio: row.anio, version: row.version || '' })
    if (!trabajando) procesar()
  }
  async function procesar() {
    trabajando = true
    while (cola.size) {
      const [k, a] = cola.entries().next().value
      cola.delete(k)
      try {
        const d = await pool.query(`SELECT descartadas FROM market_ref WHERE clave=$1`, [k])
        const desc = d.rows.length ? JSON.parse(d.rows[0].descartadas || '[]') : []
        let fotos = await buscarCommons(a.marca, a.modelo, a.anio, desc)
        if (!fotos.length && esMoto(a.marca, a.modelo, a.version)) {
          // No hay fotos de este modelo de moto: foto real de una moto del mismo tipo, marcada como ilustrativa
          await new Promise(r => setTimeout(r, 1200))
          fotos = await buscarCommons(a.marca, a.modelo, a.anio, desc, tipoMoto(a.modelo, a.version))
        }
        cache.set(k, fotos)
        await pool.query(`INSERT INTO market_ref (clave, fotos, buscado_en) VALUES ($1,$2,NOW())
          ON CONFLICT (clave) DO UPDATE SET fotos=EXCLUDED.fotos, buscado_en=NOW()`, [k, JSON.stringify(fotos)])
        console.log(`Market ref: ${k} -> ${fotos.length} foto(s)`)
      } catch (e) {
        console.error('Market ref', k, e.message) // queda sin cache: se vuelve a intentar en la próxima visita
      }
      await new Promise(r => setTimeout(r, 1200)) // de a una, para no abusar de Wikimedia
    }
    trabajando = false
  }

  // Fotos de WhatsApp agrupadas por teléfono: { '3511234567': [id, id, ...] }
  // Orden de las fotos del cliente: primero el frente (portada), después costados, atrás, interior y el resto
  const ORDEN_VISTA = `CASE vista WHEN 'frente' THEN 0 WHEN 'costado' THEN 1 WHEN 'atras' THEN 2 WHEN 'interior' THEN 3
    WHEN 'tablero' THEN 4 WHEN 'motor' THEN 5 WHEN 'baul' THEN 6 WHEN 'detalle' THEN 7 ELSE 8 END`
  // Devuelve { auto: {stock_id: [ids]}, tel: {telefono: [ids]} }. "tel" son las fotos viejas que no tienen auto asignado.
  async function fotosWA() {
    const r = await pool.query(`SELECT id, telefono, stock_id FROM market_fotos WHERE estado='ok' ORDER BY telefono, ${ORDEN_VISTA}, id`)
    // Cuántos autos activos tiene cada teléfono: las fotos sin auto asignado solo se muestran si el cliente tiene UN auto
    const c = await pool.query(`SELECT RIGHT(regexp_replace(COALESCE(telefono,''),'\\D','','g'),10) AS t, COUNT(*)::int AS n FROM stock WHERE ${filtro()} GROUP BY 1`)
    const m = { auto: {}, tel: {}, autosTel: {} }
    for (const x of c.rows) m.autosTel[x.t] = x.n
    for (const x of r.rows) {
      if (x.stock_id) (m.auto[x.stock_id] = m.auto[x.stock_id] || []).push(x.id)
      else (m.tel[x.telefono] = m.tel[x.telefono] || []).push(x.id)
    }
    return m
  }
  const baseUrl = req => (req.headers['x-forwarded-proto'] || req.protocol) + '://' + req.get('host')

  function publico(row, wa, base, pf) {
    let fotos = fotosDe(row)
    const t = telNorm(row.telefono)
    const ids = wa && ((wa.auto && wa.auto[row.id]) || (t && wa.tel && wa.autosTel && wa.autosTel[t] === 1 && wa.tel[t]))
    if (!fotos.length && ids) fotos = ids.slice(0, 12).map(id => `${base}/api/market/foto/${id}`)
    if (!fotos.length && pf && pf[row.id]) fotos = pf[row.id].slice(0, 8).map(id => `${base}/api/proveedor/foto/${id}`) // fotos de la lista del proveedor
    const ref = !fotos.length && refActivo() ? (cache.get(claveRef(row.marca, row.modelo)) || []) : []
    if (!fotos.length && refActivo() && !cache.has(claveRef(row.marca, row.modelo))) encolar(row)
    return {
      id: row.id,
      marca: row.marca || '',
      modelo: row.modelo || '',
      version: row.version || '',
      anio: row.anio || '',
      km: Number(row.km) || 0,
      color: row.color || '',
      reservado: /reserv/i.test(row.estado || ''),
      fotos,
      fotos_reales: fotos.length > 0,
      ref,                      // fotos del modelo (nivel 'modelo') o del tipo de vehículo (nivel 'tipo'), con autor y licencia
      tipo: esMoto(row.marca, row.modelo, row.version) ? 'moto' : 'auto',
      nuevo: row.created_at ? (Date.now() - new Date(row.created_at).getTime()) < 7 * 864e5 : false,
      referencia: row.ref_proveedor || String(row.id), // la que se busca en Ruthina
      // Descripción pública: la de proveedores y la que arma ARA con lo que contó el dueño (sin precio ni datos personales)
      descripcion: row.origen === 'proveedor' || row.origen === 'ara' ? String(row.descripcion || '').slice(0, 1500) : ''
    }
  }

  const filtro = () => {
    let w = `COALESCE(estado,'') !~* 'vendid|baja'`
    if (process.env.MARKET_SOLO_TUTU === '1') w += ` AND COALESCE(origen,'') <> 'grupo'`
    return w
  }
  const conClave = req => {
    const clave = process.env.MARKET_KEY || process.env.IMPORT_KEY
    return clave && req.headers['x-market-key'] === clave
  }

  app.get('/api/market/autos', async (req, res) => {
    try {
      await listo
      if (prov) await prov.listo // columnas ref_proveedor / descripcion
      const r = await pool.query(`SELECT ${CAMPOS_PUBLICOS} FROM stock WHERE ${filtro()} ORDER BY created_at DESC NULLS LAST, marca, modelo`)
      const wa = await fotosWA().catch(() => ({})), base = baseUrl(req)
      const pf = prov ? await prov.fotosPorAuto().catch(() => ({})) : {}
      res.set('Cache-Control', 'public, max-age=120')
      res.json({ whatsapp: process.env.MARKET_WHATSAPP || '5493515171111', autos: r.rows.map(x => publico(x, wa, base, pf)), buscando: cola.size })
    } catch (e) { console.error('Market autos:', e.message); res.status(500).json({ error: 'No se pudo cargar el stock' }) }
  })

  app.get('/api/market/autos/:id', async (req, res) => {
    try {
      await listo
      if (prov) await prov.listo // columnas ref_proveedor / descripcion
      const r = await pool.query(`SELECT ${CAMPOS_PUBLICOS} FROM stock WHERE id=$1 AND ${filtro()}`, [parseInt(req.params.id) || 0])
      if (!r.rows.length) return res.status(404).json({ error: 'Auto no encontrado' })
      res.json(publico(r.rows[0], await fotosWA().catch(() => ({})), baseUrl(req), prov ? await prov.fotosPorAuto().catch(() => ({})) : {}))
    } catch (e) { res.status(500).json({ error: 'No se pudo cargar el auto' }) }
  })

  app.post('/api/market/fotos/:id', async (req, res) => {
    try {
      if (!conClave(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const fotos = (Array.isArray(req.body && req.body.fotos) ? req.body.fotos : [])
        .map(s => String(s).trim()).filter(s => /^https?:\/\//.test(s)).slice(0, 12)
      const r = await pool.query('UPDATE stock SET fotos=$1 WHERE id=$2 RETURNING id', [JSON.stringify(fotos), parseInt(req.params.id) || 0])
      if (!r.rowCount) return res.status(404).json({ error: 'Auto no encontrado' })
      res.json({ ok: true, id: r.rows[0].id, fotos: fotos.map(driveDirecto) })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // ── Filtro de fotos: solo vehículos ───────────────────────────────────────
  // Cada foto que llega por WhatsApp se mira con IA (Claude o Gemini). Solo se publica si es de un
  // auto, camioneta o moto (por fuera, por dentro, motor, tablero, baúl, detalles). Quedan afuera:
  // personas, selfies, documentos (DNI, cédula, título), capturas de pantalla, memes, fotos
  // íntimas o de cualquier otra cosa. Si la IA no está disponible, la foto espera (no se publica).
  //   MARKET_FILTRO=0            apagar el filtro (se publica todo, como antes)
  //   MARKET_VISION_MODEL        modelo de Claude (por defecto claude-haiku-5-5)
  //   GEMINI_API_KEY             alternativa si no hay ANTHROPIC_API_KEY
  const filtroActivo = () => process.env.MARKET_FILTRO !== '0'
  const PROMPT_FILTRO = 'Sos el filtro de fotos de una concesionaria de autos. Mirá la imagen y respondé SOLO un JSON, sin texto extra: ' +
    '{"vehiculo":true|false,"tipo":"exterior|interior|motor|tablero|baul|detalle|documento|persona|captura|otro",' +
    '"vista":"frente|costado|atras|interior|tablero|motor|baul|detalle|otro","motivo":"pocas palabras en español"}. ' +
    '"vista" es desde dónde está sacada: "frente" si se ve la trompa del vehículo (de frente o tres cuartos de frente, con los faros delanteros y la parrilla), ' +
    '"costado" si se ve de lado, "atras" si se ve la cola (de atrás o tres cuartos de atrás, con las luces traseras), "interior" asientos o habitáculo, ' +
    '"tablero" volante, tablero u odómetro, "motor", "baul", "detalle" un primer plano de una parte, "otro" si no es un vehículo. ' +
    '"vehiculo":true SOLO si la foto muestra de forma clara un auto, camioneta, utilitario o moto (o una parte: interior, tablero, motor, baúl, ruedas, ' +
    'detalle de carrocería, odómetro) y no hay nada inapropiado. "vehiculo":false si el protagonista es una persona o selfie, un documento (DNI, cédula, título, ' +
    'papeles, recibos), una captura de pantalla o chat, un meme, un producto, un animal, un paisaje o lugar sin vehículo, ' +
    'un dibujo o publicidad, o si hay desnudez, violencia o contenido sexual. Ante la duda, false.'
  function leerJson(t) {
    const m = String(t || '').match(/\{[\s\S]*\}/)
    if (!m) throw new Error('respuesta sin JSON')
    const j = JSON.parse(m[0])
    const VISTAS = ['frente', 'costado', 'atras', 'interior', 'tablero', 'motor', 'baul', 'detalle', 'otro']
    const vista = String(j.vista || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
    return { vehiculo: j.vehiculo === true || j.vehiculo === 'true', tipo: String(j.tipo || ''), vista: VISTAS.includes(vista) ? vista : 'otro', motivo: String(j.motivo || '').slice(0, 120) }
  }
  async function clasificar(buf, mime) {
    if (buf.length > 4.5 * 1024 * 1024) return { revisar: true, motivo: 'foto muy pesada para la IA: revisar a mano' }
    const b64 = buf.toString('base64')
    if (process.env.ANTHROPIC_API_KEY) {
      const r = await fetch(process.env.MARKET_VISION_URL || 'https://api.anthropic.com/v1/messages', {
        method: 'POST', timeout: 30000,
        headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model: process.env.MARKET_VISION_MODEL || 'claude-haiku-5-5', max_tokens: 150, messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }, { type: 'text', text: PROMPT_FILTRO }] }] })
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error('Claude ' + r.status + ' ' + ((d.error && d.error.message) || ''))
      return leerJson((d.content || []).map(c => c.text || '').join(''))
    }
    if (process.env.GEMINI_API_KEY) {
      const modelo = process.env.MARKET_VISION_MODEL_GEMINI || 'gemini-2.5-flash'
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent?key=${process.env.GEMINI_API_KEY}`, {
        method: 'POST', timeout: 30000, headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: mime, data: b64 } }, { text: PROMPT_FILTRO }] }], generationConfig: { temperature: 0 } })
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error('Gemini ' + r.status + ' ' + ((d.error && d.error.message) || ''))
      return leerJson((((d.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join(''))
    }
    throw new Error('falta ANTHROPIC_API_KEY o GEMINI_API_KEY para mirar las fotos')
  }
  // Mira una foto guardada y le pone estado: ok / rechazada / revisar (a mano) / pendiente (reintenta)
  async function revisarFoto(id) {
    const r = await pool.query(`SELECT mime, data, intentos FROM market_fotos WHERE id=$1`, [id])
    if (!r.rows.length) return 'inexistente'
    if (!filtroActivo()) { await pool.query(`UPDATE market_fotos SET estado='ok', motivo='filtro apagado' WHERE id=$1`, [id]); return 'ok' }
    try {
      const v = await clasificar(r.rows[0].data, r.rows[0].mime)
      const estado = v.revisar ? 'revisar' : v.vehiculo ? 'ok' : 'rechazada'
      await pool.query(`UPDATE market_fotos SET estado=$2, motivo=$3, vista=$4 WHERE id=$1`, [id, estado, (v.tipo ? v.tipo + ': ' : '') + (v.motivo || ''), v.vista || null])
      if (estado === 'rechazada') console.log(`🚫 Market: foto ${id} rechazada (${v.tipo}: ${v.motivo})`)
      return estado
    } catch (e) {
      const n = (r.rows[0].intentos || 0) + 1
      await pool.query(`UPDATE market_fotos SET intentos=$2, motivo=$3, estado=$4 WHERE id=$1`, [id, n, 'error IA: ' + e.message.slice(0, 100), n >= 6 ? 'revisar' : 'pendiente'])
      console.error('Market filtro foto', id, e.message)
      return 'pendiente'
    }
  }
  // Cada 2 minutos revisa las pendientes (las que quedaron de antes y las que fallaron)
  let revisando = false
  async function revisarPendientes() {
    if (revisando) return
    revisando = true
    try {
      const r = await pool.query(`SELECT id FROM market_fotos WHERE estado='pendiente' ORDER BY id LIMIT 8`)
      for (const x of r.rows) { await revisarFoto(x.id); await new Promise(z => setTimeout(z, 600)) }
      if (r.rows.length) console.log(`🔎 Market: revisadas ${r.rows.length} foto(s) pendientes`)
      // Fotos publicadas de antes, sin ángulo: se les pone el ángulo (sin cambiar si se publican o no)
      const sv = await pool.query(`SELECT id, mime, data FROM market_fotos WHERE estado='ok' AND vista IS NULL ORDER BY id LIMIT 8`)
      for (const x of sv.rows) {
        try {
          const v = await clasificar(x.data, x.mime)
          await pool.query(`UPDATE market_fotos SET vista=$2 WHERE id=$1`, [x.id, v.revisar ? 'otro' : (v.vista || 'otro')])
        } catch (e) { console.error('Market vista', x.id, e.message) }   // queda sin ángulo y se reintenta en la próxima vuelta
        await new Promise(z => setTimeout(z, 600))
      }
      if (sv.rows.length) console.log(`📐 Market: ángulo puesto a ${sv.rows.length} foto(s) (el frente va de portada)`)
    } catch (e) { console.error('Market revisarPendientes:', e.message) } finally { revisando = false }
  }
  setTimeout(revisarPendientes, 20000)
  setInterval(revisarPendientes, 2 * 60 * 1000)

  // Foto que mandó un cliente por WhatsApp (la sube el bot de venta/consignación o el CRM)
  app.post('/api/market/fotos-wa', async (req, res) => {
    try {
      if (!conClave(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const tel = telNorm(req.body && req.body.telefono)
      const stockId = parseInt(req.body && req.body.stock_id) || null
      const mime = String((req.body && req.body.mime) || 'image/jpeg').split(';')[0]
      const b64 = String((req.body && req.body.base64) || '').replace(/^data:[^,]+,/, '')
      if (tel.length < 8) return res.status(400).json({ error: 'Falta el teléfono' })
      if (!/^image\/(jpeg|png|webp)$/.test(mime)) return res.status(400).json({ error: 'Solo fotos jpg, png o webp' })
      const buf = Buffer.from(b64, 'base64')
      if (buf.length < 2000 || buf.length > 8 * 1024 * 1024) return res.status(400).json({ error: 'Foto vacía o de más de 8 MB' })
      const hash = require('crypto').createHash('sha1').update(buf).digest('hex')
      // Ya estaba subida: si viene con auto, se pasa a ese auto (así se corrigen fotos que quedaron en el auto equivocado)
      const ya = await pool.query(`SELECT id, estado, stock_id FROM market_fotos WHERE telefono=$1 AND hash=$2`, [tel, hash])
      if (ya.rows.length) {
        const f = ya.rows[0]
        const okAuto = stockId && f.stock_id !== stockId && (await pool.query(`SELECT 1 FROM stock WHERE id=$1 AND RIGHT(regexp_replace(COALESCE(telefono,''),'\\D','','g'),10)=$2`, [stockId, tel])).rowCount
        if (okAuto) await pool.query(`UPDATE market_fotos SET stock_id=$2 WHERE id=$1`, [f.id, stockId])
        return res.json({ ok: true, id: f.id, repetida: true, movida: !!okAuto, estado: f.estado })
      }
      const n = stockId
        ? await pool.query(`SELECT COUNT(*)::int AS n FROM market_fotos WHERE stock_id=$1 AND estado IN ('ok','pendiente')`, [stockId])
        : await pool.query(`SELECT COUNT(*)::int AS n FROM market_fotos WHERE telefono=$1 AND stock_id IS NULL AND estado IN ('ok','pendiente')`, [tel])
      if (n.rows[0].n >= 15) return res.json({ ok: true, ignorada: 'ya hay 15 fotos de este auto' })
      const r = await pool.query(`INSERT INTO market_fotos (telefono, mime, data, hash, estado, stock_id) VALUES ($1,$2,$3,$4,'pendiente',$5)
        ON CONFLICT (telefono, hash) DO NOTHING RETURNING id`, [tel, mime, buf, hash, stockId])
      if (!r.rows.length) return res.json({ ok: true, id: null, repetida: true })
      const estado = await revisarFoto(r.rows[0].id)
      res.json({ ok: true, id: r.rows[0].id, repetida: false, estado, filtrada: estado === 'rechazada' })
    } catch (e) { console.error('Market fotos-wa:', e.message); res.status(500).json({ error: e.message }) }
  })

  // ── Autos que carga ARA (CRM) ─────────────────────────────────────────────
  // POST /api/market/auto-wa {stock_id?, telefono, marca, modelo, version, anio, km, color, precio, moneda, notas, ubicacion}
  // Con stock_id (y el mismo teléfono) actualiza ESE auto; sin stock_id crea uno nuevo. Nunca pisa un auto
  // de otro dueño aunque sea la misma marca, modelo y año (eso hacía /api/stock).
  app.post('/api/market/auto-wa', async (req, res) => {
    try {
      if (!conClave(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const b = req.body || {}
      const tel = telNorm(b.telefono)
      if (tel.length < 8) return res.status(400).json({ error: 'Falta el teléfono' })
      if (!b.modelo) return res.status(400).json({ error: 'Falta el modelo' })
      // La descripción es pública: se le sacan números de teléfono y montos por si se coló alguno
      const desc = String(b.descripcion || '').replace(/(\+?\d[\d\s-]{6,}\d)/g, '').replace(/(u\$s|usd|\$)\s*[\d.,]+(\s*(mil|millones?|k))?/gi, '').replace(/[ \t]+/g, ' ').trim().slice(0, 1500)
      const v = [b.marca || 'Sin especificar', b.modelo, b.version || '', String(b.anio || ''), Number(b.km) || 0, b.color || '',
        String(b.precio || ''), b.moneda === 'USD' ? 'USD' : 'ARS', b.notas || '', b.ubicacion || '', String(b.telefono || tel), desc]
      const id = parseInt(b.stock_id) || 0
      if (id) {
        // Lo que viene vacío (o km en 0) no pisa lo que ya estaba cargado
        const u = await pool.query(`UPDATE stock SET marca=CASE WHEN $1 NOT IN ('','Sin especificar') THEN $1 ELSE marca END, modelo=COALESCE(NULLIF($2,''),modelo),
          version=COALESCE(NULLIF($3,''),version), anio=COALESCE(NULLIF($4,''),anio), km=CASE WHEN $5 > 0 THEN $5 ELSE km END, color=COALESCE(NULLIF($6,''),color),
          precio=COALESCE(NULLIF($7,''),precio), moneda=CASE WHEN $7 <> '' THEN $8 ELSE moneda END, notas=COALESCE(NULLIF($9,''),notas),
          ubicacion=COALESCE(NULLIF($10,''),ubicacion), telefono=$11, descripcion=COALESCE(NULLIF($12,''),descripcion), updated_at=NOW() WHERE id=$13 AND RIGHT(regexp_replace(COALESCE(telefono,''),'\\D','','g'),10)=$14
          AND COALESCE(estado,'') !~* 'vendid|baja' RETURNING id`, [...v, id, tel])
        if (u.rowCount) return res.json({ ok: true, id, accion: 'actualizado' })
      }
      const r = await pool.query(`INSERT INTO stock (marca, modelo, version, anio, km, color, precio, moneda, notas, ubicacion, telefono, descripcion, estado, origen)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'A revisar','ara') RETURNING id`, v)
      res.json({ ok: true, id: r.rows[0].id, accion: 'guardado' })
    } catch (e) { console.error('Market auto-wa:', e.message); res.status(500).json({ error: e.message }) }
  })

  // Fotos y autos de un cliente (para el CRM): GET /api/market/fotos-wa/de/:tel
  app.get('/api/market/fotos-wa/de/:tel', async (req, res) => {
    try {
      if (!claveQuery(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const tel = telNorm(req.params.tel)
      const a = await pool.query(`SELECT id, marca, modelo, version, anio, km, estado FROM stock
        WHERE RIGHT(regexp_replace(COALESCE(telefono,''),'\\D','','g'),10)=$1 AND COALESCE(estado,'') !~* 'vendid|baja' ORDER BY id`, [tel])
      const f = await pool.query(`SELECT id, estado, motivo, vista, stock_id, creado FROM market_fotos WHERE telefono=$1 ORDER BY stock_id NULLS FIRST, ${ORDEN_VISTA}, id`, [tel])
      res.json({ ok: true, autos: a.rows.map(x => ({ id: x.id, auto: [x.marca, x.modelo, x.version, x.anio].filter(Boolean).join(' '), km: x.km, estado: x.estado })), fotos: f.rows })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })
  // Borrar una foto para siempre: POST /api/market/fotos-wa/:id/borrar
  app.post('/api/market/fotos-wa/:id/borrar', async (req, res) => {
    try {
      if (!claveQuery(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const r = await pool.query(`DELETE FROM market_fotos WHERE id=$1 RETURNING id`, [parseInt(req.params.id) || 0])
      res.json({ ok: !!r.rowCount, error: r.rowCount ? undefined : 'No existe esa foto' })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })
  // Pasar todas las fotos sin auto asignado de un cliente a uno de sus autos: POST /api/market/fotos-wa/asignar-sueltas {telefono, stock_id}
  app.post('/api/market/fotos-wa/asignar-sueltas', async (req, res) => {
    try {
      if (!claveQuery(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const tel = telNorm(req.body && req.body.telefono), sid = parseInt(req.body && req.body.stock_id) || 0
      const a = await pool.query(`SELECT 1 FROM stock WHERE id=$1 AND RIGHT(regexp_replace(COALESCE(telefono,''),'\\D','','g'),10)=$2`, [sid, tel])
      if (!a.rowCount) return res.status(400).json({ error: 'Ese auto no es de ese cliente' })
      const r = await pool.query(`UPDATE market_fotos SET stock_id=$1 WHERE telefono=$2 AND stock_id IS NULL RETURNING id`, [sid, tel])
      res.json({ ok: true, asignadas: r.rowCount })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })
  // Pasar una foto a otro auto del mismo cliente: POST /api/market/fotos-wa/:id/asignar {stock_id}
  app.post('/api/market/fotos-wa/:id/asignar', async (req, res) => {
    try {
      if (!claveQuery(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const sid = parseInt(req.body && req.body.stock_id) || null
      const r = await pool.query(`UPDATE market_fotos f SET stock_id=$2 WHERE f.id=$1 AND ($2::int IS NULL OR EXISTS (SELECT 1 FROM stock s
        WHERE s.id=$2 AND RIGHT(regexp_replace(COALESCE(s.telefono,''),'\\D','','g'),10)=f.telefono)) RETURNING id`, [parseInt(req.params.id) || 0, sid])
      res.json({ ok: !!r.rowCount, error: r.rowCount ? undefined : 'No existe esa foto o ese auto no es del mismo cliente' })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // Las fotos que no están aprobadas solo las ve quien tiene la clave (pantalla de revisión)
  const claveQuery = req => conClave(req) || (process.env.MARKET_KEY || process.env.IMPORT_KEY) && req.query.clave === (process.env.MARKET_KEY || process.env.IMPORT_KEY)
  app.get('/api/market/foto/:id', async (req, res) => {
    try {
      const r = await pool.query(`SELECT mime, data, estado FROM market_fotos WHERE id=$1`, [parseInt(req.params.id) || 0])
      if (!r.rows.length) return res.status(404).end()
      if (r.rows[0].estado !== 'ok' && !claveQuery(req)) return res.status(404).end()
      res.set('Content-Type', r.rows[0].mime)
      res.set('Cache-Control', r.rows[0].estado === 'ok' ? 'public, max-age=2592000, immutable' : 'private, no-store')
      res.send(r.rows[0].data)
    } catch (e) { res.status(500).end() }
  })

  // Pantalla de revisión: /api/market/fotos-wa/revision?clave=MARKET_KEY
  app.get('/api/market/fotos-wa/revision', async (req, res) => {
    try {
      if (!claveQuery(req)) return res.status(401).send('Clave incorrecta: agregá ?clave=TU_MARKET_KEY')
      const c = await pool.query(`SELECT estado, COUNT(*)::int n FROM market_fotos GROUP BY estado`)
      const r = await pool.query(`SELECT id, telefono, estado, motivo FROM market_fotos WHERE estado <> 'ok' ORDER BY id DESC LIMIT 120`)
      const k = encodeURIComponent(req.query.clave)
      const esc = t => String(t || '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
      res.set('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fotos del Market</title>
<style>body{font:14px system-ui;margin:16px;background:#f5f5f5}h1{font-size:18px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px}.c{background:#fff;border-radius:10px;padding:8px;box-shadow:0 1px 3px #0002}.c img{width:100%;height:140px;object-fit:cover;border-radius:6px}.m{font-size:12px;color:#555;margin:4px 0;min-height:30px}button{padding:6px 10px;border:0;border-radius:6px;cursor:pointer;font-weight:600}.a{background:#16a34a;color:#fff}.r{background:#dc2626;color:#fff}.e{display:inline-block;font-size:11px;padding:2px 6px;border-radius:5px;background:#eee}</style>
<h1>Fotos del Market · ${c.rows.map(x => x.estado + ': ' + x.n).join(' · ')}</h1>
<p>Acá están las fotos que la IA no aprobó (o que esperan revisión). Aprobá las que sí son de un auto; se publican en el Market.</p>
<div class="g">${r.rows.map(x => `<div class="c" id="f${x.id}"><img src="/api/market/foto/${x.id}?clave=${k}" loading="lazy"><div class="m"><span class="e">${esc(x.estado)}</span> ${esc(x.telefono)}<br>${esc(x.motivo)}</div>
<button class="a" onclick="d(${x.id},'aprobar')">Aprobar</button> <button class="r" onclick="d(${x.id},'rechazar')">Rechazar</button></div>`).join('') || '<p>No hay fotos para revisar ✅</p>'}</div>
<script>function d(id,a){fetch('/api/market/fotos-wa/'+id+'/'+a+'?clave=${k}',{method:'POST'}).then(r=>r.json()).then(j=>{if(j.ok)document.getElementById('f'+id).remove();else alert(j.error)})}</script>`)
    } catch (e) { res.status(500).send(e.message) }
  })
  for (const [accion, estado] of [['aprobar', 'ok'], ['rechazar', 'rechazada']]) {
    app.post('/api/market/fotos-wa/:id/' + accion, async (req, res) => {
      try {
        if (!claveQuery(req)) return res.status(401).json({ error: 'Clave incorrecta' })
        const r = await pool.query(`UPDATE market_fotos SET estado=$2, motivo=COALESCE(motivo,'') || ' (manual)' WHERE id=$1 RETURNING id`, [parseInt(req.params.id) || 0, estado])
        res.json({ ok: !!r.rowCount, error: r.rowCount ? undefined : 'No existe esa foto' })
      } catch (e) { res.status(500).json({ error: e.message }) }
    })
  }
  // Volver a pasar el filtro por todas las fotos (por ejemplo después de cambiar de modelo): POST ?todas=1
  app.post('/api/market/fotos-wa/revisar', async (req, res) => {
    try {
      if (!claveQuery(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const r = await pool.query(req.query.todas === '1'
        ? `UPDATE market_fotos SET estado='pendiente', intentos=0 RETURNING id`
        : `UPDATE market_fotos SET estado='pendiente', intentos=0 WHERE estado IN ('revisar','pendiente') RETURNING id`)
      setTimeout(revisarPendientes, 500)
      res.json({ ok: true, a_revisar: r.rowCount })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // Marcar una foto de referencia como incorrecta: se saca y no vuelve a elegirse
  app.post('/api/market/ref/descartar', async (req, res) => {
    try {
      if (!conClave(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const { marca, modelo, url } = req.body || {}
      const k = claveRef(marca, modelo)
      const d = await pool.query(`SELECT fotos, descartadas FROM market_ref WHERE clave=$1`, [k])
      const fotos = d.rows.length ? JSON.parse(d.rows[0].fotos || '[]').filter(f => f.url !== url) : []
      const desc = [...new Set([...(d.rows.length ? JSON.parse(d.rows[0].descartadas || '[]') : []), url])]
      await pool.query(`INSERT INTO market_ref (clave, fotos, descartadas) VALUES ($1,$2,$3)
        ON CONFLICT (clave) DO UPDATE SET fotos=EXCLUDED.fotos, descartadas=EXCLUDED.descartadas`, [k, JSON.stringify(fotos), JSON.stringify(desc)])
      cache.set(k, fotos)
      if (!fotos.length) { cache.delete(k); encolar({ marca, modelo }) } // busca otra
      res.json({ ok: true, fotos })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // Volver a buscar un modelo (o todos, con {} vacío)
  app.post('/api/market/ref/rebuscar', async (req, res) => {
    try {
      if (!conClave(req)) return res.status(401).json({ error: 'Clave incorrecta' })
      const { marca, modelo } = req.body || {}
      if (marca && modelo) { const k = claveRef(marca, modelo); cache.delete(k); encolar({ marca, modelo }) }
      else { cache.clear(); await pool.query(`UPDATE market_ref SET fotos='[]', buscado_en=NOW() - interval '30 days'`) }
      res.json({ ok: true })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  app.get('/api/market/ref/estado', async (req, res) => {
    await listo
    const con = [...cache.values()].filter(f => f.length).length
    res.json({ activo: refActivo(), modelos_con_foto: con, modelos_sin_foto: cache.size - con, en_cola: cola.size })
  })

  app.get('/market', (req, res) => res.sendFile(path.join(__dirname, 'public', 'market.html')))
}
