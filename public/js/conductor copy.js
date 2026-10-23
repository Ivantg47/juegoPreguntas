const socket = io();

// 🚀 NUEVO: Variables globales para controlar el temporizador invisible en segundo plano
let intervaloCronometro = null;
let temporizadorInvisible = null;
let tiempoRestante = 15; // Mismo límite de segundos
let relojPausado = false;
let strikeActualDeLaRonda = 1;
let preguntaActivaGlobal = null;

function enviarAccion(accion) {
    socket.emit('conductor-accion', { accion: accion });
}

function sumarPuntos(equipo, puntos) {
    socket.emit('conductor-accion', { accion: 'sumar_puntos', equipo: equipo, puntos: puntos });
}

function enviarStrike(numero) {
    socket.emit('conductor-accion', { accion: 'error_strike', cantidad: numero });
    console.log(`Enviado comando de strike con ${numero} X al servidor.`);
    
    // 🚀 NUEVO: Detenemos el temporizador ya que se acaba de registrar un strike
    limpiarTemporizadorStrike();

    let botonStrike = document.getElementById(`strike${numero}`);
    let botonStrike2 = document.getElementById(`strike${numero + 1}`);
    
    if (botonStrike && numero < 3) {
        botonStrike.disabled = true;
        setTimeout(() => {    
            // 🚀 CORRECCIÓN DE FLUJO: En el cara a cara el Strike 1 se bloquea, 
            // pero NO habilitamos el botón del Strike 2 inmediatamente hasta que el rival responda.
            // El servidor se encargará de reiniciar el reloj automáticamente al cambiar de luces.
            botonStrike2.disabled = false;
            strikeActualDeLaRonda = numero + 1;
            iniciarTemporizadorStrike();
        }, 2000);
    }

    if (numero === 3) {
        botonStrike.disabled = true;
        strikeActualDeLaRonda = 4; // Bloqueamos futuros strikes automáticos comunes
        const btnFalloRobo = document.getElementById('btn-fallo-robo');
        setTimeout(() => {
            if (btnFalloRobo) btnFalloRobo.style.display = 'block';
            // Nota: Aquí no se reinicia el reloj porque inicia el periodo de robo
        }, 2000);
    }
}

function finalizarRondaYAsignar(numeroEquipo) {
    // 🚀 NUEVO: Aseguramos apagar el reloj cuando la ronda se de por terminada
    limpiarTemporizadorStrike();
    socket.emit('conductor-accion', { accion: 'finalizar_ronda_puntos', equipo: numeroEquipo });
}

function revelarDesdeConductor(id, texto, puntos) {
    console.log(`Conductor solicita revelar respuesta: ID=${id}, Texto="${texto}", Puntos=${puntos}`);
    socket.emit('conductor-accion', { accion: 'revelar_respuesta', id: id, texto: texto, puntos: puntos });
    
    const botonPresionado = document.getElementById('btn-revelar-' + id);
    if (botonPresionado) {
        botonPresionado.disabled = true;
        botonPresionado.style.background = "#888"; 
        botonPresionado.innerText = "Revelado ✓";
    }

    // 🚀 AUTOMATISMO: Al dar una respuesta correcta, limpiamos el reloj y les damos otros 15 segundos frescos para la siguiente respuesta
    iniciarTemporizadorStrike();
}

function cambiarTriviaGlobal(idPregunta) {
    limpiarTemporizadorStrike(); // Paramos el reloj antes de forzar el cambio de trivia
    socket.emit('conductor-accion', { accion: 'cambiar_pregunta', id: idPregunta });
    socket.emit('conductor-accion', { accion: 'liberar_buzzer' });
}

function reiniciarPartidaCompleta() {
    if (confirm("¿Seguro que deseas reiniciar el juego? Se borrarán los puntos de ambos equipos y las preguntas se volverán a barajar al azar.")) {
        limpiarTemporizadorStrike(); // Paramos el reloj
        socket.emit('conductor-accion', { accion: 'reiniciar_todo_el_juego' });
    }
}

function declararFalloRobo() {
    if (confirm("¿El equipo rival falló su respuesta de robo? Se eliminarán los puntos acumulados y avanzará la ronda.")) {
        limpiarTemporizadorStrike(); // Apagamos por completo el reloj
        socket.emit('conductor-accion', { accion: 'fallo_robo_puntos' });
    }
}

function iniciarTemporizadorStrike() {
    limpiarTemporizadorStrike();
    relojPausado = false;
    tiempoRestante = 15; // Reinicia la cuenta limpia
    
    if (strikeActualDeLaRonda > 3) return;

    // Actualizamos el botón de pausa a su estado normal
    const btnPausa = document.getElementById('btn-pausa-reloj');
    if (btnPausa) { btnPausa.innerText = "⏸️ Pausar Tiempo"; btnPausa.style.background = "#e67e22"; }

    actualizarInterfazReloj();

    // 🚀 Cronómetro visual que descuenta segundo a segundo
    intervaloCronometro = setInterval(() => {
        if (!relojPausado) {
            tiempoRestante--;
            actualizarInterfazReloj();
            
            // Si el tiempo llega a cero, se dispara el strike automático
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
        // Si les quedan menos de 5 segundos, el texto cambia a rojo como alerta
        txtReloj.style.color = (tiempoRestante <= 5) ? "#e74c3c" : "#00ffcc";
        txtReloj.style.textShadow = (tiempoRestante <= 5) ? "0 0 15px #e74c3c" : "0 0 15px rgba(0,255,204,0.4)";
    }
}

// 🚀 NUEVA FUNCIÓN: Permite al conductor congelar el tiempo para deliberar una respuesta
function alternarPausaTemporizador() {
    const btnPausa = document.getElementById('btn-pausa-reloj');
    
    if (!intervaloCronometro) return; // Si el reloj no está corriendo, no hace nada

    relojPausado = !relojPausado;

    if (relojPausado) {
        console.log("⏱️ Tiempo pausado por el conductor para deliberación.");
        if (btnPausa) { btnPausa.innerText = "▶️ Reanudar Tiempo"; btnPausa.style.background = "#2ecc71"; }
    } else {
        console.log("⏱️ Tiempo reanudado.");
        if (btnPausa) { btnPausa.innerText = "⏸️ Pausar Tiempo"; btnPausa.style.background = "#e67e22"; }
    }
}

function revelarSiguienteOculta() {
    // 1. Verificación de seguridad: si no hay pregunta cargada, no hace nada
    if (!preguntaActivaGlobal || !preguntaActivaGlobal.respuestas) return;

    let seReveloAlguna = false;

    // 2. Recorremos las respuestas en orden (de la 1 a la 5)
    for (let index = 0; index < preguntaActivaGlobal.respuestas.length; index++) {
        const idBoton = index + 1;
        const botonIndividual = document.getElementById(`btn-revelar-${idBoton}`);

        // 🚀 Si el botón individual NO está deshabilitado, significa que está oculta en la TV
        if (botonIndividual && !botonIndividual.disabled) {
            const resp = preguntaActivaGlobal.respuestas[index];
            
            console.log(`🎬 Revelado de emergencia manual: Descubriendo respuesta oculta ${idBoton}`);
            
            // Reutilizamos tu función existente para mandarla a la TV y pintarla de gris en el panel
            revelarDesdeConductor(idBoton, resp.texto, resp.puntos);
            
            seReveloAlguna = true;
            break; // 🛑 Detiene el bucle inmediatamente para que SOLO revele una respuesta por clic
        }
    }

    // 3. Si ya no había ninguna respuesta oculta, le avisamos al conductor
    if (!seReveloAlguna) {
        alert("¡Ya se han revelado todas las respuestas de esta ronda en la televisión!");
    }
}

socket.on('cargar-pregunta-actual', (info) => {
    preguntaActivaGlobal = info.datos;
    if(document.getElementById('btn-fallo-robo')) {
        document.getElementById('btn-fallo-robo').style.display = 'none';
    }
    
    // 1. Mostrar título de la pregunta
    if (document.getElementById('conductor-titulo-pregunta')) {
        document.getElementById('conductor-titulo-pregunta').innerText = `${info.ronda} - "${info.datos.pregunta}"`;
    }
    
    // 2. Generar botones para revelar las respuestas reales
    const contenedorRespuestas = document.getElementById('conductor-botones-respuestas');
    if (contenedorRespuestas) {
        contenedorRespuestas.innerHTML = ""; 
        
        info.datos.respuestas.forEach((resp, index) => {
            const idBoton = index + 1;
            
            contenedorRespuestas.innerHTML += `
                <div class="renglon-respuesta-conductor">
                    <div class="col-respuesta-texto">
                        <strong>${idBoton}.</strong> ${resp.texto}
                    </div>
                    <div class="col-respuesta-puntos">
                        (${resp.puntos} pts)
                    </div>
                    <div class="col-respuesta-boton">
                        <button 
                            id="btn-revelar-${idBoton}" 
                            class="btn-revelar-tv" 
                            onclick="revelarDesdeConductor(${idBoton}, '${resp.texto}', ${resp.puntos})">
                            Revelar
                        </button>
                    </div>
                </div>
            `;
        });
    }

    // Al cambiar de ronda automáticamente, reactivamos los botones de strike para la nueva trivia
    for (let s = 1; s <= 3; s++) {
        const btnStrike = document.getElementById(`strike${s}`);
        if (`${s}` == 1) {
            if(btnStrike) btnStrike.disabled = false;
        } else {
            if(btnStrike) btnStrike.disabled = true;
        }
    }

    // 🚀 AUTOMATISMO: Reseteamos el estado de control de los strikes e iniciamos la cuenta regresiva para la nueva ronda
    strikeActualDeLaRonda = 1;
    iniciarTemporizadorStrike();

    // 3. Generar botones de navegación entre preguntas
    const contenedorNav = document.getElementById('navegacion-rondas');
    if (contenedorNav) {
        contenedorNav.innerHTML = "<strong>Navegación de Rondas: </strong>";
        const concluidas = info.concluidas || []; 

        for (let i = 0; i < info.total; i++) {
            const estaBloqueada = concluidas.includes(i);
            let estiloBoton = 'margin: 3px; padding: 5px 10px; cursor: pointer; border-radius: 4px;';
            
            if (i === info.numero) {
                estiloBoton += 'font-weight: bold; background: #ffd700; color: black;'; 
            } else if (estaBloqueada) {
                estiloBoton += 'background: #ccc; color: #777; cursor: not-allowed; text-decoration: line-through;'; 
            }

            contenedorNav.innerHTML += `
                <button 
                    onclick="cambiarTriviaGlobal(${i})" 
                    style="${estiloBoton}" 
                    ${estaBloqueada ? 'disabled' : ''}>
                    Ronda ${i + 1}
                </button>
            `;
        }
    }
});

socket.on('buzzer-activado', (datos) => {
    // Si el servidor activa un buzzer (ya sea por presión real o por rebote de fallo en cara a cara)
    // reiniciamos el reloj invisible para el capitán que toma el control
    iniciarTemporizadorStrike();
});