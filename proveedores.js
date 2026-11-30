// ═══════════════════════════════════════════════════════════════════════════
//  LISTAS DE PROVEEDORES -> stock de Ruthina + Tutu Market
//
//  Página de admin: /proveedores  (pide MARKET_KEY)
//  Pueden convivir VARIAS listas. Cada lista se identifica por su nombre (stock.proveedor).
//  1. Se sube la lista (CSV o Excel) con un nombre. Si ya existe una lista con ese nombre,
//     los autos se AGREGAN a esa lista (las referencias que ya estaban no se duplican). Nunca se borra nada al subir.
//  2. Se suben los ZIP de fotos eligiendo la lista: cada foto se une a su auto por la referencia
//     que aparece en la carpeta o en el nombre del archivo.
//  3. Una lista se borra SOLO desde "Borrar lista", eligiéndola y escribiendo su nombre exacto.
//  Cada auto conserva la referencia del proveedor (stock.ref_proveedor): se ve en el market
//  y se busca en Ruthina escribiendo solo ese número (buscarEnStock y /referencia).
//
//  Solo para listas que el proveedor autorizó a publicar. Se descartan las filas copiadas
//  de Mercado Libre (referencias MLA..., links o fotos de mercadolibre / mlstatic).
//
//    GET  /api/proveedor/listas                                      -> listas cargadas (nombre, autos, fotos, fecha)
//    POST /api/proveedor/autos     {proveedor, autorizado, autos:[...]} (de a 500) -> agrega autos a esa lista
//    POST /api/proveedor/fotos     {lista, items:[{ref, orden, base64}]} -> carga fotos
//    GET  /api/proveedor/refs?lista=                                 -> referencias de una lista
//    POST /api/proveedor/borrar    {lista, confirmar}                -> borra esa lista (confirmar = nombre exacto)
//    GET  /api/proveedor/ref/:ref                                    -> un auto completo (con precio)
//    GET  /api/proveedor/foto/:id                                    -> sirve una foto (público)
//  Todas menos /foto piden el header x-market-key.
// ═══════════════════════════════════════════════════════════════════════════
const path = require('path')

const ES_ML = /mercadolibre|mlstatic|mercadolivre/i
const REF_ML = /^ML[A-Z]-?\d{6,}$/i
const MAX_FOTOS = 8
const limpio = (v, n = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n)
const normRef = v => String(v == null ? '' : v).trim().replace(/\s+/g, '').toUpperCase().slice(0, 60)

module.exports = function (app, pool) {
  const listo = (async () => {
    // Al arrancar, server.js crea la tabla stock en paralelo: esperar a que exista
    for (let i = 0; i < 20; i++) {
      const ok = await pool.query(`SELECT 1 FROM stock LIMIT 1`).then(() => true).catch(() => false)
      if (ok) break
      await new Promise(r => setTimeout(r, 1500))
    }
    for (const q of [
      `ALTER TABLE stock ADD COLUMN IF NOT EXISTS fotos TEXT DEFAULT ''`,
      `ALTER TABLE stock ADD COLUMN IF NOT EXISTS ref_proveedor TEXT DEFAULT ''`,
      `ALTER TABLE stock ADD COLUMN IF NOT EXISTS proveedor TEXT DEFAULT ''`,
      `ALTER TABLE stock ADD COLUMN IF NOT EXISTS descripcion TEXT DEFAULT ''`,
      `CREATE INDEX IF NOT EXISTS stock_ref_proveedor ON stock (UPPER(ref_proveedor))`,
      `CREATE TABLE IF NOT EXISTS proveedor_fotos (id SERIAL PRIMARY KEY, stock_id INT NOT NULL, orden INT DEFAULT 0, mime TEXT DEFAULT 'image/jpeg', data BYTEA NOT NULL, creado TIMESTAMP DEFAULT NOW())`,
      `CREATE INDEX IF NOT EXISTS proveedor_fotos_stock ON proveedor_fotos (stock_id)`
    ]) await pool.query(q).catch(e => console.error('Proveedores:', e.message))
    console.log('✅ Proveedores: tablas listas')
  })()

  const conClave = req => {
    const clave = process.env.MARKET_KEY || process.env.IMPORT_KEY
    return clave && req.headers['x-market-key'] === clave
  }
  const guard = (req, res) => { if (!conClave(req)) { res.status(401).json({ error: 'Clave incorrecta' }); return false } return true }

  app.get('/proveedores', (req, res) => res.sendFile(path.join(__dirname, 'public', 'proveedores.html')))
  app.get('/referencia', (req, res) => res.sendFile(path.join(__dirname, 'public', 'referencia.html')))

  // Listas cargadas
  app.get('/api/proveedor/listas', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const r = await pool.query(`SELECT s.proveedor AS nombre, COUNT(DISTINCT s.id)::int AS autos, MAX(s.created_at) AS cargada,
          COUNT(DISTINCT f.stock_id)::int AS autos_con_fotos, COUNT(f.id)::int AS fotos
        FROM stock s LEFT JOIN proveedor_fotos f ON f.stock_id = s.id
        WHERE s.origen='proveedor' GROUP BY s.proveedor ORDER BY MAX(s.created_at) DESC`)
      res.json({ listas: r.rows })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // Borrar UNA lista: hay que mandar su nombre exacto dos veces (elegida y escrita)
  app.post('/api/proveedor/borrar', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const lista = String((req.body && req.body.lista) || '')
      if (!lista || req.body.confirmar !== lista) return res.status(400).json({ error: 'Para borrar hay que escribir el nombre exacto de la lista' })
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const f = await client.query(`DELETE FROM proveedor_fotos WHERE stock_id IN (SELECT id FROM stock WHERE origen='proveedor' AND proveedor=$1)`, [lista])
        const a = await client.query(`DELETE FROM stock WHERE origen='proveedor' AND proveedor=$1`, [lista])
        await client.query('COMMIT')
        if (!a.rowCount) return res.status(404).json({ error: 'No hay ninguna lista con ese nombre' })
        console.log(`[PROVEEDOR] Lista "${lista}" borrada: ${a.rowCount} autos y ${f.rowCount} fotos`)
        res.json({ ok: true, autos_borrados: a.rowCount, fotos_borradas: f.rowCount })
      } catch (e) { await client.query('ROLLBACK'); throw e } finally { client.release() }
    } catch (e) { console.error('[PROVEEDOR] borrar:', e.message); res.status(500).json({ error: e.message }) }
  })

  // 2) Autos de la lista (en tandas)
  app.post('/api/proveedor/autos', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const proveedor = limpio(req.body && req.body.proveedor, 80)
      if (!proveedor) return res.status(400).json({ error: 'Falta el nombre de la lista' })
      if (!(req.body && req.body.autorizado === true)) return res.status(400).json({ error: 'Falta confirmar que el proveedor autorizó publicar sus autos y fotos' })
      const autos = Array.isArray(req.body && req.body.autos) ? req.body.autos.slice(0, 1000) : []
      let insertados = 0, descartados_ml = 0, incompletos = 0, repetidos = 0
      const filas = []
      const vistos = new Set()
      for (const a of autos) {
        const ref = normRef(a.ref)
        const urls = (Array.isArray(a.fotos) ? a.fotos : []).map(u => limpio(u, 500)).filter(u => /^https?:\/\//.test(u))
        if (REF_ML.test(ref) || ES_ML.test(String(a.link || '')) || urls.some(u => ES_ML.test(u))) { descartados_ml++; continue }
        const marca = limpio(a.marca, 60), modelo = limpio(a.modelo, 80)
        if (!ref || !marca || !modelo) { incompletos++; continue }
        if (vistos.has(ref)) { repetidos++; continue }
        vistos.add(ref)
        filas.push([marca, modelo, limpio(a.version, 120), limpio(a.anio, 8), parseInt(String(a.km || '').replace(/\D/g, '')) || 0,
          limpio(a.color, 40), limpio(String(a.precio || '').replace(/[^\d.,]/g, ''), 30), limpio(a.moneda || 'ARS', 5).toUpperCase(),
          'Disponible', `Proveedor ${proveedor} · ref ${ref}`, 'proveedor', limpio(a.ubicacion, 120) || `Proveedor: ${proveedor}`,
          ref, proveedor, limpio(a.descripcion, 3000), JSON.stringify(urls.slice(0, MAX_FOTOS))])
      }
      // No duplicar referencias que ya están en esta misma lista (otra tanda o una carga anterior con el mismo nombre)
      if (filas.length) {
        const ya = await pool.query(`SELECT UPPER(ref_proveedor) AS r FROM stock WHERE origen='proveedor' AND proveedor=$2 AND UPPER(ref_proveedor) = ANY($1)`, [filas.map(f => f[12]), proveedor])
        const existentes = new Set(ya.rows.map(x => x.r))
        const nuevas = filas.filter(f => !existentes.has(f[12]))
        repetidos += filas.length - nuevas.length
        const cols = 'marca,modelo,version,anio,km,color,precio,moneda,estado,notas,origen,ubicacion,ref_proveedor,proveedor,descripcion,fotos'
        for (let i = 0; i < nuevas.length; i += 200) {
          const lote = nuevas.slice(i, i + 200)
          const vals = [], params = []
          lote.forEach((f, j) => { vals.push('(' + f.map((_, k) => '$' + (j * 16 + k + 1)).join(',') + ')'); params.push(...f) })
          const r = await pool.query(`INSERT INTO stock (${cols}) VALUES ${vals.join(',')}`, params)
          insertados += r.rowCount
        }
      }
      res.json({ ok: true, insertados, descartados_ml, incompletos, repetidos })
    } catch (e) { console.error('[PROVEEDOR] autos:', e.message); res.status(500).json({ error: e.message }) }
  })

  // 3) Fotos (ya achicadas en el navegador)
  app.post('/api/proveedor/fotos', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const lista = String((req.body && req.body.lista) || '')
      if (!lista) return res.status(400).json({ error: 'Falta elegir la lista de las fotos' })
      const items = Array.isArray(req.body && req.body.items) ? req.body.items.slice(0, 20) : []
      const refs = [...new Set(items.map(i => normRef(i.ref)).filter(Boolean))]
      const m = {}
      if (refs.length) {
        const r = await pool.query(`SELECT s.id, UPPER(s.ref_proveedor) AS ref, (SELECT COUNT(*)::int FROM proveedor_fotos f WHERE f.stock_id=s.id) AS n
          FROM stock s WHERE s.origen='proveedor' AND s.proveedor=$2 AND UPPER(s.ref_proveedor) = ANY($1)`, [refs, lista])
        for (const x of r.rows) m[x.ref] = x
      }
      let guardadas = 0, sin_auto = 0, tope = 0, invalidas = 0
      for (const it of items) {
        const auto = m[normRef(it.ref)]
        if (!auto) { sin_auto++; continue }
        if (auto.n >= MAX_FOTOS) { tope++; continue }
        const mime = /^image\/(jpeg|png|webp)$/.test(it.mime || '') ? it.mime : 'image/jpeg'
        const buf = Buffer.from(String(it.base64 || '').replace(/^data:[^,]+,/, ''), 'base64')
        if (buf.length < 1500 || buf.length > 3 * 1024 * 1024) { invalidas++; continue }
        await pool.query(`INSERT INTO proveedor_fotos (stock_id, orden, mime, data) VALUES ($1,$2,$3,$4)`, [auto.id, parseInt(it.orden) || 0, mime, buf])
        auto.n++; guardadas++
      }
      res.json({ ok: true, guardadas, sin_auto, tope, invalidas })
    } catch (e) { console.error('[PROVEEDOR] fotos:', e.message); res.status(500).json({ error: e.message }) }
  })

  app.get('/api/proveedor/estado', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const r = await pool.query(`SELECT COUNT(*)::int AS autos, MAX(proveedor) AS proveedor, MAX(created_at) AS cargada,
        (SELECT COUNT(*)::int FROM proveedor_fotos) AS fotos,
        (SELECT COUNT(DISTINCT stock_id)::int FROM proveedor_fotos) AS autos_con_fotos
        FROM stock WHERE origen='proveedor'`)
      res.json(r.rows[0])
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // Referencias cargadas (para que la página de fotos sepa a qué auto va cada foto)
  app.get('/api/proveedor/refs', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const r = await pool.query(`SELECT UPPER(ref_proveedor) AS r FROM stock WHERE origen='proveedor' AND proveedor=$1`, [String(req.query.lista || '')])
      res.json({ refs: r.rows.map(x => x.r) })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  // Buscar un auto por referencia (del proveedor o número de Ruthina): datos completos, con precio
  app.get('/api/proveedor/ref/:ref', async (req, res) => {
    if (!guard(req, res)) return
    try {
      await listo
      const ref = normRef(req.params.ref).replace(/^#/, '')
      const r = await pool.query(`SELECT id, marca, modelo, version, anio, km, color, precio, moneda, estado, ubicacion, origen, proveedor, ref_proveedor, descripcion, telefono, created_at
        FROM stock WHERE UPPER(ref_proveedor)=$1 OR id::text=$1 ORDER BY (UPPER(ref_proveedor)=$1) DESC LIMIT 5`, [ref])
      if (!r.rows.length) return res.status(404).json({ error: 'No hay ningún auto con esa referencia' })
      const ids = r.rows.map(x => x.id)
      const f = await pool.query(`SELECT id, stock_id FROM proveedor_fotos WHERE stock_id = ANY($1) ORDER BY stock_id, orden, id`, [ids])
      const fotos = {}; for (const x of f.rows) (fotos[x.stock_id] = fotos[x.stock_id] || []).push(`/api/proveedor/foto/${x.id}`)
      res.json({ autos: r.rows.map(x => ({ ...x, fotos: fotos[x.id] || [] })) })
    } catch (e) { res.status(500).json({ error: e.message }) }
  })

  app.get('/api/proveedor/foto/:id', async (req, res) => {
    try {
      const r = await pool.query(`SELECT mime, data FROM proveedor_fotos WHERE id=$1`, [parseInt(req.params.id) || 0])
      if (!r.rows.length) return res.status(404).end()
      res.set('Content-Type', r.rows[0].mime)
      res.set('Cache-Control', 'public, max-age=2592000, immutable')
      res.send(r.rows[0].data)
    } catch (e) { res.status(500).end() }
  })

  // Para market.js: fotos del proveedor por auto { stock_id: [ids] }
  async function fotosPorAuto() {
    const r = await pool.query(`SELECT id, stock_id FROM proveedor_fotos ORDER BY stock_id, orden, id`)
    const m = {}; for (const x of r.rows) (m[x.stock_id] = m[x.stock_id] || []).push(x.id)
    return m
  }
  return { fotosPorAuto, listo }
}
