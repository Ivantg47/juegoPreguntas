const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const codigoServidor = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const preguntas = Array.from({ length: 6 }, (_, indice) => ({
    categoria: '100 mexicanos dijeron',
    pregunta: `Pregunta ${indice + 1}`,
    respuestas: [{ texto: 'Respuesta', puntos: 10 }]
}));

function crearPartida({ confirmar = true, banco = preguntas } = {}) {
    const eventos = [];
    const manejadores = {};
    const rutas = {};
    const puertosSerie = [];
    const comandosSerie = [];
    const modulosCargados = [];
    const errores = [];
    let parserSerie;
    const temporizadores = new Map();
    let siguienteTemporizador = 0;
    const socket = {
        id: 'tablero-prueba',
        on(evento, manejador) { manejadores[evento] = manejador; },
        emit(evento, datos) { eventos.push({ evento, datos }); }
    };
    const io = {
        on(evento, manejador) { if (evento === 'connection') manejador(socket); },
        emit(evento, datos) { eventos.push({ evento, datos }); }
    };
    const express = () => ({
        use() {},
        get(ruta, manejador) { rutas[ruta] = manejador; }
    });
    express.static = () => {};
    class SerialPort {
        constructor(settings, callback) {
            this.settings = settings;
            this.isOpen = false;
            this.manejadores = {};
            puertosSerie.push(this);
            if (callback) callback(null);
        }
        write(mensaje, callback) {
            comandosSerie.push(mensaje);
            if (callback) callback(null);
        }
        pipe(parser) {
            parserSerie = parser;
            return parser;
        }
        on(evento, manejador) {
            this.manejadores[evento] = manejador;
            return this;
        }
    }
    class ReadlineParser {
        constructor() { this.manejadores = {}; }
        on(evento, manejador) {
            this.manejadores[evento] = manejador;
            return this;
        }
    }

    const dependencias = {
        express,
        http: { createServer: () => ({ listen() {} }) },
        'socket.io': () => io,
        fs: {
            readFileSync: () => JSON.stringify(banco),
            readdirSync: () => [{ name: 'avatar.png', isFile: () => true }]
        },
        'node:path': path,
        serialport: { SerialPort },
        '@serialport/parser-readline': { ReadlineParser }
    };

    const contexto = vm.createContext({
        require: modulo => {
            modulosCargados.push(modulo);
            return dependencias[modulo];
        },
        __dirname: path.join(__dirname, '..', 'src'),
        console: { log() {}, error: (...datos) => errores.push(datos) },
        setTimeout: (callback, duracion) => {
            if (duracion < 5000 && duracion !== 1000) {
                callback();
                return 0;
            }
            const id = ++siguienteTemporizador;
            temporizadores.set(id, { callback, duracion });
            return id;
        },
        clearTimeout: id => temporizadores.delete(id)
    });
    vm.runInContext(codigoServidor, contexto);
    if (confirmar) manejadores['configurar-partida']({ categoria: '100 mexicanos dijeron', totalPreguntas: 6 });

    function completarTemporizador(duracion) {
        for (const [id, temporizador] of temporizadores) {
            if (temporizador.duracion !== duracion) continue;
            temporizadores.delete(id);
            temporizador.callback();
        }
    }

    return {
        preparar: () => {
            for (const [equipo, color] of [[1, '#00ffcc'], [2, '#ff00ff']]) {
                manejadores['configurar-equipo']({ equipo, nombre: `Equipo ${equipo}`, avatar: 'avatar.png', color });
            }
            manejadores['tablero-listo']();
            manejadores['intro-audio-iniciado']();
            completarTemporizador(15100);
        },
        confirmarPartida: (categoria = '100 mexicanos dijeron', totalPreguntas = 6, modo) =>
            manejadores['configurar-partida']({ categoria, totalPreguntas, modo }),
        accion: (accion, datos = {}) => manejadores['conductor-accion']({ accion, ...datos }),
        estadoLeds: () => {
            let respuesta;
            rutas['/estado-led']({}, {
                type() { return this; },
                send(valor) { respuesta = valor; }
            });
            return respuesta;
        },
        configurar: (equipo, color) => manejadores['configurar-equipo']({
            equipo, nombre: `Equipo ${equipo}`, avatar: 'avatar.png', color
        }),
        puertosSerie: () => puertosSerie,
        modulosCargados: () => modulosCargados,
        comandosSerie: () => comandosSerie,
        abrirPuerto: () => {
            puertosSerie[0].isOpen = true;
            puertosSerie[0].manejadores.open();
        },
        recibirSerial: datos => parserSerie.manejadores.data(datos),
        reiniciarSerialWeb: () => manejadores['web:reset'](),
        errores: () => errores,
        presionar: equipo => manejadores['presionar-boton']({ equipo }),
        serial: equipo => vm.runInContext(`procesarPresionBuzzer(${equipo})`, contexto),
        tableroListo: () => manejadores['tablero-listo'](),
        estadoActual: () => vm.runInContext('crearEstadoPreguntaActual()', contexto),
        confirmarAudio: () => manejadores['intro-audio-iniciado'](),
        completarIntroduccion: () => completarTemporizador(15100),
        completarTemporizador,
        contar: evento => eventos.filter(entrada => entrada.evento === evento).length,
        ultimo: evento => eventos.filter(entrada => entrada.evento === evento).at(-1).datos
    };
}

test('el serial sincroniza LEDs, acepta pulsaciones fisicas y envia equipo activo y reinicios', () => {
    const partida = crearPartida();
    assert.equal(partida.modulosCargados().includes('serialport'), true);
    assert.equal(partida.modulosCargados().includes('@serialport/parser-readline'), true);
    assert.equal(partida.puertosSerie().length, 1);
    assert.equal(partida.puertosSerie()[0].settings.path, 'COM3');
    assert.equal(partida.puertosSerie()[0].settings.baudRate, 115200);

    partida.abrirPuerto();
    assert.equal(partida.comandosSerie().at(-1), 'D\n');
    partida.configurar(1, '#00ffcc');
    assert.equal(partida.comandosSerie().at(-1), 'C\n');
    partida.configurar(2, '#ff00ff');
    assert.equal(partida.comandosSerie().at(-1), 'D\n');
    partida.tableroListo();
    partida.confirmarAudio();
    partida.completarIntroduccion();
    assert.equal(partida.comandosSerie().at(-1), 'A\n');

    partida.recibirSerial(' WINNER:2\r');
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 2');
    assert.equal(partida.ultimo('juego:ganador').jugador, '2');
    assert.equal(partida.comandosSerie().at(-1), '2\n');

    partida.accion('liberar_buzzer');
    assert.equal(partida.comandosSerie().at(-1), 'r\n');
    partida.presionar(1);
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 1');
    assert.equal(partida.comandosSerie().at(-1), '1\n');
    partida.reiniciarSerialWeb();
    assert.equal(partida.comandosSerie().at(-1), 'r\n');
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    assert.equal(partida.comandosSerie().at(-1), 'r\n');
    partida.accion('reiniciar_todo_el_juego');
    assert.deepEqual(partida.comandosSerie().slice(-2), ['r\n', 'D\n']);
    partida.recibirSerial('SISTEMA REINICIADO\r');
    assert.equal(partida.contar('juego:reset'), 1);
});

test('el parser serial ignora ganadores invalidos y pulsaciones bloqueadas', () => {
    const partida = crearPartida();
    partida.abrirPuerto();
    partida.recibirSerial('WINNER:1');
    assert.equal(partida.contar('buzzer-activado'), 0);
    assert.equal(partida.contar('juego:ganador'), 0);

    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
    partida.tableroListo();
    partida.confirmarAudio();
    partida.recibirSerial('WINNER:2');
    assert.equal(partida.contar('buzzer-activado'), 0);
    assert.equal(partida.contar('juego:ganador'), 0);

    partida.completarIntroduccion();
    const comandosPrevios = partida.comandosSerie().length;
    for (const mensaje of ['WINNER:0', 'WINNER:3', 'WINNER:12', 'WINNER:1 extra', 'otro mensaje']) {
        partida.recibirSerial(mensaje);
    }
    assert.equal(partida.contar('buzzer-activado'), 0);
    assert.equal(partida.contar('juego:ganador'), 0);
    assert.equal(partida.comandosSerie().length, comandosPrevios);

    partida.recibirSerial('WINNER:1');
    partida.recibirSerial('WINNER:2');
    assert.equal(partida.contar('buzzer-activado'), 1);
    assert.equal(partida.contar('juego:ganador'), 1);
    assert.equal(partida.comandosSerie().length, comandosPrevios + 1);

    partida.accion('finalizar_partida');
    partida.recibirSerial('WINNER:2');
    assert.equal(partida.contar('juego:ganador'), 1);
});

test('un puerto cerrado no recibe comandos ni impide los pulsadores web y sus errores se reportan', () => {
    const partida = crearPartida();
    partida.preparar();
    partida.presionar(1);
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 1');
    partida.reiniciarSerialWeb();
    partida.accion('reiniciar_todo_el_juego');
    assert.equal(partida.comandosSerie().length, 0);
    partida.puertosSerie()[0].manejadores.error(new Error('Puerto desconectado'));
    assert.deepEqual(partida.errores(), [['Error en el puerto serie:', 'Puerto desconectado']]);
});

test('el estado de LEDs refleja equipos pendientes, presentación, juego y finalización', () => {
    const partida = crearPartida();
    assert.equal(partida.estadoLeds(), '1,2');

    partida.configurar(1, '#00ffcc');
    assert.equal(partida.estadoLeds(), '2');
    partida.configurar(2, '#ff00ff');
    assert.equal(partida.estadoLeds(), '1,2');

    partida.tableroListo();
    partida.confirmarAudio();
    assert.equal(partida.estadoLeds(), '1,2');
    partida.completarIntroduccion();
    assert.equal(partida.estadoLeds(), '0');

    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    partida.accion('finalizar_partida');
    assert.equal(partida.estadoLeds(), '0');

    partida.accion('nueva_partida');
    assert.equal(partida.estadoLeds(), '1,2');
});

test('solo inicia tras confirmar el audio y bloquea ambos tipos de pulsador durante 15.1 segundos', () => {
    const partida = crearPartida();
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');

    assert.equal(partida.ultimo('equipos-actualizados').introduccionBloqueada, true);
    assert.equal(partida.contar('partida-iniciada'), 0);
    partida.presionar(1);
    assert.equal(partida.serial(2), false);
    assert.equal(partida.contar('buzzer-activado'), 0);

    partida.tableroListo();
    assert.equal(partida.contar('preparar-introduccion'), 1);
    assert.equal(partida.contar('partida-iniciada'), 0);
    partida.presionar(1);
    assert.equal(partida.serial(2), false);
    partida.confirmarAudio();
    assert.equal(partida.ultimo('partida-iniciada').duracionMs, 15100);
    partida.confirmarAudio();
    assert.equal(partida.contar('partida-iniciada'), 1);
    partida.accion('liberar_buzzer');
    partida.presionar(1);
    assert.equal(partida.serial(2), false);
    assert.equal(partida.contar('buzzer-activado'), 0);

    partida.completarIntroduccion();
    assert.equal(partida.contar('introduccion-finalizada'), 1);
    partida.presionar(1);
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 1');
    partida.accion('liberar_buzzer');
    assert.equal(partida.serial(2), true);
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 2');
});

test('reiniciar durante la presentacion cancela el desbloqueo pendiente', () => {
    const partida = crearPartida();
    partida.tableroListo();
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
    partida.confirmarAudio();
    partida.accion('reiniciar_todo_el_juego');
    partida.completarIntroduccion();

    assert.equal(partida.contar('introduccion-finalizada'), 0);
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.introduccionBloqueada, true);
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
    partida.confirmarPartida();
    assert.equal(partida.contar('partida-iniciada'), 1);
    partida.confirmarAudio();
    assert.equal(partida.contar('partida-iniciada'), 2);
    assert.equal(partida.serial(1), false);
    partida.completarIntroduccion();
    assert.equal(partida.serial(1), true);
});

test('solo las pulsaciones aceptadas anuncian el sonido del equipo, no los cambios de turno', () => {
    const partida = crearPartida();
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
    partida.tableroListo();
    partida.confirmarAudio();
    partida.completarIntroduccion();

    partida.presionar(1);
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 1');
    assert.equal(partida.ultimo('buzzer-activado').pulsacion, true);
    partida.presionar(2);
    assert.equal(partida.contar('buzzer-activado'), 1);

    partida.accion('liberar_buzzer');
    assert.equal(partida.serial(2), true);
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 2');
    assert.equal(partida.ultimo('buzzer-activado').pulsacion, true);

    partida.accion('error_strike', { cantidad: 1 });
    assert.equal(partida.ultimo('buzzer-activado').equipo, 'Equipo 1');
    assert.equal(partida.ultimo('buzzer-activado').pulsacion, false);
});

test('el tono de asignacion suena solo al sumar puntos, no al cargar o reiniciar el marcador', () => {
    const partida = crearPartida();
    partida.preparar();
    assert.equal(partida.contar('tablero-puntos-asignados'), 0);
    partida.accion('finalizar_ronda_puntos', { equipo: 3 });
    assert.equal(partida.contar('tablero-puntos-asignados'), 0);
    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.contar('tablero-puntos-asignados'), 0);
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    assert.equal(partida.ultimo('actualizar-marcador').equipo1, 10);
    assert.equal(partida.contar('tablero-puntos-asignados'), 1);
    partida.accion('reiniciar_todo_el_juego');
    assert.equal(partida.contar('tablero-puntos-asignados'), 1);
});

test('el doble manual termina con la ronda y no activa el doble automatico de la siguiente', () => {
    const partida = crearPartida();
    partida.preparar();
    partida.accion('cambiar_pregunta', { id: 1 });
    partida.accion('alternar_puntos_dobles');
    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.ultimo('tablero-revelar').puntos, 10);
    assert.equal(partida.ultimo('tablero-revelar').puntosRonda, 10);
    assert.equal(partida.ultimo('cargar-pregunta-actual').datos.respuestas[0].puntos, 10);
    assert.equal(partida.estadoActual().respuestasReveladas[0].puntos, 10);
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });

    assert.equal(partida.ultimo('actualizar-marcador').equipo1, 20);
    assert.equal(partida.contar('tablero-puntos-asignados'), 1);
    assert.equal(partida.ultimo('cargar-pregunta-actual').numero, 2);
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 1);
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.rondaDobleAutomatica, false);

    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.ultimo('tablero-revelar').puntosRonda, 10);
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    assert.equal(partida.ultimo('actualizar-marcador').equipo1, 30);
    partida.accion('cambiar_pregunta', { id: 5 });
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 2);
});

test('el doble automatico se aplica solo a su ronda, tambien al cambiar de pregunta', () => {
    const partida = crearPartida();
    partida.preparar();
    partida.accion('cambiar_pregunta', { id: 2 });
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 2);
    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.ultimo('tablero-revelar').puntos, 10);
    assert.equal(partida.ultimo('tablero-revelar').puntosRonda, 10);
    partida.accion('finalizar_ronda_puntos', { equipo: 2 });
    assert.equal(partida.ultimo('actualizar-marcador').equipo2, 20);
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 1);

    partida.accion('cambiar_pregunta', { id: 5 });
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 2);
    partida.accion('cambiar_pregunta', { id: 0 });
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 1);
});

test('cambiar manualmente desde una ronda doble desactiva el doble en la siguiente pregunta', () => {
    const partida = crearPartida();
    partida.preparar();
    partida.accion('cambiar_pregunta', { id: 1 });
    partida.accion('alternar_puntos_dobles');
    partida.accion('cambiar_pregunta', { id: 2 });
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 1);

    partida.accion('alternar_puntos_dobles');
    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.ultimo('tablero-revelar').puntosRonda, 10);
    partida.accion('cambiar_pregunta', { id: 3 });
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.multiplicadorPuntos, 1);
});

test('equipos y tablero listos no inician sin confirmacion del conductor en cada partida', () => {
    const partida = crearPartida({ confirmar: false });
    partida.tableroListo();
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
    partida.confirmarAudio();
    partida.presionar(1);
    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.contar('preparar-introduccion'), 0);
    assert.equal(partida.contar('partida-iniciada'), 0);
    assert.equal(partida.contar('tablero-revelar'), 0);
    assert.equal(partida.serial(2), false);

    partida.confirmarPartida('100 mexicanos dijeron', 2);
    assert.equal(partida.contar('preparar-introduccion'), 1);
    partida.confirmarAudio();
    partida.completarIntroduccion();
    assert.equal(partida.serial(1), true);

    partida.accion('reiniciar_todo_el_juego');
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
    partida.confirmarAudio();
    assert.equal(partida.contar('partida-iniciada'), 1);
    assert.equal(partida.estadoActual().configuracionPartida.confirmada, false);
    partida.confirmarPartida('100 mexicanos dijeron', 2);
    partida.confirmarAudio();
    assert.equal(partida.contar('partida-iniciada'), 2);
});

test('confirmar antes de los equipos espera tambien al tablero y a ambos equipos', () => {
    const partida = crearPartida({ confirmar: false });
    partida.confirmarPartida('100 mexicanos dijeron', 1);
    partida.accion('revelar_respuesta', { id: 1 });
    assert.equal(partida.contar('tablero-revelar'), 0);
    partida.tableroListo();
    partida.configurar(1, '#00ffcc');
    partida.confirmarAudio();
    assert.equal(partida.contar('preparar-introduccion'), 0);
    assert.equal(partida.contar('partida-iniciada'), 0);
    partida.configurar(2, '#ff00ff');
    assert.equal(partida.contar('preparar-introduccion'), 1);
});

test('las categorias se obtienen del banco y solo se selecciona la cantidad solicitada sin repetir', () => {
    const banco = preguntas.concat(Array.from({ length: 3 }, (_, indice) => ({
        categoria: 'Cultura general',
        pregunta: `Cultura ${indice}`,
        respuestas: [{ texto: 'Respuesta', puntos: 100 }]
    })));
    const partida = crearPartida({ confirmar: false, banco });
    const categorias = partida.estadoActual().configuracionPartida.categorias;
    assert.deepEqual(Array.from(categorias.filter(c => c.modo === 'fija'), categoria => [categoria.nombre, categoria.totalPreguntas]),
        [['100 mexicanos dijeron', 6], ['Cultura general', 3]]);
    partida.confirmarPartida('Cultura general', 2);
    partida.preparar();
    assert.equal(partida.estadoActual().total, 2);
    const seleccionadas = [];
    for (let indice = 0; indice < 2; indice++) {
        partida.accion('cambiar_pregunta', { id: indice });
        assert.equal(partida.estadoActual().datos.categoria, 'Cultura general');
        seleccionadas.push(partida.estadoActual().datos.pregunta);
    }
    assert.equal(new Set(seleccionadas).size, 2);
    partida.confirmarPartida('100 mexicanos dijeron', 6);
    assert.equal(partida.estadoActual().configuracionPartida.categoria, 'Cultura general');
    assert.match(partida.ultimo('error-configuracion-partida').mensaje, /Reinicia/);
});

test('rechaza categorias inexistentes y cantidades fuera de rango sin confirmar ni iniciar', () => {
    const partida = crearPartida({ confirmar: false });
    partida.confirmarPartida('Inexistente', 1);
    for (const cantidad of [0, -1, 7, 1.5, '2', NaN]) {
        partida.confirmarPartida('100 mexicanos dijeron', cantidad);
    }
    assert.equal(partida.contar('error-configuracion-partida'), 7);
    assert.equal(partida.estadoActual().configuracionPartida.confirmada, false);
    assert.equal(partida.contar('preparar-introduccion'), 0);
});

test('completar el total seleccionado muestra ganador una vez y exige confirmar tras el reinicio automatico', () => {
    const partida = crearPartida({ confirmar: false });
    partida.confirmarPartida('100 mexicanos dijeron', 1);
    partida.preparar();
    partida.accion('revelar_respuesta', { id: 1 });
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    assert.equal(partida.contar('fin-de-juego'), 1);
    assert.equal(partida.contar('partida-finalizada'), 0);
    assert.equal(partida.estadoActual().total, 1);
    assert.equal(partida.estadoActual().concluidas.length, 1);
    assert.equal(partida.estadoActual().estado.partidaFinalizada, true);
    assert.ok(partida.estadoActual().datos);
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    partida.completarTemporizador(1000);
    assert.equal(partida.contar('partida-finalizada'), 1);
    assert.equal(partida.ultimo('partida-finalizada').ganador, 1);
    assert.equal(partida.ultimo('partida-finalizada').demoraCuentaRegresivaMs, 5000);
    partida.completarIntroduccion();
    partida.completarTemporizador(25000);
    assert.equal(partida.estadoActual().configuracionPartida.confirmada, false);
    assert.equal(partida.estadoActual().estado.partidaFinalizada, false);
    assert.equal(partida.estadoActual().estado.introduccionBloqueada, true);
});

test('saltar a la ultima pregunta no termina antes del total ni permite repetir rondas concluidas', () => {
    const partida = crearPartida({ confirmar: false });
    partida.confirmarPartida('100 mexicanos dijeron', 2);
    partida.preparar();
    partida.accion('cambiar_pregunta', { id: 1 });
    partida.accion('finalizar_ronda_puntos', { equipo: 1 });
    assert.equal(partida.contar('partida-finalizada'), 0);
    assert.equal(partida.estadoActual().numero, 0);
    partida.accion('cambiar_pregunta', { id: 1 });
    assert.equal(partida.estadoActual().numero, 0);
    assert.match(partida.ultimo('error-configuracion-partida').mensaje, /pendiente/);
    partida.accion('finalizar_ronda_puntos', { equipo: 2 });
    assert.equal(partida.contar('fin-de-juego'), 1);
    assert.equal(partida.contar('partida-finalizada'), 0);
    assert.equal(partida.estadoActual().concluidas.length, 2);
});

const bancoReal = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'preguntas.json'), 'utf8'));

function recorrerSeleccion(partida) {
    partida.preparar();
    return Array.from({ length: partida.estadoActual().total }, (_, id) => {
        partida.accion('cambiar_pregunta', { id });
        return partida.estadoActual().datos;
    });
}

test('el banco incluye siete categorias, con preguntas unicas y cinco respuestas ordenadas que suman 100', () => {
    const temasNuevos = [
        '100 mexicanos dijeron', 'Sabores de México', 'Deportes y juegos', 'Viajes y paseos',
        'Cine y entretenimiento', 'Hogar y vida diaria', 'Naturaleza y animales'
    ];
    for (const tema of temasNuevos) {
        const total = bancoReal.filter(p => p.categoria === tema).length;
        assert.ok(total >= 15 && total <= 20, `${tema}: ${total} preguntas`);
    }
    assert.equal(temasNuevos.length, new Set(bancoReal.map(p => p.categoria)).size);
    for (const tema of ['Cine y entretenimiento', 'Hogar y vida diaria', 'Naturaleza y animales']) {
        assert.equal(bancoReal.filter(p => p.categoria === tema).length, 15, tema);
    }
    assert.equal(new Set(bancoReal.map(p => p.pregunta.trim().toLowerCase())).size, bancoReal.length);
    for (const { pregunta, respuestas } of bancoReal) {
        assert.equal(respuestas.length, 5, pregunta);
        assert.equal(new Set(respuestas.map(r => r.texto.trim().toLowerCase())).size, 5, pregunta);
        assert.ok(respuestas.every((r, i) => r.texto.trim() && Number.isInteger(r.puntos) && r.puntos > 0
            && (i === 0 || r.puntos <= respuestas[i - 1].puntos)), pregunta);
        assert.equal(respuestas.reduce((suma, r) => suma + r.puntos, 0), 100, pregunta);
    }
});

test('la categoria aleatoria se sortea entre temas con cupo y es la misma durante toda la partida', () => {
    const banco = preguntas.concat({ ...preguntas[0], categoria: 'Otra', pregunta: 'Solo una' });
    const partida = crearPartida({ confirmar: false, banco });
    const aleatoria = partida.estadoActual().configuracionPartida.categorias.find(c => c.modo === 'aleatoria');
    assert.equal(aleatoria.totalPreguntas, 6);
    partida.confirmarPartida(null, 7, 'aleatoria');
    assert.equal(partida.estadoActual().configuracionPartida.confirmada, false);
    partida.confirmarPartida(null, 6, 'aleatoria');
    const config = partida.estadoActual().configuracionPartida;
    assert.equal(config.categoria, '100 mexicanos dijeron');
    const seleccion = recorrerSeleccion(partida);
    assert.ok(seleccion.every(p => p.categoria === config.categoria));
    assert.equal(new Set(seleccion.map(p => p.pregunta)).size, 6);
    partida.accion('reiniciar_todo_el_juego');
    assert.equal(partida.estadoActual().configuracionPartida.modo, 'aleatoria');
    assert.equal(partida.estadoActual().configuracionPartida.confirmada, false);
});

test('la mezcla alterna temas incluso en partidas cortas y permite agotar el banco sin repetir', () => {
    const partida = crearPartida({ confirmar: false, banco: bancoReal });
    const totalTemas = new Set(bancoReal.map(p => p.categoria)).size;
    const mezcla = partida.estadoActual().configuracionPartida.categorias.find(c => c.modo === 'mezcla');
    assert.equal(mezcla.totalPreguntas, bancoReal.length);
    partida.confirmarPartida(null, bancoReal.length + 1, 'mezcla');
    assert.equal(partida.estadoActual().configuracionPartida.confirmada, false);
    partida.confirmarPartida(null, 2, 'mezcla');
    const corta = recorrerSeleccion(partida);
    assert.equal(corta.length, 2);
    assert.notEqual(corta[0].categoria, corta[1].categoria);
    partida.accion('reiniciar_todo_el_juego');
    assert.equal(partida.estadoActual().configuracionPartida.modo, 'mezcla');
    partida.confirmarPartida(null, bancoReal.length, 'mezcla');
    const completa = recorrerSeleccion(partida);
    assert.equal(new Set(completa.slice(0, totalTemas).map(p => p.categoria)).size, totalTemas);
    assert.deepEqual(completa.map(p => p.pregunta).sort(), bancoReal.map(p => p.pregunta).sort());
});
