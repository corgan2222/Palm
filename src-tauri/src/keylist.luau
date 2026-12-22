-- Written by Palm: Key bindings, "Show in the game". Palm writes this file anew when mods change.
-- One key shows and hides which key belongs to which mod. It only draws: the game keeps its input.
local TITLE, FOOT, HINT = @LOOK@
-- The key chosen in Palm: its name, its Windows key codes (one for each keyboard layout), and what is held with it.
local NAME, KEYS, CTRL, SHIFT, ALT = @KEY@
-- { key, what, true when mods share the key }
local ROWS: { { any } } = {
@ROWS@}

local ui = vise.ui
local shown, held, drawn = false, false, false

-- The hint which key shows the list: once per game, WAIT seconds after the player is free to play, so it comes
-- after what other mods say at the start. In the game's own notice, as theirs.
local WAIT, STAY = 10, 8
local told, free, look, tries = false, 0, 0, 0
local BUSY = { "DLC::GET_IS_LOADING_SCREEN_ACTIVE", "CAMERA::IS_SCREEN_FADED_OUT", "CAMERA::IS_SCREEN_FADING_OUT",
    "ANIMSCENE::_IS_CUTSCENE_PLAYING", "STREAMING::IS_PLAYER_SWITCH_IN_PROGRESS" }

-- Palm writes this file anew while the game runs; that is no new start.
local before: any = vise.hot.take()
if type(before) == "table" then
    told, shown = before.told == true, before.shown == true
end
vise.hot.keep(function()
    return { told = told, shown = shown }
end)

local function busy(): boolean
    for _, name in ipairs(BUSY) do
        local ok, on = pcall(vise.native.call, name, "->b")
        if ok and on == true then
            return true
        end
    end
    return false
end

local function text(x: number, y: number, s: string, size: number, c: { number }, bold: boolean?)
    ui.draw_text_px(x, y, s, size, c[1], c[2], c[3], 1, if bold then 2 else 1, 0)
end

local function width(s: string, size: number): number
    return (ui.measure_text_px(s, size, 1))
end

local WHITE, SOFT, PINK, RED = { 0.96, 0.95, 0.98 }, { 0.68, 0.66, 0.74 }, { 1, 0.45, 0.72 }, { 1, 0.42, 0.36 }

-- Where everything goes, for one screen size. Measured once, not every frame.
local plan: any = nil
local function measure(vw: number, vh: number): any
    local size = math.max(vh * 0.0175, 12)
    -- Shrinks until the columns fit; long texts are already cut by Palm.
    for _ = 1, 12 do
        local line, pad = size * 1.55, size * 1.4
        local fit = math.max(1, math.floor((vh * 0.9 - pad * 2 - line * 3) / line))
        local cols = math.max(1, math.ceil(#ROWS / math.min(fit, 18)))
        local per = math.ceil(#ROWS / cols)
        local key_w, what_w = 0, 0
        for _, r in ipairs(ROWS) do
            key_w = math.max(key_w, width(r[1], size))
            what_w = math.max(what_w, width(r[2], size))
        end
        key_w += size
        local col = key_w + what_w + size * 1.5
        local w = math.max(cols * col, width(TITLE, size * 1.4), width(FOOT, size * 0.85)) + pad * 2
        local h = pad * 2 + line * (per + 3)
        if w <= vw * 0.96 or size < 9 then
            return { vw = vw, vh = vh, size = size, line = line, pad = pad, per = per, key_w = key_w, col = col,
                w = w, h = h, x = (vw - w) / 2, y = (vh - h) / 2 }
        end
        size *= 0.92
    end
    return nil
end

vise.on_tick(function(dt: number)
    if not told then
        look += dt
        -- Asked twice a second, and never again once the hint was there.
        if look >= 0.5 then
            free = if busy() then 0 else free + math.min(look, 1)
            look = 0
            if free >= WAIT then
                local ok, id, why = pcall(vise.gameui.notice, "tip", "", HINT, nil, STAY)
                tries += 1
                -- The game may not take a notice yet; after ten seconds more it is no hint for the start any longer.
                told = (ok and id ~= false) or tries >= 20
                if told then
                    vise.log("palm_keys: hint: " .. (if ok and id ~= false then "shown" else tostring(if ok then why else id)))
                end
            end
        end
    end
    local down = false
    for _, key in ipairs(KEYS) do
        down = down or vise.input.is_key_down(key)
    end
    -- Ctrl or Shift held for something else, such as running, is no obstacle. Alt+F10 and the like belong to Windows.
    if down and not held
        and (not CTRL or vise.input.is_key_down(0x11))
        and (not SHIFT or vise.input.is_key_down(0x10))
        and vise.input.is_key_down(0x12) == ALT
    then
        shown = not shown
        told = true
        vise.log("palm_keys: " .. NAME .. ", the list is " .. (if shown then "on" else "off"))
    end
    held = down
end)

ui.on_hud(function()
    if not shown then
        return
    end
    local vw, vh = ui.viewport_size()
    if vw <= 0 or vh <= 0 then
        return
    end
    if plan == nil or plan.vw ~= vw or plan.vh ~= vh then
        plan = measure(vw, vh)
    end
    local p = plan
    if not drawn then
        drawn = true
        vise.log(string.format("palm_keys: first drawn on %d x %d, fits: %s", vw, vh, tostring(p ~= nil)))
    end
    if p == nil then
        return
    end
    ui.draw_rect(p.x, p.y, p.w, p.h, 0.06, 0.04, 0.10, 0.92, p.size * 0.6)
    ui.draw_rect(p.x, p.y, p.w, p.size * 0.2, PINK[1], PINK[2], PINK[3], 1, 0)
    text(p.x + p.pad, p.y + p.pad, TITLE, p.size * 1.4, WHITE, true)
    local top = p.y + p.pad + p.line * 1.8
    for i, r in ipairs(ROWS) do
        local x = p.x + p.pad + math.floor((i - 1) / p.per) * p.col
        local y = top + ((i - 1) % p.per) * p.line
        text(x, y, r[1], p.size, if r[3] then RED else PINK, true)
        text(x + p.key_w, y, r[2], p.size, if r[3] then RED else WHITE)
    end
    text(p.x + p.pad, p.y + p.h - p.pad - p.size * 0.85, FOOT, p.size * 0.85, SOFT)
end)

vise.log("palm_keys: loaded, " .. #ROWS .. " keys, " .. NAME .. " shows them")
