// src/TreasureMapGuide.ts
// Notices when the player uses a treasure map and shows a small corner panel with the
// dig coordinates, the player's current position, whether a shovel is in the inventory,
// and a "Map link" button to the wiki dig-spot marker.
//
// NOTE: pathing (A* routing, the bundled collision map, and the transition graph for
// cross-level routes) has been stripped out for now — this build is UI-only. That work
// will come back in a future revision.
import { Plugin, SettingsTypes, UIManager, UIManagerScope } from "@ryelite/core";

const TREASURE_MAP_IDS = [442, 443, 456];
const SPADE_ID = 444;             // "shovel"
const WIKI_BASE = "https://highspell.wikioasis.org/wiki/";

var TreasureMapGuide = class extends Plugin {
  constructor() {
    super();
    this.pluginName = "Treasure Map Helper";
    this.author = "KmayD";
    this.hasStarted = false;
    this.uiManager = new UIManager();

    this.panel = null;
    this._els = null;
    this._shovelState = null;

    this._dig = null;            // { x, z, level } from the opened map
    this._lastPanel = 0;

    this.settings = this.getDefaultSettings();
  }

  getDefaultSettings() {
    return {
      enable: {
        type: SettingsTypes.checkbox, text: "Treasure Map Guide", value: true,
        callback: () => { if (this.hasStarted) this.stop(); else this.start(); }
      }
    };
  }

  init() { this.log("Treasure Map Guide initialised"); }

  start() {
    if (this.hasStarted) return this.log("hasStarted == true, start() aborted");
    this.hasStarted = true;
    this.log("Treasure Map Helper started — open a treasure map to see the dig panel");
  }

  stop() {
    if (!this.hasStarted) return this.log("hasStarted == false, stop() aborted");
    this.hasStarted = false;
    this._clearGuide();
    this.log("Treasure Map Helper stopped");
  }

  // ===== treasure-map open: action 19 returns [_, X, Y(=Z), Level] in data =====
  SocketManager_handleInvokedInventoryItemActionPacket([action, _2, _3, itemType, _4, _5, success, data]) {
    if (!this.hasStarted) return;
    if (!TREASURE_MAP_IDS.includes(itemType) || !success || action !== 19) return;
    if (!Array.isArray(data)) return;
    const x = data[1], z = data[2], level = data[3];
    if (typeof x !== "number" || typeof z !== "number") return;
    this._dig = { x, z, level: typeof level === "number" ? level : 0 };
    this.log("treasure map opened: dig " + x + "," + z + " (level " + this._dig.level + ")");
    this._buildPanel();
    this._updatePanel();
  }

  // ===== reward collected (dig loot menu opens) -> clear the guide =====
  SocketManager_handleShowLootMenuPacket() {
    if (!this.hasStarted || !this._dig) return;
    this.log("loot menu opened — clearing treasure guide");
    this._clearGuide();
  }

  _clearGuide() {
    this._dig = null;
    this._destroyPanel();
  }

  // ===== hooks =====
  getMP() { return this.gameHooks?.EntityManager?.Instance?.MainPlayer ?? null; }
  _playerLevel() { const mp = this.getMP(); return mp ? (mp.CurrentMapLevel ?? mp._currentMapLevel ?? 0) : null; }
  _playerPos() {
    const mp = this.getMP();
    const p = mp && (mp.CurrentGamePosition || mp._currentGamePosition);
    return p ? { x: p.X ?? p._x, z: p.Z ?? p._z } : null;
  }

  _hasSpade() {
    try {
      const mp = this.getMP();
      const items = mp && ((mp._inventory && mp._inventory.Items) || (mp.Inventory && mp.Inventory.Items));
      if (!Array.isArray(items)) return false;
      return items.some((it) => it && ((it._id ?? it._def?._id) === SPADE_ID));
    } catch (e) { return false; }
  }

  // ===== corner panel =====
  _bindClick(el, fn) {
    const um = (typeof document !== "undefined") && document.highlite?.managers?.UIManager;
    if (um && typeof um.bindOnClickBlockHsMask === "function") {
      try { um.bindOnClickBlockHsMask(el, fn); return; } catch (e) {}
    }
    el.addEventListener("click", (ev) => { ev.stopPropagation(); fn(ev); });
  }

  _injectPanelStyles() {
    if (typeof document === "undefined" || document.getElementById("tmg-styles")) return;
    const st = document.createElement("style");
    st.id = "tmg-styles";
    st.textContent =
      "@keyframes tmg-pulse-red{0%,100%{box-shadow:0 0 0 0 rgba(248,113,113,.55);opacity:1;}" +
      "50%{box-shadow:0 0 9px 2px rgba(248,113,113,.85);opacity:.62;}}" +
      ".tmg-shovel{display:block;box-sizing:border-box;width:100%;text-align:center;font-weight:700;" +
      "padding:6px 8px;border-radius:4px;margin-bottom:7px;font-size:12px;letter-spacing:.02em;}" +
      ".tmg-shovel-no{color:#fee2e2;background:rgba(248,113,113,.2);border:1px solid #f87171;" +
      "animation:tmg-pulse-red 1s ease-in-out infinite;}" +
      ".tmg-shovel-yes{color:#dcfce7;background:rgba(74,222,128,.22);border:1px solid #4ade80;}";
    document.head.appendChild(st);
  }

  // Build the static structure ONCE and keep references; _updatePanel mutates those
  // in place so the pulsing shovel cross isn't restarted on every refresh.
  _buildPanel() {
    if (this.panel) return;
    this._injectPanelStyles();
    this.panel = this.uiManager.createElement(UIManagerScope.ClientRelative);
    if (!this.panel) return this.log("could not create panel");
    this.panel.id = "tmg-panel";
    const s = this.panel.style;
    s.position = "absolute"; s.top = "calc(var(--titlebar-height) + 8px)"; s.left = "8px";
    s.width = "210px"; s.zIndex = "50"; s.pointerEvents = "auto";
    s.background = "rgba(10,14,20,0.88)"; s.border = "1px solid #ffd24d"; s.borderRadius = "4px";
    s.color = "#ffe9a8"; s.font = "12px/1.4 sans-serif"; s.padding = "8px 10px";
    s.boxShadow = "0 2px 10px rgba(0,0,0,0.5)";

    const mk = (tag, css) => { const e = document.createElement(tag); if (css) e.style.cssText = css; return e; };

    const head = mk("div", "font-weight:700;letter-spacing:.04em;margin-bottom:5px;color:#ffd24d;");
    head.textContent = "Treasure Map Guide";
    this.panel.appendChild(head);

    const coords = mk("div", "margin-bottom:1px;");
    this.panel.appendChild(coords);

    const you = mk("div", "margin-bottom:6px;color:#cdd6e0;");
    this.panel.appendChild(you);

    const shovel = mk("div", "");          // prominent full-width status button
    this.panel.appendChild(shovel);

    const btnRow = mk("div", "display:flex;gap:6px;");
    const mkBtn = (label) => {
      const b = mk("button", "flex:1;padding:4px 6px;background:rgba(255,210,77,0.12);" +
        "border:1px solid #ffd24d;border-radius:3px;color:#ffe9a8;font:11px sans-serif;cursor:pointer;");
      b.textContent = label; return b;
    };
    const linkBtn = mkBtn("Map link");
    this._bindClick(linkBtn, () => this._openWiki());
    btnRow.appendChild(linkBtn);
    this.panel.appendChild(btnRow);

    this._els = { coords, you, shovel };
    this._shovelState = null;
    this._updatePanel();
  }

  _updatePanel() {
    if (!this.panel || !this._els || !this._dig) return;
    const dig = this._dig;
    this._els.coords.textContent = "Dig: " + dig.x + ", " + dig.z + "  (L" + dig.level + ")";

    const pp = this._playerPos(), plvl = this._playerLevel();
    this._els.you.textContent = pp
      ? "You: " + pp.x + ", " + pp.z + "  (L" + (plvl == null ? "?" : plvl) + ")"
      : "You: \u2014";

    // only touch the shovel button when the state flips, so the pulse runs uninterrupted
    const has = this._hasSpade();
    if (this._shovelState !== has) {
      this._shovelState = has;
      const el = this._els.shovel;
      el.textContent = has ? "Shovel in inventory" : "Shovel NOT in inventory";
      el.className = has ? "tmg-shovel tmg-shovel-yes" : "tmg-shovel tmg-shovel-no";
    }
  }

  _destroyPanel() {
    if (this.panel) { this.panel.remove(); this.panel = null; }
    this._els = null; this._shovelState = null;
  }

  _openWiki() {
    if (!this._dig) return;
    const { x, z, level } = this._dig;
    // New map system: a single "Map" page for both layers, distinguished by
    // a #layer= hash rather than separate Map/UndergroundMap pages. Marker
    // IDs are coordinate-based ("groupId@y:x", no forced decimals) rather
    // than the old fixed "@Y.000:X.000" format.
    const layerSlug = level === 0 ? "underground" : "overworld";
    const markerId = "treasure_maps@" + z + ":" + x;
    const url = WIKI_BASE + "Map#layer=" + layerSlug + "&marker=" + encodeURIComponent(markerId);
    try { window.open(url); } catch (e) { this.log("could not open wiki: " + e.message); }
  }

  // ===== per-frame: keep the panel (shovel button, player coords) fresh =====
  GameLoop_draw() {
    if (!this.hasStarted) return;
    if (!this.settings.enable.value || !this._dig) return;
    const now = Date.now();
    if (this.panel && now - this._lastPanel > 500) { this._lastPanel = now; this._updatePanel(); }
  }
};

export {
  TreasureMapGuide as default
};
