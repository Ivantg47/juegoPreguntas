# Banco de preguntas

Cada entrada de [preguntas.json](preguntas.json) contiene `categoria`, `pregunta`
y `respuestas` (objetos con `texto` y `puntos`). Usa el mismo nombre de categoria
en todas las preguntas que pertenezcan a ella; no agregues espacios al inicio
o al final. El combo del conductor obtiene automaticamente todas las categorias
del banco y la cantidad disponible en cada una.

El banco incluye `100 mexicanos dijeron` (20 preguntas), `Sabores de México`,
`Deportes y juegos`, `Viajes y paseos`, `Cine y entretenimiento`,
`Hogar y vida diaria` y `Naturaleza y animales` (15 preguntas cada una). Cada pregunta tiene
cinco respuestas que suman 100 puntos. Son puntajes orientativos para el juego,
no resultados de encuestas oficiales.

En cada partida el conductor elige primero la categoria y la cantidad en dos
listas desplegables. La segunda ofrece los numeros del 1 al total de esa
categoria. Hay dos opciones adicionales:

- **Categoría aleatoria:** al confirmar se sortea un solo tema entre los que
  tienen suficientes preguntas. El conductor ve el tema elegido. Por ejemplo,
  con el banco actual pueden salir todos los temas si pides 15 preguntas,
  pero solo `100 mexicanos dijeron` si pides 20.
- **Mezclar todas las categorías:** permite elegir hasta las 110 preguntas del
  banco. Los temas se recorren en orden aleatorio, tomando una pregunta por
  tema en cada vuelta y omitiendo los temas agotados.

Al confirmar, la vista de configuracion se sustituye por los
controles del juego. Se eligen preguntas al azar sin repetir. La
presentacion requiere tambien que ambos equipos y el tablero esten listos.
La animacion de inicio muestra el tema elegido (el tema sorteado si es aleatorio,
o `Mezclar todas las categorías`) y el numero total de rondas.
La configuracion no puede cambiarse sin reiniciar; el reinicio manual o automatico
conserva la seleccion como sugerencia, pero exige confirmarla nuevamente.
Al terminar la partida, el tablero presenta los nombres, avatares y puntos
de ambos equipos. Destaca al ganador o anuncia el empate y muestra la cuenta
regresiva hasta el reinicio. Con movimiento reducido, el resultado se muestra
sin animaciones ni confeti.

Ejecuta las pruebas con `npm test`.

La conexion serial esta activa en COM3 a 115200 baudios. Los pulsadores web
siguen funcionando y las pruebas simulan Arduino sin abrir un puerto real.
Consulta [la guia de integracion serial](../README.md#integracion-serial)
para configurar el puerto y revisar el protocolo de mensajes.
