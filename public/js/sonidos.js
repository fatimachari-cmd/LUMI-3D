// ==========================================
// EFECTOS DE SONIDO
// ==========================================
// Sonidos cortos para las acciones importantes de la partida.
// Archivos: assets/sonidos/efectos/ — "Digital SFX Set" de Kenney (www.kenney.nl),
//   licencia CC0 (créditos en assets/sonidos/CREDITS.md).
//
// Los controla el mismo botón de sonido y el mismo volumen que la música
// (Musica.estaActiva() y Musica.volumenElegido(), en musica.js).
// La usa juego.js: Sonidos.tocar("luz" | "especial" | "inicio" | "tic" | "victoria" | "derrota").

const Sonidos = (function() {
    const RUTA = "assets/sonidos/efectos/";
    // archivo, volumen propio (para que todos suenen parecidos) y
    // tiempo mínimo entre dos veces el mismo efecto (ms)
    const EFECTOS = {
        luz:      { archivo: "pepSound3.mp3",        volumen: 0.8, espera: 150 },
        especial: { archivo: "powerUp5.mp3",         volumen: 0.8, espera: 150 },
        inicio:   { archivo: "tone1.mp3",            volumen: 0.7, espera: 2000 },
        tic:      { archivo: "phaseJump1.mp3",       volumen: 0.6, espera: 700 },
        victoria: { archivo: "twoTone2.mp3",         volumen: 0.9, espera: 3000 },
        derrota:  { archivo: "zapThreeToneDown.mp3", volumen: 0.9, espera: 3000 }
    };
    const COPIAS = 3;   // como mucho 3 veces el mismo efecto sonando a la vez

    // Cada efecto tiene unas pocas copias ya cargadas: así dos luces seguidas
    // suenan las dos, pero nunca se acumulan muchas.
    const reproductores = {};
    const ultimaVez = {};
    Object.keys(EFECTOS).forEach(function(nombre) {
        reproductores[nombre] = [];
        for (let i = 0; i < COPIAS; i++) {
            const audio = new Audio(RUTA + EFECTOS[nombre].archivo);
            audio.preload = "auto";
            reproductores[nombre].push(audio);
        }
        ultimaVez[nombre] = 0;
    });

    function tocar(nombre) {
        const efecto = EFECTOS[nombre];
        if (!efecto) return;
        if (typeof Musica !== "undefined" && !Musica.estaActiva()) return;   // sonido quitado

        const ahora = performance.now();
        if (ahora - ultimaVez[nombre] < efecto.espera) return;   // demasiado seguido
        ultimaVez[nombre] = ahora;

        const volumen = typeof Musica !== "undefined" ? Musica.volumenElegido() : 0.6;
        if (volumen <= 0) return;

        // Una copia libre; si todas suenan, se reutiliza la que empezó antes
        const lista = reproductores[nombre];
        const audio = lista.find(function(a) { return a.paused || a.ended; }) || lista[0];
        lista.push(lista.splice(lista.indexOf(audio), 1)[0]);   // la usada pasa al final

        audio.volume = Math.min(1, volumen * efecto.volumen);
        audio.currentTime = 0;
        const intento = audio.play();
        if (intento && intento.catch) intento.catch(function() {});
    }

    // Al quitar el sonido, se cortan también los efectos que estén sonando
    function callarTodo() {
        Object.keys(reproductores).forEach(function(nombre) {
            reproductores[nombre].forEach(function(a) { a.pause(); });
        });
    }

    return { tocar: tocar, callarTodo: callarTodo };
})();
