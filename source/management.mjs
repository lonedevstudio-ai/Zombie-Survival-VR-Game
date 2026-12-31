// Every settlement menu. Pages are described as rows and drawn elsewhere, so
// the phone, the desktop and the headset always offer the same controls.
import {
  atTime,
  residents,
  capacity,
  adultAge,
  suitability,
  space,
  stages,
  lifeStage,
  remaining,
} from './chronicle.mjs'
import {
  levels,
  sectors,
  resources,
  title,
  wallNames,
  names,
  describe,
  forts,
  JOIN,
  daytime,
  holds,
  likely,
  mealsIn,
  fed,
} from './economy.mjs'
import { armed, carrying, hands, guns, armour } from './kit.mjs'
import { fresh, outlook } from './mindset.mjs'
import { roman, studies, branches, professions, installations, slug, thresholds } from './catalog.mjs'
import {
  spec,
  needs,
  lock,
  skill,
  rankName,
  staff,
  cap,
  seats,
  operational,
  wallHP,
  busy,
  result,
  count,
  incoming,
  beds,
  population,
  groupOf,
  unwell,
  boost,
  present,
  efficiency,
  homeOf,
  charter,
  holding,
  mostBuildings,
  LEARNED,
  studied,
} from './rules.mjs'
import { nextStep, warnings, status, profile, plural, fighters, minutesOf } from './advice.mjs'
import { trades, paints, css, goodIcon } from './glyphs.mjs'
import { sheet } from './rows.mjs'
import { kindOf } from './harvest.mjs'
import { worth, scarcity, spoils, cooling, danger, riskName, LIGHT, KEEPS } from './trade.mjs'
import { load } from './town.mjs'

const priorities = [
  [1, 'Low'],
  [2, 'Normal'],
  [3, 'Essential'],
]
const priorityName = (n) => priorities[n - 1][1]
const pupil = (branch) => sectors.find((f) => f.branch === branch)
// Everything one study brings, in words.
function brings(r) {
  const n = r.rank + 1,
    f = sectors[r.sector]
  return [
    r.branch === 'construction' && n < 5 && wallNames[n] + ' walls',
    r.branch === 'equipment' && n < 5 && 'Longer reach for guns',
    r.key === 'medicine2' && 'Fewer bites turn bad',
    r.branch === 'training' && 'Courses to rank ' + roman[n],
    ...f.recipes.filter((a) => a.rank === n).map((a) => a.label),
    'Rank ' + roman[n] + ' here',
    'Work ' + percent(LEARNED) + ' faster',
  ].filter(Boolean)
}
// Sixty-six goods are easier to find in a handful of familiar groups.
const groups = [
  ['Food and water', ['food', 'water']],
  ['Building materials', ['wood', 'stone', 'metal']],
  ['Medicine', ['medical']],
  ['Weapons and defence', ['weapon', 'ammo', 'shield', 'bell']],
  ['Tools, power and parts', ['craft', 'power']],
  ['Everything else', ['research', 'bed', 'stores']],
]
const percent = (n) => Math.round(n * 100) + '%'
const share = (j) => (j.total ? Math.min(1, j.done / j.total) : 0)
// Counts down in fives until the end, so that a menu is not redrawn every second.
const soon = (n) => (n > 10 ? Math.ceil(n / 5) * 5 : Math.max(1, Math.ceil(n))) + 's'
const progress = (j) =>
  j.evacuated
    ? 'Paused for safety, ' + Math.floor(100 * share(j)) + '% saved'
    : j.stalled ||
      (!j.arrived ? 'On the way' : !j.total ? j.label : 'About ' + soon((j.total - j.done) / 10) + ' left')
const opIcon = (op) =>
  op.startsWith('town:')
    ? charter[op.slice(5)].icon
    : /^(wall|repair)/.test(op)
      ? 'wall'
      : /^fit:/.test(op)
        ? 'shield'
        : /^sector/.test(op)
          ? trades[+op.slice(6)]
          : /^(study|research)/.test(op)
            ? 'research'
            : /^train/.test(op)
              ? 'school'
              : {
                  clear: 'zombie',
                  scavenge: 'scavenge',
                  strip: 'scavenge',
                  claim: 'claim',
                  hide: 'shelter',
                  guard: 'shield',
                  bed: 'bed',
                  nursery: 'family',
                  residence: 'shelter',
                  school: 'school',
                  crate: 'stores',
                }[op] || 'craft'

// Along the top of every Settlement page, so any of them is one press away.
const tabs = [
  ['overview', 'Home', 'map'],
  ['crew', 'Survivors', 'people'],
  ['total', 'Stores', 'stores'],
  ['routes', 'Routes', 'route'],
  ['sites', 'Buildings', 'shelter'],
]
// What everybody asks about first, always in the same place even when it is nil.
const essentials = ['Food', 'Water', 'Medicine', 'Wood', 'Stone', 'Metal']

// Pages that are lists. A headset keeps one open beside whatever was chosen from it.
export const lists = new Set(['crew', 'total', 'sites', 'routes', 'research', 'groups', 'arms', 'history'])
// Which tab each kind of trouble is found under.
const tabOf = (a) =>
  a.who !== undefined || a.page === 'arms'
    ? 'crew'
    : a.id !== undefined
      ? 'sites'
      : a.page === 'total'
        ? 'total'
        : ''

export function management({ refresh, select, go, send, tab }) {
  let stack = []
  // From a building, a tab starts the settlement pages afresh.
  tab ??= (pages) => {
    go('overview')
    stack = pages
    refresh()
  }
  const reset = (pages = []) => (stack = pages)
  function open(page, data = {}) {
    stack.push({ page, data })
    refresh()
  }
  function back() {
    if (!stack.length) return false
    stack.pop()
    refresh(true)
    return true
  }
  function render({ s, id, mode, tick, near, buildings, health, xr }) {
    const view = stack.at(-1) || { page: mode, data: {} },
      { page, data } = view
    const q = s.sites[id],
      f = sectors[q?.sector],
      j = busy(s, id)
    const owned = s.sites.flatMap((v, i) => (v.owned ? [i] : []))
    const here = (i) => title(i, s.sites[i])
    const ui = sheet()
    let h = '',
      desc = '',
      foot = '',
      icon,
      tint,
      who = -1,
      lit = null
    const edit = (obj, d) => {
      Object.assign(obj, d)
      refresh()
    }
    const act = (op, more = {}, up = false) => {
      send({ op, id, ...more })
      if (up) back()
    }
    const link = (label, page, extra, d = {}) => ui.link(label, () => open(page, d), extra)
    const tile = (label, page, extra, d = {}) => ui.tile(label, () => open(page, d), extra)
    // Go straight to whatever a warning or a suggestion is about.
    const jump = (a) => {
      if (a.who !== undefined) return open('person', { who: a.who })
      if (a.id === undefined) return a.page && open(a.page)
      select(a.id)
      if (a.page) open(a.page)
    }
    // Whose news it is, or where, so that it can be opened from the diary.
    const subject = (line) => {
      const who = names.findIndex((n, i) => s.hp[i] > 0 && new RegExp('\\b' + n + '\\b').test(line))
      const id = s.sites.findIndex((q, k) => line.includes(here(k)))
      return id >= 0 ? { id } : who >= 0 ? { who } : null
    }
    // Say what a job uses, what it gives and how long it takes, in that order.
    const summary = (r) => {
      const uses = describe(r.cost),
        makes = !r.finds && describe(r.out),
        effect = !makes && !r.finds && result(r)
      return [
        uses && 'Uses ' + uses,
        r.finds && 'Likely finds: ' + r.finds,
        makes && 'Makes ' + makes,
        effect,
        r.sec && r.sec + ' seconds',
      ]
        .filter(Boolean)
        .join('. ')
    }
    const order = { amount: 1, priority: 2, target: 0, repeat: false }
    // straight: one press starts it. Otherwise a press opens the details and
    // Start appears beside anything that could begin right now.
    const job = (op, { straight = false, style = '' } = {}) => {
      const r = spec(s, id, op)
      if (!r) return
      const shut = lock(s, id, op, r),
        need = needs(s, id, op, r),
        mark = op.startsWith('recipe') ? goodIcon(Object.keys(r.out)[0]) : opIcon(op)
      const join = op === 'wall' && !q.wall && near[id].some((k) => s.sites[k].wall)
      const details = () => open('order', { op, ...order })
      if (shut) return ui.link(r.label, details, { sub: shut, icon: 'lock', off: true })
      if (straight && !need)
        return ui.act(r.label, () => act(op), {
          sub: summary(r) + (join ? '. Joins the walls next door' : ''),
          icon: mark,
          style,
        })
      return ui.link(r.label, details, {
        sub: need || summary(r),
        icon: mark,
        style: need ? '' : style,
        quick: need ? null : { label: 'Start', fn: () => act(op, { ...order }) },
      })
    }
    const ready = (op) => {
      const r = spec(s, id, op)
      return !r ? 3 : lock(s, id, op, r) ? 2 : needs(s, id, op, r) ? 1 : 0
    }
    // What can start now comes first, then what is waiting, then what is locked.
    const jobs = (ops) => {
      const sorted = [[], [], []]
      for (const op of ops) sorted[ready(op)]?.push(op)
      const used = sorted.filter((a) => a.length).length
      sorted.forEach((list, i) => {
        if (!list.length) return
        if (used > 1) ui.head(['Ready to start', 'Waiting for something', 'Not unlocked yet'][i])
        for (const op of list) job(op)
      })
    }
    const crew = (id) =>
      staff(s, id)
        .map((k) => names[k])
        .join(', ')
    const loadout = (i) => {
      const text = carrying(s.crew[i].kit)
      return text ? text[0].toUpperCase() + text.slice(1) : 'Nothing. They pick up weapons at your bases'
    }
    const assignment = (i) => (s.crew[i].home < 0 ? 'Field crew' : here(s.crew[i].home))
    const work = (i) => {
      if (!s.hp[i]) return 'Lost'
      const j = s.jobs[i],
        doing = unwell(s, i)
          ? health(i)
          : !j
            ? 'Free'
            : j.op === 'standby'
              ? 'On station at ' + here(j.id)
              : j.op === 'gather'
                ? j.label
                : j.op === 'trade'
                  ? j.cargo
                    ? 'Taking ' + slug(j.good).toLowerCase() + ' to ' + here(j.to)
                    : 'Fetching ' + slug(j.good).toLowerCase() + ' from ' + here(j.id)
                  : j.label + ' at ' + here(j.id)
      return [s.crew[i].intent, doing].filter(Boolean).join('. ')
    }
    // Only once a meal is overdue. The rest of the time the bars say enough.
    const cravings = (i) =>
      [fed(s.crew[i].meal, tick) < 0.45 && 'hungry', fed(s.crew[i].drink, tick) < 0.45 && 'thirsty']
        .filter(Boolean)
        .join(' and ')
        .replace(/^./, (a) => a.toUpperCase())
    const tone = (hp) => (hp > 70 ? 'good' : hp > 35 ? 'warn' : 'bad')
    const member = (i) =>
      link(
        names[i] + ', ' + s.crew[i].role + ' ' + roman[skill(s.crew[i], s.crew[i].role)],
        'person',
        {
          sub: [cravings(i), work(i)].filter(Boolean).join('. '),
          icon: 'people',
          tag: s.hp[i] + ' HP',
          fill: s.hp[i] / 100,
          tone: tone(s.hp[i]),
        },
        { who: i },
      )
    // The village works this out for its routes. Before there is one, from the map.
    const peril = (r) =>
      r.risk ??
      danger(
        Math.hypot(buildings[r.id].x - buildings[r.to].x, buildings[r.id].y - buildings[r.to].y),
        daytime(tick, s.clockOffset).night,
      )
    const blankRoute = (id) => ({
      id,
      to: -1,
      good: 'Wood',
      priority: 2,
      target: 6,
      once: false,
      vehicle: true,
      who: -1,
    })
    const routes = s.routes.filter((r) => id < 0 || [r.id, r.to].includes(id))
    const clusters = forts(s.sites, near)
    const power = (q) =>
      q.off
        ? 'Switched off'
        : q.sector === 8
          ? q.supply + ' kW made, ' + q.spare + ' spare, ' + q.charge + ' stored'
          : q.demand
            ? q.powered
              ? q.demand + ' kW from ' + here(q.source)
              : 'Needs ' + q.demand + ' kW'
            : 'No power needed'
    const defend = (q) =>
      wallNames[q.wall] +
      (q.wall ? ' walls, ' + Math.ceil(q.integrity) + ' of ' + wallHP(q) + ' strength' : '')
    // One building in a list, with its own icon, colour and live progress.
    const place = (i, sub, extra) => {
      const p = profile(s, i)
      return ui.link(p.title, () => select(i), {
        icon: p.icon,
        tint: p.tint,
        sub: sub ?? p.line,
        tag: p.rank,
        tone: p.tone,
        ...(p.job?.total ? { fill: share(p.job), tone: p.tone || 'good' } : {}),
        ...extra,
      })
    }
    const goods = (list, draw) => {
      for (const [name, icons] of groups) {
        const some = list.filter((k) => icons.includes(goodIcon(k)))
        if (!some.length) continue
        ui.head(name)
        some.forEach(draw)
      }
    }
    switch (page) {
      case 'overview': {
        const now = status(s, tick),
          step = nextStep(s, near, buildings)
        h = 'Settlement'
        icon = 'map'
        // In the headset the whole page should fit on one sheet of glass.
        ui.chips([
          { icon: now.night ? 'moon' : 'sun', text: (xr ? now.short : now.label).replace(' · ', ', ') },
          { icon: 'people', text: xr ? String(population(s)) : plural(population(s), 'person', 'people') },
          { icon: 'zombie', text: xr ? String(s.alive) : plural(s.alive, 'zombie') },
          { icon: 'weapon', text: now.armed + (xr ? '' : ' armed'), tone: now.armed < 2 ? 'warn' : '' },
          ...now.goods
            .slice(3)
            .map((g) => ({ icon: g.icon, text: g.n + (xr ? '' : ' ' + g.key.toLowerCase()), tone: g.tone })),
        ])
        // A headset has them alongside.
        for (const a of xr ? [] : warnings(s, tick).slice(0, 2))
          ui.act(a.text, () => jump(a), { icon: a.icon, tone: a.tone, style: 'alert' })
        if (step)
          ui.act(step.text, () => jump(step), {
            icon: step.busy ? 'clock' : 'next',
            style: step.busy ? '' : 'primary',
            sub: step.busy ? 'Someone is on it. ' + step.why : 'Next step. ' + step.why,
          })
        if (s.hub >= 0)
          link('Main settlement', 'hub', {
            icon: 'star',
            sub:
              here(s.hub) +
              '. ' +
              (s.habits.lock
                ? 'Everyone is to stay in'
                : plural(s.inside?.[s.hub] || 0, 'person', 'people') + ' at home'),
          })
        tile('Research', 'research', {
          icon: 'research',
          sub: Object.keys(s.learned).length + ' of ' + Object.keys(studies).length + ' done',
        })
        tile('Families', 'families', {
          icon: 'family',
          sub:
            plural(residents(s), 'resident') +
            (s.pregnancies.length ? ', ' + s.pregnancies.length + ' expecting' : ''),
        })
        tile('Outbreak', 'outbreak', {
          icon: 'zombie',
          sub: 'Day ' + (s.evolution.days + 1) + ', ' + s.alive + ' of ' + s.limit,
        })
        const trouble = warnings(s, tick).filter((a) => a.tone !== 'good')
        if (!xr)
          tile('Alerts', 'history', {
            icon: trouble.length ? 'danger' : 'bell',
            tag: trouble.length ? String(trouble.length) : undefined,
            tone: trouble.some((a) => a.tone === 'bad') ? 'bad' : trouble.length ? 'warn' : '',
            sub: trouble.length ? 'Need attention' : 'All quiet',
          })
        if (xr)
          ui.link('Game menu', () => go('pause'), {
            icon: 'menu',
            sub: 'Speed, options, help, saving and leaving',
          })
        else foot = s.log[0]
        break
      }
      case 'hub': {
        const id = s.hub,
          v = s.sites[id]
        h = 'Main settlement'
        icon = 'star'
        if (!v) {
          desc = 'Build walls round a building and it becomes home.'
          break
        }
        desc =
          here(id) +
          '. ' +
          (homeOf(s) < 0
            ? 'Its walls are down, so nobody can use it until they are repaired.'
            : 'Free people wait here, and everyone nearby runs here when zombies come.')
        ui.chips([
          { icon: 'people', text: plural(s.inside?.[id] || 0, 'person', 'people') + ' at home' },
          { icon: 'food', text: String(mealsIn(v.local)) },
          { icon: 'water', text: String(v.local.Water || 0) },
          { icon: 'wall', text: Math.ceil(v.integrity) + ' / ' + wallHP(v), tone: v.integrity ? '' : 'bad' },
        ])
        ui.act('Open ' + here(id), () => select(id), {
          icon: 'shelter',
          sub: 'Build, make things and post crew',
        })
        const habit = (key, label, icon, sub) =>
          ui.toggle(label, !!s.habits[key], () => act('habit', { key }), { icon, sub })
        const steps = Object.values(s.charter).reduce((n, k) => n + k, 0)
        ui.act('Settlement research', () => (select(id), open('charter')), {
          icon: 'research',
          sub: steps + ' of 16 done. ' + holding(s) + ' of ' + mostBuildings(s) + ' buildings held',
          fill: steps / 16,
          tone: 'good',
        })
        ui.head('How people behave')
        habit('stay', 'Wait at home when free', 'star', 'Off, they scout and keep each other company outside')
        habit('hide', 'Hide when zombies come', 'shield', 'Off, armed people near home stand and fight')
        habit('haul', 'Bring gathered goods here', 'stores', 'Off, they go to the nearest building')
        habit(
          'provide',
          'Get what jobs are short of',
          'hand',
          'People make it or gather it without being asked',
        )
        habit('lock', 'Keep everyone in', 'lock', 'Nobody starts work outside until you switch this off')
        const others = owned.filter((i) => i !== id)
        if (others.length) ui.head('Outposts')
        for (const i of others) place(i, s.sites[i].wall ? undefined : 'No walls yet')
        break
      }
      case 'charter':
        h = 'Settlement research'
        icon = 'research'
        desc =
          'Only studied here, and good for the whole village. ' +
          holding(s) +
          ' of ' +
          mostBuildings(s) +
          ' buildings held.'
        if (s.hub !== id) desc = 'This belongs to the main settlement.'
        else
          for (const [k, c] of Object.entries(charter)) {
            const n = s.charter[k]
            ui.stat(c.title, {
              icon: c.icon,
              style: 'wide',
              tag: n + ' of 4',
              fill: n / 4,
              tone: 'good',
              sub: n || k === 'expand' ? c.gives(n) : 'Nothing yet',
            })
            if (j?.op === 'town:' + k)
              link(j.label, 'queue', { icon: 'clock', sub: progress(j), fill: share(j), tone: 'good' })
            else job('town:' + k)
          }
        break
      case 'sites': {
        const lens = data.lens || 'work'
        h = 'Buildings'
        icon = 'shelter'
        if (owned.length)
          ui.pick(
            'Show',
            [
              ['work', 'Work'],
              ['walls', 'Walls'],
              ['power', 'Power'],
            ],
            lens,
            (v) => edit(data, { lens: v }),
          )
        if (lens === 'walls')
          desc =
            plural(clusters.length, 'walled area') +
            '. Walls within ' +
            JOIN +
            ' m of each other share one fence, even across a road.'
        if (lens === 'power')
          desc =
            s.sites.reduce((n, q) => n + (q.sector === 8 ? q.supply || 0 : 0), 0) +
            ' kW made, ' +
            s.sites.reduce((n, q) => n + (q.powered && q.sector !== 8 ? q.demand || 0 : 0), 0) +
            ' kW used.'
        if (lens === 'work' && owned.length)
          desc = owned.length + ' of ' + mostBuildings(s) + ' buildings held.'
        const others = s.sites.flatMap((v, k) =>
          !v.owned && (busy(s, k) || v.looted || v.queue.length || k === s.cache) ? [k] : [],
        )
        const home = owned.includes(s.hub) ? s.hub : -1
        if (home >= 0) ui.head('Main settlement')
        else if (owned.length && others.length && lens === 'work') ui.head('Yours')
        for (const i of [...owned].sort((a, b) => (b === home) - (a === home) || a - b)) {
          if (home >= 0 && i !== home && !ui.rows.some((r) => r.label === 'Outposts')) ui.head('Outposts')
          const v = s.sites[i],
            work = busy(s, i)
          if (lens === 'walls')
            place(i, defend(v), {
              icon: 'wall',
              fill: v.wall ? v.integrity / wallHP(v) : 0,
              tone: !v.wall || !v.integrity ? 'bad' : v.integrity < wallHP(v) / 2 ? 'warn' : 'good',
              tag: v.wall ? '' : 'None',
            })
          else if (lens === 'power')
            place(i, power(v) + '. ' + (v.local.Water || 0) + ' water', {
              fill: undefined,
              tone: v.demand && !v.powered ? 'bad' : '',
            })
          else
            place(
              i,
              [
                work ? work.label + '. ' + progress(work) : operational(v),
                crew(i) && 'Crew: ' + crew(i),
                v.queue.length && v.queue.length + ' queued',
              ]
                .filter(Boolean)
                .join('. '),
            )
        }
        if (lens === 'work' && others.length) {
          ui.head('Not yours yet')
          for (const i of others) place(i)
        }
        if (!owned.length) foot = 'Choose any roof on the map to search it or take it over.'
        break
      }
      case 'outbreak': {
        const e = s.evolution,
          d = s.settings.evolution,
          l = levels[s.level],
          night = daytime(tick, s.clockOffset).night
        h = 'Outbreak, day ' + (e.days + 1)
        icon = 'zombie'
        desc = d.enabled
          ? 'Zombies get stronger every dawn. ' +
            (night ? 'It is night, so they hit twice as hard.' : 'After dark they hit twice as hard.')
          : 'Zombies stay the same strength. ' + (night ? 'It is night, so they hit twice as hard.' : '')
        ui.stat('Roaming now', {
          icon: 'zombie',
          tag: s.alive + ' of ' + s.limit,
          sub: 'Up to ' + l.growth + ' more each dawn',
          style: 'wide',
        })
        ui.stat('Killed so far', {
          icon: 'weapon',
          tag: String(s.kills || 0),
          sub: 'By day they are slow to come back. After dark the streets fill up again',
          style: 'wide',
        })
        for (const [k, name, icon, now] of [
          ['speed', 'Speed', 'fast', l.speed * e.speed],
          ['health', 'Health', 'heart', e.health],
          ['damage', 'Damage', 'danger', l.damage * e.damage * (night ? 2 : 1)],
        ])
          ui.stat(name, {
            icon,
            tag: '×' + now.toFixed(2),
            style: 'wide',
            sub: d.enabled ? '+' + d[k][0] + '% a day, up to +' + d[k][1] + '%' : 'Not changing',
          })
        ui.link('Change zombie strength', () => go('difficulty'), { icon: 'options' })
        break
      }
      case 'families': {
        const time = atTime(s, tick)
        h = 'Families'
        icon = 'family'
        desc = 'Adults decide for themselves. They need walls, a nursery, food, water and a staffed clinic.'
        ui.chips([
          { icon: 'people', text: residents(s) + ' of ' + capacity(s) + ' residents' },
          { icon: 'bed', text: plural(beds(s), 'bed') },
          { icon: 'family', text: s.pregnancies.length + ' expecting' },
        ])
        link('Homes', 'households', { icon: 'shelter', sub: 'Which buildings are ready for a family' })
        for (const p of s.pregnancies)
          place(p.id, names[p.parent] + ' is due in ' + plural(remaining(p, time), 'game hour'), {
            icon: 'heart',
            fill: undefined,
          })
        for (const y of s.young)
          place(
            y.id,
            stages[lifeStage(y.age / 60)] +
              ', ' +
              Math.floor(y.age / 60) +
              ' hours old, ' +
              plural(y.lessons, 'lesson'),
            {
              icon: 'family',
              fill: Math.min(1, y.age / 7200),
              tone: 'good',
            },
          )
        ui.link('Family settings', () => go('population'), { icon: 'options' })
        break
      }
      case 'households':
        h = 'Homes'
        icon = 'shelter'
        desc = 'Add a residential wing to any walled building, or use a Barracks.'
        for (const i of owned) {
          const why = suitability(s, i)
          place(i, why || 'Ready for a family', {
            tone: why ? '' : 'good',
            fill: undefined,
            icon: why ? undefined : 'check',
          })
        }
        if (!owned.length) foot = 'Take over a building first.'
        break
      case 'history':
        h = 'Alerts'
        icon = 'bell'
        {
          const now = warnings(s, tick)
          if (!now.length) desc = 'Nothing needs you right now.'
          else ui.head('Needs attention')
          for (const a of now)
            if (a.who === undefined && a.id === undefined && !a.page)
              ui.stat(a.text, { icon: a.icon, tone: a.tone, style: 'wide' })
            else ui.act(a.text, () => jump(a), { icon: a.icon, tone: a.tone, style: 'alert' })
          ui.head('What just happened')
          for (const line of s.log) {
            const at = subject(line)
            if (at) ui.link(line, () => jump(at), { icon: at.who === undefined ? 'shelter' : 'people' })
            else ui.note(line)
          }
        }
        break
      case 'building': {
        const p = profile(s, id),
          joined = near[id].filter((i) => s.sites[i].wall)
        h = p.title
        icon = p.icon
        tint = p.tint
        desc = !q.owned
          ? p.state + '.' + (q.looted ? '' : ' Likely to hold ' + likely(id) + '.')
          : f
            ? f.tiers[q.rank - 1] + ', rank ' + roman[q.rank] + '. ' + operational(q) + '.'
            : operational(q) + '.'
        // In the text, so that nothing below moves as people come and go.
        desc += ' ' + (s.inside?.[id] ? plural(s.inside[id], 'survivor') : 'Nobody') + ' inside.'
        if (s.loose?.some((z) => z.id === id))
          ui.stat('A zombie is loose inside', { icon: 'danger', tone: 'bad' })
        if (q.owned)
          ui.chips([
            {
              icon: 'wall',
              text: q.wall ? Math.ceil(q.integrity) + ' / ' + wallHP(q) : 'No walls',
              tone: !q.wall || !q.integrity ? 'bad' : '',
            },
            {
              icon: 'stores',
              text: count(q.local) + ' / ' + cap(q),
              tone: count(q.local) >= cap(q) ? 'bad' : '',
            },
            { icon: 'people', text: staff(s, id).length + ' / ' + seats(q) },
            { icon: 'water', text: String(q.local.Water || 0) },
            (q.demand || q.sector === 8) && {
              icon: 'power',
              text: q.sector === 8 ? q.supply + ' kW' : q.demand + ' kW',
              tone: q.powered ? '' : 'bad',
            },
            joined.length && q.wall && { icon: 'shield', text: joined.length + ' joined' },
          ])
        if (s.scout > tick || s.radio) desc += ' ' + plural(q.intel || 0, 'zombie') + ' nearby.'
        const pending = q.queue.length
        if (j)
          link(j.label, 'queue', {
            icon: opIcon(j.op),
            sub:
              names[s.jobs.indexOf(j)] +
              '. ' +
              progress(j) +
              (pending ? '. ' + pending + ' more queued' : ''),
            fill: share(j),
            tone: j.evacuated || j.stalled ? 'bad' : 'good',
          })
        // Only the most useful next move is highlighted.
        let lead = !j
        const main = (op) => {
          job(op, { straight: true, style: lead && !ready(op) ? 'primary' : '' })
          if (!ready(op)) lead = false
        }
        if (q.threat && j?.op !== 'clear') main('clear')
        if (q.owned && q.wall && !q.integrity) main('repair')
        if (!q.threat && !q.looted && j?.op !== 'scavenge') main('scavenge')
        if (!q.threat && !q.owned && j?.op !== 'claim') main('claim')
        if (q.owned && !q.wall && j?.op !== 'wall') main('wall')
        if (!q.threat && q.looted && !q.stripped && j?.op !== 'strip') job('strip', { straight: true })
        if (q.owned && q.wall && !f && !j?.op.startsWith('sector'))
          link('Choose what it becomes', 'convert', {
            icon: 'site',
            sub: 'A workshop, farm, clinic or one of ten others',
            style: lead ? 'primary' : '',
          })
        if (q.owned) {
          if (f) {
            tile('Make things', 'craft', { icon: 'craft', sub: plural(f.recipes.length, 'recipe') })
            tile('Workstations', 'benches', {
              icon: 'options',
              sub: 'Best is rank ' + roman[Math.max(...q.bench)],
            })
            tile(
              'Research',
              'branch',
              {
                icon: 'research',
                sub: studied(s, f.branch) + ' of 4 done',
              },
              { k: f.branch },
            )
            if (q.sector === 6) tile('Training', 'trainees', { icon: 'school', sub: 'Teach new skills' })
          }
          tile('Crew', 'staff', {
            icon: 'people',
            sub: !staff(s, id).length
              ? f
                ? 'Post people to work faster'
                : 'Nobody posted here'
              : f
                ? 'Work is ' + percent(efficiency(s, id)) + ' faster'
                : crew(id),
          })
          tile('Building work', 'build', { icon: 'wall', sub: 'Walls, upgrades, storage' })
          if (q.wall) tile('Housing', 'residence', { icon: 'bed', sub: plural(space(q), 'bed') })
        }
        if (s.hub === id) {
          tile('Main settlement', 'hub', { icon: 'star', sub: 'How people behave' })
          tile('Settlement research', 'charter', { icon: 'research', sub: 'Only studied here' })
        } else if (q.owned && q.wall && q.integrity)
          ui.tile('Make this home', () => act('hub'), { icon: 'star', sub: 'The main settlement' })
        tile('Stores', 'stock', { icon: 'stores', sub: plural(count(q.local), 'item') })
        if (q.owned || q.looted || s.cache === id)
          tile('Supply routes', 'routes', { icon: 'route', sub: plural(routes.length, 'route') })
        if (q.owned) tile('Power and water', 'power', { icon: 'power', sub: power(q) })
        if (!q.owned && pending && !j)
          link('Queued work', 'queue', { icon: 'clock', sub: pending + ' waiting' })
        if (!q.threat && j?.op !== 'hide') job('hide', { straight: true })
        break
      }
      case 'staff':
        h = 'Crew'
        icon = 'people'
        desc = staff(s, id).length + ' of ' + seats(q) + ' places taken.'
        if (f) {
          const now = efficiency(s, id)
          desc += ' Everyone posted here speeds up all the work, and a ' + f.role + ' most of all.'
          ui.stat('Efficiency', {
            icon: 'fast',
            style: 'wide',
            tag: '+' + percent(now),
            fill: now,
            tone: now ? 'good' : '',
            sub: now ? 'Work here is this much faster' : 'Nobody is adding to it yet',
          })
        } else desc += ' Choose what this building becomes, and its crew will speed up the work.'
        if (staff(s, id).length < seats(q))
          link('Post someone here', 'assign', {
            icon: 'plus',
            style: staff(s, id).length ? '' : 'primary',
          })
        for (const i of staff(s, id))
          link(
            names[i] + ', ' + s.crew[i].role + (f ? '' : ' ' + roman[skill(s.crew[i], s.crew[i].role)]),
            'person',
            f
              ? {
                  icon: 'people',
                  tag: '+' + percent(boost(s, id, i)),
                  tone: present(s, id, i) ? 'good' : 'warn',
                  sub: [
                    f.role + ' ' + roman[skill(s.crew[i], f.role)],
                    present(s, id, i) ? work(i) : 'Counts when they are back. ' + work(i),
                  ].join('. '),
                }
              : { icon: 'people', sub: work(i) },
            { who: i },
          )
        break
      case 'crew': {
        h = 'Survivors'
        icon = 'people'
        const alive = s.hp.flatMap((hp, i) => (hp ? [i] : [])),
          lost = s.hp.flatMap((hp, i) => (hp ? [] : [i]))
        desc = plural(alive.length, 'survivor') + ', ' + plural(beds(s), 'bed') + '.'
        tile('Groups', 'groups', {
          icon: 'people',
          sub: s.groups?.length ? plural(s.groups.length, 'group') : 'Keep people together',
        })
        tile('Weapons', 'arms', {
          icon: 'weapon',
          sub: fighters(s).length + ' of ' + alive.length + ' armed',
        })
        // Whoever needs something comes first, then who could be given a job.
        const trouble = (i) => s.hp[i] <= 50 || s.care[i] || cravings(i),
          busy = (i) => s.jobs[i] && !['standby', 'equip'].includes(s.jobs[i].op)
        for (const [label, list] of [
          ['Need attention', alive.filter(trouble)],
          ['Free', alive.filter((i) => !trouble(i) && !busy(i))],
          ['At work', alive.filter((i) => !trouble(i) && busy(i))],
        ]) {
          if (list.length) ui.head(label)
          list.forEach(member)
        }
        if (lost.length) ui.head('Lost')
        for (const i of lost) ui.note(names[i] + ', ' + s.crew[i].role)
        break
      }
      case 'groups': {
        h = 'Groups'
        icon = 'people'
        desc = 'A group sticks together. Whoever is free goes with a member who has a job, and helps.'
        const groups = s.groups || []
        link('New group', 'group', { icon: 'plus' }, { key: 1 + Math.max(0, ...groups.map((g) => g.key)) })
        for (const g of groups)
          link(
            'Group ' + g.key,
            'group',
            { icon: 'people', sub: g.members.map((i) => names[i]).join(', ') },
            { key: g.key },
          )
        break
      }
      // Everybody at a glance, for giving an order in two presses.
      case 'quick': {
        const alive = s.hp.flatMap((hp, i) => (hp ? [i] : []))
        h = 'Orders'
        icon = 'people'
        lit = alive
        tile(
          'Everyone',
          'orders',
          { icon: 'people', sub: plural(alive.length, 'survivor') },
          { crew: alive, all: true },
        )
        for (const g of s.groups || [])
          tile(
            'Group ' + g.key,
            'orders',
            { icon: 'people', sub: g.members.map((i) => names[i]).join(', ') },
            { key: g.key },
          )
        if (!s.groups?.length)
          tile('Make a group', 'group', { icon: 'plus', sub: 'Keep people together' }, { key: 1 })
        ui.head('Survivors')
        for (const i of alive)
          tile(
            names[i],
            'orders',
            {
              icon: s.care[i] ? 'medical' : armed(s.crew[i].kit) ? 'weapon' : 'people',
              sub: cravings(i) || work(i),
              fill: s.hp[i] / 100,
              tone: tone(s.hp[i]),
            },
            { crew: [i] },
          )
        break
      }
      case 'orders': {
        const g = s.groups?.find((g) => g.key === data.key),
          crew = (data.all ? s.hp.map((_, i) => i) : g?.members || data.crew || []).filter((i) => s.hp[i]),
          one = crew.length === 1 && !g && !data.all ? crew[0] : -1
        h = one >= 0 ? names[one] : data.all ? 'Everyone' : 'Group ' + data.key
        icon = 'people'
        lit = crew
        if (one >= 0) who = one
        if (!crew.length) {
          // Whoever this was about has died, or left the group.
          if (data.crew?.length === 1) h = names[data.crew[0]]
          desc = data.crew ? 'They are gone.' : 'Nobody is left.'
          break
        }
        desc =
          one >= 0
            ? [cravings(one), work(one)].filter(Boolean).join('. ') + '.'
            : crew.map((i) => names[i]).join(', ') + '. They are lit up on the map.'
        for (const [what, label, icon, sub] of [
          ['home', 'Go home', 'star', 'And stay in until told'],
          ['hide', 'Take cover', 'shelter', 'In the nearest building'],
          ['guard', 'Stand guard', 'shield', 'At the nearest base'],
          ['eat', 'Eat and drink', 'food', 'From the nearest stores'],
          ['arm', 'Get a weapon', 'weapon', 'The best to be had'],
          ['free', 'Back to work', 'next', 'Free for any job'],
        ])
          ui.tile(label, () => act('tell', { crew, what }), { icon, sub })
        if (one >= 0)
          link('More about ' + names[one], 'person', { icon: 'people', sub: health(one) }, { who: one })
        else if (g) link('Change who is in it', 'group', { icon: 'options' }, { key: g.key })
        if (one < 0 && crew.length < 13) for (const i of crew) member(i)
        break
      }
      case 'group':
        h = 'Group ' + data.key
        icon = 'people'
        desc = 'Choose who is in it.'
        lit = s.groups?.find((g) => g.key === data.key)?.members || []
        if (lit.length) link('Give them an order', 'orders', { icon: 'next' }, { key: data.key })
        s.hp.forEach((hp, i) => {
          if (!hp) return
          const g = groupOf(s, i),
            mine = g?.key === data.key
          ui.toggle(names[i], mine, () => act('group', { who: i, key: mine ? null : data.key }), {
            icon: 'people',
            sub: g && !mine ? 'In group ' + g.key : work(i),
          })
        })
        break
      case 'person': {
        const i = data.who,
          c = s.crew[i],
          working = s.jobs[i] && s.jobs[i].op !== 'standby'
        h = names[i]
        icon = 'people'
        who = s.hp[i] ? i : -1
        desc = work(i) + '.'
        if (s.hp[i]) {
          const care = s.care[i]
          if (care?.infected && !care.treated) {
            const left = Math.ceil((Math.max(0, (care.since ?? tick) + 200 - tick) + s.hp[i] * 40) / 10)
            ui.stat(care.hidden ? 'Hiding a bite' : 'Bitten', {
              icon: 'danger',
              style: 'wide',
              sub:
                'Turns in ' +
                Math.floor(left / 60) +
                ':' +
                String(left % 60).padStart(2, '0') +
                (care.hidden ? '. The others do not know' : ' unless treated'),
              tone: 'bad',
            })
            if (care.hidden)
              ui.act('Tell the others', () => act('check', { who: i }), {
                icon: 'medical',
                style: 'primary',
                sub: 'They will see to the bite',
              })
          }
          for (const [label, due, icon] of [
            ['Food', c.meal, 'food'],
            ['Water', c.drink, 'water'],
          ]) {
            const left = fed(due, tick)
            ui.stat(label, {
              icon,
              tag: Math.round(left * 100) + '%',
              fill: left,
              tone: left > 0.5 ? 'good' : left > 0.2 ? 'warn' : 'bad',
            })
          }
        }
        ui.chips([
          { icon: 'heart', text: s.hp[i] + ' HP', tone: s.hp[i] > 70 ? '' : s.hp[i] > 35 ? 'warn' : 'bad' },
          { icon: 'school', text: c.role + ' ' + roman[skill(c, c.role)] },
          { icon: 'medical', text: health(i), tone: s.care[i] ? 'warn' : '' },
          !armed(c.kit) && s.hp[i] > 0 && { icon: 'weapon', text: 'No weapon', tone: 'warn' },
          { icon: 'sun', text: c.happiness + '% happy' },
          { icon: 'clock', text: 'Age ' + adultAge(c, atTime(s, tick)) },
        ])
        if (s.hp[i]) {
          ui.stat('Carries', { icon: 'weapon', sub: loadout(i) })
          ui.stat('Can carry', {
            icon: 'stores',
            tag: String(load(c)),
            sub: 'More with practice. Over ' + LIGHT + ' slows them down',
          })
          ui.stat('Posted to', { icon: 'shelter', sub: assignment(i) })
          ui.stat('Bases known', {
            icon: 'map',
            sub: c.known?.map(here).join(', ') || 'None yet. They learn a base by seeing it.',
          })
          link(
            'Give an order',
            'orders',
            { icon: 'next', sub: 'Go home, take cover, guard, eat' },
            { crew: [i] },
          )
          if (working)
            ui.act('Call back', () => act('recall', { who: i }), {
              icon: 'back',
              sub: s.jobs[i].cargo
                ? 'They will finish this delivery first'
                : 'Stops the current job. Materials stay put',
            })
          link(
            'Post to a building',
            'transfer',
            {
              icon: 'route',
              sub: working ? 'Call them back first' : 'Choose where they work',
              off: !!working,
            },
            { who: i },
          )
          if (c.home >= 0)
            ui.act('Return to field crew', () => act('assign', { id: -1, who: i }), {
              icon: 'people',
              sub: 'Free to help anywhere',
            })
          link('Skills', 'skills', { icon: 'school', sub: 'Working and training raise them' }, { who: i })
        }
        break
      }
      case 'skills': {
        const c = s.crew[data.who]
        h = names[data.who] + '’s skills'
        icon = 'school'
        desc = 'Ranks at ' + thresholds.slice(1).join(', ') + ' experience.'
        for (const r of professions) {
          const xp = Math.floor(c.xp[r] || 0),
            n = skill(c, r)
          ui.stat(r, { tag: roman[n], sub: xp + ' experience', fill: xp / 100, tone: 'good' })
        }
        break
      }
      case 'transfer':
        h = 'Post ' + names[data.who]
        icon = 'route'
        desc = 'They will walk there and work on site.'
        for (const i of owned)
          if (s.crew[data.who].home !== i) {
            const full = staff(s, i).length >= seats(s.sites[i])
            place(i, staff(s, i).length + ' of ' + seats(s.sites[i]) + ' places taken', {
              fill: undefined,
              off: full,
              tone: '',
            }).fn = () => act('assign', { id: i, who: data.who }, true)
          }
        if (!ui.rows.length) desc = 'Take over another building to post people there.'
        break
      case 'assign': {
        h = 'Post someone here'
        icon = 'people'
        desc =
          (f ? 'Best for this building first. ' : '') +
          'Anyone in the middle of a job has to be called back first.'
        const order = s.crew.map((c, i) => [c, i])
        if (f) order.sort((a, b) => boost(s, id, b[1]) - boost(s, id, a[1]))
        order.forEach(([c, i]) => {
          if (!s.hp[i] || c.home === id) return
          const occupied = (s.jobs[i] && s.jobs[i].op !== 'standby') || unwell(s, i)
          ui.act(names[i] + ', ' + c.role, () => act('assign', { who: i }, true), {
            icon: 'people',
            sub: assignment(i) + '. ' + work(i),
            off: !!occupied,
            ...(f ? { tag: '+' + percent(boost(s, id, i)) } : {}),
          })
        })
        break
      }
      case 'trainees':
        h = 'Training'
        icon = 'school'
        desc = 'Post a survivor here, then choose what they learn.'
        link('Post someone here', 'assign', { icon: 'plus' })
        for (const i of staff(s, id))
          link(names[i], 'training', { icon: 'people', sub: s.crew[i].role }, { who: i })
        break
      case 'training':
        h = 'Train ' + names[data.who]
        icon = 'school'
        desc = 'Each course teaches one rank and changes their trade.'
        jobs(professions.map((_, i) => 'train:' + data.who + ':' + i))
        break
      case 'build':
        h = 'Building work'
        icon = 'wall'
        desc =
          defend(q) +
          '.' +
          (near[id].length
            ? ' Neighbours: ' + near[id].map(here).join(', ') + '.'
            : ' No close neighbours to join up with.')
        job('repair', { style: 'primary' })
        job('wall')
        if (f) job('upgrade')
        if (q.wall) {
          job('guard', { straight: true })
          for (const [i, a] of s.jobs.entries())
            if (a?.op === 'guard' && a.id === id)
              ui.act('Stand down ' + names[i], () => act('recall', { who: i }), { icon: 'back' })
          link('Defences', 'defence', {
            icon: 'shield',
            sub:
              Object.keys(q.mods)
                .map((k) => installations[k][0])
                .join(', ') || 'Gates, towers, lights and more',
          })
          job('crate')
          job('bed')
          link(f ? 'Change what it does' : 'Choose what it becomes', 'convert', {
            icon: 'site',
            sub: f ? 'Workstation ranks are kept if you change back' : 'Thirteen kinds of workplace',
          })
        }
        break
      case 'residence':
        h = 'Housing'
        icon = 'bed'
        desc = suitability(s, id) || 'Ready for a family.'
        ui.chips([
          { icon: 'bed', text: plural(space(q), 'bed') },
          { icon: 'family', text: q.nursery ? 'Nursery' : 'No nursery' },
          { icon: 'school', text: q.school ? 'School' : 'No school' },
        ])
        for (const op of ['residence', 'bed', 'nursery', 'school']) job(op)
        link('Families', 'families', { icon: 'family' })
        break
      case 'defence':
        h = 'Defences'
        icon = 'shield'
        desc = Object.keys(q.mods).length
          ? 'Fitted: ' +
            Object.keys(q.mods)
              .map((k) => installations[k][0])
              .join(', ') +
            '.'
          : 'Nothing fitted yet.'
        jobs(Object.keys(installations).map((k) => 'fit:' + k))
        break
      case 'convert':
        h = f ? 'Change what it does' : 'Choose what it becomes'
        icon = 'site'
        desc =
          'The ' +
          (f ? 'place here now' : 'old building') +
          ' comes down and a purpose-built one goes up. Finish anything queued here first.'
        jobs(sectors.map((a) => 'sector' + a.id))
        for (const r of ui.rows)
          if (r.kind === 'link') {
            const a = sectors.find((a) => r.label.endsWith(a.title))
            Object.assign(r, { label: a.title, icon: r.off ? 'lock' : trades[a.id], tint: css(paints[a.id]) })
          }
        break
      case 'benches':
        h = 'Workstations'
        icon = 'options'
        desc = 'A workstation can never outrank its building, which is ' + rankName(q.rank) + '.'
        for (const [n, k] of q.bench.entries())
          link(
            f.stations[n],
            'station',
            {
              icon: 'craft',
              tag: roman[k],
              sub: rankName(k).split(' ')[1] + (k < q.rank ? ', can be improved' : ''),
            },
            { n },
          )
        job('upgrade')
        break
      case 'station':
        h = f.stations[data.n]
        icon = 'craft'
        desc = 'Rank ' + rankName(q.bench[data.n]) + '.'
        job('bench' + data.n)
        jobs(f.recipes.flatMap((r, i) => (r.station === data.n ? ['recipe' + i] : [])))
        break
      case 'craft':
        h = 'Make things'
        icon = p0(q)
        desc = operational(q) + '.'
        if (f.id === 10)
          desc +=
            ' ' +
            ['No vehicle yet', 'Handcart', 'Van', 'Truck'][q.vehicle] +
            (q.vehicle ? ', ' + q.condition + '% condition.' : '.')
        if (f.id === 11) desc += ' ' + plural(s.signals, 'distress signal') + ' waiting.'
        if (f.id === 8) desc += ' ' + power(q) + '.'
        if (q.queue.length || j)
          link('Work here', 'queue', {
            icon: 'clock',
            sub: j ? j.label + '. ' + progress(j) : q.queue.length + ' waiting',
            ...(j?.total ? { fill: share(j), tone: 'good' } : {}),
          })
        jobs(f.recipes.map((_, i) => 'recipe' + i))
        break
      case 'queue':
        h = 'Work here'
        icon = 'clock'
        if (!j && !q.queue.length) desc = 'Nothing is planned.'
        if (j) {
          ui.stat(j.label, {
            icon: opIcon(j.op),
            sub: names[s.jobs.indexOf(j)] + '. ' + progress(j),
            fill: share(j),
            tone: j.stalled || j.evacuated ? 'bad' : 'good',
            style: 'wide',
          })
          ui.act('Stop this job', () => act('cancel'), {
            icon: 'close',
            sub: 'Materials go back on the shelf',
            style: 'danger',
          })
        }
        if (q.queue.length) ui.head('Up next')
        for (const o of q.queue) {
          const r = spec(s, id, o.op)
          if (r)
            link(
              r.label,
              'queued',
              {
                icon: opIcon(o.op),
                tag: priorityName(o.priority),
                sub:
                  needs(s, id, o.op, r) ||
                  (o.target
                    ? 'Keeps ' + o.target + ' in stock'
                    : o.repeat
                      ? 'Repeats'
                      : o.amount > 1
                        ? o.amount + ' batches'
                        : 'Once'),
                quick: { label: '×', name: 'Remove', fn: () => act('remove', { key: o.key }) },
              },
              { key: o.key },
            )
        }
        if (f) link('Make things', 'craft', { icon: 'craft' })
        break
      case 'queued': {
        const o = q.queue.find((a) => a.key === data.key)
        h = o ? spec(s, id, o.op)?.label || 'Queued work' : 'Queued work'
        icon = 'clock'
        if (!o) {
          desc = 'This has started or been removed.'
          break
        }
        desc = needs(s, id, o.op) || 'Ready. It starts as soon as someone is free.'
        ui.pick('Priority', priorities, o.priority, (priority) => act('promote', { key: o.key, priority }))
        ui.act('Remove', () => act('remove', { key: o.key }, true), { icon: 'trash', style: 'danger' })
        break
      }
      case 'order': {
        const r = spec(s, id, data.op)
        h = r?.label || 'Done'
        icon = opIcon(data.op)
        if (!r) {
          desc = 'This work is finished. Go back to see what else you can do.'
          break
        }
        const shut = lock(s, id, data.op, r),
          need = needs(s, id, data.op, r),
          makes = describe(r.out),
          keep = count(r.out) > 0 && !r.finds
        desc =
          (r.finds
            ? 'Likely finds: ' + r.finds
            : makes
              ? 'Makes ' + makes
              : result(r) || 'Takes one survivor') + (r.sec ? ', in about ' + r.sec + ' seconds.' : '.')
        if (data.op.startsWith('sector'))
          desc = 'Comes with a ' + sectors[+data.op.slice(6)].stations.join(', ').toLowerCase() + '.'
        if (data.op === 'wall' && !q.wall && near[id].some((k) => s.sites[k].wall))
          desc += ' Joining the walls next door adds 4 seconds.'
        ui.chips([
          ...Object.entries(r.cost).map(([k, n]) => {
            const have = q.local[k] || 0
            return {
              icon: goodIcon(k),
              text: have + ' / ' + n + ' ' + slug(k).toLowerCase(),
              tone: have >= n ? 'good' : 'bad',
            }
          }),
          { icon: 'people', text: r.role + ' ' + roman[r.level] },
          r.station != null && f && { icon: 'craft', text: f.stations[r.station] + ' ' + roman[r.rank] },
        ])
        if (need) ui.note(shut ? 'Locked. ' + shut + '.' : need + '.', { icon: shut ? 'lock' : 'danger' })
        if (!shut) {
          ui.act(need ? 'Queue it' : 'Start', () => act(data.op, { ...data }, true), {
            icon: need ? 'clock' : 'play',
            style: 'primary',
            sub: need ? 'Couriers bring what is missing, then it starts' : 'Uses what is stored here',
          })
          ui.pick('Priority', priorities, data.priority, (priority) => edit(data, { priority }))
          if (keep) {
            ui.dial(
              'Batches',
              data.repeat || data.target ? 1 : data.amount,
              [1, 2, 3, 4, 5, 10, 20, 50],
              (amount) => edit(data, { amount, target: 0, repeat: false }),
              { icon: 'stores' },
            )
            ui.toggle(
              'Keep repeating',
              data.repeat,
              (repeat) => edit(data, { repeat, target: 0, amount: 1 }),
              { icon: 'fast' },
            )
            ui.dial(
              'Keep in stock',
              data.target,
              [0, 2, 5, 10, 20, 40, 80, 150],
              (target) => edit(data, { target, repeat: false, amount: 1 }),
              {
                icon: 'stores',
                text: data.target ? String(data.target) : 'Off',
                sub: 'Only works while ' + slug(Object.keys(r.out)[0]).toLowerCase() + ' is below this',
              },
            )
          }
        }
        const study = r.tech.find((k) => !s.learned[k])
        if (study) link('See the research', 'branch', { icon: 'research' }, { k: studies[study].branch })
        // Whatever is missing, say where more of it comes from.
        for (const k of Object.keys(r.cost))
          if (!shut && (q.local[k] || 0) < r.cost[k] && (s.stock[k] || 0) < r.cost[k])
            link(
              'Find ' + slug(k).toLowerCase(),
              'locations',
              { icon: goodIcon(k), sub: 'What makes it, and where to look' },
              { good: k },
            )
        if (q.owned && need && !shut) link('Set up a supply route', 'routes', { icon: 'route' })
        break
      }
      case 'research':
        h = 'Research'
        icon = 'research'
        desc =
          'Every building studies its own subject. Later studies need notes, which a Research Laboratory makes.'
        if (s.hub >= 0) {
          const done = Object.values(s.charter).reduce((n, k) => n + k, 0)
          ui.act('Main settlement', () => (select(s.hub), open('charter')), {
            icon: 'star',
            tag: done + ' of 16',
            sub: 'More buildings, stronger fences, more beds',
            fill: done / 16,
            tone: 'good',
          })
        }
        for (const a of sectors) {
          const done = studied(s, a.branch),
            here_ = owned.find((i) => s.sites[i].sector === a.id)
          tile(
            branches[a.branch][0],
            'branch',
            {
              icon: here_ === undefined ? 'lock' : trades[a.id],
              tint: here_ === undefined ? undefined : css(paints[a.id]),
              sub: done === 4 ? 'Complete' : here_ === undefined ? 'Not built' : done + ' of 4',
              ...(here_ === undefined && !done ? {} : { fill: done / 4, tone: 'good' }),
            },
            { k: a.branch },
          )
        }
        break
      case 'branch': {
        const k = data.k || f?.branch || 'construction',
          a = pupil(k),
          done = studied(s, k),
          mine = f?.id === a.id,
          places = owned.filter((i) => s.sites[i].sector === a.id)
        h = branches[k][0] + ' research'
        icon = trades[a.id]
        tint = css(paints[a.id])
        desc = 'Studied at a ' + a.title + '. ' + done + ' of 4 done.'
        if (!mine && !places.length) ui.note('Build a ' + a.title + ' to start.', { icon: 'lock' })
        for (let n = 2; n <= 5; n++) {
          const r = studies[k + n],
            next = n === done + 2,
            gives = brings(r).join(', ')
          if (mine && next && j?.op !== 'study:' + r.key) {
            job('study:' + r.key)
            ui.rows.at(-1).tag ??= roman[n]
            ui.note(gives + '.')
            continue
          }
          ui.stat(r.label, {
            icon: s.learned[r.key] ? 'check' : next ? 'research' : 'lock',
            tag: roman[n],
            tone: s.learned[r.key] ? 'good' : '',
            style: 'wide',
            sub: next && j?.op === 'study:' + r.key ? progress(j) : gives,
            ...(next && j?.op === 'study:' + r.key ? { fill: share(j), tone: 'good' } : {}),
          })
        }
        if (!mine && places.length && done < 4) {
          ui.head('Study it at')
          for (const i of places)
            place(i, undefined, { fill: undefined }).fn = () => {
              select(i)
              open('branch', { k })
            }
        }
        break
      }
      case 'total':
      case 'stock': {
        const all = page === 'total'
        h = 'Stores'
        icon = 'stores'
        if (all) {
          desc = 'Everything you own. Choose one to see where it is, move it or get more.'
          const people = population(s),
            last = { Food: mealsIn(s.stock), Water: s.stock.Water || 0 },
            shelf = (k) => {
              const left = last[k] === undefined ? Infinity : minutesOf(last[k], people),
                n = s.stock[k] || 0
              return tile(
                slug(k),
                'locations',
                {
                  icon: goodIcon(k),
                  tag: String(n),
                  sub: isFinite(left) ? plural(Math.floor(left), 'minute') + ' left' : '',
                  tone: !n || left < 1 ? 'bad' : left < 4 ? 'warn' : '',
                },
                { good: k },
              )
            }
          const off = owned.reduce((n, i) => n + spoils(s.sites[i]), 0)
          if (off)
            ui.stat('Food going off', {
              icon: 'food',
              tone: 'warn',
              style: 'wide',
              tag: '−' + off.toFixed(1),
              sub: 'Each minute. A Warehouse or a farm keeps it cool, and rations never spoil',
            })
          ui.head('Essentials')
          essentials.forEach(shelf)
          goods(
            resources.filter((k) => s.stock[k] && !essentials.includes(k)),
            shelf,
          )
          break
        }
        desc = count(q.local) + ' of ' + cap(q) + ' spaces used.'
        if (q.owned) {
          ui.toggle('Order what is missing', !q.manual, () => act('auto'), {
            icon: 'route',
            sub: 'Couriers fetch supplies by themselves',
          })
          link('Keep something in reserve', 'goods', { icon: 'lock', sub: 'Never send away the last of it' })
        }
        if (q.owned && (q.local.Food || 0) > KEEPS)
          ui.stat(spoils(q) >= 0.05 ? 'Food is going off' : 'Food is keeping', {
            icon: 'food',
            style: 'wide',
            tone: spoils(q) >= 0.05 ? 'warn' : 'good',
            tag: spoils(q) >= 0.05 ? '−' + spoils(q).toFixed(1) : undefined,
            sub:
              cooling(q) < 1
                ? 'Lost each minute. Cool storage here saves ' + percent(1 - cooling(q)) + ' of it'
                : 'Lost each minute over ' + KEEPS + '. A Warehouse or a farm keeps it cool',
          })
        const some = resources.filter((k) => q.local[k] || q.min[k] || q.requests?.[k] || incoming(s, id, k))
        goods(some, (k) => {
          const notes = [
            q.min[k] && 'keep ' + q.min[k],
            incoming(s, id, k) && incoming(s, id, k) + ' coming',
            q.requests?.[k] && q.requests[k] + ' short',
          ].filter(Boolean)
          tile(
            slug(k),
            'minimum',
            {
              icon: goodIcon(k),
              tag: String(q.local[k] || 0),
              sub: notes.join(', '),
              tone: q.requests?.[k] ? 'warn' : '',
            },
            { good: k },
          )
        })
        break
      }
      case 'locations': {
        h = slug(data.good)
        icon = goodIcon(data.good)
        const held = s.crew.filter(
          (c, i) => s.hp[i] && [c.kit?.hand, c.kit?.gun, c.kit?.armour].some((v) => v?.[0] === data.good),
        ).length
        desc = (s.stock[data.good] || 0) + ' in store' + (held ? ', and ' + held + ' carried' : '') + '.'
        {
          const n = scarcity(s, data.good)
          ui.stat(n > 1.35 ? 'Scarce' : n < 0.75 ? 'Plentiful' : 'Fair supply', {
            icon: 'star',
            tag: worth(s, data.good).toFixed(1),
            tone: n > 1.35 ? 'warn' : n < 0.75 ? 'good' : '',
            style: 'wide',
            sub: 'What one is worth to traders. A log is usually 1',
          })
          const keep = s.rules[data.good]
          link(
            'Stock rule',
            'rule',
            {
              icon: 'lock',
              sub:
                keep === undefined
                  ? 'Keep some at home and send the rest to outposts'
                  : 'Keeps ' + keep + ' at home and shares out the rest',
            },
            { good: data.good },
          )
        }
        const at = s.sites
          .flatMap((v, i) => (v.local[data.good] ? [i] : []))
          .sort((a, b) => s.sites[b].local[data.good] - s.sites[a].local[data.good])
        if (at.length && owned.length > 1)
          link(
            'Set up a route',
            'route',
            { icon: 'route', sub: 'Send some to another building' },
            { ...blankRoute(-1), id: at[0], good: data.good },
          )
        if (at.length) ui.head('Where it is')
        for (const i of at)
          place(i, '', { tag: String(s.sites[i].local[data.good]), fill: undefined, tone: '' })
        // Then every way to get more: make it, gather it, or go looking.
        const ways = sectors.flatMap((v) => v.recipes.flatMap((r) => (r.out[data.good] ? [[v, r]] : [])))
        const hand = kindOf(data.good)
        if (ways.length || hand) ui.head('How to get more')
        for (const [v, r] of ways) {
          const i = owned.find((i) => s.sites[i].sector === v.id && s.sites[i].rank >= r.rank),
            any = owned.find((i) => s.sites[i].sector === v.id)
          const extra = {
            icon: trades[v.id],
            tint: css(paints[v.id]),
            sub:
              v.title +
              (r.rank > 1 ? ', rank ' + roman[r.rank] : '') +
              (any === undefined ? '. You have none yet' : i === undefined ? '. Yours needs upgrading' : ''),
          }
          if (any === undefined) ui.stat(r.label, extra)
          else
            ui.link(
              r.label,
              () => {
                select(i ?? any)
                open('craft')
              },
              extra,
            )
        }
        if (hand)
          ui.stat(hand.title + ' on the map', {
            icon: 'hand',
            style: 'wide',
            sub: 'Press one and somebody free fetches ' + hand.n + '. It grows back in a day',
          })
        const unseen = s.sites
          .flatMap((v, i) => {
            const n = v.owned || (v.looted && v.stripped) ? 0 : holds(i, data.good)
            const from = (owned.length ? owned : [s.cache]).map((k) => buildings[k]),
              b = buildings[i]
            return n > (v.looted ? 0 : 1) || (n && v.looted)
              ? [[Math.min(...from.map((a) => Math.hypot(a.x - b.x, a.y - b.y))), i]]
              : []
          })
          .sort((a, b) => a[0] - b[0])
          .slice(0, 4)
        if (unseen.length) ui.head('Worth searching')
        for (const [away, i] of unseen)
          place(
            i,
            Math.round(away) +
              ' m away. ' +
              (s.sites[i].threat
                ? plural(s.sites[i].threat, 'zombie') + ' inside'
                : s.sites[i].looted
                  ? 'Not every room has been searched'
                  : 'Not searched yet'),
          )
        break
      }
      case 'arms': {
        h = 'Weapons and armour'
        icon = 'weapon'
        const alive = s.hp.flatMap((hp, i) => (hp ? [i] : []))
        const mind = s.mind || fresh(),
          mood = outlook(mind)
        desc = fighters(s).length + ' of ' + alive.length + ' have a weapon.'
        foot = 'People pick up the best in your stores by themselves. It wears out with use.'
        ui.head('Mindset')
        for (const [label, k] of [
          ['On their own', 'alone'],
          ['Side by side', 'together'],
        ])
          ui.stat(label, {
            icon: k === 'alone' ? 'heart' : 'people',
            tag: Math.round(mind[k] * 100) + '%',
            sub: mood[k],
            fill: mind[k] || undefined,
            tone: mind[k] >= 1 ? 'good' : mind[k] > 0.5 ? 'warn' : 'bad',
            style: 'wide',
          })
        ui.head('In store')
        const kinds = [...Object.keys(hands), ...Object.keys(guns), 'Ammo', ...Object.keys(armour), 'Mods']
        for (const k of kinds)
          if (s.stock[k] || k === 'Melee' || (k === 'Ammo' && s.crew.some((c) => c.kit?.gun)))
            tile(slug(k), 'locations', { icon: goodIcon(k), tag: String(s.stock[k] || 0) }, { good: k })
        ui.head('Who has what')
        for (const i of alive)
          link(
            names[i],
            'person',
            {
              icon: armed(s.crew[i].kit) ? 'weapon' : 'people',
              sub: loadout(i),
              tone: armed(s.crew[i].kit) ? '' : 'warn',
            },
            { who: i },
          )
        break
      }
      case 'rule': {
        const keep = s.rules[data.good],
          set = (n) => act('rule', { good: data.good, keep: n })
        h = slug(data.good) + ' rule'
        icon = goodIcon(data.good)
        desc =
          s.hub < 0
            ? 'You need a main settlement first.'
            : 'Home keeps this many and asks for more when it runs low. The rest goes to whichever outpost has least.'
        ui.toggle('Use a rule for this', keep !== undefined, () => set(keep === undefined ? 20 : null), {
          icon: 'lock',
        })
        if (keep !== undefined)
          ui.dial('Keep at home', keep, [0, 5, 10, 15, 20, 30, 40, 60, 80, 120, 200], set, {
            icon: goodIcon(data.good),
            sub: (s.sites[s.hub]?.local[data.good] || 0) + ' there now',
          })
        break
      }
      case 'trader': {
        const v = s.trader
        h = v ? 'Traders from ' + v.from : 'Traders'
        icon = 'route'
        if (!v) {
          desc = 'Nobody is here. Other camps call by day at a main settlement with walls.'
          break
        }
        const shop = s.sites[v.id]
        desc =
          'They leave in about ' +
          soon((v.until - tick) / 10) +
          '. Swaps come out of the stores at ' +
          here(v.id) +
          '.'
        for (const o of v.offers) {
          const [give, n] = o.give,
            [want, m] = o.want,
            held = shop.local[want] || 0
          ui.act(
            n + ' ' + slug(give).toLowerCase() + ' for ' + m + ' ' + slug(want).toLowerCase(),
            () => act('swap', { key: o.key }),
            {
              icon: goodIcon(give),
              tag: o.left ? '×' + o.left : undefined,
              off: !o.left || held < m,
              sub: !o.left
                ? 'All gone'
                : 'You have ' +
                  held +
                  ' ' +
                  slug(want).toLowerCase() +
                  ' and ' +
                  (shop.local[give] || 0) +
                  ' ' +
                  slug(give).toLowerCase(),
            },
          )
        }
        break
      }
      case 'minimum':
        h = slug(data.good)
        icon = goodIcon(data.good)
        desc = (q.local[data.good] || 0) + ' in store here.'
        if (q.owned) {
          const set = (d) =>
            act('minimum', {
              good: data.good,
              target: q.min[data.good] || 0,
              priority: q.priority[data.good] || 2,
              ...d,
            })
          ui.dial(
            'Keep at least',
            q.min[data.good] || 0,
            [0, 1, 2, 3, 5, 8, 12, 20, 40, 80, 150],
            (target) => set({ target }),
            {
              icon: 'lock',
              text: q.min[data.good] ? String(q.min[data.good]) : 'None',
              sub: 'Couriers leave this many and bring more when it runs low',
            },
          )
          ui.pick('Priority', priorities, q.priority[data.good] || 2, (priority) => set({ priority }))
        }
        if (q.local[data.good])
          link('Send some elsewhere', 'route', { icon: 'route' }, { ...blankRoute(id), good: data.good })
        break
      case 'power':
        h = 'Power and water'
        icon = 'power'
        desc = 'Workstations of rank III and above need electricity.'
        ui.chips([
          { icon: 'power', text: power(q), tone: q.demand && !q.powered ? 'bad' : '' },
          { icon: 'water', text: (q.local.Water || 0) + ' water' },
          { icon: goodIcon('Fuel'), text: (q.local.Fuel || 0) + ' fuel' },
        ])
        ui.toggle('Switched on', !q.off, () => act('power'), { icon: 'power' })
        link('Keep water or fuel in reserve', 'goods', { icon: 'lock' })
        break
      case 'routes': {
        h = 'Supply routes'
        icon = 'route'
        const moving = s.jobs.flatMap((t, k) =>
          t?.op === 'trade' && (id < 0 || t.id === id || t.to === id) ? [k] : [],
        )
        desc =
          plural(routes.length, 'route') +
          ', ' +
          plural(moving.length, 'courier') +
          ' out. Anything a job is short of is fetched without being asked.'
        link(
          'New route',
          'route',
          {
            icon: 'plus',
            sub: 'Keep a building stocked, or move goods once',
            style: routes.length ? '' : 'primary',
          },
          blankRoute(id),
        )
        if (s.drops.length)
          link('Dropped loads', 'drops', {
            icon: 'danger',
            sub: plural(s.drops.length, 'load') + ' to pick up',
            tone: 'warn',
          })
        if (s.trader)
          link('Traders at the gate', 'trader', {
            icon: 'star',
            tone: 'good',
            sub:
              'From ' + s.trader.from + '. ' + plural(s.trader.offers.filter((o) => o.left).length, 'offer'),
          })
        if (id < 0 && Object.keys(s.rules).length) {
          ui.head('Stock rules')
          for (const [k, n] of Object.entries(s.rules))
            tile(slug(k), 'rule', { icon: goodIcon(k), sub: 'Keep ' + n + ' at home' }, { good: k })
        }
        if (routes.length) ui.head('Routes')
        for (const r of routes) {
          // How well it is doing its job, at a glance.
          const got = s.sites[r.to].local[r.good] || 0,
            full = r.once ? undefined : Math.min(1, got / r.target)
          link(
            slug(r.good) + ' to ' + here(r.to),
            'routeView',
            {
              icon: goodIcon(r.good),
              sub:
                'From ' +
                here(r.id) +
                '. ' +
                riskName(peril(r)) +
                ' risk' +
                (r.escort == null ? '' : ', escorted'),
              tag: r.once ? r.target + ' left' : got + ' / ' + r.target,
              fill: full,
              tone: r.once ? '' : full >= 1 ? 'good' : full > 0.3 ? 'warn' : 'bad',
            },
            { key: r.key },
          )
        }
        if (moving.length) ui.head('On the road')
        for (const k of moving) {
          const t = s.jobs[k]
          link(
            names[k],
            'person',
            { icon: goodIcon(t.good), tag: String(t.cargo || t.planned || ''), sub: work(k) },
            { who: k },
          )
        }
        break
      }
      case 'routeView': {
        const r = s.routes.find((a) => a.key === data.key)
        h = 'Supply route'
        icon = 'route'
        if (!r) {
          desc = 'This route has finished.'
          break
        }
        desc =
          (r.once ? 'Moves ' : 'Keeps ') +
          r.target +
          ' ' +
          slug(r.good).toLowerCase() +
          (r.once ? ' from ' : ' at ' + here(r.to) + ', from ') +
          here(r.id) +
          (r.once ? ' to ' + here(r.to) : '') +
          '.'
        ui.stat('Courier', { icon: 'people', sub: r.who < 0 ? 'Whoever is free' : names[r.who] })
        ui.stat(riskName(peril(r)) + ' risk', {
          icon: 'danger',
          fill: peril(r),
          tone: { Low: 'good', Medium: 'warn', High: 'bad' }[riskName(peril(r))],
          style: 'wide',
          sub: 'Long roads, the dark and zombies near the way all add to it',
        })
        if (s.groups.length) {
          ui.head('Escort')
          for (const g of s.groups)
            ui.toggle(
              'Group ' + g.key,
              r.escort === g.key,
              () => act('escort', { key: r.key, group: r.escort === g.key ? null : g.key }),
              { icon: 'people', sub: g.members.map((i) => names[i]).join(', ') },
            )
        } else ui.note('Put people in a group, and it can walk with the courier.', { icon: 'people' })
        ui.pick('Priority', priorities, r.priority, (priority) =>
          act('routePriority', { key: r.key, priority }),
        )
        ui.act('Close this route', () => act('removeRoute', { key: r.key }, true), {
          icon: 'trash',
          style: 'danger',
          sub: 'A loaded courier finishes the trip',
        })
        break
      }
      case 'route': {
        h = 'New route'
        icon = 'route'
        const from = data.id >= 0 ? s.sites[data.id] : null
        link(
          'Goods',
          'goods',
          {
            icon: goodIcon(data.good),
            sub: slug(data.good) + (from ? ', ' + (from.local[data.good] || 0) + ' there now' : ''),
          },
          { r: data },
        )
        link(
          'From',
          'endpoint',
          { icon: 'exit', sub: from ? here(data.id) : 'Choose where to collect' },
          { r: data, from: true },
        )
        link(
          'To',
          'endpoint',
          { icon: 'shelter', sub: data.to >= 0 ? here(data.to) : 'Choose where to deliver' },
          { r: data },
        )
        ui.pick(
          'How often',
          [
            [false, 'Keep stocked'],
            [true, 'Just once'],
          ],
          data.once,
          (once) => edit(data, { once }),
        )
        ui.dial(
          'Amount',
          data.target,
          [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100],
          (target) => edit(data, { target }),
          { icon: 'stores' },
        )
        ui.pick('Priority', priorities, data.priority, (priority) => edit(data, { priority }))
        if (data.id >= 0 && data.to >= 0)
          ui.stat(riskName(peril(data)) + ' risk', {
            icon: 'danger',
            sub: 'More after dark, and with zombies about. A group can escort it',
            style: 'wide',
          })
        ui.toggle('Use a vehicle if there is one', data.vehicle, (vehicle) => edit(data, { vehicle }), {
          icon: 'route',
          sub: owned.some((i) => s.sites[i].vehicle)
            ? 'It carries much more than a pair of hands'
            : 'Carts, vans and trucks come from Transport research at a Garage',
        })
        link(
          'Courier',
          'runner',
          { icon: 'people', sub: data.who < 0 ? 'Whoever is free' : names[data.who] },
          { r: data },
        )
        const set = data.id >= 0 && data.to >= 0 && data.id !== data.to
        ui.act('Start this route', () => set && act('trade', data, true), {
          icon: 'play',
          style: set ? 'primary' : '',
          off: !set,
          sub: set ? '' : 'Choose where from and where to first',
        })
        break
      }
      case 'runner':
        h = 'Choose a courier'
        icon = 'people'
        ui.act('Whoever is free', () => ((data.r.who = -1), back()), { icon: 'check' })
        s.crew.forEach((c, i) => {
          if (s.hp[i]) ui.act(names[i], () => ((data.r.who = i), back()), { icon: 'people', sub: work(i) })
        })
        break
      case 'endpoint':
        h = data.from ? 'Collect from' : 'Deliver to'
        icon = data.from ? 'exit' : 'shelter'
        // The fullest shelves first when collecting, the emptiest when delivering.
        const shelves = s.sites.map((v, i) => [v, i]),
          stock = (v) => (v.local[data.r.good] || 0) * (data.from ? -1 : 1)
        shelves.sort(([a], [b]) => stock(a) - stock(b))
        shelves.forEach(([v, i]) => {
          if (
            data.from ? (v.owned || v.looted || i === s.cache) && i !== data.r.to : v.owned && i !== data.r.id
          )
            place(
              i,
              (v.local[data.r.good] || 0) +
                ' ' +
                slug(data.r.good).toLowerCase() +
                ', ' +
                count(v.local) +
                ' items in all',
              { fill: undefined, tone: '' },
            ).fn = () => {
              data.r[data.from ? 'id' : 'to'] = i
              back()
            }
        })
        if (!ui.rows.length)
          desc = data.from ? 'Search or take over a building first.' : 'Take over another building first.'
        break
      case 'goods': {
        h = 'Choose goods'
        icon = 'stores'
        const store = data.r ? s.sites[data.r.id] : q
        const choose = (k) => {
          if (data.r) {
            data.r.good = k
            return back()
          }
          stack.pop()
          open('minimum', { good: k })
        }
        const have = resources.filter((k) => store?.local[k])
        const draw = (k) =>
          ui.tile(slug(k), () => choose(k), { icon: goodIcon(k), tag: String(store?.local[k] || 0) })
        if (have.length) {
          ui.head('In store here')
          have.forEach(draw)
        }
        goods(
          resources.filter((k) => !have.includes(k)),
          draw,
        )
        break
      }
      case 'drops':
        h = 'Dropped loads'
        icon = 'danger'
        desc =
          'Orange crates on the map. Loads left behind because they were too heavy, or because a courier was killed. Someone is sent after five seconds.'
        for (const d of s.drops)
          if (d.assigned != null) member(d.assigned)
          else
            ui.act(
              d.cargo + ' ' + slug(d.good).toLowerCase() + ' for ' + here(d.to),
              () => act('recover', { id: d.key }),
              { icon: 'stores', sub: 'Send someone now' },
            )
        if (!s.drops.length) desc = 'Nothing has been dropped.'
        break
    }
    const trouble = s.drops.length ? { routes: 'warn' } : {}
    for (const a of warnings(s, tick)) {
      const k = tabOf(a)
      if (k && a.tone !== 'good' && trouble[k] !== 'bad') trouble[k] = a.tone
    }
    return {
      title: h,
      desc,
      foot,
      icon,
      tint,
      rows: ui.rows,
      page,
      who,
      lit: lit || (who >= 0 ? [who] : []),
      depth: stack.length,
      // Orders are meant to be quick, so they are not part of the rest.
      tabs:
        mode === 'quick'
          ? null
          : tabs.map(([page, label, icon]) => ({
              kind: 'tab',
              label,
              icon,
              tone: trouble[page] || '',
              on: (mode === 'building' ? 'sites' : stack[0]?.page || 'overview') === page,
              fn() {
                const next = page === 'overview' ? [] : [{ page, data: {} }]
                if (mode === 'building') return tab(next)
                stack = next
                refresh()
              },
            })),
      inside: ['benches', 'station', 'craft'].includes(page) && !!f,
    }
  }
  const p0 = (q) => (q.sector >= 0 ? trades[q.sector] : 'craft')
  // Another page drawn beside the open one. Pressing anything on it goes there
  // first, so that it works just as it would by itself.
  function beside(ctx, pages, restore) {
    const now = stack
    stack = [...pages]
    const view = render(ctx)
    stack = now
    const first = (fn) =>
      fn &&
      (() => {
        restore()
        fn()
      })
    for (const r of view.rows) {
      for (const k of ['fn', 'less', 'more']) if (typeof r[k] === 'function') r[k] = first(r[k])
      if (r.quick) r.quick = { ...r.quick, fn: first(r.quick.fn) }
      if (r.options) r.options = r.options.map((o) => ({ ...o, fn: first(o.fn) }))
    }
    for (const t of view.tabs || []) t.fn = first(t.fn)
    return view
  }
  return { render, beside, back, reset, open, pages: () => stack }
}
