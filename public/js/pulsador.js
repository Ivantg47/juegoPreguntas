const equipo = Number(document.body.dataset.equipo);
const claveEquipo = `equipo${equipo}`;
const colorPredeterminado = equipo === 1 ? '#00ffcc' : '#ff00ff';
const socket = io();
const boton = document.getElementById('btn-pulsar');
const estado = document.getElementById('estado-texto');
const panelConfiguracion = document.getElementById('configuracion-equipo');
const inputNombre = document.getElementById('nombre-equipo-input');
const botonConfirmar = document.getElementById('btn-confirmar-equipo');
const paletaAvatares = document.getElementById('paleta-avatares');
let colorEquipo = colorPredeterminado;
let partidaBloqueada = true;
let introduccionBloqueada = false;
let configuracionConfirmada = false;
let configuracionJuegoConfirmada = false;
let ambosEquiposListos = false;
let colorSeleccionado = '';
let avatarSeleccionado = '';
let catalogoAvatares = new Map();
let configuracionPropiaActual = null;

function aplicarColor(color) {
    colorEquipo = color;
    document.documentElement.style.setProperty('--color-equipo', color);
    document.querySelector('.nombre-equipo').style.color = color;
}

function actualizarPaleta(colores) {
    const colorPropio = colores?.[claveEquipo];
    const coloresOcupados = new Set(Object.values(colores || {}).filter(Boolean));

    if (!colorPropio && colorSeleccionado && coloresOcupados.has(colorSeleccionado)) {
        colorSeleccionado = '';
        document.querySelectorAll('.muestra-color').forEach(muestra => muestra.classList.remove('seleccionado'));
        puedeConfirmar();
    }

    document.querySelectorAll('.muestra-color').forEach(muestra => {
        const color = muestra.dataset.color;
        const ocupadoPorRival = coloresOcupados.has(color) && color !== colorPropio;
        muestra.disabled = ocupadoPorRival;
        muestra.title = ocupadoPorRival ? 'Color elegido por el otro equipo' : '';
    });
}

function puedeConfirmar() {
    botonConfirmar.disabled = inputNombre.value.trim().length < 2 || !avatarSeleccionado || !colorSeleccionado;
}

function mostrarImagenAvatar(contenedor, avatarId, textoAlternativo = '') {
    contenedor.replaceChildren();
    const avatar = catalogoAvatares.get(avatarId);
    if (!avatar) return;

    const imagen = document.createElement('img');
    imagen.src = avatar.url;
    imagen.alt = textoAlternativo;
    contenedor.appendChild(imagen);
}

async function cargarAvatares() {
    try {
        const respuesta = await fetch('/api/avatares');
        if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
        const avatares = await respuesta.json();
        catalogoAvatares = new Map(avatares.map(avatar => [avatar.id, avatar]));
        paletaAvatares.replaceChildren();

        for (const avatar of avatares) {
            const opcion = document.createElement('button');
            opcion.className = 'muestra-avatar';
            opcion.type = 'button';
            opcion.dataset.avatar = avatar.id;
            opcion.setAttribute('aria-label', avatar.nombre);
            mostrarImagenAvatar(opcion, avatar.id);
            opcion.addEventListener('click', () => {
                avatarSeleccionado = avatar.id;
                document.querySelectorAll('.muestra-avatar').forEach(botonAvatar => {
                    botonAvatar.classList.toggle('seleccionado', botonAvatar === opcion);
                });
                puedeConfirmar();
            });
            paletaAvatares.appendChild(opcion);
        }

        if (avatares.length === 0) paletaAvatares.innerText = 'No hay imágenes de avatar disponibles';
        if (configuracionPropiaActual?.listo) {
            mostrarImagenAvatar(document.querySelector('.avatar-equipo'), configuracionPropiaActual.avatar, 'Avatar del equipo');
        }
    } catch (error) {
        paletaAvatares.innerText = 'No se pudieron cargar los avatares';
        console.error(error);
    }
}

function mostrarConfiguracionEquipo(configuracion, colores, equiposListos) {
    const configuracionPropia = configuracion?.[claveEquipo];
    configuracionPropiaActual = configuracionPropia;
    configuracionConfirmada = Boolean(configuracionPropia?.listo);
    ambosEquiposListos = Boolean(equiposListos);
    actualizarPaleta(colores);

    if (configuracionConfirmada) {
        aplicarColor(colores[claveEquipo]);
        mostrarImagenAvatar(document.querySelector('.avatar-equipo'), configuracionPropia.avatar, 'Avatar del equipo');
        document.querySelector('.texto-nombre-equipo').innerText = configuracionPropia.nombre;
        panelConfiguracion.hidden = true;
    } else {
        panelConfiguracion.hidden = false;
    }

    boton.disabled = !ambosEquiposListos || partidaBloqueada || introduccionBloqueada;
    if (!configuracionConfirmada) {
        estado.innerText = 'Completa los datos de tu equipo';
    } else if (!ambosEquiposListos) {
        estado.innerText = 'Esperando al otro equipo';
    } else if (introduccionBloqueada) {
        estado.innerText = 'Esperando inicio de partida';
    } else if (!partidaBloqueada) {
        estado.innerText = 'Pulsador activo';
        estado.style.color = colorEquipo;
    }
}

document.querySelectorAll('.muestra-color').forEach(muestra => {
    muestra.addEventListener('click', () => {
        colorSeleccionado = muestra.dataset.color;
        document.querySelectorAll('.muestra-color').forEach(opcion => opcion.classList.toggle('seleccionado', opcion === muestra));
        aplicarColor(colorSeleccionado);
        puedeConfirmar();
    });
});

inputNombre.addEventListener('input', puedeConfirmar);

botonConfirmar.addEventListener('click', () => {
    socket.emit('configurar-equipo', {
        equipo,
        nombre: inputNombre.value,
        avatar: avatarSeleccionado,
        color: colorSeleccionado
    });
});

boton.addEventListener('click', () => {
    socket.emit('presionar-boton', { equipo });
});

socket.on('buzzer-activado', datos => {
    partidaBloqueada = true;
    boton.disabled = true;
    if (datos.equipo === `Equipo ${equipo}`) {
        boton.classList.add('ganador');
        estado.innerText = 'Tu turno en TV';
        estado.style.color = colorEquipo;
    } else {
        estado.innerText = 'El rival gano';
        estado.style.color = '#e74c3c';
    }
});

socket.on('buzzer-reiniciado', () => {
    partidaBloqueada = false;
    boton.disabled = !ambosEquiposListos || introduccionBloqueada;
    boton.classList.remove('ganador');
    if (!configuracionConfirmada) {
        estado.innerText = 'Completa los datos de tu equipo';
        return;
    }
    if (!ambosEquiposListos) {
        estado.innerText = 'Esperando al otro equipo';
        return;
    }

    estado.innerText = !configuracionJuegoConfirmada ? 'Esperando la configuración del conductor'
        : introduccionBloqueada ? 'Presentación inicial en curso' : 'Pulsador activo';
    if (!introduccionBloqueada) estado.style.color = colorEquipo;
});

socket.on('partida-iniciada', () => {
    introduccionBloqueada = true;
    boton.disabled = true;
    estado.innerText = 'Presentación inicial en curso';
});

socket.on('introduccion-finalizada', () => {
    introduccionBloqueada = false;
    boton.disabled = !ambosEquiposListos || partidaBloqueada;
    if (ambosEquiposListos && !partidaBloqueada) {
        estado.innerText = 'Pulsador activo';
        estado.style.color = colorEquipo;
    }
});

socket.on('colores-equipos-actualizados', actualizarPaleta);

socket.on('equipos-actualizados', info => {
    configuracionJuegoConfirmada = Boolean(info.configuracionConfirmada);
    introduccionBloqueada = Boolean(info.introduccionBloqueada);
    mostrarConfiguracionEquipo(info.configuracionEquipos, info.coloresEquipos, info.equiposListos);
    if (ambosEquiposListos && !configuracionJuegoConfirmada) estado.innerText = 'Esperando la configuración del conductor';
});

socket.on('cargar-pregunta-actual', info => {
    configuracionJuegoConfirmada = Boolean(info.configuracionPartida.confirmada);
    const estadoPartida = info.estado || {};
    const esMiTurno = estadoPartida.turno === equipo;

    introduccionBloqueada = Boolean(estadoPartida.introduccionBloqueada);
    partidaBloqueada = Boolean(estadoPartida.juegoBloqueado);
    mostrarConfiguracionEquipo(info.configuracionEquipos, info.coloresEquipos, info.equiposListos);
    if (!ambosEquiposListos) return;

    boton.disabled = partidaBloqueada || introduccionBloqueada;
    boton.classList.toggle('ganador', esMiTurno);
    if (esMiTurno) {
        estado.innerText = 'Tu turno en TV';
        estado.style.color = colorEquipo;
    } else if (partidaBloqueada) {
        estado.innerText = 'El rival gano';
        estado.style.color = '#e74c3c';
    } else if (!configuracionJuegoConfirmada) {
        estado.innerText = 'Esperando la configuración del conductor';
    } else if (introduccionBloqueada) {
        estado.innerText = 'Presentación inicial en curso';
    } else {
        estado.innerText = 'Pulsador activo';
        estado.style.color = colorEquipo;
    }
});

cargarAvatares().catch(error => console.error(error));