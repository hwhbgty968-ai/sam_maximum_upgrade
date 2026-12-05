// Lets the database sleep when nobody is using Ezer. Neon bills for the time its compute is awake and puts it to
// sleep after 5 quiet minutes, so background jobs mustn't query it round the clock. Set EZER_IDLE_MINUTES=0 to
// switch this off.
const minutes = () => { const raw = String(process.env.EZER_IDLE_MINUTES ?? "").trim(), n = Number(raw); return raw && n >= 0 ? n : 10; };
let last = Date.now();
const touch = (now = Date.now()) => { last = now; };
const quiet = (now = Date.now()) => minutes() > 0 && now - last >= minutes() * 60000;

// Tidying jobs: nothing needs them while no one is here.
const whenBusy = fn => async (now = Date.now()) => { if (quiet(now)) return false; await fn(); return true; };

// Jobs that may have work with no one here (scheduled tasks, Autopilot). `look` asks the database what is waiting
// and returns a test, now => boolean, that can be run later without the database.
function whenNeeded(fn, look) {
  let waiting = null, lookedAt = 0;
  return async (now = Date.now()) => {
    if (quiet(now) && waiting && lookedAt >= last && !waiting(now)) return false;
    await fn();
    waiting = await look();
    lookedAt = now;
    return true;
  };
}

module.exports = { touch, quiet, whenBusy, whenNeeded };
