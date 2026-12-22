// ==========================================
// PANTALLA 2: «Unir partida»
// ==========================================
// Usa: socket (conexion.js), nombreJugador (navegacion.js)
// y mostrarLobby (lobby.js). Por eso se carga después.
// «Crear partida» está en lobby.js y «Jugar ahora» en partidaRapida.js.


// ----- Elementos del HTML -----
const codigoSala = document.getElementById("codigoSala");
const errorCodigo = document.getElementById("errorCodigo");
const btnUnirse = document.getElementById("btnUnirse");

// Un código válido: exactamente 4 letras
const FORMATO_CODIGO = /^[A-Z]{4}$/;


// ----- Unir partida -----
btnUnirse.addEventListener("click", function() {
    const codigo = codigoSala.value.trim().toUpperCase();

    // 1. Comprobaciones rápidas en el navegador
    if (codigo === "") {
        errorCodigo.textContent = t("Introduce el código de la sala.");
        codigoSala.focus();
        return;
    }

    if (!FORMATO_CODIGO.test(codigo)) {
        errorCodigo.textContent = t("El código tiene 4 letras, por ejemplo KMPT.");
        codigoSala.focus();
        return;
    }

    if (!socket.connected) {
        errorCodigo.textContent = t("No hay conexión con el servidor.");
        return;
    }

    // 2. Preguntamos al servidor (evitamos doble clic mientras responde)
    btnUnirse.disabled = true;

    const datos = {
        nombre: nombreJugador.value.trim(),
        codigo: codigo
    };

    socket.emit("unirseSala", datos, function(respuesta) {
        btnUnirse.disabled = false;

        if (respuesta.ok) {
            // Ya estamos en la sala: la lista llega con «salaActualizada»
            codigoSala.value = "";
            errorCodigo.textContent = "";
            mostrarLobby();
        } else {
            // No existe, está llena o ya ha empezado
            errorCodigo.textContent = t(respuesta.mensaje);
            codigoSala.focus();
        }
    });
});

// Al escribir, se borra el mensaje de error
codigoSala.addEventListener("input", function() {
    errorCodigo.textContent = "";
});

// Pulsar Enter en el campo equivale a pulsar «Unirme»
codigoSala.addEventListener("keydown", function(event) {
    if (event.key === "Enter") {
        btnUnirse.click();
    }
});
