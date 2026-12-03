/* PERISEI · acceso con Firebase Auth (correo institucional + verificación) y perfil en Firestore.
   Sin build: módulo ES que carga el SDK desde gstatic. Si Firebase no está configurado, la app abre sin acceso. */
const V = '10.14.1', CDN = `https://www.gstatic.com/firebasejs/${V}/`;
const cfg = window.PERISEI_FIREBASE || {}, DOMS = (window.PERISEI_DOMAINS || []).map(d => d.toLowerCase());
const $ = id => document.getElementById(id), gate = $('gate');
const start = () => window.PERISEI_START && window.PERISEI_START();
const configured = cfg.apiKey && !/PEGAR|TU_/i.test(cfg.apiKey);

const emailOk = e => { e = String(e || '').trim().toLowerCase(); const i = e.lastIndexOf('@'); return i > 0 && DOMS.includes(e.slice(i + 1)); };
const ERR = {
  'auth/invalid-credential': 'Correo o contraseña incorrectos.', 'auth/wrong-password': 'Correo o contraseña incorrectos.', 'auth/user-not-found': 'Correo o contraseña incorrectos.',
  'auth/invalid-email': 'El correo no es válido.', 'auth/email-already-in-use': 'Ese correo ya tiene una cuenta. Ingrese o recupere la contraseña.',
  'auth/weak-password': 'La contraseña es muy débil: use al menos 8 caracteres.', 'auth/too-many-requests': 'Demasiados intentos. Espere unos minutos e intente de nuevo.',
  'auth/network-request-failed': 'Sin conexión. Revise su internet e intente de nuevo.', 'auth/user-disabled': 'Esta cuenta está deshabilitada.',
  'auth/operation-not-allowed': 'El acceso por correo no está habilitado en Firebase.', 'auth/unauthorized-domain': 'Este sitio no está autorizado en Firebase (Authentication > Configuración > Dominios autorizados).'
};
/*LIMPIAR-START*/
// F5: al salir no debe quedar en el navegador nada que solo una cuenta verificada puede leer (puntos de estación y estación base).
// Se conservan `perisei:pend` (solo uid y OACI elegido al registrarse: sin él, salir antes de verificar perdería la estación), preferencias sin datos de cuenta (tema, bienvenida) y los datos públicos de relieve/OSM (IndexedDB).
const limpiarLocal = (st = localStorage) => { try { const ks = []; for (let i = 0; i < st.length; i++) ks.push(st.key(i)); ks.filter(k => k.startsWith('estacion:') || k.startsWith('perisei:base:')).forEach(k => st.removeItem(k)); } catch { /* sin almacenamiento */ } };
/*LIMPIAR-END*/
const errTxt = e => ERR[e && e.code] || `No se pudo completar (${(e && (e.code || e.message)) || 'error'}).`;

async function boot() {
  const msgOf = pane => gate.querySelector(`[data-pane="${pane}"] .g-msg`);
  const say = (pane, t, ok) => { const m = msgOf(pane); m.textContent = t || ''; m.classList.toggle('ok', !!ok); };
  const show = (form, view) => { gate.dataset.form = form; gate.dataset.view = view || 'form'; gate.querySelectorAll('.g-msg').forEach(m => m.textContent = ''); };
  gate.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    try { localStorage.setItem('perisei:visto', '1'); } catch { /* sin almacenamiento */ }
    const g = b.dataset.go; if (g === 'welcome') show(gate.dataset.form, 'welcome'); else show(g, 'form');
    const f = gate.querySelector(`[data-pane="${g}"] input`); if (f && matchMedia('(min-width:701px)').matches) f.focus();
  }));
  const busy = (form, on, label) => { const b = form.querySelector('button[type=submit]'); if (!b) return; if (on) { b.dataset.t = b.textContent; b.textContent = label || 'Un momento…'; } else if (b.dataset.t) b.textContent = b.dataset.t; b.disabled = on; };

  let A, F, auth, db;
  // Correos de acceso: primero por /api/correo (Resend, dominio propio); si falla, el envío nativo de Firebase.
  const mandar = async (tipo, user, mail) => {
    try {
      const h = { 'Content-Type': 'application/json' };
      if (tipo === 'verificar') h.Authorization = 'Bearer ' + await user.getIdToken();
      const r = await fetch('/api/correo', { method: 'POST', headers: h, body: JSON.stringify({ tipo, email: mail }) });
      if (r.ok) return;
    } catch { /* cae al envío de Firebase */ }
    if (tipo === 'verificar') await A.sendEmailVerification(user); else await A.sendPasswordResetEmail(auth, mail);
  };
  try {
    const [app, au, fs] = await Promise.all([import(CDN + 'firebase-app.js'), import(CDN + 'firebase-auth.js'), import(CDN + 'firebase-firestore.js')]);
    A = au; F = fs; auth = A.getAuth(app.initializeApp(cfg)); db = F.getFirestore(app.getApp()); auth.languageCode = 'es';
  } catch (e) {
    gate.removeAttribute('data-wait'); show('login', 'form'); say('login', 'No se pudo cargar el acceso. Conéctese a internet una vez para iniciar sesión.'); console.error(e); return;
  }

  setTimeout(() => gate.removeAttribute('data-wait'), 8000);        // por si Firebase no responde: que nunca quede en blanco
  let started = false, poll = null, cool = 0, coolT = null;
  const stopPoll = () => { if (poll) { clearInterval(poll); poll = null; } };
  async function profile(user) {                                   // perfil en Firestore; mejor esfuerzo, no bloquea la app
    try {
      const ref = F.doc(db, 'usuarios', user.uid), snap = await F.getDoc(ref);
      let pend = {}; try { pend = JSON.parse(localStorage.getItem('perisei:pend') || '{}'); } catch { /* sin pendiente */ }
      const est = pend.uid === user.uid ? pend.estacion || '' : '';
      if (!snap.exists()) await F.setDoc(ref, { nombre: user.displayName || '', estacion: est, email: user.email, creado: F.serverTimestamp(), ultimoAcceso: F.serverTimestamp() });
      else await F.updateDoc(ref, { nombre: snap.data().nombre || user.displayName || '', estacion: snap.data().estacion || est, email: user.email, creado: snap.data().creado || F.serverTimestamp(), ultimoAcceso: F.serverTimestamp() });
      if (pend.uid === user.uid) localStorage.removeItem('perisei:pend');
    } catch (e) { console.warn('PERISEI: perfil no guardado —', e.code || e.message); }
  }
  async function homeOf(user) {                                    // estación base del bombero: lo que abre el mapa al entrar
    const key = 'perisei:base:' + user.uid, ok = s => /^[A-Z]{4}$/.test(s);
    let h = ''; try { const p = JSON.parse(localStorage.getItem('perisei:pend') || '{}'); if (p.uid === user.uid) h = String(p.estacion || '').toUpperCase().trim(); } catch { /* sin pendiente */ }
    if (!ok(h)) {                                                   // perfil en Firestore, con tope de espera para no retrasar la app
      try { h = await Promise.race([F.getDoc(F.doc(db, 'usuarios', user.uid)).then(s => s.exists() ? String(s.data().estacion || '') : ''), new Promise(r => setTimeout(() => r(''), 2500))]); } catch { h = ''; }
      h = h.toUpperCase().trim();
    }
    if (!ok(h)) { try { h = localStorage.getItem(key) || ''; } catch { h = ''; } }
    if (ok(h)) { try { localStorage.setItem(key, h); } catch { /* sin almacenamiento */ } return h; }
    return '';
  }
  async function enter(user) {
    window.PERISEI_HOME = await homeOf(user);
    stopPoll(); gate.hidden = true; gate.removeAttribute('data-wait');
    window.PERISEI_FS = { F, db, uid: user.uid, email: String(user.email).toLowerCase(), token: () => user.getIdToken() };   // ESTACION: puntos compartidos (index.html)
    const w = $('who'); if (w) { w.hidden = false; $('whoname').textContent = user.displayName ? `${user.displayName} · ${user.email}` : user.email; }
    if (!started) { started = true; start(); }
    profile(user);
  }
  async function handle(user) {
    if (!user) { stopPoll(); gate.removeAttribute('data-wait'); gate.hidden = false; if (!['login', 'register', 'recover'].includes(gate.dataset.form)) show('login', gate.dataset.view); return; }
    if (!emailOk(user.email)) { limpiarLocal(); await A.signOut(auth); gate.removeAttribute('data-wait'); gate.hidden = false; show('login'); say('login', 'Esta cuenta no tiene un correo institucional autorizado.'); return; }
    if (!user.emailVerified) {
      try { await user.reload(); } catch { /* sin red: se decide con lo que hay */ }
      user = auth.currentUser || user;
    }
    if (user.emailVerified) { try { await user.getIdToken(true); } catch { /* sin red */ } return enter(user); }
    gate.removeAttribute('data-wait'); gate.hidden = false; $('vf-mail').textContent = user.email; show('verify');
    stopPoll(); poll = setInterval(async () => { try { await auth.currentUser.reload(); if (auth.currentUser.emailVerified) handle(auth.currentUser); } catch { /* reintenta */ } }, 4000);
  }
  A.onAuthStateChanged(auth, handle);

  if (window.PERISEI_PICK) window.PERISEI_PICK($('rg-st'));
  gate.querySelector('[data-pane=login]').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.currentTarget, mail = $('lg-mail').value.trim().toLowerCase(), pass = $('lg-pass').value;
    if (!emailOk(mail)) return say('login', `Use su correo institucional (@${DOMS[0]}).`);
    if (!pass) return say('login', 'Escriba la contraseña.');
    busy(f, true, 'Ingresando…'); say('login', '');
    try { await A.setPersistence(auth, $('lg-keep').checked ? A.browserLocalPersistence : A.browserSessionPersistence); await A.signInWithEmailAndPassword(auth, mail, pass); }
    catch (e) { say('login', errTxt(e)); } finally { busy(f, false); }
  });
  gate.querySelector('[data-pane=register]').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.currentTarget, name = $('rg-name').value.trim().replace(/\s+/g, ' '), st = ($('rg-st').dataset.oaci || '').toUpperCase(), mail = $('rg-mail').value.trim().toLowerCase(), p1 = $('rg-pass').value, p2 = $('rg-pass2').value;
    if (name.length < 5 || !name.includes(' ')) return say('register', 'Escriba nombre y apellido.');
    if (!st) return say('register', 'Busque y elija su estación de la lista (nombre, ciudad o código).');
    if (!emailOk(mail)) return say('register', `Solo se permiten correos institucionales (@${DOMS[0]}).`);
    if (p1.length < 8) return say('register', 'La contraseña debe tener al menos 8 caracteres.');
    if (p1 !== p2) return say('register', 'Las contraseñas no coinciden.');
    if (!$('rg-ok').checked) return say('register', 'Debe aceptar la condición de uso.');
    busy(f, true, 'Creando cuenta…'); say('register', '');
    try {
      await A.setPersistence(auth, A.browserLocalPersistence);
      const cr = await A.createUserWithEmailAndPassword(auth, mail, p1);
      try { localStorage.setItem('perisei:pend', JSON.stringify({ uid: cr.user.uid, estacion: st })); } catch { /* sin almacenamiento */ }
      await A.updateProfile(cr.user, { displayName: name });
      await mandar('verificar', cr.user); coolDown();
    } catch (e) { say('register', errTxt(e)); } finally { busy(f, false); }
  });
  gate.querySelector('[data-pane=recover]').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.currentTarget, mail = $('rc-mail').value.trim().toLowerCase();
    if (!emailOk(mail)) return say('recover', `Use su correo institucional (@${DOMS[0]}).`);
    busy(f, true, 'Enviando…');
    try { await mandar('recuperar', null, mail); } catch (e) { if (e.code && !/user-not-found/.test(e.code)) { say('recover', errTxt(e)); busy(f, false); return; } }
    say('recover', 'Si la cuenta existe, recibirás un correo en unos minutos. Si no llega, revisa la carpeta de no deseado o inténtalo de nuevo más tarde.', true); busy(f, false);
  });
  $('vf-check').addEventListener('click', async () => { try { await auth.currentUser.reload(); } catch (e) { return say('verify', errTxt(e)); } auth.currentUser.emailVerified ? handle(auth.currentUser) : say('verify', 'Aún no aparece verificado. Abra el enlace del correo y pruebe de nuevo.'); });
  const rs = $('vf-resend'), rsLabel = rs.textContent;
  const coolDown = () => {                                           // evita reenvíos por impaciencia: el correo puede tardar ~1-2 min
    cool = Date.now() + 60000; clearInterval(coolT);
    const t = () => { const s = Math.ceil((cool - Date.now()) / 1000); if (s <= 0) { clearInterval(coolT); rs.disabled = false; rs.textContent = rsLabel; } else { rs.disabled = true; rs.textContent = `${rsLabel} (${s} s)`; } };
    t(); coolT = setInterval(t, 1000);
  };
  rs.addEventListener('click', async ev => {
    if (Date.now() < cool) return;
    try { await mandar('verificar', auth.currentUser); coolDown(); say('verify', 'Correo reenviado. Puede tardar hasta 2 minutos.', true); } catch (e) { say('verify', errTxt(e)); }
  });
  const out = async () => { stopPoll(); try { await A.signOut(auth); } catch { /* sigue */ } limpiarLocal(); location.reload(); };
  $('vf-out').addEventListener('click', out);
  const so = $('signout'); if (so) so.addEventListener('click', out);
  let visto = false; try { visto = !!localStorage.getItem('perisei:visto'); } catch { /* primera vez */ }
  show('login', visto ? 'form' : 'welcome');                    // la bienvenida solo la primera vez
}

if (!configured) {
  console.warn('PERISEI: Firebase sin configurar (firebase-config.js). La app abre sin inicio de sesión.');
  gate.hidden = true; start();
} else boot();
