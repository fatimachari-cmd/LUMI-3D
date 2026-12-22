// ==========================================
// SERVIDOR DE LUMI
// ==========================================
const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const juego = require("./juego");
const bots = require("./bots");

const app = express();
const servidor = http.createServer(app);
// CORS: además de su propia página, el juego subido a CrazyGames (sus dominios)
// se conecta a este servidor.
const io = new Server(servidor, {
    cors: {
        origin: function(origen, responder) {
            const permitido = !origen ||
                origen === "https://lumi-3d.onrender.com" ||
                /^https:\/\/([a-z0-9-]+\.)*crazygames\.com$/.test(origen) ||
                /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origen);
            responder(null, permitido);
        }
    }
});

const PUERTO = Number(process.env.PORT) || 3000;
const MAX_JUGADORES = 4;
const MIN_JUGADORES = 2;
// «Jugar ahora»: con 2 jugadores en la sala pública empieza una cuenta atrás.
// Con 4 (sala llena) la partida empieza al momento.
const CUENTA_ATRAS_PUBLICA = Number(process.env.LUMI_CUENTA_ATRAS || 10) * 1000;
// «Jugar ahora»: si alguien espera solo en la sala pública este tiempo,
// la sala se llena con bots y la partida empieza.
const ESPERA_BOTS = Number(process.env.LUMI_ESPERA_BOTS || 15) * 1000;

// Sirve la carpeta public (index.html, css, js, assets)
app.use(express.static(path.join(__dirname, "..", "public")));
// Three.js (dibujo 3D): se sirve desde node_modules
app.use("/three", express.static(path.join(__dirname, "..", "node_modules", "three", "build")));
app.use("/three-addons", express.static(path.join(__dirname, "..", "node_modules", "three", "examples", "jsm")));


// ----- Salas en memoria -----
// Cada sala: { id, codigo, publica, jugadores: [{ id, nombre, anfitrion }], empezada }
// - Privadas: el id es el propio código (por ejemplo "KMPT").
// - Públicas: el id es "publica-1", "publica-2"... y no tienen código.
const salas = {};
let contadorSalas = 0;
let contadorBots = 0;


// ==========================================
// FUNCIONES
// ==========================================

// Revisa el nombre que llega del navegador (no nos fiamos de él)
function limpiarNombre(nombre) {
    return String(nombre || "").trim().slice(0, 12);
}

// Genera un código de 4 letras que no esté en uso.
// Sin I ni O, para no confundirlas con 1 y 0.
function generarCodigoUnico() {
    const letras = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    let codigo;

    do {
        codigo = "";
        for (let i = 0; i < 4; i++) {
            codigo += letras[Math.floor(Math.random() * letras.length)];
        }
    } while (salas[codigo]); // si ya existe, se genera otro

    return codigo;
}

// Crea una sala privada con código
function crearSalaPrivada() {
    const codigo = generarCodigoUnico();
    const sala = {
        id: codigo,
        codigo: codigo,
        publica: false,
        jugadores: [],
        empezada: false
    };
    salas[sala.id] = sala;
    return sala;
}

// Crea una sala pública vacía (sin código)
function crearSalaPublica() {
    contadorSalas++;
    const sala = {
        id: "publica-" + contadorSalas,
        codigo: "",
        publica: true,
        jugadores: [],
        empezada: false,
        enLobby: new Set(),   // jugadores que están en la sala de espera
        cuentaAtras: null     // { hasta, temporizador }
    };
    salas[sala.id] = sala;
    return sala;
}

// Busca una sala pública con sitio y que no haya empezado
function buscarSalaPublica() {
    for (const id in salas) {
        const sala = salas[id];
        if (sala.publica && !sala.empezada && sala.jugadores.length < MAX_JUGADORES) {
            return sala;
        }
    }
    return null;
}

// Mete al jugador en una sala y avisa a todos los de la sala
function entrarEnSala(socket, sala, nombre) {
    sala.jugadores.push({
        id: socket.id,
        nombre: nombre,
        anfitrion: sala.jugadores.length === 0 // el primero es el anfitrión
    });

    socket.join(sala.id);
    socket.data.idSala = sala.id;

    if (sala.enLobby) sala.enLobby.add(socket.id);
    enviarEstadoSala(sala);       // todos ven al nuevo jugador...
    revisarCuentaAtras(sala);     // ...y después, si toca, empieza la cuenta atrás
}

// Personas de verdad en la sala (sin contar los bots)
function personasEn(sala) {
    return sala.jugadores.filter(function(j) { return !j.bot; }).length;
}

// Añade un bot a la sala (si hay sitio). Lo mueve el servidor (bots.js).
function anadirBot(sala) {
    if (sala.empezada || sala.jugadores.length >= MAX_JUGADORES) return false;
    contadorBots++;
    const nombres = sala.jugadores.map(function(j) { return j.nombre; });
    const bot = { id: "bot-" + contadorBots, nombre: bots.nombreParaBot(nombres), anfitrion: false, bot: true };
    sala.jugadores.push(bot);
    if (sala.enLobby) sala.enLobby.add(bot.id);   // los bots siempre están listos
    return true;
}

// Nivel de los bots de una sala: el que ha elegido el anfitrión (sala privada)
// o la primera persona de la sala (sala pública). Por defecto, «normal».
function nivelDeSala(sala) {
    const persona = sala.jugadores.find(function(j) { return !j.bot && (sala.publica || j.anfitrion); })
        || sala.jugadores.find(function(j) { return !j.bot; });
    const conexion = persona && io.sockets.sockets.get(persona.id);
    return (conexion && conexion.data.nivelBots) || "normal";
}

// Llena la sala con bots hasta 4 y avisa a todos
function llenarConBots(sala) {
    while (anadirBot(sala)) { /* hasta que no quepan más */ }
    enviarEstadoSala(sala);
}

function pararEsperaBots(sala) {
    if (!sala.esperaBots) return;
    clearTimeout(sala.esperaBots);
    sala.esperaBots = null;
}

// Envía el estado de la sala a todos sus jugadores
function enviarEstadoSala(sala) {
    io.to(sala.id).emit("salaActualizada", {
        codigo: sala.codigo,
        publica: sala.publica,
        empezada: sala.empezada,
        jugadores: sala.jugadores,
        // ms que faltan para que empiece sola (solo salas públicas), o null
        cuentaAtras: sala.cuentaAtras ? Math.max(0, sala.cuentaAtras.hasta - Date.now()) : null
    });
}

// Empieza la partida de una sala (el anfitrión o la cuenta atrás)
function empezarPartidaSala(sala) {
    if (sala.empezada || sala.jugadores.length < MIN_JUGADORES) return;
    pararCuentaAtras(sala);
    pararEsperaBots(sala);
    sala.empezada = true; // a partir de aquí nadie más puede entrar

    // Preparamos la partida y enviamos a todos el mapa y los jugadores
    const nivel = nivelDeSala(sala);
    sala.jugadores.forEach(function(j) { if (j.bot) j.nivel = nivel; });
    const datosPartida = juego.crearPartida(sala);
    io.to(sala.id).emit("partidaIniciada", datosPartida);

    // El servidor lleva la partida (movimiento, luces, tiempo)
    juego.empezarPartida(sala, io, partidaAcabada);
}

function pararCuentaAtras(sala) {
    if (!sala.cuentaAtras) return;
    clearTimeout(sala.cuentaAtras.temporizador);
    sala.cuentaAtras = null;
}

// Salas públicas: decide si empieza, sigue o se para la cuenta atrás.
// Solo cuentan los jugadores que están en la sala de espera
// (después de una partida, cada uno vuelve cuando pulsa «Volver a la sala»).
function revisarCuentaAtras(sala) {
    if (!sala.publica || sala.empezada) return;
    const enEspera = sala.jugadores.filter(function(j) { return sala.enLobby.has(j.id); }).length;
    const personasEsperando = sala.jugadores.filter(function(j) {
        return !j.bot && sala.enLobby.has(j.id);
    }).length;

    // Sin ninguna persona en la sala de espera no empieza nada (los bots esperan)
    if (personasEsperando === 0) {
        pararEsperaBots(sala);
        if (sala.cuentaAtras) { pararCuentaAtras(sala); enviarEstadoSala(sala); }
        return;
    }

    if (enEspera >= MAX_JUGADORES) {          // sala llena: empieza ya
        empezarPartidaSala(sala);
        return;
    }
    if (enEspera < MIN_JUGADORES) {           // falta gente: se para
        if (sala.cuentaAtras) { pararCuentaAtras(sala); enviarEstadoSala(sala); }
        // Alguien espera solo: si no llega nadie, juega con bots
        if (enEspera === 1 && !sala.esperaBots) {
            sala.esperaBots = setTimeout(function() {
                sala.esperaBots = null;
                if (!salas[sala.id] || sala.empezada) return;
                llenarConBots(sala);
                revisarCuentaAtras(sala);       // sala llena: empieza ya
            }, ESPERA_BOTS);
        }
        return;
    }
    pararEsperaBots(sala);                    // ya hay compañía
    if (!sala.cuentaAtras) {
        sala.cuentaAtras = {
            hasta: Date.now() + CUENTA_ATRAS_PUBLICA,
            temporizador: setTimeout(function() {
                sala.cuentaAtras = null;
                if (salas[sala.id]) empezarPartidaSala(sala);
            }, CUENTA_ATRAS_PUBLICA)
        };
        enviarEstadoSala(sala);       // todos ven la cuenta atrás
    }
}

// Saca a un jugador de su sala (cancelar, volver o cerrar pestaña)
function salirDeSala(socket) {
    const idSala = socket.data.idSala;
    if (!idSala) return;

    socket.leave(idSala);
    socket.data.idSala = null;

    const sala = salas[idSala];
    if (!sala) return;

    sala.jugadores = sala.jugadores.filter(function(j) {
        return j.id !== socket.id;
    });

    juego.quitarJugador(sala, socket.id); // si estaba jugando, sale de la partida
    if (sala.enLobby) sala.enLobby.delete(socket.id);

    // Sala sin personas (vacía o solo con bots): se borra (y su código queda libre)
    if (personasEn(sala) === 0) {
        pararCuentaAtras(sala);
        pararEsperaBots(sala);
        delete salas[idSala];
        return;
    }

    revisarCuentaAtras(sala);

    // Si se fue el anfitrión, la primera persona de la lista pasa a serlo (nunca un bot)
    const hayAnfitrion = sala.jugadores.some(function(j) { return j.anfitrion; });
    if (!hayAnfitrion) {
        sala.jugadores.find(function(j) { return !j.bot; }).anfitrion = true;
    }

    enviarEstadoSala(sala);
}


// Al acabar una partida, la sala vuelve a estar en espera:
// el lobby se actualiza y el anfitrión puede iniciar otra.
function partidaAcabada(sala) {
    if (!salas[sala.id]) return;      // la sala ya no existe (se fueron todos)
    sala.empezada = false;
    if (sala.enLobby) {
        sala.enLobby.clear();   // cada uno vuelve con «Volver a la sala»...
        sala.jugadores.forEach(function(j) { if (j.bot) sala.enLobby.add(j.id); });  // ...los bots ya están
    }
    if (sala.jugadores.length > 0) enviarEstadoSala(sala);
}


// ==========================================
// CONEXIONES
// ==========================================
io.on("connection", function(socket) {

    // «Crear partida»: sala privada con código
    socket.on("crearSala", function(nombre, responder) {
        const nombreLimpio = limpiarNombre(nombre);
        if (nombreLimpio === "") {
            responder({ ok: false, mensaje: "Tu nombre no es válido." });
            return;
        }

        salirDeSala(socket); // por si ya estaba en otra sala

        const sala = crearSalaPrivada();
        entrarEnSala(socket, sala, nombreLimpio);
        responder({ ok: true });
    });


    // «Unir partida»: entrar con un código
    socket.on("unirseSala", function(datos, responder) {
        datos = datos || {};
        const nombreLimpio = limpiarNombre(datos.nombre);
        const codigo = String(datos.codigo || "").trim().toUpperCase();

        if (nombreLimpio === "") {
            responder({ ok: false, mensaje: "Tu nombre no es válido." });
            return;
        }

        if (codigo === "") {
            responder({ ok: false, mensaje: "Introduce el código de la sala." });
            return;
        }

        salirDeSala(socket); // por si ya estaba en otra sala

        const sala = salas[codigo];

        // Solo se puede entrar por código en salas privadas
        if (!sala || sala.publica) {
            responder({ ok: false, mensaje: "No se ha encontrado ninguna sala con este código." });
            return;
        }

        if (sala.empezada) {
            responder({ ok: false, mensaje: "Esta partida ya ha empezado. No pueden entrar más jugadores." });
            return;
        }

        if (sala.jugadores.length >= MAX_JUGADORES) {
            responder({ ok: false, mensaje: "La sala está llena (4/4). Prueba con otra sala." });
            return;
        }

        entrarEnSala(socket, sala, nombreLimpio);
        responder({ ok: true });
    });


    // «Jugar ahora»: buscar sala pública o crear una
    socket.on("buscarPartida", function(nombre) {
        const nombreLimpio = limpiarNombre(nombre);
        if (nombreLimpio === "") {
            socket.emit("errorPartida", "Tu nombre no es válido.");
            return;
        }

        salirDeSala(socket); // por si ya estaba en otra sala

        let sala = buscarSalaPublica();
        if (!sala) {
            sala = crearSalaPublica();
        }

        entrarEnSala(socket, sala, nombreLimpio);
    });


    // «Iniciar partida»: solo el anfitrión y con 2 jugadores o más
    socket.on("iniciarPartida", function() {
        const sala = salas[socket.data.idSala];
        if (!sala || sala.empezada) return;

        const yo = sala.jugadores.find(function(j) { return j.id === socket.id; });
        if (!yo || !yo.anfitrion) return;
        if (sala.jugadores.length < MIN_JUGADORES) return;

        empezarPartidaSala(sala);
    });


    // Nivel de los bots elegido en la pantalla de opciones (fácil, normal, difícil)
    socket.on("nivelBots", function(nivel) {
        if (["facil", "normal", "dificil"].indexOf(nivel) === -1) return;
        socket.data.nivelBots = nivel;
    });


    // «Jugar ya con bots» (pantalla «Buscando partida...»): la sala pública
    // en la que espera se llena con bots y la partida empieza al momento
    socket.on("jugarConBots", function() {
        const sala = salas[socket.data.idSala];
        if (!sala || !sala.publica || sala.empezada) return;
        llenarConBots(sala);
        revisarCuentaAtras(sala);
    });


    // «Añadir bot» en una sala privada: solo el anfitrión
    socket.on("anadirBot", function() {
        const sala = salas[socket.data.idSala];
        if (!sala || sala.publica || sala.empezada) return;
        const yo = sala.jugadores.find(function(j) { return j.id === socket.id; });
        if (!yo || !yo.anfitrion) return;
        if (anadirBot(sala)) enviarEstadoSala(sala);
    });


    // «Quitar bot» en una sala privada: solo el anfitrión
    socket.on("quitarBot", function(idBot) {
        const sala = salas[socket.data.idSala];
        if (!sala || sala.publica || sala.empezada) return;
        const yo = sala.jugadores.find(function(j) { return j.id === socket.id; });
        if (!yo || !yo.anfitrion) return;
        const antes = sala.jugadores.length;
        sala.jugadores = sala.jugadores.filter(function(j) { return !(j.bot && j.id === idBot); });
        if (sala.jugadores.length !== antes) enviarEstadoSala(sala);
    });


    // Sala pública: el jugador ha vuelto a la sala de espera tras una partida
    socket.on("listoEnSala", function() {
        const sala = salas[socket.data.idSala];
        if (!sala || !sala.publica || sala.empezada) return;
        sala.enLobby.add(socket.id);
        revisarCuentaAtras(sala);
    });


    // Teclas pulsadas durante la partida (solo arriba/abajo/izquierda/derecha)
    socket.on("teclas", function(teclas) {
        const sala = salas[socket.data.idSala];
        if (!sala || !sala.juego) return;
        juego.cambiarTeclas(sala, socket.id, teclas);
    });


    // Destello (tecla Espacio): bloquea a los rivales cercanos
    socket.on("destello", function() {
        const sala = salas[socket.data.idSala];
        if (!sala || !sala.juego) return;
        juego.lanzarDestello(sala, socket.id);
    });


    // Cancelar búsqueda o salir del lobby
    socket.on("salirSala", function() {
        salirDeSala(socket);
    });

    // Cerrar la pestaña o perder la conexión
    socket.on("disconnect", function() {
        salirDeSala(socket);
    });
});


servidor.listen(PUERTO, function() {
    console.log("LUMI funcionando en http://localhost:" + PUERTO);
});
