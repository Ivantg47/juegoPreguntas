const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const codigoServidor = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const preguntas = Array.from({ length: 6 }, (_, indice) => ({
    pregunta: `Pregunta ${indice + 1}`,
    respuestas: [{ texto: 'Respuesta', puntos: 10 }]
}));

function crearPartida() {
    const eventos = [];
    const manejadores = {};
    const rutas = {};
    const puertosSerie = [];
    const comandosSerie = [];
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
        pipe() { return { on() {} }; }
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
            readFileSync: () => JSON.stringify(preguntas),
            readdirSync: () => [{ name: 'avatar.png', isFile: () => true }]
        },
        'node:path': path,
        serialport: { SerialPort },
        '@serialport/parser-readline': { ReadlineParser: class {} }
    };

    const contexto = vm.createContext({
        require: modulo => dependencias[modulo],
        __dirname: path.join(__dirname, '..', 'src'),
        console: { log() {}, error() {} },
        setTimeout: (callback, duracion) => {
            if (duracion < 10000) {
                callback();
                return 0;
            }
            const id = ++siguienteTemporizador;
            temporizadores.set(id, callback);
            return id;
        },
        clearTimeout: id => temporizadores.delete(id)
    });
    vm.runInContext(codigoServidor, contexto);

    return {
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
        abrirPuertoSerie: () => {
            const puerto = puertosSerie[0];
            puerto.isOpen = true;
            puerto.manejadores.open();
        },
        comandosSerie: () => comandosSerie,
        presionar: equipo => manejadores['presionar-boton']({ equipo }),
        serial: equipo => vm.runInContext(`procesarPresionBuzzer(${equipo})`, contexto),
        tableroListo: () => manejadores['tablero-listo'](),
        estadoActual: () => vm.runInContext('crearEstadoPreguntaActual()', contexto),
        confirmarAudio: () => manejadores['intro-audio-iniciado'](),
        completarIntroduccion: () => {
            for (const [id, callback] of temporizadores) {
                temporizadores.delete(id);
                callback();
            }
        },
        contar: evento => eventos.filter(entrada => entrada.evento === evento).length,
        ultimo: evento => eventos.filter(entrada => entrada.evento === evento).at(-1).datos
    };
}

test('serial sincroniza los LEDs en espera, intro, inicio y reinicio', () => {
    const partida = crearPartida();
    partida.abrirPuertoSerie();
    assert.equal(partida.comandosSerie().at(-1), 'D\n');

    partida.configurar(1, '#00ffcc');
    assert.equal(partida.comandosSerie().at(-1), 'C\n');
    partida.configurar(2, '#ff00ff');
    assert.equal(partida.comandosSerie().at(-1), 'D\n');

    partida.tableroListo();
    partida.confirmarAudio();
    partida.completarIntroduccion();
    assert.equal(partida.comandosSerie().at(-1), 'A\n');

    partida.accion('reiniciar_todo_el_juego');
    assert.equal(partida.comandosSerie().at(-1), 'D\n');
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
    assert.equal(partida.ultimo('cargar-pregunta-actual').estado.introduccionBloqueada, false);
    partida.configurar(1, '#00ffcc');
    partida.configurar(2, '#ff00ff');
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
