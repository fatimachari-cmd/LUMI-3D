// ==========================================
// CALIDAD GRÁFICA (Auto / Baja / Alta)
// ==========================================
// Se elige en la pantalla «¿Cómo quieres jugar?» y se guarda en este navegador
// (localStorage "lumiCalidad"). La aplica mundo3d.js:
//   alta: sombras, imagen nítida, más luces y luciérnagas;
//   baja: sin sombras y con menos efectos, para que vaya fluido;
//   auto: alta en ordenador; baja en móvil o si el juego va lento.

(function() {
    const CALIDADES = ["auto", "baja", "alta"];
    let calidad = localStorage.getItem("lumiCalidad");
    if (CALIDADES.indexOf(calidad) === -1) calidad = "auto";

    document.querySelectorAll('input[name="calidad"]').forEach(function(o) {
        o.checked = o.value === calidad;
        o.addEventListener("change", function() {
            if (!o.checked) return;
            calidad = o.value;
            localStorage.setItem("lumiCalidad", calidad);
            if (window.Mundo3D && Mundo3D.calidad) Mundo3D.calidad();
        });
    });
})();
