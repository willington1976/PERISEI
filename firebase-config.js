/* Configuración web de Firebase (Consola > Configuración del proyecto > Tus apps > Web).
   Estos valores NO son secretos: identifican el proyecto; la seguridad está en Auth y en firestore.rules.
   Si apiKey dijera PEGAR_AQUI, PERISEI abriría sin pedir inicio de sesión. */
window.PERISEI_FIREBASE = {
  apiKey: 'AIzaSyDSSmt7RhQ8mwWY2KhZG45EMuY4YMTh02c',
  authDomain: 'studio-4995135505-1bdf2.firebaseapp.com',
  projectId: 'studio-4995135505-1bdf2',
  storageBucket: 'studio-4995135505-1bdf2.firebasestorage.app',
  messagingSenderId: '127475015683',
  appId: '1:127475015683:web:4a9b92ccac223f08216e36'
};
window.PERISEI_DOMAINS = ['aerocivil.gov.co'];   // dominios de correo permitidos (exactos, sin subdominios)
