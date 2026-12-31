// Menus are plain data, so the page and the headset panel always match.
//   link    opens another page        act     does something straight away
//   tile    half-width link           stat    half-width reading
//   toggle  on or off                 step    less, value, more
//   pick    one of a few choices      chips   a line of short readings
//   head    section title             note    a paragraph
// Optional extras on any row: icon, tint, sub, tag (short text on the right),
// fill (0 to 1) with a tone, quick (a second button) and off (looks locked).
export function sheet() {
  const rows = []
  const add = (kind, label, fn, extra) => {
    const row = { kind, label, fn, sub: '', style: '', ...extra }
    rows.push(row)
    return row
  }
  const step = (label, value, less, more, extra) => add('step', label, more, { ...extra, value, less, more })
  return {
    rows,
    link: (label, fn, extra) => add('link', label, fn, extra),
    act: (label, fn, extra) => add('act', label, fn, extra),
    tile: (label, fn, extra) => add('tile', label, fn, extra),
    stat: (label, extra) => add('stat', label, null, extra),
    head: (label) => add('head', label),
    note: (label, extra) => add('note', label, null, extra),
    chips: (items) => add('chips', '', null, { items: items.filter(Boolean) }),
    toggle: (label, on, set, extra) => add('toggle', label, () => set(!on), { ...extra, on: !!on }),
    step,
    // A stepper over a fixed list. Values between two entries move to the nearest one.
    dial(label, value, list, set, extra = {}) {
      const { unit = '', text = value + unit, ...rest } = extra
      const down = list.findLast((v) => v < value),
        up = list.find((v) => v > value)
      return step(
        label,
        text,
        down === undefined ? null : () => set(down),
        up === undefined ? null : () => set(up),
        rest,
      )
    },
    pick: (label, options, value, set, extra) =>
      add('pick', label, null, {
        ...extra,
        options: options.map(([key, text]) => ({ text, on: key === value, fn: () => set(key) })),
      }),
  }
}
// Tiles and readings sit two to a line. One left over takes the whole line.
export function spans(rows) {
  const half = (r) => r?.kind === 'tile' || (r?.kind === 'stat' && r.style !== 'wide')
  let run = 0
  return rows.map((r, i) => {
    if (!half(r)) {
      run = 0
      return 2
    }
    run++
    return run % 2 && !half(rows[i + 1]) ? 2 : 1
  })
}
// What a player can see. Used to skip redraws when nothing visible changed.
// `steps` is how finely a bar is told apart. A headset asks for coarse ones, as
// each new picture of a menu has to be sent to the graphics card.
export const visible = (rows, steps = 200) =>
  rows.map(
    ({
      kind,
      label,
      sub,
      style,
      icon,
      tint,
      tag,
      fill,
      tone,
      quick,
      off,
      on,
      value,
      less,
      more,
      options,
      items,
      chosen,
    }) => [
      kind,
      label,
      sub,
      style,
      icon,
      tint,
      tag,
      fill === undefined ? '' : Math.round(fill * steps),
      tone,
      quick?.label,
      off,
      on,
      value,
      !less,
      !more,
      options?.map((o) => [o.text, o.on]),
      items,
      chosen,
    ],
  )
// Every control on a row, so a pointer, a finger or a key can press the right part.
export function press(row, part) {
  if (!row) return false
  const fn =
    part === 'quick'
      ? row.quick?.fn
      : part === 'less'
        ? row.less
        : part === 'more'
          ? row.more
          : typeof part === 'number'
            ? row.options?.[part]?.fn
            : row.fn
  if (!fn) return false
  fn()
  return true
}
