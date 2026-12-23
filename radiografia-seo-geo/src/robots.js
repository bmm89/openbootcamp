// Lector de robots.txt según el RFC 9309.

export function parseRobots(text) {
  const groups = [];
  let group = null;
  let readingAgents = false;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      // Varias líneas user-agent seguidas comparten las mismas reglas.
      if (!readingAgents) groups.push((group = { agents: [], rules: [] }));
      group.agents.push(value.toLowerCase());
      readingAgents = true;
    } else if ((key === 'allow' || key === 'disallow') && group) {
      readingAgents = false;
      if (value) group.rules.push({ allow: key === 'allow', pattern: value });
    }
  }
  return groups;
}

const normalize = (s) => {
  try { return encodeURI(decodeURI(s)); } catch { return s; }
};

// Comparación por tramos, sin expresiones regulares: el patrón viene de una web
// ajena y una regex con muchos comodines podría bloquear el navegador.
export function matches(pattern, path) {
  const anchored = pattern.endsWith('$');
  const parts = normalize(anchored ? pattern.slice(0, -1) : pattern).split('*');
  const target = normalize(path);
  if (!target.startsWith(parts[0])) return false;
  let pos = parts[0].length;
  if (parts.length === 1) return !anchored || pos === target.length;
  const last = parts.length - 1;
  for (let i = 1; i < last; i++) {
    const found = target.indexOf(parts[i], pos);
    if (found < 0) return false;
    pos = found + parts[i].length;
  }
  if (anchored) return target.length - parts[last].length >= pos && target.endsWith(parts[last]);
  return target.indexOf(parts[last], pos) >= 0;
}

export function isAllowed(groups, agent, path) {
  const name = agent.toLowerCase();
  let own = groups.filter((g) => g.agents.includes(name));
  if (!own.length) own = groups.filter((g) => g.agents.includes('*'));
  let best = null;
  for (const rule of own.flatMap((g) => g.rules)) {
    if (!matches(rule.pattern, path)) continue;
    const longer = !best || rule.pattern.length > best.pattern.length;
    const tie = best && rule.pattern.length === best.pattern.length && rule.allow;
    if (longer || tie) best = rule;
  }
  return best ? best.allow : true;
}
