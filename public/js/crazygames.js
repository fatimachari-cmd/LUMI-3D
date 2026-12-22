// ==========================================
// CRAZYGAMES: SDK v3 (carga, partida, anuncios)
// ==========================================
// Documentación: https://docs.crazygames.com/sdk/intro/
// El SDK se carga en index.html:
//   <script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
//
// Este módulo no hace nada fuera de CrazyGames y de localhost (por ejemplo en
// Render): allí el entorno es "disabled" y no se debe llamar al SDK.
//   - crazygames.com: todo funciona (anuncios de verdad).
//   - localhost: modo prueba (el anuncio es un recuadro de prueba y las llamadas salen en la consola).
//
// Lo que hace LUMI con el SDK:
//   - loadingStart / loadingStop mientras carga la página;
//   - gameplayStart al empezar una partida, gameplayStop al terminar o al salir;
//   - un anuncio "midgame" al terminar la partida, antes del podio
//     (nunca mientras se juega); el sonido se apaga durante el anuncio;
//   - happytime cuando ganas una partida;
//   - respeta el ajuste "muteAudio" de CrazyGames.
// Lo usan: juego.js (Crazy.partidaEmpieza, Crazy.partidaTermina, Crazy.partidaSale)
// y musica.js (Musica.silenciar).

const Crazy = (function() {
    const host = location.hostname;
    const enCrazy = host === "crazygames.com" || host.endsWith(".crazygames.com");
    const enLocal = host === "localhost" || host === "127.0.0.1";
    let sdk = null;          // window.CrazyGames.SDK cuando está listo
    let jugando = false;

    function silenciar(motivo, si) {
        if (typeof Musica !== "undefined" && Musica.silenciar) Musica.silenciar(motivo, si);
    }

    // Llama a una función del SDK sin romper nunca el juego
    function llamar(fn) {
        if (!sdk) return;
        try { fn(sdk); } catch (error) { console.warn("CrazyGames SDK:", error); }
    }

    async function iniciar() {
        if (!(enCrazy || enLocal) || !window.CrazyGames || !window.CrazyGames.SDK) return;
        try {
            await window.CrazyGames.SDK.init();
        } catch (error) {
            console.warn("CrazyGames SDK: init ha fallado", error);
            return;
        }
        const env = window.CrazyGames.SDK.environment;
        if (env !== "crazygames" && env !== "local") return;
        sdk = window.CrazyGames.SDK;
        llamar(function(s) { s.game.loadingStart(); });

        // Ajuste "quitar el sonido" de CrazyGames
        llamar(function(s) {
            silenciar("crazygames", !!(s.game.settings && s.game.settings.muteAudio));
            s.game.addSettingsChangeListener(function(reglajes) {
                silenciar("crazygames", !!(reglajes && reglajes.muteAudio));
            });
        });

        // La página está lista cuando todo ha cargado
        if (document.readyState === "complete") terminarCarga();
        else window.addEventListener("load", terminarCarga, { once: true });
    }
    function terminarCarga() {
        llamar(function(s) { s.game.loadingStop(); });
    }

    // Anuncio entre partidas. "alTerminar" se llama siempre una vez:
    // después del anuncio, si no se ha podido mostrar, o enseguida si no hay SDK.
    function anuncio(alTerminar) {
        let hecho = false;
        function seguir() {
            if (hecho) return;
            hecho = true;
            silenciar("anuncio", false);
            alTerminar();
        }
        if (!sdk) { seguir(); return; }
        try {
            sdk.ad.requestAd("midgame", {
                adStarted: function() { silenciar("anuncio", true); },     // quitar el sonido solo cuando empieza
                adFinished: seguir,
                adError: function() { seguir(); }                          // adCooldown, adblock, unfilled...: se sigue
            });
        } catch (error) {
            seguir();
        }
    }

    iniciar();

    return {
        activo: function() { return !!sdk; },
        partidaEmpieza: function() {
            if (jugando) return;
            jugando = true;
            llamar(function(s) { s.game.gameplayStart(); });
        },
        // Fin de la partida: gameplayStop, happytime si has ganado y luego el anuncio
        partidaTermina: function(heGanado, alTerminar) {
            jugando = false;
            llamar(function(s) { s.game.gameplayStop(); });
            if (heGanado) llamar(function(s) { s.game.happytime(); });
            anuncio(alTerminar);
        },
        partidaSale: function() {
            if (!jugando) return;
            jugando = false;
            llamar(function(s) { s.game.gameplayStop(); });
        }
    };
})();
