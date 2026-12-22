// ==========================================
// IDIOMA (español / inglés)
// ==========================================
// El juego está escrito en español. Este archivo traduce al inglés:
//   - t("texto en español")  -> el mismo texto en el idioma elegido.
//     Con datos: t("¡{nombre} va en cabeza!", { nombre: "Ana" }).
//   - traducirPagina()       -> traduce los textos fijos del index.html.
// La clave de cada traducción es el texto en español, así el código se
// sigue leyendo en español y, si falta una traducción, sale en español.
// El idioma se guarda en localStorage. La primera vez se elige según el
// idioma del navegador (español, catalán, gallego o euskera -> español).
// Se carga el primero de todos los scripts.

const IDIOMAS_ESPANOL = ["es", "ca", "gl", "eu"];

let idioma = (function() {
    try {
        const guardado = localStorage.getItem("lumiIdioma");
        if (guardado === "es" || guardado === "en") return guardado;
    } catch (e) { /* sin localStorage */ }
    const delNavegador = (navigator.language || "es").slice(0, 2).toLowerCase();
    return IDIOMAS_ESPANOL.indexOf(delNavegador) !== -1 ? "es" : "en";
})();

const TRADUCCIONES_EN = {
    // ----- index.html: inicio -----
    "LUMI · Bosque mágico": "LUMI · Magic Forest",
    "Recoge la luz del bosque mágico": "Collect the light of the magic forest",
    "Tu nombre": "Your name",
    "Escribe tu nombre": "Type your name",
    "Jugar": "Play",
    "Cómo se juega": "How to play",
    "2 a 4 jugadores": "2 to 4 players",
    "Partidas de 3 minutos": "3-minute matches",
    "Mapa nuevo cada partida": "New map every match",
    "Ordenador y móvil": "Computer and mobile",
    "Características del juego": "Game features",
    "Un pequeño mundo mágico de luciérnagas": "A small magic world of fireflies",
    "Sonido": "Sound",
    "Escribe tu nombre para continuar.": "Type your name to continue.",

    // ----- Cómo se juega -----
    "¿Cómo se juega?": "How to play?",
    "Muévete por el bosque": "Move through the forest",
    "Usa las flechas o WASD. En el móvil, arrastra el dedo por la pantalla.": "Use the arrow keys or WASD. On mobile, drag your finger on the screen.",
    "Atrapa los cristales": "Catch the crystals",
    "Sigue la flecha de colores: el dorado da 1000 puntos, el de energía recarga tu destello, el imán atrae las luces y el x2 dobla tus puntos.": "Follow the colored arrow: the golden one gives 1000 points, the energy one recharges your flash, the magnet pulls lights in and the x2 doubles your points.",
    "Lanza un destello": "Cast a flash",
    "Pulsa Espacio (o ⚡ en el móvil) para dejar quietos 1,5 segundos a los rivales que estén cerca. Se recarga en 12 segundos.": "Press Space (or ⚡ on mobile) to freeze nearby rivals for 1.5 seconds. It recharges in 12 seconds.",
    "Juega con amigos o con bots": "Play with friends or bots",
    "Crea una sala para tus amigos o juega contra bots. Antes de empezar eliges si los bots son fáciles, normales o difíciles.": "Create a room for your friends or play against bots. Before starting, choose if the bots are easy, normal or hard.",
    "Después de 3 minutos, gana quien tenga más puntos.": "After 3 minutes, whoever has the most points wins.",
    "Explora el mapa": "Explore the map",
    "Muévete por el bosque y descubre sus rincones.": "Move through the forest and discover its corners.",
    "Recoge luces": "Collect lights",
    "Las luces doradas valen 100 puntos y las especiales, 300.": "Golden lights are worth 100 points and special ones, 300.",
    "Evita los obstáculos": "Avoid obstacles",
    "Las telarañas te atrapan 2 segundos. Cuidado con los árboles y la niebla.": "Spider webs trap you for 2 seconds. Watch out for trees and fog.",
    "Compite con otros jugadores": "Compete with other players",
    "Consigue la mayor puntuación antes de que acaben los 3 minutos.": "Get the highest score before the 3 minutes are over.",
    "Gana la partida": "Win the match",
    "Al terminar el tiempo, gana el jugador con más puntos.": "When time is up, the player with the most points wins.",
    "Volver": "Back",

    // ----- Elegir partida -----
    "¿Cómo quieres jugar?": "How do you want to play?",
    "La magia del bosque te espera": "The magic of the forest awaits you",
    "Crear partida": "Create match",
    "Crea una sala privada y comparte el código con tus amigos.": "Create a private room and share the code with your friends.",
    "Crear sala": "Create room",
    "Jugar ahora": "Play now",
    "Entra en una partida pública sin necesidad de código.": "Join a public match, no code needed.",
    "Unir partida": "Join match",
    "Introduce el código que te han compartido.": "Enter the code you were given.",
    "Código de la sala": "Room code",
    "Unirme": "Join",
    "Introduce el código de la sala.": "Enter the room code.",
    "El código tiene 4 letras, por ejemplo KMPT.": "The code has 4 letters, for example KMPT.",
    "No hay conexión con el servidor.": "No connection to the server.",
    "No se puede conectar con el servidor.": "Can't connect to the server.",

    // ----- Buscando partida -----
    "Buscando partida...": "Looking for a match...",
    "Buscando una sala pública con sitio libre.": "Looking for a public room with a free spot.",
    "Si no llega nadie en unos segundos, jugarás contra bots.": "If nobody comes in a few seconds, you'll play against bots.",
    "Cancelar": "Cancel",
    "Jugar ya con bots": "Play now with bots",
    "Preparando la partida con bots...": "Getting the match ready with bots...",
    "Hemos creado una sala nueva. Esperando a otros jugadores...": "We've created a new room. Waiting for other players...",

    // ----- Sala de espera -----
    "Sala de espera": "Waiting room",
    "Invita a tus amigos a jugar contigo": "Invite your friends to play with you",
    "Copiar código": "Copy code",
    "Compártelo con tus amigos para que puedan unirse a la sala.": "Share it with your friends so they can join the room.",
    "Partida pública": "Public match",
    "Esperando a otros jugadores para empezar": "Waiting for other players to start",
    "No necesitas código. Los jugadores que pulsen «Jugar ahora» entrarán en esta sala automáticamente.": "No code needed. Players who press «Play now» will join this room automatically.",
    "Jugadores ({n}/{max})": "Players ({n}/{max})",
    "Jugadores (1/4)": "Players (1/4)",
    "Jugador {n}: {nombre}": "Player {n}: {nombre}",
    "Anfitrión": "Host",
    "Quitar": "Remove",
    "Quitar a {nombre}": "Remove {nombre}",
    "Esperando jugador...": "Waiting for player...",
    "+ Añadir bot": "+ Add bot",
    "Iniciar partida": "Start match",
    "¡La partida va a comenzar!": "The match is about to start!",
    "¡La partida empieza en {s} s!": "The match starts in {s} s!",
    "Esperando a otro jugador para empezar...": "Waiting for another player to start...",
    "Esperando a que el anfitrión inicie la partida...": "Waiting for the host to start the match...",
    "Se necesitan al menos 2 jugadores. Invita a tus amigos o añade un bot.": "At least 2 players are needed. Invite your friends or add a bot.",
    "¡Todo listo! Ya puedes iniciar la partida.": "All set! You can start the match.",
    "Código copiado.": "Code copied.",
    "No se ha podido copiar. El código es {codigo}.": "Couldn't copy it. The code is {codigo}.",

    // ----- Mensajes del servidor -----
    "Tu nombre no es válido.": "Your name is not valid.",
    "No se ha encontrado ninguna sala con este código.": "No room was found with this code.",
    "Esta partida ya ha empezado. No pueden entrar más jugadores.": "This match has already started. No more players can join.",
    "La sala está llena (4/4). Prueba con otra sala.": "The room is full (4/4). Try another room.",

    // ----- Partida -----
    "Mapa del bosque": "Forest map",
    "Abandonar partida": "Leave match",
    "Tiempo restante": "Time left",
    "Puntuaciones": "Scores",
    "Tus puntos": "Your points",
    "Zoom de la cámara": "Camera zoom",
    "Alejar": "Zoom out",
    "Acercar": "Zoom in",
    "Efectos activos": "Active effects",
    "Carga del destello": "Flash charge",
    "Destello": "Flash",
    "Destello (Espacio)": "Flash (Space)",
    "¡Bloqueado!": "Blocked!",
    "Música": "Music",
    "Quitar la música": "Turn music off",
    "Poner la música": "Turn music on",
    "Volumen de la música": "Music volume",
    "Gira el móvil para jugar en horizontal.": "Turn your phone sideways to play.",
    "¡A por las luces!": "Go get the lights!",
    "👑 ¡{nombre} va en cabeza!": "👑 {nombre} is in the lead!",
    "Moverse: arrastra el dedo": "Move: drag your finger",
    "¿Abandonar la partida?": "Leave the match?",
    "La partida seguirá sin ti y perderás tus puntos.": "The match will go on without you and you'll lose your points.",
    "Seguir jugando": "Keep playing",
    "Abandonar": "Leave",

    // ----- Cristales y destello -----
    "dorado": "golden",
    "de energía": "energy",
    "imán": "magnet",
    "de puntos x2": "x2 points",
    "¡Destello listo!": "Flash ready!",
    "¡Imán!": "Magnet!",
    "¡Puntos x2!": "x2 Points!",
    "Imán": "Magnet",
    "Puntos x2": "x2 Points",
    "¡Ha aparecido un cristal {tipo}!": "A {tipo} crystal has appeared!",
    "{nombre} ha cogido el cristal {tipo}": "{nombre} took the {tipo} crystal",
    "¡{nombre} te ha bloqueado!": "{nombre} blocked you!",
    "¡Has bloqueado a un rival!": "You blocked a rival!",
    "¡Has bloqueado a {n} rivales!": "You blocked {n} rivals!",

    // ----- Final de la partida -----
    "¡Fin de la partida!": "Game over!",
    "Sin ganador": "No winner",
    "¡Empate!": "It's a tie!",
    "¡Has ganado!": "You win!",
    "Ha ganado {nombre}": "{nombre} wins",
    "Los demás jugadores han abandonado la partida.": "The other players left the match.",
    "Nadie ha recogido ninguna luz.": "Nobody collected any light.",
    "Empatan {lista}.": "{lista} are tied.",
    " y ": " and ",
    "Se acabó el tiempo.": "Time's up.",
    "{n} punto": "{n} point",
    "{n} puntos": "{n} points",
    "luz": "light",
    "luces": "lights",
    "especial": "special",
    "especiales": "special",
    "recorridos": "walked",
    "{n} normal": "{n} normal",
    "{n} normales": "{n} normal",
    "{n} especial": "{n} special",
    "{n} especiales": "{n} special",
    "serie {n}": "streak {n}",
    "{n} cristal": "{n} crystal",
    "{n} cristales": "{n} crystals",
    "{n} bloqueo": "{n} block",
    "{n} bloqueos": "{n} blocks",
    "Cazador de cristales": "Crystal hunter",
    "Explorador incansable": "Tireless explorer",
    "En racha": "On a roll",
    "Relámpago": "Lightning",
    ": primera luz a los {s} s": ": first light at {s} s",
    "Ver estadísticas": "See stats",
    "Va ganando": "In the lead",
    "Nivel de los bots": "Bot level",
    "Calidad gráfica": "Graphics quality",
    "Auto": "Auto",
    "Baja": "Low",
    "Alta": "High",
    "Fácil": "Easy",
    "Normal": "Normal",
    "Difícil": "Hard",
    "Volver al inicio": "Back to start",
    "Jugar de nuevo": "Play again",
    "Resumen de la partida": "Match summary",
    "Puntuaciones finales": "Final scores",

    // ----- Tutorial -----
    "Pon el dedo en la parte izquierda de la pantalla y arrástralo para moverte.": "Put your finger on the left side of the screen and drag it to move.",
    "Muévete con las flechas ← ↑ → ↓ o con W A S D.": "Move with the arrow keys ← ↑ → ↓ or with W A S D.",
    "Coge las luces que brillan: +100 puntos. Las más grandes dan +300.": "Collect the glowing lights: +100 points. The bigger ones give +300.",
    "Toca el botón redondo para lanzar el destello: bloquea a los rivales que estén cerca.": "Tap the round button to use your flash: it blocks nearby rivals.",
    "Pulsa Espacio para lanzar el destello: bloquea a los rivales que estén cerca.": "Press Space to use your flash: it blocks nearby rivals.",
    "Los cristales dan poderes. ¡Gana quien tenga más puntos en 3 minutos!": "Crystals give you powers. Whoever has the most points in 3 minutes wins!",
    "Saltar": "Skip",

    // ----- Botón de idioma -----
    "Cambiar a inglés": "Switch to Spanish"
};

// Traduce un texto (escrito en español) al idioma elegido
function t(texto, datos) {
    let resultado = texto;
    if (idioma === "en" && Object.prototype.hasOwnProperty.call(TRADUCCIONES_EN, texto)) {
        resultado = TRADUCCIONES_EN[texto];
    }
    if (datos) {
        resultado = resultado.replace(/\{(\w+)\}/g, function(todo, clave) {
            return clave in datos ? datos[clave] : todo;
        });
    }
    return resultado;
}

// Traduce los textos fijos del HTML (textos y atributos)
function traducirPagina() {
    document.documentElement.lang = idioma;
    document.title = t(document.title);
    if (idioma === "es") return;

    const recorrido = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodos = [];
    while (recorrido.nextNode()) nodos.push(recorrido.currentNode);
    nodos.forEach(function(nodo) {
        const limpio = nodo.nodeValue.replace(/\s+/g, " ").trim();
        if (!limpio || !Object.prototype.hasOwnProperty.call(TRADUCCIONES_EN, limpio)) return;
        nodo.nodeValue = nodo.nodeValue.replace(/\S[\s\S]*\S|\S/, TRADUCCIONES_EN[limpio]);
    });

    ["placeholder", "aria-label", "alt", "title"].forEach(function(atributo) {
        document.querySelectorAll("[" + atributo + "]").forEach(function(el) {
            const valor = el.getAttribute(atributo);
            if (Object.prototype.hasOwnProperty.call(TRADUCCIONES_EN, valor)) {
                el.setAttribute(atributo, TRADUCCIONES_EN[valor]);
            }
        });
    });
}

traducirPagina();

// Botón ES / EN de la barra superior: guarda el idioma y recarga la página
(function() {
    const boton = document.getElementById("btnIdioma");
    if (!boton) return;
    boton.textContent = idioma === "es" ? "EN" : "ES";
    boton.setAttribute("aria-label", idioma === "es" ? "Cambiar a inglés" : "Switch to Spanish");
    boton.addEventListener("click", function() {
        try { localStorage.setItem("lumiIdioma", idioma === "es" ? "en" : "es"); } catch (e) { /* sin localStorage */ }
        location.reload();
    });
})();
