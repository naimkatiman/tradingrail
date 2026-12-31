// Check a tool call's arguments against the tool's own input schema before running it, and answer
// in words an agent can act on: which argument, what was wrong, what is allowed.
// Covers the schema features the TradingRail tools use: type, enum, minimum, maximum, required and
// additionalProperties: false.

const TYPE = {
  string: v => typeof v === 'string',
  number: v => typeof v === 'number' && Number.isFinite(v),
  integer: v => Number.isInteger(v),
  boolean: v => typeof v === 'boolean',
  array: v => Array.isArray(v),
  object: v => v !== null && typeof v === 'object' && !Array.isArray(v)
}

const a = type => /^[aeiou]/.test(type) ? 'an ' + type : 'a ' + type

/** Returns a list of problems, empty when the arguments fit. */
export function argumentProblems(schema, args) {
  const problems = []
  if (!TYPE.object(args)) return ['Arguments must be a JSON object.']
  const props = schema.properties ?? {}
  for (const key of schema.required ?? []) if (args[key] === undefined) problems.push(`Missing required argument "${key}".`)
  for (const [key, value] of Object.entries(args)) {
    const spec = props[key]
    if (!spec) {
      if (schema.additionalProperties === false) {
        const near = Object.keys(props).find(k => k.toLowerCase() === key.toLowerCase().replace(/[_-]/g, ''))
          ?? Object.keys(props).find(k => k.toLowerCase().includes(key.toLowerCase()) || key.toLowerCase().includes(k.toLowerCase()))
        problems.push(`Unknown argument "${key}".${near ? ` Did you mean "${near}"?` : ''} Allowed: ${Object.keys(props).join(', ')}.`)
      }
      continue
    }
    if (value === undefined || value === null) continue
    if (spec.type && TYPE[spec.type] && !TYPE[spec.type](value)) {
      const hint = spec.type === 'number' && typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? ` Send ${value} without quotes.` : ''
      problems.push(`"${key}" must be ${a(spec.type)}, not ${Array.isArray(value) ? 'an array' : value === null ? 'null' : typeof value}.${hint}`)
      continue
    }
    if (spec.enum && !spec.enum.includes(value)) problems.push(`"${key}" must be one of ${spec.enum.map(e => JSON.stringify(e)).join(', ')}, not ${JSON.stringify(value)}.`)
    if (typeof value === 'number') {
      if (spec.minimum !== undefined && value < spec.minimum) problems.push(`"${key}" must be at least ${spec.minimum}.`)
      if (spec.maximum !== undefined && value > spec.maximum) problems.push(`"${key}" must be at most ${spec.maximum}.`)
    }
  }
  return problems
}

/** Turn a thrown error into a message that says what to do next. */
export function explainError(err, args = {}) {
  const message = err?.message || String(err)
  if (err?.code === 'ENOENT') {
    const key = Object.keys(args).find(k => /Path$/.test(k) && message.includes(String(args[k])))
    const text = key ? key.replace(/Path$/, 'Text') : null
    return `No file at ${JSON.stringify(err.path ?? (key ? args[key] : ''))}. Give the full path of a file on the computer running this server${text ? `, or pass its contents as "${text}"` : ''}.`
  }
  if (err?.code === 'EISDIR') return `${JSON.stringify(err.path)} is a folder. Give the path of a file inside it.`
  if (err?.code === 'EACCES' || err?.code === 'EPERM') return `This server may not read ${JSON.stringify(err.path)}. Pass the file's contents as text instead.`
  if (err instanceof SyntaxError && /JSON/.test(message)) return `The text is not valid JSON (${message}). Send the file's exact contents.`
  return message
}
