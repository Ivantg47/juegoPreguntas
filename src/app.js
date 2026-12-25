const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const fs = require('fs');
const path = require('node:path');
const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');
let puertoSerie;

app.use(express.static('public'));

const DIRECTORIO_AVATARES = path.join(__dirname, '..', 'public', 'images', 'avatars');
const EXTENSIONES_AVATAR = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

function obtenerAvataresDisponibles() {
    try {
        return fs.readdirSync(DIRECTORIO_AVATARES, { withFileTypes: true })
            .filter(entrada => entrada.isFile() && EXTENSIONES_AVATAR.has(path.extname(entrada.name).toLowerCase()))
            .map(entrada => ({
                id: entrada.name,
                nombre: path.parse(entrada.name).name.replace(/[-_]+/g, ' '),
                url: `/images/avatars/${encodeURIComponent(entrada.name)}`
            }));
    } catch (error) {
        if (error.code !== 'ENOENT') console.error('No se pudieron cargar los avatares.', error);
        return [];
    }
}

app.get('/api/avatares', (req, res) => {
    res.json(obtenerAvataresDisponibles());
});

app.get('/estado-led', (req, res) => {
    const equiposParpadeando = obtenerEquiposParpadeando();
    res.type('text/plain').send(equiposParpadeando.join(',') || '0');
});

function obtenerEquiposParpadeando() {
    if (!partidaFinalizada) {
        if ((!configuracionPartida.confirmada && ambosEquiposListos()) || introduccionPendiente || finIntroduccion !== null) {
            return [1, 2];
        } else if (!ambosEquiposListos()) {
            return [1, 2].filter(equipo => !configuracionEquipos[`equipo${equipo}`].listo);
        }
    }

    return [];
}

function sincronizarLedsPorSerial() {
    if (!puertoSerie?.isOpen) return;

    const mascara = obtenerEquiposParpadeando().reduce((resultado, equipo) => resultado | (1 << (equipo - 1)), 0);
    const comando = String.fromCharCode('A'.charCodeAt(0) + mascara);
    puertoSerie.write(`${comando}\n`, error => {
        if (error) console.error('Error enviando estado de LEDs por serial:', error.message);
    });
}

function reiniciarBuzzerPorSerial() {
    if (!puertoSerie?.isOpen) return;

    puertoSerie.write('r\n', error => {
        if (error) console.error('Error enviando reset al puerto serie:', error.message);
    });
}

function enviarEquipoActivoPorSerial(equipo) {
    if (!puertoSerie?.isOpen) return;

    puertoSerie.write(`${equipo}\n`, error => {
        if (error) console.error('Error enviando el equipo activo al puerto serie:', error.message);
    });
}

const preguntasPorCategoria = new Map();
let opcionesCategoria = [];
let listaDePreguntasMezcladas = []; 
let configuracionPartida = { modo: 'fija', categoria: '', totalPreguntas: 0, confirmada: false };
let rondasConcluidas = [];
let indicePreguntaActual = 0;
let juegoBloqueado = false;
let quienPresiono = null;
let puntuacionEquipo1 = 0;
let puntuacionEquipo2 = 0;
let puntosRondaActual = 0;
let respuestasReveladas = new Set();
let respuestasReveladasEnEstaRonda = 0;
let cantidadDeRespuestasDeLaPreguntaActual = 0;
let equipoDueñoDelBuzzerActual = null;
let enPeriodoDeRobo  = false;
let faseBuzzerInicial = true;
let esperandoRespuestaRivalCaraACara = false;
let equipoPrimerAciertoCaraACara = null;
let indicePrimerAciertoCaraACara = null;
let caraACaraReintentoActivo = false;
let roboFallido = false;
let roboExitoso = false;
let equipoBeneficiarioRoboFallido = null;
let strikesActuales = 0;
let partidaFinalizada = false;
let temporizadorNuevaPartida = null;
let temporizadorResultadoFinal = null;
let finalizacionPendiente = false;
let temporizadorIntroduccion = null;
let introduccionPendiente = false;
let finIntroduccion = null;
const tablerosListos = new Set();
const SEGUNDOS_AUTO_REINICIO = 20;
const RETRASO_RESULTADO_FINAL_MS = 1000;
const RETRASO_CUENTA_REGRESIVA_FINAL_MS = 5000;
const DURACION_INTRODUCCION_MS = 15100;
const INTERVALO_RONDAS_DOBLES = 3;
const COLORES_PERMITIDOS = new Set(['#00ffcc', '#ff00ff', '#ffd700', '#ff6b35', '#4caf50', '#3f8cff']);
let rondaDobleManual = false;
let omitirRondaDobleAutomatica = false;
let coloresEquipos = { equipo1: null, equipo2: null };
let configuracionEquipos = {
    equipo1: { nombre: '', avatar: '', listo: false },
    equipo2: { nombre: '', avatar: '', listo: false }
};

function ambosEquiposListos() {
    return configuracionEquipos.equipo1.listo && configuracionEquipos.equipo2.listo;
}

function seleccionarPreguntas() {
    const { modo, categoria, totalPreguntas } = configuracionPartida;
    if (modo !== 'mezcla') {
        return barajar(preguntasPorCategoria.get(categoria)).slice(0, totalPreguntas);
    }

    // Una pregunta por tema en cada vuelta, hasta agotar la cantidad elegida.
    const grupos = barajar([...preguntasPorCategoria.values()]).map(barajar);
    const seleccion = [];
    while (seleccion.length < totalPreguntas) {
        for (const grupo of grupos) {
            if (grupo.length) seleccion.push(grupo.pop());
            if (seleccion.length === totalPreguntas) break;
        }
    }
    return seleccion;
}

function obtenerPreguntaActual() {
    return listaDePreguntasMezcladas[indicePreguntaActual];
}

function esRondaDobleAutomatica() {
    return !omitirRondaDobleAutomatica && (indicePreguntaActual + 1) % INTERVALO_RONDAS_DOBLES === 0;
}

function obtenerMultiplicadorPuntos() {
    return rondaDobleManual || esRondaDobleAutomatica() ? 2 : 1;
}

function crearEstadoPreguntaActual() {
    const preguntaActual = obtenerPreguntaActual();
    const multiplicadorPuntos = obtenerMultiplicadorPuntos();
    const respuestasVisibles = Array.from(respuestasReveladas)
        .map(id => {
            const respuesta = preguntaActual.respuestas[id - 1];
            return { id, ...respuesta };
        });

    return {
        numero: indicePreguntaActual,
        total: listaDePreguntasMezcladas.length,
        ronda: `RONDA ${indicePreguntaActual + 1}`,
        datos: preguntaActual,
        concluidas: rondasConcluidas,
        puntosRonda: puntosRondaActual,
        totalRespuestas: preguntaActual?.respuestas.length || 0,
        respuestasReveladas: respuestasVisibles,
        estado: {
            partidaFinalizada,
            juegoBloqueado,
            turno: equipoDueñoDelBuzzerActual,
            caraACara: faseBuzzerInicial || caraACaraReintentoActivo,
            enPeriodoDeRobo,
            roboFallido,
            roboExitoso,
            equipoBeneficiarioRoboFallido,
            multiplicadorPuntos,
            rondaDobleAutomatica: esRondaDobleAutomatica(),
            introduccionBloqueada: !configuracionPartida.confirmada || introduccionPendiente || finIntroduccion !== null,
            finIntroduccion,
            strikes: strikesActuales
        },
        coloresEquipos,
        configuracionEquipos,
        configuracionPartida: { ...configuracionPartida, categorias: opcionesCategoria },
        equiposListos: ambosEquiposListos()
    };
}

function emitirMarcador() {
    io.emit('actualizar-marcador', { equipo1: puntuacionEquipo1, equipo2: puntuacionEquipo2 });
}

function iniciarIntroduccionSiLista() {
    if (!configuracionPartida.confirmada || !ambosEquiposListos() || !introduccionPendiente || tablerosListos.size === 0) return;

    io.emit('preparar-introduccion');
}

function confirmarAudioIntroduccion(socket) {
    if (!configuracionPartida.confirmada || !ambosEquiposListos() || !introduccionPendiente || !tablerosListos.has(socket.id)) return;

    introduccionPendiente = false;
    finIntroduccion = Date.now() + DURACION_INTRODUCCION_MS;
    io.emit('partida-iniciada', { finInicio: finIntroduccion, duracionMs: DURACION_INTRODUCCION_MS });
    temporizadorIntroduccion = setTimeout(() => {
        finIntroduccion = null;
        temporizadorIntroduccion = null;
        sincronizarLedsPorSerial();
        io.emit('introduccion-finalizada');
    }, DURACION_INTRODUCCION_MS);
}

function emitirBuzzer(equipo, pulsacion = false) {
    io.emit('buzzer-activado', {
        equipo: `Equipo ${equipo}`,
        caraACara: faseBuzzerInicial || caraACaraReintentoActivo,
        pulsacion
    });
    enviarEquipoActivoPorSerial(equipo);
}

function procesarPresionBuzzer(equipo) {
    if (!configuracionPartida.confirmada || !ambosEquiposListos() || introduccionPendiente || finIntroduccion !== null
        || (equipo !== 1 && equipo !== 2) || juegoBloqueado || partidaFinalizada) {
        return false;
    }

    juegoBloqueado = true;
    quienPresiono = `Equipo ${equipo}`;
    equipoDueñoDelBuzzerActual = equipo;
    emitirBuzzer(equipo, true);
    return true;
}

function reiniciarEstadoRonda(omitirAutomatica = false) {
    puntosRondaActual = 0;
    respuestasReveladas = new Set();
    respuestasReveladasEnEstaRonda = 0;
    equipoDueñoDelBuzzerActual = null;
    enPeriodoDeRobo = false;
    faseBuzzerInicial = true;
    esperandoRespuestaRivalCaraACara = false;
    equipoPrimerAciertoCaraACara = null;
    indicePrimerAciertoCaraACara = null;
    caraACaraReintentoActivo = false;
    roboFallido = false;
    roboExitoso = false;
    equipoBeneficiarioRoboFallido = null;
    rondaDobleManual = false;
    omitirRondaDobleAutomatica = omitirAutomatica;
    strikesActuales = 0;
}

function avanzarRonda() {
    const rondaAnteriorDoble = obtenerMultiplicadorPuntos() === 2;
    io.emit('tablero-transferir-y-limpiar');

    juegoBloqueado = false;
    quienPresiono = null;
    io.emit('buzzer-reiniciado');
    io.emit('boton-liberado');
    reiniciarBuzzerPorSerial();

    rondasConcluidas.push(indicePreguntaActual);
    reiniciarEstadoRonda(rondaAnteriorDoble);

    if (rondasConcluidas.length < listaDePreguntasMezcladas.length) {
        for (let desplazamiento = 1; desplazamiento < listaDePreguntasMezcladas.length; desplazamiento++) {
            const siguiente = (indicePreguntaActual + desplazamiento) % listaDePreguntasMezcladas.length;
            if (!rondasConcluidas.includes(siguiente)) {
                indicePreguntaActual = siguiente;
                break;
            }
        }
        setTimeout(() => {
            cantidadDeRespuestasDeLaPreguntaActual = obtenerPreguntaActual().respuestas.length;
            io.emit('cargar-pregunta-actual', crearEstadoPreguntaActual());
        }, 1500);
    } else {
        indicePreguntaActual = listaDePreguntasMezcladas.length - 1;
        finalizarPartida();
    }
}

function ejecutarReinicioCompleto() {
    if (temporizadorNuevaPartida) {
        clearTimeout(temporizadorNuevaPartida);
        temporizadorNuevaPartida = null;
    }
    if (temporizadorResultadoFinal) {
        clearTimeout(temporizadorResultadoFinal);
        temporizadorResultadoFinal = null;
    }
    if (temporizadorIntroduccion) {
        clearTimeout(temporizadorIntroduccion);
        temporizadorIntroduccion = null;
    }
    introduccionPendiente = false;
    finIntroduccion = null;
    partidaFinalizada = false;
    finalizacionPendiente = false;
    configuracionPartida.confirmada = false;

    puntuacionEquipo1 = 0;
    puntuacionEquipo2 = 0;
    indicePreguntaActual = 0;
    juegoBloqueado = false;
    quienPresiono = null;
    rondasConcluidas = [];
    coloresEquipos = { equipo1: null, equipo2: null };
    configuracionEquipos = {
        equipo1: { nombre: '', avatar: '', listo: false },
        equipo2: { nombre: '', avatar: '', listo: false }
    };

    listaDePreguntasMezcladas = seleccionarPreguntas();
    reiniciarEstadoRonda();
    cantidadDeRespuestasDeLaPreguntaActual = obtenerPreguntaActual().respuestas.length;
    console.log("¡El juego ha sido reiniciado por completo!");

    emitirMarcador();

    io.emit('cargar-pregunta-actual', crearEstadoPreguntaActual());

    io.emit('buzzer-reiniciado');
    io.emit('boton-liberado');
    reiniciarBuzzerPorSerial();
    sincronizarLedsPorSerial();
}

function barajar(arreglo) {
    let listaCopia = [...arreglo];
    for (let i = listaCopia.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [listaCopia[i], listaCopia[j]] = [listaCopia[j], listaCopia[i]];
    }
    return listaCopia;
}

try {
    const todasLasPreguntasDelJSON = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'preguntas.json'), 'utf8'));
    if (!Array.isArray(todasLasPreguntasDelJSON) || todasLasPreguntasDelJSON.length === 0
        || todasLasPreguntasDelJSON.some(pregunta => typeof pregunta.categoria !== 'string'
            || !pregunta.categoria.trim() || pregunta.categoria !== pregunta.categoria.trim()
            || !Array.isArray(pregunta.respuestas) || pregunta.respuestas.length === 0)) {
        throw new Error('El banco debe contener preguntas con categoría y respuestas.');
    }
    for (const pregunta of todasLasPreguntasDelJSON) {
        if (!preguntasPorCategoria.has(pregunta.categoria)) preguntasPorCategoria.set(pregunta.categoria, []);
        preguntasPorCategoria.get(pregunta.categoria).push(pregunta);
    }
    const categorias = Array.from(preguntasPorCategoria, ([nombre, preguntas]) =>
        ({ modo: 'fija', nombre, totalPreguntas: preguntas.length }));
    opcionesCategoria = [
        ...categorias,
        { modo: 'aleatoria', nombre: 'Categoría aleatoria', totalPreguntas: Math.max(...categorias.map(c => c.totalPreguntas)) },
        { modo: 'mezcla', nombre: 'Mezclar todas las categorías', totalPreguntas: todasLasPreguntasDelJSON.length }
    ];
    configuracionPartida.categoria = categorias[0].nombre;
    configuracionPartida.totalPreguntas = categorias[0].totalPreguntas;
    listaDePreguntasMezcladas = seleccionarPreguntas();
    cantidadDeRespuestasDeLaPreguntaActual = listaDePreguntasMezcladas[indicePreguntaActual].respuestas.length;
    console.log(`¡Partida iniciada! Se cargaron y mezclaron ${listaDePreguntasMezcladas.length} preguntas al azar.`);
} catch (err) {
    console.error("Error cargando preguntas.json.", err);
    throw err;
}

function crearResultadoPartida() {
    let ganador = 0;
    if (puntuacionEquipo1 > puntuacionEquipo2) ganador = 1;
    else if (puntuacionEquipo2 > puntuacionEquipo1) ganador = 2;
    return {
        equipo1: { ...configuracionEquipos.equipo1, puntos: puntuacionEquipo1 },
        equipo2: { ...configuracionEquipos.equipo2, puntos: puntuacionEquipo2 },
        ganador,
        segundosParaReinicio: SEGUNDOS_AUTO_REINICIO,
        demoraCuentaRegresivaMs: RETRASO_CUENTA_REGRESIVA_FINAL_MS
    };
}

function finalizarPartida() {
    if (partidaFinalizada || rondasConcluidas.length < 1) return;
    partidaFinalizada = true;
    finalizacionPendiente = true;
    reiniciarBuzzerPorSerial();
    sincronizarLedsPorSerial();
    if (temporizadorNuevaPartida) clearTimeout(temporizadorNuevaPartida);
    io.emit('fin-de-juego');
    temporizadorResultadoFinal = setTimeout(() => {
        temporizadorResultadoFinal = null;
        finalizacionPendiente = false;
        temporizadorNuevaPartida = setTimeout(
            ejecutarReinicioCompleto,
            SEGUNDOS_AUTO_REINICIO * 1000 + RETRASO_CUENTA_REGRESIVA_FINAL_MS
        );
        io.emit('partida-finalizada', crearResultadoPartida());
    }, RETRASO_RESULTADO_FINAL_MS);
}

io.on('connection', (socket) => {

    // Mandar pregunta inicial con el estado de las concluidas
    socket.emit('cargar-pregunta-actual', crearEstadoPreguntaActual());

    // 🚀 BLINDAJE: Enviamos tanto equipo1/equipo2 como e1/e2 para que el tablero lea los puntos correctamente
    socket.emit('actualizar-marcador', { equipo1: puntuacionEquipo1, equipo2: puntuacionEquipo2 });
    if (partidaFinalizada) {
        if (finalizacionPendiente) socket.emit('fin-de-juego');
        else socket.emit('partida-finalizada', crearResultadoPartida());
    }

    socket.on('configurar-partida', datos => {
        if (configuracionPartida.confirmada || partidaFinalizada) {
            socket.emit('error-configuracion-partida', { mensaje: 'Reinicia la partida antes de cambiar su configuración.' });
            return;
        }
        const modo = datos?.modo === undefined ? 'fija' : datos.modo;
        const opcion = opcionesCategoria.find(c => c.modo === modo && (modo !== 'fija' || c.nombre === datos?.categoria));
        if (!opcion || !Number.isInteger(datos?.totalPreguntas)
            || datos.totalPreguntas < 1 || datos.totalPreguntas > opcion.totalPreguntas) {
            socket.emit('error-configuracion-partida', { mensaje: 'Selecciona una categoría válida y una cantidad entre 1 y las preguntas disponibles.' });
            return;
        }
        const totalPreguntas = datos.totalPreguntas;
        let categoria = modo === 'fija' ? opcion.nombre : null;
        if (modo === 'aleatoria') {
            const elegibles = opcionesCategoria.filter(c => c.modo === 'fija' && c.totalPreguntas >= totalPreguntas);
            categoria = elegibles[Math.floor(Math.random() * elegibles.length)].nombre;
        }
        configuracionPartida = { modo, categoria, totalPreguntas, confirmada: true };
        listaDePreguntasMezcladas = seleccionarPreguntas();
        indicePreguntaActual = 0;
        cantidadDeRespuestasDeLaPreguntaActual = obtenerPreguntaActual().respuestas.length;
        introduccionPendiente = ambosEquiposListos();
        io.emit('cargar-pregunta-actual', crearEstadoPreguntaActual());
        sincronizarLedsPorSerial();
        iniciarIntroduccionSiLista();
    });

    socket.on('tablero-listo', () => {
        tablerosListos.add(socket.id);
        if (finIntroduccion !== null) {
            socket.emit('partida-iniciada', { finInicio: finIntroduccion, duracionMs: DURACION_INTRODUCCION_MS });
        } else if (introduccionPendiente) socket.emit('preparar-introduccion');
    });

    socket.on('intro-audio-iniciado', () => {
        confirmarAudioIntroduccion(socket);
    });

    socket.on('disconnect', () => {
        tablerosListos.delete(socket.id);
    });

    socket.on('presionar-boton', (datos) => {
        const equipo = Number(datos?.equipo);
        procesarPresionBuzzer(equipo);
    });

    socket.on('configurar-equipo', (datos) => {
        const equipo = Number(datos?.equipo);
        const nombre = String(datos?.nombre || '').trim().replace(/\s+/g, ' ');
        const avatar = String(datos?.avatar || '');
        const color = String(datos?.color || '').toLowerCase();
        const clavesPorEquipo = { 1: 'equipo1', 2: 'equipo2' };
        const claveEquipo = clavesPorEquipo[equipo];

        const colorYaAsignado = Object.values(coloresEquipos).includes(color);
        const avatarDisponible = obtenerAvataresDisponibles().some(opcion => opcion.id === avatar);
        if (!claveEquipo || nombre.length < 2 || nombre.length > 20 || !avatarDisponible
            || !COLORES_PERMITIDOS.has(color) || configuracionEquipos[claveEquipo].listo || colorYaAsignado) {
            return;
        }

        const ambosEquiposEstabanListos = ambosEquiposListos();
        coloresEquipos[claveEquipo] = color;
        configuracionEquipos[claveEquipo] = { nombre, avatar, listo: true };
        if (!ambosEquiposEstabanListos && ambosEquiposListos() && configuracionPartida.confirmada) introduccionPendiente = true;
        io.emit('colores-equipos-actualizados', coloresEquipos);
        io.emit('equipos-actualizados', {
            configuracionEquipos,
            coloresEquipos,
            equiposListos: ambosEquiposListos(),
            configuracionConfirmada: configuracionPartida.confirmada,
            introduccionBloqueada: !configuracionPartida.confirmada || introduccionPendiente || finIntroduccion !== null
        });
        sincronizarLedsPorSerial();
        iniciarIntroduccionSiLista();
    });

    socket.on('conductor-accion', (datos) => {
        if (!datos || typeof datos.accion !== 'string') return;
        console.log(`Acción activada: ${datos.accion}`);
        const accionesDisponibles = ['reiniciar_todo_el_juego', 'nueva_partida', 'reproducir_vamos_a_jugar'];
        if ((!configuracionPartida.confirmada || !ambosEquiposListos() || introduccionPendiente || finIntroduccion !== null || partidaFinalizada)
            && !accionesDisponibles.includes(datos.accion)) {
            socket.emit('error-configuracion-partida', { mensaje: 'Confirma la configuración, espera a ambos equipos y al fin de la presentación para jugar.' });
            return;
        }
        
        if (datos.accion === 'reproducir_vamos_a_jugar') {
            io.emit('tablero-reproducir-vamos-a-jugar');
        }

        else if (datos.accion === 'respuesta_repetida') {
            io.emit('tablero-respuesta-repetida');
        }

        else if (datos.accion === 'alternar_puntos_dobles') {
            if (respuestasReveladasEnEstaRonda > 0 || esRondaDobleAutomatica()) {
                return;
            }

            rondaDobleManual = !rondaDobleManual;
            io.emit('estado-puntos-dobles', {
                multiplicador: obtenerMultiplicadorPuntos(),
                automatica: false
            });
        }

        else if (datos.accion === 'revelar_respuesta') {
            const idRespuesta = Number(datos.id);
            const preguntaActual = obtenerPreguntaActual();
            const respuesta = preguntaActual?.respuestas[idRespuesta - 1];

            if (!Number.isInteger(idRespuesta) || !respuesta || respuestasReveladas.has(idRespuesta)) {
                return;
            }

            const puntosRespuesta = respuesta.puntos;
            respuestasReveladas.add(idRespuesta);
            respuestasReveladasEnEstaRonda++;
            if (!roboFallido && !roboExitoso) puntosRondaActual += puntosRespuesta;
            console.log(`Revelando respuesta ${idRespuesta}: ${respuesta.texto}`);

            io.emit('tablero-revelar', {
                id: idRespuesta,
                texto: respuesta.texto,
                puntos: puntosRespuesta,
                puntosRonda: puntosRondaActual,
                respuestasReveladas: respuestasReveladasEnEstaRonda,
                totalRespuestas: preguntaActual.respuestas.length
            });

            if (caraACaraReintentoActivo && !enPeriodoDeRobo) {
                caraACaraReintentoActivo = false;
                console.log(`Cara a cara resuelto en reintento: el Equipo ${equipoDueñoDelBuzzerActual} continúa la ronda.`);
                io.emit('cara-a-cara-finalizado', { equipo: equipoDueñoDelBuzzerActual });
            } else if (faseBuzzerInicial && !enPeriodoDeRobo) {
                if (esperandoRespuestaRivalCaraACara && equipoPrimerAciertoCaraACara === null) {
                    faseBuzzerInicial = false;
                    esperandoRespuestaRivalCaraACara = false;
                    console.log(`Cara a cara resuelto: el Equipo ${equipoDueñoDelBuzzerActual} acertó tras el fallo rival.`);
                    io.emit('cara-a-cara-finalizado', { equipo: equipoDueñoDelBuzzerActual });
                } else if (!esperandoRespuestaRivalCaraACara && idRespuesta !== 1) {
                    equipoPrimerAciertoCaraACara = equipoDueñoDelBuzzerActual;
                    indicePrimerAciertoCaraACara = idRespuesta;
                    esperandoRespuestaRivalCaraACara = true;
                    equipoDueñoDelBuzzerActual = equipoPrimerAciertoCaraACara === 1 ? 2 : 1;

                    console.log(`Cara a cara: el Equipo ${equipoDueñoDelBuzzerActual} responde para superar la posición ${indicePrimerAciertoCaraACara}.`);
                    setTimeout(() => {
                        emitirBuzzer(equipoDueñoDelBuzzerActual);
                    }, 1500);
                } else if (esperandoRespuestaRivalCaraACara) {
                    const equipoGanador = idRespuesta < indicePrimerAciertoCaraACara
                        ? equipoDueñoDelBuzzerActual
                        : equipoPrimerAciertoCaraACara;

                    equipoDueñoDelBuzzerActual = equipoGanador;
                    faseBuzzerInicial = false;
                    esperandoRespuestaRivalCaraACara = false;
                    equipoPrimerAciertoCaraACara = null;
                    indicePrimerAciertoCaraACara = null;

                    console.log(`Cara a cara resuelto: el Equipo ${equipoGanador} continúa la ronda.`);
                    io.emit('cara-a-cara-finalizado', { equipo: equipoGanador });
                    emitirBuzzer(equipoGanador);
                } else {
                    faseBuzzerInicial = false;
                    io.emit('cara-a-cara-finalizado', { equipo: equipoDueñoDelBuzzerActual });
                }
            }
            
            // 3. Si estábamos en periodo de robo y aciertan, el periodo de robo concluye limpiamente
            if (enPeriodoDeRobo) {
                enPeriodoDeRobo = false;
                roboExitoso = true;
                console.log(`¡Robo completado con éxito por el Equipo ${equipoDueñoDelBuzzerActual}!`);
            }
        }

        else if (datos.accion === 'fallo_robo_puntos') {
            if (!enPeriodoDeRobo || (equipoDueñoDelBuzzerActual !== 1 && equipoDueñoDelBuzzerActual !== 2)) {
                return;
            }

            const equipoBeneficiario = equipoDueñoDelBuzzerActual === 1 ? 2 : 1;

            roboFallido = true;
            enPeriodoDeRobo = false;
            equipoBeneficiarioRoboFallido = equipoBeneficiario;
            console.log(`El Equipo ${equipoDueñoDelBuzzerActual} falló el robo. La asignación al Equipo ${equipoBeneficiario} queda pendiente.`);
            io.emit('tablero-strike', { cantidad: 1 });
            io.emit('robo-fallido', {
                respuestasReveladas: respuestasReveladasEnEstaRonda,
                totalRespuestas: cantidadDeRespuestasDeLaPreguntaActual,
                equipoBeneficiario
            });
        }
        
        else if (datos.accion === 'liberar_buzzer' || datos.accion === 'liberar_boton') {
            juegoBloqueado = false;
            quienPresiono = null;
            io.emit('buzzer-reiniciado');
            io.emit('boton-liberado');
            reiniciarBuzzerPorSerial();
        }
        
        else if (datos.accion === 'finalizar_ronda_puntos') {
            const equipoGanador = Number(datos.equipo);
            if (equipoGanador !== 1 && equipoGanador !== 2) {
                return;
            }
            if (roboExitoso && respuestasReveladasEnEstaRonda !== cantidadDeRespuestasDeLaPreguntaActual) {
                return;
            }
            if (roboFallido && (respuestasReveladasEnEstaRonda !== cantidadDeRespuestasDeLaPreguntaActual
                || equipoGanador !== equipoBeneficiarioRoboFallido)) {
                return;
            }

            const puntosAsignados = puntosRondaActual * obtenerMultiplicadorPuntos();
            if (equipoGanador === 1) puntuacionEquipo1 += puntosAsignados;
            if (equipoGanador === 2) puntuacionEquipo2 += puntosAsignados;

            emitirMarcador();
            if (puntosAsignados > 0) io.emit('tablero-puntos-asignados');
            avanzarRonda();
        }
        
        else if (datos.accion === 'reiniciar_todo_el_juego') {
            ejecutarReinicioCompleto();
        }
        
        else if (datos.accion === 'error_strike') {
            const cantidadStrike = Number(datos.cantidad);
            if (!Number.isInteger(cantidadStrike) || cantidadStrike < 1 || cantidadStrike > 3) {
                return;
            }

            console.log(`Enviando strike con cantidad: ${cantidadStrike}`);
            io.emit('tablero-strike', { cantidad: cantidadStrike });

            if (caraACaraReintentoActivo && equipoDueñoDelBuzzerActual !== null) {
                equipoDueñoDelBuzzerActual = equipoDueñoDelBuzzerActual === 1 ? 2 : 1;

                console.log(`Fallo durante el desempate. El turno cambia al Equipo ${equipoDueñoDelBuzzerActual}.`);
                setTimeout(() => {
                    emitirBuzzer(equipoDueñoDelBuzzerActual);
                }, 2500);
                return;
            }

            if (faseBuzzerInicial && esperandoRespuestaRivalCaraACara && equipoPrimerAciertoCaraACara !== null) {
                equipoDueñoDelBuzzerActual = equipoPrimerAciertoCaraACara;
                faseBuzzerInicial = false; // Se quita la fase de buzzer porque ya falló el primero
                esperandoRespuestaRivalCaraACara = false;
                equipoPrimerAciertoCaraACara = null;
                indicePrimerAciertoCaraACara = null;

                console.log(`Cara a cara resuelto por strike: continúa el Equipo ${equipoDueñoDelBuzzerActual}.`);
                setTimeout(() => {
                    emitirBuzzer(equipoDueñoDelBuzzerActual);
                }, 2500);
                return;
            }

            if (faseBuzzerInicial && esperandoRespuestaRivalCaraACara && equipoPrimerAciertoCaraACara === null) {
                faseBuzzerInicial = false;
                esperandoRespuestaRivalCaraACara = false;
                equipoDueñoDelBuzzerActual = equipoDueñoDelBuzzerActual === 1 ? 2 : 1;
                caraACaraReintentoActivo = true;

                console.log(`Ambos equipos fallaron el cara a cara. El turno vuelve al Equipo ${equipoDueñoDelBuzzerActual}.`);
                setTimeout(() => {
                    emitirBuzzer(equipoDueñoDelBuzzerActual);
                }, 2500);
                return;
            }

            // Primer fallo del primer ciclo: el rival obtiene la oportunidad de responder.
            if (faseBuzzerInicial && cantidadStrike === 1 && equipoDueñoDelBuzzerActual !== null) {
                esperandoRespuestaRivalCaraACara = true;
                equipoPrimerAciertoCaraACara = null;
                indicePrimerAciertoCaraACara = null;

                const equipoRival = (equipoDueñoDelBuzzerActual === 1) ? 2 : 1;
                equipoDueñoDelBuzzerActual = equipoRival;

                console.log(`¡Fallo en Buzzer Inicial! El turno del cara a cara pasa al Equipo ${equipoRival}.`);
                setTimeout(() => {
                    emitirBuzzer(equipoRival);
                }, 2500);
                return;
            }
            strikesActuales = cantidadStrike;
            if (cantidadStrike === 3 && equipoDueñoDelBuzzerActual !== null) {
                enPeriodoDeRobo = true;
                strikesActuales = 0;
                const equipoRival = (equipoDueñoDelBuzzerActual === 1) ? 2 : 1;
                equipoDueñoDelBuzzerActual = equipoRival; // El rival ahora es el dueño del turno

                console.log(`¡STRIKE 3! El turno de la ronda pasa al Equipo ${equipoRival} para INTENTO DE ROBO.`);
                
                // Le avisamos al tablero que cambie el brillo de las luces hacia el equipo rival
                setTimeout(() => {
                    if (!enPeriodoDeRobo) {
                        return;
                    }

                    console.log(`¡Tiempo cumplido! Activando luces Magenta/Cyan para el Equipo ${equipoRival}.`);
                    
                    // Le avisamos al tablero que apague el equipo anterior y encienda al rival
                    emitirBuzzer(equipoRival);
                }, 3000);
            }
        }

        else if (datos.accion === 'cambiar_pregunta') {
            const nuevoIndice = datos.id;
            if (Number.isInteger(nuevoIndice) && nuevoIndice >= 0 && nuevoIndice < listaDePreguntasMezcladas.length
                && !rondasConcluidas.includes(nuevoIndice)) {
                const rondaAnteriorDoble = nuevoIndice !== indicePreguntaActual && obtenerMultiplicadorPuntos() === 2;
                indicePreguntaActual = nuevoIndice;
                reiniciarBuzzerPorSerial();
                reiniciarEstadoRonda(rondaAnteriorDoble);
                cantidadDeRespuestasDeLaPreguntaActual = obtenerPreguntaActual().respuestas.length;
                io.emit('cargar-pregunta-actual', crearEstadoPreguntaActual());
            } else {
                socket.emit('error-configuracion-partida', { mensaje: 'Selecciona una pregunta pendiente de esta partida.' });
            }
        }

        else if (datos.accion === 'finalizar_partida') {
            finalizarPartida();
        }

        else if (datos.accion === 'nueva_partida') {
            if (!partidaFinalizada) {
                return;
            }

            ejecutarReinicioCompleto();
        }
    });
});

puertoSerie = new SerialPort({ path: 'COM3', baudRate: 115200 }, (err) => {
    if (err) {
        console.error('No se pudo abrir el puerto serie COM3:', err.message);
    }
});

const parser = puertoSerie.pipe(new ReadlineParser({ delimiter: '\n' }));

puertoSerie.on('open', () => {
    console.log(`Puerto serie conectado: ${puertoSerie.settings.path} a ${puertoSerie.settings.baudRate} baudios.`);
    sincronizarLedsPorSerial();
});

puertoSerie.on('error', error => {
    console.error('Error en el puerto serie:', error.message);
});

parser.on('data', (data) => {
    const limpia = data.trim();
    console.log(`[Arduino]: ${limpia}`);

    const coincidenciaGanador = limpia.match(/^WINNER:([12])$/);
    if (coincidenciaGanador) {
        const equipo = Number(coincidenciaGanador[1]);
        if (procesarPresionBuzzer(equipo)) {
            console.log(`📢 Servidor: ¡Ganó el Equipo ${equipo}! Notificando al juego...`);
            io.emit('juego:ganador', { jugador: String(equipo) });
        }
    }
    if (limpia.includes("SISTEMA REINICIADO")) {
        io.emit('juego:reset');
    }
});

io.on('connection', (socket) => {
    socket.on('web:reset', () => {
        reiniciarBuzzerPorSerial();
    });
});

http.listen(3000, () => {
    console.log('Servidor de Trivia escuchando en http://localhost:3000');
});
