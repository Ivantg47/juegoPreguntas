const socket = io();

let intervaloCronometro = null;
let temporizadorInvisible = null;
let tiempoRestante = 15; 
let relojPausado = true; 
let strikeActualDeLaRonda = 1;
let preguntaActivaGlobal = null;

// Variables de control de estado para el blindaje
let totalRespuestasDeLaTrivia = 0;
let respuestasDescubiertasActuales = 0;
let equipoQueTieneElTurno = null; // 1 o 2
let banderaRoboActivo = false;
let caraACaraReiniciado = false;
let caraACaraActiva = false;
let procesandoStrikeCaraACara = false;
let roboFallidoActivo = false;
let roboExitosoActivo = false;
let equipoBeneficiarioRoboFallido = null;
let multiplicadorPuntosActual = 1;
let rondaDobleAutomatica = false;
let intervaloCuentaRegresivaNuevaPartida = null;
let configuracionJuego = null;
let equiposPreparados = false;
let presentacionBloqueada = true;
let juegoFinalizado = false;
const formularioPartida = document.getElementById('configuracion-partida');
const selectorCategoria = document.getElementById('categoria-partida');
const selectorCantidad = document.getElementById('total-preguntas-partida');
const vistaControles = document.getElementById('vista-controles');
const botonConfirmarPartida = document.getElementById('btn-confirmar-partida');
const estadoConfiguracionPartida = document.getElementById('estado-configuracion-partida');

function cargarCantidades(cantidadPreferida) {
    const categoria = configuracionJuego.categorias[selectorCategoria.selectedIndex];
    selectorCantidad.replaceChildren();
    for (let cantidad = 1; cantidad <= categoria.totalPreguntas; cantidad++) {
        selectorCantidad.add(new Option(String(cantidad), String(cantidad)));
    }
    selectorCantidad.value = String(Math.min(cantidadPreferida, categoria.totalPreguntas));
}

function actualizarConfiguracionPartida(configuracion) {
    configuracionJuego = configuracion;
    formularioPartida.hidden = configuracion.confirmada;
    vistaControles.hidden = !configuracion.confirmada;
    selectorCategoria.replaceChildren();
    for (const categoria of configuracion.categorias) {
        const opcion = document.createElement('option');
        opcion.value = categoria.nombre;
        opcion.textContent = categoria.nombre;
        selectorCategoria.appendChild(opcion);
    }
    selectorCategoria.selectedIndex = configuracion.categorias.findIndex(c =>
        c.modo === configuracion.modo && (c.modo !== 'fija' || c.nombre === configuracion.categoria));
    cargarCantidades(configuracion.totalPreguntas);
    selectorCategoria.disabled = configuracion.confirmada;
    selectorCantidad.disabled = configuracion.confirmada;
    botonConfirmarPartida.disabled = configuracion.confirmada;
    const tema = configuracion.modo === 'aleatoria'
        ? `Categoría sorteada: ${configuracion.categoria}` : selectorCategoria.value;
    estadoConfiguracionPartida.textContent = configuracion.confirmada
        ? `${tema} · ${configuracion.totalPreguntas} ${configuracion.totalPreguntas === 1 ? 'pregunta' : 'preguntas'}`
        : 'Selecciona la categoría y la cantidad de preguntas; después confirma para habilitar el inicio.';
}

selectorCategoria.addEventListener('change', () => {
    const opcion = configuracionJuego.categorias[selectorCategoria.selectedIndex];
    let cantidad = Number(selectorCantidad.value);
    if (opcion.modo === 'aleatoria') {
        // Al entrar al sorteo, sugiere una cantidad que permita participar a todos los temas.
        const temas = configuracionJuego.categorias.filter(c => c.modo === 'fija');
        cantidad = Math.min(cantidad, ...temas.map(c => c.totalPreguntas));
    }
    cargarCantidades(cantidad);
    estadoConfiguracionPartida.textContent = opcion.modo === 'aleatoria'
        ? 'Al confirmar se sortea un solo tema entre los que tengan suficientes preguntas.'
        : opcion.modo === 'mezcla' ? 'Se alternarán temas sin repetir preguntas.'
        : 'Confirma la selección para habilitar el inicio.';
});

formularioPartida.addEventListener('submit', evento => {
    evento.preventDefault();
    if (!formularioPartida.reportValidity()) return;
    botonConfirmarPartida.disabled = true;
    const opcion = configuracionJuego.categorias[selectorCategoria.selectedIndex];
    socket.emit('configurar-partida', {
        modo: opcion.modo,
        categoria: opcion.modo === 'fija' ? opcion.nombre : null,
        totalPreguntas: Number(selectorCantidad.value)
    });
});

socket.on('error-configuracion-partida', datos => {
    estadoConfiguracionPartida.textContent = datos.mensaje;
    botonConfirmarPartida.disabled = !socket.connected || Boolean(configuracionJuego?.confirmada);
});

socket.on('disconnect', () => {
    bloquearPanelJugable(true);
    botonConfirmarPartida.disabled = true;
    estadoConfiguracionPartida.textContent = 'Sin conexión. Esperando al servidor...';
});

socket.on('equipos-actualizados', datos => {
    equiposPreparados = Boolean(datos.equiposListos);
    presentacionBloqueada = Boolean(datos.introduccionBloqueada);
    bloquearPanelJugable(!configuracionJuego?.confirmada || !equiposPreparados || presentacionBloqueada || juegoFinalizado);
});

socket.on('preparar-introduccion', () => bloquearPanelJugable(true));
socket.on('partida-iniciada', () => bloquearPanelJugable(true));
socket.on('introduccion-finalizada', () => {
    presentacionBloqueada = false;
    bloquearPanelJugable(!configuracionJuego?.confirmada || !equiposPreparados || juegoFinalizado);
});

function actualizarEstadoPuntosDobles(multiplicador, automatica = false) {
    multiplicadorPuntosActual = Number(multiplicador) === 2 ? 2 : 1;
    rondaDobleAutomatica = Boolean(automatica);
    const boton = document.getElementById('btn-puntos-dobles');
    if (boton) {
        boton.disabled = rondaDobleAutomatica || respuestasDescubiertasActuales > 0;
        boton.style.background = multiplicadorPuntosActual === 2 ? '#c0392b' : '#2980b9';
        boton.innerText = rondaDobleAutomatica
            ? '×2 Ronda doble automática'
            : multiplicadorPuntosActual === 2 ? '×2 Desactivar ronda doble' : '×2 Activar ronda doble';
    }
}

function restablecerStrikesCaraACara() {
    strikeActualDeLaRonda = 1;
    for (let strike = 1; strike <= 3; strike++) {
        const botonStrike = document.getElementById(`strike${strike}`);
        if (botonStrike) botonStrike.disabled = strike !== 1;
    }
}

function iniciarTemporizadorStrike() {
    limpiarTemporizadorStrike();
    relojPausado = false;
    tiempoRestante = 15; 
    
    if (strikeActualDeLaRonda > 3) return;

    const btnPausa = document.getElementById('btn-pausa-reloj');
    if (btnPausa) { btnPausa.innerText = "⏸️ Pausar Tiempo"; btnPausa.style.background = "#e67e22"; }

    actualizarInterfazReloj();

    intervaloCronometro = setInterval(() => {
        if (!relojPausado) {
            tiempoRestante--;
            actualizarInterfazReloj();
            
            if (tiempoRestante <= 0) {
                limpiarTemporizadorStrike();
                console.log(`🚨 ¡Tiempo agotado! Marcando automáticamente el Strike ${strikeActualDeLaRonda}.`);
                enviarStrike(strikeActualDeLaRonda);
            }
        }
    }, 1000);
}

function limpiarTemporizadorStrike() {
    if (intervaloCronometro) { clearInterval(intervaloCronometro); intervaloCronometro = null; }
    if (temporizadorInvisible) { clearTimeout(temporizadorInvisible); temporizadorInvisible = null; }
}

function actualizarInterfazReloj() {
    const txtReloj = document.getElementById('cronometro-visual');
    if (txtReloj) {
        txtReloj.innerText = `${tiempoRestante}s`;
        txtReloj.style.color = (tiempoRestante <= 5) ? "#e74c3c" : "#00ffcc";
        txtReloj.style.textShadow = (tiempoRestante <= 5) ? "0 0 15px #e74c3c" : "0 0 15px rgba(0,255,204,0.4)";
    }
}

function alternarPausaTemporizador() {
    const btnPausa = document.getElementById('btn-pausa-reloj');
    if (!intervaloCronometro) return; 

    relojPausado = !relojPausado;

    if (relojPausado) {
        if (btnPausa) { btnPausa.innerText = "▶️ Reanudar Tiempo"; btnPausa.style.background = "#2ecc71"; }
    } else {
        if (btnPausa) { btnPausa.innerText = "⏸️ Pausar Tiempo"; btnPausa.style.background = "#e67e22"; }
    }
}

function enviarAccion(accion) {
    socket.emit('conductor-accion', { accion: accion });
}

function bloquearBotonesRevelarPorStrike(bloquear) {
    const contenedorRespuestas = document.getElementById('conductor-botones-respuestas');
    if (!contenedorRespuestas) return;
    contenedorRespuestas.querySelectorAll('.btn-revelar-tv').forEach(boton => {
        if (boton.dataset.revelado === 'true') return; // las ya reveladas quedan deshabilitadas de forma permanente
        boton.disabled = bloquear;
    });
}

function habilitarReveladoTrasRobo() {
    bloquearBotonesRevelarPorStrike(true);
    document.querySelectorAll('button').forEach(boton => {
        boton.disabled = true;
    });

    const btnRevelarOcultas = document.getElementById('btn-revelar-restantes');
    if (btnRevelarOcultas) {
        const quedanRespuestas = respuestasDescubiertasActuales < totalRespuestasDeLaTrivia;
        btnRevelarOcultas.style.display = quedanRespuestas ? 'block' : 'none';
        btnRevelarOcultas.disabled = !quedanRespuestas;
    }
}

function enviarStrike(numero) {
    // Bloqueamos de inmediato los botones de revelado aún activos para evitar pulsaciones accidentales
    bloquearBotonesRevelarPorStrike(true);

    if (banderaRoboActivo && numero === 1) {
        limpiarTemporizadorStrike();
        const botonStrikeRobo = document.getElementById('strike1');
        if (botonStrikeRobo) botonStrikeRobo.disabled = true;
        socket.emit('conductor-accion', { accion: 'fallo_robo_puntos' });
        return;
    }

    const esCaraACara = caraACaraActiva;
    if (esCaraACara && procesandoStrikeCaraACara) return;

    if (esCaraACara) procesandoStrikeCaraACara = true;
    caraACaraReiniciado = false;
    socket.emit('conductor-accion', { accion: 'error_strike', cantidad: numero });
    limpiarTemporizadorStrike();

    if (esCaraACara) return;

    let botonStrike = document.getElementById(`strike${numero}`);
    let botonStrike2 = document.getElementById(`strike${numero + 1}`);
    
    if (botonStrike && numero < 3) {
        botonStrike.disabled = true;
        setTimeout(() => {    
            if (caraACaraReiniciado) return;
            if (botonStrike2) botonStrike2.disabled = false;
            strikeActualDeLaRonda = numero + 1;
            iniciarTemporizadorStrike();
            bloquearBotonesRevelarPorStrike(false); // El mismo equipo sigue en turno, se habilitan de nuevo
        }, 2000);
    }

    if (numero === 3) {
        if (botonStrike) botonStrike.disabled = true;
        strikeActualDeLaRonda = 1;
        banderaRoboActivo = true;

        for (let strike = 1; strike <= 3; strike++) {
            const botonRobo = document.getElementById(`strike${strike}`);
            if (botonRobo) botonRobo.disabled = strike !== 1;
        }
        
        // El turno pasa automáticamente al equipo contrario para el robo
        equipoQueTieneElTurno = (equipoQueTieneElTurno === 1) ? 2 : 1;

        const btnFalloRobo = document.getElementById('btn-fallo-robo');
        if (btnFalloRobo) btnFalloRobo.style.display = 'none';
    }
}

function finalizarRondaYAsignar(numeroEquipo) {
    limpiarTemporizadorStrike();
    socket.emit('conductor-accion', { accion: 'finalizar_ronda_puntos', equipo: numeroEquipo });
}

function actualizarCierreRoboFallido() {
    if (!roboFallidoActivo || respuestasDescubiertasActuales !== totalRespuestasDeLaTrivia) return;

    const btnRevelarOcultas = document.getElementById('btn-revelar-restantes');
    if (btnRevelarOcultas) btnRevelarOcultas.style.display = 'none';
    activarBotonAsignacionEspecifico(equipoBeneficiarioRoboFallido);
}

function actualizarCierreRoboExitoso() {
    if (!roboExitosoActivo || respuestasDescubiertasActuales !== totalRespuestasDeLaTrivia) return;

    const btnRevelarOcultas = document.getElementById('btn-revelar-restantes');
    if (btnRevelarOcultas) btnRevelarOcultas.style.display = 'none';
    activarBotonAsignacionEspecifico(equipoQueTieneElTurno);
}

function bloquearPanelJugable(bloquear) {
    const panel = document.getElementById('panel-jugable');
    if (panel) {
        panel.classList.toggle('bloqueado', bloquear);
        panel.inert = bloquear;
    }
}

function detenerCuentaRegresivaNuevaPartida() {
    if (intervaloCuentaRegresivaNuevaPartida) {
        clearInterval(intervaloCuentaRegresivaNuevaPartida);
        intervaloCuentaRegresivaNuevaPartida = null;
    }
    const aviso = document.getElementById('aviso-nueva-partida');
    if (aviso) aviso.style.display = 'none';
}

function mostrarCuentaRegresivaNuevaPartida(segundosIniciales) {
    detenerCuentaRegresivaNuevaPartida();

    let segundosRestantes = segundosIniciales;
    const aviso = document.getElementById('aviso-nueva-partida');
    if (!aviso) return;

    aviso.style.display = 'block';
    aviso.innerText = `⏱️ Nueva partida automática en ${segundosRestantes}s...`;

    intervaloCuentaRegresivaNuevaPartida = setInterval(() => {
        segundosRestantes--;
        if (segundosRestantes <= 0) {
            detenerCuentaRegresivaNuevaPartida();
            return;
        }
        aviso.innerText = `⏱️ Nueva partida automática en ${segundosRestantes}s...`;
    }, 1000);
}

function bloquearPartidaFinalizada() {
    juegoFinalizado = true;
    limpiarTemporizadorStrike();
    bloquearPanelJugable(true);

    const btnFinalizarPartida = document.getElementById('btn-finalizar-partida');
    if (btnFinalizarPartida) btnFinalizarPartida.style.display = 'none';
}

socket.on('fin-de-juego', bloquearPartidaFinalizada);

socket.on('partida-finalizada', (datos) => {
    bloquearPartidaFinalizada();

    const btnNuevaPartida = document.getElementById('btn-nueva-partida');
    if (btnNuevaPartida) btnNuevaPartida.style.display = 'block';

    mostrarCuentaRegresivaNuevaPartida(datos.segundosParaReinicio || 20);
});

function nuevaPartida() {
    if (confirm("¿Iniciar una nueva partida ahora? Se borrarán los puntos de ambos equipos y se volverá a barajar.")) {
        socket.emit('conductor-accion', { accion: 'nueva_partida' });
    }
}

socket.on('cargar-pregunta-actual', (info) => {
    // Un nuevo estado de pregunta significa que la partida ya no está finalizada (reinicio o nueva partida)
    bloquearPanelJugable(false);
    detenerCuentaRegresivaNuevaPartida();
    const btnNuevaPartida = document.getElementById('btn-nueva-partida');
    if (btnNuevaPartida) btnNuevaPartida.style.display = 'none';
    const btnFinalizarPartidaReset = document.getElementById('btn-finalizar-partida');
    if (btnFinalizarPartidaReset) btnFinalizarPartidaReset.style.display = 'block';

    const estado = info.estado || {};
    equiposPreparados = Boolean(info.equiposListos);
    presentacionBloqueada = Boolean(estado.introduccionBloqueada);
    juegoFinalizado = Boolean(estado.partidaFinalizada);
    preguntaActivaGlobal = info.datos;
    totalRespuestasDeLaTrivia = info.totalRespuestas;
    respuestasDescubiertasActuales = info.respuestasReveladas?.length || 0;
    equipoQueTieneElTurno = estado.turno || null;
    banderaRoboActivo = Boolean(estado.enPeriodoDeRobo);
    caraACaraActiva = Boolean(estado.caraACara);
    procesandoStrikeCaraACara = false;
    roboFallidoActivo = Boolean(estado.roboFallido);
    roboExitosoActivo = Boolean(estado.roboExitoso);
    equipoBeneficiarioRoboFallido = Number(estado.equipoBeneficiarioRoboFallido) || null;
    multiplicadorPuntosActual = Number(estado.multiplicadorPuntos) === 2 ? 2 : 1;
    rondaDobleAutomatica = Boolean(estado.rondaDobleAutomatica);
    caraACaraReiniciado = false;

    document.querySelectorAll('button').forEach(boton => {
        boton.disabled = false;
    });

    // 🚀 BLINDAJE 1: Ocultar y deshabilitar controles al arrancar una ronda nueva
    if(document.getElementById('btn-fallo-robo')) document.getElementById('btn-fallo-robo').style.display = 'none';
    if(document.getElementById('btn-revelar-restantes')) document.getElementById('btn-revelar-restantes').style.display = 'none';
    
    // Deshabilitar botones de asignación de puntos por defecto
    document.querySelectorAll('.btn-cierre').forEach(btn => btn.disabled = true);

    limpiarTemporizadorStrike();
    tiempoRestante = 15;
    relojPausado = true;
    const txtReloj = document.getElementById('cronometro-visual');
    if (txtReloj) { txtReloj.innerText = "15s"; txtReloj.style.color = "#00ffcc"; }
    const btnPausa = document.getElementById('btn-pausa-reloj');
    if (btnPausa) { btnPausa.innerText = "▶️ Iniciar Tiempo"; btnPausa.style.background = "#2ecc71"; }

    if (document.getElementById('conductor-titulo-pregunta')) {
        document.getElementById('conductor-titulo-pregunta').innerText = `${info.ronda} - "${info.datos.pregunta}"`;
    }
    
    const contenedorRespuestas = document.getElementById('conductor-botones-respuestas');
    if (contenedorRespuestas) {
        contenedorRespuestas.innerHTML = ""; 
        info.datos.respuestas.forEach((resp, index) => {
            const idBoton = index + 1;
            contenedorRespuestas.innerHTML += `
                <div class="renglon-respuesta-conductor">
                    <div class="col-respuesta-texto"><b>${idBoton}.</b> ${resp.texto}</div>
                    <div class="col-respuesta-puntos">(${resp.puntos} pts)</div>
                    <div class="col-respuesta-boton">
                        <button id="btn-revelar-${idBoton}" class="btn-revelar-tv" onclick="revelarDesdeConductor(${idBoton})">Revelar</button>
                    </div>
                </div>
            `;
        });
    }

    for (const respuesta of info.respuestasReveladas || []) {
        const botonRevelar = document.getElementById(`btn-revelar-${respuesta.id}`);
        if (botonRevelar) {
            botonRevelar.disabled = true;
            botonRevelar.dataset.revelado = 'true';
            botonRevelar.style.background = '#888';
            botonRevelar.innerText = 'Revelado ✓';
        }
    }

    if (roboFallidoActivo) {
        document.querySelectorAll('.btn-cierre').forEach(btn => btn.disabled = true);
        habilitarReveladoTrasRobo();
        actualizarCierreRoboFallido();
    } else if (roboExitosoActivo) {
        habilitarReveladoTrasRobo();
        actualizarCierreRoboExitoso();
    } else if (banderaRoboActivo) {
        strikeActualDeLaRonda = 1;
        for (let strike = 1; strike <= 3; strike++) {
            const btnStrike = document.getElementById(`strike${strike}`);
            if (btnStrike) btnStrike.disabled = strike !== 1;
        }
    } else if (caraACaraActiva) {
        restablecerStrikesCaraACara();
    } else {
        strikeActualDeLaRonda = Math.min((estado.strikes || 0) + 1, 3);
        for (let strike = 1; strike <= 3; strike++) {
            const btnStrike = document.getElementById(`strike${strike}`);
            if (btnStrike) btnStrike.disabled = strike !== strikeActualDeLaRonda;
        }
    }

    if (estado.juegoBloqueado && equipoQueTieneElTurno && !roboFallidoActivo) {
        iniciarTemporizadorStrike();
    }

    // Solo se puede finalizar la partida cuando ya se completó al menos una ronda
    const btnFinalizarPartida = document.getElementById('btn-finalizar-partida');
    if (btnFinalizarPartida) btnFinalizarPartida.disabled = (info.concluidas || []).length < 1;

    // 🚀 BLINDAJE 2: Ocultamos el contenedor de navegación de rondas al iniciar
    const contenedorNav = document.getElementById('navegacion-rondas');
    if (contenedorNav) {
        contenedorNav.style.display = 'none'; // Invisible hasta que se revele todo
        contenedorNav.innerHTML = "<strong>Navegación de Rondas: </strong>";
        const concluidas = info.concluidas || []; 

        for (let i = 0; i < info.total; i++) {
            const estaBloqueada = concluidas.includes(i);
            let estiloBoton = 'margin: 3px; padding: 5px 10px; cursor: pointer; border-radius: 4px;';
            if (i === info.numero) estiloBoton += 'font-weight: bold; background: #ffd700; color: black;'; 
            else if (estaBloqueada) estiloBoton += 'background: #ccc; color: #777; cursor: not-allowed; text-decoration: line-through;'; 

            contenedorNav.innerHTML += `<button onclick="cambiarTriviaGlobal(${i})" style="${estiloBoton}" ${estaBloqueada ? 'disabled' : ''}>Ronda ${i + 1}</button>`;
        }
    }

    actualizarEstadoPuntosDobles(multiplicadorPuntosActual, rondaDobleAutomatica);

    if (roboFallidoActivo || roboExitosoActivo) {
        habilitarReveladoTrasRobo();
        actualizarCierreRoboFallido();
        actualizarCierreRoboExitoso();
    }
    actualizarConfiguracionPartida(info.configuracionPartida);
    bloquearPanelJugable(!configuracionJuego.confirmada || !equiposPreparados || presentacionBloqueada || juegoFinalizado);
});

socket.on('buzzer-activado', (datos) => {
    console.log(`Pulsador activado por ${datos.equipo}.`);
    caraACaraActiva = Boolean(datos.caraACara);
    procesandoStrikeCaraACara = false;
    if (caraACaraActiva) restablecerStrikesCaraACara();

    // Guardamos qué equipo ganó el tiro de velocidad original (si no estamos en fase de robo)
    if (!banderaRoboActivo) {
        equipoQueTieneElTurno = (datos.equipo === 'Equipo 1') ? 1 : 2;
    }
    iniciarTemporizadorStrike();
    bloquearBotonesRevelarPorStrike(false); // Nuevo turno activo, se habilitan de nuevo los botones de revelado
});

socket.on('cara-a-cara-reiniciado', () => {
    caraACaraReiniciado = true;
    caraACaraActiva = true;
    procesandoStrikeCaraACara = false;
    limpiarTemporizadorStrike();
    tiempoRestante = 15;
    relojPausado = true;
    equipoQueTieneElTurno = null;
    banderaRoboActivo = false;
    restablecerStrikesCaraACara();

    const txtReloj = document.getElementById('cronometro-visual');
    if (txtReloj) {
        txtReloj.innerText = '15s';
        txtReloj.style.color = '#00ffcc';
        txtReloj.style.textShadow = '0 0 15px rgba(0,255,204,0.4)';
    }

    const btnPausa = document.getElementById('btn-pausa-reloj');
    if (btnPausa) {
        btnPausa.innerText = 'Esperando pulsador';
        btnPausa.style.background = '#34495e';
    }

});

socket.on('cara-a-cara-finalizado', () => {
    caraACaraActiva = false;
    procesandoStrikeCaraACara = false;
});

socket.on('robo-fallido', (datos) => {
    roboFallidoActivo = true;
    banderaRoboActivo = false;
    equipoBeneficiarioRoboFallido = Number(datos.equipoBeneficiario) || null;
    respuestasDescubiertasActuales = datos.respuestasReveladas;
    totalRespuestasDeLaTrivia = datos.totalRespuestas;

    const btnFalloRobo = document.getElementById('btn-fallo-robo');
    if (btnFalloRobo) btnFalloRobo.style.display = 'none';

    habilitarReveladoTrasRobo();

    const botonStrikeRobo = document.getElementById('strike1');
    if (botonStrikeRobo) botonStrikeRobo.disabled = true;

    document.querySelectorAll('.btn-cierre').forEach(btn => btn.disabled = true);
    actualizarCierreRoboFallido();
});

socket.on('estado-puntos-dobles', datos => {
    actualizarEstadoPuntosDobles(datos.multiplicador, datos.automatica);
});

function revelarDesdeConductor(id) {
    socket.emit('conductor-accion', { accion: 'revelar_respuesta', id: id });
}

socket.on('tablero-revelar', (datos) => {
    respuestasDescubiertasActuales = datos.respuestasReveladas;
    totalRespuestasDeLaTrivia = datos.totalRespuestas;
    const btnPuntosDobles = document.getElementById('btn-puntos-dobles');
    if (btnPuntosDobles) btnPuntosDobles.disabled = true;
    
    const botonPresionado = document.getElementById(`btn-revelar-${datos.id}`);
    if (botonPresionado) {
        botonPresionado.disabled = true;
        botonPresionado.dataset.revelado = 'true';
        botonPresionado.style.background = "#888"; 
        botonPresionado.innerText = "Revelado ✓";
    }

    if (roboFallidoActivo) {
        limpiarTemporizadorStrike();
    }
    else if (banderaRoboActivo && equipoQueTieneElTurno !== null) {
        limpiarTemporizadorStrike();
        banderaRoboActivo = false;
        roboExitosoActivo = true;
        habilitarReveladoTrasRobo();
    }
    else if (roboExitosoActivo) {
        limpiarTemporizadorStrike();
    }
    else if (respuestasDescubiertasActuales === totalRespuestasDeLaTrivia && equipoQueTieneElTurno !== null) {
        limpiarTemporizadorStrike();
        activarBotonAsignacionEspecifico(equipoQueTieneElTurno);
    }
    else {
        iniciarTemporizadorStrike();
    }

    actualizarCierreRoboFallido();
    actualizarCierreRoboExitoso();
    verificarSiTableroEstaCompleto();
});

function activarBotonAsignacionEspecifico(numeroEquipo) {
    // Buscamos los botones de asignación (el índice 0 corresponde a Equipo 1 y el 1 a Equipo 2 en el HTML)
    const botonesCierre = document.querySelectorAll('.btn-cierre');
    if (botonesCierre && botonesCierre[numeroEquipo - 1]) {
        botonesCierre[numeroEquipo - 1].disabled = false; // 🔓 Se desbloquea exclusivamente el botón del ganador
        botonesCierre[numeroEquipo - 1].style.background = "#2ecc71"; // Se pinta de verde de éxito
    }
}

function verificarSiTableroEstaCompleto() {
    // 🚀 BLINDAJE 3: El menú oculto de navegación solo aparece cuando se descubrió absolutamente todo
    if (respuestasDescubiertasActuales === totalRespuestasDeLaTrivia) {
        const contenedorNav = document.getElementById('navegacion-rondas');
        if (contenedorNav) contenedorNav.style.display = 'block'; // Se vuelve visible
    }
}

function revelarSiguienteOculta() {
    if (!preguntaActivaGlobal || !preguntaActivaGlobal.respuestas) return;

    for (let index = 0; index < preguntaActivaGlobal.respuestas.length; index++) {
        const idBoton = index + 1;
        const botonIndividual = document.getElementById(`btn-revelar-${idBoton}`);
        if (botonIndividual && botonIndividual.dataset.revelado !== 'true') {
            revelarDesdeConductor(idBoton);
            break;
        }
    }
}

function cambiarTriviaGlobal(idPregunta) {
    limpiarTemporizadorStrike();
    socket.emit('conductor-accion', { accion: 'cambiar_pregunta', id: idPregunta });
    socket.emit('conductor-accion', { accion: 'liberar_buzzer' });
}

function reiniciarPartidaCompleta() {
    if (confirm("¿Seguro que deseas reiniciar el juego? Se borrarán los puntos de ambos equipos y se volverá a barajar.")) {
        limpiarTemporizadorStrike();
        socket.emit('conductor-accion', { accion: 'reiniciar_todo_el_juego' });
    }
}

function declararFalloRobo() {
    if (confirm("¿El equipo rival falló su respuesta de robo? Se enviará el strike y podrás descubrir las respuestas restantes.")) {
        limpiarTemporizadorStrike();
        socket.emit('conductor-accion', { accion: 'fallo_robo_puntos' });
    }
}

function finalizarPartida() {
    if (confirm("¿Seguro que deseas finalizar la partida y mostrar al equipo ganador en el tablero?")) {
        limpiarTemporizadorStrike();
        socket.emit('conductor-accion', { accion: 'finalizar_partida' });
    }
}