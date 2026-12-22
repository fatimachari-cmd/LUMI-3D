// ==========================================
// PAQUETE PARA CRAZYGAMES: npm run crazygames
// ==========================================
// CrazyGames aloja los archivos del juego en sus servidores (solo rutas relativas).
// Este script copia public/ en dist-crazygames/ y añade lo que en Render sirve
// el servidor Node:
//   - Three.js (solo los archivos que usa el juego) en vendor/three/;
//   - el cliente de Socket.IO en js/socket.io.min.js;
// y cambia en index.html las rutas que empiezan por "/" por rutas relativas.
// El juego subido se conecta al servidor de Render (public/js/conexion.js).
// Al final crea LUMI-3D-crazygames.zip para subirlo al Developer Portal.

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const raiz = path.join(__dirname, "..");
const destino = path.join(raiz, "dist-crazygames");
const zip = path.join(raiz, "LUMI-3D-crazygames.zip");
const three = path.join(raiz, "node_modules", "three");

fs.rmSync(destino, { recursive: true, force: true });
fs.rmSync(zip, { force: true });
fs.cpSync(path.join(raiz, "public"), destino, { recursive: true });

function copiar(origen, final) {
    fs.mkdirSync(path.dirname(final), { recursive: true });
    fs.copyFileSync(origen, final);
}
copiar(path.join(three, "build", "three.module.js"), path.join(destino, "vendor/three/three.module.js"));
copiar(path.join(three, "build", "three.core.js"), path.join(destino, "vendor/three/three.core.js"));
["loaders/GLTFLoader.js", "utils/SkeletonUtils.js", "utils/BufferGeometryUtils.js"].forEach(function(f) {
    copiar(path.join(three, "examples", "jsm", f), path.join(destino, "vendor/three/addons", f));
});
copiar(path.join(raiz, "node_modules", "socket.io", "client-dist", "socket.io.min.js"), path.join(destino, "js/socket.io.min.js"));

const archivoHtml = path.join(destino, "index.html");
let html = fs.readFileSync(archivoHtml, "utf8");
function cambiar(antes, despues) {
    if (!html.includes(antes)) throw new Error("No encuentro en index.html: " + antes);
    html = html.replace(antes, despues);
}
cambiar('src="/socket.io/socket.io.js"', 'src="js/socket.io.min.js"');
cambiar('"three": "/three/three.module.js"', '"three": "./vendor/three/three.module.js"');
cambiar('"three/addons/": "/three-addons/"', '"three/addons/": "./vendor/three/addons/"');
fs.writeFileSync(archivoHtml, html);

// Comprobar que no queda ninguna ruta absoluta en el HTML
const absolutas = html.match(/(src|href)="\/[^/"][^"]*"/g);
if (absolutas) throw new Error("Rutas absolutas en index.html: " + absolutas.join(", "));

// Contar archivos y tamaño (CrazyGames: como mucho 1500 archivos y 250 MB)
let archivos = 0, bytes = 0;
(function contar(carpeta) {
    fs.readdirSync(carpeta, { withFileTypes: true }).forEach(function(e) {
        const ruta = path.join(carpeta, e.name);
        if (e.isDirectory()) contar(ruta);
        else { archivos++; bytes += fs.statSync(ruta).size; }
    });
})(destino);

// Zip con PowerShell (Windows) o con zip (Linux/Mac)
if (process.platform === "win32") {
    execFileSync("powershell", ["-NoProfile", "-Command",
        "Compress-Archive -Path '" + destino + "\\*' -DestinationPath '" + zip + "' -Force"], { stdio: "inherit" });
} else {
    execFileSync("zip", ["-qr", zip, "."], { cwd: destino, stdio: "inherit" });
}
console.log("Listo: " + archivos + " archivos, " + (bytes / 1048576).toFixed(1) + " MB -> " + path.basename(zip));
