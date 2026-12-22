// ==========================================
// CONEXIÓN CON EL SERVIDOR (Socket.IO)
// ==========================================
// Una sola conexión para toda la página.
// La usan lobby.js, opciones.js y partidaRapida.js,
// por eso se carga justo después de socket.io.js.

// Normalmente el servidor es el mismo sitio que sirve la página (Render o localhost).
// En CrazyGames los archivos están en sus servidores, así que hay que conectarse
// al servidor de LUMI en Render (ver server/index.js: cors).
const SERVIDOR_LUMI = "https://lumi-3d.onrender.com";
const enCrazyGames = location.hostname === "crazygames.com" || location.hostname.endsWith(".crazygames.com");
const socket = enCrazyGames ? io(SERVIDOR_LUMI) : io();
