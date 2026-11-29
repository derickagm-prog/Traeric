# GENESIS — Arquitectura

## Idea central

Un organismo de este universo **es un programa**. Su genoma es una secuencia de
instrucciones de un lenguaje interno (LOGOS) que ejecuta una máquina virtual
limitada. Al replicarse, el programa se copia con errores. Todo lo demás —
percibir, cazar, cooperar, comunicarse, recordar — son instrucciones que el
replicador primordial no usa y que solo aparecen si una mutación las introduce y
la selección las conserva.

No hay guion, ni niveles, ni capacidades que se desbloqueen con el tiempo. El
motor no contiene ninguna condición del tipo "en el ciclo N ocurre X".

## Capas

```
┌────────────────────────── navegador ──────────────────────────┐
│  React (paneles)        three.js (UniverseView)               │
│        │  useSim()              │  sim.onFrame()              │
│        └────────── src/ui/sim.ts (almacén del creador) ───────┤
│                         │ postMessage (protocol.ts)           │
│  ┌──────────────── Web Worker ────────────────┐   IndexedDB   │
│  │  sim.worker.ts → Universe (src/engine)     │  (storage.ts) │
│  └────────────────────────────────────────────┘               │
└───────────────────────────────────────────────────────────────┘
        el mismo src/engine corre en Node:
        pruebas (vitest) · experimentos · ejecución sin interfaz
```

| Módulo | Responsable | Qué hace |
|---|---|---|
| `src/engine/universe.ts` | GENESIS, CHRONOS, DARWIN, NEXUS | Leyes, ciclo, reproducción, mutación, especies, registro, intervenciones, instantáneas |
| `src/engine/opcodes.ts` | LOGOS | Lenguaje de instrucciones y genoma primordial |
| `src/engine/types.ts` | GENESIS | Modelo de datos: configuración, leyes, organismo, eventos, muestra, instantánea |
| `src/engine/rng.ts` | GENESIS | Azar determinista y serializable |
| `src/worker/` | CHRONOS, ATLAS | Reloj, velocidad, cuadros para la interfaz |
| `src/ui/sim.ts`, `storage.ts` | ATLAS, OBSERVER | Estado del creador, persistencia local |
| `src/ui/UniverseView.tsx`, `cosmos/` | COSMOS | Representación 3D |
| `src/ui/App.tsx`, `panels/` | OBSERVER | Pantalla de origen, dashboard, crónica, inspector, panel del creador |
| `tests/`, `scripts/experiment.ts` | VERITAS | Verificación de leyes y experimentos |
| `scripts/headless.ts` | ATLAS | El universo sigue existiendo sin navegador |

El motor no importa nada del DOM ni de Node. Por eso es determinista y se puede
probar: misma configuración y semilla, misma historia.

## Modelo de datos

- **Universo**: cuadrícula toroidal de `size × size` nodos. Cada nodo guarda
  energía libre (entero) y, opcionalmente, una señal (1–255) con caducidad y
  autor. Algunos nodos son **núcleos de procesamiento**: la energía libre se
  condensa sobre todo a su alrededor, lo que crea regiones ricas y pobres.
- **Reserva**: energía libre que todavía no está en ningún nodo.
- **Organismo**: posición, orientación, energía, edad, genoma (`Uint8Array`),
  puntero de instrucción, registros `r0` y `r1`, 4 celdas de memoria,
  genealogía (padre, fundador, generación, últimos 12 ancestros), contadores de
  cada acción física, libro de energía (comida, dada, recibida, robada, perdida)
  y las últimas 8 interacciones.
- **Especie**: conjunto de organismos con genoma idéntico (hash del genoma).
- **Evento** y **descubrimiento**: ver "Registro" más abajo.
- **Instantánea**: el estado completo, incluido el estado del generador de
  azar. Es JSON; es lo que se guarda, se exporta y se bifurca.

## Las leyes y dónde viven en el código

| Ley | Implementación |
|---|---|
| Existencia | Cada ciclo un organismo paga `upkeepBase + longitud/upkeepLenDiv + edad/senescence`. Además ocupa memoria: la suma de longitudes de genoma no puede superar `memoryCapacity`. |
| Energía | Toda instrucción cuesta. Pensar es barato (1 unidad cada `computePerEnergy` instrucciones); actuar es caro (`moveCost`, `attackCost`, `replBase + replPerInstr × longitud`…). |
| Conservación | La energía es entera y circula en un circuito cerrado: reserva → nodos → organismos → reserva. `totalEnergy()` debe ser igual a `expectedEnergy()` en cada ciclo; solo una intervención del creador puede cambiar el total, y queda contabilizada. |
| Causalidad | Cada acción modifica el estado de inmediato y de forma verificable; el orden de actuación sale del generador de azar del universo. |
| Reproducción | `REPLICATE` copia el genoma a un nodo vecino libre, entrega al hijo parte de la energía del padre y una copia de sus 4 celdas de memoria. |
| Mutación | Al copiar: sustitución por instrucción (prob. `mutationRate`), inserción, borrado y duplicación de un segmento. |
| Aprendizaje | En esta versión, mínimo y real: memoria de trabajo (`STORE`/`LOAD`) que persiste durante la vida y se hereda. No hay aprendizaje por refuerzo todavía (ver roadmap). |
| Percepción | Un organismo solo puede leer su nodo, el nodo de delante, quién hay delante (vacío / extraño / pariente), la señal de su nodo y su propia energía. |
| Autonomía | La conducta la decide únicamente el programa del organismo. El motor nunca elige por él. |
| Mortalidad | Sin energía, deja de existir. La energía que le quedara se queda en su nodo y su memoria se libera. |

Los valores numéricos están en `DEFAULT_LAWS` (`src/engine/types.ts`) y sus
rangos permitidos en `LAW_LIMITS`.

## Máquina virtual (LOGOS)

27 instrucciones: percepción (`SENSE_*`), acción (`MOVE`, `EAT`, `SHARE`,
`ATTACK`, `REPLICATE`, `EMIT`), control (`IF_Z`, `IF_NZ`, `IF_GT`, `RESTART`),
cálculo (`INC`, `DEC`, `ZERO`, `ADD`, `SWAP`, `RAND`, `LIT`) y memoria (`STORE`,
`LOAD`).

En cada ciclo un organismo ejecuta instrucciones hasta realizar **una** acción
física o agotar `stepBudget`. El genoma es circular.

Replicador primordial: `EAT · REPLICATE · RAND · IF_NZ · TURN_R · MOVE`. No
percibe nada.

## Seguridad y límites (GUARDIAN)

- El lenguaje no tiene ninguna instrucción que toque algo fuera del universo: no
  hay E/S, ni red, ni acceso a memoria arbitraria. Un genoma solo puede leer y
  escribir sus registros y los nodos adyacentes. No existe `eval` ni generación
  de código del anfitrión.
- Cada organismo ejecuta como máximo `stepBudget` instrucciones por ciclo, así
  que ningún genoma puede colgar la simulación.
- Límites globales: `maxPopulation`, `memoryCapacity`, `maxGenome`.
- Las leyes solo pueden cambiarse dentro de `LAW_LIMITS`.
- La simulación corre en un Web Worker, aislada del hilo de la interfaz.
- No se usa ningún servicio externo ni modelo de lenguaje, así que el
  presupuesto de llamadas a IA es cero por construcción.

## Tiempo (CHRONOS)

1 ciclo = 1 hora digital; 24 ciclos = 1 día; 365 días = 1 año. Las velocidades
"1 día humano = N años digitales" se convierten a ciclos por segundo. Son
objetivos: si el equipo no da más, la interfaz muestra la velocidad real.

El universo avanza mientras haya un proceso que lo ejecute: la pestaña del
navegador (en su Worker) o `npm run headless`. Si no hay ningún proceso, el
tiempo no pasa; la aplicación no simula el tiempo "perdido".

Puntos de restauración y universos alternativos son instantáneas: restaurar
reproduce exactamente el futuro original; bifurcar conserva el pasado y cambia
la fuente de azar a partir de ese instante.

## Registro (VERITAS)

- **Descubrimiento**: la primera vez que algo ocurre *de verdad* en el motor.
  Se registra en el punto del código donde sucede (por ejemplo, "primera
  comunicación" solo cuando un organismo lee una señal escrita por otro
  distinto). No se generan con texto libre ni con IA.
- **Evento**: origen, descubrimiento, linaje establecido, extinción, hito de
  población, colapso, intervención. Cada uno lleva `source: 'universe' |
  'creator'`, de modo que lo que hizo el creador nunca se confunde con lo que
  surgió solo.

## Decisiones

- **TypeScript en todo, sin servidor.** La primera versión no necesita backend:
  el motor corre en el navegador y en Node. Python, PostgreSQL, WebSockets y
  Docker quedan fuera hasta que haya algo que los justifique.
- **three.js directo**, sin React Three Fiber: la vista actualiza búferes
  instanciados a mano y no necesita reconciliación de React.
- **Energía entera.** Con flotantes la conservación solo se podría comprobar
  "aproximadamente".
- **Especie = genoma idéntico.** Es simple y exacto; agrupar por similitud
  queda para más adelante.

## Limitaciones conocidas (sin fingir)

- No hay conciencia ni se afirma. Hay autonomía, memoria, identidad y conducta
  simuladas.
- "Personalidad" es la proporción medida de cada acción; "objetivos
  individuales" no existen como estructura explícita en esta versión.
- No hay agentes con modelos de lenguaje (niveles 5 y 6 de la arquitectura de
  IA). Ver roadmap.
- Los organismos no pueden todavía construir estructuras persistentes ni
  máquinas dentro del universo; lo más cercano son las señales que dejan en los
  nodos.
- El mensaje del creador es una señal numérica. Los habitantes pueden leerla o
  no; que la "entiendan" depende de que la evolución le dé algún uso.
- Un organismo muerto no se puede inspeccionar, salvo el que estaba
  seleccionado al morir.
