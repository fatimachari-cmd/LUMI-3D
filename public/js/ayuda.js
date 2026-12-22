// ==========================================
// PANTALLA «CÓMO SE JUEGA»
// ==========================================
// Usa pantallaInicio (navegacion.js). Por eso se carga después.


// ----- Elementos del HTML -----
const pantallaAyuda = document.getElementById("pantalla-ayuda");
const tituloAyuda = document.getElementById("tituloAyuda");
const btnComoJugar = document.getElementById("btnComoJugar");
const btnVolverAyuda = document.getElementById("btnVolverAyuda");


// Pulsar «Cómo se juega» (pantalla de inicio)
btnComoJugar.addEventListener("click", function() {
    pantallaInicio.hidden = true;
    pantallaAyuda.hidden = false;

    window.scrollTo(0, 0);  // empezar a leer desde arriba
    tituloAyuda.focus();
});


// Pulsar «Volver»: regresamos a la pantalla de inicio
btnVolverAyuda.addEventListener("click", function() {
    pantallaAyuda.hidden = true;
    pantallaInicio.hidden = false;

    btnComoJugar.focus();
});
