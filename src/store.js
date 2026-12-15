/* Checked Out: where the closet lives.

   One key in localStorage, a demo closet that always looks in use, and a JSON
   file in and out so the closet survives a new browser or a cleared cache.

   Nothing here touches the DOM, so `npm test` can run it against a fake
   storage object. */

(function (global) {
  "use strict";

  const L = typeof require === "function" && typeof window === "undefined"
    ? require("./logic.js")
    : global.ClosetLogic;

  const KEY = "checkedout.v1";
  const VERSION = 1;

  function memoryStorage() {
    const data = {};
    return {
      getItem: function (key) {
        return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
      },
      setItem: function (key, value) {
        data[key] = String(value);
      },
      removeItem: function (key) {
        delete data[key];
      }
    };
  }

  /* localStorage throws in some private modes and can be full, so a fallback
     keeps the app usable for one session instead of dying on the first save. */
  function defaultStorage() {
    try {
      const store = global.localStorage;
      store.setItem(KEY + ".probe", "1");
      store.removeItem(KEY + ".probe");
      return store;
    } catch (error) {
      return memoryStorage();
    }
  }

  /* A closet that is already in use, dated from today, so the first screen
     shows the whole idea: something out, something late, a queue, a shelf. */
  function seed(now) {
    const today = L.todayISO(now);
    const day = function (offset) {
      return L.addDays(today, offset);
    };
    return {
      version: VERSION,
      closet: "The Flat Closet",
      members: [
        { id: "m-muhammed", name: "Muhammed", color: "#b23a2f" },
        { id: "m-youssef", name: "Youssef", color: "#2f6b4f" },
        { id: "m-nour", name: "Nour", color: "#8a5a2b" },
        { id: "m-karim", name: "Karim", color: "#3c5a8a" }
      ],
      items: [
        { id: "i-jacket", name: "Black leather jacket", category: "outerwear", size: "M", ownerId: "m-muhammed", addedAt: day(-120) },
        { id: "i-trench", name: "Beige trench coat", category: "outerwear", size: "L", ownerId: "m-nour", addedAt: day(-96) },
        { id: "i-tee", name: "Striped cotton tee", category: "top", size: "M", ownerId: "m-muhammed", addedAt: day(-64) },
        { id: "i-jeans", name: "Straight-leg jeans", category: "bottom", size: "32", ownerId: "m-karim", addedAt: day(-58) },
        { id: "i-sneakers", name: "White leather sneakers", category: "shoes", size: "42", ownerId: "m-muhammed", addedAt: day(-41) },
        { id: "i-scarf", name: "Silk scarf, printed", category: "accessory", size: "One size", ownerId: "m-nour", addedAt: day(-30) },
        { id: "i-shirt", name: "Linen shirt, cream", category: "top", size: "L", ownerId: "m-karim", addedAt: day(-21) },
        { id: "i-chain", name: "Silver chain", category: "accessory", size: "One size", ownerId: "m-youssef", addedAt: day(-12) }
      ],
      loans: [
        { id: "l-jacket", itemId: "i-jacket", memberId: "m-youssef", checkedOutAt: day(-4), dueAt: day(3), days: 7, renewals: 0, returnedAt: null },
        { id: "l-jeans", itemId: "i-jeans", memberId: "m-nour", checkedOutAt: day(-9), dueAt: day(-2), days: 7, renewals: 0, returnedAt: null },
        { id: "l-sneakers", itemId: "i-sneakers", memberId: "m-youssef", checkedOutAt: day(-6), dueAt: day(1), days: 7, renewals: 0, returnedAt: null },
        { id: "l-chain", itemId: "i-chain", memberId: "m-nour", checkedOutAt: day(-7), dueAt: day(0), days: 7, renewals: 0, returnedAt: null }
      ],
      holds: [
        { id: "h-karim", itemId: "i-sneakers", memberId: "m-karim", placedAt: day(-2), readyAt: null, expiresAt: null },
        { id: "h-nour", itemId: "i-sneakers", memberId: "m-nour", placedAt: day(-1), readyAt: null, expiresAt: null }
      ]
    };
  }

  function isState(value) {
    if (!value || typeof value !== "object") return false;
    if (value.version !== VERSION) return false;
    if (!Array.isArray(value.members) || !Array.isArray(value.items)) return false;
    if (!Array.isArray(value.loans) || !Array.isArray(value.holds)) return false;
    for (let i = 0; i < value.items.length; i++) {
      if (!value.items[i].id || !value.items[i].name) return false;
    }
    for (let i = 0; i < value.loans.length; i++) {
      if (!value.loans[i].id || !value.loans[i].itemId || !value.loans[i].dueAt) return false;
    }
    return true;
  }

  function save(storage, state) {
    storage.setItem(KEY, JSON.stringify(state));
  }

  function load(storage, now) {
    const raw = storage.getItem(KEY);
    if (!raw) {
      const fresh = seed(now);
      save(storage, fresh);
      return L.settle(fresh, now);
    }
    let parsed = null;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      parsed = null;
    }
    if (!isState(parsed)) {
      /* Keep the unreadable copy instead of quietly throwing it away, then
         start again so the app still opens. */
      storage.setItem(KEY + ".unreadable", raw);
      const fresh = seed(now);
      save(storage, fresh);
      return L.settle(fresh, now);
    }
    return L.settle(parsed, now);
  }

  function reset(storage, now) {
    const fresh = seed(now);
    save(storage, fresh);
    return L.settle(fresh, now);
  }

  function toJSON(state) {
    return JSON.stringify(state, null, 2);
  }

  function fromJSON(text, now) {
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      return { ok: false, reason: "That is not a JSON file." };
    }
    if (!isState(parsed)) {
      return { ok: false, reason: "That file is not a Checked Out closet (or it is from a newer version)." };
    }
    return { ok: true, state: L.settle(parsed, now) };
  }

  const api = {
    KEY: KEY,
    VERSION: VERSION,
    memoryStorage: memoryStorage,
    defaultStorage: defaultStorage,
    seed: seed,
    isState: isState,
    save: save,
    load: load,
    reset: reset,
    toJSON: toJSON,
    fromJSON: fromJSON
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ClosetStore = api;
})(typeof window !== "undefined" ? window : globalThis);
