# 📚 Checked Out

**A shared closet between friends, run like a library: every piece has a card, a due date and a queue.**

Four people, one shelf. You check a jacket out the way you take a book home: it goes to one person, it comes back on a date, it can be renewed once, and if somebody else wants it they join the queue and get it when it lands on the desk.

One page. No framework, no build step, no backend, no login, no API key.

---

## ⚡ Quick Start

```bash
git clone https://github.com/muhammed-a-coder/CheckedOut.git
cd CheckedOut
python3 -m http.server 8080
```

Open **http://localhost:8080**. Double-clicking `index.html` also works.

```bash
npm test
```

Runs the closet rules with Node's own test runner. Node 18 or newer, nothing to install.

---

## 🧭 What It Does

1. **Opens on a closet already in use**: eight pieces, four friends, four of them out, one of those late, and a two-person queue on the sneakers, so the whole idea is on the first screen.
2. **Shows the shelf**: every piece with what it is, its size, whose it is, who has it, when it is due and how many people are waiting behind them.
3. **Checks a piece out** to a friend for 3, 7 or 14 days and stamps the due date on the card.
4. **Takes it back** when it is returned, and puts it straight on the desk for whoever is first in the queue, with two days to collect before it passes to the next person.
5. **Refuses what a library refuses**: a second borrower on the same jacket, a renewal while somebody is waiting, borrowing your own piece, a hold on something that is already on the shelf, the same person joining the queue twice.
6. **Renews once per loan**, a full period from the current due date if it has not passed yet, and from today if it has, so renewing late never wins back the days already lost.
7. **Keeps an overdue slip** at the top: what is late, who has it, how many days, and a one-tap return.
8. **Lets you add pieces and friends**, filter the shelf by what is out, late or being waited on.
9. **Exports the whole closet to a JSON file and imports it back**, so it survives a new phone, a new browser or a cleared cache.
10. **Works on a phone**, with everything stored in the browser and nothing sent anywhere.

---

## 🧵 Why a closet runs like a library

The reel's line was "a shared virtual closet run like a library", and the word doing the work is *library*. A library is not a wardrobe with a login: it is a shelf with a card in the back, a due date, and a queue for the thing everybody wants at once.

So this takes the reading that makes it a system rather than a photo album. One closet shared by a few friends. Every piece is a single copy. It goes out to one person at a time, comes back on a date, and the queue decides who gets it next. The interesting behaviour is not the clothes, it is the small social machinery: somebody is late, somebody is waiting, and the page makes both visible without anyone having to nag.

---

## 🛠️ Built With

- **Vanilla HTML, CSS and JavaScript** (it has to run on GitHub Pages and open by double-clicking a file, so a build step would only get in the way)
- **`localStorage`, one key** (no account, no server, no bill; a closet is a few kilobytes and does not need a database)
- **JSON export and import** (a browser is not a backup, and one file is how the closet moves to another phone)
- **`node --test` for the rules** (checkouts, renewals, queues and expiry are pure functions, so they can be tested without a browser or a dependency)
- **Due dates as `YYYY-MM-DD` strings, parsed at noon** (a due date is a day, not an instant, and no daylight-saving change should be able to roll it onto another date)

---

## 📝 Notes

- **One copy of each piece.** One jacket, one borrower. A library with three copies of the same jacket is a bigger app, and a shared closet rarely has them.
- **Two days to collect a hold**, then it passes to the next person in line. That number is `PICKUP_DAYS` in `src/logic.js`.
- **No fines and no scores.** The overdue slip is the whole punishment. It says who is late and for how long, and nothing else.
- **The demo closet is seeded on first load**, dated from today, so it always looks in use. *Reset demo* in the footer brings it back.
- **Holds are ordered by the day they were placed**, so two people who join on the same day keep the order they joined in.
- **Opening the file directly works**, but a browser that blocks storage on `file://` (Safari does) will run the closet and forget it on reload. Use the local server above if you want it to stick.
- **The browser is the only copy.** The closet on your phone and the one on your laptop are separate until you export one and import it into the other.
- **Nothing is encrypted.** Anyone using that browser profile can read the closet's JSON.
- **Adding a category** is one line in `CATEGORIES` in `src/logic.js`, with the emoji it should show on the card.
- **No analytics, no tracking, no network requests after the page loads.**

---

## 📄 License

MIT License with Attribution. Reuse is fine, but you must give visible credit to [muhammed-a-coder](https://github.com/muhammed-a-coder). See [LICENSE](LICENSE).

---

**Author:** [Muhammed Azzouz Ali](https://github.com/muhammed-a-coder)
