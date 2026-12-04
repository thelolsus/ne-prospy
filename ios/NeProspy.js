// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-blue; icon-glyph: alarm-clock;

/*
 * ⏰ НеПроспи для iPhone (Scriptable)
 * Розклад пар КФКМГ на віджеті з живим небом, нагадування перед парою
 * і час будильника для команди «Створити будильник» у Командах.
 * Автор: Спиридонов Захар · Telegram @rx8_n
 */

const VERSION = "1.1"
const REPO_RAW = "https://raw.githubusercontent.com/thelolsus/ne-prospy/main/ios/NeProspy.js"
// Ключ Google Gemini для «Свій розклад з фото». Порожній — скрипт попросить свій ключ (aistudio.google.com/apikey).
const GEMINI_KEY = ""

// ===CORE START (чиста логіка, без Scriptable — тестується окремо)
const Core = (() => {
  const URL = "https://docs.google.com/spreadsheets/d/1pl0PFC1jJ-75NUjiePCFvZuae8qpUQ4cBYxAfsi0ULQ/export?format=csv&gid=0"
  const DAYS = {
    "ПОНЕДІЛОК": 1, "ВІВТОРОК": 2, "СЕРЕДА": 3, "ЧЕТВЕР": 4,
    "П'ЯТНИЦЯ": 5, "П’ЯТНИЦЯ": 5, "ПʼЯТНИЦЯ": 5, "ПЯТНИЦЯ": 5, "СУБОТА": 6,
  }
  const day = s => DAYS[String(s).toUpperCase().trim()] || null

  /** Рядки CSV з урахуванням лапок. */
  function rows(t) {
    const out = []
    let sb = "", q = false
    for (let i = 0; i < t.length; i++) {
      const c = t[i], n = t[i + 1]
      if (c === '"') {
        if (q && n === '"') { sb += '""'; i++ } else { sb += '"'; q = !q }
      } else if (c !== "\r") {
        if (c === "\n" && !q) { out.push(sb); sb = "" } else sb += c
      }
    }
    if (sb.length) out.push(sb)
    return out
  }

  function cells(row) {
    const out = []
    let sb = "", q = false
    for (let i = 0; i < row.length; i++) {
      const c = row[i]
      if (c === '"') {
        if (q && row[i + 1] === '"') { sb += '"'; i++ } else q = !q
      } else if (c === "," && !q) { out.push(sb.trim()); sb = "" } else sb += c
    }
    out.push(sb.trim())
    return out
  }

  const W1 = /(?:^|\s)1[-\s]?(?:й\s+)?тиждень|тиждень\s*1|^i\s+тиждень|перший\s+тиждень|непарний\s+тиждень/i
  const W2 = /(?:^|\s)2[-\s]?(?:й\s+)?тиждень|тиждень\s*2|^ii\s+тиждень|другий\s+тиждень|парний\s+тиждень/i
  const WMARK = /(?:^|\s)(?:1|2|i{1,2})\s*[-–.]?\s*тиждень[:\-]?\s*/gi
  const WSPLIT = /(?:1|i)\s*[-–.]?\s*тиждень[:\-]?\s*(.*?)\/\s*(?:2|ii)\s*[-–.]?\s*тиждень[:\-]?\s*(.*)/i
  const TIME = /^(?:\d+\)\s*)?(\d{1,2}):?(\d{2})?\s*[-–]\s*(\d{1,2}):?(\d{2})?$/
  const NUM = /^(\d+)\)|(\d+)\s*[-\s]?(?:а|я)?\s*пара|пара\s*(\d+)|^(\d+)$/

  function weekOf(t) {
    const e = t.toLowerCase().trim()
    return W1.test(e) ? 1 : W2.test(e) ? 2 : null
  }
  const clean = t => t.replace(WMARK, "").trim()
  function weekSplit(t) {
    const e = t.trim()
    if (!e) return null
    const m = e.match(WSPLIT)
    if (m) return [m[1].trim(), m[2].trim()]
    if (e.includes("/")) {
      const p = e.split("/").map(x => x.trim())
      if (p.length >= 2) return [p[0], p[1]]
    }
    return null
  }
  function subSplit(t) {
    if (!t.includes(";")) return null
    const p = t.split(";").map(x => x.trim())
    return p.length < 2 ? null : [p[0], p[1]]
  }
  const blank = t => { const x = t.trim(); return !x || x === "-" || x === "—" || x === "–" }
  const or = (s, d) => s ? s : d

  function cell(s, t, r) {
    const ss = subSplit(s), ts = subSplit(t), rs = subSplit(r)
    if (ss || ts || rs) {
      const [s1, s2] = ss || [s, s], [t1, t2] = ts || [t, t], [r1, r2] = rs || [r, r]
      const out = []
      if (!(blank(s1) && blank(t1))) out.push({ subject: or(s1, "-"), teacher: or(t1, "-"), room: or(r1, "-"), week: 0, sub: 1 })
      if (!(blank(s2) && blank(t2))) out.push({ subject: or(s2, "-"), teacher: or(t2, "-"), room: or(r2, "-"), week: 0, sub: 2 })
      return out
    }
    const sw = weekSplit(s), tw = weekSplit(t), rw = weekSplit(r)
    if (sw || tw || rw) {
      const [s1, s2] = sw || [s, s], [t1, t2] = tw || [t, t], [r1, r2] = rw || [r, r]
      const a = clean(s1), b = clean(s2), c = clean(t1), d = clean(t2)
      const out = []
      if (!(blank(a) && blank(c))) out.push({ subject: or(a, "Невідомий предмет"), teacher: c, room: clean(r1), week: 1, sub: 0 })
      if (!(blank(b) && blank(d))) out.push({ subject: or(b, "Невідомий предмет"), teacher: d, room: clean(r2), week: 2, sub: 0 })
      return out
    }
    const w = weekOf(s) || weekOf(t) || weekOf(r) || 0
    return [{ subject: or(clean(s), "Невідомий предмет"), teacher: clean(t), room: clean(r), week: w, sub: 0 }]
  }

  // ---- дати (локальний час телефона)
  const epochDay = d => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5)
  const fromEpoch = e => { const u = new Date(e * 864e5); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate()) }
  const dow = d => d.getDay() === 0 ? 7 : d.getDay()
  const mondayEpoch = d => epochDay(d) - (dow(d) - 1)
  const at = (d, min) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(min / 60), min % 60)
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
  const fmt = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`
  const fmtD = d => fmt(d.getHours() * 60 + d.getMinutes())

  /** 1-й тиждень — той, на який припадає 1 вересня. */
  function autoWeek(today) {
    const year = today.getMonth() >= 8 ? today.getFullYear() : today.getFullYear() - 1
    const sep = new Date(year, 8, 1)
    const start = mondayEpoch(sep)
    const weeks = Math.floor((epochDay(today) - start) / 7)
    return ((weeks % 2) + 2) % 2 === 0 ? 1 : 2
  }

  function parse(csv, today = new Date()) {
    const rs = rows(csv).filter(x => x.trim())
    const fmtCell = rs[1] ? (cells(rs[1])[6] || "").trim().toLowerCase() : ""
    const online = fmtCell === "онлайн" || fmtCell === "online"
    let week = null
    outer: for (let o = 0; o < Math.min(5, rs.length); o++) {
      const c = cells(rs[o])
      for (let i = 3; i <= 6; i++) {
        const u = (c[i] || "").trim().toLowerCase()
        if (!u) continue
        if (u === "авто" || u === "auto") break
        if (["перший", "1", "i", "непарний", "перша"].includes(u)) { week = 1; break outer }
        if (["другий", "2", "ii", "парний", "друга"].includes(u)) { week = 2; break outer }
      }
    }
    if (week == null) {
      for (const o of rs.slice(0, 10)) {
        const w = weekOf(cells(o).join(" "))
        if (w != null) { week = w; break }
      }
    }
    const timeCol = online ? 11 : 0
    const items = [], groups = new Set(), times = []
    let cols = [], cur = null, firstMonday = true, pos = 0
    for (let r = 0; r < rs.length; r++) {
      const n = cells(rs[r])
      const first = n[0].trim()
      if (first.toUpperCase().includes("РОЗКЛАД")) continue
      const lower = n.map(x => x.toLowerCase())
      if (first.toLowerCase() === "час" || (lower.includes("предмет") && lower.includes("викладач"))) {
        const skip = ["час", "предмет", "викладач", "аудиторія", "аудиторiя", ""]
        cols = []
        for (let i = 1; i < n.length; i++) {
          const v = n[i].trim()
          if (v && !skip.includes(v.toLowerCase())) cols.push({ name: v, col: i })
        }
        cols.forEach(c => groups.add(c.name))
        if (r + 1 < rs.length && cells(rs[r + 1]).some(x => x.toLowerCase() === "предмет" || x.toLowerCase() === "викладач")) r++
        continue
      }
      const d = day(first)
      if (d != null) {
        if (cur === 1 && d !== 1) firstMonday = false
        cur = d; pos = 0
        continue
      }
      for (const o of n) {
        const y = day(o)
        if (y == null) continue
        if (cur === 1 && y !== 1) firstMonday = false
        cur = y; pos = 0
        break
      }
      if (cur == null || !cols.length) continue
      let slot = null
      if (firstMonday && cur === 1) {
        const raw = (n[timeCol] || "").trim()
        const m = raw.match(TIME)
        if (m) {
          const nm = raw.toLowerCase().trim().match(NUM)
          let num = nm ? parseInt(nm.slice(1).find(x => x) || "", 10) : NaN
          if (!(num >= 1 && num <= 10)) num = times.length + 1
          const s = parseInt(m[1], 10) * 60 + parseInt(m[2] || "0", 10)
          const e = parseInt(m[3], 10) * 60 + parseInt(m[4] || "0", 10)
          slot = { start: s, end: e, num }
          times.push(slot)
        }
      } else if (!firstMonday && times.length) {
        if (pos < times.length) slot = times[pos]
        pos++
      }
      if (slot) {
        for (const c of cols) {
          const s = (n[c.col] || "").trim(), t = (n[c.col + 1] || "").trim(), rm = (n[c.col + 2] || "").trim()
          if (!s && !t && !rm) continue
          if (s.includes("#ERROR") || s.includes("#REF")) continue
          if (!s && !t) continue
          for (const x of cell(s, t, rm)) items.push({ day: cur, num: slot.num, group: c.name, ...x })
        }
      }
    }
    const sorted = [...times].sort((a, b) => a.num - b.num)
    const max = sorted.reduce((m, x) => Math.max(m, x.num), 0)
    let bells = []
    for (let i = 1; i <= max; i++) { const f = sorted.find(x => x.num === i); if (f) bells.push([f.start, f.end]) }
    if (bells.length !== max) bells = sorted.map(x => [x.start, x.end])
    return {
      items, bells, online,
      groups: [...groups].sort((a, b) => a.localeCompare(b, "uk")),
      currentWeek: week || autoWeek(today),
    }
  }

  const tidy = s => { const x = s.trim(); return (blank(x) || x.toUpperCase() === "TBD" || x.startsWith("Невідомий")) ? "" : x }

  /** Розклад однієї групи. sub: 0 — обидві підгрупи. */
  function lessonsFor(res, group, sub) {
    return res.items.filter(it => it.group === group && (sub === 0 || it.sub === 0 || it.sub === sub)).map(it => ({
      day: it.day, num: it.num, week: it.week,
      subject: tidy(it.subject) || it.subject.trim(),
      room: tidy(it.room), teacher: tidy(it.teacher),
      kind: sub === 0 && it.sub > 0 ? `${it.sub} підгр.` : "",
    }))
  }
  const hasSubgroups = (res, group) => res.items.some(it => it.group === group && it.sub > 0)

  /** Розклад, який зберігаємо: пари групи, дзвінки й «якір» 1-го тижня. */
  function timetable(res, group, sub, now = new Date()) {
    const monday = mondayEpoch(now)
    return {
      group, sub, online: res.online,
      lessons: lessonsFor(res, group, sub),
      bells: res.bells,
      anchor: res.currentWeek === 1 ? monday : monday - 7,
    }
  }

  /** 1 чи 2 — який тиждень у дату d. */
  function parity(tt, d) {
    const w = Math.floor((mondayEpoch(d) - tt.anchor) / 7)
    return ((w % 2) + 2) % 2 === 0 ? 1 : 2
  }

  function slotsOn(tt, d) {
    const p = parity(tt, d)
    return tt.lessons
      .filter(l => l.day === dow(d) && (l.week === 0 || l.week === p))
      .sort((a, b) => a.num - b.num)
      .map(l => { const b = tt.bells[l.num - 1]; return b ? { lesson: l, start: at(d, b[0]), end: at(d, b[1]) } : null })
      .filter(x => x)
  }

  /** Поточна пара, наступна і весь день, про який мова (сьогодні чи найближчий з парами). */
  function status(tt, now = new Date()) {
    const today = slotsOn(tt, now)
    const current = today.find(s => now >= s.start && now < s.end) || null
    if (today.some(s => now < s.end)) {
      const next = today.find(s => now < s.start && (!current || s.start >= current.end)) || null
      return { now, current, next, day: now, slots: today }
    }
    for (let i = 1; i <= 14; i++) {
      const d = addDays(now, i)
      const s = slotsOn(tt, d)
      if (s.length) return { now, current: null, next: s[0], day: d, slots: s }
    }
    return { now, current: null, next: null, day: null, slots: [] }
  }

  /** Коли віджету оновитись: початок/кінець пари або північ. */
  function nextBoundary(tt, now = new Date()) {
    const mid = addDays(now, 1)
    const b = slotsOn(tt, now).flatMap(s => [s.start, s.end]).filter(t => t > now).sort((a, c) => a - c)[0]
    return b || mid
  }

  /** Будильник на день d (за lead хв до першої пари) або null. */
  function alarmFor(tt, cfg, d) {
    if (!cfg.alarm) return null
    const e = epochDay(d)
    if ((cfg.skip || []).includes(e)) return null
    if ((cfg.holidays || []).some(([a, b]) => e >= a && e <= b)) return null
    const first = slotsOn(tt, d)[0]
    return first ? { time: new Date(first.start.getTime() - cfg.lead * 60000), first, day: d } : null
  }

  /** Найближчий будильник після after. */
  function nextAlarm(tt, cfg, after = new Date()) {
    for (let i = 0; i <= 15; i++) {
      const a = alarmFor(tt, cfg, addDays(after, i))
      if (a && a.time > after) return a
    }
    return null
  }

  /** Текст дня — щоб помітити зміни в розкладі. */
  const dayText = (tt, d) => slotsOn(tt, d).map(s => `${s.lesson.num}. ${s.lesson.subject}${s.lesson.room ? " · " + s.lesson.room : ""}`).join("\n")

  // ---- сонце (схід/захід за місцем телефона)
  function sunDay(d, lat, lon) {
    const start = new Date(d.getFullYear(), 0, 0)
    const n = Math.round((at(d, 720) - start) / 864e5)
    const rad = x => x * Math.PI / 180
    const decl = rad(23.44 * Math.sin(2 * Math.PI * (284 + n) / 365))
    const b = 2 * Math.PI * (n - 81) / 364
    const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
    const tz = -at(d, 720).getTimezoneOffset() / 60
    const noon = 720 - (lon - 15 * tz) * 4 - eot
    const la = rad(lat)
    const c = (Math.sin(rad(-0.833)) - Math.sin(la) * Math.sin(decl)) / (Math.cos(la) * Math.cos(decl))
    const h = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI * 4
    return { rise: Math.floor(noon - h), set: Math.floor(noon + h) }
  }

  /** [висота сонця -1..1, частка шляху 0..1] — вдень для сонця, вночі для місяця. */
  function sunPhase(t, lat, lon) {
    const m = t.getHours() * 60 + t.getMinutes() + t.getSeconds() / 60
    const d = sunDay(t, lat, lon)
    if (m >= d.rise && m <= d.set) {
      const f = (m - d.rise) / (d.set - d.rise)
      return [Math.sin(Math.PI * f), f]
    }
    const night = 1440 - (d.set - d.rise)
    const since = m > d.set ? m - d.set : m + 1440 - d.set
    const f = since / night
    return [-Math.sin(Math.PI * f), f]
  }

  // ---- свій розклад з фото: відповідь ШІ → пари й дзвінки
  const DEFAULT_BELLS = [[510, 590], [605, 685], [700, 780], [795, 875], [890, 970], [985, 1065], [1080, 1160]]
  const L = "а-яіїєґёa-z'’ʼ"
  const WEEK1 = new RegExp(`(?:^|[^${L}0-9])(?:чис[${L}]*|числ[${L}]*|непарн[${L}]*|верхн[${L}]*|(?:1|i)\\s*-?\\s*(?:й|ий)?\\s*тиж[${L}]*)\\.?`)
  const WEEK2 = new RegExp(`(?:^|[^${L}0-9])(?:знам[${L}]*|парн[${L}]*|нижн[${L}]*|(?:2|ii)\\s*-?\\s*(?:й|ий|гий)?\\s*тиж[${L}]*)\\.?`)
  const TEACHER = /^[А-ЯІЇЄҐA-Z][а-яіїєґ'’ʼa-z]+(?:-[А-ЯІЇЄҐA-Z][а-яіїєґ'’ʼa-z]+)?\s+[А-ЯІЇЄҐA-Z]\.\s*[А-ЯІЇЄҐA-Z]\.?$/
  const markWeek = s => { const x = String(s || "").toLowerCase(); return WEEK1.test(x) ? 1 : WEEK2.test(x) ? 2 : 0 }
  const stripWeek = s => String(s || "").replace(new RegExp(WEEK1.source, "gi"), " ").replace(new RegExp(WEEK2.source, "gi"), " ").replace(/\s+/g, " ").replace(/[\s,;.(]+$/, "").trim()
  const hm = s => { const m = String(s || "").match(/^\s*(\d{1,2})\s*[:.]\s*(\d{2})\s*$/); if (!m) return null; const h = +m[1], mm = +m[2]; return h < 24 && mm < 60 ? h * 60 + mm : null }
  const kindOf = k => { k = String(k || "").trim().toLowerCase(); return k.startsWith("лек") ? "Лекція" : k.startsWith("пр") ? "Практика" : k.startsWith("лаб") ? "Лабораторна" : k.startsWith("сем") ? "Семінар" : k.startsWith("конс") ? "Консультація" : "" }
  const letters = s => /[A-Za-zА-Яа-яІіЇїЄєҐґ]/.test(s)

  /** {lessons, bells:{номер:[початок,кінець]}} з JSON, який повернув ШІ. Тиждень: 0 — щотижня, 1 — чисельник, 2 — знаменник. */
  function fromAi(o, bellsOnly) {
    const bells = {}
    for (const b of (o && o.bells) || []) {
      const s = hm(b.start), e = hm(b.end), n = +b.num
      if (n >= 1 && n <= 12 && s != null && e != null && e > s) bells[n] = [s, e]
    }
    const lessons = []
    if (!bellsOnly) for (const x of (o && o.lessons) || []) {
      const day = +x.day, num = +x.num
      if (!(day >= 1 && day <= 7) || !(num >= 1 && num <= 12)) continue
      const s = hm(x.start), e = hm(x.end)
      if (s != null && e != null && e > s && !bells[num]) bells[num] = [s, e]
      let room = String(x.room || "").trim().replace(/^ауд\.?\s*/i, "")
      let week = markWeek(x.week)
      if (room && markWeek(room)) { week = week || markWeek(room); room = "" } // ШІ інколи кладе позначку тижня в аудиторію
      let subject = String(x.subject || "").replace(/\s+/g, " ").trim()
      if (!week && markWeek(subject)) week = markWeek(subject)
      subject = stripWeek(subject)
      const teacher = TEACHER.test(String(x.teacher || "").trim()) ? String(x.teacher).trim() : ""
      const kind = kindOf(x.kind)
      // «Фізика / Хімія» — чисельник / знаменник
      const parts = subject.split(/\s*(?:\/|\|)\s*/).filter(letters)
      const list = parts.length === 2 && !week ? [[parts[0], 1], [parts[1], 2]] : [[subject, week]]
      for (const [sub, w] of list) {
        if (!letters(sub)) continue
        lessons.push({ day, num, week: w, subject: sub.charAt(0).toUpperCase() + sub.slice(1), room, teacher, kind })
      }
    }
    lessons.sort((a, b) => a.day - b.day || a.num - b.num || a.week - b.week)
    return { lessons, bells }
  }

  /** Знайдені дзвінки поверх наявних: заміна за номером, список дорощується. */
  function mergeBells(old, found) {
    const keys = Object.keys(found).map(Number)
    if (!keys.length) return old
    const n = Math.max(old.length, ...keys)
    const out = []
    for (let i = 1; i <= n; i++) {
      const p = out[i - 2]
      out.push(found[i] || old[i - 1] || (p ? [p[1] + 15, p[1] + 15 + (p[1] - p[0])] : DEFAULT_BELLS[0]))
    }
    return out
  }

  return {
    DEFAULT_BELLS, fromAi, mergeBells,
    URL, rows, cells, parse, lessonsFor, hasSubgroups, timetable, parity, slotsOn, status, nextBoundary,
    alarmFor, nextAlarm, dayText, sunDay, sunPhase, autoWeek,
    epochDay, fromEpoch, dow, addDays, at, fmt, fmtD, mondayEpoch,
  }
})()
// ===CORE END

if (typeof Script !== "undefined") await main()

// ======================================================================
// Нижче — усе, що працює лише в Scriptable на iPhone.

async function main() {
  const C = {
    BG: "#0E1117", CARD: "#181C25", CARD2: "#222836", TEXT: "#F1F5F9", MUTED: "#94A3B8",
    HINT: "#5B6878", ACCENT: "#FFB547", BLUE: "#7C9CFF", GREEN: "#4ADE80", RED: "#F87171",
  }
  const DAYS_SHORT = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"]
  const DAYS_FULL = ["Понеділок", "Вівторок", "Середа", "Четвер", "П'ятниця", "Субота", "Неділя"]
  const DAYS_ACC = ["понеділок", "вівторок", "середу", "четвер", "п'ятницю", "суботу", "неділю"]
  const MONTHS = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"]
  const col = (hex, a = 1) => new Color(hex, a)

  // ---------------- сховище
  const fm = FileManager.local()
  const dir = fm.joinPath(fm.documentsDirectory(), "neprospy")
  if (!fm.fileExists(dir)) fm.createDirectory(dir, true)
  const file = n => fm.joinPath(dir, n)
  const readJson = (n, d) => { try { return fm.fileExists(file(n)) ? JSON.parse(fm.readString(file(n))) : d } catch (e) { return d } }
  const writeJson = (n, v) => fm.writeString(file(n), JSON.stringify(v))

  const cfg = Object.assign({
    group: null, sub: 0,
    alarm: true, lead: 75,
    remind: 5,        // хв до пари, 0 — не нагадувати
    recheck: true,    // «Ти вже на ногах?» через 5 хв після будильника
    skip: [], holidays: [],
    lat: 50.45, lon: 30.52, geoAt: 0,
    updateCheck: 0,
  }, readJson("config.json", {}))
  const saveCfg = () => writeJson("config.json", cfg)
  let tt = readJson("timetable.json", null)
  let meta = readJson("meta.json", { synced: 0, error: "" })
  const today0 = new Date()
  cfg.skip = (cfg.skip || []).filter(e => e >= Core.epochDay(today0))

  // ---------------- мережа
  async function download() {
    const r = new Request(Core.URL)
    r.timeoutInterval = 25
    r.headers = { Accept: "text/csv, text/plain, */*" }
    const s = await r.loadString()
    if (!r.response || r.response.statusCode >= 400) throw new Error("HTTP " + (r.response ? r.response.statusCode : "?"))
    return s
  }

  /** Підтягує свіжий розклад. Повертає true, якщо щось змінилось. */
  async function sync(notify) {
    if (!cfg.group || cfg.source === "photo") return false // свій розклад з фото з сайту не оновлюється
    try {
      const res = Core.parse(await download())
      if (!res.groups.includes(cfg.group)) throw new Error(`Групи ${cfg.group} більше немає в таблиці`)
      const fresh = Core.timetable(res, cfg.group, cfg.sub)
      const old = tt
      const changed = !old || JSON.stringify(old) !== JSON.stringify(fresh)
      tt = fresh
      writeJson("timetable.json", tt)
      meta = { synced: Date.now(), error: "" }
      writeJson("meta.json", meta)
      if (notify && old && changed) {
        const tmr = Core.addDays(new Date(), 1)
        const before = Core.dayText(old, tmr), after = Core.dayText(tt, tmr)
        if (before !== after) {
          const n = new Notification()
          n.title = "Розклад на завтра змінився"
          n.body = after || "Завтра пар немає"
          n.threadIdentifier = "neprospy"
          await n.schedule()
        }
      }
      return changed
    } catch (e) {
      meta.error = String(e.message || e)
      writeJson("meta.json", meta)
      return false
    }
  }
  const stale = () => Date.now() - (meta.synced || 0) > 3 * 3600e3

  async function loadAll() {
    const res = Core.parse(await download())
    writeJson("groups.json", res.groups)
    return res
  }

  async function updateGeo() {
    if (Date.now() - (cfg.geoAt || 0) < 7 * 864e5) return
    try {
      Location.setAccuracyToThreeKilometers()
      const l = await Location.current()
      cfg.lat = Math.round(l.latitude * 100) / 100
      cfg.lon = Math.round(l.longitude * 100) / 100
      cfg.geoAt = Date.now()
      saveCfg()
    } catch (e) { /* без місця — небо за Києвом */ }
  }

  // ---------------- розклад з фото: читає ШІ (Google Gemini)
  const KEY_NAME = "neprospy.gemini"
  const aiKey = () => GEMINI_KEY || (Keychain.contains(KEY_NAME) ? Keychain.get(KEY_NAME) : "")
  // Flash з коротким обдумуванням — точно й за кілька секунд; далі запасні, якщо модель перевантажена чи ліміт вичерпано
  const AI_MODELS = ["gemini-3.5-flash", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3.5-flash-lite"]
  const AI_PROMPT = [
    "На фото — розклад занять (пар) студента. Випиши лише пари й дзвінки, більше нічого: без заголовків, дат, груп, підписів, приміток.",
    "Для кожної пари:",
    "- day: день тижня 1..7 (1 = понеділок);",
    "- num: номер пари (якщо номера немає — порядковий у цьому дні; якщо є час — за дзвінками);",
    "- subject: назва предмета як на фото, без виду заняття, аудиторії та викладача;",
    "- room: аудиторія як на фото («301», «118а», «спортзал»), або порожньо;",
    "- teacher: викладач у вигляді «Прізвище І.Б.» (з ініціалами), або порожньо;",
    "- kind: вид заняття, якщо вказаний («лекція», «практика», «лабораторна», «семінар», «консультація»), або порожньо;",
    "- week: позначка тижня точно як на фото («чис.», «знам.», «1 тиж.», «2 тиж.», «непарний», «парний»…), або порожньо, якщо її немає. Не вгадуй тиждень: лише переписуй позначку.",
    "- start, end: час пари ГГ:ХХ, якщо видно поруч з парою.",
    "Якщо в одній клітинці дві пари через «/» (різні тижні) — запиши одним записом як на фото: subject «Фізика / Хімія».",
    "Якщо дві пари в одній клітинці одна над одною під рискою — так само один запис «верхня / нижня».",
    "bells: окремий розклад дзвінків, якщо він є на фото (номер, початок, кінець).",
    "Порожні клітинки та «—» пропускай. Нічого не вигадуй: чого не видно — того немає. Назви пиши мовою фото.",
  ].join("\n")
  const AI_PROMPT_BELLS = "На фото — розклад дзвінків навчального закладу. Випиши лише дзвінки: номер пари, початок і кінець (ГГ:ХХ, 24 години). Перерви не пиши. Пари (предмети) не пиши. Нічого не вигадуй. Поверни lessons порожнім."
  const AI_SCHEMA = (() => {
    const s = { type: "STRING" }, i = { type: "INTEGER" }
    return {
      type: "OBJECT", required: ["lessons", "bells"], properties: {
        lessons: { type: "ARRAY", items: { type: "OBJECT", required: ["day", "num", "subject"], properties: { day: i, num: i, subject: s, room: s, teacher: s, kind: s, week: s, start: s, end: s } } },
        bells: { type: "ARRAY", items: { type: "OBJECT", required: ["num", "start", "end"], properties: { num: i, start: s, end: s } } },
      },
    }
  })()

  /** Фото → не більше 2000 px по більшій стороні, JPEG у base64. */
  function photoData(img) {
    const max = 2000, k = Math.min(1, max / Math.max(img.size.width, img.size.height))
    let out = img
    if (k < 1) {
      const ctx = new DrawContext()
      ctx.size = new Size(Math.round(img.size.width * k), Math.round(img.size.height * k))
      ctx.respectScreenScale = false
      ctx.drawImageInRect(img, new Rect(0, 0, ctx.size.width, ctx.size.height))
      out = ctx.getImage()
    }
    return Data.fromJPEG(out).toBase64String()
  }

  async function aiRead(img, bellsOnly) {
    const body = JSON.stringify({
      contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: photoData(img) } }, { text: bellsOnly ? AI_PROMPT_BELLS : AI_PROMPT }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json", responseSchema: AI_SCHEMA, thinkingConfig: { thinkingLevel: "low" } },
    })
    let last = "ШІ недоступний", quota = false
    for (const m of AI_MODELS) {
      try {
        const r = new Request(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`)
        r.method = "POST"
        r.timeoutInterval = 30
        r.headers = { "Content-Type": "application/json; charset=utf-8", "x-goog-api-key": aiKey() }
        r.body = body
        const s = await r.loadString()
        const code = r.response ? r.response.statusCode : 0
        if (code === 429) { quota = true; continue }
        if (code === 400 && /API key|API_KEY/i.test(s)) throw new Error("Ключ ШІ не підходить")
        if (code < 200 || code >= 300) { last = `ШІ: HTTP ${code}`; continue }
        const parts = (((JSON.parse(s).candidates || [])[0] || {}).content || {}).parts || []
        const txt = parts.map(p => p.text || "").join("").trim().replace(/^```json/, "").replace(/```$/, "")
        return Core.fromAi(JSON.parse(txt), bellsOnly)
      } catch (e) {
        if (String(e.message).startsWith("Ключ")) throw e
        last = String(e.message || e)
      }
    }
    throw new Error(quota ? "Ліміт ШІ на сьогодні вичерпано — спробуй завтра" : last)
  }

  /** Попросити свій ключ, якщо вбудованого немає. */
  async function ensureKey() {
    if (aiKey()) return true
    const a = new Alert()
    a.title = "Ключ для ШІ"
    a.message = "Фото розкладу читає Google Gemini. Потрібен безкоштовний ключ: aistudio.google.com/apikey → «Create API key». Скопіюй і встав сюди."
    a.addSecureTextField("Ключ", "")
    a.addAction("Зберегти")
    a.addAction("Відкрити сайт")
    a.addCancelAction("Скасувати")
    const i = await a.presentAlert()
    if (i === 1) { Safari.open("https://aistudio.google.com/apikey"); return false }
    const k = i === 0 ? a.textFieldValue(0).trim() : ""
    if (!k) return false
    Keychain.set(KEY_NAME, k)
    return true
  }

  /** Що зрозумів ШІ — показати перед збереженням. true — зберегти. */
  async function previewImport(res, bellsOnly) {
    let ok = false
    const t = new UITable()
    t.showSeparators = false
    const r0 = new UITableRow(); r0.height = 80; r0.backgroundColor = col(C.BG)
    const days = new Set(res.lessons.map(l => l.day)).size, nb = Object.keys(res.bells).length
    const h = r0.addText(bellsOnly ? "Дзвінки з фото" : "Розклад з фото", bellsOnly ? `✓ Зрозумів дзвінків: ${nb}` : `✓ Зрозумів: ${res.lessons.length} пар у ${days} днях, дзвінків: ${nb}`)
    h.titleFont = Font.boldSystemFont(22); h.titleColor = col(C.TEXT); h.subtitleColor = col(C.GREEN)
    t.addRow(r0)
    let day = 0
    for (const l of res.lessons) {
      if (l.day !== day) {
        day = l.day
        const c = new UITableRow(); c.height = 38; c.backgroundColor = col(C.BG)
        const ct = c.addText(DAYS_FULL[day - 1].toUpperCase()); ct.titleFont = Font.boldSystemFont(12); ct.titleColor = col(C.MUTED)
        t.addRow(c)
      }
      const r = new UITableRow(); r.height = 60; r.backgroundColor = col(C.CARD)
      const sub = [l.room && `ауд. ${l.room}`, l.kind, l.teacher, l.week ? `лише ${l.week}-й тиждень` : ""].filter(x => x).join(" · ")
      const x = r.addText(`${l.num}  ${l.subject}`, sub)
      x.titleFont = Font.semiboldSystemFont(16); x.titleColor = col(C.TEXT); x.subtitleColor = col(C.MUTED)
      t.addRow(r)
    }
    const keys = Object.keys(res.bells).map(Number).sort((a, b) => a - b)
    if (keys.length) {
      const c = new UITableRow(); c.height = 38; c.backgroundColor = col(C.BG)
      const ct = c.addText("ДЗВІНКИ"); ct.titleFont = Font.boldSystemFont(12); ct.titleColor = col(C.MUTED)
      t.addRow(c)
      for (const n of keys) {
        const r = new UITableRow(); r.height = 44; r.backgroundColor = col(C.CARD)
        const x = r.addText(`${n} пара   ${Core.fmt(res.bells[n][0])}–${Core.fmt(res.bells[n][1])}`); x.titleColor = col(C.TEXT)
        t.addRow(r)
      }
    }
    const note = new UITableRow(); note.height = 60; note.backgroundColor = col(C.BG)
    const nt = note.addText("Щось не так — скасуй і сфотографуй рівніше, при доброму світлі.")
    nt.titleFont = Font.systemFont(13); nt.titleColor = col(C.HINT)
    t.addRow(note)
    // рядки-кнопки: натискання закриває таблицю (кнопка всередині рядка цього не робить)
    const yes = new UITableRow(); yes.height = 58; yes.backgroundColor = col(C.ACCENT)
    const yt = yes.addText("✓ Зберегти"); yt.titleFont = Font.boldSystemFont(18); yt.titleColor = col("#1A1206"); yt.centerAligned()
    yes.dismissOnSelect = true; yes.onSelect = () => { ok = true }
    t.addRow(yes)
    const no = new UITableRow(); no.height = 52; no.backgroundColor = col(C.BG)
    const nx = no.addText("Скасувати"); nx.titleColor = col(C.MUTED); nx.centerAligned()
    no.dismissOnSelect = true; no.onSelect = () => { ok = false }
    t.addRow(no)
    await t.present(false)
    return ok
  }

  /** Свій розклад (або лише дзвінки) з фото. true — розклад змінився. */
  async function photoImport(bellsOnly) {
    if (!bellsOnly && cfg.group && cfg.source !== "photo") {
      const i = await sheet("Свій розклад з фото", `Замість розкладу ${cfg.group} з сайту коледжу буде твій — з фото. Сам він більше не оновлюватиметься.`, ["Продовжити"])
      if (i !== 0) return false
    }
    if (!(await ensureKey())) return false
    const i = await sheet(bellsOnly ? "Дзвінки з фото" : "Розклад з фото", "Фото прочитає ШІ (надсилається в Google Gemini). Знімай рівно, щоб текст був чіткий.", ["🖼 Вибрати фото", "📸 Сфотографувати"])
    if (i < 0) return false
    let img
    try { img = i === 0 ? await Photos.fromLibrary() : await Photos.fromCamera() } catch (e) { return false }
    if (!img) return false
    let res
    try { res = await aiRead(img, bellsOnly) } catch (e) {
      if (String(e.message).startsWith("Ключ") && !GEMINI_KEY) Keychain.remove(KEY_NAME)
      await info("Не вдалося прочитати", `${e.message || e}\nПеревір інтернет і спробуй ще раз.`)
      return false
    }
    if (bellsOnly ? !Object.keys(res.bells).length : !res.lessons.length) {
      await info("Нічого не знайшов", bellsOnly ? "На фото не видно дзвінків. Спробуй чіткіше фото." : "На фото не видно пар. Спробуй чіткіше фото — увесь розклад у кадрі, рівно, при доброму світлі.")
      return false
    }
    if (!(await previewImport(res, bellsOnly))) return false
    if (bellsOnly) {
      tt.bells = Core.mergeBells(tt.bells, res.bells)
    } else {
      const monday = Core.mondayEpoch(new Date())
      let week = 1
      if (res.lessons.some(l => l.week)) {
        const w = await sheet("Який зараз тиждень?", "У розкладі є пари лише чисельника чи знаменника.", ["1-й (чисельник)", "2-й (знаменник)"])
        if (w < 0) return false
        week = w + 1
      }
      const base = tt && cfg.source === "photo" ? tt.bells : Core.DEFAULT_BELLS
      tt = { group: "Мій розклад", sub: 0, online: false, lessons: res.lessons, bells: Core.mergeBells(base, res.bells), anchor: week === 1 ? monday : monday - 7 }
      cfg.group = "Мій розклад"; cfg.sub = 0; cfg.source = "photo"; saveCfg()
    }
    writeJson("timetable.json", tt)
    meta = { synced: Date.now(), error: "" }; writeJson("meta.json", meta)
    return true
  }

  // ---------------- сповіщення: перед парою і «ти вже на ногах?»
  async function scheduleNotifications() {
    try {
      const pending = await Notification.allPending()
      const ours = pending.map(n => n.identifier).filter(id => id && id.startsWith("np-"))
      if (ours.length) Notification.removePending(ours)
      if (!tt) return
      const now = new Date()
      const jobs = []
      for (let i = 0; i < 3; i++) {
        const d = Core.addDays(now, i)
        const e = Core.epochDay(d)
        if (cfg.remind > 0) for (const s of Core.slotsOn(tt, d)) {
          const t = new Date(s.start.getTime() - cfg.remind * 60000)
          if (t <= now) continue
          const l = s.lesson
          const n = new Notification()
          n.identifier = `np-pair-${e}-${l.num}`
          n.threadIdentifier = "neprospy-pairs"
          n.title = `Через ${cfg.remind} хв: ${l.subject}`
          n.body = [l.room && `ауд. ${l.room}`, l.teacher, `${Core.fmtD(s.start)}–${Core.fmtD(s.end)}`, l.kind].filter(x => x).join(" · ")
          n.sound = "default"
          n.setTriggerDate(t)
          jobs.push(n)
        }
        const a = Core.alarmFor(tt, cfg, d)
        if (cfg.recheck && a) {
          const t = new Date(a.time.getTime() + 5 * 60000)
          if (t > now) {
            const n = new Notification()
            n.identifier = `np-check-${e}`
            n.title = "Ти вже на ногах? 👀"
            n.body = `Перша пара о ${Core.fmtD(a.first.start)}: ${a.first.lesson.subject}. Не засинай знову!`
            n.sound = "alarm"
            n.setTriggerDate(t)
            jobs.push(n)
          }
        }
      }
      for (const n of jobs.slice(0, 40)) await n.schedule()
    } catch (e) { console.log("notifications: " + e) }
  }

  // ---------------- небо
  const KEYS = [
    [-1, ["#04060F", "#0A1028", "#141A3A"]],
    [-0.25, ["#0A1030", "#1E2152", "#3A2C5E"]],
    [-0.06, ["#151E4E", "#4A3470", "#B8566A"]],
    [0.04, ["#22357A", "#8A4F7A", "#FF9A55"]],
    [0.22, ["#2E5FB0", "#6E9AD6", "#FFC98A"]],
    [1, ["#1B58C2", "#4D8FE0", "#A9D2FF"]],
  ]
  const hexToRgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16))
  const rgbToHex = c => "#" + c.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0")).join("")
  const mix = (a, b, t) => { const x = hexToRgb(a), y = hexToRgb(b); return rgbToHex(x.map((v, i) => v + (y[i] - v) * t)) }
  function skyAt(e) {
    let i = 0
    for (let k = 0; k < KEYS.length; k++) if (KEYS[k][0] <= e) i = k
    i = Math.max(0, Math.min(KEYS.length - 2, i))
    const [a, ca] = KEYS[i], [b, cb] = KEYS[i + 1]
    const t = Math.max(0, Math.min(1, (e - a) / (b - a)))
    return [0, 1, 2].map(j => mix(ca[j], cb[j], t))
  }
  function rnd(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

  /** Живе небо картинкою: градієнт, зорі, сонце чи місяць по дузі, пагорби. scrim — затемнення для читабельності. */
  function skyImage(w, h, t = new Date(), scrim = 0) {
    const ctx = new DrawContext()
    ctx.size = new Size(w, h)
    ctx.opaque = true
    ctx.respectScreenScale = false
    const [e, f] = Core.sunPhase(t, cfg.lat, cfg.lon)
    const c = skyAt(e)
    const horizon = h * 0.82
    const colorAtY = y => { const k = Math.min(1, y / horizon); return k < 0.6 ? mix(c[0], c[1], k / 0.6) : mix(c[1], c[2], (k - 0.6) / 0.4) }
    const step = 2
    for (let y = 0; y < h; y += step) { ctx.setFillColor(col(colorAtY(y))); ctx.fillRect(new Rect(0, y, w, step + 1)) }
    // масштаб від ширини: середній і великий віджет — однакове сонце, малий — трохи менше
    const u = w < 400 ? w / 340 : w / 364
    // зорі
    const starA = Math.max(0, Math.min(1, (-e - 0.05) * 2.2))
    if (starA > 0) {
      const r = rnd(7)
      for (let i = 0; i < 70; i++) {
        const x = r() * w, y = r() * 0.75 * horizon, s = (r() * 1.6 + 0.6) * u * 0.9, tw = 0.55 + 0.45 * Math.sin(r() * 6.28 + t.getMinutes())
        ctx.setFillColor(col("#FFFFFF", starA * tw))
        ctx.fillEllipse(new Rect(x - s / 2, y - s / 2, s, s))
      }
    }
    // сонце або місяць
    const day = e >= 0
    const x = w * (0.1 + 0.8 * f)
    const arc = (horizon - h * 0.16) * Math.sin(Math.PI * f)
    const y = horizon + 10 * u - arc
    const R = (day ? 22 : 16) * u
    if (day) {
      const warm = Math.max(0, Math.min(1, 1 - e * 2.5))
      const core = mix("#FFF4C8", "#FFB04A", warm)
      for (let k = 18; k >= 1; k--) {
        const rr = R * (1 + k * 0.22)
        ctx.setFillColor(col(core, 0.028))
        ctx.fillEllipse(new Rect(x - rr, y - rr, rr * 2, rr * 2))
      }
      ctx.setFillColor(col(core))
      ctx.fillEllipse(new Rect(x - R, y - R, R * 2, R * 2))
    } else {
      const ma = Math.max(0, Math.min(1, Math.sin(Math.PI * f) * 3))
      ctx.setFillColor(col("#E9EDF7", ma))
      ctx.fillEllipse(new Rect(x - R, y - R, R * 2, R * 2))
      // серпик: перекриваємо кольором неба, а сяйво — зверху, щоб не було темного кола
      const cx = x + R * 0.55, cy = y - R * 0.25, cr = R * 0.92
      ctx.setFillColor(col(colorAtY(cy)))
      ctx.fillEllipse(new Rect(cx - cr, cy - cr, cr * 2, cr * 2))
      for (let k = 8; k >= 1; k--) {
        const rr = R * (1 + k * 0.4)
        ctx.setFillColor(col("#DDE6FF", 0.022 * ma))
        ctx.fillEllipse(new Rect(x - rr, y - rr, rr * 2, rr * 2))
      }
    }
    // пагорби
    const dl = Math.max(0, Math.min(1, (e + 0.1) * 1.4))
    const hills = (base, amp, freq, shift, color) => {
      const p = new Path()
      p.move(new Point(0, h))
      for (let i = 0; i <= 48; i++) {
        const xx = w * i / 48, k = i / 48
        p.addLine(new Point(xx, base - amp * (Math.sin(k * Math.PI * freq + shift) + 0.5 * Math.sin(k * Math.PI * freq * 2.3 + shift * 1.7))))
      }
      p.addLine(new Point(w, h))
      p.closeSubpath()
      ctx.addPath(p)
      ctx.setFillColor(col(color))
      ctx.fillPath()
    }
    hills(horizon - 14 * u, 16 * u, 1.7, 0.6, mix(mix("#141832", "#4E7A93", dl), c[2], 0.3))
    hills(horizon + 4 * u, 12 * u, 2.6, 2.1, mix("#07090F", "#1D3A2A", dl))
    if (scrim > 0) { ctx.setFillColor(col("#000000", scrim)); ctx.fillRect(new Rect(0, 0, w, h)) }
    return ctx.getImage()
  }

  // ---------------- тексти
  const pairsWord = n => { const w = n % 100 >= 11 && n % 100 <= 14 ? "пар" : n % 10 === 1 ? "пара" : n % 10 >= 2 && n % 10 <= 4 ? "пари" : "пар"; return `${n} ${w}` }
  function dayName(d, now = new Date()) {
    const diff = Core.epochDay(d) - Core.epochDay(now)
    if (diff === 0) return "Сьогодні"
    if (diff === 1) return "Завтра"
    return DAYS_FULL[Core.dow(d) - 1]
  }
  const greeting = (t = new Date()) => { const h = t.getHours(); return h >= 5 && h <= 10 ? "Доброго ранку" : h <= 16 && h >= 11 ? "Добрий день" : h >= 17 && h <= 21 ? "Добрий вечір" : "Доброї ночі" }
  const weekLabel = d => tt ? `${Core.parity(tt, d)}-й тиждень` : ""
  function alarmLine(now = new Date()) {
    if (!cfg.alarm) return "⏰ Будильник вимкнено"
    const a = tt && Core.nextAlarm(tt, cfg, now)
    if (!a) return "⏰ Найближчими днями пар немає"
    return `⏰ ${dayName(a.day, now)} о ${Core.fmtD(a.time)} · перша пара о ${Core.fmtD(a.first.start)}`
  }

  // ---------------- віджет
  function widgetSize(family) {
    switch (family) {
      case "small": return [170, 170]
      case "large": return [364, 382]
      case "extraLarge": return [715, 342]
      default: return [364, 170]
    }
  }

  function addLabel(stack, s, size, color, bold = false, lines = 1) {
    const t = stack.addText(s)
    t.font = bold ? Font.boldSystemFont(size) : Font.systemFont(size)
    t.textColor = col(color)
    t.lineLimit = lines
    t.minimumScaleFactor = 0.7
    return t
  }

  function addTimer(stack, prefix, date, size, color) {
    const row = stack.addStack()
    row.centerAlignContent()
    row.spacing = 4
    addLabel(row, prefix.trim(), size, C.MUTED)
    const d = row.addDate(date)
    d.applyTimerStyle()
    d.font = Font.boldMonospacedSystemFont(size)
    d.textColor = col(color)
    d.lineLimit = 1
    return row
  }

  function lessonRow(stack, s, now, compact) {
    const l = s.lesson
    const isNow = now >= s.start && now < s.end
    const past = now >= s.end
    const row = stack.addStack()
    row.centerAlignContent()
    row.spacing = 8
    if (isNow) { row.backgroundColor = col(C.ACCENT, 0.18); row.cornerRadius = 8; row.setPadding(3, 6, 3, 6) }
    const tm = row.addStack()
    tm.size = new Size(compact ? 38 : 42, 0)
    addLabel(tm, Core.fmtD(s.start), compact ? 12 : 13, isNow ? C.ACCENT : past ? "#8592A6" : C.TEXT, true)
    const tx = row.addStack()
    tx.layoutVertically()
    addLabel(tx, l.subject, compact ? 13 : 14, past ? "#8592A6" : C.TEXT, isNow)
    if (!compact) {
      const sub = [l.room && `ауд. ${l.room}`, l.teacher, l.kind].filter(x => x).join(" · ")
      if (sub) addLabel(tx, sub, 11, past ? "#6B778A" : C.MUTED)
    }
    row.addSpacer()
    if (compact && l.room) addLabel(row, l.room, 12, past ? C.HINT : C.MUTED)
    return row
  }

  function buildWidget(family) {
    const now = new Date()
    const w = new ListWidget()
    w.url = URLScheme.forRunningScript()
    if (family && family.startsWith("accessory")) return accessoryWidget(w, family, now)
    const [ww, hh] = widgetSize(family)
    w.backgroundImage = skyImage(ww * 2, hh * 2, now, 0.25)
    w.setPadding(14, 16, 12, 16)
    if (!tt) {
      addLabel(w, "⏰ НеПроспи", 16, C.TEXT, true)
      w.addSpacer(6)
      addLabel(w, "Відкрий скрипт і обери свою групу", 13, C.MUTED, false, 3)
      return w
    }
    const st = Core.status(tt, now)
    w.refreshAfterDate = new Date(Math.max(now.getTime() + 5 * 60000, Core.nextBoundary(tt, now).getTime()))

    // шапка
    const head = w.addStack()
    head.centerAlignContent()
    const label = st.current ? `ЗАРАЗ · ${st.current.lesson.num} ПАРА`
      : st.next ? (Core.epochDay(st.next.start) === Core.epochDay(now) ? `ДАЛІ · ${st.next.lesson.num} ПАРА` : dayName(st.next.start, now).toUpperCase())
      : "ПАР НЕМАЄ"
    addLabel(head, label, 11, C.ACCENT, true)
    head.addSpacer()
    if (family !== "small") {
      const a = cfg.alarm && Core.nextAlarm(tt, cfg, now)
      if (a) addLabel(head, `⏰ ${Core.fmtD(a.time)}`, 11, C.TEXT, true)
    }
    w.addSpacer(4)

    const main = st.current || st.next
    if (!main) {
      addLabel(w, "Відпочивай 🌙", 18, C.TEXT, true)
      return w
    }
    const l = main.lesson
    addLabel(w, l.subject, family === "small" ? 17 : 19, C.TEXT, true, family === "small" ? 3 : 2)
    const sub = [l.room && `ауд. ${l.room}`, family !== "small" && l.teacher, l.kind].filter(x => x).join(" · ")
    if (sub) { w.addSpacer(2); addLabel(w, sub, 12, C.MUTED, false, 1) }
    w.addSpacer(4)
    if (st.current) addTimer(w, "до кінця ", st.current.end, 13, C.ACCENT)
    else if (Core.epochDay(main.start) === Core.epochDay(now)) addTimer(w, `о ${Core.fmtD(main.start)} · через `, main.start, 13, C.ACCENT)
    else addLabel(w, `о ${Core.fmtD(main.start)} · ${pairsWord(st.slots.length)}`, 13, C.ACCENT, true)

    if (family === "small") { w.addSpacer(); return w }

    w.addSpacer()
    const seen = new Set()
    const rest = st.slots.filter(s => s !== main && s.end > now && s.start >= main.start)
      .filter(s => { const k = s.start.getTime() + s.lesson.subject; if (seen.has(k) || (s.start - main.start === 0 && s.lesson.subject === main.lesson.subject)) return false; seen.add(k); return true })
    if (family === "medium" || !family) {
      // ще дві наступні пари в рядок
      const row = w.addStack()
      row.spacing = 10
      for (const s of rest.slice(0, 2)) {
        const b = row.addStack()
        b.backgroundColor = col("#000000", 0.28)
        b.cornerRadius = 8
        b.setPadding(4, 8, 4, 8)
        b.spacing = 4
        addLabel(b, Core.fmtD(s.start), 11, C.ACCENT, true)
        addLabel(b, s.lesson.subject, 11, C.TEXT)
      }
      if (!rest.length) addLabel(row, st.current ? "Це остання пара 🎉" : "", 11, C.MUTED)
      return w
    }
    // великий: увесь день
    w.addSpacer(6)
    addLabel(w, `${dayName(st.day, now).toUpperCase()} · ${weekLabel(st.day).toUpperCase()}`, 10, C.MUTED, true)
    w.addSpacer(4)
    for (const s of st.slots) { lessonRow(w, s, now, false); w.addSpacer(4) }
    w.addSpacer()
    return w
  }

  function accessoryWidget(w, family, now) {
    if (!tt) { w.addText("НеПроспи: обери групу"); return w }
    const st = Core.status(tt, now)
    w.refreshAfterDate = new Date(Math.max(now.getTime() + 5 * 60000, Core.nextBoundary(tt, now).getTime()))
    const main = st.current || st.next
    if (family === "accessoryInline") {
      w.addText(main ? `${Core.fmtD(main.start)} ${main.lesson.subject}${main.lesson.room ? " · " + main.lesson.room : ""}` : "Пар немає")
      return w
    }
    if (family === "accessoryCircular") {
      w.addSpacer()
      const t = w.addText(main ? String(main.lesson.num) : "—")
      t.font = Font.boldRoundedSystemFont(22); t.centerAlignText()
      const s = w.addText(main ? Core.fmtD(main.start) : "")
      s.font = Font.systemFont(10); s.centerAlignText()
      w.addSpacer()
      return w
    }
    const top = w.addText(!main ? "Пар немає" : st.current ? `Зараз · ${main.lesson.num} пара` : `${dayName(main.start, now)} о ${Core.fmtD(main.start)}`)
    top.font = Font.boldSystemFont(12)
    if (main) {
      const s = w.addText(main.lesson.subject); s.font = Font.boldSystemFont(14); s.lineLimit = 1; s.minimumScaleFactor = 0.7
      if (st.current) {
        const r = w.addStack(); r.spacing = 3; const p = r.addText("до кінця"); p.font = Font.systemFont(12)
        const d = r.addDate(st.current.end); d.applyTimerStyle(); d.font = Font.systemFont(12)
      } else if (main.lesson.room) { const r = w.addText(`ауд. ${main.lesson.room}`); r.font = Font.systemFont(12) }
    }
    return w
  }

  // ---------------- екран застосунку
  const sheet = async (title, message, actions, cancel = "Скасувати") => {
    const a = new Alert()
    a.title = title
    if (message) a.message = message
    actions.forEach(x => a.addAction(x))
    if (cancel) a.addCancelAction(cancel)
    return await a.presentSheet()
  }
  const info = async (title, message) => { const a = new Alert(); a.title = title; a.message = message; a.addAction("Зрозуміло"); await a.presentAlert() }

  async function pickGroup() {
    let res
    try { res = await loadAll() } catch (e) { await info("Не вдалося завантажити", `${e.message || e}\nПеревір інтернет і спробуй ще раз.`); return false }
    let query = ""
    let chosen = null
    const table = new UITable()
    table.showSeparators = false
    const render = () => {
      table.removeAllRows()
      const h = new UITableRow()
      h.height = 70
      h.backgroundColor = col(C.BG)
      const ht = h.addText("Твоя група", `${res.groups.length} груп на сайті коледжу`)
      ht.titleFont = Font.boldSystemFont(24); ht.titleColor = col(C.TEXT); ht.subtitleColor = col(C.MUTED)
      table.addRow(h)
      const s = new UITableRow()
      s.height = 52
      s.backgroundColor = col(C.CARD2)
      const st = s.addText(query ? `🔍 «${query}» — змінити пошук` : "🔍 Пошук, наприклад Ел-21")
      st.titleColor = col(query ? C.ACCENT : C.MUTED)
      s.dismissOnSelect = false
      s.onSelect = async () => {
        const a = new Alert()
        a.title = "Пошук групи"
        a.addTextField("Наприклад, Км-11", query)
        a.addAction("Шукати")
        a.addCancelAction("Скасувати")
        if (await a.presentAlert() === 0) { query = a.textFieldValue(0).trim(); render() }
      }
      table.addRow(s)
      const norm = query.toLowerCase().replace(/\s/g, "")
      const found = res.groups.filter(g => !norm || g.toLowerCase().replace(/\s/g, "").includes(norm))
      if (!found.length) {
        const e = new UITableRow(); e.backgroundColor = col(C.BG)
        e.addText("Нічого не знайшлося").titleColor = col(C.MUTED)
        table.addRow(e)
      }
      for (const g of found) {
        const r = new UITableRow()
        r.height = 50
        r.backgroundColor = col(g === cfg.group ? "#3A3220" : C.BG)
        const t = r.addText(g === cfg.group ? `${g}  ✓` : g)
        t.titleColor = col(g === cfg.group ? C.ACCENT : C.TEXT)
        t.titleFont = Font.semiboldSystemFont(17)
        r.dismissOnSelect = true
        r.onSelect = () => { chosen = g }
        table.addRow(r)
      }
      table.reload()
    }
    render()
    await table.present(false)
    if (!chosen) return false
    let sub = 0
    if (Core.hasSubgroups(res, chosen)) {
      const i = await sheet(`Підгрупа в ${chosen}`, null, ["1-ша підгрупа", "2-га підгрупа", "Обидві (показувати всі пари)"])
      if (i < 0) return false
      sub = i === 2 ? 0 : i + 1
    }
    cfg.group = chosen; cfg.sub = sub; cfg.source = "college"; saveCfg()
    tt = Core.timetable(res, chosen, sub)
    writeJson("timetable.json", tt)
    meta = { synced: Date.now(), error: "" }; writeJson("meta.json", meta)
    return true
  }

  async function checkUpdate(force) {
    if (!force && Date.now() - (cfg.updateCheck || 0) < 864e5) return
    cfg.updateCheck = Date.now(); saveCfg()
    try {
      const r = new Request(REPO_RAW); r.timeoutInterval = 15
      const code = await r.loadString()
      const m = code.match(/const VERSION = "([\d.]+)"/)
      const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0) } return false }
      if (!m || !newer(m[1], VERSION)) { if (force) await info("Оновлень немає", `У тебе остання версія ${VERSION}`); return }
      if (await sheet(`Нова версія ${m[1]}`, `У тебе ${VERSION}. Оновити скрипт? Налаштування залишаться.`, ["Оновити"], "Пізніше") !== 0) return
      const own = module.filename.includes("Mobile Documents") ? FileManager.iCloud() : FileManager.local()
      own.writeString(module.filename, code)
      await info("Оновлено ✓", "Закрий і відкрий скрипт ще раз.")
    } catch (e) { if (force) await info("Не вдалося перевірити", String(e.message || e)) }
  }

  function headerImage() {
    const w = 1000, h = 440
    const img = skyImage(w, h, new Date(), 0.15)
    const ctx = new DrawContext()
    ctx.size = new Size(w, h); ctx.opaque = false; ctx.respectScreenScale = false
    ctx.drawImageInRect(img, new Rect(0, 0, w, h))
    const now = new Date()
    ctx.setTextColor(col("#FFFFFF"))
    ctx.setFont(Font.boldSystemFont(64))
    ctx.drawTextInRect(greeting(now), new Rect(48, 48, w - 96, 90))
    ctx.setFont(Font.mediumSystemFont(34))
    ctx.setTextColor(col("#FFFFFF", 0.85))
    ctx.drawTextInRect(`${DAYS_FULL[Core.dow(now) - 1]}, ${now.getDate()} ${MONTHS[now.getMonth()]}` + (tt ? ` · ${weekLabel(now)}` : ""), new Rect(48, 135, w - 96, 50))
    const d = Core.sunDay(now, cfg.lat, cfg.lon), m = now.getHours() * 60 + now.getMinutes()
    const sun = m < d.rise ? `☀ схід о ${Core.fmt(d.rise)}` : m < d.set ? `☀ захід о ${Core.fmt(d.set)}` : `🌙 схід завтра о ${Core.fmt(Core.sunDay(Core.addDays(now, 1), cfg.lat, cfg.lon).rise)}`
    ctx.setFont(Font.systemFont(28))
    ctx.drawTextInRect(sun, new Rect(48, 185, w - 96, 44))
    return ctx.getImage()
  }

  async function app() {
    await updateGeo()
    if (!cfg.group) {
      const i = await sheet("⏰ НеПроспи", "Розклад пар на віджеті, нагадування перед парою й будильник через Команди.\n\nЗвідки взяти розклад?", ["🎓 Моя група в КФКМГ", "📷 Свій розклад з фото"])
      if (i < 0) return
      if (!(i === 0 ? await pickGroup() : await photoImport(false))) return
    } else if (stale()) await sync(true)
    await checkUpdate(false)

    let shownDay = null
    const table = new UITable()
    table.showSeparators = false

    const row = (h, bg = C.BG) => { const r = new UITableRow(); r.height = h; r.backgroundColor = col(bg); return r }
    const caption = s => { const r = row(40); const t = r.addText(s.toUpperCase()); t.titleFont = Font.boldSystemFont(12); t.titleColor = col(C.MUTED); table.addRow(r) }
    const setting = (title, value, onSelect) => {
      const r = row(54, C.CARD)
      const t = r.addText(title); t.titleColor = col(C.TEXT); t.titleFont = Font.systemFont(16); t.widthWeight = 60
      const v = r.addText(value); v.titleColor = col(C.ACCENT); v.titleFont = Font.semiboldSystemFont(16); v.rightAligned(); v.widthWeight = 40
      r.dismissOnSelect = false
      r.onSelect = async () => { await onSelect(); render() }
      table.addRow(r)
    }

    const render = () => {
      table.removeAllRows()
      const now = new Date()
      const hdr = new UITableRow(); hdr.height = 180; hdr.backgroundColor = col(C.BG)
      hdr.addImage(headerImage()).widthWeight = 100
      table.addRow(hdr)

      // будильник
      const a = cfg.alarm && tt && Core.nextAlarm(tt, cfg, now)
      const al = row(78, C.CARD)
      const at = al.addText(a ? `⏰ ${Core.fmtD(a.time)}` : "⏰ —", a ? `${dayName(a.day, now)} · за ${cfg.lead} хв до ${a.first.lesson.num} пари (${Core.fmtD(a.first.start)})` : cfg.alarm ? "Найближчими днями пар немає" : "Будильник вимкнено")
      at.titleFont = Font.boldRoundedSystemFont(30); at.titleColor = col(a ? C.ACCENT : C.MUTED); at.subtitleColor = col(C.MUTED)
      al.dismissOnSelect = false
      al.onSelect = async () => {
        if (!a) return
        const i = await sheet(`Будильник ${dayName(a.day, now).toLowerCase()} о ${Core.fmtD(a.time)}`, "Сам будильник ставить команда «НеПроспи» в Командах — див. «Як підключити будильник».", ["😴 Пропустити цей ранок", "📖 Як підключити будильник"])
        if (i === 0) { cfg.skip.push(Core.epochDay(a.day)); saveCfg(); await scheduleNotifications() }
        if (i === 1) await guide()
        render()
      }
      table.addRow(al)

      // розклад
      const st = Core.status(tt, now)
      const d = shownDay || st.day || now
      const slots = Core.slotsOn(tt, d)
      const head = row(56)
      const ht = head.addText(`${cfg.group}${cfg.sub ? ` · ${cfg.sub} підгр.` : ""}`, `${dayName(d, now)}, ${d.getDate()} ${MONTHS[d.getMonth()]} · ${weekLabel(d)}`)
      ht.titleFont = Font.boldSystemFont(22); ht.titleColor = col(C.TEXT); ht.subtitleColor = col(C.MUTED)
      table.addRow(head)
      // дні тижня
      const days = row(46)
      const mon = Core.fromEpoch(Core.mondayEpoch(d))
      for (let i = 0; i < 7; i++) {
        const dd = Core.addDays(mon, i)
        const sel = Core.epochDay(dd) === Core.epochDay(d)
        const b = days.addButton(`${DAYS_SHORT[i]}${Core.epochDay(dd) === Core.epochDay(now) ? "•" : ""}`)
        b.widthWeight = 1
        b.onTap = () => { shownDay = dd; render() }
        if (sel) b.titleColor = col(C.ACCENT)
      }
      table.addRow(days)
      const nav = row(40)
      const prev = nav.addButton("‹ попередній тиждень"); prev.onTap = () => { shownDay = Core.addDays(d, -7); render() }
      const next = nav.addButton("наступний ›"); next.rightAligned(); next.onTap = () => { shownDay = Core.addDays(d, 7); render() }
      table.addRow(nav)
      if (!slots.length) {
        const r = row(60); const t = r.addText("Пар немає 🎉"); t.titleColor = col(C.MUTED); t.centerAligned(); table.addRow(r)
      }
      for (const s of slots) {
        const l = s.lesson
        const live = now >= s.start && now < s.end
        const past = now >= s.end
        const r = row(70, live ? "#3A3220" : C.CARD)
        const tm = r.addText(Core.fmtD(s.start), Core.fmtD(s.end))
        tm.widthWeight = 18; tm.titleFont = Font.boldSystemFont(17); tm.titleColor = col(live ? C.ACCENT : past ? C.HINT : C.TEXT); tm.subtitleColor = col(C.MUTED)
        const sub = [`${l.num} пара`, l.room && `ауд. ${l.room}`, l.teacher, l.kind, l.week ? `лише ${l.week}-й тиждень` : ""].filter(x => x).join(" · ")
        const tx = r.addText(l.subject, sub)
        tx.widthWeight = 82; tx.titleFont = Font.semiboldSystemFont(16); tx.titleColor = col(past ? C.MUTED : C.TEXT); tx.subtitleColor = col(C.MUTED)
        table.addRow(r)
        table.addRow(row(6))
      }
      const upd = row(44)
      if (cfg.source === "photo") {
        const ut = upd.addText("📷 Свій розклад з фото — оновлюй новим фото")
        ut.titleFont = Font.systemFont(13); ut.titleColor = col(C.HINT)
      } else {
        const ago = meta.synced ? Math.round((Date.now() - meta.synced) / 60000) : null
        const ut = upd.addText(meta.error ? `⚠ ${meta.error}` : ago == null ? "" : ago < 1 ? "Оновлено щойно" : ago < 60 ? `Оновлено ${ago} хв тому` : `Оновлено ${Math.round(ago / 60)} год тому`)
        ut.titleFont = Font.systemFont(13); ut.titleColor = col(meta.error ? C.RED : C.HINT); ut.widthWeight = 70
        const ub = upd.addButton("↻ Оновити"); ub.rightAligned(); ub.widthWeight = 30
        ub.onTap = async () => { await sync(true); await scheduleNotifications(); render() }
      }
      table.addRow(upd)

      // налаштування
      caption("Налаштування")
      setting("🎓 Група КФКМГ", cfg.source === "photo" ? "не обрано" : `${cfg.group}${cfg.sub ? ` · ${cfg.sub}` : ""}`, async () => { if (await pickGroup()) { shownDay = null; await scheduleNotifications() } })
      setting("📷 Свій розклад з фото", cfg.source === "photo" ? "✓" : "", async () => { if (await photoImport(false)) { shownDay = null; await scheduleNotifications() } })
      if (cfg.source === "photo") setting("🔔 Дзвінки з фото", "", async () => { if (await photoImport(true)) await scheduleNotifications() })
      setting("⏰ Будильник перед парою", cfg.alarm ? `за ${cfg.lead} хв` : "вимкнено", async () => {
        const opts = [45, 60, 75, 90, 105, 120]
        const i = await sheet("За скільки до першої пари будити?", null, [...opts.map(x => `${x} хв${x === cfg.lead ? "  ✓" : ""}`), cfg.alarm ? "Вимкнути будильник" : "Увімкнути будильник"])
        if (i < 0) return
        if (i === opts.length) cfg.alarm = !cfg.alarm; else { cfg.lead = opts[i]; cfg.alarm = true }
        saveCfg(); await scheduleNotifications()
      })
      setting("🔔 Нагадування перед парою", cfg.remind ? `за ${cfg.remind} хв` : "вимкнено", async () => {
        const opts = [2, 5, 10, 15]
        const i = await sheet("Нагадати про пару за…", "Прийде сповіщення з предметом і аудиторією.", [...opts.map(x => `${x} хв${x === cfg.remind ? "  ✓" : ""}`), "Не нагадувати"])
        if (i < 0) return
        cfg.remind = i === opts.length ? 0 : opts[i]; saveCfg(); await scheduleNotifications()
      })
      setting("👀 «Ти вже на ногах?»", cfg.recheck ? "через 5 хв" : "вимкнено", async () => { cfg.recheck = !cfg.recheck; saveCfg(); await scheduleNotifications() })
      setting("🏖 Канікули", cfg.holidays.length ? `${cfg.holidays.length} період(и)` : "немає", holidays)
      caption("Будильник і віджет")
      setting("📖 Як підключити будильник", "", guide)
      setting("📱 Як додати віджет", "", async () => info("Віджет", "Довге натискання на робочому столі → «+» → Scriptable → обери розмір → «Додати».\nПотім натисни на віджет → Script: «НеПроспи».\n\nНа екран блокування теж можна: малий, прямокутний або в рядок над годинником."))
      setting("🔄 Перевірити оновлення", `версія ${VERSION}`, async () => checkUpdate(true))
      const foot = row(70)
      const ft = foot.addText("НеПроспи для iPhone · Спиридонов Захар", "Баги й ідеї: Telegram @rx8_n")
      ft.titleFont = Font.systemFont(12); ft.titleColor = col(C.HINT); ft.subtitleColor = col(C.HINT); ft.centerAligned()
      foot.dismissOnSelect = false
      foot.onSelect = () => Safari.open("https://t.me/rx8_n")
      table.addRow(foot)
      table.reload()
    }

    async function holidays() {
      const list = cfg.holidays.map(([a, b]) => { const x = Core.fromEpoch(a), y = Core.fromEpoch(b); return `${x.getDate()} ${MONTHS[x.getMonth()]} — ${y.getDate()} ${MONTHS[y.getMonth()]}` })
      const i = await sheet("Канікули", "У ці дні будильник і нагадування мовчать.", ["➕ Додати канікули", ...list.map(s => `🗑 ${s}`)])
      if (i < 0) return
      if (i > 0) { cfg.holidays.splice(i - 1, 1); saveCfg(); return }
      const pick = async () => { const p = new DatePicker(); p.minimumDate = new Date(); p.initialDate = new Date(); try { return await p.pickDate() } catch (e) { return null } }
      await info("Перший день канікул", "Зараз обери перший день, а потім — останній.")
      const a = await pick("Перший день"); if (!a) return
      const b = await pick("Останній день"); if (!b) return
      const x = Math.min(Core.epochDay(a), Core.epochDay(b)), y = Math.max(Core.epochDay(a), Core.epochDay(b))
      cfg.holidays.push([x, y]); saveCfg(); await scheduleNotifications()
    }

    render()
    await scheduleNotifications()
    await table.present(true)
    Script.complete()
  }

  async function guide() {
    await info("Як підключити будильник", [
      "Scriptable сам дзвонити не вміє, тому справжній будильник ставлять Команди (Shortcuts). Один раз налаштуй:",
      "",
      "1. Команди → Автоматизація → «+» → «Час доби» → 21:00, Щодня → «Запускати одразу».",
      "2. Дія «Run Script» (Scriptable) → скрипт «НеПроспи», параметр: alarm.",
      "3. Дія «Якщо» → «Результат скрипта» → «має будь-яке значення».",
      "4. Усередині: «Створити будильник» → час: «Результат скрипта», назва: НеПроспи.",
      "",
      "Щовечора команда сама поставить будильник на завтра — за стільки хвилин до першої пари, скільки ти обрав. Якщо завтра пар немає — нічого не ставить.",
    ].join("\n"))
  }

  /** Режим для Команд: повертає час будильника на найближчу добу («07:45») або порожньо. */
  async function shortcutMode() {
    if (stale()) await sync(true)
    await scheduleNotifications()
    const now = new Date()
    const a = tt && Core.nextAlarm(tt, cfg, now)
    const ok = a && a.time - now <= 24 * 3600e3
    const out = ok ? `${String(a.time.getHours()).padStart(2, "0")}:${String(a.time.getMinutes()).padStart(2, "0")}` : ""
    Script.setShortcutOutput(out)
    if (config.runsWithSiri) Speech.speak(ok ? `Будильник на ${Core.fmtD(a.time)}. Перша пара о ${Core.fmtD(a.first.start)}.` : "Завтра пар немає, будильник не потрібен.")
    Script.complete()
  }

  // ---------------- запуск
  const param = String(args.shortcutParameter || (args.queryParameters && args.queryParameters.mode) || "").toLowerCase()
  if (config.runsInWidget) {
    if (tt && stale()) { await sync(true); await scheduleNotifications() }
    Script.setWidget(buildWidget(config.widgetFamily))
    Script.complete()
  } else if (param.includes("alarm") || config.runsWithSiri) {
    await shortcutMode()
  } else if (param.includes("preview")) {
    const w = buildWidget("medium"); await w.presentMedium(); Script.complete()
  } else {
    await app()
  }
}
