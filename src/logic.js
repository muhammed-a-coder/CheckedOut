/* Checked Out: the library rules.

   Pure functions. No DOM, no storage, no clock of their own, so the same code
   runs in the browser and under `npm test`.

   Every decision that could go wrong (two people holding the same jacket, a
   renewal while somebody is waiting, a hold that expires) is made here and
   nowhere else. Dates are "YYYY-MM-DD" strings in the reader's own timezone,
   because a due date is a day, not an instant. */

(function (global) {
  "use strict";

  const LOAN_DAYS = [3, 7, 14];
  const DEFAULT_LOAN_DAYS = 7;
  const PICKUP_DAYS = 2; // days a ready hold sits on the desk before it passes on
  const MAX_RENEWALS = 1; // one renewal per loan, and never while someone waits

  const CATEGORIES = [
    { id: "top", label: "Top", emoji: "👕" },
    { id: "bottom", label: "Bottom", emoji: "👖" },
    { id: "outerwear", label: "Outerwear", emoji: "🧥" },
    { id: "dress", label: "One-piece", emoji: "👗" },
    { id: "shoes", label: "Shoes", emoji: "👟" },
    { id: "accessory", label: "Accessory", emoji: "👜" }
  ];

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /* ---------- dates ---------- */

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function toISODate(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function todayISO(now) {
    return toISODate(now || new Date());
  }

  /* Noon, so a daylight-saving change never rolls a due date onto another day. */
  function parseISO(iso) {
    const p = String(iso).split("-").map(Number);
    return new Date(p[0], p[1] - 1, p[2], 12, 0, 0, 0);
  }

  function addDays(iso, days) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + days);
    return toISODate(d);
  }

  function daysUntil(iso, today) {
    return Math.round((parseISO(iso) - parseISO(today)) / 86400000);
  }

  function formatDate(iso) {
    const d = parseISO(iso);
    return d.getDate() + " " + MONTHS[d.getMonth()];
  }

  function describeDue(iso, today) {
    const n = daysUntil(iso, today);
    if (n === 0) return "due today";
    if (n === 1) return "due tomorrow";
    if (n > 1) return "due in " + n + " days";
    if (n === -1) return "1 day late";
    return Math.abs(n) + " days late";
  }

  /* ---------- small helpers ---------- */

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function fail(reason) {
    return { ok: false, reason: reason };
  }

  function ok(state) {
    return { ok: true, state: state };
  }

  let counter = 0;
  function newId(prefix) {
    counter += 1;
    return prefix + "-" + Date.now().toString(36) + "-" + counter;
  }

  function categoryOf(id) {
    for (let i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i];
    }
    return CATEGORIES[0];
  }

  function findItem(state, id) {
    for (let i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) return state.items[i];
    }
    return null;
  }

  function findMember(state, id) {
    for (let i = 0; i < state.members.length; i++) {
      if (state.members[i].id === id) return state.members[i];
    }
    return null;
  }

  function nameOf(state, id) {
    const member = findMember(state, id);
    return member ? member.name : "someone";
  }

  /* ---------- reading the shelf ---------- */

  function activeLoan(state, itemId) {
    let found = null;
    for (let i = 0; i < state.loans.length; i++) {
      const loan = state.loans[i];
      if (loan.itemId === itemId && !loan.returnedAt) found = loan;
    }
    return found;
  }

  /* First in line first. placedAt is a date, so two holds placed the same day
     keep the order they were added in (the array order). */
  function holdsFor(state, itemId) {
    const queue = [];
    for (let i = 0; i < state.holds.length; i++) {
      if (state.holds[i].itemId === itemId) queue.push(state.holds[i]);
    }
    return queue.sort(function (a, b) {
      if (a.placedAt !== b.placedAt) return a.placedAt < b.placedAt ? -1 : 1;
      return 0;
    });
  }

  function readyHold(state, itemId) {
    const queue = holdsFor(state, itemId);
    for (let i = 0; i < queue.length; i++) {
      if (queue[i].readyAt) return queue[i];
    }
    return null;
  }

  function itemStatus(state, itemId, today) {
    const loan = activeLoan(state, itemId);
    if (loan) return loan.dueAt < today ? "late" : "out";
    if (readyHold(state, itemId)) return "ready";
    return "available";
  }

  /* Everything the card needs, so the page only formats. */
  function itemView(state, item, now) {
    const today = todayISO(now);
    const loan = activeLoan(state, item.id);
    const hold = readyHold(state, item.id);
    const queue = holdsFor(state, item.id).map(function (h) {
      return { id: h.id, memberId: h.memberId, name: nameOf(state, h.memberId), ready: !!h.readyAt };
    });
    return {
      status: itemStatus(state, item.id, today),
      loan: loan,
      borrower: loan ? nameOf(state, loan.memberId) : "",
      due: loan ? describeDue(loan.dueAt, today) : "",
      dueDate: loan ? formatDate(loan.dueAt) : "",
      hold: hold,
      holdFor: hold ? nameOf(state, hold.memberId) : "",
      holdUntil: hold ? formatDate(hold.expiresAt) : "",
      queue: queue,
      canRenew: !!loan && renewReason(state, loan, today) === ""
    };
  }

  /* ---------- the desk ---------- */

  /* Drops holds nobody collected and puts the next person's hold on the desk.
     Run after every change and on load, so the app is never showing a queue
     that has already moved. */
  function settle(state, now) {
    const today = todayISO(now);
    const next = clone(state);
    const kept = [];
    for (let i = 0; i < next.holds.length; i++) {
      const hold = next.holds[i];
      if (hold.expiresAt && hold.expiresAt < today) continue; // nobody came for it
      kept.push(hold);
    }
    next.holds = kept;
    for (let i = 0; i < next.items.length; i++) {
      const item = next.items[i];
      if (activeLoan(next, item.id)) continue;
      const queue = holdsFor(next, item.id);
      if (!queue.length || queue[0].readyAt) continue;
      const first = queue[0];
      first.readyAt = today;
      first.expiresAt = addDays(today, PICKUP_DAYS);
    }
    return next;
  }

  function checkout(state, input, now) {
    const today = todayISO(now);
    const item = findItem(state, input.itemId);
    const member = findMember(state, input.memberId);
    if (!item) return fail("That piece is not in the closet.");
    if (!member) return fail("Say who is borrowing it.");
    if (item.ownerId === member.id) return fail("That one is already yours.");
    if (activeLoan(state, item.id)) return fail("It is out already. Ask for it to be held.");
    const hold = readyHold(state, item.id);
    if (hold && hold.memberId !== member.id) {
      return fail("It is on the desk for " + nameOf(state, hold.memberId) + ".");
    }
    const days = LOAN_DAYS.indexOf(input.days) >= 0 ? input.days : DEFAULT_LOAN_DAYS;
    const next = clone(state);
    next.loans.push({
      id: newId("loan"),
      itemId: item.id,
      memberId: member.id,
      checkedOutAt: today,
      dueAt: addDays(today, days),
      days: days,
      renewals: 0,
      returnedAt: null
    });
    next.holds = next.holds.filter(function (h) {
      return !(h.itemId === item.id && h.memberId === member.id);
    });
    return ok(settle(next, now));
  }

  function returnItem(state, loanId, now) {
    const loan = state.loans.filter(function (l) {
      return l.id === loanId && !l.returnedAt;
    })[0];
    if (!loan) return fail("That loan is already closed.");
    const next = clone(state);
    next.loans.filter(function (l) {
      return l.id === loanId;
    })[0].returnedAt = todayISO(now);
    return ok(settle(next, now));
  }

  function renewReason(state, loan, today) {
    if (!loan || loan.returnedAt) return "Nothing to renew.";
    if (loan.renewals >= MAX_RENEWALS) return "Renewed once already. Someone else's turn.";
    if (holdsFor(state, loan.itemId).length > 0) return "Someone is waiting, so it cannot be renewed.";
    return "";
  }

  function renew(state, loanId, now) {
    const today = todayISO(now);
    const loan = state.loans.filter(function (l) {
      return l.id === loanId;
    })[0];
    const reason = renewReason(state, loan, today);
    if (reason) return fail(reason);
    const next = clone(state);
    const target = next.loans.filter(function (l) {
      return l.id === loanId;
    })[0];
    target.renewals += 1;
    /* From the current due date if it has not passed, otherwise from today,
       so renewing late never gives back the days already lost. */
    target.dueAt = addDays(loan.dueAt > today ? loan.dueAt : today, loan.days);
    return ok(settle(next, now));
  }

  function placeHold(state, input, now) {
    const today = todayISO(now);
    const item = findItem(state, input.itemId);
    const member = findMember(state, input.memberId);
    if (!item) return fail("That piece is not in the closet.");
    if (!member) return fail("Say who is waiting for it.");
    if (item.ownerId === member.id) return fail("That one is already yours.");
    if (!activeLoan(state, item.id)) return fail("It is on the shelf. Just take it.");
    const hold = readyHold(state, item.id);
    if (hold && hold.memberId === member.id) return fail("It is already waiting for you.");
    const already = holdsFor(state, item.id).some(function (h) {
      return h.memberId === member.id;
    });
    if (already) return fail(member.name + " is already in the queue.");
    const next = clone(state);
    next.holds.push({
      id: newId("hold"),
      itemId: item.id,
      memberId: member.id,
      placedAt: today,
      readyAt: null,
      expiresAt: null
    });
    return ok(settle(next, now));
  }

  function cancelHold(state, holdId, now) {
    const hold = state.holds.filter(function (h) {
      return h.id === holdId;
    })[0];
    if (!hold) return fail("That hold is gone.");
    const next = clone(state);
    next.holds = next.holds.filter(function (h) {
      return h.id !== holdId;
    });
    return ok(settle(next, now));
  }

  function addItem(state, input, now) {
    const name = String(input.name || "").trim();
    if (!name) return fail("Give it a name.");
    if (!findMember(state, input.ownerId)) return fail("Say whose it is.");
    const next = clone(state);
    next.items.push({
      id: newId("item"),
      name: name.slice(0, 60),
      category: categoryOf(input.category).id,
      size: String(input.size || "").trim().slice(0, 12) || "One size",
      ownerId: input.ownerId,
      addedAt: todayISO(now)
    });
    return ok(settle(next, now));
  }

  function addMember(state, input, now) {
    const name = String(input.name || "").trim();
    if (!name) return fail("Give them a name.");
    const taken = state.members.some(function (m) {
      return m.name.toLowerCase() === name.toLowerCase();
    });
    if (taken) return fail(name + " is already in the closet.");
    const colors = ["#b23a2f", "#2f6b4f", "#8a5a2b", "#3c5a8a", "#6b4a8a", "#a8761c"];
    const next = clone(state);
    next.members.push({
      id: newId("member"),
      name: name.slice(0, 24),
      color: colors[next.members.length % colors.length]
    });
    return ok(settle(next, now));
  }

  function stats(state, now) {
    const today = todayISO(now);
    const out = { total: state.items.length, shelf: 0, out: 0, late: 0, ready: 0, holds: 0, people: state.members.length };
    for (let i = 0; i < state.items.length; i++) {
      const status = itemStatus(state, state.items[i].id, today);
      if (status === "available") out.shelf += 1;
      else if (status === "ready") out.ready += 1;
      else out.out += 1;
      if (status === "late") out.late += 1;
    }
    out.holds = state.holds.length;
    return out;
  }

  function openLoans(state, now) {
    const today = todayISO(now);
    return state.loans
      .filter(function (l) {
        return !l.returnedAt;
      })
      .sort(function (a, b) {
        return a.dueAt < b.dueAt ? -1 : a.dueAt > b.dueAt ? 1 : 0;
      })
      .map(function (loan) {
        const item = findItem(state, loan.itemId);
        return {
          loan: loan,
          item: item,
          borrower: nameOf(state, loan.memberId),
          due: describeDue(loan.dueAt, today),
          late: loan.dueAt < today
        };
      });
  }

  const api = {
    LOAN_DAYS: LOAN_DAYS,
    DEFAULT_LOAN_DAYS: DEFAULT_LOAN_DAYS,
    PICKUP_DAYS: PICKUP_DAYS,
    MAX_RENEWALS: MAX_RENEWALS,
    CATEGORIES: CATEGORIES,
    toISODate: toISODate,
    todayISO: todayISO,
    parseISO: parseISO,
    addDays: addDays,
    daysUntil: daysUntil,
    formatDate: formatDate,
    describeDue: describeDue,
    categoryOf: categoryOf,
    newId: newId,
    findItem: findItem,
    findMember: findMember,
    nameOf: nameOf,
    activeLoan: activeLoan,
    holdsFor: holdsFor,
    readyHold: readyHold,
    itemStatus: itemStatus,
    itemView: itemView,
    settle: settle,
    checkout: checkout,
    returnItem: returnItem,
    renew: renew,
    renewReason: renewReason,
    placeHold: placeHold,
    cancelHold: cancelHold,
    addItem: addItem,
    addMember: addMember,
    stats: stats,
    openLoans: openLoans
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ClosetLogic = api;
})(typeof window !== "undefined" ? window : globalThis);
