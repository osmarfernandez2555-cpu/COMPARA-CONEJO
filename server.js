const express = require('express')
const cors = require('cors')
const fetch = require('node-fetch')
const path = require('path')
const { Pool } = require('pg')

const app = express()
app.use(cors())
app.use(express.json({ limit: '50mb' }))
// ── PostgreSQL ──────────────────────────────────────────────
const dbUrl = process.env.DATABASE_URL || process.env.DATABASE_PRIVATE_URL || process.env.POSTGRES_URL
const isInternal = (dbUrl || '').includes('railway.internal')
const pool = new Pool({
  connectionString: dbUrl,
  ssl: isInternal ? false : { rejectUnauthorized: false }
})

async function initDB() {
  try {
    await pool.query('SELECT 1')
    console.log('✅ PostgreSQL conectado OK')
  } catch(e) {
    console.error('❌ PostgreSQL NO conectado:', e.message)
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS stock (
      id SERIAL PRIMARY KEY,
      marca TEXT NOT NULL,
      modelo TEXT NOT NULL,
      version TEXT DEFAULT '',
      anio TEXT DEFAULT '',
      km INTEGER DEFAULT 0,
      color TEXT DEFAULT '',
      precio TEXT DEFAULT '',
      moneda TEXT DEFAULT 'ARS',
      estado TEXT DEFAULT 'Disponible',
      notas TEXT DEFAULT '',
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `)
  // Agregar columnas nuevas si no existen
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS vendedor TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS presupuesto TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS dni TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS tiene_permuta TEXT DEFAULT 'no'`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS auto_permuta TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS tiene_garantes TEXT DEFAULT 'no'`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS dni_garante TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS nombre_garante TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS calificacion TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS vendedor TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS observaciones TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS estado_lead TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS visita TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS motivo_perdida TEXT DEFAULT ''`).catch(()=>{})
  // Cuándo el vendedor (o Abel) tocó por primera vez el lead: separa "Nuevos" de "En gestión" en la lista de leads
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS gestionado_at TIMESTAMPTZ`).catch(()=>{})
  // Leads recalificados con el botón 🔄: van a la pestaña "Recalificados"
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS recalificado_at TIMESTAMPTZ`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS sexo_garante TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`UPDATE clientes_busqueda SET gestionado_at=COALESCE(updated_at,created_at,NOW()) WHERE gestionado_at IS NULL AND COALESCE(estado_lead,'') NOT IN ('','nuevo_lead')`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS bancos TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS monto_galicia TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS monto_bancor TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS monto_nacion TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS monto_santander TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS monto_mg TEXT DEFAULT ''`).catch(()=>{})
  for (const col of ['monto_decreditos','monto_bbva','gar_galicia','gar_bancor','gar_nacion','gar_santander','gar_decreditos','gar_bbva','gar_bancos','gar_cuil']) {
    await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS ${col} TEXT DEFAULT ''`).catch(()=>{})
  }
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS presupuesto TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS dni TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS tiene_permuta TEXT DEFAULT 'no'`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS auto_permuta TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS tiene_garantes TEXT DEFAULT 'no'`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS dni_garante TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS sexo TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE clientes_busqueda ADD COLUMN IF NOT EXISTS nombre_garante TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE stock ADD COLUMN IF NOT EXISTS telefono TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE stock ADD COLUMN IF NOT EXISTS origen TEXT DEFAULT ''`).catch(()=>{})
  await pool.query(`ALTER TABLE stock ADD COLUMN IF NOT EXISTS ubicacion TEXT DEFAULT 'Tutu Automotores'`).catch(()=>{})
  // Papelera: todo auto que se borra solo por antigüedad se guarda acá 90 días, para poder recuperarlo
  await pool.query(`CREATE TABLE IF NOT EXISTS stock_borrado (
    id INTEGER, marca TEXT, modelo TEXT, version TEXT, anio TEXT, km INTEGER, color TEXT, precio TEXT, moneda TEXT, estado TEXT, notas TEXT,
    created_at TIMESTAMP, updated_at TIMESTAMP, telefono TEXT, origen TEXT, ubicacion TEXT,
    borrado_en TIMESTAMP DEFAULT NOW(), motivo TEXT)`).catch(e => console.error('stock_borrado:', e.message))
  console.log('✅ DB lista')
}
initDB().catch(e => console.error('DB init error:', e.message))

console.log('=== RUTHINA SERVER ===')
console.log('ANTHROPIC_API_KEY:', !!process.env.ANTHROPIC_API_KEY)
console.log('DATABASE_URL:', !!process.env.DATABASE_URL)
console.log('DATABASE_URL valor:', (process.env.DATABASE_URL||'').substring(0, 60))
console.log('DATABASE_PRIVATE_URL:', !!process.env.DATABASE_PRIVATE_URL)
console.log('PGHOST:', process.env.PGHOST || 'no definido')

// ── Health check ────────────────────────────────────────────
app.get('/api/ping', async (req, res) => {
  let dbOk = false
  let dbMsg = 'no DATABASE_URL'
  if (process.env.DATABASE_URL) {
    try {
      await pool.query('SELECT 1')
      dbOk = true
      dbMsg = 'conectado'
    } catch(e) {
      dbMsg = e.message.substring(0, 80)
    }
  }
  res.json({ 
    ok: true, 
    key: !!process.env.ANTHROPIC_API_KEY, 
    db: dbOk,
    db_msg: dbMsg,
    db_url_presente: !!process.env.DATABASE_URL,
    internal: (process.env.DATABASE_URL||'').includes('railway.internal')
  })
})

// ── Stock: leer ─────────────────────────────────────────────
app.get('/api/stock', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM stock ORDER BY marca, modelo, anio')
    res.json(r.rows)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Stock: guardar / actualizar ──────────────────────────────
app.post('/api/stock', async (req, res) => {
  try {
    const { marca, modelo, version='', anio='', km=0, color='', precio='', moneda='ARS', estado='Disponible', notas='', ubicacion='Tutu Automotores', telefono='' } = req.body
    if (!marca || !modelo) return res.status(400).json({ error: 'Marca y modelo son requeridos' })

    // Buscar si ya existe
    const existe = await pool.query(
      'SELECT id FROM stock WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2) AND anio=$3',
      [marca, modelo, String(anio)]
    )

    if (existe.rows.length > 0) {
      await pool.query(
        'UPDATE stock SET version=$1,km=$2,color=$3,precio=$4,moneda=$5,estado=$6,notas=$7,ubicacion=$8,telefono=$9,updated_at=NOW() WHERE id=$10',
        [version, Number(km)||0, color, String(precio), moneda, estado, notas, ubicacion, telefono, existe.rows[0].id]
      )
      res.json({ ok: true, accion: 'actualizado' })
    } else {
      await pool.query(
        'INSERT INTO stock (marca,modelo,version,anio,km,color,precio,moneda,estado,notas,ubicacion,telefono) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
        [marca, modelo, version, String(anio), Number(km)||0, color, String(precio), moneda, estado, notas, ubicacion, telefono]
      )
      res.json({ ok: true, accion: 'guardado' })
    }
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Stock: importación automática (bot de grupos de WhatsApp) ──
// Distinto de /api/stock: acá el mismo auto de DISTINTOS vendedores se guarda por
// separado (la clave incluye la ubicación = nombre + teléfono de quien lo publica),
// y si el mismo vendedor lo vuelve a publicar se actualiza precio/km en vez de duplicar.
// Si definís IMPORT_KEY en las variables de Railway, el bot tiene que mandarla.
app.post('/api/stock/import', async (req, res) => {
  try {
    if (process.env.IMPORT_KEY && req.headers['x-import-key'] !== process.env.IMPORT_KEY) {
      return res.status(401).json({ error: 'No autorizado' })
    }
    const {
      marca, modelo, version='', anio='', km=0, color='', precio='', moneda='ARS',
      estado='Disponible', notas='', ubicacion='', telefono='', origen='grupo'
    } = req.body
    if (!marca || !modelo) return res.status(400).json({ error: 'Marca y modelo son requeridos' })
    if (!ubicacion) return res.status(400).json({ error: 'Ubicación requerida' })
    const kmNum = Number(km) || 0

    const existe = await pool.query(
      `SELECT id FROM stock
       WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2) AND anio=$3 AND LOWER(ubicacion)=LOWER($4)
         AND (COALESCE(km,0)=0 OR $5::int=0 OR km=$5::int)
         AND (COALESCE(version,'')='' OR $6='' OR LOWER(version)=LOWER($6))
       ORDER BY id LIMIT 1`,
      [marca, modelo, String(anio), ubicacion, kmNum, version]
    )

    if (existe.rows.length > 0) {
      await pool.query(
        `UPDATE stock SET
           version = COALESCE(NULLIF($1,''), version),
           km = CASE WHEN $2::int > 0 THEN $2::int ELSE km END,
           color = COALESCE(NULLIF($3,''), color),
           precio = COALESCE(NULLIF($4,''), precio),
           moneda = $5, estado = $6, notas = $7, telefono = COALESCE(NULLIF($8,''), telefono),
           updated_at = NOW()
         WHERE id = $9`,
        [version, kmNum, color, String(precio), moneda, estado, notas, telefono, existe.rows[0].id]
      )
      return res.json({ ok: true, accion: 'actualizado', id: existe.rows[0].id })
    }
    const ins = await pool.query(
      `INSERT INTO stock (marca,modelo,version,anio,km,color,precio,moneda,estado,notas,ubicacion,telefono,origen)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [marca, modelo, version, String(anio), kmNum, color, String(precio), moneda, estado, notas, ubicacion, telefono, origen]
    )
    res.json({ ok: true, accion: 'guardado', id: ins.rows[0].id })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Todo lo que se borra solo pasa primero por la papelera (tabla stock_borrado, 90 días).
const STOCK_COLS = 'id,marca,modelo,version,anio,km,color,precio,moneda,estado,notas,created_at,updated_at,telefono,origen,ubicacion'
async function stockArchivarYBorrar(where, params, motivo) {
  const r = await pool.query(
    `WITH del AS (DELETE FROM stock WHERE ${where} RETURNING ${STOCK_COLS})
     INSERT INTO stock_borrado (${STOCK_COLS}, motivo) SELECT ${STOCK_COLS}, $${params.length + 1} FROM del`,
    [...params, motivo])
  return r.rowCount
}
// Antigüedad máxima de CUALQUIER auto del stock. STOCK_MAX_DIAS (por defecto 90; 0 = no borrar nunca).
// STOCK_BASE_FECHA: 'carga' (por defecto, días desde que se cargó) o 'actualizacion' (días desde la última vez que se tocó o se volvió a publicar).
function stockFechaBase() { return (process.env.STOCK_BASE_FECHA || 'carga') === 'actualizacion' ? 'COALESCE(updated_at, created_at)' : 'created_at' }
function stockMaxDias() { const d = Number(process.env.STOCK_MAX_DIAS ?? 90); return d >= 1 ? d : 0 }

// Limpieza: los avisos cargados desde grupos que nadie volvió a publicar en N días
// se borran solos (se asume que ya se vendieron). Cambiable con STOCK_GRUPO_DIAS; 0 = no borrar nunca.
async function limpiarStockViejo() {
  try {
    const diasGrupo = Number(process.env.STOCK_GRUPO_DIAS ?? 21)
    if (diasGrupo >= 1) {
      const n = await stockArchivarYBorrar(`origen='grupo' AND COALESCE(updated_at, created_at) < NOW() - ($1 || ' days')::interval`, [String(diasGrupo)], `grupo: ${diasGrupo} días sin repostear`)
      if (n > 0) console.log(`[STOCK] Limpieza: ${n} avisos de grupos con más de ${diasGrupo} días sin repostear (guardados en la papelera)`)
    }
    const dias = stockMaxDias()
    if (dias) {
      // Primero vuelven a la base los autos que se borraron por antigüedad pero todavía NO cumplen el límite actual
      // (ej.: los que se archivaron cuando el límite era 30 días). Conservan su fecha original de carga.
      const rc = 'id,marca,modelo,version,anio,km,color,precio,moneda,estado,notas,created_at,updated_at,telefono,origen,ubicacion'
      const vuelven = await pool.query(
        `WITH rest AS (DELETE FROM stock_borrado b
           WHERE b.motivo LIKE 'más de % días en el stock' AND ${stockFechaBase()} >= NOW() - ($1 || ' days')::interval
             AND NOT EXISTS (SELECT 1 FROM stock s WHERE s.id = b.id)
           RETURNING ${rc})
         INSERT INTO stock (${rc}) SELECT ${rc} FROM rest ON CONFLICT (id) DO NOTHING`, [String(dias)])
      if (vuelven.rowCount > 0) console.log(`[STOCK] ${vuelven.rowCount} autos volvieron a la base: todavía no cumplen ${dias} días`)
      // Los autos de la lista del proveedor no vencen por antigüedad: se reemplazan solo cuando se sube una lista nueva (proveedores.js)
      const n = await stockArchivarYBorrar(`COALESCE(origen,'') <> 'proveedor' AND ${stockFechaBase()} < NOW() - ($1 || ' days')::interval`, [String(dias)], `más de ${dias} días en el stock`)
      if (n > 0) console.log(`[STOCK] Limpieza: ${n} autos con más de ${dias} días en el stock (guardados en la papelera 90 días)`)
    }
    await pool.query(`DELETE FROM stock_borrado WHERE borrado_en < NOW() - INTERVAL '90 days'`)
  } catch(e) { console.error('[STOCK] Error en limpieza:', e.message) }
}
setInterval(limpiarStockViejo, 6 * 60 * 60 * 1000)
setTimeout(limpiarStockViejo, 20 * 1000)   // al arrancar también: así vuelven enseguida los que se borraron con el límite viejo

// Ver qué se borraría en la próxima limpieza (no borra nada)
app.get('/api/stock/vencidos', async (req, res) => {
  try {
    const dias = stockMaxDias()
    if (!dias) return res.json({ activo: false, mensaje: 'STOCK_MAX_DIAS=0: no se borra nada por antigüedad' })
    const r = await pool.query(
      `SELECT id, marca, modelo, version, anio, ubicacion, origen, created_at, updated_at FROM stock
       WHERE ${stockFechaBase()} < NOW() - ($1 || ' days')::interval ORDER BY ${stockFechaBase()}`, [String(dias)])
    res.json({ activo: true, dias, base: process.env.STOCK_BASE_FECHA || 'carga', cantidad: r.rowCount, autos: r.rows })
  } catch(e) { res.status(500).json({ error: e.message }) }
})
// Recuperar lo que se borró solo en las últimas N horas (por defecto 48). Vuelven como recién cargados.
app.post('/api/stock/restaurar', async (req, res) => {
  try {
    if (process.env.IMPORT_KEY && req.headers['x-import-key'] !== process.env.IMPORT_KEY) return res.status(401).json({ error: 'No autorizado' })
    const horas = Math.min(Math.max(Number(req.body && req.body.horas) || 48, 1), 24 * 90)
    const cols = 'id,marca,modelo,version,anio,km,color,precio,moneda,estado,notas,telefono,origen,ubicacion'
    const r = await pool.query(
      `WITH rest AS (DELETE FROM stock_borrado WHERE borrado_en > NOW() - ($1 || ' hours')::interval RETURNING ${cols})
       INSERT INTO stock (${cols}) SELECT ${cols} FROM rest ON CONFLICT (id) DO NOTHING`, [String(horas)])
    res.json({ ok: true, restaurados: r.rowCount, horas })
  } catch(e) { res.status(500).json({ error: e.message }) }
})


// ── Stock: eliminar por ID ───────────────────────────────────
app.delete('/api/stock/:id', async (req, res) => {
  try {
    const { id } = req.params
    const r = await pool.query('DELETE FROM stock WHERE id=$1 RETURNING id', [parseInt(id)])
    if (r.rowCount === 0) return res.status(404).json({ error: 'Auto no encontrado' })
    res.json({ ok: true, id })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Stock: eliminar ──────────────────────────────────────────
app.delete('/api/stock', async (req, res) => {
  try {
    const { marca, modelo, anio } = req.body
    if (!marca || !modelo) return res.status(400).json({ error: 'Marca y modelo requeridos' })
    let q = 'DELETE FROM stock WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2)'
    let params = [marca, modelo]
    if (anio) { q += ' AND anio=$3'; params.push(String(anio)) }
    const r = await pool.query(q, params)
    res.json({ ok: true, eliminados: r.rowCount })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Chat proxy: inyecta stock de DB + procesa comandos ───────
// "hace 3 días · 7/9/2026" a partir de la fecha de carga (misma lógica que el Match del frontend)
function textoFechaCarga(fecha) {
  if (!fecha) return ''
  const d = new Date(fecha)
  if (isNaN(d.getTime())) return ''
  const diffMs = Date.now() - d.getTime()
  const dias = Math.floor(diffMs / 86400000)
  let rel
  if (dias <= 0) { const h = Math.floor(diffMs / 3600000); rel = h <= 0 ? 'recién cargado' : 'hace ' + h + (h === 1 ? ' hora' : ' horas') }
  else if (dias === 1) rel = 'hace 1 día'
  else if (dias < 30) rel = 'hace ' + dias + ' días'
  else if (dias < 365) { const m = Math.floor(dias / 30); rel = 'hace ' + m + (m === 1 ? ' mes' : ' meses') }
  else { const a = Math.floor(dias / 365); rel = 'hace ' + a + (a === 1 ? ' año' : ' años') }
  return rel + ' · ' + d.toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Cordoba' })
}

// ── Borrado de una lista por agencia + fecha de carga (con confirmación obligatoria) ──
// Paso 1: la IA pide [PREPARAR_BORRADO:{ubicacion,fecha}] → el servidor NO borra: cuenta, muestra
//         la lista y deja una marca invisible en el mensaje con lo que se va a borrar.
// Paso 2: si el siguiente mensaje del usuario es una confirmación, el servidor (sin pasar por la IA)
//         vuelve a contar, verifica que sea la misma cantidad y recién ahí borra.
const MARCA_BORRADO = /<!--BORRADO:([A-Za-z0-9+\/=]+)-->/
const CONFIRMA_BORRADO = /^\s*(?:s[ií][\s,]+)?(?:confirmo|confirmar|dale|ok|okey|borr[aá]los?|borrarlos?|elimin[aá]los?|eliminarlos?|borrar|eliminar)\s*[.!¡]*\s*$|^\s*s[ií]\s*[.!¡]*\s*$/i

function fechaISOArg(fecha) { // 'YYYY-MM-DD' según la hora de Argentina (la misma que ve el usuario)
  const d = new Date(fecha)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Cordoba' })
}
function normalizarFechaPedida(txt) { // acepta 2026-08-27, 27/8/2026, 27-8-26 → 'YYYY-MM-DD' ('' si no se entiende)
  const t = String(txt || '').trim()
  let y, m, d
  let mm = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (mm) { y = +mm[1]; m = +mm[2]; d = +mm[3] }
  else if ((mm = t.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/))) { d = +mm[1]; m = +mm[2]; y = +mm[3]; if (y < 100) y += 2000 }
  else return ''
  const f = new Date(Date.UTC(y, m - 1, d))
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return '' // 31/2, etc.
  return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0')
}
function fechaLegible(iso) { const [y, m, d] = iso.split('-').map(Number); return d + '/' + m + '/' + y }
function textoDeMensaje(m) {
  if (!m) return ''
  if (typeof m.content === 'string') return m.content
  if (Array.isArray(m.content)) return m.content.map(b => (b && b.type === 'text' ? b.text : '')).join('\n')
  return ''
}
async function buscarListaParaBorrar(ubicacion, fechaISO) {
  const patron = '%' + String(ubicacion).trim().replace(/[\\%_]/g, '\\$&') + '%'
  const r = await pool.query(
    `SELECT id, marca, modelo, version, anio, ubicacion, created_at FROM stock
     WHERE LOWER(COALESCE(ubicacion,'')) LIKE LOWER($1) ESCAPE '\\' ORDER BY ubicacion, marca, modelo, anio`, [patron])
  if (!fechaISO) return { filas: r.rows, todasDeLaAgencia: r.rows }
  return { filas: r.rows.filter(a => a.created_at && fechaISOArg(a.created_at) === fechaISO), todasDeLaAgencia: r.rows }
}
function armarVistaPreviaBorrado(ubicacion, fechaISO, filas, todasDeLaAgencia) {
  const cuando = fechaISO ? 'cargados el ' + fechaLegible(fechaISO) : 'de cualquier fecha de carga'
  if (!filas.length) {
    if (!todasDeLaAgencia.length) return 'No encontré ningún auto cuya ubicación contenga «' + ubicacion + '». No borré nada.'
    const porFecha = {}
    todasDeLaAgencia.forEach(a => { const f = a.created_at ? fechaLegible(fechaISOArg(a.created_at)) : 'sin fecha'; porFecha[f] = (porFecha[f] || 0) + 1 })
    return 'Hay autos de «' + ubicacion + '», pero ninguno cargado el ' + fechaLegible(fechaISO) + '. No borré nada.\n\nFechas de carga que tiene esa agencia:\n' +
      Object.entries(porFecha).map(([f, n]) => '• ' + f + ' — ' + n + (n === 1 ? ' auto' : ' autos')).join('\n')
  }
  const porUbic = {}
  filas.forEach(a => { const u = a.ubicacion || 'Tutu Automotores'; porUbic[u] = (porUbic[u] || 0) + 1 })
  const lineas = filas.slice(0, 40).map((a, i) => (i + 1) + '. ' + [a.marca, a.modelo, a.version].filter(Boolean).join(' ') + (a.anio ? ' | ' + a.anio : ''))
  let txt = '🗑️ **Esto es lo que se borraría** (' + filas.length + (filas.length === 1 ? ' auto' : ' autos') + ' ' + cuando + '):\n\n'
  txt += Object.entries(porUbic).map(([u, n]) => '📍 ' + u + ' — ' + n + (n === 1 ? ' auto' : ' autos')).join('\n') + '\n\n'
  txt += lineas.join('\n')
  if (filas.length > 40) txt += '\n... y ' + (filas.length - 40) + ' más'
  txt += '\n\n⚠️ Todavía **no borré nada**. Respondé **CONFIRMO** para borrarlos definitivamente (no se puede deshacer), o escribí cualquier otra cosa para cancelar.'
  const marca = Buffer.from(JSON.stringify({ u: ubicacion, f: fechaISO || '', n: filas.length }), 'utf8').toString('base64')
  return txt + '<!--BORRADO:' + marca + '-->'
}
async function procesarPreparacionBorrado(jsonTexto) {
  let cmd
  try { cmd = JSON.parse(jsonTexto) } catch (e) { return 'No pude entender el pedido de borrado. No borré nada.' }
  const ubicacion = String(cmd.ubicacion || '').trim()
  if (ubicacion.length < 3) return 'Necesito el nombre de la agencia (al menos 3 letras) para armar la lista. No borré nada.'
  let fechaISO = ''
  if (cmd.fecha) {
    fechaISO = normalizarFechaPedida(cmd.fecha)
    if (!fechaISO) return 'No entendí la fecha «' + cmd.fecha + '». Decime el día así: 27/8/2026. No borré nada.'
  }
  const { filas, todasDeLaAgencia } = await buscarListaParaBorrar(ubicacion, fechaISO)
  return armarVistaPreviaBorrado(ubicacion, fechaISO, filas, todasDeLaAgencia)
}
// Devuelve el texto de respuesta si el último mensaje confirma un borrado preparado; null si no aplica.
async function ejecutarBorradoConfirmado(messages) {
  if (!Array.isArray(messages) || messages.length < 2) return null
  const ultimo = messages[messages.length - 1], previo = messages[messages.length - 2]
  if (!ultimo || ultimo.role !== 'user' || !previo || previo.role !== 'assistant') return null
  const textoUsuario = textoDeMensaje(ultimo)
  if (textoUsuario.length > 40 || !CONFIRMA_BORRADO.test(textoUsuario)) return null
  const mm = textoDeMensaje(previo).match(MARCA_BORRADO)
  if (!mm) return null
  let pedido
  try { pedido = JSON.parse(Buffer.from(mm[1], 'base64').toString('utf8')) } catch (e) { return null }
  const ubicacion = String(pedido.u || '').trim()
  const fechaISO = pedido.f ? normalizarFechaPedida(pedido.f) : ''
  const esperado = Number(pedido.n)
  if (ubicacion.length < 3 || (pedido.f && !fechaISO) || !Number.isInteger(esperado) || esperado < 1) return null
  const { filas } = await buscarListaParaBorrar(ubicacion, fechaISO)
  if (filas.length === 0) return 'Esa lista ya no tiene autos (puede que ya se haya borrado). No borré nada más.'
  if (filas.length !== esperado) return '⚠️ La lista cambió desde que te la mostré (eran ' + esperado + ' y ahora son ' + filas.length + '). Por seguridad **no borré nada**. Pedime la lista de nuevo para revisarla.'
  const r = await pool.query('DELETE FROM stock WHERE id = ANY($1::int[])', [filas.map(a => a.id)])
  console.log('🗑️ Lista borrada: ' + r.rowCount + ' autos de «' + ubicacion + '»' + (fechaISO ? ' del ' + fechaISO : ''))
  return '✅ Listo: borré **' + r.rowCount + (r.rowCount === 1 ? ' auto' : ' autos') + '** de «' + ubicacion + '»' + (fechaISO ? ' cargados el ' + fechaLegible(fechaISO) : '') + '.'
}
function limpiarMarcasBorrado(messages) { // la IA no necesita ver la marca interna
  if (!Array.isArray(messages)) return messages
  const quitar = t => String(t).replace(/<!--BORRADO:[A-Za-z0-9+\/=]+-->/g, '')
  return messages.map(m => {
    if (typeof m.content === 'string') return { ...m, content: quitar(m.content) }
    if (Array.isArray(m.content)) return { ...m, content: m.content.map(b => (b && b.type === 'text' ? { ...b, text: quitar(b.text) } : b)) }
    return m
  })
}

app.post('/api/chat', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'API key no configurada en el servidor' })

  try {
    // ¿El usuario está confirmando un borrado que se le mostró en el mensaje anterior? Se resuelve acá, sin IA.
    const respuestaBorrado = await ejecutarBorradoConfirmado(req.body.messages)
    if (respuestaBorrado) {
      return res.json({ id: 'local-borrado', type: 'message', role: 'assistant', model: 'local', stop_reason: 'end_turn', content: [{ type: 'text', text: respuestaBorrado }] })
    }

    // Leer stock dinámico de la DB
    const stockRows = await pool.query('SELECT * FROM stock ORDER BY marca, modelo, anio')
    const stock = stockRows.rows

    let stockExtra = ''
    if (stock.length > 0) {
      const lineas = stock.map(a =>
        `• ${a.marca} ${a.modelo}${a.version ? ' '+a.version : ''} ${a.anio} | ` +
        `KM: ${Number(a.km).toLocaleString('es-AR')} | Color: ${a.color||'-'} | ` +
        `Precio: ${a.precio} ${a.moneda} | Ubicación: ${a.ubicacion||'Tutu Automotores'} | Estado: ${a.estado}${a.created_at ? ' | Cargado: '+textoFechaCarga(a.created_at) : ''}${a.notas ? ' | '+a.notas : ''}`
      ).join('\n')
      stockExtra = `\n\n== STOCK CARGADO POR EMPLEADOS (${stock.length} vehículos — PRIORIDAD ALTA) ==\n${lineas}\n== FIN STOCK EMPLEADOS ==\n\nIMPORTANTE: Siempre indicá la Ubicación de cada auto TAL CUAL aparece en los datos de arriba, copiándola literalmente — nunca la resumas, parafrasees ni la reemplaces por una descripción genérica como "(a revisar/tasar)". Si la Ubicación incluye un nombre de persona y/o un número de teléfono (por ejemplo, autos cargados desde el bot de WhatsApp), esos datos son importantes y SIEMPRE tienen que aparecer completos, nunca se omiten. NUNCA uses tablas markdown. Listá cada auto en una línea con formato: Marca Modelo Versión Año — KM: X — Precio: $ X — Ubicación: X (copiada literal) — Cargado: X (copiado literal, ej \"hace 3 días · 7/9/2026\"). La fecha de carga SÍ la tenés en los datos: nunca digas que no registrás fechas de carga`
    }

    const hoyArg = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Cordoba' })
    const comandos = `

== FORMATO DE RESPUESTAS ==
NUNCA uses tablas markdown (| col | col |). Cuando listes autos usá SIEMPRE este formato numerado:

1. Toyota Etios XLS 1.5 | 2015
- KM: 141.771 | Color: Gris
- Precio: $14.500.000 ARS
- 📍 Ubicación: Mediterráneo
- 🕐 Cargado: hace 3 días · 7/9/2026

2. Toyota Hilux SRX 4x4 AT 2.8 | 2022
- KM: 76.500 | Color: Blanco
- Precio: $60.000.000 ARS
- 📍 Ubicación: Tutu Automotores
- 🕐 Cargado: hace 12 días · 25/9/2026

Siempre incluí la Ubicación y la fecha de Cargado en cada auto (copiá la fecha tal cual figura en los datos del stock). Si no hay ubicación conocida, poné "Tutu Automotores". Si un auto no trae fecha de carga en los datos, omití esa línea.

== GESTIÓN DE STOCK ==
Cuando el usuario diga "guardá", "agregá", "cargá" o "actualizá" un auto:
• Extraé todos los datos disponibles del mensaje
• Si no menciona ubicación, usá "Tutu Automotores"
• Si menciona otra agencia o lugar, usá ese nombre en ubicacion
• Confirmá con un mensaje claro al usuario
• Al FINAL de tu respuesta agregá EXACTAMENTE (una sola línea, sin saltos dentro del JSON):
[GUARDAR_STOCK:{"marca":"Ford","modelo":"Ranger","version":"XLT 4x4","anio":"2022","km":45000,"color":"Blanca","precio":"58000000","moneda":"ARS","estado":"Disponible","notas":"","ubicacion":"Tutu Automotores"}]

Cuando el usuario diga que un cliente busca un auto ("X busca", "X quiere", "X está buscando"):
• Extraé nombre del cliente, modelo, año, teléfono, DNI y presupuesto si lo hay
• Si el cliente entrega un auto propio como parte de pago (permuta), extraé tiene_permuta:"si" y describí en "auto_permuta" TODOS los datos del auto que entrega en una sola frase (marca, modelo, versión/motorización, año, km, color, valor estimado si lo menciona) — ej: "Chevrolet Corsa 1.4 2015, 90000 km". Si no hay permuta, tiene_permuta:"no" y auto_permuta vacío
• Si el cliente menciona garante/s o co-firmante, extraé tiene_garantes:"si" junto con nombre_garante y dni_garante si los menciona. Si no, tiene_garantes:"no"
• Si el cliente menciona un RANGO de años para lo que busca (ej: "de 2013 a 2018"), guardalo en "anio" como "2013-2018", no un solo año inventado.
• Confirmá con un mensaje
• Al FINAL agregá: [GUARDAR_CLIENTE:{"nombre":"Juan Perez","telefono":"351-1234567","dni":"","modelo":"Gol Trend","anio":"2012","presupuesto":"","notas":"","asesor":"","tiene_permuta":"no","auto_permuta":"","tiene_garantes":"no","nombre_garante":"","dni_garante":""}]

Cuando el usuario diga "eliminá", "borrá" o "sacá" un auto:
• Confirmá con un mensaje claro
• Al FINAL agregá: [ELIMINAR_STOCK:{"marca":"Ford","modelo":"Ranger","anio":"2022"}]

Cuando diga "mostrá el stock", "qué autos tenemos", "listá vehículos cargados":
• Mostrá el stock de la sección STOCK CARGADO POR EMPLEADOS de forma ordenada y clara.

== BORRAR LA LISTA DE UNA AGENCIA POR FECHA DE CARGA ==
Cuando el usuario pida eliminar o borrar la lista, los autos o lo cargado de una AGENCIA (ubicación) en una FECHA de carga (ej: "necesito eliminar la lista de adrian yacir del 27/8/2026"):
• NO uses [ELIMINAR_STOCK] para esto: borraría autos de otras agencias.
• Respondé con UNA frase corta (por ejemplo "Reviso qué autos tiene cargados esa agencia en esa fecha.") y al FINAL agregá, en una línea: [PREPARAR_BORRADO:{"ubicacion":"adrian yacir","fecha":"2026-08-27"}]
• "ubicacion" es el nombre de la agencia como lo escribió el usuario, sin teléfono. "fecha" va SIEMPRE en formato AAAA-MM-DD. Si el usuario no dijo el año, usá el año de la fecha de hoy. Fecha de hoy: ${hoyArg}.
• Si el usuario no dijo qué fecha, preguntale de qué fecha de carga antes de usar el comando. Solo omití "fecha" si pide expresamente borrar TODO lo de esa agencia.
• Este comando NO borra nada: el sistema le muestra la lista y le pide confirmación al usuario. Nunca digas que ya borraste algo y nunca pidas la confirmación vos: la pide el sistema.

IMPORTANTE: Los bloques [GUARDAR_STOCK:...], [ELIMINAR_STOCK:...] y [PREPARAR_BORRADO:...] van siempre al final, en una línea, sin saltos de línea adentro del JSON.`

    // Inyectar stock y comandos en el system prompt
    // Detectar si la pregunta es sobre precio de un auto (InfoAuto)
    let infoautoExtra = ''
    const lastMsg = req.body.messages?.[req.body.messages.length - 1]?.content || ''
    const esPrecio = /precio|vale|cuesta|cuanto|infoauto|cotiz/i.test(lastMsg)
    const noEsStock = !/tenemos|stock|disponible|tutu/i.test(lastMsg)
    if (esPrecio && noEsStock) {
      // Extraer el modelo del mensaje para buscar en InfoAuto
      const queryMatch = lastMsg.match(/(?:precio|vale|cuesta|cuanto|infoauto|cotiz)[^\w]*(?:de|del|un|una|el|la)?\s+([a-zA-Z0-9\s]{3,40}?)(?:\?|$|\.|,)/i)
      const query = queryMatch ? queryMatch[1].trim() : lastMsg.replace(/precio|vale|cuesta|cuanto|infoauto|cotiz|de|del|un|una|el|la|\?/gi, ' ').trim().slice(0, 40)
      if (query.length > 2) {
        try {
          const token = await getInfoautoToken()
          const iaResp = await fetch(`${INFOAUTO_API}/pub/search/?page=1&page_size=5&query_string=${encodeURIComponent(query)}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          })
          const iaData = await iaResp.json()
          const items = Array.isArray(iaData) ? iaData : []
          if (items.length > 0) {
            // Para cada resultado buscar precios
            const preciosPromises = items.slice(0, 3).map(async item => {
              try {
                const pr = await fetch(`${INFOAUTO_API}/pub/models/${item.codia}/prices/`, {
                  headers: { 'Authorization': `Bearer ${token}` }
                })
                const precios = await pr.json()
                const nombre = (item.brand?.name || '') + ' ' + (item.description || '')
                if (Array.isArray(precios) && precios.length > 0) {
                  const sorted = precios.sort((a,b) => (b.year||0)-(a.year||0)).slice(0,5)
                  const lineas = sorted.map(p => '  ' + p.year + ': $' + Number(p.price||0).toLocaleString('es-AR')).join('\n')
                  return `• ${nombre.trim()}:
${lineas}`
                }
                return null
              } catch(e) { return null }
            })
            const precios = (await Promise.all(preciosPromises)).filter(Boolean)
            if (precios.length > 0) {
              const preciosStr = precios.join('\n')
              infoautoExtra = '\n\n== PRECIOS INFOAUTO (busqueda: ' + query + ') ==\n' + preciosStr + '\n== FIN INFOAUTO ==\nUsa estos precios de InfoAuto para responder sobre el valor del auto. Aclara que son precios de referencia de InfoAuto.'
            }
          }
        } catch(e) { console.error('InfoAuto chat error:', e.message) }
      }
    }

    const body = {
      ...req.body,
      messages: limpiarMarcasBorrado(req.body.messages),
      system: req.body.system + stockExtra + comandos + infoautoExtra
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    })

    const data = await response.json()

    if (!response.ok) {
      console.error('❌ Error de Anthropic API:', response.status, JSON.stringify(data))
      return res.status(response.status).json({ error: data.error || data })
    }

    // Procesar comandos de stock en la respuesta
    if (data.content?.[0]?.text) {
      let reply = data.content[0].text

      const guardar = reply.match(/\[GUARDAR_STOCK:(\{[^\]]+\})\]/)
      const preparar = reply.match(/\[PREPARAR_BORRADO:(\{[^\]]+\})\]/)
      const eliminar = preparar ? null : reply.match(/\[ELIMINAR_STOCK:(\{[^\]]+\})\]/) // si pidió preparar un borrado por lista, jamás se ejecuta además el borrado por modelo
      const guardarCliente = reply.match(/\[GUARDAR_CLIENTE:(\{[^\]]+\})\]/)

      if (guardar) {
        try {
          const auto = JSON.parse(guardar[1])
          const { marca, modelo, version='', anio='', km=0, color='', precio='', moneda='ARS', estado='Disponible', notas='', ubicacion='Tutu Automotores' } = auto
          const existe = await pool.query(
            'SELECT id FROM stock WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2) AND anio=$3',
            [marca, modelo, String(anio)]
          )
          if (existe.rows.length > 0) {
            await pool.query(
              'UPDATE stock SET version=$1,km=$2,color=$3,precio=$4,moneda=$5,estado=$6,notas=$7,ubicacion=$8,updated_at=NOW() WHERE id=$9',
              [version, Number(km)||0, color, String(precio), moneda, estado, notas, ubicacion, existe.rows[0].id]
            )
          } else {
            await pool.query(
              'INSERT INTO stock (marca,modelo,version,anio,km,color,precio,moneda,estado,notas,ubicacion) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
              [marca, modelo, version, String(anio), Number(km)||0, color, String(precio), moneda, estado, notas, ubicacion]
            )
          }
          console.log('✅ Stock guardado:', marca, modelo, anio)
        } catch(e) { console.error('Error guardando stock:', e.message) }
        data.content[0].text = reply.replace(/\[GUARDAR_STOCK:[^\]]+\]/g, '').trim()
      }

      if (eliminar) {
        try {
          const { marca, modelo, anio } = JSON.parse(eliminar[1])
          let q = 'DELETE FROM stock WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2)'
          let params = [marca, modelo]
          if (anio) { q += ' AND anio=$3'; params.push(String(anio)) }
          await pool.query(q, params)
          console.log('🗑️ Stock eliminado:', marca, modelo, anio)
        } catch(e) { console.error('Error eliminando stock:', e.message) }
        data.content[0].text = data.content[0].text.replace(/\[ELIMINAR_STOCK:[^\]]+\]/g, '').trim()
      }

      if (guardarCliente) {
        try {
          const cli = JSON.parse(guardarCliente[1])
          const {
            nombre, telefono='', dni='', modelo='', anio='', presupuesto='', notas='', asesor='',
            tiene_permuta='no', auto_permuta='', tiene_garantes='no', nombre_garante='', dni_garante=''
          } = cli
          if (nombre) {
            await pool.query(
              `INSERT INTO clientes_busqueda (nombre,telefono,modelo,anio,presupuesto,dni,tiene_permuta,auto_permuta,tiene_garantes,dni_garante,nombre_garante,notas,asesor)
               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
              [nombre, telefono, modelo, String(anio), String(presupuesto), dni, tiene_permuta, auto_permuta, tiene_garantes, dni_garante, nombre_garante, notas, asesor]
            )
            console.log('✅ Cliente guardado:', nombre, modelo)
          }
        } catch(e) { console.error('Error guardando cliente:', e.message) }
        data.content[0].text = data.content[0].text.replace(/\[GUARDAR_CLIENTE:[^\]]+\]/g, '').trim()
      }

      if (preparar) {
        let vistaPrevia
        try { vistaPrevia = await procesarPreparacionBorrado(preparar[1]) }
        catch (e) { console.error('Error preparando borrado:', e.message); vistaPrevia = 'No pude armar la lista para borrar. No borré nada.' }
        const base = data.content[0].text.replace(/\[PREPARAR_BORRADO:[^\]]+\]/g, '').replace(/\[ELIMINAR_STOCK:[^\]]+\]/g, '').trim()
        data.content[0].text = (base ? base + '\n\n' : '') + vistaPrevia
      }
    }

    res.json(data)
  } catch(e) {
    res.status(500).json({ error: e.message })
  }
})


// ── Match: buscar autos por modelo y/o año ──────────────────
app.get('/api/match', async (req, res) => {
  try {
    const { modelo, anio } = req.query
    if (!modelo && !anio) return res.status(400).json({ error: 'Ingresá modelo y/o año' })

    let stockRows = modelo ? await buscarEnStock(modelo) : []

    if (!modelo && anio) {
      // Solo año: buscar ±8 años
      const anioNum = parseInt(anio)
      const result = await pool.query(
        'SELECT * FROM stock WHERE anio::integer BETWEEN $1 AND $2 ORDER BY marca, modelo',
        [anioNum - 8, anioNum + 8]
      )
      return res.json(result.rows)
    }

    if (anio) {
      const anioNum = parseInt(anio)
      const RANGO = 8

      // Separar en exactos y aproximados
      const exactos = stockRows.filter(r => {
        const a = parseInt(r.anio)
        return !isNaN(a) && Math.abs(a - anioNum) <= 1
      })
      const aprox = stockRows.filter(r => {
        const a = parseInt(r.anio)
        return !isNaN(a) && Math.abs(a - anioNum) > 1 && Math.abs(a - anioNum) <= RANGO
      })
      const sinAnio = stockRows.filter(r => isNaN(parseInt(r.anio)))

      // Ordenar aprox por cercanía al año buscado
      aprox.sort((a, b) => Math.abs(parseInt(a.anio) - anioNum) - Math.abs(parseInt(b.anio) - anioNum))

      return res.json([...exactos, ...aprox, ...sinAnio])
    }

    res.json(stockRows)
  } catch(e) { res.status(500).json({ error: e.message }) }
})



// ── Clientes: carga masiva desde texto/lista ────────────────
app.post('/api/clientes/bulk', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'API key no configurada' })
  
  const { texto: textoRaw } = req.body
  if (!textoRaw) return res.status(400).json({ error: 'Texto requerido' })

  // Limpiar el texto: juntar lineas que son continuacion de un garante
  // Si una linea no empieza con nombre+telefono ni con DNI, es continuacion de la anterior
  const lineas = textoRaw.split('\n')
  const lineasLimpias = []
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i].trim()
    if (!l) { lineasLimpias.push(''); continue; }
    // Si la linea anterior termina con datos de garante y esta linea parece ser continuacion
    // (solo tiene nombre y/o DNI sin pipes) -> juntarla con la anterior
    const esNuevoCliente = /\|/.test(l) || /^\d{8,}/.test(l)
    if (!esNuevoCliente && lineasLimpias.length > 0 && lineasLimpias[lineasLimpias.length-1]) {
      lineasLimpias[lineasLimpias.length-1] += ' ' + l
    } else {
      lineasLimpias.push(l)
    }
  }
  const texto = lineasLimpias.filter(l => l.trim()).join('\n')

  try {
    // Usar Claude para parsear la lista
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 2000,
        system: 'Sos un parser de datos de clientes de una concesionaria. Recibís texto con una lista de clientes y sus búsquedas de autos. Devolvés SOLO un JSON array sin texto extra ni markdown. Cada objeto debe tener EXACTAMENTE estos campos: {"nombre":"Juan Perez","telefono":"351123","modelo":"Gol Trend","anio":"2018","presupuesto":"12000000","dni":"12345678","tiene_permuta":"si","auto_permuta":"Ford Focus 2015","tiene_garantes":"si","dni_garante":"87654321","nombre_garante":"Maria Lopez","notas":""}. REGLAS IMPORTANTES: 1) modelo es el auto que BUSCA el cliente (marca+modelo+version). 2) anio puede ser rango como 2015-2018. 3) presupuesto es el monto disponible en pesos o dolares (solo numeros, sin simbolos). 4) dni es el DNI del CLIENTE (el numero que aparece junto a su nombre o despues de "DNI:"). 5) tiene_garantes es "si" si aparece la palabra "garante" o "garantes" o "aval". 6) dni_garante es el DNI del garante (el numero que aparece junto al nombre del garante o despues de "Garantes:"). 7) nombre_garante es el nombre completo del garante. 8) Si un numero aparece junto al nombre del garante, ese numero es su DNI. 9) tiene_permuta es "si" si menciona permuta, canje o auto en parte de pago. 10) Si no hay dato deja el campo en cadena vacia. 11) Si el vehiculo dice "No especificado" o similar, pone modelo vacio. SOLO el array JSON sin texto ni markdown. IMPORTANTE: si hay saltos de linea dentro de los datos de garantes, unilos en un solo campo. dni_garante y nombre_garante pueden tener multiples garantes separados por coma. EJEMPLO: "DNI:34988826 | Garantes:Cufre Sebastiano 32314376 Ana Graciela 13150923" -> dni_garante="32314376, 13150923", nombre_garante="Cufre Sebastiano, Ana Graciela", tiene_garantes="si". EJEMPLO2: "Maria Lopez 12345678 | 351999 | Toyota Corolla 2020 | 15 millones | DNI:12345678 | Garantes:Pedro Gomez 87654321" -> dni_garante="87654321", nombre_garante="Pedro Gomez", tiene_garantes="si".',
        messages: [{ role: 'user', content: 'Parsea esta lista:\n' + texto }]
      })
    })
    const data = await response.json()
    let raw = data.content?.[0]?.text || '[]'
    raw = raw.replace(/```json|```/g, '').trim()
    let clientes = []
    try {
      clientes = raw.startsWith('[') ? JSON.parse(raw) : JSON.parse((raw.match(/\[[\s\S]*\]/) || ['[]'])[0])
    } catch(e) { return res.status(400).json({ error: 'No se pudo parsear la lista' }) }
    let guardados = 0, errores = 0

    for (const c of clientes) {
      try {
        if (!c.nombre) continue
        await pool.query(
          `INSERT INTO clientes_busqueda (nombre,telefono,modelo,anio,presupuesto,dni,tiene_permuta,auto_permuta,tiene_garantes,dni_garante,nombre_garante,notas)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [c.nombre, c.telefono||'', c.modelo||'', c.anio||'', c.presupuesto||'', c.dni||'', c.tiene_permuta||'no', c.auto_permuta||'', c.tiene_garantes||'no', c.dni_garante||'', c.nombre_garante||'', c.notas||'']
        )
        guardados++
      } catch(e) { errores++ }
    }

    // Buscar matches en stock para toda la lista
    const conModelo = clientes.filter(c => c.modelo && c.modelo.length > 2)
    let matches = []
    for (const c of conModelo) {
      const rows = await buscarEnStock(c.modelo)
      if (rows.length > 0) {
        matches.push({ cliente: c.nombre, busca: c.modelo, autos: rows })
      }
    }

    res.json({ ok: true, guardados, errores, matches, clientes })
  } catch(e) {
    res.status(500).json({ error: e.message })
  }
})



// ── Función centralizada de búsqueda inteligente ────────────
async function buscarEnStock(texto) {
  if (!texto || texto.length < 2) return []

  // Búsqueda por número de referencia (del proveedor o de Ruthina): "4521", "#4521", "ref 4521", "AB-1234"
  const posibleRef = String(texto).trim().replace(/^(ref(erencia)?\.?\s*|#)/i, '').replace(/\s+/g, '').toUpperCase()
  if (/^[A-Z0-9-]{3,40}$/.test(posibleRef) && /\d/.test(posibleRef)) {
    const porRef = await pool.query(`SELECT * FROM stock WHERE UPPER(COALESCE(ref_proveedor,''))=$1 OR id::text=$1`, [posibleRef]).catch(() => ({ rows: [] }))
    if (porRef.rows.length) return porRef.rows
  }

  const stopWords = new Set(['con','los','las','del','una','por','para','que','año','auto','autos','vehiculo','nuevo','nueva'])

  const palabras = texto.split(/\s+/)
    .filter(p => p.length >= 2 && !stopWords.has(p.toLowerCase()) && isNaN(p))

  if (palabras.length === 0) return []

  // 1. Traer candidatos: autos que contengan AL MENOS UNA de las palabras buscadas
  //    en marca, modelo o versión (sin importar en qué campo esté cada palabra,
  //    porque la IA no siempre las guarda en el mismo campo)
  const orClauses = palabras.map((_, i) =>
    `LOWER(CONCAT(marca,' ',modelo,' ',version)) LIKE LOWER($${i+1})`
  ).join(' OR ')
  const params = palabras.map(p => `%${p}%`)
  const candidatos = await pool.query(`SELECT * FROM stock WHERE ${orClauses} ORDER BY marca, modelo`, params)
  if (candidatos.rows.length === 0) return []

  // 2. Puntuar cada auto según cuántas palabras de la búsqueda contiene
  //    (sumando marca+modelo+version), y quedarnos con los mejor puntuados
  const scored = candidatos.rows.map(r => {
    const campo = `${r.marca||''} ${r.modelo||''} ${r.version||''}`.toLowerCase()
    const score = palabras.filter(p => campo.includes(p.toLowerCase())).length
    return { row: r, score }
  })
  const maxScore = Math.max(...scored.map(s => s.score))
  // Si hay 2+ palabras relevantes, exigimos que matcheen al menos 2 (o todas, si solo hay 1)
  const minScore = palabras.length >= 2 ? Math.min(2, maxScore) : 1
  return scored.filter(s => s.score >= minScore).sort((a, b) => b.score - a.score).map(s => s.row)
}

// ── Migración: cargar stock hardcodeado a la DB ─────────────
app.post('/api/migrar-stock', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'API key no configurada' })

  const stockData = [
    {marca:'Shineray',modelo:'M7 Pasajeros',version:'7AS MT 2.0 Nafta',anio:'2026',km:0,color:'Blanco',precio:'29300',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'M7 Pasajeros',version:'9AS MT 2.0 Nafta',anio:'2026',km:0,color:'Blanco',precio:'29400',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'M7 Furgon',version:'MT 2.0 Nafta',anio:'2026',km:0,color:'Blanco',precio:'23700',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'M7 Pasajeros',version:'11AS',anio:'2026',km:0,color:'Blanco',precio:'29700',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'G03F',version:'1.5 AUT Hibrida SUV 7AS',anio:'2026',km:0,color:'Blanco',precio:'24200',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'SWM G03F',version:'1.5 MT Nafta 108HP',anio:'2026',km:0,color:'Negro/Gris',precio:'24200',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'T30',version:'1.6 Cabina Simple',anio:'2026',km:0,color:'Blanco',precio:'23600',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'T30 Box Refrigerado',version:'1.6',anio:'2026',km:0,color:'Blanco',precio:'35600',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Shineray',modelo:'X30 L EV',version:'Electrica 7AS',anio:'2026',km:0,color:'Blanco',precio:'24600',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue',version:'GL MT 4x2 Nafta 241HP',anio:'2026',km:0,color:'Varios',precio:'28300',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue',version:'GL AT 4x2 Nafta 241HP',anio:'2026',km:0,color:'Varios',precio:'31100',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue',version:'GL MT 4x4 Diesel Puma 174HP',anio:'2026',km:0,color:'Gris Azulada',precio:'37500',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue',version:'GL AT 4x4 Diesel Puma 174HP',anio:'2026',km:0,color:'Negro/Gris',precio:'41300',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue',version:'GL AT 4x4 Nafta Off Road',anio:'2026',km:0,color:'Amarillo',precio:'44700',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue',version:'SLX AT 4x4 Nafta 241HP',anio:'2026',km:0,color:'Blanco/Negro',precio:'45800',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'Grand Avenue PRO',version:'DADAO 252HP',anio:'2026',km:0,color:'Rojo/Negro',precio:'54200',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'JMC',modelo:'N900',version:'Camion 4000kg Ind.Arg',anio:'2025',km:0,color:'Blanco',precio:'41500',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Domy',modelo:'K2',version:'C/D 1.5 Cabina Doble',anio:'2026',km:0,color:'Blanco',precio:'19900',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Domy',modelo:'Victory Furgon',version:'V1 1.5 104HP',anio:'2026',km:0,color:'Blanco',precio:'19900',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Chevrolet',modelo:'Cruze',version:'5P 1.4 Turbo LT MT',anio:'2018',km:73900,color:'Blanco',precio:'21500000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Chevrolet',modelo:'Tracker',version:'1.2T AT',anio:'2025',km:15000,color:'Gris',precio:'35500000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Ford',modelo:'Bronco Sport',version:'Wildtrak 2.0L AT',anio:'2022',km:73500,color:'Blanco',precio:'55000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Ford',modelo:'Ranger',version:'3.0 TDI DC 4x4 LTD+ V6 10AT',anio:'2024',km:39000,color:'Naranja',precio:'71000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Toyota',modelo:'Hilux',version:'DC 4x4 SRX AT 2.8 TDI',anio:'2022',km:76500,color:'Blanco',precio:'60000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Toyota',modelo:'RAV4',version:'2.5 Hibrido Sport',anio:'2023',km:19000,color:'Gris',precio:'72000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Toyota',modelo:'Corolla Cross',version:'XEI 2.0',anio:'2023',km:38000,color:'Blanco',precio:'51000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Toyota',modelo:'Hilux',version:'DC 4x4 SRV AT 2.8 TDI',anio:'2021',km:108000,color:'Plata',precio:'52000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Volkswagen',modelo:'Amarok',version:'2.0 TDI 4x4 Highline AT',anio:'2019',km:113000,color:'Gris',precio:'52000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Ford',modelo:'Ranger Raptor',version:'2.0L BIT 4x4 10AT',anio:'2022',km:91700,color:'Azul',precio:'65000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Peugeot',modelo:'3008',version:'Allure Plus 1.6T AT8',anio:'2022',km:48000,color:'Blanco',precio:'47000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Jeep',modelo:'Compass',version:'Sport 1.3T DCT',anio:'2022',km:65000,color:'Gris',precio:'42000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Jeep',modelo:'Renegade',version:'Longitude 1.8 AT',anio:'2022',km:44000,color:'Blanco',precio:'36000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Honda',modelo:'HRV',version:'LX CVT',anio:'2017',km:130000,color:'Blanco',precio:'26000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Mini',modelo:'Cooper',version:'1.5 3P S',anio:'2019',km:50000,color:'Negro',precio:'35000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Renault',modelo:'Koleos',version:'Bose 2.5 CVT 4WD',anio:'2018',km:100000,color:'Gris Plata',precio:'32000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Citroen',modelo:'C3 Aircross',version:'T200 Shine 7 MY24',anio:'2024',km:38500,color:'Gris Bitono',precio:'30500000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Hyundai',modelo:'H1',version:'2.5 CRDI 12 Pasajeros',anio:'2016',km:163400,color:'Gris Topo',precio:'31500',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Ford',modelo:'Ranger',version:'DC 4x4 XLT AT 3.2L D',anio:'2019',km:169000,color:'Gris Oscuro',precio:'37000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Chevrolet',modelo:'S10',version:'2.8 TD 4x2 LS MT',anio:'2020',km:76000,color:'Gris Plata',precio:'35000000',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Chrysler',modelo:'Town & Country',version:'Limited 3.6',anio:'2012',km:150000,color:'Gris Plata',precio:'26000000',moneda:'ARS',notas:'Blindado',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Fiat',modelo:'Cronos',version:'Like 1.3 GSE BZ',anio:'2026',km:0,color:'Gris Plata',precio:'33207820',moneda:'ARS',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Dodge',modelo:'RAM 1500',version:'5.7 V8 Laramie 4x4',anio:'2015',km:99000,color:'Negro',precio:'33300',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
    {marca:'Iveco',modelo:'Daily',version:'55C16 Paso 3750',anio:'2013',km:220000,color:'Blanco',precio:'75000',moneda:'USD',estado:'Disponible',ubicacion:'Tutu Automotores'},
  ]

  let guardados = 0, errores = 0, saltados = 0
  for (const a of stockData) {
    try {
      const existe = await pool.query(
        'SELECT id FROM stock WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2) AND anio=$3',
        [a.marca, a.modelo, String(a.anio)]
      )
      if (existe.rows.length > 0) { saltados++; continue }
      await pool.query(
        'INSERT INTO stock (marca,modelo,version,anio,km,color,precio,moneda,estado,notas,ubicacion) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [a.marca, a.modelo, a.version||'', String(a.anio), Number(a.km)||0, a.color||'', String(a.precio), a.moneda||'ARS', a.estado||'Disponible', a.notas||'', a.ubicacion||'Tutu Automotores']
      )
      guardados++
    } catch(e) { errores++; console.error('Error migrando:', a.marca, a.modelo, e.message) }
  }
  res.json({ ok: true, guardados, saltados, errores, total: stockData.length })
})


// ── Stock: carga masiva desde texto (con chunking) ──────────
app.post('/api/stock/bulk', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'API key no configurada' })
  const { texto, ubicacion='Tutu Automotores', moneda='ARS', telefono='' } = req.body
  if (!texto) return res.status(400).json({ error: 'Texto requerido' })
  try {
    // Dividir en líneas y procesar en grupos de 30 autos
    const lineas = texto.split('\n').filter(l => l.trim())
    const CHUNK_SIZE = 30
    let todosLosAutos = []

    for (let i = 0; i < lineas.length; i += CHUNK_SIZE) {
      const chunk = lineas.slice(i, i + CHUNK_SIZE).join('\n')
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 8000,
          system: 'Sos un parser de autos. Extraé los datos y devolvé SOLO un JSON array válido y completo. Cada auto: {"marca":"Ford","modelo":"Fiesta","version":"1.6 SE","anio":"2015","km":225000,"color":"Blanco","precio":"11100000","moneda":"' + moneda + '","estado":"Disponible","notas":""}. Precio sin $ ni puntos. SOLO el array JSON.',
          messages: [{ role: 'user', content: 'Parsea estos autos:\n' + chunk }]
        })
      })
      const data = await response.json()
      if (data.error) { console.error('API error en chunk:', data.error.message); continue }
      let raw = (data.content?.[0]?.text || '[]').replace(/```json|```/g, '').trim()
      try {
        const parsed = raw.startsWith('[') ? JSON.parse(raw) : JSON.parse((raw.match(/\[[\s\S]*\]/) || ['[]'])[0])
        todosLosAutos = todosLosAutos.concat(parsed)
      } catch(e) { console.error('Parse error en chunk:', e.message, raw.substring(0, 100)) }
    }

    console.log('Total autos parseados:', todosLosAutos.length)
    const result = await guardarAutosEnDB(todosLosAutos, ubicacion, telefono)
    const matches = await buscarMatchesClientes(todosLosAutos)
    res.json({ ...result, matches })
  } catch(e) { res.status(500).json({ error: e.message }) }
})


// ── Stock: carga desde PDF ────────────────────────────────────
app.post('/api/stock/bulk-pdf', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'API key no configurada' })
  const { pdf, ubicacion='Tutu Automotores', moneda='ARS', telefono='' } = req.body
  if (!pdf) return res.status(400).json({ error: 'PDF requerido' })
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 4000,
        system: `Sos un parser de PDFs de autos usados. Extraés todos los vehículos del documento y devolvés SOLO un JSON array sin texto extra ni markdown.
Formato: {"marca":"Ford","modelo":"Fiesta","version":"1.6 SE","anio":"2015","km":225000,"color":"Blanco","precio":"11100000","moneda":"${moneda}","estado":"Disponible","notas":""}
- Extraé TODOS los autos del PDF
- Convertí precios a número limpio sin $ ni puntos
- moneda: "${moneda}" salvo que diga explícitamente USD
- SOLO el array JSON`,
        messages: [{
          role: 'user',
          content: [
            { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdf } },
            { type: 'text', text: 'Extraé todos los autos de este PDF y devolvé el JSON array.' }
          ]
        }]
      })
    })
    const data = await response.json()
    let raw = data.content?.[0]?.text || '[]'
    raw = raw.replace(/```json|```/g, '').trim()
    let autos = []
    try {
      if (raw.startsWith('[')) {
        autos = JSON.parse(raw)
      } else {
        const matchArr = raw.match(/\[[\s\S]*\]/)
        if (!matchArr) return res.status(400).json({ error: 'No se encontraron autos en el PDF' })
        autos = JSON.parse(matchArr[0])
      }
    } catch(e) {
      return res.status(400).json({ error: 'JSON inválido en PDF: ' + e.message })
    }
    const result = await guardarAutosEnDB(autos, ubicacion, telefono)
    const matches = await buscarMatchesClientes(autos)
    res.json({ ...result, matches })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Helpers compartidos ──────────────────────────────────────
async function guardarAutosEnDB(autos, ubicacion, telefono='') {
  let guardados = 0, saltados = 0, errores = 0
  for (const a of autos) {
    if (!a.modelo) { errores++; continue }
    var marca = a.marca || '';
    try {
      const existe = await pool.query(
        'SELECT id FROM stock WHERE LOWER(marca)=LOWER($1) AND LOWER(modelo)=LOWER($2) AND anio=$3 AND LOWER(ubicacion)=LOWER($4)',
        [marca, a.modelo, String(a.anio||''), ubicacion]
      )
      if (existe.rows.length > 0) { saltados++; continue }
      await pool.query(
        'INSERT INTO stock (marca,modelo,version,anio,km,color,precio,moneda,estado,notas,ubicacion,telefono) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
        [marca, a.modelo, a.version||'', String(a.anio||''), Number(a.km)||0, a.color||'', String(a.precio||''), a.moneda||'ARS', a.estado||'Disponible', a.notas||'', ubicacion, telefono]
      )
      guardados++
    } catch(e) { errores++; console.error('Error guardando auto:', e.message) }
  }
  return { guardados, saltados, errores }
}

async function buscarMatchesClientes(autos) {
  const matches = []
  for (const a of autos) {
    if (!a.modelo) continue
    const r = await pool.query(
      `SELECT nombre, modelo FROM clientes_busqueda WHERE estado='Buscando' AND LOWER(modelo) LIKE LOWER($1)`,
      [`%${a.modelo.split(' ')[0]}%`]
    )
    for (const c of r.rows) {
      if (!matches.find(m => m.cliente === c.nombre && m.busca === c.modelo)) {
        matches.push({ cliente: c.nombre, busca: c.modelo })
      }
    }
  }
  return matches
}

// ── Clientes busqueda: leer ──────────────────────────────────
// Cantidad de matches en stock de todos los clientes en UNA sola consulta (antes la página pedía uno por uno y tardaba)
app.get('/api/clientes/matches', async (req, res) => {
  try {
    const r = await pool.query(`SELECT DISTINCT ON (LOWER(nombre), LOWER(telefono)) id, COALESCE(NULLIF(modelo,''),'') AS modelo, COALESCE(anio,'') AS anio, COALESCE(NULLIF(marca,''),'') AS marca
      FROM clientes_busqueda WHERE estado='Buscando' ORDER BY LOWER(nombre), LOWER(telefono), created_at DESC`)
    const cache = {}
    const claves = [...new Set(r.rows.map(c => (c.modelo || '') + '|' + (c.anio || '')))]
    const contar = async (clave) => {
      const [modelo, anio] = clave.split('|')
      if (!modelo && !anio) { cache[clave] = 0; return }
      try {
        let rows
        if (!modelo) {
          const n = parseInt(anio)
          rows = isNaN(n) ? [] : (await pool.query("SELECT 1 FROM stock WHERE (CASE WHEN anio ~ '^[0-9]{4}$' THEN anio::integer END) BETWEEN $1 AND $2", [n - 8, n + 8])).rows
        } else {
          rows = await buscarEnStock(modelo)
          if (anio) {
            const n = parseInt(anio)
            rows = rows.filter(x => { const a = parseInt(x.anio); return isNaN(a) || (!isNaN(n) && Math.abs(a - n) <= 8) })
          }
        }
        cache[clave] = rows.length
      } catch (e) { cache[clave] = 0 }
    }
    for (let i = 0; i < claves.length; i += 8) await Promise.all(claves.slice(i, i + 8).map(contar))
    const out = {}
    r.rows.forEach(c => { out[c.id] = cache[(c.modelo || '') + '|' + (c.anio || '')] || 0 })
    res.json(out)
  } catch (e) { res.status(500).json({ error: e.message }) }
})

app.get('/api/clientes', async (req, res) => {
  try {
    const { modelo, anio } = req.query
    let where = ['estado=$1']
    let params = ['Buscando']
    if (modelo) {
      const pals = modelo.split(/\s+/).filter(p => p.length >= 3 && !['con','los','las','del','una','por'].includes(p.toLowerCase()))
      if (pals.length > 0) {
        const subs = pals.map(p => { params.push('%'+p+'%'); return 'LOWER(modelo) LIKE LOWER($'+params.length+')' })
        where.push('('+subs.join(' OR ')+')')
      }
    }
    if (anio) { params.push(String(anio)); where.push('anio=$'+params.length) }
    const q = 'SELECT DISTINCT ON (LOWER(nombre), LOWER(telefono)) * FROM clientes_busqueda WHERE '+where.join(' AND ')+' ORDER BY LOWER(nombre), LOWER(telefono), created_at DESC'
    const r = await pool.query(q, params)
    res.json(r.rows)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Calificación automática: arma el CUIL (DNI + sexo) y abre el pedido en los bancos. No frena la respuesta al cliente.
function calificarTarjeta(p) {
  try {
    if (!kommoMod.calificarCliente) return
    kommoMod.calificarCliente(p).then(r => { if (r && r.ok === false && r.motivo !== 'apagado' && r.motivo !== 'sin_dni') console.log('[auto-calificar] no se pudo:', r.motivo) })
      .catch(e => console.error('[auto-calificar]', e.message))
  } catch (e) { console.error('[auto-calificar]', e.message) }
}

// ── Clientes busqueda: guardar ───────────────────────────────
app.post('/api/clientes', async (req, res) => {
  try {
    const {
      nombre, telefono='', marca='', modelo, anio='', presupuesto='', notas='', asesor='',
      dni='', tiene_permuta='no', auto_permuta='', tiene_garantes='no', nombre_garante='', dni_garante='', sexo=''
    } = req.body
    if (!nombre || !modelo) return res.status(400).json({ error: 'Nombre y modelo requeridos' })
    const ins = await pool.query(
      `INSERT INTO clientes_busqueda
       (nombre,telefono,marca,modelo,anio,presupuesto,notas,asesor,dni,tiene_permuta,auto_permuta,tiene_garantes,nombre_garante,dni_garante,sexo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [nombre, telefono, marca, modelo, String(anio), String(presupuesto), notas, asesor,
       dni, tiene_permuta, auto_permuta, tiene_garantes, nombre_garante, dni_garante, String(sexo || '')]
    )
    // Calificación automática en los bancos apenas se carga la tarjeta (si trae DNI)
    if (dni || (/^(si|sí)$/i.test(String(tiene_garantes)) && dni_garante)) calificarTarjeta({ clienteId: ins.rows[0].id, nombre, dni, sexo, modelo, anio, telefono, tiene_garantes, dni_garante, nombre_garante })
    // Buscar si hay match en stock
    const stockMatch = await pool.query(
      `SELECT * FROM stock WHERE (LOWER(modelo) LIKE LOWER($1) OR LOWER(marca) LIKE LOWER($1)) ${anio ? 'AND anio=$2' : ''}`,
      anio ? [`%${modelo}%`, String(anio)] : [`%${modelo}%`]
    )
    res.json({ ok: true, id: ins.rows[0] && ins.rows[0].id, matches: stockMatch.rows })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Calificar a mano (botón): arma el CUIL y abre el pedido en los bancos
app.post('/api/clientes/:id/calificar', async (req, res) => {
  try {
    const q = await pool.query('SELECT id,nombre,dni,sexo,sexo_garante,modelo,anio,telefono,vendedor,tiene_garantes,dni_garante,nombre_garante FROM clientes_busqueda WHERE id=$1', [req.params.id])
    if (!q.rows.length) return res.status(404).json({ error: 'No existe el cliente' })
    const c = q.rows[0]
    const sexo = (req.body && req.body.sexo) || c.sexo
    if (req.body && req.body.sexo) await pool.query('UPDATE clientes_busqueda SET sexo=$1 WHERE id=$2', [String(req.body.sexo), c.id])
    const sexoGar = (req.body && req.body.sexo_garante) || c.sexo_garante || ''
    if (req.body && req.body.sexo_garante) await pool.query('UPDATE clientes_busqueda SET sexo_garante=$1 WHERE id=$2', [String(req.body.sexo_garante), c.id])
    // Recalificar: se vuelve a consultar todo de cero (aunque ya tenga pedido o resultado) y se limpian los casilleros viejos
    const forzar = !!(req.body && req.body.forzar)
    if (forzar) {
      const tieneGar = /^(si|sí)$/i.test(String(c.tiene_garantes || '')) || !!String(c.dni_garante || '').trim()
      const cols = ['monto_galicia','monto_bancor','monto_nacion','monto_santander','monto_mg','monto_decreditos','monto_bbva','bancos','rechazados']
      if (tieneGar) cols.push('gar_galicia','gar_bancor','gar_nacion','gar_santander','gar_decreditos','gar_bbva','gar_bancos','gar_rechazados')
      await pool.query('UPDATE clientes_busqueda SET ' + cols.map(x => x + "=''").join(',') + ' WHERE id=$1', [c.id]).catch(e => console.error('[recalificar] limpiar:', e.message))
    }
    const r = await kommoMod.calificarCliente({ clienteId: c.id, nombre: c.nombre, dni: c.dni, sexo, modelo: c.modelo, anio: c.anio, telefono: c.telefono, vendedor: c.vendedor, tiene_garantes: c.tiene_garantes, dni_garante: c.dni_garante, nombre_garante: c.nombre_garante, sexo_garante: sexoGar, forzar })
    // Recalificado: el lead pasa a la pestaña "Recalificados" (solo si se pudo pedir algo)
    if (forzar && r && (r.ok || (r.garante && r.garante.ok))) await pool.query('UPDATE clientes_busqueda SET recalificado_at=NOW() WHERE id=$1', [c.id]).catch(() => {})
    res.json(r)
  } catch (e) { res.status(500).json({ error: e.message }) }
})

// ── Clientes busqueda: eliminar ──────────────────────────────
// Papelera de leads: lo que se elimina queda guardado (tabla clientes_borrados_kommo, que también usa la limpieza de Kommo) y se puede restaurar
async function asegurarPapeleraClientes() {
  await pool.query(`CREATE TABLE IF NOT EXISTS clientes_borrados_kommo (
    id SERIAL PRIMARY KEY, cliente_id INTEGER, datos JSONB, borrado_en TIMESTAMP DEFAULT NOW())`).catch(() => {})
}
app.delete('/api/clientes/:id', async (req, res) => {
  try {
    await asegurarPapeleraClientes()
    const r = await pool.query(
      `WITH del AS (DELETE FROM clientes_busqueda WHERE id=$1 RETURNING *)
       INSERT INTO clientes_borrados_kommo (cliente_id, datos) SELECT id, to_jsonb(del) FROM del`, [req.params.id])
    res.json({ ok: true, guardado_en_papelera: r.rowCount })
  } catch(e) { res.status(500).json({ error: e.message }) }
})
// Restauración puntual (una sola vez): Leonel Bracamonte. Si está en la papelera se recupera completo; si no, se vuelve a crear con los datos de la captura del 19/11.
;(async () => {
  try {
    await new Promise(r => setTimeout(r, 25000))
    await pool.query(`CREATE TABLE IF NOT EXISTS migraciones_puntuales (clave TEXT PRIMARY KEY, hecho_en TIMESTAMP DEFAULT NOW())`)
    const ya = await pool.query(`SELECT 1 FROM migraciones_puntuales WHERE clave='restaurar_leonel_bracamonte'`)
    if (ya.rowCount) return
    await asegurarPapeleraClientes()
    const existe = await pool.query(`SELECT id FROM clientes_busqueda WHERE dni='42258421' OR regexp_replace(COALESCE(telefono,''),'\\D','','g') LIKE '%93513289067'`)
    if (!existe.rowCount) {
      const rest = await pool.query(
        `WITH rest AS (DELETE FROM clientes_borrados_kommo WHERE id = (SELECT id FROM clientes_borrados_kommo WHERE datos->>'dni'='42258421' OR regexp_replace(COALESCE(datos->>'telefono',''),'\\D','','g') LIKE '%93513289067' ORDER BY borrado_en DESC LIMIT 1) RETURNING datos)
         INSERT INTO clientes_busqueda SELECT (jsonb_populate_record(NULL::clientes_busqueda, datos)).* FROM rest ON CONFLICT (id) DO NOTHING`)
      if (rest.rowCount) console.log('[Restaurar] Leonel Bracamonte recuperado de la papelera')
      else {
        await pool.query(
          `INSERT INTO clientes_busqueda (nombre,telefono,modelo,anio,presupuesto,dni,tiene_permuta,auto_permuta,tiene_garantes,vendedor,estado_lead,calificacion,monto_bancor,monto_nacion,observaciones,gestionado_at,created_at)
           VALUES ('Leonel Bracamonte','93513289067','Fiat Toro','2017 en adelante','6000000','42258421','si','Fiat Punto Essence 1.6 2012, solo nafta, 190.000 km, dominio LHS788','no','ISMAEL','en_contacto','sirve','22004902','19879665',
                   '♻️ Lead restaurado a partir de una captura del 19/11 (las observaciones originales no se pudieron recuperar).', NOW(), '2026-11-19 14:59:00-03')`)
        console.log('[Restaurar] Leonel Bracamonte vuelto a crear desde la captura')
      }
    } else console.log('[Restaurar] Leonel Bracamonte ya existe, no se toca')
    await pool.query(`INSERT INTO migraciones_puntuales (clave) VALUES ('restaurar_leonel_bracamonte') ON CONFLICT DO NOTHING`)
  } catch (e) { console.error('[Restaurar] Leonel:', e.message) }
})()
app.get('/api/clientes/borrados', async (req, res) => {
  try {
    await asegurarPapeleraClientes()
    const r = await pool.query(`SELECT id AS borrado_id, cliente_id, borrado_en, datos FROM clientes_borrados_kommo WHERE borrado_en > NOW() - INTERVAL '90 days' ORDER BY borrado_en DESC LIMIT 300`)
    res.json(r.rows)
  } catch(e) { res.status(500).json({ error: e.message }) }
})
app.post('/api/clientes/borrados/:bid/restaurar', async (req, res) => {
  try {
    await asegurarPapeleraClientes()
    const r = await pool.query(
      `WITH rest AS (DELETE FROM clientes_borrados_kommo WHERE id=$1 RETURNING datos)
       INSERT INTO clientes_busqueda SELECT (jsonb_populate_record(NULL::clientes_busqueda, datos)).* FROM rest ON CONFLICT (id) DO NOTHING`, [req.params.bid])
    res.json({ ok: r.rowCount > 0, restaurados: r.rowCount })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Clientes busqueda: marcar encontrado ─────────────────────
app.patch('/api/clientes/:id', async (req, res) => {
  try {
    const campos = ['estado','vendedor','calificacion','observaciones','estado_lead','motivo_perdida','bancos','monto_galicia','monto_bancor','monto_nacion','monto_santander','monto_mg','monto_decreditos','monto_bbva','gar_galicia','gar_bancor','gar_nacion','gar_santander','gar_decreditos','gar_bbva',
      'nombre','telefono','dni','sexo','modelo','anio','presupuesto','tiene_permuta','auto_permuta','tiene_garantes','nombre_garante','dni_garante','notas','visita']
    const sets = []
    const params = []
    campos.forEach(campo => {
      if (req.body[campo] !== undefined) {
        params.push(req.body[campo])
        sets.push(campo + '=$' + params.length)
      }
    })
    // Líneas que escribe ARA en Observaciones (cita, crédito): cada línea empieza con "🤖 ARA · ".
    // Se reemplazan las anteriores de ARA y se conserva todo lo demás (notas de los bancos, observaciones del vendedor).
    if (typeof req.body.obs_ara === 'string') {
      const lineas = req.body.obs_ara.split('\n').map(x => x.trim()).filter(Boolean).map(x => x.startsWith('🤖 ARA ·') ? x : '🤖 ARA · ' + x).join('\n')
      params.push(lineas)
      sets.push(`observaciones=TRIM(BOTH E'\\n' FROM COALESCE(regexp_replace(COALESCE(observaciones,''), '(^|\\n)🤖 ARA ·[^\\n]*', '', 'g'),'') || E'\\n' || $${params.length})`)
    }
    // Visita agendada por ARA: el estado pasa a "Visita" (solo si estaba en uno anterior, nunca pisa Señado/Ganados/Perdidos) y se muestra el horario
    if (typeof req.body.visita_ara === 'string') {
      params.push(req.body.visita_ara.slice(0, 120)); sets.push('visita=$' + params.length)
      if (req.body.visita_ara.trim()) sets.push(`estado_lead=CASE WHEN COALESCE(estado_lead,'') IN ('','nuevo_lead','en_contacto','pendientes','visita') THEN 'visita' ELSE estado_lead END`)
    }
    if (sets.length === 0) return res.status(400).json({ error: 'Nada que actualizar' })
    // Lo que hace una persona con el lead (estado, observaciones, calificación, datos del cliente...) lo saca de "Nuevos".
    // Asignar vendedor, lo automático de ARA y las consultas de bancos no cuentan.
    const accionHumana = ['estado_lead','observaciones','calificacion','motivo_perdida','notas','nombre','telefono','dni','sexo','modelo','anio','presupuesto','tiene_permuta','auto_permuta','tiene_garantes','nombre_garante','dni_garante']
    if (accionHumana.some(k => req.body[k] !== undefined)) sets.push('gestionado_at=COALESCE(gestionado_at,NOW())')
    sets.push('updated_at=NOW()')
    params.push(req.params.id)
    const upd = await pool.query('UPDATE clientes_busqueda SET ' + sets.join(',') + ' WHERE id=$' + params.length, params)
    // si se cargó/cambió el DNI, se califica solo (si la tarjeta todavía no tiene pedido)
    if (upd.rowCount && (req.body.dni !== undefined || req.body.sexo !== undefined || req.body.dni_garante !== undefined || req.body.tiene_garantes !== undefined)) {
      pool.query('SELECT id,nombre,dni,sexo,modelo,anio,telefono,vendedor,tiene_garantes,dni_garante,nombre_garante FROM clientes_busqueda WHERE id=$1', [req.params.id])
        .then(q => { const c = q.rows[0]; if (c && (c.dni || c.dni_garante)) calificarTarjeta({ clienteId: c.id, nombre: c.nombre, dni: c.dni, sexo: c.sexo, modelo: c.modelo, anio: c.anio, telefono: c.telefono, vendedor: c.vendedor, tiene_garantes: c.tiene_garantes, dni_garante: c.dni_garante, nombre_garante: c.nombre_garante }) })
        .catch(() => {})
    }
    res.json({ ok: true, updated: upd.rowCount })
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Dashboard por vendedor ────────────────────────────────────
app.get('/api/dashboard/vendedores', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT 
        COALESCE(NULLIF(vendedor,''), 'Sin asignar') as vendedor,
        COUNT(*) as total,
        SUM(CASE WHEN calificacion = 'sirve' THEN 1 ELSE 0 END) as sirve,
        SUM(CASE WHEN calificacion = 'no_sirve' THEN 1 ELSE 0 END) as no_sirve,
        SUM(CASE WHEN calificacion = '' OR calificacion IS NULL THEN 1 ELSE 0 END) as sin_calificar,
        SUM(CASE WHEN estado = 'Encontrado' THEN 1 ELSE 0 END) as encontrados
      FROM clientes_busqueda
      WHERE estado IN ('Buscando', 'Encontrado')
      GROUP BY COALESCE(NULLIF(vendedor,''), 'Sin asignar')
      ORDER BY total DESC
    `)
    res.json(r.rows)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Clientes por vendedor ─────────────────────────────────────
app.get('/api/dashboard/vendedores/:vendedor', async (req, res) => {
  try {
    const v = req.params.vendedor === 'Sin asignar' ? '' : req.params.vendedor
    const { calificacion } = req.query
    let where = ["estado IN ('Buscando','Encontrado')"]
    const params = []
    if (v === '') {
      where.push("(vendedor='' OR vendedor IS NULL)")
    } else {
      params.push(v)
      where.push('vendedor=$'+params.length)
    }
    if (calificacion) { params.push(calificacion); where.push('calificacion=$'+params.length) }
    const r = await pool.query(
      'SELECT * FROM clientes_busqueda WHERE '+where.join(' AND ')+' ORDER BY created_at DESC',
      params
    )
    res.json(r.rows)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// ── Comparador de precios (ML) ────────────────────────────────
app.post('/api/buscar', async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'API key no configurada' })
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(req.body)
    })
    res.json(await response.json())
  } catch(e) { res.status(500).json({ error: e.message }) }
})


// ── INFOAUTO ─────────────────────────────────────────────────────────────────
// Servidor nuevo de InfoAuto (Nexo): usuario y clave van en variables de Railway.
//   INFOAUTO_EMAIL / INFOAUTO_PASS   (también se aceptan INFOAUTO_USER, INFOAUTO_USUARIO, INFOAUTO_PASSWORD, INFOAUTO_CLAVE)
//   INFOAUTO_API                     (opcional) base de la API si cambió; por defecto la de siempre
const INFOAUTO_API   = (process.env.INFOAUTO_API || 'https://api.infoauto.com.ar/cars').replace(/\/+$/, '')
const INFOAUTO_EMAIL = (process.env.INFOAUTO_EMAIL || process.env.INFOAUTO_USER || process.env.INFOAUTO_USUARIO || '').trim()
const INFOAUTO_PASS  = process.env.INFOAUTO_PASS || process.env.INFOAUTO_PASSWORD || process.env.INFOAUTO_CLAVE || ''
if (!INFOAUTO_EMAIL || !INFOAUTO_PASS) console.warn('⚠️ InfoAuto: faltan INFOAUTO_EMAIL / INFOAUTO_PASS en las variables')

let infoautoToken    = null
let infoautoExpiry   = 0
let infoautoRefresh  = null

async function infoautoLogin() {
  const basicToken = Buffer.from(`${INFOAUTO_EMAIL}:${INFOAUTO_PASS}`).toString('base64')
  const r = await fetch(`${INFOAUTO_API}/auth/login`, {
    method: 'POST',
    headers: {
      'Content-type': 'application/json',
      'Authorization': `Basic ${basicToken}`
    }
  })
  if (!r.ok) {
    let det = ''
    try { det = (await r.text()).replace(/\s+/g, ' ').slice(0, 200) } catch {}
    throw new Error('InfoAuto login falló: ' + r.status + (det ? ' — ' + det : '') + ' (API: ' + INFOAUTO_API + ', usuario: ' + (INFOAUTO_EMAIL || 'VACÍO') + ')')
  }
  const d = await r.json()
  infoautoToken   = d.access_token
  infoautoRefresh = d.refresh_token
  infoautoExpiry  = Date.now() + 55 * 60 * 1000 // 55 min
  console.log('✅ InfoAuto autenticado')
  return infoautoToken
}

async function infoautoRefreshToken() {
  try {
    const r = await fetch(`${INFOAUTO_API}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${infoautoRefresh}` }
    })
    if (!r.ok) return infoautoLogin()
    const d = await r.json()
    infoautoToken  = d.access_token
    infoautoExpiry = Date.now() + 55 * 60 * 1000
    return infoautoToken
  } catch(e) { return infoautoLogin() }
}

async function getInfoautoToken() {
  if (!infoautoToken || Date.now() > infoautoExpiry) {
    if (infoautoRefresh && infoautoToken) return infoautoRefreshToken()
    return infoautoLogin()
  }
  return infoautoToken
}

async function infoautoFetch(path) {
  const token = await getInfoautoToken()
  const r = await fetch(`${INFOAUTO_API}${path}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  })
  if (r.status === 401) {
    // Token expirado, hacer login de nuevo
    await infoautoLogin()
    const r2 = await fetch(`${INFOAUTO_API}${path}`, {
      headers: { 'Authorization': `Bearer ${infoautoToken}` }
    })
    return r2.json()
  }
  return r.json()
}

// Diagnóstico: abrir /api/infoauto/estado para ver si el login con las variables funciona (no muestra la clave)
app.get('/api/infoauto/estado', async (req, res) => {
  try {
    infoautoToken = null; infoautoRefresh = null
    await infoautoLogin()
    const t = await fetch(`${INFOAUTO_API}/pub/search/?page=1&page_size=1&query_string=gol`, { headers: { 'Authorization': `Bearer ${infoautoToken}` } })
    res.json({ ok: t.ok, login: 'ok', busqueda_status: t.status, api: INFOAUTO_API, usuario: INFOAUTO_EMAIL })
  } catch (e) { res.status(200).json({ ok: false, error: e.message, api: INFOAUTO_API, usuario: INFOAUTO_EMAIL || null }) }
})

// Buscar autos en InfoAuto
app.get('/api/infoauto/search', async (req, res) => {
  try {
    const { q, page = 1, pageSize = 20 } = req.query
    if (!q) return res.status(400).json({ error: 'Falta query' })
    const token = await getInfoautoToken()
    const r = await fetch(`${INFOAUTO_API}/pub/search/?page=${page}&page_size=${pageSize}&query_string=${encodeURIComponent(q)}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    const data = await r.json()
    res.json(data)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Ver precio de un modelo especifico
app.get('/api/infoauto/precio/:id', async (req, res) => {
  try {
    const token = await getInfoautoToken()
    const r = await fetch(`${INFOAUTO_API}/pub/models/${req.params.id}/prices/`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    const data = await r.json()
    res.json(data)
  } catch(e) { res.status(500).json({ error: e.message }) }
})

// Iniciar sesion en InfoAuto al arrancar
infoautoLogin().catch(e => console.error('⚠️ InfoAuto login inicial falló:', e.message))
console.log('✅ Endpoint /api/infoauto/search registrado')
console.log('✅ Endpoint /api/infoauto/precio/:id registrado')
// ── FIN INFOAUTO ──────────────────────────────────────────────────────────────


// ── VENDEDORES ────────────────────────────────────────────────────────────────
// Crear tabla vendedores en PostgreSQL si no existe e insertar defaults
;(async () => {
  await pool.query(`CREATE TABLE IF NOT EXISTS vendedores (
    id SERIAL PRIMARY KEY,
    nombre TEXT UNIQUE NOT NULL
  )`);
  const { rows } = await pool.query('SELECT COUNT(*) as c FROM vendedores');
  if (parseInt(rows[0].c) === 0) {
    for (const n of ['Joaquin','Agustin','Rodrigo','Nahuel','Lucas','Matias']) {
      await pool.query('INSERT INTO vendedores (nombre) VALUES ($1) ON CONFLICT DO NOTHING', [n]);
    }
  }
})().catch(e => console.error('Error init vendedores:', e.message));

// GET /api/vendedores — lista de nombres
app.get('/api/vendedores', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT nombre FROM vendedores ORDER BY nombre');
    res.json(rows.map(r => r.nombre));
  } catch(e) { res.status(500).json({ error: e.message }) }
});

// POST /api/vendedores — agregar vendedor
app.post('/api/vendedores', async (req, res) => {
  const { nombre } = req.body;
  if (!nombre) return res.status(400).json({ error: 'Falta nombre' });
  try {
    await pool.query('INSERT INTO vendedores (nombre) VALUES ($1)', [nombre.trim()]);
    res.json({ ok: true });
  } catch(e) { res.status(409).json({ error: 'Ya existe' }); }
});

// PATCH /api/vendedores/:nombre — renombrar vendedor
app.patch('/api/vendedores/:nombre', async (req, res) => {
  const { nombre } = req.params;
  const { nombre: nuevo } = req.body;
  if (!nuevo) return res.status(400).json({ error: 'Falta nombre nuevo' });
  try {
    await pool.query('UPDATE vendedores SET nombre=$1 WHERE nombre=$2', [nuevo.trim(), nombre]);
    await pool.query('UPDATE clientes_busqueda SET vendedor=$1 WHERE vendedor=$2', [nuevo.trim(), nombre]);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }) }
});

// DELETE /api/vendedores/:nombre — eliminar vendedor
app.delete('/api/vendedores/:nombre', async (req, res) => {
  const { nombre } = req.params;
  try {
    await pool.query('DELETE FROM vendedores WHERE nombre=$1', [nombre]);
    await pool.query("UPDATE clientes_busqueda SET vendedor='' WHERE vendedor=$1", [nombre]);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }) }
});
// ── FIN VENDEDORES ────────────────────────────────────────────────────────────

// ── KOMMO: webhook para pedir autos y calificar clientes por banco ───────────
const kommoMod = require('./kommo-webhook')
kommoMod(app, pool, buscarEnStock)

// ── PROMO 100% FINANCIADO (landing promos-0km): califica solo con Bancor y Nación ──
require('./promo100')(app, pool, kommoMod)

// ── TUTU MARKET: web pública con el stock (sin precios) ── ver market.js
// ── PROVEEDORES: listas de autos de proveedores (CSV/Excel + ZIP de fotos) ── ver proveedores.js
const proveedoresMod = require('./proveedores')(app, pool)
require('./market')(app, pool, proveedoresMod)

// ── KOMMO (SOLO LECTURA) ─────────────────────────────────────────────
// Panel "Kommo" de Ruthina: chat con Claude que consulta Kommo. Nunca escribe en Kommo.
// Variables de entorno en Railway: KOMMO_LECTURA_TOKEN (obligatoria, token de larga duración; es distinta de KOMMO_TOKEN, que usa el webhook para ESCRIBIR en Kommo),
// KOMMO_SUBDOMAIN (opcional, por defecto admtutuautomotores), KOMMO_PANEL_PASS (opcional, por defecto tutu2026)
const crypto = require('crypto')
const KOMMO_SUBDOMAIN = process.env.KOMMO_SUBDOMAIN || 'admtutuautomotores'
const KOMMO_BASE = process.env.KOMMO_BASE_URL || `https://${KOMMO_SUBDOMAIN}.kommo.com`
const KOMMO_PASS = process.env.KOMMO_PANEL_PASS || 'tutu2026'
const KOMMO_MODEL = process.env.KOMMO_MODEL || 'claude-sonnet-4-6'
const KOMMO_ANTHROPIC_URL = process.env.KOMMO_ANTHROPIC_URL || 'https://api.anthropic.com/v1/messages'
const kommoSesiones = new Map()   // token -> expira (ms)
const kommoIntentos = new Map()   // ip -> { n, hasta }
function kommoTokenLectura() { return process.env.KOMMO_LECTURA_TOKEN || '' }
const KOMMO_SESION_MS = 12 * 3600 * 1000
const KOMMO_STATUS_GANADO = 142, KOMMO_STATUS_PERDIDO = 143

function kommoHoyARG() { return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10) }
function kommoEpoch(fechaStr, finDelDia) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fechaStr || ''))
  if (!m) return null
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3], 3, 0, 0) / 1000   // 00:00 hora Argentina (UTC-3)
  return finDelDia ? t + 86399 : t
}
function kommoFechaARG(ts) { return ts ? new Date((ts - 3 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ') : '' }
function kommoNorm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim() }

async function kommoGet(pathAndQuery, intento = 0) {
  if (!kommoTokenLectura()) throw new Error('Falta configurar KOMMO_LECTURA_TOKEN en Railway (variables del servicio de Ruthina).')
  const r = await fetch(KOMMO_BASE + pathAndQuery, { headers: { Authorization: 'Bearer ' + kommoTokenLectura(), Accept: 'application/json' }, timeout: 60000 })
  if (r.status === 204) return {}
  if (r.status === 429 && intento < 3) { await new Promise(s => setTimeout(s, 1200)); return kommoGet(pathAndQuery, intento + 1) }
  if (r.status === 401) throw new Error('Kommo rechazó el token (401). Hay que generar uno nuevo y cargarlo en KOMMO_LECTURA_TOKEN.')
  if (!r.ok) throw new Error('Kommo respondió ' + r.status + ': ' + (await r.text()).slice(0, 200))
  return r.json()
}
function kommoQS(params) {
  const p = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (Array.isArray(v)) v.forEach(x => p.append(k + '[]', x))
    else if (v !== undefined && v !== null && v !== '') p.append(k, v)
  }
  return p.toString().replace(/%5B/g, '[').replace(/%5D/g, ']')
}
async function kommoPaginar(path, params, clave, limite, maxPaginas) {
  const out = []
  for (let page = 1; page <= maxPaginas; page++) {
    const d = await kommoGet(path + '?' + kommoQS({ ...params, limit: limite, page }))
    const items = (d._embedded && d._embedded[clave]) || []
    out.push(...items)
    if (!d._links || !d._links.next || !items.length) return { items: out, truncado: false }
  }
  return { items: out, truncado: true }
}

let kommoCache = { t: 0, usuarios: null, embudos: null }
async function kommoUsuarios() {
  if (kommoCache.usuarios && Date.now() - kommoCache.t < 600000) return kommoCache.usuarios
  const { items } = await kommoPaginar('/api/v4/users', {}, 'users', 250, 4)
  kommoCache.usuarios = items.map(u => ({ id: u.id, nombre: u.name, email: u.email })); kommoCache.t = Date.now()
  return kommoCache.usuarios
}
async function kommoEmbudos() {
  if (kommoCache.embudos && Date.now() - kommoCache.t < 600000) return kommoCache.embudos
  const d = await kommoGet('/api/v4/leads/pipelines')
  kommoCache.embudos = ((d._embedded && d._embedded.pipelines) || []).map(p => ({
    id: p.id, nombre: p.name,
    etapas: (((p._embedded || {}).statuses) || []).map(s => ({ id: s.id, nombre: s.name, tipo: s.id === KOMMO_STATUS_GANADO ? 'ganado' : s.id === KOMMO_STATUS_PERDIDO ? 'perdido' : 'abierto' }))
  }))
  return kommoCache.embudos
}
async function kommoResolverVendedor(v) {
  const us = await kommoUsuarios()
  if (v === undefined || v === null || v === '') return null
  if (/^\d+$/.test(String(v))) { const u = us.find(x => String(x.id) === String(v)); if (u) return u }
  const q = kommoNorm(v)
  const exactos = us.filter(u => kommoNorm(u.nombre) === q)
  if (exactos.length === 1) return exactos[0]
  const parc = us.filter(u => kommoNorm(u.nombre).includes(q) || q.includes(kommoNorm(u.nombre)))
  if (parc.length === 1) return parc[0]
  if (parc.length > 1) throw new Error('Hay varios vendedores que coinciden con "' + v + '": ' + parc.map(u => u.nombre).join(', ') + '. Pedile al usuario que aclare cuál.')
  throw new Error('No encontré un vendedor llamado "' + v + '". Vendedores: ' + us.map(u => u.nombre).join(', '))
}
async function kommoNombresEtapas() {
  const mapa = {}
  for (const p of await kommoEmbudos()) for (const e of p.etapas) mapa[e.id] = { etapa: e.nombre, embudo: p.nombre, tipo: e.tipo }
  return mapa
}

const KOMMO_TOOLS = [
  { name: 'listar_vendedores', description: 'Lista los usuarios (vendedores) de Kommo con su id y nombre.', input_schema: { type: 'object', properties: {} } },
  { name: 'listar_embudos', description: 'Lista los embudos de Kommo y sus etapas (columnas).', input_schema: { type: 'object', properties: {} } },
  { name: 'leads_vendedor', description: 'Leads asignados a un vendedor: total, cantidad por embudo y etapa, y un listado de los más recientes. Por defecto solo leads abiertos (ni ganados ni perdidos).', input_schema: { type: 'object', properties: {
    vendedor: { type: 'string', description: 'Nombre (o parte) o id del vendedor. Si se omite, cuenta los leads de todo el equipo.' },
    estado: { type: 'string', enum: ['abiertos', 'ganados', 'perdidos', 'todos'], description: 'Por defecto abiertos.' },
    creados_desde: { type: 'string', description: 'YYYY-MM-DD (hora Argentina). Opcional.' },
    creados_hasta: { type: 'string', description: 'YYYY-MM-DD. Opcional.' } } } },
  { name: 'actividad_vendedor', description: 'Actividad de comunicación en un rango de fechas: mensajes y llamadas salientes, y con CUÁNTOS clientes distintos habló (conversaciones distintas con mensajes salientes). Sin vendedor devuelve el ranking de todo el equipo. Por defecto es el día de hoy.', input_schema: { type: 'object', properties: {
    vendedor: { type: 'string', description: 'Nombre o id. Si se omite, todo el equipo.' },
    desde: { type: 'string', description: 'YYYY-MM-DD hora Argentina. Por defecto hoy.' },
    hasta: { type: 'string', description: 'YYYY-MM-DD. Por defecto igual a desde.' } } } },
  { name: 'mensajes_sin_contestar', description: 'Conversaciones de chat donde el ÚLTIMO mensaje fue del cliente y ningún vendedor respondió después, agrupadas por vendedor (el responsable del lead). Ignora leads ya ganados o perdidos. Mira los últimos N días (por defecto 7). Devuelve cantidad por vendedor, cuánto hace que espera el más antiguo y ejemplos.', input_schema: { type: 'object', properties: {
    vendedor: { type: 'string', description: 'Nombre o id. Si se omite, todo el equipo.' },
    dias: { type: 'number', description: 'Cuántos días hacia atrás mirar (1 a 30). Por defecto 7.' } } } },
  { name: 'buscar_lead', description: 'Busca leads por texto (nombre del lead, teléfono, etc.) y muestra etapa y vendedor.', input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] } }
]

async function kommoHerramienta(nombre, a) {
  a = a || {}
  if (nombre === 'listar_vendedores') return await kommoUsuarios()
  if (nombre === 'listar_embudos') return await kommoEmbudos()
  if (nombre === 'leads_vendedor') {
    const u = await kommoResolverVendedor(a.vendedor)
    const estado = a.estado || 'abiertos'
    const params = {}
    if (u) params['filter[responsible_user_id]'] = [u.id]
    const d1 = kommoEpoch(a.creados_desde, false), d2 = kommoEpoch(a.creados_hasta, true)
    if (d1) params['filter[created_at][from]'] = d1
    if (d2) params['filter[created_at][to]'] = d2
    const { items, truncado } = await kommoPaginar('/api/v4/leads', params, 'leads', 250, 12)
    const etapas = await kommoNombresEtapas()
    const sel = items.filter(l => estado === 'todos' || (estado === 'abiertos' ? ![142, 143].includes(l.status_id) : estado === 'ganados' ? l.status_id === 142 : l.status_id === 143))
    const porEtapa = {}
    sel.forEach(l => { const e = etapas[l.status_id] || { etapa: 'etapa ' + l.status_id, embudo: '?' }; const k = e.embudo + ' › ' + e.etapa; porEtapa[k] = (porEtapa[k] || 0) + 1 })
    const us = await kommoUsuarios()
    const nom = id => (us.find(x => x.id === id) || {}).nombre || String(id)
    return {
      vendedor: u ? u.nombre : 'todo el equipo', estado, total: sel.length,
      aviso: truncado ? 'Hay más leads de los que se pudieron leer; el total es un mínimo.' : undefined,
      por_etapa: Object.entries(porEtapa).sort((x, y) => y[1] - x[1]).map(([etapa, cantidad]) => ({ etapa, cantidad })),
      ultimos: sel.sort((x, y) => (y.updated_at || 0) - (x.updated_at || 0)).slice(0, 40).map(l => ({
        id: l.id, nombre: l.name, vendedor: u ? undefined : nom(l.responsible_user_id), etapa: (etapas[l.status_id] || {}).etapa, precio: l.price || undefined,
        creado: kommoFechaARG(l.created_at), ultima_actualizacion: kommoFechaARG(l.updated_at) }))
    }
  }
  if (nombre === 'actividad_vendedor') {
    const u = await kommoResolverVendedor(a.vendedor)
    const desde = a.desde || kommoHoyARG(), hasta = a.hasta || desde
    const params = { 'filter[type]': ['outgoing_chat_message', 'outgoing_call'],
      'filter[created_at][from]': kommoEpoch(desde, false), 'filter[created_at][to]': kommoEpoch(hasta, true) }
    if (u) params['filter[created_by]'] = [u.id]
    const { items, truncado } = await kommoPaginar('/api/v4/events', params, 'events', 100, 40)
    const us = await kommoUsuarios()
    const por = {}
    items.forEach(ev => {
      const uid = ev.created_by
      if (!uid || (u && uid !== u.id)) return
      const p = por[uid] = por[uid] || { msgs: 0, llamadas: 0, convs: new Set() }
      if (ev.type === 'outgoing_chat_message') { p.msgs++; p.convs.add(ev.entity_type + ':' + ev.entity_id) }
      else if (ev.type === 'outgoing_call') p.llamadas++
    })
    const filas = Object.entries(por).map(([uid, p]) => ({
      vendedor: (us.find(x => String(x.id) === String(uid)) || {}).nombre || ('usuario ' + uid),
      clientes_distintos_con_mensaje_saliente: p.convs.size, mensajes_salientes: p.msgs, llamadas_salientes: p.llamadas }))
      .sort((x, y) => y.clientes_distintos_con_mensaje_saliente - x.clientes_distintos_con_mensaje_saliente)
    return { desde, hasta, vendedor: u ? u.nombre : 'todo el equipo',
      aviso: truncado ? 'El período tiene tantos eventos que se leyó solo una parte; las cifras son un mínimo.' : undefined,
      nota: 'Se cuenta lo que el vendedor envió o llamó; los mensajes entrantes de clientes no se atribuyen a un vendedor.',
      resultado: u ? (filas[0] || { vendedor: u.nombre, clientes_distintos_con_mensaje_saliente: 0, mensajes_salientes: 0, llamadas_salientes: 0 }) : filas }
  }
  if (nombre === 'mensajes_sin_contestar') {
    const u = await kommoResolverVendedor(a.vendedor)
    const dias = Math.min(Math.max(Math.round(Number(a.dias) || 7), 1), 30)
    const ahora = Math.floor(Date.now() / 1000)
    const params = { 'filter[type]': ['incoming_chat_message', 'outgoing_chat_message'], 'filter[created_at][from]': ahora - dias * 86400, 'filter[created_at][to]': ahora }
    const { items, truncado } = await kommoPaginar('/api/v4/events', params, 'events', 100, 60)
    // última actividad de cada conversación (lead o contacto)
    const ultimo = {}
    items.forEach(ev => {
      if (!ev.entity_id || !ev.created_at) return
      const k = ev.entity_type + ':' + ev.entity_id
      if (!ultimo[k] || ev.created_at > ultimo[k].t) ultimo[k] = { t: ev.created_at, entrante: ev.type === 'incoming_chat_message', tipo: ev.entity_type, id: ev.entity_id }
    })
    const pendientes = Object.values(ultimo).filter(x => x.entrante)
    const ids = tipo => pendientes.filter(x => x.tipo === tipo).map(x => x.id)
    const info = {}   // 'lead:ID' -> { nombre, responsable, status }
    for (const [tipo, ruta, clave] of [['lead', '/api/v4/leads', 'leads'], ['contact', '/api/v4/contacts', 'contacts']]) {
      const lista = ids(tipo)
      for (let i = 0; i < lista.length; i += 50) {
        const d = await kommoGet(ruta + '?' + kommoQS({ 'filter[id]': lista.slice(i, i + 50), limit: 250 }))
        for (const e of ((d._embedded && d._embedded[clave]) || [])) info[tipo + ':' + e.id] = { nombre: e.name, responsable: e.responsible_user_id, status: e.status_id }
      }
    }
    const us = await kommoUsuarios()
    const nom = id => (us.find(x => x.id === id) || {}).nombre || ('usuario ' + id)
    const por = {}
    let cerrados = 0, sinDatos = 0
    pendientes.forEach(x => {
      const e = info[x.tipo + ':' + x.id]
      if (!e) { sinDatos++; return }
      if (x.tipo === 'lead' && (e.status === KOMMO_STATUS_GANADO || e.status === KOMMO_STATUS_PERDIDO)) { cerrados++; return }
      if (u && e.responsable !== u.id) return
      const p = por[e.responsable] = por[e.responsable] || { lista: [] }
      p.lista.push({ id: x.id, tipo: x.tipo === 'lead' ? 'lead' : 'contacto', cliente: e.nombre, espera_horas: Math.round((ahora - x.t) / 360) / 10, ultimo_mensaje_del_cliente: kommoFechaARG(x.t) })
    })
    const filas = Object.entries(por).map(([uid, p]) => {
      p.lista.sort((m, n) => n.espera_horas - m.espera_horas)
      return { vendedor: nom(Number(uid)), sin_contestar: p.lista.length, espera_mas_larga_horas: p.lista[0].espera_horas, ejemplos_mas_antiguos: p.lista.slice(0, 5) }
    }).sort((m, n) => n.sin_contestar - m.sin_contestar)
    return { dias_revisados: dias, vendedor: u ? u.nombre : 'todo el equipo',
      total_sin_contestar: filas.reduce((s, f) => s + f.sin_contestar, 0), por_vendedor: filas,
      aviso: truncado ? 'Hay tantos mensajes en el período que se leyó solo una parte; los números pueden ser menores a los reales. Probá con menos días.' : undefined,
      nota: 'Cuenta conversaciones cuyo último mensaje es del cliente y nadie respondió después. No cuenta leads ganados/perdidos (' + cerrados + ' ignorados).' + (sinDatos ? ' ' + sinDatos + ' conversaciones no se pudieron asignar a un lead o contacto.' : '') }
  }
  if (nombre === 'buscar_lead') {
    const d = await kommoGet('/api/v4/leads?' + kommoQS({ query: String(a.texto || '').slice(0, 80), limit: 15 }))
    const ls = (d._embedded && d._embedded.leads) || []
    const etapas = await kommoNombresEtapas(), us = await kommoUsuarios()
    return { encontrados: ls.length, leads: ls.map(l => ({ id: l.id, nombre: l.name, etapa: (etapas[l.status_id] || {}).etapa, embudo: (etapas[l.status_id] || {}).embudo,
      vendedor: (us.find(x => x.id === l.responsible_user_id) || {}).nombre, precio: l.price || undefined, creado: kommoFechaARG(l.created_at), ultima_actualizacion: kommoFechaARG(l.updated_at) })) }
  }
  throw new Error('Herramienta desconocida: ' + nombre)
}

function kommoAuth(req, res, next) {
  const t = req.headers['x-kommo-token']
  const exp = t && kommoSesiones.get(t)
  if (!exp || exp < Date.now()) { if (t) kommoSesiones.delete(t); return res.status(401).json({ error: 'sesion' }) }
  next()
}
app.post('/api/kommo/login', (req, res) => {
  const ip = String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim()
  const reg = kommoIntentos.get(ip) || { n: 0, hasta: 0 }
  if (reg.hasta > Date.now()) return res.status(429).json({ error: 'Demasiados intentos. Probá de nuevo en unos minutos.' })
  const a = Buffer.from(String((req.body && req.body.password) || '')), b = Buffer.from(KOMMO_PASS)
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b)
  if (!ok) {
    reg.n++; if (reg.n >= 5) { reg.hasta = Date.now() + 10 * 60000; reg.n = 0 }
    kommoIntentos.set(ip, reg)
    return res.status(401).json({ error: 'Contraseña incorrecta' })
  }
  kommoIntentos.delete(ip)
  const token = crypto.randomBytes(24).toString('hex')
  kommoSesiones.set(token, Date.now() + KOMMO_SESION_MS)
  res.json({ ok: true, token, configurado: !!kommoTokenLectura() })
})
app.post('/api/kommo/chat', kommoAuth, async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return res.status(500).json({ error: 'Falta ANTHROPIC_API_KEY en el servidor.' })
  const hist = Array.isArray(req.body && req.body.messages) ? req.body.messages.slice(-20) : []
  const messages = hist.filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim()).map(m => ({ role: m.role, content: m.content.slice(0, 4000) }))
  if (!messages.length || messages[messages.length - 1].role !== 'user') return res.status(400).json({ error: 'Mensaje vacío' })
  const system = `Sos el asistente de Kommo CRM de Tutu Automotores (concesionaria de Córdoba, Argentina). Respondés en español rioplatense, claro y breve. Hoy es ${kommoHoyARG()} (hora de Argentina).
Consultás Kommo SOLO en modo lectura con las herramientas; nunca podés modificar nada en Kommo, y si te lo piden, decí que este panel es solo de consulta.
Reglas: usá siempre las herramientas para obtener datos y nunca inventes cifras. Si una herramienta devuelve un aviso o un error, decíselo al usuario. Si el nombre del vendedor es ambiguo, preguntá cuál. "Hoy" es el día de hoy en hora argentina. Para "mensajes sin contestar" usá la herramienta mensajes_sin_contestar y aclará que son conversaciones donde el último mensaje fue del cliente. Cuando hables de "con cuántos habló", explicá que son clientes distintos a los que el vendedor les envió al menos un mensaje en Kommo. Presentá listas con guiones, sin tablas.`
  const usadas = []
  // Límite total: si pasan KOMMO_CHAT_LIMITE_SEG (3 min) se responde con lo que se alcanzó a obtener
  const LIMITE_MS = Math.max(20, Number(process.env.KOMMO_CHAT_LIMITE_SEG || 180)) * 1000
  const t0 = Date.now()
  const quedan = () => LIMITE_MS - (Date.now() - t0)
  const obtenidos = []   // lo que devolvieron las herramientas (para el aviso de último recurso)
  const conTope = (promesa, ms, msg) => Promise.race([promesa, new Promise((_, no) => setTimeout(() => no(new Error(msg)), Math.max(ms, 1)))])
  const llamarIA = async (msgs, conHerramientas, ms) => {
    const ctl = new AbortController()
    const timer = setTimeout(() => ctl.abort(), Math.max(ms, 3000))
    try {
      const r = await fetch(KOMMO_ANTHROPIC_URL, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(Object.assign({ model: KOMMO_MODEL, max_tokens: 1500, system, messages: msgs }, conHerramientas ? { tools: KOMMO_TOOLS } : {})) })
      const d = await r.json()
      return { r, d }
    } finally { clearTimeout(timer) }
  }
  // respuesta con lo que hay: primero le pedimos a la IA que cierre sin herramientas; si no llega, se devuelve lo obtenido tal cual
  const responderConLoQueHay = async (motivo) => {
    try {
      const msgs = messages.concat([{ role: 'user', content: 'Se acabó el tiempo (' + motivo + '). Respondé ya, sin usar más herramientas, con lo que obtuviste hasta ahora. Aclará brevemente qué parte quedó incompleta y qué se puede preguntar de forma más puntual para completarla.' }])
      const { r, d } = await llamarIA(msgs, false, 45000)
      const texto = r.ok ? (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim() : ''
      if (texto) return texto
    } catch (e) { console.error('Kommo chat parcial:', e.message) }
    return obtenidos.length
      ? 'Tardó más de lo esperado, esto es lo que alcancé a obtener de Kommo:\n' + obtenidos.map(x => '- ' + x.slice(0, 1500)).join('\n')
      : 'Kommo tardó más de lo esperado y todavía no tengo datos. Probá con una pregunta más puntual (un solo vendedor o solo hoy).'
  }
  try {
    for (let i = 0; i < 8; i++) {
      if (quedan() < 15000) return res.json({ respuesta: await responderConLoQueHay('pasaron más de ' + Math.round(LIMITE_MS / 60000) + ' minutos'), parcial: true, herramientas: usadas })
      let r, d
      try { ({ r, d } = await llamarIA(messages, true, quedan())) }
      catch (e) { if (e.name === 'AbortError') return res.json({ respuesta: await responderConLoQueHay('la IA tardó demasiado'), parcial: true, herramientas: usadas }); throw e }
      if (!r.ok) { console.error('❌ Kommo chat Anthropic:', r.status, JSON.stringify(d).slice(0, 300)); return res.status(502).json({ error: (d.error && d.error.message) || 'Error de la IA' }) }
      const usos = (d.content || []).filter(b => b.type === 'tool_use')
      if (d.stop_reason !== 'tool_use' || !usos.length) {
        const texto = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim()
        return res.json({ respuesta: texto || 'No pude armar una respuesta.', herramientas: usadas })
      }
      messages.push({ role: 'assistant', content: d.content })
      const resultados = await Promise.all(usos.map(async u => {
        usadas.push(u.name)
        let contenido, esError = false
        try {
          contenido = JSON.stringify(await conTope(kommoHerramienta(u.name, u.input), quedan() - 10000, 'Esta consulta tardó demasiado y se cortó')).slice(0, 40000)
          obtenidos.push(u.name + ': ' + contenido)
        } catch (e) { contenido = 'Error: ' + e.message; esError = true; console.error('Kommo herramienta', u.name, e.message) }
        return { type: 'tool_result', tool_use_id: u.id, content: contenido, is_error: esError }
      }))
      messages.push({ role: 'user', content: resultados })
    }
    res.json({ respuesta: await responderConLoQueHay('demasiados pasos'), parcial: true, herramientas: usadas })
  } catch (e) { console.error('Kommo chat:', e.message); res.status(500).json({ error: e.message }) }
})
// ── FIN KOMMO ────────────────────────────────────────────────────────

app.use(express.static(path.join(__dirname, 'public')))

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log(`🚀 Servidor en puerto ${PORT}`))
