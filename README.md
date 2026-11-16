# Flying Vagabond

Браузерная игра про полёт. Шаг 1 — лётное ядро: лёгкий самолёт Trainer, остров с аэродромом, честная физика и ползунок «Реализм».

## Запуск

Нужен Node.js 22 или новее.

```
npm install
npm run dev
```

Открыть `http://127.0.0.1:8157`.

## Команды

| Команда                | Что делает                                                               |
| ---------------------- | ------------------------------------------------------------------------ |
| `npm run dev`          | локальный сервер с игрой                                                 |
| `npm run build`        | готовая сборка в `packages/client/dist` (статические файлы)              |
| `npm test`             | автотесты ядра, помощников, сверка с лётным руководством, полёт по кругу |
| `npm run validate`     | таблица сверки с руководством                                            |
| `npm run pattern`      | тест-пилот облетает круг, телеметрия в CSV                               |
| `npm run test:browser` | взлёт в настоящем браузере (нужен запущенный `npm run dev`)              |
| `npm run lint`         | проверка кода                                                            |

## Что где лежит

```
packages/flight-core   физика: без рендера, работает в браузере и в Node
packages/client        рендер (three.js), управление, приборы, звук, панель разработчика
data/aircraft          самолёт (все числа с источниками)
data/presets           пресеты реализма
data/airfields         аэродром
data/surfaces.json     трение поверхностей
tools/testpilot        автопилот, сверка с руководством, полёт по кругу
tools/browser          браузерные тесты и скриншоты
tools/bench            сравнение движков (контрольная точка 1)
docs                   исследование, решения, описание модели, отчёт, backlog
assets                 лицензии ассетов
```

## Документы

- [docs/report-step1.md](docs/report-step1.md) — отчёт: что сделано, как тестировать, замеры, рычаги
- [docs/validation-step1.md](docs/validation-step1.md) — сверка с лётным руководством
- [docs/physics-model.md](docs/physics-model.md) — как устроена модель полёта
- [docs/physics-sources.md](docs/physics-sources.md) — источники чисел и все подгонки
- [docs/adr-0001-stack.md](docs/adr-0001-stack.md) — выбор движка
- [docs/research.md](docs/research.md) — исследование
- [docs/backlog.md](docs/backlog.md) — найдено, не сделано
