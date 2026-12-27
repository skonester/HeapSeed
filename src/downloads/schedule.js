const minutes = (time) => { const [h, m] = time.split(':').map(Number); return h * 60 + m }

/** Is `now` between two HH:MM times? A window may cross midnight; equal times mean all day. */
function inWindow(now, start, stop, days = []) {
    const at = now.getHours() * 60 + now.getMinutes()
    const from = minutes(start)
    const to = minutes(stop)
    const crossesMidnight = from >= to
    if (from !== to && !(crossesMidnight ? at >= from || at < to : at >= from && at < to)) return false
    // After midnight the window still belongs to the day it opened on
    const day = crossesMidnight && at < to && from !== to ? (now.getDay() + 6) % 7 : now.getDay()
    return !days.length || days.includes(day)
}

const queueOpen = (settings, now = new Date()) =>
    !settings.schedule_enabled || inWindow(now, settings.schedule_start, settings.schedule_stop, settings.schedule_days)

/** The limit for direct downloads right now in KB/s, 0 for unlimited. */
const currentLimitKb = (settings, now = new Date()) =>
    settings.night_limit_kb > 0 && inWindow(now, settings.night_start, settings.night_end)
        ? settings.night_limit_kb
        : settings.http_limit_kb

module.exports = { inWindow, queueOpen, currentLimitKb }
