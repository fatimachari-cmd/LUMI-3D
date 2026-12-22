// ==========================================
// COMPOSITOR: música de bosque mágico hecha con Web Audio
// ==========================================
// No usa archivos: las notas se crean en el navegador mientras suenan.
// Instrumentos: arpa (arpegios), campanitas (melodía), colchón de acordes,
// bajo suave y percusión ligera (solo en la partida).
//
// Se usa igual que un <audio> (así musica.js casi no cambia):
//   const pista = new PistaGenerada("menu" | "partida");
//   pista.play(), pista.pause(), pista.paused, pista.volume = 0..1,
//   pista.currentTime = 0 (vuelve al principio),
//   pista.playbackRate > 1  -> modo final: más rápida, con más percusión.
//
// Tonalidad: re menor, con los acordes Rem - Sib - Fa - Do (i - VI - III - VII),
// una progresión típica de música de fantasía.

const PistaGenerada = (function() {
    let ctx = null;
    let reverb = null;   // compartida por las dos pistas

    // ----- Contexto de audio y reverberación -----
    function contexto() {
        if (ctx) return ctx;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        // Reverberación: una "sala" hecha con ruido que se apaga poco a poco
        const largo = Math.floor(ctx.sampleRate * 2.8);
        const impulso = ctx.createBuffer(2, largo, ctx.sampleRate);
        for (let canal = 0; canal < 2; canal++) {
            const datos = impulso.getChannelData(canal);
            for (let i = 0; i < largo; i++) datos[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / largo, 2.6);
        }
        reverb = ctx.createConvolver();
        reverb.buffer = impulso;
        const salidaReverb = ctx.createGain();
        salidaReverb.gain.value = 0.55;
        reverb.connect(salidaReverb).connect(ctx.destination);
        return ctx;
    }

    // ----- Notas -----
    // Número MIDI -> hercios (69 = La 440)
    function hz(nota) { return 440 * Math.pow(2, (nota - 69) / 12); }

    // Acordes (notas MIDI): Rem, Sib, Fa, Do
    const ACORDES = [
        { bajo: 38, notas: [62, 65, 69] },   // Re  Fa  La
        { bajo: 34, notas: [58, 62, 65] },   // Sib Re  Fa
        { bajo: 41, notas: [65, 69, 72] },   // Fa  La  Do
        { bajo: 36, notas: [60, 64, 67] }    // Do  Mi  Sol
    ];
    // Escala pentatónica de re menor para la melodía de campanitas
    const PENTATONICA = [74, 77, 79, 81, 84, 86, 89];

    // Números al azar que se repiten siempre igual (la melodía no cambia cada vez)
    function crearAzar(semilla) {
        let a = semilla >>> 0;
        return function() {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // ----- Instrumentos -----
    // Cada uno crea sus osciladores para una nota y los apaga solo.

    // Arpa: pulsación corta y brillante
    function arpa(salida, tiempo, nota, fuerza) {
        const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
        o1.type = "triangle";
        o2.type = "sine";
        o1.frequency.value = hz(nota);
        o2.frequency.value = hz(nota + 12);
        g.gain.setValueAtTime(0, tiempo);
        g.gain.linearRampToValueAtTime(0.16 * fuerza, tiempo + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0008, tiempo + 1.4);
        const g2 = ctx.createGain();
        g2.gain.value = 0.25;
        o1.connect(g);
        o2.connect(g2).connect(g);
        g.connect(salida);
        o1.start(tiempo); o2.start(tiempo);
        o1.stop(tiempo + 1.5); o2.stop(tiempo + 1.5);
    }

    // Campanita (celesta): seno con armónicos que se apagan despacio
    function campana(salida, tiempo, nota, fuerza) {
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, tiempo);
        g.gain.linearRampToValueAtTime(0.11 * fuerza, tiempo + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0005, tiempo + 2.2);
        g.connect(salida);
        [[1, 1], [2.76, 0.28], [5.4, 0.1]].forEach(function(p) {
            const o = ctx.createOscillator(), gp = ctx.createGain();
            o.type = "sine";
            o.frequency.value = hz(nota) * p[0];
            gp.gain.value = p[1];
            o.connect(gp).connect(g);
            o.start(tiempo);
            o.stop(tiempo + 2.3);
        });
    }

    // Colchón: acorde suave y largo, con dos osciladores un poco desafinados
    function colchon(salida, tiempo, notas, duracion, fuerza) {
        const filtro = ctx.createBiquadFilter();
        filtro.type = "lowpass";
        filtro.frequency.value = 1100;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, tiempo);
        g.gain.linearRampToValueAtTime(0.05 * fuerza, tiempo + duracion * 0.35);
        g.gain.setValueAtTime(0.05 * fuerza, tiempo + duracion * 0.7);
        g.gain.linearRampToValueAtTime(0, tiempo + duracion + 0.6);
        filtro.connect(g).connect(salida);
        notas.forEach(function(n) {
            [-6, 6].forEach(function(desafino) {
                const o = ctx.createOscillator();
                o.type = "sawtooth";
                o.frequency.value = hz(n - 12);
                o.detune.value = desafino;
                o.connect(filtro);
                o.start(tiempo);
                o.stop(tiempo + duracion + 0.7);
            });
        });
    }

    // Bajo: seno grave y redondo
    function bajo(salida, tiempo, nota, duracion) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = hz(nota);
        g.gain.setValueAtTime(0, tiempo);
        g.gain.linearRampToValueAtTime(0.22, tiempo + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, tiempo + duracion);
        o.connect(g).connect(salida);
        o.start(tiempo);
        o.stop(tiempo + duracion + 0.05);
    }

    // Bombo suave: un seno que baja rápido de tono
    function bombo(salida, tiempo, fuerza) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(120, tiempo);
        o.frequency.exponentialRampToValueAtTime(42, tiempo + 0.18);
        g.gain.setValueAtTime(0.32 * fuerza, tiempo);
        g.gain.exponentialRampToValueAtTime(0.001, tiempo + 0.25);
        o.connect(g).connect(salida);
        o.start(tiempo);
        o.stop(tiempo + 0.3);
    }

    // Maraca: ruido muy corto y agudo
    let ruido = null;
    function maraca(salida, tiempo, fuerza) {
        if (!ruido) {
            ruido = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
            const d = ruido.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        const fuente = ctx.createBufferSource(), filtro = ctx.createBiquadFilter(), g = ctx.createGain();
        fuente.buffer = ruido;
        filtro.type = "highpass";
        filtro.frequency.value = 6500;
        g.gain.setValueAtTime(0.05 * fuerza, tiempo);
        g.gain.exponentialRampToValueAtTime(0.001, tiempo + 0.06);
        fuente.connect(filtro).connect(g).connect(salida);
        fuente.start(tiempo);
        fuente.stop(tiempo + 0.08);
    }

    // Destellito: tres notas muy agudas que suben (como polvo de hada)
    function destellito(salida, tiempo, nota) {
        for (let i = 0; i < 3; i++) campana(salida, tiempo + i * 0.07, nota + 12 + [0, 3, 7][i], 0.35);
    }

    // ----- Estilos de cada pista -----
    const ESTILOS = {
        // Menús: tranquilo, arpa lenta, colchón y alguna campanita
        menu: { tempo: 66, compasesPorAcorde: 2, percusion: false, bajo: false, melodia: 0.25, arpegio: [0, 1, 2, 1, 0, 2, 1, 2] },
        // Partida: más movida, arpa en semicorcheas, bajo y percusión suave
        partida: { tempo: 100, compasesPorAcorde: 1, percusion: true, bajo: true, melodia: 0.45, arpegio: [0, 1, 2, 3, 2, 1, 2, 3] }
    };

    function Pista(modo) {
        this.estilo = ESTILOS[modo] || ESTILOS.menu;
        this.modo = modo;
        this.activo = false;
        this.paso = 0;              // semicorchea actual (16 por compás)
        this.siguiente = 0;         // hora (ctx) de la siguiente semicorchea
        this.temporizador = null;
        this._volumen = 1;
        this._velocidad = 1;
        this.salida = null;
        this.azar = crearAzar(modo === "menu" ? 7 : 11);
    }

    Pista.prototype._preparar = function() {
        if (this.salida || !contexto()) return;
        this.salida = ctx.createGain();
        this.salida.gain.value = 0;
        // Un poco de compresión para que nada suene de golpe demasiado fuerte
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.ratio.value = 3;
        this.salida.connect(comp).connect(ctx.destination);
        this.envio = ctx.createGain();
        this.envio.gain.value = 0.5;
        this.salida.connect(this.envio).connect(reverb);
    };

    Pista.prototype._programar = function() {
        const intenso = this._velocidad > 1;
        const e = this.estilo;
        const tempo = e.tempo * (intenso ? 1.12 : 1);
        const semicorchea = 60 / tempo / 4;
        while (this.siguiente < ctx.currentTime + 0.2) {
            const t = this.siguiente, p = this.paso;
            const pasosPorAcorde = 16 * e.compasesPorAcorde;
            const acorde = ACORDES[Math.floor(p / pasosPorAcorde) % ACORDES.length];
            const enAcorde = p % pasosPorAcorde;
            const notasArpa = acorde.notas.concat([acorde.notas[0] + 12]);

            // Colchón al empezar cada acorde
            if (enAcorde === 0) colchon(this.salida, t, acorde.notas, semicorchea * pasosPorAcorde, intenso ? 1.2 : 1);

            // Arpa: corcheas en el menú, semicorcheas en la partida
            const cadaArpa = this.modo === "menu" ? 2 : 1;
            if (p % cadaArpa === 0) {
                const i = (p / cadaArpa) % e.arpegio.length;
                let nota = notasArpa[e.arpegio[i] % notasArpa.length];
                if (intenso && (p % 4) === 2) nota += 12;     // al final, más brillante
                arpa(this.salida, t, nota, (p % 4 === 0 ? 1 : 0.7));
            }

            // Bajo en el 1 y el 3 de cada compás
            if (e.bajo && (p % 8) === 0) bajo(this.salida, t, acorde.bajo, semicorchea * 7);

            // Percusión suave (más en el modo final)
            if (e.percusion) {
                if (p % 8 === 0 || (intenso && p % 4 === 0)) bombo(this.salida, t, intenso ? 1 : 0.7);
                if (p % 2 === 1) maraca(this.salida, t, p % 4 === 3 ? 1 : 0.6);
                if (intenso && p % 16 === 14) maraca(this.salida, t, 1.4);
            }

            // Melodía de campanitas: en las negras, a veces
            if (p % 4 === 0 && this.azar() < e.melodia) {
                const nota = PENTATONICA[Math.floor(this.azar() * PENTATONICA.length)];
                campana(this.salida, t, nota, 0.8);
            }
            // Polvo de hada de vez en cuando
            if (p % 32 === 28 && this.azar() < 0.35) destellito(this.salida, t, PENTATONICA[3]);

            this.paso++;
            this.siguiente += semicorchea;
        }
    };

    Pista.prototype.play = function() {
        this._preparar();
        if (!ctx) return Promise.reject(new Error("Sin Web Audio"));
        const self = this;
        if (!this.activo) {
            this.activo = true;
            this.siguiente = ctx.currentTime + 0.1;
            this.temporizador = setInterval(function() {
                if (ctx.state === "running") self._programar();
                else self.siguiente = ctx.currentTime + 0.1;
            }, 40);
        }
        this._aplicarVolumen();
        return ctx.resume();
    };

    Pista.prototype.pause = function() {
        if (!this.activo) return;
        this.activo = false;
        clearInterval(this.temporizador);
        if (this.salida) this.salida.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
    };

    Pista.prototype._aplicarVolumen = function() {
        if (!this.salida) return;
        // 0.9: la música generada suena algo más fuerte que los archivos de antes
        this.salida.gain.setTargetAtTime(this.activo ? this._volumen * 0.9 : 0, ctx.currentTime, 0.05);
    };

    Object.defineProperties(Pista.prototype, {
        // Parada si no está activa o si el navegador aún no deja sonar audio
        paused: { get: function() { return !this.activo || !ctx || ctx.state !== "running"; } },
        volume: {
            get: function() { return this._volumen; },
            set: function(v) { this._volumen = Math.max(0, Math.min(1, v)); this._aplicarVolumen(); }
        },
        playbackRate: {
            get: function() { return this._velocidad; },
            set: function(v) { this._velocidad = v; }
        },
        currentTime: {
            get: function() { return 0; },
            set: function() { this.paso = 0; this.azar = crearAzar(this.modo === "menu" ? 7 : 11); }
        }
    });

    return Pista;
})();

// ==========================================
// LATIDO: corazón que late cada vez más rápido (últimos segundos de la partida)
// ==========================================
// Latido.empezar(), Latido.ritmo(0..1) (0 = 80 latidos/min, 1 = 150), Latido.parar(),
// Latido.volumen(0..1)
const Latido = (function() {
    let ctx = null, salida = null, temporizador = null, siguiente = 0, prisa = 0, vol = 1;
    function golpe(t, fuerza) {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = 260;
        o.type = "sine";
        o.frequency.setValueAtTime(70, t);
        o.frequency.exponentialRampToValueAtTime(38, t + 0.14);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(2.2 * fuerza, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        // Un poco de distorsión suave: se oye también en altavoces pequeños (portátil, móvil)
        const golpeArmonico = ctx.createOscillator(), g2 = ctx.createGain();
        golpeArmonico.type = "triangle";
        golpeArmonico.frequency.setValueAtTime(140, t);
        golpeArmonico.frequency.exponentialRampToValueAtTime(76, t + 0.12);
        g2.gain.setValueAtTime(0, t);
        g2.gain.linearRampToValueAtTime(0.5 * fuerza, t + 0.008);
        g2.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        golpeArmonico.connect(g2).connect(salida);
        golpeArmonico.start(t);
        golpeArmonico.stop(t + 0.18);
        o.connect(f).connect(g).connect(salida);
        o.start(t);
        o.stop(t + 0.3);
    }
    function programar() {
        while (siguiente < ctx.currentTime + 0.25) {
            const porMinuto = 80 + prisa * 70;
            golpe(siguiente, 1);                 // "pum"
            golpe(siguiente + 0.17, 0.65);       // "pum" más flojo
            siguiente += 60 / porMinuto;
        }
    }
    return {
        empezar: function() {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            if (!ctx) {
                ctx = new AC();
                salida = ctx.createGain();
                salida.connect(ctx.destination);
            }
            ctx.resume();
            salida.gain.setTargetAtTime(vol, ctx.currentTime, 0.4);
            if (temporizador) return;
            siguiente = ctx.currentTime + 0.1;
            temporizador = setInterval(programar, 50);
        },
        ritmo: function(r) { prisa = Math.max(0, Math.min(1, r)); },
        volumen: function(v) { vol = v; if (salida) salida.gain.setTargetAtTime(temporizador ? vol : 0, ctx.currentTime, 0.1); },
        parar: function() {
            if (!temporizador) return;
            clearInterval(temporizador);
            temporizador = null;
            salida.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
        }
    };
})();
