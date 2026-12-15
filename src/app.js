/* Checked Out: the page.

   Reads the state, draws the shelf, and turns taps into the pure actions in
   logic.js. No framework: one render function, string templates, and one
   delegated click handler. */

(function () {
  "use strict";

  const L = window.ClosetLogic;
  const S = window.ClosetStore;

  const storage = S.defaultStorage();
  const clock = function () {
    return new Date();
  };

  let state = S.load(storage, clock());
  let filter = "all";
  let sheet = null;

  const $ = function (id) {
    return document.getElementById(id);
  };

  function esc(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function initials(name) {
    const parts = String(name).trim().split(/\s+/);
    const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : String(name).slice(0, 2);
    return letters.toUpperCase();
  }

  function avatar(member, small) {
    if (!member) return "";
    return (
      '<span class="avatar' + (small ? " sm" : "") + '" style="background:' + esc(member.color) + '">' +
      esc(initials(member.name)) +
      "</span>"
    );
  }

  /* ---------- saving ---------- */

  function commit(result) {
    if (!result.ok) {
      toast(result.reason);
      return false;
    }
    state = result.state;
    S.save(storage, state);
    render();
    return true;
  }

  let toastTimer = null;
  function toast(message) {
    const node = $("toast");
    node.textContent = message;
    node.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      node.hidden = true;
    }, 2600);
  }

  /* ---------- drawing ---------- */

  function render() {
    const counts = L.stats(state, clock());
    $("closet-line").textContent =
      state.closet + " · " + counts.total + " pieces · " + counts.people + " people";
    renderStats(counts);
    renderLate();
    renderChips(counts);
    renderGrid();
    renderPeople();
  }

  function renderStats(counts) {
    const cells = [
      { label: "On the shelf", value: counts.shelf, tone: "" },
      { label: "Out now", value: counts.out, tone: "" },
      { label: "Late", value: counts.late, tone: counts.late ? "is-late" : "" },
      { label: "Waiting", value: counts.holds, tone: "" }
    ];
    $("stats").innerHTML = cells
      .map(function (cell) {
        return (
          '<div class="stat ' + cell.tone + '"><b>' + cell.value + "</b><span>" + cell.label + "</span></div>"
        );
      })
      .join("");
  }

  /* The overdue slip: the one thing a library never stops showing you. */
  function renderLate() {
    const panel = $("late-panel");
    const loans = L.openLoans(state, clock()).filter(function (row) {
      return row.late;
    });
    if (!loans.length) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }
    panel.hidden = false;
    panel.innerHTML =
      '<h2><span class="dot"></span>Overdue</h2>' +
      loans
        .map(function (row) {
          return (
            '<div class="late-row">' +
            '<div class="late-what"><b>' + esc(row.item ? row.item.name : "A piece") + "</b>" +
            "<span>" + esc(row.borrower) + " · " + esc(row.due) + " · was due " + L.formatDate(row.loan.dueAt) + "</span></div>" +
            '<button class="btn stamp" data-act="return" data-id="' + row.loan.id + '">Return</button>' +
            "</div>"
          );
        })
        .join("");
  }

  function renderChips(counts) {
    const chips = [
      { id: "all", label: "Everything", count: counts.total },
      { id: "shelf", label: "On the shelf", count: counts.shelf + counts.ready },
      { id: "out", label: "Out", count: counts.out },
      { id: "late", label: "Late", count: counts.late },
      { id: "waiting", label: "Waiting", count: counts.holds }
    ];
    $("chips").innerHTML = chips
      .map(function (chip) {
        return (
          '<button class="chip' + (filter === chip.id ? " is-on" : "") + '" data-act="filter" data-id="' +
          chip.id + '" role="tab" aria-selected="' + (filter === chip.id) + '">' +
          chip.label + ' <b>' + chip.count + "</b></button>"
        );
      })
      .join("");
  }

  function visibleItems() {
    const today = L.todayISO(clock());
    return state.items.filter(function (item) {
      const status = L.itemStatus(state, item.id, today);
      const waiting = L.holdsFor(state, item.id).length > 0;
      if (filter === "shelf") return status === "available" || status === "ready";
      if (filter === "out") return status === "out" || status === "late";
      if (filter === "late") return status === "late";
      if (filter === "waiting") return waiting;
      return true;
    });
  }

  function renderGrid() {
    const items = visibleItems();
    const grid = $("grid");
    if (!items.length) {
      grid.innerHTML = '<p class="empty">Nothing here. Add a piece to the closet, or pick another filter.</p>';
      return;
    }
    grid.innerHTML = items.map(card).join("");
  }

  const PILLS = {
    available: ["On the shelf", "pill-shelf"],
    out: ["Out", "pill-out"],
    late: ["Late", "pill-late"],
    ready: ["On the desk", "pill-held"]
  };

  function card(item) {
    const view = L.itemView(state, item, clock());
    const cat = L.categoryOf(item.category);
    const owner = L.findMember(state, item.ownerId);
    const pill = PILLS[view.status];
    let line = "";
    let actions = "";
    let queueLine = "";

    if (view.status === "available") {
      line = "Yours to borrow. On the shelf since " + L.formatDate(item.addedAt) + ".";
      actions = '<button class="btn primary" data-act="checkout" data-id="' + item.id + '">Check out</button>';
    } else if (view.status === "ready") {
      line = "Returned and waiting on the desk for " + esc(view.holdFor) + " until " + esc(view.holdUntil) + ".";
      actions =
        '<button class="btn primary" data-act="give" data-id="' + item.id + '">Hand to ' + esc(view.holdFor) + "</button>" +
        '<button class="btn ghost" data-act="cancel-hold" data-id="' + view.hold.id + '">Drop the hold</button>';
    } else {
      line = "With " + esc(view.borrower) + " · " + esc(view.due) + " (" + esc(view.dueDate) + ")";
      actions = '<button class="btn primary" data-act="return" data-id="' + view.loan.id + '">Return</button>';
      if (view.canRenew) {
        actions += '<button class="btn ghost" data-act="renew" data-id="' + view.loan.id + '">Renew</button>';
      }
      actions += '<button class="btn ghost" data-act="hold" data-id="' + item.id + '">Hold</button>';
    }

    if (view.queue.length) {
      queueLine =
        '<p class="queue"><span>Queue</span> ' +
        view.queue
          .map(function (entry, index) {
            return (index + 1) + ". " + esc(entry.name) + (entry.ready ? " (ready)" : "");
          })
          .join(" &middot; ") +
        "</p>";
    }

    return (
      '<article class="card is-' + view.status + '" data-item="' + esc(item.id) + '">' +
      '<div class="card-top">' +
      '<div class="thumb">' + cat.emoji + "</div>" +
      '<div class="card-head">' +
      "<h3>" + esc(item.name) + "</h3>" +
      '<p class="meta">' + esc(cat.label) + " · " + esc(item.size) + " · " + esc(owner ? owner.name : "?") + "'s</p>" +
      "</div>" +
      '<span class="pill ' + pill[1] + '">' + pill[0] + "</span>" +
      "</div>" +
      '<p class="state-line">' + line + "</p>" +
      queueLine +
      '<div class="actions">' + actions + "</div>" +
      "</article>"
    );
  }

  function renderPeople() {
    $("people").innerHTML = state.members
      .map(function (member) {
        const out = state.loans.filter(function (loan) {
          return loan.memberId === member.id && !loan.returnedAt;
        }).length;
        const waiting = state.holds.filter(function (hold) {
          return hold.memberId === member.id;
        }).length;
        const owns = state.items.filter(function (item) {
          return item.ownerId === member.id;
        }).length;
        const bits = [owns + (owns === 1 ? " piece" : " pieces") + " in the closet"];
        if (out) bits.push(out + " borrowed");
        if (waiting) bits.push(waiting + " waiting");
        return (
          '<div class="person">' + avatar(member, false) +
          '<div class="person-who"><b>' + esc(member.name) + "</b><span>" + bits.join(" · ") + "</span></div>" +
          "</div>"
        );
      })
      .join("");
  }

  /* ---------- the desk (sheets) ---------- */

  function openSheet(next) {
    sheet = next;
    renderSheet();
    $("sheet").hidden = false;
  }

  function closeSheet() {
    sheet = null;
    $("sheet").hidden = true;
    $("sheet-card").innerHTML = "";
  }

  function renderSheet() {
    if (!sheet) return;
    const card = $("sheet-card");
    if (sheet.kind === "checkout") card.innerHTML = sheetCheckout();
    else if (sheet.kind === "hold") card.innerHTML = sheetHold();
    else if (sheet.kind === "add-item") card.innerHTML = sheetAddItem();
    else if (sheet.kind === "add-member") card.innerHTML = sheetAddMember();
    else if (sheet.kind === "import") card.innerHTML = sheetImport();

    const file = $("import-file");
    if (file) {
      file.addEventListener("change", function () {
        const chosen = file.files && file.files[0];
        if (!chosen) return;
        const reader = new FileReader();
        reader.onload = function () {
          $("import-text").value = String(reader.result);
        };
        reader.readAsText(chosen);
      });
    }
  }

  function sheetShell(title, sub, body) {
    return (
      '<div class="sheet-head"><h2 id="sheet-title">' + title + "</h2>" +
      '<button class="x" data-act="close-sheet" aria-label="Close">&times;</button></div>' +
      (sub ? '<p class="sheet-sub">' + sub + "</p>" : "") +
      body
    );
  }

  function sheetCheckout() {
    const item = L.findItem(state, sheet.itemId);
    if (!item) return sheetShell("Gone", "", '<p class="sheet-note">That piece is not in the closet any more.</p>');
    const view = L.itemView(state, item, clock());
    const cat = L.categoryOf(item.category);
    const owner = L.findMember(state, item.ownerId);

    /* A piece already on the desk for someone can only go to that person. */
    const candidates = view.hold
      ? state.members.filter(function (member) {
          return member.id === view.hold.memberId;
        })
      : state.members.filter(function (member) {
          return member.id !== item.ownerId;
        });

    let chosen = sheet.memberId;
    if (!chosen || !candidates.some(function (m) { return m.id === chosen; })) {
      chosen = candidates.length ? candidates[0].id : "";
    }
    /* Keep the sheet and the highlighted chip in step, so the default is a
       real choice and not just a button that looks pressed. */
    sheet.memberId = chosen;
    const days = sheet.days || L.DEFAULT_LOAN_DAYS;

    if (!candidates.length) {
      return sheetShell(
        "Check out",
        esc(item.name),
        '<p class="sheet-note">Everyone in the closet already owns this one. Add a friend first.</p>'
      );
    }

    const body =
      '<p class="label">Who is borrowing it?</p><div class="pick">' +
      candidates
        .map(function (member) {
          return (
            '<button class="pick-btn' + (member.id === chosen ? " is-on" : "") +
            '" data-act="pick-member" data-id="' + member.id + '">' + esc(member.name) + "</button>"
          );
        })
        .join("") +
      "</div>" +
      '<p class="label">For how long?</p><div class="pick">' +
      L.LOAN_DAYS.map(function (value) {
        return (
          '<button class="pick-btn' + (value === days ? " is-on" : "") +
          '" data-act="pick-days" data-id="' + value + '">' + value + " days</button>"
        );
      }).join("") +
      "</div>" +
      (view.hold ? '<p class="sheet-note">On the desk for ' + esc(view.holdFor) + " until " + esc(view.holdUntil) + ".</p>" : "") +
      '<button class="btn primary wide" data-act="do-checkout" data-id="' + item.id + '">Stamp the card</button>';

    return sheetShell(
      "Check out",
      esc(item.name) + " · " + esc(cat.label) + " · " + esc(item.size) + " · " + esc(owner ? owner.name : "?") + "'s",
      body
    );
  }

  function sheetHold() {
    const item = L.findItem(state, sheet.itemId);
    if (!item) return sheetShell("Gone", "", "");
    const view = L.itemView(state, item, clock());
    const loan = view.loan;
    const candidates = state.members.filter(function (member) {
      if (member.id === item.ownerId) return false;
      if (loan && member.id === loan.memberId) return false;
      return !view.queue.some(function (entry) {
        return entry.memberId === member.id;
      });
    });
    let chosen = sheet.memberId;
    if (!chosen || !candidates.some(function (m) { return m.id === chosen; })) {
      chosen = candidates.length ? candidates[0].id : "";
    }
    sheet.memberId = chosen;
    if (!candidates.length) {
      return sheetShell(
        "Join the queue",
        esc(item.name),
        '<p class="sheet-note">Everyone is already in this queue. Add a friend to the closet first.</p>'
      );
    }
    const body =
      '<p class="sheet-note">' + esc(view.borrower) + " has it until " + esc(view.dueDate) + " (" + esc(view.due) +
      "). Whoever is first in line gets it when it comes back, for " + L.PICKUP_DAYS + " days to collect.</p>" +
      '<p class="label">Who is waiting for it?</p><div class="pick">' +
      candidates
        .map(function (member) {
          return (
            '<button class="pick-btn' + (member.id === chosen ? " is-on" : "") +
            '" data-act="pick-member" data-id="' + member.id + '">' + esc(member.name) + "</button>"
          );
        })
        .join("") +
      "</div>" +
      '<button class="btn primary wide" data-act="do-hold" data-id="' + item.id + '">Join the queue</button>';
    return sheetShell("Join the queue", esc(item.name), body);
  }

  function sheetAddItem() {
    const body =
      '<label class="field"><span>What is it?</span>' +
      '<input id="f-name" maxlength="60" placeholder="Denim jacket" autocomplete="off" /></label>' +
      '<label class="field"><span>Kind</span><select id="f-cat">' +
      L.CATEGORIES.map(function (cat) {
        return '<option value="' + cat.id + '">' + cat.emoji + " " + cat.label + "</option>";
      }).join("") +
      "</select></label>" +
      '<label class="field"><span>Size</span>' +
      '<input id="f-size" maxlength="12" placeholder="M" autocomplete="off" /></label>' +
      '<label class="field"><span>Whose is it?</span><select id="f-owner">' +
      state.members
        .map(function (member) {
          return '<option value="' + member.id + '">' + esc(member.name) + "</option>";
        })
        .join("") +
      "</select></label>" +
      '<button class="btn primary wide" data-act="do-add-item">Add it to the closet</button>';
    return sheetShell("Add a piece", "Anything in the closet can be lent.", body);
  }

  function sheetAddMember() {
    const body =
      '<label class="field"><span>Name</span>' +
      '<input id="f-member" maxlength="24" placeholder="Salma" autocomplete="off" /></label>' +
      '<button class="btn primary wide" data-act="do-add-member">Add them</button>';
    return sheetShell("Add a friend", "They can borrow, hold and lend too.", body);
  }

  function sheetImport() {
    const body =
      '<p class="sheet-note">Importing replaces everything in this browser with the file. Export first if you are not sure.</p>' +
      '<label class="field"><span>Closet file</span><input id="import-file" type="file" accept="application/json,.json" /></label>' +
      '<label class="field"><span>Or paste it</span>' +
      '<textarea id="import-text" rows="5" placeholder=\'{"version":1, ...}\'></textarea></label>' +
      '<button class="btn primary wide" data-act="do-import">Import</button>';
    return sheetShell("Import a closet", "", body);
  }

  /* ---------- events ---------- */

  function exportCloset() {
    const text = S.toJSON(state);
    const blob = new Blob([text], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "checked-out-" + L.todayISO(clock()) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
    toast("Saved a copy of the closet.");
  }

  function onClick(event) {
    const node = event.target.closest ? event.target.closest("[data-act]") : null;
    if (!node) return;
    const act = node.getAttribute("data-act");
    const id = node.getAttribute("data-id") || "";
    const now = clock();

    if (act === "filter") {
      filter = id;
      render();
      return;
    }
    if (act === "checkout" || act === "give") {
      const item = L.findItem(state, id);
      const view = item ? L.itemView(state, item, now) : null;
      openSheet({
        kind: "checkout",
        itemId: id,
        memberId: view && view.hold ? view.hold.memberId : "",
        days: L.DEFAULT_LOAN_DAYS
      });
      return;
    }
    if (act === "hold") {
      openSheet({ kind: "hold", itemId: id, memberId: "" });
      return;
    }
    if (act === "return") {
      if (commit(L.returnItem(state, id, now))) toast("Back on the shelf.");
      return;
    }
    if (act === "renew") {
      if (commit(L.renew(state, id, now))) toast("Renewed.");
      return;
    }
    if (act === "cancel-hold") {
      if (commit(L.cancelHold(state, id, now))) toast("Hold dropped.");
      return;
    }
    if (act === "add-item") {
      openSheet({ kind: "add-item" });
      return;
    }
    if (act === "add-member") {
      openSheet({ kind: "add-member" });
      return;
    }
    if (act === "import") {
      openSheet({ kind: "import" });
      return;
    }
    if (act === "export") {
      exportCloset();
      return;
    }
    if (act === "reset") {
      const sure = window.confirm("Throw away this closet and load the demo one again?");
      if (!sure) return;
      state = S.reset(storage, now);
      render();
      toast("Demo closet loaded.");
      return;
    }
    if (act === "close-sheet") {
      closeSheet();
      return;
    }
    if (act === "pick-member") {
      sheet.memberId = id;
      renderSheet();
      return;
    }
    if (act === "pick-days") {
      sheet.days = Number(id);
      renderSheet();
      return;
    }
    if (act === "do-checkout") {
      const result = L.checkout(state, { itemId: sheet.itemId, memberId: sheet.memberId, days: sheet.days }, now);
      if (commit(result)) {
        const loan = result.state.loans[result.state.loans.length - 1];
        closeSheet();
        toast(L.nameOf(state, loan.memberId) + " has it until " + L.formatDate(loan.dueAt) + ".");
      }
      return;
    }
    if (act === "do-hold") {
      const result = L.placeHold(state, { itemId: sheet.itemId, memberId: sheet.memberId }, now);
      if (commit(result)) {
        closeSheet();
        toast("Added to the queue.");
      }
      return;
    }
    if (act === "do-add-item") {
      const result = L.addItem(
        state,
        {
          name: $("f-name").value,
          category: $("f-cat").value,
          size: $("f-size").value,
          ownerId: $("f-owner").value
        },
        now
      );
      if (commit(result)) {
        closeSheet();
        toast("Added to the closet.");
      }
      return;
    }
    if (act === "do-add-member") {
      const result = L.addMember(state, { name: $("f-member").value }, now);
      if (commit(result)) {
        closeSheet();
        toast("Added.");
      }
      return;
    }
    if (act === "do-import") {
      const text = $("import-text").value;
      const result = S.fromJSON(text, now);
      if (!result.ok) {
        toast(result.reason);
        return;
      }
      state = result.state;
      S.save(storage, state);
      render();
      closeSheet();
      toast("Closet imported.");
      return;
    }
  }

  document.addEventListener("click", onClick);
  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && sheet) closeSheet();
  });
  $("sheet").addEventListener("click", function (event) {
    if (event.target === $("sheet")) closeSheet();
  });

  render();
})();
