# FLOW — Primer informe de resultados (MVP, 29-nov-2026)

> **Naturaleza de estos resultados.** Todo lo que sigue son **salidas de simulación (SUMO)** sobre geometría vial
> **real** (OpenStreetMap) y demanda **sintética** — calibrada solo en nivel agregado y reparto direccional con
> datos **reales** de FDOT 2025 (versión v0). No son mediciones de tráfico real en Miami. Ninguna estrategia ha
> sido validada todavía (ver §4).

## 1. Qué se construyó
* **Gemelo digital del Homestead Extension of Florida's Turnpike (SR 821)** importado de OSM: Nivel 2 = 76,3 km
  (Florida City – empalme con la Turnpike principal en Miami Gardens/Miramar), 70 entradas y 80 salidas reales
  (SW 312 St, SW 288 St, Quail Roost Dr, SW 152 St, SR 874, SW 88 St, SW 8 St, SR 836, NW 12 St, NW 41 St, Okeechobee Rd,
  I-75, NW 57 Ave, University Dr…), 1 609 pares origen-destino enrutables. Nivel 1 = tramo de Kendall (16,8 km).
* Simulación microscópica en **Eclipse SUMO 1.28** (Krauss + LC2013), 6 perfiles de conductor × 4 clases de vehículo.
* Políticas P0–P5, filtro de seguridad SENTINEL con restricciones duras, auditoría anti-manipulación, comparación
  A/B con **población idéntica**, control placebo, CIs bootstrap pareados, equidad por grupo, Discovery Engine,
  Knowledge Base con citas, Learning Lab (optimización bayesiana con restricciones) y PPO, emulador FLOW Drive y
  plataforma web (centro de control con realidades A/B sincronizadas).

## 2. Hallazgos sobre datos reales
* **FDOT 2025 AADT** en HEFT: de 52 600 veh/día (Florida City) a **245 200 veh/día** (millas 16–18, Kendall).
  Con K ≈ 9 % y D ≈ 56 %: ≈ 12 400 veh/h en la dirección pico en Kendall.
* Calibración v0: demanda agregada de hora pico ≈ **7,7 veh/s (L1)** y **≈ 15,3 veh/s (L2)**. La demanda base
  del encargo (2 veh/s) corresponde a tráfico **fuera de hora pico** para este corredor.

## 3. Resultados experimentales (motor v2, efectos robustos vs. media de dos realizaciones convencionales)
| demanda | grupo | resultado principal | estado |
|---|---|---|---|
| 2 veh/s (base), validación, 5 escenarios | `bench_l1_r2` | P3 cooperación en incorporaciones −0,79 % [−1,41; −0,17] @10 % y −0,78 % @50 %; P1 y P4 vetados por frenado de emergencia (+30 % y +79 %); P2 nulo | P3 *supported* → **no replicado** |
| 2 veh/s, **test** (10 escenarios nunca usados) | `bench_l1_r2_test` | P3: +0,09 % [−0,15; +0,41] @10 %, +0,13 % @50 %; frenado de emergencia +43 % ✱ @50 % | **nulo** — el efecto de validación era un falso positivo |
| 4 veh/s (congestión), validación | `bench_l1_r4` | Todas las estrategias nulas; ruido placebo ±3,5 % | nulo |
| **Pico calibrado FDOT v0** (7,73 veh/s), validación | `bench_l1_peak` | **P1 armonización @10 %: −1,33 % [−2,03; −0,63]** y **P3 @10 %: −1,28 % [−2,50; −0,05]**, ambos más allá del ruido; P1 @25 %: frenado de emergencia +31 % ✱ (veto) | preliminar — requiere confirmación en test |

### Patrones observados (hipótesis, no conclusiones)
* **H-1 "punto dulce de baja adopción":** en los tres niveles de demanda, el 10 % de adopción rinde igual o mejor
  que el 25–50 %. Más cobertura = más instrucciones = más perturbaciones (cambios de carril +2…+5 % ✱, frenadas).
* **H-2:** las recomendaciones son en sí mismas perturbaciones; el objetivo de diseño para P5 es **menos
  instrucciones, mejor sincronizadas**, no más.
* La variabilidad caótica de SUMO bajo congestión (placebo ≈ ±1…3,5 %) es del mismo orden que los efectos buscados.

### Learning Lab (primer ciclo autónomo)
12 ensayos de optimización bayesiana con restricciones (L1, 2 veh/s, 10 % de adopción): **11 rechazados por
SENTINEL** (frenado de emergencia +39…+101 %), incluidos los parámetros P4 diseñados a mano; el único candidato
factible en entrenamiento **falló en validación** (+33 % frenado de emergencia; efecto −0,31 % no significativo).
**No se seleccionó ninguna política P5.** El modo de fallo dominante de las recomendaciones simuladas es el aumento
de frenadas de emergencia — es la prioridad de investigación siguiente.

## 4. Qué NO se puede afirmar
* Que FLOW mejore el tráfico real. No hay validación con datos de campo ni pruebas en vía pública.
* Que alguna estrategia esté validada: la única candidata llevada al conjunto de test (P3 a 2 veh/s) **no se replicó**.
* Que los porcentajes de adopción, aceptación o perfiles representen a la población de Miami (son supuestos).

## 5. Lecciones metodológicas incorporadas al sistema
1. **Control placebo** obligatorio y efectos contra ≥ 2 realizaciones convencionales.
2. Sin intervalos de confianza con n < 3 (evita falsa certeza).
3. Estados de descubrimiento: *supported* (validación) ≠ *validated* (test); vínculo automático "no replicado".
4. Las instrucciones se revalidan al ejecutarse (motor v2) — corrigió un fallo nativo de libsumo cuya causa era
   una instrucción de carril obsoleta ejecutada a 2,9 m de un cruce.

## 6. Próximos experimentos propuestos
1. Análisis de potencia → réplicas por escenario (≥ 3 semillas SUMO) y ≥ 15–20 escenarios.
2. Confirmación en **test** de P1 y P3 al 10 % en pico calibrado; barrido fino de adopción 1–15 %.
3. Calibración de la estructura OD (IPF contra los 20 segmentos y 119 rampas de FDOT).
4. Benchmarks en Nivel 2 (HEFT completo) en hora pico; robustez ante latencia/pérdida/GPS.
5. Learning Lab con objetivo "mínimas instrucciones" y PPO a escala.

Fuentes: `reports/bench_l1_*.md`, `discoveries/D-0001…D-0011`, `EXPERIMENT_LOG.md`, `DATA_SOURCES.md`.
