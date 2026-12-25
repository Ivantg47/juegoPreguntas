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
        const audio = new Audio('/sound/inicio.mp3');
        audio.preload = 'auto';
        return audio;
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

    // 🕹️ 3. Sonido del Pulsador / Buzzer
    playBuzzer(equipo) {
        this.init();
        const ahora = this.ctx.currentTime;
        const notas = equipo === 1 ? [440, 554] : [660, 523];

        notas.forEach((frecuencia, indice) => {
            const inicio = ahora + indice * 0.17;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'square';
            osc.frequency.setValueAtTime(frecuencia, inicio);
            gain.gain.setValueAtTime(0.001, inicio);
            gain.gain.linearRampToValueAtTime(0.22, inicio + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.01, inicio + 0.14);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(inicio);
            osc.stop(inicio + 0.14);
        });
    },

    playPuntosAsignados() {
        this.init();
        const ahora = this.ctx.currentTime;

        [392, 523, 659].forEach((frecuencia, indice) => {
            const inicio = ahora + indice * 0.11;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(frecuencia, inicio);
            gain.gain.setValueAtTime(0.001, inicio);
            gain.gain.linearRampToValueAtTime(0.25, inicio + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.01, inicio + 0.18);

            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(inicio);
            osc.stop(inicio + 0.18);
        });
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
        this.playMp3('victoria', () => this.playVictoriaGenerada());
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
    if (window.AudioContext || window.webkitAudioContext) AudioGame.init();
    intentarReproducirIntroduccion();
}

const socket = io();
let audioDesbloqueado = false;
let inicioPendiente = null;
let finInicioMostrado = null;
let audioInicioActivo = null;
let equiposListosTablero = false;
let configuracionPartidaConfirmada = false;
let configuracionEquiposTablero = {};
let introduccionBloqueadaTablero = false;
let estadoAudioTablero = 'pendiente';
let sonidoVamosPendiente = false;
let rondaActual = null;
let bloqueoPantalla = null;
let solicitudBloqueoPantalla = null;
let temporizadorResultadoFinal = null;
let resultadoFinalPendiente = null;
let finDeJuegoHasta = 0;
const DURACION_MENSAJE_FIN_JUEGO_MS = 1000;
const DURACION_AUDIO_VICTORIA_MS = 5000;

function actualizarPantallaEspera() {
    const espera = document.getElementById('pantallaEspera');
    espera.classList.toggle('visible', !configuracionPartidaConfirmada || !equiposListosTablero || introduccionBloqueadaTablero);
    document.getElementById('tituloEspera').textContent = equiposListosTablero && configuracionPartidaConfirmada ? '¡TODO LISTO PARA JUGAR!' : 'PREPARANDO EL JUEGO';
    for (let equipo = 1; equipo <= 2; equipo++) {
        const listo = Boolean(configuracionEquiposTablero[`equipo${equipo}`]?.listo);
        const indicador = document.getElementById(`esperaEquipo${equipo}`);
        indicador.textContent = `Equipo ${equipo}: ${listo ? 'listo' : 'pendiente'}`;
        indicador.classList.toggle('listo', listo);
    }

    let mensaje = 'Equipos listos';
    if (!configuracionPartidaConfirmada) mensaje = 'Esperando la configuración del conductor';
    else if (!equiposListosTablero) mensaje = 'Esperando a ambos equipos';
    else if (estadoAudioTablero === 'bloqueado') mensaje = 'Presiona OK para iniciar';
    else if (estadoAudioTablero === 'error') mensaje = 'No se pudo reproducir inicio.mp3';
    document.getElementById('mensajeEspera').textContent = mensaje;
    const botonAudio = document.getElementById('btn-iniciar-audio');
    botonAudio.hidden = !configuracionPartidaConfirmada || !equiposListosTablero
        || (estadoAudioTablero !== 'bloqueado' && estadoAudioTablero !== 'error');
    botonAudio.textContent = estadoAudioTablero === 'error' ? 'REINTENTAR INICIO' : 'INICIAR JUEGO';
}

function actualizarDatosIntroduccion(configuracionEquipos, coloresEquipos) {
    for (let equipo = 1; equipo <= 2; equipo++) {
        const clave = `equipo${equipo}`;
        const datos = configuracionEquipos?.[clave];
        const tarjeta = document.getElementById(`intro-equipo-${equipo}`);
        const avatar = document.getElementById(`intro-avatar-${equipo}`);
        tarjeta.style.setProperty('--intro-color', coloresEquipos?.[clave] || (equipo === 1 ? '#00ffcc' : '#ff00ff'));
        document.getElementById(`intro-nombre-${equipo}`).textContent = datos?.nombre || `Equipo ${equipo}`;
        avatar.hidden = !datos?.avatar;
        if (datos?.avatar) {
            avatar.src = `/images/avatars/${encodeURIComponent(datos.avatar)}`;
            avatar.alt = `Avatar de ${datos.nombre || `Equipo ${equipo}`}`;
        } else {
            avatar.removeAttribute('src');
            avatar.alt = '';
        }
    }
}

function ocultarIntroduccion() {
    inicioPendiente = null;
    finInicioMostrado = null;
    introduccionBloqueadaTablero = false;
    document.getElementById('pantallaIntro').classList.remove('visible');
    if (audioInicioActivo) {
        audioInicioActivo.pause();
        audioInicioActivo = null;
    }
    actualizarPantallaEspera();
}

function mostrarIntroduccion(datos) {
    if (!audioDesbloqueado || datos.finInicio <= Date.now() || finInicioMostrado === datos.finInicio) return;

    finInicioMostrado = datos.finInicio;
    const transcurrido = Math.max(0, datos.duracionMs - (datos.finInicio - Date.now()));
    const capa = document.getElementById('pantallaIntro');
    capa.style.setProperty('--duracion-intro', `${datos.duracionMs}ms`);
    capa.style.setProperty('--desfase-intro', `${-transcurrido}ms`);
    capa.classList.add('visible');
}

function intentarReproducirIntroduccion() {
    if (!configuracionPartidaConfirmada || !equiposListosTablero || !introduccionBloqueadaTablero || audioInicioActivo) return;
    if (inicioPendiente && inicioPendiente.finInicio <= Date.now()) return;

    estadoAudioTablero = 'probando';
    actualizarPantallaEspera();
    const audio = AudioGame.playInicio();
    audioInicioActivo = audio;
    if (inicioPendiente) {
        const transcurrido = Math.max(0, inicioPendiente.duracionMs - (inicioPendiente.finInicio - Date.now()));
        audio.addEventListener('loadedmetadata', () => {
            if (audioInicioActivo === audio && transcurrido / 1000 < audio.duration) audio.currentTime = transcurrido / 1000;
        }, { once: true });
    }

    const fallar = error => {
        if (audioInicioActivo !== audio) return;
        audio.pause();
        audioInicioActivo = null;
        estadoAudioTablero = error?.name === 'NotAllowedError' ? 'bloqueado' : 'error';
        actualizarPantallaEspera();
        document.getElementById('btn-iniciar-audio').focus();
        if (estadoAudioTablero === 'error') console.error('No se pudo reproducir inicio.mp3:', error);
    };
    audio.addEventListener('error', () => fallar(audio.error), { once: true });
    audio.addEventListener('playing', () => {
        if (audioInicioActivo !== audio) return;
        audioDesbloqueado = true;
        estadoAudioTablero = 'activo';
        actualizarPantallaEspera();
        if (inicioPendiente) mostrarIntroduccion(inicioPendiente);
        else socket.emit('intro-audio-iniciado');
        if (sonidoVamosPendiente) reproducirVamosAJugar();
    }, { once: true });

    try {
        const reproduccion = audio.play();
        if (reproduccion && typeof reproduccion.catch === 'function') reproduccion.catch(fallar);
    } catch (error) {
        fallar(error);
    }
}

socket.on('connect', () => {
    socket.emit('tablero-listo');
});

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
let temporizadorCuentaNuevaPartida = null;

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

function crearTarjetaResultado(datos, equipo, ganador) {
    const tarjeta = document.createElement('div');
    tarjeta.className = 'final-equipo';
    tarjeta.style.setProperty('--acento-equipo', `var(--color-equipo-${equipo})`);
    tarjeta.classList.toggle('campeon', equipo === ganador);
    const etiqueta = document.createElement('span');
    etiqueta.className = 'final-etiqueta';
    etiqueta.textContent = equipo === ganador ? `Equipo ${equipo} · Ganador` : `Equipo ${equipo}`;
    tarjeta.append(etiqueta);
    const avatar = crearImagenAvatar(datos.avatar);
    if (avatar) tarjeta.append(avatar);
    const nombre = document.createElement('strong');
    nombre.textContent = datos.nombre;
    const puntos = document.createElement('span');
    puntos.className = 'final-puntos';
    puntos.textContent = `${datos.puntos} ${datos.puntos === 1 ? 'punto' : 'puntos'}`;
    tarjeta.append(nombre, puntos);
    return tarjeta;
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

function actualizarIndicadorPuntosDobles(multiplicador, anunciar = true) {
    const indicador = document.getElementById('indicadorPuntosDobles');
    const anuncio = document.getElementById('anuncioPuntosDobles');
    const activo = Number(multiplicador) === 2;
    if (!activo) {
        indicador.classList.remove('visible');
        anuncio.classList.remove('visible');
    } else if (!indicador.classList.contains('visible') && !anuncio.classList.contains('visible')) {
        if (anunciar && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            anuncio.classList.add('visible');
        } else {
            indicador.classList.add('visible');
        }
    }
}

document.getElementById('anuncioPuntosDobles').addEventListener('animationend', evento => {
    if (evento.target !== evento.currentTarget || evento.animationName !== 'anunciarPuntosDobles') return;
    evento.currentTarget.classList.remove('visible');
    document.getElementById('indicadorPuntosDobles').classList.add('visible');
});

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

socket.on('equipos-actualizados', info => {
    configuracionPartidaConfirmada = Boolean(info.configuracionConfirmada);
    aplicarConfiguracionEquipos(info.configuracionEquipos);
    configuracionEquiposTablero = info.configuracionEquipos;
    actualizarDatosIntroduccion(info.configuracionEquipos, info.coloresEquipos);
    equiposListosTablero = Boolean(info.equiposListos);
    introduccionBloqueadaTablero = Boolean(info.introduccionBloqueada);
    actualizarPantallaEspera();
});
socket.on('estado-puntos-dobles', datos => actualizarIndicadorPuntosDobles(datos.multiplicador));

socket.on('preparar-introduccion', () => {
    introduccionBloqueadaTablero = true;
    actualizarPantallaEspera();
    intentarReproducirIntroduccion();
});

socket.on('partida-iniciada', datos => {
    inicioPendiente = datos;
    introduccionBloqueadaTablero = true;
    actualizarPantallaEspera();
    if (audioInicioActivo && !audioInicioActivo.paused) mostrarIntroduccion(datos);
    else intentarReproducirIntroduccion();
});

socket.on('introduccion-finalizada', ocultarIntroduccion);

socket.on('tablero-reproducir-vamos-a-jugar', reproducirVamosAJugar);

// 🚀 CORRECCIÓN: IDs unificadas a 'eq1' y 'eq2' para evitar errores 'null'
socket.on('actualizar-marcador', (puntos) => {
    if(document.getElementById('eq1')) document.getElementById('eq1').innerText = String(puntos.equipo1).padStart(4, '0');
    if(document.getElementById('eq2')) document.getElementById('eq2').innerText = String(puntos.equipo2).padStart(4, '0');
});

socket.on('tablero-puntos-asignados', () => AudioGame.playPuntosAsignados());

socket.on('buzzer-activado', (datos) => {
    if (datos.pulsacion && (datos.equipo === 'Equipo 1' || datos.equipo === 'Equipo 2')) {
        AudioGame.playBuzzer(datos.equipo === 'Equipo 1' ? 1 : 2);
    }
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
    configuracionPartidaConfirmada = Boolean(info.configuracionPartida.confirmada);
    const configuracion = info.configuracionPartida;
    const tema = configuracion.modo === 'mezcla' ? 'Mezclar todas las categorías' : configuracion.categoria;
    const iconosCategoria = {
        '100 mexicanos dijeron': '🎙️',
        'Sabores de México': '🌮',
        'Deportes y juegos': '⚽',
        'Viajes y paseos': '🧳',
        'Cine y entretenimiento': '🎬',
        'Hogar y vida diaria': '🏠',
        'Naturaleza y animales': '🌿'
    };
    document.getElementById('intro-categoria-icono').textContent = configuracion.confirmada
        ? configuracion.modo === 'mezcla' ? '🎲' : iconosCategoria[tema] || '🎉'
        : '';
    document.getElementById('intro-categoria').textContent = configuracion.confirmada ? tema : '';
    document.getElementById('intro-rondas').textContent = configuracion.confirmada
        ? `PARTIDA DE ${configuracion.totalPreguntas} ${configuracion.totalPreguntas === 1 ? 'RONDA' : 'RONDAS'}` : '';
    configuracionEquiposTablero = info.configuracionEquipos;
    actualizarDatosIntroduccion(info.configuracionEquipos, info.coloresEquipos);
    equiposListosTablero = Boolean(info.equiposListos);
    introduccionBloqueadaTablero = Boolean(info.estado?.introduccionBloqueada);
    if (!configuracionPartidaConfirmada || !introduccionBloqueadaTablero) {
        ocultarIntroduccion();
        if (!configuracionPartidaConfirmada || !equiposListosTablero) estadoAudioTablero = 'pendiente';
    }
    actualizarPantallaEspera();
    if (rondaActual !== null && info.ronda !== rondaActual && info.equiposListos && configuracionPartidaConfirmada) {
        reproducirVamosAJugar();
    }
    if (info.ronda !== rondaActual) actualizarIndicadorPuntosDobles(1);
    rondaActual = info.ronda;

    // Si la pantalla de ganador estaba visible, un nuevo estado de juego significa que hubo un reinicio
    if (intervaloCuentaNuevaPartida) { clearInterval(intervaloCuentaNuevaPartida); intervaloCuentaNuevaPartida = null; }
    if (temporizadorCuentaNuevaPartida) { clearTimeout(temporizadorCuentaNuevaPartida); temporizadorCuentaNuevaPartida = null; }
    if (temporizadorResultadoFinal) { clearTimeout(temporizadorResultadoFinal); temporizadorResultadoFinal = null; }
    resultadoFinalPendiente = null;
    finDeJuegoHasta = 0;
    document.getElementById('pantallaFinJuego').hidden = true;
    document.getElementById('pantallaGanador').hidden = true;
    document.getElementById('confetiContenedor').replaceChildren();

    aplicarColoresEquipos(info.coloresEquipos);
    aplicarConfiguracionEquipos(info.configuracionEquipos);
    actualizarIndicadorPuntosDobles(info.estado?.multiplicadorPuntos, !info.respuestasReveladas?.length);
    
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

    contenedor.replaceChildren();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colores = ['#ffd700', '#ffffff', 'var(--color-equipo-1)', 'var(--color-equipo-2)'];

    for (let i = 0; i < 36; i++) {
        const pieza = document.createElement('div');
        pieza.className = 'confeti-pieza';
        pieza.style.left = `${Math.random() * 100}vw`;
        pieza.style.background = colores[Math.floor(Math.random() * colores.length)];
        pieza.style.animationDuration = `${2 + Math.random() * 2}s`;
        pieza.style.animationDelay = `${Math.random() * 1.5}s`;
        contenedor.appendChild(pieza);
    }
}

socket.on('fin-de-juego', () => {
    if (intervaloCuentaNuevaPartida) {
        clearInterval(intervaloCuentaNuevaPartida);
        intervaloCuentaNuevaPartida = null;
    }
    if (temporizadorCuentaNuevaPartida) {
        clearTimeout(temporizadorCuentaNuevaPartida);
        temporizadorCuentaNuevaPartida = null;
    }
    if (temporizadorResultadoFinal) {
        clearTimeout(temporizadorResultadoFinal);
        temporizadorResultadoFinal = null;
    }
    resultadoFinalPendiente = null;
    finDeJuegoHasta = Date.now() + DURACION_MENSAJE_FIN_JUEGO_MS;
    document.getElementById('pantallaGanador').hidden = true;
    document.getElementById('pantallaFinJuego').hidden = false;
});

function mostrarResultadoFinal(datos) {
    AudioGame.playVictoria();

    const capaGanador = document.getElementById('pantallaGanador');
    const puntosEquipo1 = Number(datos.equipo1.puntos);
    const puntosEquipo2 = Number(datos.equipo2.puntos);
    const empate = puntosEquipo1 === puntosEquipo2;
    const ganador = empate ? 0 : puntosEquipo1 > puntosEquipo2 ? 1 : 2;
    capaGanador.style.setProperty('--acento-final', empate ? '#ffd700' : `var(--color-equipo-${ganador})`);
    document.getElementById('emblemaFinal').textContent = empate ? '🤝' : '🏆';
    document.getElementById('tituloGanador').textContent = empate ? '¡Empate!' : `¡Victoria de ${datos[`equipo${ganador}`].nombre}!`;
    const tarjetasResultado = empate
        ? [
            crearTarjetaResultado(datos.equipo1, 1, ganador),
            crearTarjetaResultado(datos.equipo2, 2, ganador)
        ]
        : [crearTarjetaResultado(datos[`equipo${ganador}`], ganador, ganador)];
    const marcadorFinal = document.getElementById('marcadorFinal');
    marcadorFinal.classList.toggle('empate', empate);
    marcadorFinal.replaceChildren(...tarjetasResultado);
    capaGanador.hidden = false;
    lanzarConfeti();

    const cuentaElemento = document.getElementById('cuentaNuevaPartida');
    if (intervaloCuentaNuevaPartida) clearInterval(intervaloCuentaNuevaPartida);
    if (temporizadorCuentaNuevaPartida) clearTimeout(temporizadorCuentaNuevaPartida);
    if (cuentaElemento) cuentaElemento.innerText = 'Preparando nueva partida...';

    temporizadorCuentaNuevaPartida = setTimeout(() => {
        temporizadorCuentaNuevaPartida = null;
        let segundosRestantes = datos.segundosParaReinicio || 20;
        if (cuentaElemento) cuentaElemento.innerText = `Nueva partida en ${segundosRestantes}s...`;
        intervaloCuentaNuevaPartida = setInterval(() => {
            segundosRestantes--;
            if (segundosRestantes <= 0) {
                clearInterval(intervaloCuentaNuevaPartida);
                intervaloCuentaNuevaPartida = null;
                return;
            }
            if (cuentaElemento) cuentaElemento.innerText = `Nueva partida en ${segundosRestantes}s...`;
        }, 1000);
    }, datos.demoraCuentaRegresivaMs ?? DURACION_AUDIO_VICTORIA_MS);
}

socket.on('partida-finalizada', (datos) => {
    const esperaRestante = Math.max(0, finDeJuegoHasta - Date.now());
    if (esperaRestante > 0) {
        resultadoFinalPendiente = datos;
        temporizadorResultadoFinal = setTimeout(() => {
            temporizadorResultadoFinal = null;
            finDeJuegoHasta = 0;
            const resultado = resultadoFinalPendiente;
            resultadoFinalPendiente = null;
            document.getElementById('pantallaFinJuego').hidden = true;
            mostrarResultadoFinal(resultado);
        }, esperaRestante);
        return;
    }

    finDeJuegoHasta = 0;
    document.getElementById('pantallaFinJuego').hidden = true;
    mostrarResultadoFinal(datos);
});
