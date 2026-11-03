# Backtest: favorita

1307 series · 1687 días · protocolo del sistema: ventana expansiva, 3 bloques de 60 días, sin fuga de información.

## Horizonte 7 días

| Método | WAPE | MAE | Sesgo |
|---|---|---|---|
| **Modelo (ensamble)** | **8.2 %** | 333.70 | 0.5 % |
| componente gbm | 7.8 % | 319.65 | 0.6 % |
| componente glm | 9.2 % | 376.19 | 0.5 % |
| promedio 28d | 8.8 % | 358.49 | 0.2 % |
| promedio 91d | 9.4 % | 382.76 | 1.5 % |
| mismo periodo año pasado | 14.4 % | 587.39 | -7.8 % |
| tsb intermitente | 9.3 % | 379.62 | 0.1 % |

Mejora de WAPE contra el mejor baseline (promedio 28d): **+6.9 %** · cobertura del intervalo 80 % fuera de muestra: 83.0 %

| Bloque | Periodo | Modelo | Mejor baseline del bloque |
|---|---|---|---|
| 1 | 2017-02-10 → 2017-04-10 | 8.3 % | promedio 28d 8.9 % |
| 2 | 2017-04-11 → 2017-06-09 | 8.3 % | promedio 91d 8.3 % |
| 3 | 2017-06-10 → 2017-08-08 | 7.9 % | promedio 28d 8.8 % |

| Tipo de demanda | Series | Modelo | Prom. 91 d | TSB |
|---|---|---|---|---|
| erratic | 342 | 7.7 % | 9.6 % | 7.6 % |
| intermittent | 64 | 34.8 % | 35.5 % | 34.4 % |
| lumpy | 65 | 55.8 % | 73.2 % | 53.2 % |
| smooth | 836 | 8.2 % | 9.3 % | 9.6 % |

## Horizonte 30 días

| Método | WAPE | MAE | Sesgo |
|---|---|---|---|
| **Modelo (ensamble)** | **6.3 %** | 1108.48 | 0.4 % |
| componente gbm | 6.3 % | 1104.54 | 1.3 % |
| componente glm | 7.0 % | 1230.62 | -0.5 % |
| promedio 28d | 6.2 % | 1084.49 | 0.6 % |
| promedio 91d | 6.5 % | 1135.20 | 1.9 % |
| mismo periodo año pasado | 12.0 % | 2107.17 | -7.7 % |
| tsb intermitente | 6.9 % | 1210.34 | 0.3 % |

Mejora de WAPE contra el mejor baseline (promedio 28d): **-2.2 %** · cobertura del intervalo 80 % fuera de muestra: 81.3 %

| Bloque | Periodo | Modelo | Mejor baseline del bloque |
|---|---|---|---|
| 1 | 2017-01-18 → 2017-03-18 | 6.4 % | promedio 28d 6.6 % |
| 2 | 2017-03-19 → 2017-05-17 | 5.8 % | promedio 91d 5.5 % |
| 3 | 2017-05-18 → 2017-07-16 | 6.8 % | promedio 28d 5.8 % |

| Tipo de demanda | Series | Modelo | Prom. 91 d | TSB |
|---|---|---|---|---|
| erratic | 342 | 7.6 % | 8.6 % | 6.2 % |
| intermittent | 63 | 24.3 % | 25.3 % | 24.4 % |
| lumpy | 66 | 58.0 % | 67.6 % | 56.4 % |
| smooth | 836 | 6.1 % | 6.1 % | 7.0 % |
