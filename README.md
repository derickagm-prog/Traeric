# GENESIS — The Digital Universe

Un simulador de existencia digital. Tú fijas las condiciones iniciales y las
leyes; lo que ocurra después no está escrito en ninguna parte.

Los habitantes son programas. Viven en una red de nodos, pagan energía por
existir y por cada instrucción que ejecutan, y se copian con errores. El primero
de todos solo sabe comer, copiarse y deambular.

## Ejecutar

```bash
npm install
npm run dev        # abre la dirección que imprime (por defecto http://localhost:5173)
```

Otros comandos:

```bash
npm test                 # pruebas de las leyes del universo
npm run experiment       # barrido de condiciones iniciales (ver docs/EXPERIMENTS.md)
npm run headless -- --file universes/mi-universo.json --tps 10
npm run build            # versión estática en dist/
```

`headless` mantiene un universo en marcha sin navegador y lo guarda en un
archivo que la aplicación puede importar.

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md): modelo de datos, leyes, máquina
  virtual, límites y limitaciones.
- [Roadmap](docs/ROADMAP.md): fases siguientes.
- [Experimentos](docs/EXPERIMENTS.md): resultados medidos.
