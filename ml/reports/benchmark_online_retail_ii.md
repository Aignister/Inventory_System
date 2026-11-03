# Backtest: online_retail_ii

1039 series · 738 días · protocolo del sistema: ventana expansiva, 3 bloques de 60 días, sin fuga de información.

## Horizonte 7 días

| Método | WAPE | MAE | Sesgo |
|---|---|---|---|
| **Modelo (ensamble)** | **65.2 %** | 38.53 | -2.8 % |
| componente gbm | 65.5 % | 38.66 | 0.2 % |
| componente glm | 66.2 % | 39.09 | -5.9 % |
| promedio 28d | 67.7 % | 40.01 | -5.3 % |
| promedio 91d | 66.1 % | 39.05 | -11.2 % |
| mismo periodo año pasado | 104.6 % | 61.75 | 26.4 % |
| tsb intermitente | 66.2 % | 39.11 | -5.6 % |

Mejora de WAPE contra el mejor baseline (promedio 91d): **+1.3 %** · cobertura del intervalo 80 % fuera de muestra: 77.1 %

| Bloque | Periodo | Modelo | Mejor baseline del bloque |
|---|---|---|---|
| 1 | 2011-06-05 → 2011-08-03 | 66.2 % | tsb intermitente 70.1 % |
| 2 | 2011-08-04 → 2011-10-02 | 69.2 % | promedio 91d 67.6 % |
| 3 | 2011-10-03 → 2011-12-01 | 61.6 % | tsb intermitente 61.4 % |

| Tipo de demanda | Series | Modelo | Prom. 91 d | TSB |
|---|---|---|---|---|
| erratic | 144 | 53.8 % | 52.5 % | 54.7 % |
| lumpy | 895 | 73.8 % | 76.3 % | 74.8 % |

## Horizonte 30 días

| Método | WAPE | MAE | Sesgo |
|---|---|---|---|
| **Modelo (ensamble)** | **47.6 %** | 116.22 | -1.5 % |
| componente gbm | 47.4 % | 115.63 | 1.4 % |
| componente glm | 49.4 % | 120.66 | -4.4 % |
| promedio 28d | 52.7 % | 128.68 | -7.3 % |
| promedio 91d | 49.6 % | 121.06 | -11.1 % |
| mismo periodo año pasado | 74.4 % | 181.61 | 27.4 % |
| tsb intermitente | 50.7 % | 123.77 | -7.7 % |

Mejora de WAPE contra el mejor baseline (promedio 91d): **+4.0 %** · cobertura del intervalo 80 % fuera de muestra: 74.8 %

| Bloque | Periodo | Modelo | Mejor baseline del bloque |
|---|---|---|---|
| 1 | 2011-05-13 → 2011-07-11 | 45.9 % | promedio 91d 50.3 % |
| 2 | 2011-07-12 → 2011-09-09 | 47.5 % | promedio 91d 47.5 % |
| 3 | 2011-09-10 → 2011-11-08 | 48.8 % | tsb intermitente 50.3 % |

| Tipo de demanda | Series | Modelo | Prom. 91 d | TSB |
|---|---|---|---|---|
| erratic | 145 | 38.0 % | 36.8 % | 41.8 % |
| lumpy | 894 | 54.4 % | 58.7 % | 57.0 % |
