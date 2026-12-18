import { dirname, join } from 'node:path'
import { NAMED_VIEWS } from '../logs/query'
import { RESUMED_FLAGS } from '../logs/resume'

/** Where Rex reads `init.lua`: `REX_CONFIG`, else `$XDG_CONFIG_HOME/rex`, else `~/.config/rex`. */
export function rexConfigPath(env: Record<string, string | undefined>, home: string): string {
  if (env.REX_CONFIG) return env.REX_CONFIG
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'rex', 'init.lua')
}

/** The file `evlog rex setup` owns, beside `init.lua`. */
export function evlogLuaPath(initPath: string): string {
  return join(dirname(initPath), 'evlog.lua')
}

const LUA_ESCAPE = /[\\"\u0000-\u001F\u007F]/g

/** A Lua 5.1 string literal. JSON's `\uXXXX` is not Lua, so control characters become three-digit decimal escapes that a following digit cannot extend. */
export function luaString(text: string): string {
  return `"${text.replace(LUA_ESCAPE, char => char === '\\' || char === '"' ? `\\${char}` : `\\${String(char.charCodeAt(0)).padStart(3, '0')}`)}"`
}

const MARK = '-- evlog: written by `evlog rex setup`'

/** Whether `text` is a file `evlog rex setup` wrote, and so one it may overwrite. */
export function writtenBySetup(text: string): boolean {
  return text.startsWith(MARK)
}

/** The line `init.lua` needs to load `evlog.lua`, marked so setup finds it again. */
export function initLine(luaPath: string): string {
  return `${MARK}\ndofile(${luaString(luaPath)})\n`
}

/** `init.lua` loading `luaPath`: the evlog line added, or pointed at `luaPath` when it is already there. */
export function withInitLine(current: string, luaPath: string): string {
  const at = current.indexOf(MARK)
  if (at !== -1) {
    const markEnd = current.indexOf('\n', at)
    const lineEnd = markEnd === -1 ? -1 : current.indexOf('\n', markEnd + 1)
    return `${current.slice(0, at)}${initLine(luaPath)}${lineEnd === -1 ? '' : current.slice(lineEnd + 1)}`
  }
  const separator = current.length === 0 || current.endsWith('\n\n') ? '' : current.endsWith('\n') ? '\n' : '\n\n'
  return `${current}${separator}${initLine(luaPath)}`
}

/**
 * The Lua that gives Rex its evlog actions and resume rule. Actions run on the
 * Rex server's machine with its PATH, which rarely has a project-local evlog, so
 * the file names this node and this CLI by absolute path.
 */
export function evlogLua(options: { node: string, entry: string }): string {
  const flags = Object.entries(RESUMED_FLAGS)
    .map(([flag, values]) => `    [${luaString(flag)}] = ${values === 0 ? '"keep"' : '{ "keep", values = 1 }'},`)
    .join('\n')
  return `${MARK}. Run it again to update this file; edits here are overwritten.

local EVLOG = { ${luaString(options.node)}, ${luaString(options.entry)} }
local TERMINAL = "com.superlogical.terminal"

local function evlog(args)
  local argv = {}
  for _, part in ipairs(EVLOG) do argv[#argv + 1] = part end
  for _, part in ipairs(args) do argv[#argv + 1] = part end
  return argv
end

-- The focused terminal's directory: the project the actions read. A shell
-- without OSC 7 reports no pwd, so the foreground process's cwd stands in.
local function project_dir()
  local result = rex.block.call(TERMINAL, "pwd", {})
  local url = result and result.pwd
  if type(url) == "string" then
    local path = url:gsub("^file://[^/]*", "")
    return (path:gsub("%%(%x%x)", function(hex) return string.char(tonumber(hex, 16)) end))
  end
  local process = rex.block.call(TERMINAL, "process", {})
  local running = process and (process.foreground or process.child)
  return running and running.cwd or nil
end

-- One-shot output stays on screen once evlog exits. A follow ends with Ctrl-C,
-- and its pane closes with it, since a kept pane takes no more input.
local function split(dir, args, ratio, keep)
  local options = { cwd = dir, command = evlog(args) }
  if keep then options.exit = { on_completion = false } end
  return rex.session.new_split{
    direction = "vertical",
    side = "after",
    ratio = ratio,
    focus = true,
    layout = rex.layout.block{ flavor = "com.superlogical.terminal.shell", options = options },
  }
end

-- evlog logs reads a positional that names a view, or starts with "-", as
-- something other than a request id, and trims it first.
local VIEWS = { ${NAMED_VIEWS.map(view => `${view} = true`).join(', ')} }
local function is_request_id(id)
  if type(id) ~= "string" then return false end
  local trimmed = id:match("^%s*(.-)%s*$")
  return trimmed ~= "" and trimmed:sub(1, 1) ~= "-" and not VIEWS[trimmed]
end

local function clock(timestamp)
  return type(timestamp) == "string" and timestamp:sub(12, 19) or nil
end

local function item(event)
  local error = type(event.error) == "table" and event.error or {}
  local title = (event.method and event.path) and (event.method .. " " .. event.path) or event.action or event.message or event.level
  local subtitle = {}
  if error.code then subtitle[#subtitle + 1] = tostring(error.code) end
  if error.message then subtitle[#subtitle + 1] = tostring(error.message) end
  subtitle[#subtitle + 1] = clock(event.timestamp)
  return {
    id = event.requestId,
    title = tostring(title),
    subtitle = table.concat(subtitle, " · "),
    detail = tostring(event.status or event.level),
    icon = event.path and "globe" or "code",
  }
end

rex.action{
  name = "evlog_errors",
  title = "evlog: Recent errors…",
  run = function(ctx)
    local dir = project_dir()
    if not dir then return rex.log("warn", "evlog: this terminal has not reported its directory") end
    local result, err = rex.exec(evlog({ "logs", "errors", "--json", "--limit", "100" }), { cwd = dir, timeout = 30 })
    if not result then return rex.log("error", "evlog: " .. err) end
    local payload = rex.json.decode(result.stdout)
    if not payload or not payload.events then
      return rex.log("error", "evlog logs failed: " .. (payload and payload.error and payload.error.message or result.stderr))
    end
    local items, seen = {}, {}
    for _, event in ipairs(payload.events) do
      if is_request_id(event.requestId) and not seen[event.requestId] then
        seen[event.requestId] = true
        items[#items + 1] = item(event)
      end
    end
    local id = rex.ui.pick{
      title = #items == 0 and "evlog: no errors in the local logs" or ("evlog: " .. #items .. " recent errors"),
      placeholder = "Filter by route, code or message",
      confirm = "Open the request",
      items = items,
    }
    if id == nil then return end
    split(dir, { "logs", id }, 0.55, true)
  end,
}

rex.action{
  name = "evlog_follow",
  title = "evlog: Follow logs",
  run = function(ctx)
    local dir = project_dir()
    if not dir then return rex.log("warn", "evlog: this terminal has not reported its directory") end
    split(dir, { "logs", "--follow" }, 0.6, false)
  end,
}

rex.action{
  name = "evlog_ask",
  title = "evlog: Ask the logs…",
  run = function(ctx)
    local dir = project_dir()
    if not dir then return rex.log("warn", "evlog: this terminal has not reported its directory") end
    local question = rex.ui.input{
      title = "Ask about recent errors",
      placeholder = "Did this request fail because of the payment provider?",
      confirm = "Ask",
    }
    if question == nil or question == "" then return end
    split(dir, { "logs", "errors", "--ask", question }, 0.55, true)
  end,
}

rex.action{
  name = "evlog_map",
  title = "evlog: Observability map",
  run = function(ctx)
    local dir = project_dir()
    if not dir then return rex.log("warn", "evlog: this terminal has not reported its directory") end
    split(dir, { "map", "--no-write" }, 0.55, true)
  end,
}

-- Brings \`evlog logs --follow\` back after Rex restarts. evlog reports the command (OSC 7577).
-- A list of alternatives in the first slot takes bare names only, so the rule names the path alone.
-- --follow is a listed flag rather than part of the command, so -f matches too.
rex.set("resume.trust.evlog", {
  command = { ${luaString(options.entry)}, "logs" },
  flags = {
${flags}
  },
})
`
}
