/* Run with `npm test` (Node 18+, nothing to install).

   These cover the things that would actually break the closet: two people
   holding the same jacket, a renewal while somebody waits, a hold that nobody
   collects, and a due date that lands on the wrong day. */

const test = require("node:test");
const assert = require("node:assert/strict");

const L = require("../src/logic.js");
const S = require("../src/store.js");

/* A fixed morning, so nothing here depends on when the tests run. */
const NOW = new Date(2026, 11, 15, 11, 0, 0);
const TODAY = "2026-12-15";

function blank() {
  return {
    version: 1,
    closet: "Test closet",
    members: [
      { id: "m-a", name: "Aya", color: "#000" },
      { id: "m-b", name: "Bassem", color: "#111" },
      { id: "m-c", name: "Carla", color: "#222" },
      { id: "m-d", name: "Dina", color: "#333" }
    ],
    items: [
      { id: "i-1", name: "Leather jacket", category: "outerwear", size: "M", ownerId: "m-a", addedAt: "2026-11-01" },
      { id: "i-2", name: "Linen shirt", category: "top", size: "L", ownerId: "m-b", addedAt: "2026-11-02" }
    ],
    loans: [],
    holds: []
  };
}

function checkedOutTo(state, memberId, days) {
  const result = L.checkout(state, { itemId: "i-1", memberId: memberId, days: days || 7 }, NOW);
  assert.equal(result.ok, true, result.reason);
  return result.state;
}

test("a checkout gets a due date the right number of days out", () => {
  const state = checkedOutTo(blank(), "m-b", 7);
  const loan = state.loans[0];
  assert.equal(loan.dueAt, "2026-12-22");
  assert.equal(loan.checkedOutAt, TODAY);
  assert.equal(L.itemStatus(state, "i-1", TODAY), "out");
});

test("three and fourteen day loans are the only options, anything else is a week", () => {
  assert.equal(checkedOutTo(blank(), "m-b", 3).loans[0].dueAt, "2026-12-18");
  assert.equal(checkedOutTo(blank(), "m-b", 14).loans[0].dueAt, "2026-12-29");
  assert.equal(checkedOutTo(blank(), "m-b", 99).loans[0].dueAt, "2026-12-22");
});

test("a piece that is out cannot go out twice", () => {
  const state = checkedOutTo(blank(), "m-b");
  const again = L.checkout(state, { itemId: "i-1", memberId: "m-c", days: 7 }, NOW);
  assert.equal(again.ok, false);
  assert.match(again.reason, /out already/);
  assert.equal(state.loans.length, 1);
});

test("nobody borrows their own piece", () => {
  const result = L.checkout(blank(), { itemId: "i-1", memberId: "m-a", days: 7 }, NOW);
  assert.equal(result.ok, false);
  assert.match(result.reason, /already yours/);
});

test("a loan can be renewed once, and the new date is a full period from the old one", () => {
  let state = checkedOutTo(blank(), "m-b", 7);
  const loanId = state.loans[0].id;

  const renewed = L.renew(state, loanId, NOW);
  assert.equal(renewed.ok, true, renewed.reason);
  assert.equal(renewed.state.loans[0].dueAt, "2026-12-29");
  assert.equal(renewed.state.loans[0].renewals, 1);

  const twice = L.renew(renewed.state, loanId, NOW);
  assert.equal(twice.ok, false);
  assert.match(twice.reason, /Renewed once/);
});

test("renewing late starts the new period today, not from the missed date", () => {
  const state = checkedOutTo(blank(), "m-b", 7);
  const late = new Date(2026, 11, 28, 9, 0, 0); // six days after the due date
  const renewed = L.renew(state, state.loans[0].id, late);
  assert.equal(renewed.state.loans[0].dueAt, "2027-01-04");
});

test("a renewal is refused while somebody is waiting", () => {
  let state = checkedOutTo(blank(), "m-b", 7);
  const held = L.placeHold(state, { itemId: "i-1", memberId: "m-c" }, NOW);
  assert.equal(held.ok, true, held.reason);
  const renewed = L.renew(held.state, held.state.loans[0].id, NOW);
  assert.equal(renewed.ok, false);
  assert.match(renewed.reason, /waiting/);
});

test("a hold cannot be placed on a piece that is on the shelf", () => {
  const result = L.placeHold(blank(), { itemId: "i-1", memberId: "m-c" }, NOW);
  assert.equal(result.ok, false);
  assert.match(result.reason, /on the shelf/);
});

test("the same person cannot join the queue twice", () => {
  const state = checkedOutTo(blank(), "m-b");
  const first = L.placeHold(state, { itemId: "i-1", memberId: "m-c" }, NOW);
  const second = L.placeHold(first.state, { itemId: "i-1", memberId: "m-c" }, NOW);
  assert.equal(second.ok, false);
  assert.equal(first.state.holds.length, 1);
});

test("a return puts the piece on the desk for the first in the queue, for two days", () => {
  let state = checkedOutTo(blank(), "m-b");
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-c" }, NOW).state;
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-d" }, NOW).state;

  const returned = L.returnItem(state, state.loans[0].id, NOW);
  assert.equal(returned.ok, true, returned.reason);
  const after = returned.state;

  assert.equal(L.itemStatus(after, "i-1", TODAY), "ready");
  const ready = L.readyHold(after, "i-1");
  assert.equal(ready.memberId, "m-c");
  assert.equal(ready.expiresAt, "2026-12-17");
  assert.equal(L.holdsFor(after, "i-1").length, 2);
});

test("nobody else can take a piece that is on the desk for someone", () => {
  let state = checkedOutTo(blank(), "m-b");
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-c" }, NOW).state;
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-d" }, NOW).state;
  state = L.returnItem(state, state.loans[0].id, NOW).state;

  const grab = L.checkout(state, { itemId: "i-1", memberId: "m-d", days: 7 }, NOW);
  assert.equal(grab.ok, false);
  assert.match(grab.reason, /on the desk for Carla/);

  const collect = L.checkout(state, { itemId: "i-1", memberId: "m-c", days: 7 }, NOW);
  assert.equal(collect.ok, true, collect.reason);
  assert.equal(collect.state.holds.length, 1, "only Dina is still waiting");
  assert.equal(collect.state.holds[0].memberId, "m-d");
});

test("a hold nobody collects passes to the next person in line", () => {
  let state = checkedOutTo(blank(), "m-b");
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-c" }, NOW).state;
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-d" }, NOW).state;
  state = L.returnItem(state, state.loans[0].id, NOW).state;

  const later = new Date(2026, 11, 18, 9, 0, 0); // Carla's two days are up
  const settled = L.settle(state, later);

  assert.equal(settled.holds.length, 1);
  assert.equal(settled.holds[0].memberId, "m-d");
  assert.equal(settled.holds[0].readyAt, "2026-12-18");
  assert.equal(settled.holds[0].expiresAt, "2026-12-20");
});

test("a late piece is late, and says how late", () => {
  const state = checkedOutTo(blank(), "m-b", 3);
  assert.equal(L.itemStatus(state, "i-1", "2026-12-20"), "late");
  assert.equal(L.describeDue(state.loans[0].dueAt, "2026-12-20"), "2 days late");
  assert.equal(L.describeDue("2026-12-20", "2026-12-20"), "due today");
  assert.equal(L.describeDue("2026-12-21", "2026-12-20"), "due tomorrow");
});

test("dropping a hold hands the desk to whoever is next", () => {
  let state = checkedOutTo(blank(), "m-b");
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-c" }, NOW).state;
  state = L.placeHold(state, { itemId: "i-1", memberId: "m-d" }, NOW).state;
  state = L.returnItem(state, state.loans[0].id, NOW).state;

  const readyId = L.readyHold(state, "i-1").id;
  const dropped = L.cancelHold(state, readyId, NOW);
  assert.equal(dropped.ok, true);
  assert.equal(L.readyHold(dropped.state, "i-1").memberId, "m-d");
});

test("adding a piece needs a name and an owner who exists", () => {
  assert.equal(L.addItem(blank(), { name: "   ", ownerId: "m-a" }, NOW).ok, false);
  assert.equal(L.addItem(blank(), { name: "Scarf", ownerId: "nobody" }, NOW).ok, false);
  const added = L.addItem(blank(), { name: "Scarf", category: "accessory", size: "", ownerId: "m-a" }, NOW);
  assert.equal(added.ok, true);
  const item = added.state.items[2];
  assert.equal(item.name, "Scarf");
  assert.equal(item.size, "One size");
  assert.equal(L.itemStatus(added.state, item.id, TODAY), "available");
});

test("the same friend cannot be added twice", () => {
  const state = L.addMember(blank(), { name: "Aya" }, NOW);
  assert.equal(state.ok, false);
  const added = L.addMember(blank(), { name: "Omar" }, NOW);
  assert.equal(added.ok, true);
  assert.equal(added.state.members.length, 5);
});

test("the counts on the front of the page add up", () => {
  const state = checkedOutTo(blank(), "m-b", 7); // one out, one still on the shelf
  const counts = L.stats(state, NOW);
  assert.equal(counts.total, 2);
  assert.equal(counts.out, 1);
  assert.equal(counts.shelf, 1);
  assert.equal(counts.late, 0);
  assert.equal(counts.holds, 0);
  assert.equal(counts.people, 4);
});

test("the seeded closet is already in use and its dates follow today", () => {
  const state = S.seed(NOW);
  assert.equal(state.items.length, 8);
  assert.equal(state.loans.length, 4);
  assert.equal(state.holds.length, 2);
  assert.equal(L.itemStatus(state, "i-jeans", TODAY), "late");
  assert.equal(L.itemStatus(state, "i-sneakers", TODAY), "out");

  const tomorrow = new Date(2026, 11, 16, 8, 0, 0);
  const later = S.seed(tomorrow);
  assert.equal(later.loans[0].dueAt, L.addDays("2026-12-16", 3));
});

test("the closet survives a reload", () => {
  const storage = S.memoryStorage();
  const first = S.load(storage, NOW);
  assert.equal(first.items.length, 8);

  const moved = L.checkout(first, { itemId: "i-trench", memberId: "m-muhammed", days: 3 }, NOW);
  assert.equal(moved.ok, true, moved.reason);
  S.save(storage, moved.state);

  const second = S.load(storage, NOW);
  assert.equal(L.itemStatus(second, "i-trench", TODAY), "out");
  assert.equal(L.activeLoan(second, "i-trench").memberId, "m-muhammed");
});

test("an exported closet imports back unchanged", () => {
  const state = S.seed(NOW);
  const text = S.toJSON(state);
  const back = S.fromJSON(text, NOW);
  assert.equal(back.ok, true, back.reason);
  assert.equal(back.state.items.length, state.items.length);
  assert.equal(back.state.loans.length, state.loans.length);
});

test("a file that is not a closet is refused instead of wiping the shelf", () => {
  assert.equal(S.fromJSON("hello", NOW).ok, false);
  assert.equal(S.fromJSON('{"version":1}', NOW).ok, false);
  assert.equal(S.fromJSON('{"version":9,"items":[],"members":[],"loans":[],"holds":[]}', NOW).ok, false);
});

test("an unreadable save is kept, not silently thrown away", () => {
  const storage = S.memoryStorage();
  storage.setItem(S.KEY, "{ broken");
  const state = S.load(storage, NOW);
  assert.equal(state.items.length, 8);
  assert.equal(storage.getItem(S.KEY + ".unreadable"), "{ broken");
});
