/* Configuración web de Firebase (Consola > Configuración del proyecto > Tus apps > Web).
   Estos valores NO son secretos: identifican el proyecto; la seguridad está en Auth y en firestore.rules.
   Mientras apiKey diga PEGAR_AQUI, PERISEI abre sin pedir inicio de sesión. */
window.PERISEI_FIREBASE = {
  apiKey: 'PEGAR_AQUI',
  authDomain: 'PEGAR_AQUI.firebaseapp.com',
  projectId: 'PEGAR_AQUI',
  storageBucket: 'PEGAR_AQUI.firebasestorage.app',
  messagingSenderId: 'PEGAR_AQUI',
  appId: 'PEGAR_AQUI'
};
window.PERISEI_DOMAINS = ['aerocivil.gov.co'];   // dominios de correo permitidos (exactos, sin subdominios)
