# Элементы редактора карты в SVG

Выгрузка глифов YaMapper и Народной карты для работы в Figma.
Сгенерировано из исходников репозитория; `currentColor` в файлах сохранён —
в Figma он открывается чёрным и остаётся перекрашиваемым вектором.

- `index.html` — превью с фильтром и копированием исходного SVG.
- `sheet.svg` — сводный лист всех глифов с подписями: импортируется в Figma одним объектом.

| Файл | Название | Роль | Источник |
|---|---|---|---|
| `app/go-to-service.svg` | Геосервисы | кнопка на карте | `lib/go_to_service_button.ts` |
| `app/go-to-split.svg` | Раздельный вид с Nakarte | кнопка на карте | `lib/go_to_split_button.ts` |
| `app/notes-notebook.svg` | Заметки (блокнот) | кнопка тулбара | `lib/notes_button.ts` |
| `app/polygon-upload.svg` | Загрузка полигона | кнопка тулбара | `lib/polygon_upload_button.ts` |
| `app/nspd-map.svg` | НСПД | кнопка тулбара | `lib/nspd/nspd_button.ts` |
| `app/upload-arrow.svg` | Стрелка «в Блокнот картографа» | глиф кнопки | `lib/nspd/dom_ui.ts` |
| `app/settings-gear.svg` | Настройки | кнопка в шапке редактора | `lib/settings_popup/icon.ts` |
| `app/notes-edit-pencil.svg` | Редактировать заметку | кнопка на карте | `lib/notes_panel/edit_button.ts` |
| `app/menu-grip.svg` | Ручка перетаскивания пункта меню | глиф списка | `lib/go_to/menu_dom.ts` |
| `app/group-chevron.svg` | Стрелка группы заметок | глиф списка | `components/notes_panel/GroupIcons.tsx` |
| `app/group-pencil.svg` | Карандаш группы заметок | глиф списка | `components/notes_panel/GroupIcons.tsx` |
| `app/cut-scissors.svg` | Разрез растительности / гидрографии | кнопка в тулбаре редактора | `lib/cut/button.ts` |
| `app/nudge-arrows.svg` | Сдвиг объекта стрелками | кнопка в тулбаре редактора | `lib/nudge/button.ts` |
| `nmaps/close.svg` | Закрыть панель | нативная иконка nk-icon_id_close | `components/Header.tsx` |
| `nmaps/commit-published.svg` | Правка опубликована | нативная иконка nk-icon_id_commit-* | `lib/nmaps_commit_state_icons.ts` |
| `nmaps/commit-approved.svg` | Правка одобрена (зелёная) | нативная иконка nk-icon_id_commit-* | `lib/nmaps_commit_state_icons.ts` |
| `nmaps/commit-pending.svg` | Правка на проверке (жёлтая) | нативная иконка nk-icon_id_commit-* | `lib/nmaps_commit_state_icons.ts` |
| `nmaps/commit-rejected.svg` | Правка отклонена (красная) | нативная иконка nk-icon_id_commit-* | `lib/nmaps_commit_state_icons.ts` |
| `nmaps/moderator.svg` | Модератор | нативная иконка nk-icon_id_moderator | `lib/nmaps_commit_state_icons.ts` |
| `nmaps/delete-small.svg` | Удалить объект из списка | нативная иконка nk-icon_id_delete-small | `lib/object_tracker/ui/object_row.ts` |
| `nmaps/reload.svg` | Обновить список | нативная иконка nk-icon_id_reload | `lib/object_tracker/ui/panel.ts` |
| `notes/kinds/point.svg` | Вид заметки: Точка | глиф строки списка | `components/notes_panel/NoteKindIcon.tsx` |
| `notes/kinds/line.svg` | Вид заметки: Линия | глиф строки списка | `components/notes_panel/NoteKindIcon.tsx` |
| `notes/kinds/polygon.svg` | Вид заметки: Полигон | глиф строки списка | `components/notes_panel/NoteKindIcon.tsx` |
| `notes/kinds/square.svg` | Вид заметки: Квадрат | глиф строки списка | `components/notes_panel/NoteKindIcon.tsx` |
| `notes/kinds/circle.svg` | Вид заметки: Круг | глиф строки списка | `components/notes_panel/NoteKindIcon.tsx` |
| `notes/builtin/map-pin.svg` | Иконка заметки: map-pin | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/flag.svg` | Иконка заметки: flag | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/home.svg` | Иконка заметки: home | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/building-2.svg` | Иконка заметки: building-2 | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/landmark.svg` | Иконка заметки: landmark | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/store.svg` | Иконка заметки: store | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/hospital.svg` | Иконка заметки: hospital | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/school.svg` | Иконка заметки: school | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/church.svg` | Иконка заметки: church | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/factory.svg` | Иконка заметки: factory | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/fuel.svg` | Иконка заметки: fuel | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/parking-square.svg` | Иконка заметки: parking-square | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/utensils.svg` | Иконка заметки: utensils | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/hotel.svg` | Иконка заметки: hotel | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/tree-pine.svg` | Иконка заметки: tree-pine | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/trees.svg` | Иконка заметки: trees | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/mountain.svg` | Иконка заметки: mountain | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/waves.svg` | Иконка заметки: waves | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/anchor.svg` | Иконка заметки: anchor | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/ship.svg` | Иконка заметки: ship | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/plane.svg` | Иконка заметки: plane | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/train-front.svg` | Иконка заметки: train-front | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/bus.svg` | Иконка заметки: bus | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/car.svg` | Иконка заметки: car | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/bike.svg` | Иконка заметки: bike | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/person-standing.svg` | Иконка заметки: person-standing | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/camera.svg` | Иконка заметки: camera | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/cross.svg` | Иконка заметки: cross | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/star.svg` | Иконка заметки: star | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/triangle-alert.svg` | Иконка заметки: triangle-alert | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/info.svg` | Иконка заметки: info | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/construction.svg` | Иконка заметки: construction | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/droplets.svg` | Иконка заметки: droplets | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/zap.svg` | Иконка заметки: zap | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/radio-tower.svg` | Иконка заметки: radio-tower | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/route.svg` | Иконка заметки: route | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/hammer.svg` | Иконка заметки: hammer | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/wrench.svg` | Иконка заметки: wrench | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/shield.svg` | Иконка заметки: shield | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/leaf.svg` | Иконка заметки: leaf | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `notes/builtin/fish.svg` | Иконка заметки: fish | глиф выбора иконки | `lib/notes/icons/builtin.ts` |
| `map/point-marker.svg` | Маркер точки (цвет заметки — заливка) | значок на карте | `lib/notes_layer/objects.ts` |
| `map/cluster-3.svg` | Кластер: 3 объектов | значок на карте | `lib/notes_layer/cluster_object.ts` |
| `map/cluster-12.svg` | Кластер: 12 объектов | значок на карте | `lib/notes_layer/cluster_object.ts` |
| `map/cluster-42.svg` | Кластер: 42 объектов | значок на карте | `lib/notes_layer/cluster_object.ts` |
| `map/cluster-128.svg` | Кластер: 128 объектов | значок на карте | `lib/notes_layer/cluster_object.ts` |
| `map/hatch/diagonal.svg` | Штриховка: diagonal | паттерн заливки | `lib/notes_layer/objects.ts` |
| `map/hatch/back-diagonal.svg` | Штриховка: back-diagonal | паттерн заливки | `lib/notes_layer/objects.ts` |
| `map/hatch/grid.svg` | Штриховка: grid | паттерн заливки | `lib/notes_layer/objects.ts` |
| `map/hatch/horizontal.svg` | Штриховка: horizontal | паттерн заливки | `lib/notes_layer/objects.ts` |
| `map/hatch/dots.svg` | Штриховка: точки | паттерн заливки | `lib/notes_layer/objects.ts` |

## Группы

- `app/` — наши элементы: кнопки тулбара и панели, глифы списков.
- `nmaps/` — нативные глифы редактора, воспроизведённые в коде дословно
  (закрытие, статусы правок, модератор, удаление, обновление). Цветные —
  потому что цвет зашит в самом редакторе.
- `notes/kinds/` — вид заметки в строке списка (точка, линия, полигон, квадрат, круг).
- `notes/builtin/` — 41 встроенных иконок заметок (lucide, ISC), viewBox 24×24.
- `map/` — значки, которые рисует карта: маркер точки, кластеры, тайлы штриховки.

## Как импортировать в Figma

1. Перетащите `sheet.svg` в файл — получите один фрейм со всеми глифами и подписями.
2. Либо перетащите нужные `.svg` из папок — каждый станет отдельным вектором
   с сохранёнными размерами.
3. Для цветных нативных иконок (`nmaps/commit-*`) заливки уже заданы;
   для контурных — цвет задаётся обводкой, `currentColor` = чёрный.

## Как пересобрать

Иконки — статика, выгруженная из исходников, а не отдельный источник правды.
После изменения глифа в коде:

```bash
pnpm design:icons
```

Скрипт `scripts/export_design_icons.mjs` заново читает инлайн-SVG из `lib/` и
`components/` и перезаписывает эту папку целиком.
