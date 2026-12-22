// ==========================================
// NIVEL DE LOS BOTS (Fácil / Normal / Difícil)
// ==========================================
// Se elige en la pantalla «¿Cómo quieres jugar?» y se guarda en este navegador.
// El servidor lo usa para los bots de tu sala: en una sala privada manda el
// anfitrión; en una pública, la primera persona que entró.
// Usa: socket (conexion.js).

(function() {
    const NIVELES = ["facil", "normal", "dificil"];
    let nivel = localStorage.getItem("lumiNivelBots");
    if (NIVELES.indexOf(nivel) === -1) nivel = "normal";

    const opciones = document.querySelectorAll('input[name="nivelBots"]');
    opciones.forEach(function(o) {
        o.checked = o.value === nivel;
        o.addEventListener("change", function() {
            if (!o.checked) return;
            nivel = o.value;
            localStorage.setItem("lumiNivelBots", nivel);
            socket.emit("nivelBots", nivel);
        });
    });

    // Al conectar (y al reconectar) el servidor recibe el nivel guardado
    socket.on("connect", function() { socket.emit("nivelBots", nivel); });
    if (socket.connected) socket.emit("nivelBots", nivel);
})();
