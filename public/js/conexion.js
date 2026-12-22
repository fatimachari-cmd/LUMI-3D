// ==========================================
// CONEXIÓN CON EL SERVIDOR (Socket.IO)
// ==========================================
// Una sola conexión para toda la página.
// La usan lobby.js, opciones.js y partidaRapida.js,
// por eso se carga justo después de socket.io.js.

const socket = io();
