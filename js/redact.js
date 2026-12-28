// Error text from model providers can carry account links and keys. Anything shown or stored
// (status.json, day files, lesson and work files, logs, Settings) goes through redact() first: URLs
// become "[link removed]", id- and key-like tokens "[id removed]"; the human part of the message stays.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s"'<>)\]]+/gi;
const KEY_RE = /\b(?:wrk|sk|pk|rk|key|org|proj|acct)[-_][A-Za-z0-9_-]{6,}|\bAIza[0-9A-Za-z_-]{20,}|\bgh[opsu]_[A-Za-z0-9]{10,}|\bgithub_pat_[A-Za-z0-9_]{10,}|\b[A-Za-z0-9_-]*[A-Za-z0-9]{24,}[A-Za-z0-9_-]*/g;
/** `text` with links and id- or key-like tokens removed. */
export const redact = (text) => (text == null ? text : String(text).replace(URL_RE, "[link removed]").replace(KEY_RE, "[id removed]"));
