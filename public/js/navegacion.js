// Obtener las dos pantallas
const pantallaInicio = document.getElementById("pantalla-inicio");
const pantallaOpciones = document.getElementById("pantalla-opciones");
const tituloOpciones = pantallaOpciones.querySelector("h1");

// Obtener los botones
const formInicio = document.getElementById("formInicio");
const btnVolver = document.getElementById("btnVolver");

// Obtener el campo del nombre
const nombreJugador = document.getElementById("nombreJugador");
const errorNombre = document.getElementById("errorNombre");

// Cuando el jugador pulse Jugar
formInicio.addEventListener("submit", function(event) {

    event.preventDefault();

    const nombre = nombreJugador.value.trim();

    // Comprobar que el nombre no esté vacío
    if (nombre === "") {
        errorNombre.textContent = t("Escribe tu nombre para continuar.");
        return;
    }

    errorNombre.textContent = "";

    // Ocultar pantalla de inicio
    pantallaInicio.hidden = true;

    // Mostrar pantalla de opciones
    pantallaOpciones.hidden = false;

    // Llevar el foco al título de la nueva pantalla (accesibilidad)
    tituloOpciones.focus();

});

// Si el jugador vuelve a escribir, se borra el mensaje de error
nombreJugador.addEventListener("input", function() {
    errorNombre.textContent = "";
});

// Cuando el jugador pulse Volver
btnVolver.addEventListener("click", function() {

    pantallaOpciones.hidden = true;
    pantallaInicio.hidden = false;

    // Devolver el foco al campo del nombre
    nombreJugador.focus();

});
