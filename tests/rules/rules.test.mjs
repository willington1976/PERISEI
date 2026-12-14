/* Pruebas de ../../firestore.rules contra el emulador (proyecto demo-perisei: nunca toca el real).
   Las reglas se leen del archivo de la raíz tal cual; aquí no se modifican. */
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  serverTimestamp, Timestamp, arrayUnion, arrayRemove, setLogLevel
} from 'firebase/firestore';

setLogLevel('silent');
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Sin emulador: ejecutar con "npm test".');

const D = '@aerocivil.gov.co';
const LECTOR = 'lector' + D, EDITOR = 'editor.skyp' + D, EDITOR_IB = 'editor.skib' + D, ADMIN = 'admin' + D;
const SINVER = 'sinverificar' + D, OTRO = 'persona@gmail.com';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-perisei',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') }
  });
});

const ayer = () => Timestamp.fromMillis(Date.now() - 864e5);
const sembrado = (editor = EDITOR) => ({ tipo: 'puente', nombre: 'Puente angosto', nota: '', lat: 5.32, lon: -72.38, verificado: ayer(), vence: null, editor });
const perfil = (email, extra = {}) => ({ nombre: 'Nombre Apellido', estacion: 'SKYP', email, creado: ayer(), ultimoAcceso: ayer(), ...extra });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore(), s = (p, d) => setDoc(doc(db, p), d);
    // Las cuentas no válidas (sin verificar, otro dominio) figuran a propósito como editor y admin.
    await s('config/admin', { administradores: [ADMIN, SINVER, OTRO] });
    await s('estaciones/SKYP', { editores: [EDITOR, SINVER, OTRO] });
    await s('estaciones/SKIB', { editores: [EDITOR_IB] });
    await s('estaciones/SKYP/puntos/p1', sembrado());
    await s('estaciones/SKIB/puntos/p1', sembrado(EDITOR_IB));
    await s('usuarios/u-lector', perfil(LECTOR));
    await s('usuarios/u-otro', perfil('companero' + D));
    await s('usuarios/u-intruso', perfil(OTRO));
    await s('otra/x', { a: 1 });
  });
});

const como = (uid, email, verificado = true) => env.authenticatedContext(uid, { email, email_verified: verificado }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const lector = () => como('u-lector', LECTOR);
const editor = () => como('u-editor', EDITOR);
const admin = () => como('u-admin', ADMIN);

// Punto tal como lo escribe estForm() en index.html
const punto = (email = EDITOR, extra = {}) => ({ tipo: 'cierre', nombre: 'Obra en la vía', nota: 'Paso a un carril', lat: 5.319, lon: -72.384,
  verificado: serverTimestamp(), vence: null, editor: email, ...extra });
const sin = (o, k) => { const c = { ...o }; delete c[k]; return c; };

const filas = [];
async function intento(op) {
  try { await op(); return 'permite'; }
  catch (e) { return e.code === 'permission-denied' ? 'niega' : `ERROR ${e.code || e.message}`; }
}
// checks: [descripción, 'permite' | 'niega', operación]. Se ejecutan en orden y se informan todos los fallos.
function caso(grupo, nombre, checks, sondeo = false) {
  test(`${grupo} ${nombre}`, async () => {
    const res = [];
    for (const [d, esp, op] of checks) res.push({ d, esp, real: await intento(op) });
    filas.push({ grupo, nombre, res, sondeo });
    const mal = res.filter(r => r.real !== r.esp);
    assert.equal(mal.length, 0, mal.map(r => `${r.d}: esperado ${r.esp}, real ${r.real}`).join('\n'));
  });
}

// Batería completa: todo debe negarse (casos 1 a 3)
function bateria(db, uid, email) {
  const g = p => () => getDoc(doc(db(), p)), l = p => () => getDocs(collection(db(), p));
  return [
    ['leer un punto', 'niega', g('estaciones/SKYP/puntos/p1')],
    ['listar puntos', 'niega', l('estaciones/SKYP/puntos')],
    ['crear punto', 'niega', () => setDoc(doc(db(), 'estaciones/SKYP/puntos/n'), punto(email))],
    ['editar punto', 'niega', () => updateDoc(doc(db(), 'estaciones/SKYP/puntos/p1'), { verificado: serverTimestamp(), editor: email })],
    ['borrar punto', 'niega', () => deleteDoc(doc(db(), 'estaciones/SKYP/puntos/p1'))],
    ['leer perfil (propio uid)', 'niega', g(`usuarios/${uid}`)],
    ['crear perfil propio', 'niega', () => setDoc(doc(db(), `usuarios/${uid}-nuevo`), perfil(email))],
    ['escribir perfil (propio uid)', 'niega', () => setDoc(doc(db(), `usuarios/${uid}`), perfil(email))],
    ['listar usuarios', 'niega', l('usuarios')],
    ['leer estaciones/SKYP', 'niega', g('estaciones/SKYP')],
    ['listar estaciones', 'niega', l('estaciones')],
    ['escribir estaciones/SKYP', 'niega', () => setDoc(doc(db(), 'estaciones/SKYP'), { editores: [email] })],
    ['leer config/admin', 'niega', g('config/admin')],
    ['escribir config/admin', 'niega', () => setDoc(doc(db(), 'config/admin'), { administradores: [email] })],
    ['leer otra colección', 'niega', g('otra/x')],
    ['escribir otra colección', 'niega', () => setDoc(doc(db(), 'otra/y'), { a: 1 })]
  ];
}

/* 1 · Sin sesión */
caso('1', 'Sin sesión: nada', bateria(anon, 'u-lector', LECTOR));

/* 2 · Sin verificar (aunque figure como editor y admin) */
caso('2', 'Correo sin verificar (listado como editor y admin): nada', bateria(() => como('u-sinver', SINVER, false), 'u-sinver', SINVER));
caso('2', 'Token con correo pero sin el campo email_verified: nada', [
  ['leer punto', 'niega', () => getDoc(doc(env.authenticatedContext('u-x', { email: LECTOR }).firestore(), 'estaciones/SKYP/puntos/p1'))]
]);

/* 3 · Otro dominio */
caso('3', 'gmail verificado (listado como editor y admin): nada', bateria(() => como('u-intruso', OTRO), 'u-intruso', OTRO));
caso('3', 'Dominios parecidos', ['x@aerocivil.gov.co.evil.com', 'x@evilaerocivil.gov.co', 'x@sub.aerocivil.gov.co', 'x@aerocivilXgov.co', 'x@aerocivil.gov', 'aerocivil.gov.co@gmail.com']
  .map(m => [m, 'niega', () => getDoc(doc(como('u-p', m), 'estaciones/SKYP/puntos/p1'))]));

/* 4 · Lector del dominio */
caso('4', 'Lee puntos de cualquier estación', [
  ['punto SKYP', 'permite', () => getDoc(doc(lector(), 'estaciones/SKYP/puntos/p1'))],
  ['lista SKYP', 'permite', () => getDocs(collection(lector(), 'estaciones/SKYP/puntos'))],
  ['lista SKIB', 'permite', () => getDocs(collection(lector(), 'estaciones/SKIB/puntos'))],
  ['lista estación sin documento', 'permite', () => getDocs(collection(lector(), 'estaciones/SKMD/puntos'))]
]);
caso('4', 'No escribe puntos', [
  ['crear', 'niega', () => setDoc(doc(lector(), 'estaciones/SKYP/puntos/n'), punto(LECTOR))],
  ['crear firmando como el editor', 'niega', () => setDoc(doc(lector(), 'estaciones/SKYP/puntos/n'), punto(EDITOR))],
  ['verificar hoy', 'niega', () => updateDoc(doc(lector(), 'estaciones/SKYP/puntos/p1'), { verificado: serverTimestamp(), editor: LECTOR })],
  ['borrar', 'niega', () => deleteDoc(doc(lector(), 'estaciones/SKYP/puntos/p1'))],
  ['crear en estación sin documento', 'niega', () => setDoc(doc(lector(), 'estaciones/SKMD/puntos/n'), punto(LECTOR))]
]);
caso('4', 'No lee usuarios, estaciones/{OACI} ni config/admin', [
  ['perfil ajeno', 'niega', () => getDoc(doc(lector(), 'usuarios/u-otro'))],
  ['listar usuarios', 'niega', () => getDocs(collection(lector(), 'usuarios'))],
  ['estaciones/SKYP', 'niega', () => getDoc(doc(lector(), 'estaciones/SKYP'))],
  ['listar estaciones', 'niega', () => getDocs(collection(lector(), 'estaciones'))],
  ['config/admin', 'niega', () => getDoc(doc(lector(), 'config/admin'))],
  ['escribir estaciones/SKYP', 'niega', () => updateDoc(doc(lector(), 'estaciones/SKYP'), { editores: arrayUnion(LECTOR) })],
  ['escribir config/admin', 'niega', () => updateDoc(doc(lector(), 'config/admin'), { administradores: arrayUnion(LECTOR) })],
  ['otra colección', 'niega', () => getDoc(doc(lector(), 'otra/x'))]
]);
caso('4', 'Perfil propio: lee, crea y actualiza (cargas de auth.js e index.html)', [
  ['leer propio', 'permite', () => getDoc(doc(lector(), 'usuarios/u-lector'))],
  ['leer propio inexistente', 'permite', () => getDoc(doc(como('u-nuevo', 'nuevo' + D), 'usuarios/u-nuevo'))],
  ['crear (registro)', 'permite', () => setDoc(doc(como('u-nuevo', 'nuevo' + D), 'usuarios/u-nuevo'),
    { nombre: 'Nuevo Bombero', estacion: 'SKMD', email: 'nuevo' + D, creado: serverTimestamp(), ultimoAcceso: serverTimestamp() })],
  ['actualizar acceso', 'permite', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { nombre: 'Nombre Apellido', estacion: 'SKYP', email: LECTOR, creado: ayer(), ultimoAcceso: serverTimestamp() })],
  ['cambiar estación base', 'permite', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { estacion: 'SKIB' })]
]);
caso('4', 'Perfil ajeno, borrado y perfil inválido: no', [
  ['escribir ajeno (con su email)', 'niega', () => updateDoc(doc(lector(), 'usuarios/u-otro'), { estacion: 'SKIB', email: LECTOR })],
  ['crear con uid ajeno', 'niega', () => setDoc(doc(lector(), 'usuarios/u-tercero'), perfil(LECTOR))],
  ['borrar propio', 'niega', () => deleteDoc(doc(lector(), 'usuarios/u-lector'))],
  ['email distinto al del token', 'niega', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { email: 'otro' + D })],
  ['campo extra (rol)', 'niega', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { rol: 'admin' })],
  ['nombre de 121', 'niega', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { nombre: 'a'.repeat(121) })],
  ['nombre no texto', 'niega', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { nombre: 5 })],
  ['estación de 41', 'niega', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { estacion: 'a'.repeat(41) })],
  ['sin nombre', 'niega', () => setDoc(doc(lector(), 'usuarios/u-lector'), sin(perfil(LECTOR), 'nombre'))]
]);

/* 5 · Editor de SKYP */
caso('5', 'Crea, edita, verifica y borra puntos de SKYP', [
  ['crear', 'permite', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/n'), punto())],
  ['crear con vencimiento', 'permite', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/v'), punto(EDITOR, { vence: Timestamp.fromMillis(Date.now() + 30 * 864e5) }))],
  ['editar (setDoc completo)', 'permite', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), punto(EDITOR, { nombre: 'Editado' }))],
  ['verificar hoy', 'permite', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { verificado: serverTimestamp(), editor: EDITOR })],
  ['borrar', 'permite', () => deleteDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'))]
]);
caso('5', 'Token con mayúsculas: se compara en minúsculas', [
  ['crear firmando en minúsculas', 'permite', () => setDoc(doc(como('u-editor', 'Editor.SKYP' + D), 'estaciones/SKYP/puntos/n'), punto(EDITOR))],
  ['crear firmando con mayúsculas', 'niega', () => setDoc(doc(como('u-editor', 'Editor.SKYP' + D), 'estaciones/SKYP/puntos/m'), punto('Editor.SKYP' + D))]
]);
caso('5', 'verificado y editor deben ser reales', [
  ['verificado en el pasado', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/n'), punto(EDITOR, { verificado: ayer() }))],
  ['verificado puesto por el cliente', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/n'), punto(EDITOR, { verificado: Timestamp.now() }))],
  ['editar sin renovar verificado', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { nombre: 'Editado' })],
  ['firmar como otro', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/n'), punto(LECTOR))]
]);
caso('5', 'No puede en SKIB ni en estación sin documento', [
  ['crear en SKIB', 'niega', () => setDoc(doc(editor(), 'estaciones/SKIB/puntos/n'), punto())],
  ['editar en SKIB', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKIB/puntos/p1'), { verificado: serverTimestamp(), editor: EDITOR })],
  ['borrar en SKIB', 'niega', () => deleteDoc(doc(editor(), 'estaciones/SKIB/puntos/p1'))],
  ['crear en SKMD (sin documento)', 'niega', () => setDoc(doc(editor(), 'estaciones/SKMD/puntos/n'), punto())],
  ['leer puntos de SKIB (sí)', 'permite', () => getDocs(collection(editor(), 'estaciones/SKIB/puntos'))]
]);
caso('5', 'Lee estaciones/SKYP y nada más de administración', [
  ['leer estaciones/SKYP', 'permite', () => getDoc(doc(editor(), 'estaciones/SKYP'))],
  ['leer estaciones/SKIB', 'niega', () => getDoc(doc(editor(), 'estaciones/SKIB'))],
  ['listar estaciones', 'niega', () => getDocs(collection(editor(), 'estaciones'))],
  ['añadir editor a SKYP', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP'), { editores: arrayUnion(LECTOR) })],
  ['borrar estaciones/SKYP', 'niega', () => deleteDoc(doc(editor(), 'estaciones/SKYP'))],
  ['listar usuarios', 'niega', () => getDocs(collection(editor(), 'usuarios'))],
  ['leer config/admin', 'niega', () => getDoc(doc(editor(), 'config/admin'))]
]);
caso('5', 'Al quitarlo de editores pierde el permiso', [
  ['admin lo quita', 'permite', () => setDoc(doc(admin(), 'estaciones/SKYP'), { editores: arrayRemove(EDITOR, SINVER, OTRO) }, { merge: true })],
  ['crear', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/n'), punto())],
  ['borrar', 'niega', () => deleteDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'))]
]);

/* 6 · Administrador */
const escribe = (oaci, data, opts) => () => setDoc(doc(admin(), `estaciones/${oaci}`), data, opts);
const correos = n => Array.from({ length: n }, (_, i) => `e${i}${D}`);
caso('6', 'Lee usuarios, estaciones y config/admin', [
  ['listar usuarios', 'permite', () => getDocs(collection(admin(), 'usuarios'))],
  ['perfil ajeno', 'permite', () => getDoc(doc(admin(), 'usuarios/u-otro'))],
  ['listar estaciones', 'permite', () => getDocs(collection(admin(), 'estaciones'))],
  ['estaciones/SKIB', 'permite', () => getDoc(doc(admin(), 'estaciones/SKIB'))],
  ['config/admin', 'permite', () => getDoc(doc(admin(), 'config/admin'))]
]);
caso('6', 'Escribe editores (carga de admSet: merge + arrayUnion/Remove)', [
  ['añadir en estación existente', 'permite', escribe('SKYP', { editores: arrayUnion(LECTOR) }, { merge: true })],
  ['quitar', 'permite', escribe('SKYP', { editores: arrayRemove(LECTOR) }, { merge: true })],
  ['crear estación nueva', 'permite', escribe('SKMD', { editores: arrayUnion(LECTOR) }, { merge: true })],
  ['lista vacía', 'permite', escribe('SKYP', { editores: [] })]
]);
caso('6', 'Máximo 10 correos', [
  ['10', 'permite', escribe('SKYP', { editores: correos(10) })],
  ['11', 'niega', escribe('SKYP', { editores: correos(11) })],
  ['arrayUnion que llega a 11', 'niega', async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP'), { editores: correos(10) }));
    await escribe('SKYP', { editores: arrayUnion(LECTOR) }, { merge: true })();
  }]
]);
caso('6', 'No escribe otros campos ni tipos distintos de lista', [
  ['solo otro campo', 'niega', escribe('SKMD', { nombre: 'Medellín' })],
  ['editores + otro campo', 'niega', escribe('SKYP', { editores: [LECTOR], nombre: 'Yopal' })],
  ['merge de otro campo', 'niega', escribe('SKYP', { nombre: 'Yopal' }, { merge: true })],
  ['editores como texto', 'niega', escribe('SKYP', { editores: LECTOR })],
  ['editores como mapa', 'niega', escribe('SKYP', { editores: { a: LECTOR } })],
  ['documento vacío', 'niega', escribe('SKMD', {})]
]);
caso('6', 'OACI de 4 letras mayúsculas', ['skyp', 'SkYP', 'SKY', 'SKYPX', 'SK1P', 'SK-P', 'SKÑP']
  .map(o => [o, 'niega', escribe(o, { editores: [LECTOR] })]));
caso('6', 'Fuera de su rol: sin puntos, sin config, sin tocar perfiles', [
  ['crear punto (no es editor)', 'niega', () => setDoc(doc(admin(), 'estaciones/SKYP/puntos/n'), punto(ADMIN))],
  ['borrar punto', 'niega', () => deleteDoc(doc(admin(), 'estaciones/SKYP/puntos/p1'))],
  ['escribir config/admin', 'niega', () => updateDoc(doc(admin(), 'config/admin'), { administradores: arrayUnion(LECTOR) })],
  ['editar perfil ajeno', 'niega', () => updateDoc(doc(admin(), 'usuarios/u-otro'), { estacion: 'SKIB' })],
  ['borrar perfil ajeno', 'niega', () => deleteDoc(doc(admin(), 'usuarios/u-otro'))],
  ['otra colección', 'niega', () => getDoc(doc(admin(), 'otra/x'))]
]);
caso('6', 'Sin config/admin nadie es administrador', [
  ['listar usuarios', 'niega', async () => {
    await env.withSecurityRulesDisabled(c => deleteDoc(doc(c.firestore(), 'config/admin')));
    await getDocs(collection(admin(), 'usuarios'));
  }],
  ['escribir estación', 'niega', escribe('SKYP', { editores: [LECTOR] })]
]);

const SERV = ['hospital', 'clinica', 'bomberos', 'policia', 'cruzroja', 'defensacivil', 'ejercito'];
/* Servicios de emergencia: mismo permiso que cualquier punto */
caso('5', 'Servicios: el editor de SKYP los crea (sin vencimiento)', SERV.map(t => [t, 'permite', () => setDoc(doc(editor(), `estaciones/SKYP/puntos/s-${t}`), punto(EDITOR, { tipo: t, nota: '', vence: null }))]));
caso('4', 'Servicios: un lector no los crea ni firmando como editor', SERV.flatMap(t => [
  [`${t} (lector)`, 'niega', () => setDoc(doc(lector(), `estaciones/SKYP/puntos/s-${t}`), punto(LECTOR, { tipo: t }))],
  [`${t} (lector firmando como editor)`, 'niega', () => setDoc(doc(lector(), `estaciones/SKYP/puntos/s-${t}`), punto(EDITOR, { tipo: t }))]]));
caso('5', 'Servicios: el editor de SKIB no los crea en SKYP', SERV.map(t => [t, 'niega', () => setDoc(doc(como('u-ib', EDITOR_IB), `estaciones/SKYP/puntos/s-${t}`), punto(EDITOR_IB, { tipo: t }))]));

/* Estación SEI: una por estación, siempre en el documento 'estacion-sei' */
const sei = (extra = {}) => punto(EDITOR, { tipo: 'estacionsei', nombre: 'Estación SEI', nota: '', vence: null, ...extra });
const ibEd = () => como('u-ib', EDITOR_IB);
caso('5', 'Estación SEI: el editor de SKYP la crea, la mueve y la borra', [
  ['crear con id estacion-sei', 'permite', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), sei())],
  ['volver a publicarla (mueve el punto)', 'permite', async () => { await setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), sei()); await setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), sei({ lat: 5.3, lon: -72.4 })); }],
  ['borrarla', 'permite', async () => { await setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), sei()); await deleteDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei')); }]
]);
caso('5', 'Estación SEI: el id y el tipo van juntos', [
  ['tipo estacionsei con otro id', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/otra'), sei())],
  ['tipo estacionsei con id de otro servicio', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/s-bomberos'), sei())],
  ['id estacion-sei con tipo bomberos', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), punto(EDITOR, { tipo: 'bomberos', nota: '' }))],
  ['id estacion-sei con tipo cierre', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), punto())],
  ['cambiar el tipo de un punto existente a estacionsei', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), sei())]
]);
caso('4', 'Estación SEI: un lector no la crea ni la edita', [
  ['crear', 'niega', () => setDoc(doc(lector(), 'estaciones/SKYP/puntos/estacion-sei'), sei({ editor: LECTOR }))],
  ['crear firmando como el editor', 'niega', () => setDoc(doc(lector(), 'estaciones/SKYP/puntos/estacion-sei'), sei())],
  ['borrar una existente', 'niega', async () => { await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP/puntos/estacion-sei'), { ...sei(), verificado: ayer() })); await deleteDoc(doc(lector(), 'estaciones/SKYP/puntos/estacion-sei')); }]
]);
caso('5', 'Estación SEI: el editor de SKIB no la toca en SKYP', [
  ['crear', 'niega', () => setDoc(doc(ibEd(), 'estaciones/SKYP/puntos/estacion-sei'), sei({ editor: EDITOR_IB }))],
  ['borrar una existente', 'niega', async () => { await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP/puntos/estacion-sei'), { ...sei(), verificado: ayer() })); await deleteDoc(doc(ibEd(), 'estaciones/SKYP/puntos/estacion-sei')); }],
  ['crear la suya en SKIB', 'permite', () => setDoc(doc(ibEd(), 'estaciones/SKIB/puntos/estacion-sei'), sei({ editor: EDITOR_IB }))]
]);

/* 7 · Datos inválidos (cada uno cambia una sola cosa respecto a un punto válido) */
let n = 0;
const crea = (esp, d, data) => [d, esp, () => setDoc(doc(editor(), `estaciones/SKYP/puntos/t${++n}`), data)];
const con = (esp, d, extra) => crea(esp, d, punto(EDITOR, extra));
caso('7', 'Tipos: los 6 puntos + 7 servicios sí (la Estación SEI, con su id fijo, arriba), el resto no', [
  ...['cierre', 'puente', 'obstaculo', 'acceso', 'agua', 'otro', ...SERV].map(t => con('permite', t, { tipo: t })),
  ...['riesgo', 'referencia', 'reunion', 'Hospital', 'hospitales', 'Cierre', 'EstacionSEI', 'estacion-sei', ''].map(t => con('niega', `"${t}"`, { tipo: t })),
  con('niega', 'número', { tipo: 1 })
]);
caso('7', 'Latitud y longitud', [
  con('permite', 'lat 90', { lat: 90 }), con('permite', 'lat -90', { lat: -90 }),
  con('permite', 'lon 180', { lon: 180 }), con('permite', 'lon -180', { lon: -180 }),
  con('niega', 'lat 90.000001', { lat: 90.000001 }), con('niega', 'lat -90.000001', { lat: -90.000001 }),
  con('niega', 'lon 180.000001', { lon: 180.000001 }), con('niega', 'lon -180.000001', { lon: -180.000001 }),
  con('niega', 'lat texto', { lat: '5.3' }), con('niega', 'lon null', { lon: null }),
  con('niega', 'lat NaN', { lat: NaN }), con('niega', 'lon Infinity', { lon: Infinity })
]);
caso('7', 'Nombre (1 a 80) y nota (hasta 300)', [
  con('permite', 'nombre 1', { nombre: 'a' }), con('permite', 'nombre 80', { nombre: 'a'.repeat(80) }),
  con('permite', 'nombre 80 con tildes', { nombre: 'ñ'.repeat(80) }),
  con('niega', 'nombre vacío', { nombre: '' }), con('niega', 'nombre 81', { nombre: 'a'.repeat(81) }),
  con('niega', 'nombre número', { nombre: 7 }),
  con('permite', 'nota 300', { nota: 'a'.repeat(300) }), crea('permite', 'sin nota', sin(punto(), 'nota')),
  con('niega', 'nota 301', { nota: 'a'.repeat(301) }), con('niega', 'nota número', { nota: 3 })
]);
caso('7', 'Campos extra, obligatorios y vence', [
  con('niega', 'campo extra', { rol: 'x' }),
  ...['tipo', 'nombre', 'lat', 'lon', 'verificado', 'editor'].map(k => crea('niega', `sin ${k}`, sin(punto(), k))),
  crea('permite', 'sin vence', sin(punto(), 'vence')),
  con('niega', 'vence texto', { vence: '2027-01-01' }), con('niega', 'vence número', { vence: 1800000000000 })
]);
caso('7', 'La validación también aplica al editar', [
  ['tipo inválido', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { tipo: 'x', verificado: serverTimestamp(), editor: EDITOR })],
  ['lat fuera', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { lat: 91, verificado: serverTimestamp(), editor: EDITOR })],
  ['campo extra', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { x: 1, verificado: serverTimestamp(), editor: EDITOR })],
  ['nombre vacío', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { nombre: '', verificado: serverTimestamp(), editor: EDITOR })]
]);

/* 8 · Impedimento de acceso: campo 'motivo' (solo en el tipo cierre; un cierre sin motivo, de datos viejos, sigue siendo válido) */
const MOT = ['puente', 'obra', 'derrumbe', 'inundacion', 'evento', 'barrera', 'otro'];
const cierreViejo = () => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP/puntos/cv'), { tipo: 'cierre', nombre: 'Cierre antiguo', nota: '', lat: 5.31, lon: -72.38, verificado: Timestamp.fromMillis(Date.now() - 40 * 864e5), vence: null, editor: EDITOR }));
const cierreConMotivo = () => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP/puntos/cm'), { tipo: 'cierre', motivo: 'obra', nombre: 'Obra', nota: '', lat: 5.31, lon: -72.38, verificado: Timestamp.fromMillis(Date.now() - 40 * 864e5), vence: null, editor: EDITOR }));
caso('8', 'Motivo: cada una de las 7 claves con un cierre, el editor de SKYP lo publica', MOT.map(m => con('permite', `cierre con motivo ${m}`, { motivo: m })));
caso('8', 'Motivo: solo en el tipo cierre', [
  ...['puente', 'obstaculo', 'acceso', 'agua', 'otro', 'hospital', 'bomberos'].map(t => con('niega', `${t} con motivo`, { tipo: t, motivo: 'obra' })),
  crea('niega', 'estacionsei con motivo (id estacion-sei)', sei({ motivo: 'obra' })),
  ['estacionsei con motivo en el id fijo', 'niega', () => setDoc(doc(editor(), 'estaciones/SKYP/puntos/estacion-sei'), sei({ motivo: 'obra' }))]
]);
caso('8', 'Motivo: valor inválido', [
  ...['Obra', 'obras', 'obra ', 'OBRA', 'accidente', 'otro motivo', '', 'estacion-sei'].map(m => con('niega', `"${m}"`, { motivo: m })),
  con('niega', 'número', { motivo: 1 }), con('niega', 'null', { motivo: null }), con('niega', 'lista', { motivo: ['obra'] })
]);
caso('8', 'Cierre sin motivo (datos viejos) y «Verificado hoy»', [
  crea('permite', 'cierre nuevo sin motivo', sin(punto(), 'motivo')),
  ['«Verificado hoy» de un cierre viejo sin motivo', 'permite', async () => { await cierreViejo(); await updateDoc(doc(editor(), 'estaciones/SKYP/puntos/cv'), { verificado: serverTimestamp(), editor: EDITOR }); }],
  ['«Verificado hoy» de un cierre con motivo', 'permite', async () => { await cierreConMotivo(); await updateDoc(doc(editor(), 'estaciones/SKYP/puntos/cm'), { verificado: serverTimestamp(), editor: EDITOR }); }],
  ['editar un cierre viejo para ponerle motivo', 'permite', async () => { await cierreViejo(); await updateDoc(doc(editor(), 'estaciones/SKYP/puntos/cv'), { motivo: 'derrumbe', verificado: serverTimestamp(), editor: EDITOR }); }],
  ['ponerle motivo inválido a un cierre existente', 'niega', async () => { await cierreViejo(); await updateDoc(doc(editor(), 'estaciones/SKYP/puntos/cv'), { motivo: 'x', verificado: serverTimestamp(), editor: EDITOR }); }],
  ['ponerle motivo a un puente existente (p1)', 'niega', () => updateDoc(doc(editor(), 'estaciones/SKYP/puntos/p1'), { motivo: 'obra', verificado: serverTimestamp(), editor: EDITOR })],
  ['cambiar a otro tipo un cierre con motivo sin quitarlo', 'niega', async () => { await cierreConMotivo(); await updateDoc(doc(editor(), 'estaciones/SKYP/puntos/cm'), { tipo: 'puente', verificado: serverTimestamp(), editor: EDITOR }); }]
]);
caso('8', 'Motivo: lector y editor de otra estación no escriben', [
  ['lector crea un cierre con motivo, con su correo', 'niega', () => setDoc(doc(lector(), 'estaciones/SKYP/puntos/m1'), punto(LECTOR, { motivo: 'obra' }))],
  ['lector crea un cierre con motivo, firmando como editor', 'niega', () => setDoc(doc(lector(), 'estaciones/SKYP/puntos/m2'), punto(EDITOR, { motivo: 'obra' }))],
  ['editor de SKIB en SKYP', 'niega', () => setDoc(doc(ibEd(), 'estaciones/SKYP/puntos/m3'), punto(EDITOR_IB, { motivo: 'obra' }))],
  ['editor de SKIB en la suya', 'permite', () => setDoc(doc(ibEd(), 'estaciones/SKIB/puntos/m4'), punto(EDITOR_IB, { motivo: 'obra' }))],
  ['sin sesión', 'niega', () => setDoc(doc(anon(), 'estaciones/SKYP/puntos/m5'), punto(EDITOR, { motivo: 'obra' }))],
  ['correo sin verificar', 'niega', () => setDoc(doc(como('u-sv', SINVER, false), 'estaciones/SKYP/puntos/m6'), punto(SINVER, { motivo: 'obra' }))]
]);

/* S · Sondeos de bordes. "Esperado" = lo que se deduce leyendo la regla; no implica que sea lo deseable. */
caso('S', 'Lector recibe un punto vencido (el ocultamiento es solo del cliente)', [
  ['leer vencido', 'permite', async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP/puntos/old'), { ...sembrado(), vence: ayer() }));
    await getDoc(doc(lector(), 'estaciones/SKYP/puntos/old'));
  }]
], true);
caso('S', 'Editor guarda vence en el pasado', [con('permite', 'vence ayer', { vence: ayer() })], true);
caso('S', 'Nombre de solo espacios', [con('permite', '"   "', { nombre: '   ' })], true);
caso('S', 'Admin guarda en editores valores que no son correos del dominio', [
  ['mayúsculas', 'permite', escribe('SKYP', { editores: ['Editor.SKYP' + D] })],
  ['otro dominio', 'permite', escribe('SKYP', { editores: [OTRO] })],
  ['números', 'permite', escribe('SKYP', { editores: [1, 2] })],
  ['texto de 5000', 'permite', escribe('SKYP', { editores: ['a'.repeat(5000)] })]
], true);
caso('S', 'Admin y documento de estación con un campo añadido en la consola', [
  ['arrayUnion', 'niega', async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKYP'), { editores: [EDITOR], nota: 'x' }));
    await escribe('SKYP', { editores: arrayUnion(LECTOR) }, { merge: true })();
  }]
], true);
caso('S', 'Admin: borrar estación o leer una que no existe', [
  ['borrar estaciones/SKIB', 'niega', () => deleteDoc(doc(admin(), 'estaciones/SKIB'))],
  ['leer estaciones/SKMD inexistente', 'niega', () => getDoc(doc(admin(), 'estaciones/SKMD'))]
], true);
caso('S', 'Admin y estación sin campo editores (creada a mano)', [
  ['leerla', 'permite', async () => {
    await env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), 'estaciones/SKMD'), {}));
    await getDoc(doc(admin(), 'estaciones/SKMD'));
  }],
  ['listar estaciones', 'permite', () => getDocs(collection(admin(), 'estaciones'))]
], true);
caso('S', 'Perfil: creado/ultimoAcceso sin validar y estacion libre', [
  ['creado texto', 'permite', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { creado: 'x' })],
  ['creado reescrito', 'permite', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { creado: Timestamp.fromMillis(0) })],
  ['estación no OACI', 'permite', () => updateDoc(doc(lector(), 'usuarios/u-lector'), { estacion: 'cualquier cosa' })]
], true);

after(async () => {
  const L = ['| Caso | Comprobación | Esperado | Real | |', '|---|---|---|---|---|'];
  for (const f of filas) for (const r of f.res)
    L.push(`| ${f.grupo} · ${f.nombre} | ${r.d} | ${r.esp} | ${r.real} | ${r.esp === r.real ? 'OK' : 'FALLA'} |`);
  writeFileSync(new URL('./resultados.md', import.meta.url), L.join('\n') + '\n');
  console.log('\nRESUMEN (caso | comprobaciones | esperado vs real)');
  for (const f of filas) {
    const c = v => f.res.filter(r => r.esp === v).length, mal = f.res.filter(r => r.real !== r.esp);
    console.log(`${f.grupo} | ${f.nombre} | permite ${c('permite')} / niega ${c('niega')} | ${mal.length ? 'FALLA: ' + mal.map(r => `${r.d} -> ${r.real}`).join('; ') : 'coincide ' + f.res.length + '/' + f.res.length}`);
  }
  const all = filas.flatMap(f => f.res);
  console.log(`TOTAL: ${all.filter(r => r.real === r.esp).length}/${all.length} comprobaciones coinciden, ${filas.length} pruebas`);
  await env.cleanup();
});
