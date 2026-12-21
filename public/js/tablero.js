const AudioGame = {
    ctx: null,

    init() {
        if (!this.ctx) {
            this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    },
    playMp3(nombre, fallback) {
        const audio = new Audio(`/sound/${nombre}.mp3`);
        let fallbackEjecutado = false;
        const usarFallback = () => {
            if (fallbackEjecutado) return;
            fallbackEjecutado = true;
            audio.removeEventListener('error', usarFallback);
            if (fallback) fallback();
        };

        audio.preload = 'auto';
        audio.addEventListener('error', usarFallback, { once: true });
        audio.addEventListener('ended', () => audio.removeEventListener('error', usarFallback), { once: true });

        try {
            const reproduccion = audio.play();
            if (reproduccion && typeof reproduccion.catch === 'function') {
                reproduccion.catch(usarFallback);
            }
        } catch {
            usarFallback();
        }
    },
    playInicio() {
        this.playMp3('inicio');
    },
    playVamosAJugar() {
        this.playMp3('vamos-a-jugar-100');
    },
    // 🔔 1. Sonido de Respuesta Correcta (Campanas / Ding armónico)
    playCorrecto() {
        this.playMp3('correcto', () => this.playCorrectoGenerado());
    },
    playCorrectoGenerado() {
        this.init();
        const ahora = this.ctx.currentTime;
        
        // Primer tono agudo
        const osc1 = this.ctx.createOscillator();
        const gain1 = this.ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(880, ahora); // Nota La5
        gain1.gain.setValueAtTime(0.3, ahora);
        gain1.gain.exponentialRampToValueAtTime(0.01, ahora + 0.4);
        
        // Segundo tono un poco después para hacer armonía (Ding-Dong)
        const osc2 = this.ctx.createOscillator();
        const gain2 = this.ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(1109, ahora + 0.1); // Nota Do#6
        gain2.gain.setValueAtTime(0, ahora);
        gain2.gain.setValueAtTime(0.3, ahora + 0.1);
        gain2.gain.exponentialRampToValueAtTime(0.01, ahora + 0.6);

        osc1.connect(gain1); gain1.connect(this.ctx.destination);
        osc2.connect(gain2); gain2.connect(this.ctx.destination);
        
        osc1.start(ahora); osc1.stop(ahora + 0.4);
        osc2.start(ahora + 0.1); osc2.stop(ahora + 0.6);
    },

    // 🚨 2. Sonido de Error / Strike (Claxon grave y estridente)
    playError() {
        this.playMp3('incorrecto', () => this.playErrorGenerado());
    },
    playErrorGenerado() {
        this.init();
        const ahora = this.ctx.currentTime;
        const duracion = 0.8;

        // Dos osciladores desintonizados para sonar "sucio" y alarmante
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc1.type = 'sawtooth'; // Onda de sierra para textura raspada
        osc1.frequency.setValueAtTime(130, ahora); // Frecuencia baja

        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(134, ahora); // Ligeramente desfasado

        gain.gain.setValueAtTime(0.4, ahora);
        gain.gain.linearRampToValueAtTime(0.01, ahora + duracion);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(this.ctx.destination);

        osc1.start(ahora); osc1.stop(ahora + duracion);
        osc2.start(ahora); osc2.stop(ahora + duracion);
    },

    // 🕹️ 3. Sonido del Pulsador / Buzzer (Timbre electrónico rápido)
    playBuzzer() {
        this.init();
        const ahora = this.ctx.currentTime;
        
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'square'; // Onda cuadrada tipo videojuego retro / timbre
        osc.frequency.setValueAtTime(440, ahora);
        // Modulación rápida para que suene intermitente (Trino)
        osc.frequency.linearRampToValueAtTime(460, ahora + 0.1);
        osc.frequency.linearRampToValueAtTime(440, ahora + 0.2);

        gain.gain.setValueAtTime(0.3, ahora);
        gain.gain.exponentialRampToValueAtTime(0.01, ahora + 0.3);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(ahora); osc.stop(ahora + 0.3);
    },

    playRespuestaRepetida() {
        this.init();
        const ahora = this.ctx.currentTime;
        const frecuencia = 60; // 60Hz imita la vibración de la corriente alterna (AC)
        const duracion = 0.14; // Duración de cada "bzzz"
        const intervalo = 0.22; // Tiempo entre el inicio del primer y segundo toque

        [0, 1].forEach((indice) => {
            const inicio = ahora + indice * intervalo;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            // 'sawtooth' genera los armónicos ásperos típicos de una bobina vibrando
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(frecuencia, inicio);

            // Envolvente plana para que el zumbido tenga fuerza y corte en seco (como un relé)
            gain.gain.setValueAtTime(0.35, inicio);
            gain.gain.setValueAtTime(0.35, inicio + duracion - 0.01);
            gain.gain.linearRampToValueAtTime(0.001, inicio + duracion);

            osc.connect(gain);
            gain.connect(this.ctx.destination);

            osc.start(inicio);
            osc.stop(inicio + duracion);
        });
    },

    // 🏆 4. Sonido de Victoria (Fanfarria ascendente)
    playVictoria() {
        this.playMp3('triunfo', () => this.playVictoriaGenerada());
    },
    playVictoriaGenerada() {
        this.init();
        const ahora = this.ctx.currentTime;
        const notas = [523.25, 659.25, 783.99, 1046.50]; // Do5, Mi5, Sol5, Do6

        notas.forEach((frecuencia, indice) => {
            const inicio = ahora + indice * 0.18;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(frecuencia, inicio);
            gain.gain.setValueAtTime(0.35, inicio);
            gain.gain.exponentialRampToValueAtTime(0.01, inicio + 0.6);

            osc.connect(gain);
            gain.connect(this.ctx.destination);

            osc.start(inicio);
            osc.stop(inicio + 0.6);
        });
    }
};

function desbloquearAudioGame() {
    // Inicializa el contexto de audio
    AudioGame.init();
    audioDesbloqueado = true;
    
    // Si el navegador lo dejó en pausa/suspendido por seguridad, lo despierta por la fuerza
    if (AudioGame.ctx && AudioGame.ctx.state === 'suspended') {
        AudioGame.ctx.resume();
    }
    
    // Oculta la pantalla de bloqueo para mostrar el tablero de juego
    document.getElementById('pantalla-inicio').style.display = 'none';
    reproducirInicioSiPendiente();
    if (sonidoVamosPendiente) reproducirVamosAJugar();
}

const socket = io();
let audioDesbloqueado = false;
let inicioPendiente = false;
let sonidoVamosPendiente = false;
let rondaActual = null;
let bloqueoPantalla = null;
let solicitudBloqueoPantalla = null;

function reproducirInicioSiPendiente() {
    if (!audioDesbloqueado || !inicioPendiente) return;

    inicioPendiente = false;
    AudioGame.playInicio();
}

function reproducirVamosAJugar() {
    if (!audioDesbloqueado) {
        sonidoVamosPendiente = true;
        return;
    }

    sonidoVamosPendiente = false;
    AudioGame.playVamosAJugar();
}

function mantenerPantallaActiva() {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || bloqueoPantalla || solicitudBloqueoPantalla) {
        return;
    }

    solicitudBloqueoPantalla = navigator.wakeLock.request('screen')
        .then(bloqueo => {
            bloqueoPantalla = bloqueo;
            bloqueo.addEventListener('release', () => {
                if (bloqueoPantalla === bloqueo) bloqueoPantalla = null;
            });
        })
        .catch(error => {
            console.warn('No se pudo mantener la pantalla activa:', error);
        })
        .finally(() => {
            solicitudBloqueoPantalla = null;
        });
}

document.addEventListener('visibilitychange', mantenerPantallaActiva);
mantenerPantallaActiva();

// 🚀 CORRECCIÓN: Declaramos la variable marco para controlar las luces exteriores
const marco = document.getElementById('marcoPrincipal'); 
let intervaloCuentaNuevaPartida = null;

function aplicarColoresEquipos(colores) {
    const colorEquipo1 = colores?.equipo1 || '#00ffcc';
    const colorEquipo2 = colores?.equipo2 || '#ff00ff';
    const raiz = document.documentElement;

    raiz.style.setProperty('--color-equipo-1', colorEquipo1);
    raiz.style.setProperty('--color-equipo-2', colorEquipo2);

    const marcadorEquipo1 = document.getElementById('eq1');
    const marcadorEquipo2 = document.getElementById('eq2');
    if (marcadorEquipo1) marcadorEquipo1.style.setProperty('--color-activo', colorEquipo1);
    if (marcadorEquipo2) marcadorEquipo2.style.setProperty('--color-activo', colorEquipo2);
}

socket.on('colores-equipos-actualizados', aplicarColoresEquipos);

function crearImagenAvatar(avatar, textoAlternativo = '') {
    if (!avatar) return null;
    const imagen = document.createElement('img');
    imagen.src = `/images/avatars/${encodeURIComponent(avatar)}`;
    imagen.alt = textoAlternativo;
    return imagen;
}

function aplicarImagenAvatar(contenedor, avatar, textoAlternativo = '') {
    contenedor.replaceChildren();
    const imagen = crearImagenAvatar(avatar, textoAlternativo);
    if (imagen) contenedor.appendChild(imagen);
}

function mostrarIdentidadesGanadoras(contenedor, equipos) {
    if (!contenedor) return;
    contenedor.replaceChildren();
    equipos.forEach((datos, indice) => {
        if (indice > 0) contenedor.appendChild(document.createTextNode(' y '));
        const imagen = crearImagenAvatar(datos.avatar, `Avatar de ${datos.nombre}`);
        if (imagen) contenedor.appendChild(imagen);
        contenedor.appendChild(document.createTextNode(datos.nombre));
    });
}

function aplicarConfiguracionEquipos(configuracion) {
    for (let equipo = 1; equipo <= 2; equipo++) {
        const datos = configuracion?.[`equipo${equipo}`];
        const nombre = document.getElementById(`nombreEquipo${equipo}`);
        const avatar = document.getElementById(`avatarEquipo${equipo}`);
        const nombreEquipo = datos?.nombre || `Equipo ${equipo}`;
        if (nombre) nombre.innerText = nombreEquipo;
        if (avatar) aplicarImagenAvatar(avatar, datos?.avatar, `Avatar de ${nombreEquipo}`);
    }
}

function actualizarIndicadorPuntosDobles(multiplicador) {
    const indicador = document.getElementById('indicadorPuntosDobles');
    if (indicador) indicador.classList.toggle('visible', Number(multiplicador) === 2);
}

function ajustarTextoRespuesta(elemento) {
    const contenedor = elemento.parentElement;
    const fila = elemento.closest('.fila-respuesta');
    if (!contenedor || !fila || !elemento.innerText) return;

    elemento.style.fontSize = '';
    const tamañoBase = Number.parseFloat(getComputedStyle(fila).fontSize);
    const anchoDisponible = contenedor.clientWidth;
    const altoDisponible = Math.max(0, contenedor.clientHeight - 12);
    if (anchoDisponible <= 0 || altoDisponible <= 0) return;

    let tamañoAjustado = tamañoBase;
    elemento.style.fontSize = `${tamañoAjustado}px`;
    while ((elemento.scrollWidth > anchoDisponible || elemento.scrollHeight > altoDisponible) && tamañoAjustado > 8) {
        tamañoAjustado--;
        elemento.style.fontSize = `${tamañoAjustado}px`;
    }

    const rangoTexto = document.createRange();
    rangoTexto.selectNodeContents(elemento);
    elemento.classList.toggle('una-linea', rangoTexto.getClientRects().length === 1);
}

function ajustarTodasLasRespuestas() {
    document.querySelectorAll('.respuesta-texto-real').forEach(ajustarTextoRespuesta);
}

window.addEventListener('resize', () => requestAnimationFrame(ajustarTodasLasRespuestas));

socket.on('equipos-actualizados', info => aplicarConfiguracionEquipos(info.configuracionEquipos));
socket.on('estado-puntos-dobles', datos => actualizarIndicadorPuntosDobles(datos.multiplicador));

socket.on('partida-iniciada', () => {
    inicioPendiente = true;
    reproducirInicioSiPendiente();
});

socket.on('tablero-reproducir-vamos-a-jugar', reproducirVamosAJugar);

// 🚀 CORRECCIÓN: IDs unificadas a 'eq1' y 'eq2' para evitar errores 'null'
socket.on('actualizar-marcador', (puntos) => {
    if(document.getElementById('eq1')) document.getElementById('eq1').innerText = String(puntos.equipo1).padStart(4, '0');
    if(document.getElementById('eq2')) document.getElementById('eq2').innerText = String(puntos.equipo2).padStart(4, '0');
});

socket.on('buzzer-activado', (datos) => {
    AudioGame.playBuzzer();
    if(marco) marco.classList.remove('turno-equipo1', 'turno-equipo2');
    if(document.getElementById('eq1')) document.getElementById('eq1').classList.remove('activo');
    if(document.getElementById('eq2')) document.getElementById('eq2').classList.remove('activo');
    
    // 🚀 CORRECCIÓN: Ajustado a 'eq1' y 'eq2'
    if (datos.equipo === 'Equipo 1') {
        if(document.getElementById('eq1')) document.getElementById('eq1').classList.add('activo');
        if(marco) marco.classList.add('turno-equipo1');
    } 
    if (datos.equipo === 'Equipo 2') {
        if(document.getElementById('eq2')) document.getElementById('eq2').classList.add('activo');
        if(marco) marco.classList.add('turno-equipo2');
    }

    const ptsRondaElemento = document.getElementById('puntosRonda');
    if (ptsRondaElemento) {
        ptsRondaElemento.classList.remove('color-eq1', 'color-eq2');
    }

    // 🚀 ACTIVACIÓN: Encendemos única y exclusivamente los colores del equipo que toma el control
    if (datos.equipo === 'Equipo 1') {
        if (document.getElementById('eq1')) document.getElementById('eq1').classList.add('activo');
        if (marco) marco.classList.add('turno-equipo1'); // Enciende luces Cyan
        if (ptsRondaElemento) ptsRondaElemento.classList.add('color-eq1');
    } 
    if (datos.equipo === 'Equipo 2') {
        if (document.getElementById('eq2')) document.getElementById('eq2').classList.add('activo');
        if (marco) marco.classList.add('turno-equipo2'); // Enciende luces Magenta
        if (ptsRondaElemento) ptsRondaElemento.classList.add('color-eq2');
    }
});

socket.on('boton-liberado', (datos) => {
    if(document.getElementById('eq1')) document.getElementById('eq1').classList.remove('activo');
    if(document.getElementById('eq2')) document.getElementById('eq2').classList.remove('activo');
    if(marco) marco.classList.remove('turno-equipo1', 'turno-equipo2');
});

socket.on('tablero-revelar', (datos) => {
    AudioGame.playCorrecto();

    const textoReal = document.getElementById(`texto${datos.id}`);
    const cajaPuntos = document.getElementById(`pts${datos.id}`);
    const guiones = document.getElementById(`guiones${datos.id}`);
    
    console.log(`Revelando respuesta ${datos.id}: "${datos.texto}" con ${datos.puntos} puntos.`);
    
    if(textoReal) {
        textoReal.innerText = datos.texto.toUpperCase();
        ajustarTextoRespuesta(textoReal);
    }
    if(cajaPuntos) cajaPuntos.innerText = datos.puntos;
    if(guiones) guiones.style.visibility = 'hidden';
    
    if(textoReal) textoReal.classList.add('revelada');
    if(cajaPuntos) cajaPuntos.classList.add('mostrada');
    
    const ptsRondaElemento = document.getElementById('puntosRonda');
    if (ptsRondaElemento) ptsRondaElemento.innerText = datos.puntosRonda;
});

socket.on('tablero-strike', (datos) => {
    AudioGame.playError();
    const capa = document.getElementById('pantallaStrike');
    
    document.getElementById('x1').style.display = 'none';
    document.getElementById('x2').style.display = 'none';
    document.getElementById('x3').style.display = 'none';

    for (let i = 1; i <= datos.cantidad; i++) {
        const xElemento = document.getElementById(`x${i}`);
        if(xElemento) xElemento.style.display = 'block';
    }

    if(capa) capa.classList.add('visible');

    setTimeout(() => {
        if(capa) capa.classList.remove('visible');
    }, 2000);
});

socket.on('tablero-respuesta-repetida', () => {
    AudioGame.playRespuestaRepetida();
});

socket.on('tablero-transferir-y-limpiar', () => {
    const ptsRondaElemento = document.getElementById('puntosRonda');
    if(ptsRondaElemento) ptsRondaElemento.innerText = "0";

    for (let i = 1; i <= 5; i++) {
        const textoReal = document.getElementById(`texto${i}`);
        const cajaPuntos = document.getElementById(`pts${i}`);
        const guiones = document.getElementById(`guiones${i}`);

        if (textoReal) {
            textoReal.innerText = "";
            textoReal.classList.remove('revelada');
        }
        if (cajaPuntos) {
            cajaPuntos.innerText = "--";
            cajaPuntos.classList.remove('mostrada');
        }
        if (guiones) {
            guiones.style.visibility = 'visible';
        }
    }
});

// 🚀 CORRECCIÓN: Combinamos las dos funciones duplicadas en un solo evento limpio
socket.on('cargar-pregunta-actual', (info) => {
    if (rondaActual !== null && info.ronda !== rondaActual && info.equiposListos) {
        reproducirVamosAJugar();
    }
    rondaActual = info.ronda;

    // Si la pantalla de ganador estaba visible, un nuevo estado de juego significa que hubo un reinicio
    if (intervaloCuentaNuevaPartida) { clearInterval(intervaloCuentaNuevaPartida); intervaloCuentaNuevaPartida = null; }
    const capaGanadorPrevia = document.getElementById('pantallaGanador');
    if (capaGanadorPrevia) capaGanadorPrevia.classList.remove('visible');

    aplicarColoresEquipos(info.coloresEquipos);
    aplicarConfiguracionEquipos(info.configuracionEquipos);
    actualizarIndicadorPuntosDobles(info.estado?.multiplicadorPuntos);
    
    // 1. El marcador de arriba baja a cero al cambiar de trivia o reiniciar
    const ptsRondaElemento = document.getElementById('puntosRonda');
    if(ptsRondaElemento) ptsRondaElemento.innerText = info.puntosRonda;

    // 2. Cambiar etiqueta del round abajo
    const numRondaElemento = document.getElementById('numRonda');
    if(numRondaElemento) numRondaElemento.innerText = info.ronda.toUpperCase();
    
    // 3. Ocultar o mostrar las filas e inicializar estados
    for (let i = 1; i <= 5; i++) {
        const filaHtml = document.getElementById(`r${i}`);
        const textoReal = document.getElementById(`texto${i}`);
        const cajaPuntos = document.getElementById(`pts${i}`);
        const guiones = document.getElementById(`guiones${i}`);
        
        if(textoReal) { 
            textoReal.innerText = ""; 
            textoReal.classList.remove('revelada'); 
        }
        if(cajaPuntos) { 
            cajaPuntos.innerText = "--"; 
            cajaPuntos.classList.remove('mostrada'); 
        }
        if(guiones) guiones.style.visibility = 'visible';

        if (info.datos.respuestas[i - 1]) {
            if(filaHtml) filaHtml.style.display = 'grid';
        } else {
            if(filaHtml) filaHtml.style.display = 'none'; 
        }
    }

    for (const respuesta of info.respuestasReveladas || []) {
        const textoReal = document.getElementById(`texto${respuesta.id}`);
        const cajaPuntos = document.getElementById(`pts${respuesta.id}`);
        const guiones = document.getElementById(`guiones${respuesta.id}`);

        if (textoReal) {
            textoReal.innerText = respuesta.texto.toUpperCase();
            ajustarTextoRespuesta(textoReal);
            textoReal.classList.add('revelada');
        }
        if (cajaPuntos) {
            cajaPuntos.innerText = respuesta.puntos;
            cajaPuntos.classList.add('mostrada');
        }
        if (guiones) guiones.style.visibility = 'hidden';
    }

    const turno = info.estado?.turno;
    if (turno === 1 || turno === 2) {
        if (marco) marco.classList.add(turno === 1 ? 'turno-equipo1' : 'turno-equipo2');
        const marcadorEquipo = document.getElementById(turno === 1 ? 'eq1' : 'eq2');
        if (marcadorEquipo) marcadorEquipo.classList.add('activo');
        if (ptsRondaElemento) ptsRondaElemento.classList.add(turno === 1 ? 'color-eq1' : 'color-eq2');
    }
});

function lanzarConfeti() {
    const contenedor = document.getElementById('confetiContenedor');
    if (!contenedor) return;

    contenedor.innerHTML = '';
    const colores = ['#ffd700', '#00ffcc', '#ff00ff', '#ff6b35', '#4caf50', '#3f8cff'];

    for (let i = 0; i < 80; i++) {
        const pieza = document.createElement('div');
        pieza.className = 'confeti-pieza';
        pieza.style.left = `${Math.random() * 100}vw`;
        pieza.style.background = colores[Math.floor(Math.random() * colores.length)];
        pieza.style.animationDuration = `${2 + Math.random() * 2}s`;
        pieza.style.animationDelay = `${Math.random() * 1.5}s`;
        contenedor.appendChild(pieza);
    }
}

socket.on('partida-finalizada', (datos) => {
    AudioGame.playVictoria();

    let equipoGanador = null;
    let colorGanador = '#ffd700';
    if (datos.ganador === 1) {
        equipoGanador = datos.equipo1;
        colorGanador = 'var(--color-equipo-1)';
    } else if (datos.ganador === 2) {
        equipoGanador = datos.equipo2;
        colorGanador = 'var(--color-equipo-2)';
    }

    const tituloGanador = document.getElementById('tituloGanador');
    const nombreEquipoGanador = document.getElementById('nombreEquipoGanador');
    const puntosEquipoGanador = document.getElementById('puntosEquipoGanador');
    const nombreElemento = document.getElementById('nombreEquipoGanador');

    if (equipoGanador) {
        if (tituloGanador) tituloGanador.innerText = '¡GANADOR!';
        mostrarIdentidadesGanadoras(nombreEquipoGanador, [equipoGanador]);
        if (puntosEquipoGanador) puntosEquipoGanador.innerText = `${equipoGanador.puntos} puntos`;
        if (nombreElemento) nombreElemento.style.textShadow = `0 0 3vw ${colorGanador}`;
    } else {
        if (tituloGanador) tituloGanador.innerText = '¡EMPATE!';
        mostrarIdentidadesGanadoras(nombreEquipoGanador, [datos.equipo1, datos.equipo2]);
        if (puntosEquipoGanador) puntosEquipoGanador.innerText = `${datos.equipo1.puntos} puntos`;
    }

    lanzarConfeti();

    const capaGanador = document.getElementById('pantallaGanador');
    if (capaGanador) capaGanador.classList.add('visible');

    const cuentaElemento = document.getElementById('cuentaNuevaPartida');
    let segundosRestantes = datos.segundosParaReinicio || 20;
    if (cuentaElemento) cuentaElemento.innerText = `Nueva partida en ${segundosRestantes}s...`;

    if (intervaloCuentaNuevaPartida) clearInterval(intervaloCuentaNuevaPartida);
    intervaloCuentaNuevaPartida = setInterval(() => {
        segundosRestantes--;
        if (segundosRestantes <= 0) {
            clearInterval(intervaloCuentaNuevaPartida);
            intervaloCuentaNuevaPartida = null;
            return;
        }
        if (cuentaElemento) cuentaElemento.innerText = `Nueva partida en ${segundosRestantes}s...`;
    }, 1000);
});
