// N13's interface code asks for its texts by key. HeapSeed is English only, so this returns the text given with the key.
const TEXTS = {
  "fmt.downloaded": "{size} downloaded",
  "fmt.in_queue": "{n} in queue",
  "fmt.connections_live": "{n} connection{s} live",
  "fmt.of_used": "{used} of {total} used",
  "fmt.duration": "{h}h {m}m",
  "fmt.duration_short": "{m}m {s}s",
};

export const I18N = {
  t: (key, fallback) => fallback ?? TEXTS[key] ?? key,
  fmt: (key, vars = {}, fallback) => (fallback ?? TEXTS[key] ?? key)
    .replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match)),
};
