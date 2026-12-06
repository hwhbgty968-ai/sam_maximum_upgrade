/* Ezer Offline Quick Facts: everyday practical facts (live time zones & countdowns, tech, cooking, driving, school, health basics). */
(function (G) {
  "use strict";
  var F = G.EzerFacts; if (!F) return;
  var A = F.ans;
  function clean(low) { return low.replace(/[?!.,"]/g, " ").replace(/\s+/g, " ").trim(); }
  function table(lines) { var t = {}; lines.forEach(function (l) { var i = l.indexOf("|"); l.slice(0, i).split(",").forEach(function (k) { t[k.trim()] = l.slice(i + 1); }); }); return t; }
  var MN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

  // ---------------- Live time zones ----------------
  var TZ = { london: "Europe/London", uk: "Europe/London", britain: "Europe/London", england: "Europe/London", edinburgh: "Europe/London", dublin: "Europe/Dublin", paris: "Europe/Paris", france: "Europe/Paris", berlin: "Europe/Berlin", germany: "Europe/Berlin", madrid: "Europe/Madrid", spain: "Europe/Madrid", rome: "Europe/Rome", italy: "Europe/Rome", amsterdam: "Europe/Amsterdam", athens: "Europe/Athens", moscow: "Europe/Moscow", istanbul: "Europe/Istanbul", "new york": "America/New_York", nyc: "America/New_York", "los angeles": "America/Los_Angeles", la: "America/Los_Angeles", "san francisco": "America/Los_Angeles", chicago: "America/Chicago", denver: "America/Denver", toronto: "America/Toronto", vancouver: "America/Vancouver", "mexico city": "America/Mexico_City", "sao paulo": "America/Sao_Paulo", "são paulo": "America/Sao_Paulo", "rio": "America/Sao_Paulo", "buenos aires": "America/Argentina/Buenos_Aires", usa: "America/New_York", dubai: "Asia/Dubai", uae: "Asia/Dubai", delhi: "Asia/Kolkata", mumbai: "Asia/Kolkata", india: "Asia/Kolkata", karachi: "Asia/Karachi", dhaka: "Asia/Dhaka", bangkok: "Asia/Bangkok", singapore: "Asia/Singapore", "hong kong": "Asia/Hong_Kong", beijing: "Asia/Shanghai", shanghai: "Asia/Shanghai", china: "Asia/Shanghai", tokyo: "Asia/Tokyo", japan: "Asia/Tokyo", seoul: "Asia/Seoul", sydney: "Australia/Sydney", melbourne: "Australia/Melbourne", perth: "Australia/Perth", australia: "Australia/Sydney", auckland: "Pacific/Auckland", "new zealand": "Pacific/Auckland", honolulu: "Pacific/Honolulu", cairo: "Africa/Cairo", lagos: "Africa/Lagos", nairobi: "Africa/Nairobi", johannesburg: "Africa/Johannesburg", "cape town": "Africa/Johannesburg" };
  function nameOf(k) { return k.replace(/\b\w/g, function (c) { return c.toUpperCase(); }).replace(/^Nyc$/, "New York").replace(/^La$/, "Los Angeles").replace(/^Uk$/, "the UK").replace(/^Usa$/, "New York (US Eastern)").replace(/^Uae$/, "the UAE"); }
  function timeZones(t) {
    var m = t.match(/^(?:what )?time is it in ([a-z ]+?)(?: right now| now| at the moment)?$/) || t.match(/^(?:what is |what's )?(?:the )?(?:current |local )?time in ([a-z ]+?)(?: right now| now)?$/);
    if (m) {
      var k = m[1].trim(); if (!TZ[k]) return null;
      try {
        var now = new Date(), s = now.toLocaleTimeString("en-GB", { timeZone: TZ[k], hour: "2-digit", minute: "2-digit" }), d = now.toLocaleDateString("en-GB", { timeZone: TZ[k], weekday: "long", day: "numeric", month: "long" });
        var off = new Intl.DateTimeFormat("en-GB", { timeZone: TZ[k], timeZoneName: "shortOffset" }).formatToParts(now).filter(function (p) { return p.type === "timeZoneName"; })[0];
        return A("It's **" + s + "** (" + d + ") in " + nameOf(k) + (off ? " (" + off.value + ")" : "") + ". This uses your device clock, so it is only as accurate as your device's date and time.");
      } catch (e) { return null; }
    }
    m = t.match(/^(?:what is |what's )?(?:the )?time difference between ([a-z ]+?) and ([a-z ]+)$/);
    if (m && TZ[m[1].trim()] && TZ[m[2].trim()]) {
      try {
        var now2 = new Date(), a = new Date(now2.toLocaleString("en-US", { timeZone: TZ[m[1].trim()] })), b = new Date(now2.toLocaleString("en-US", { timeZone: TZ[m[2].trim()] })), h = Math.round((b - a) / 36e5 * 2) / 2;
        return A(nameOf(m[2].trim()) + " is " + (h === 0 ? "the **same time** as " : "**" + Math.abs(h) + " hour" + (Math.abs(h) === 1 ? "" : "s") + (h > 0 ? " ahead of** " : " behind** ")) + nameOf(m[1].trim()) + " right now (daylight saving changes this through the year).");
      } catch (e) { return null; }
    }
    if (/^(?:what is |what's )?(?:the )?difference between gmt and utc$/.test(t)) return A("GMT is a time zone (the UK in winter); UTC is the precise global time standard. They are the same time in practice. The UK uses BST (UTC+1) in summer.");
    if (/^when do the clocks (?:go|change)(?: in the uk)?$/.test(t) || /^when is (?:bst|daylight saving)(?: start| end)?s?$/.test(t)) return A("UK clocks go **forward 1 hour on the last Sunday of March** (GMT→BST) and **back on the last Sunday of October**. US daylight saving runs from the second Sunday of March to the first Sunday of November.");
    return null;
  }

  // ---------------- Countdowns & date maths (uses the device date) ----------------
  function nextDate(mo, d) { var now = new Date(), y = now.getFullYear(), t = new Date(y, mo, d); var today = new Date(y, now.getMonth(), now.getDate()); if (t < today) t = new Date(y + 1, mo, d); return t; }
  function daysBetween(a, b) { return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5); }
  var HOL = { christmas: [11, 25], "christmas day": [11, 25], "new year": [0, 1], "new years": [0, 1], "new year's day": [0, 1], "new year's eve": [11, 31], halloween: [9, 31], "bonfire night": [10, 5], "valentine's day": [1, 14], "valentines day": [1, 14], "boxing day": [11, 26] };
  function countdown(t) {
    var m = t.match(/^how many (?:days|sleeps) (?:until|till|to|before) ([a-z' ]+?)$/) || t.match(/^(?:days|sleeps) (?:until|till|to) ([a-z' ]+?)$/);
    var today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (m && HOL[m[1].trim()]) { var h = HOL[m[1].trim()], d = nextDate(h[0], h[1]), n = daysBetween(today, d); return A(n === 0 ? "That's **today**!" : "There " + (n === 1 ? "is **1 day**" : "are **" + n + " days**") + " until " + m[1].trim() + " (" + d.getDate() + " " + MN[d.getMonth()].replace(/^./, function (c) { return c.toUpperCase(); }) + " " + d.getFullYear() + "), going by your device date."); }
    if (m && /^easter$/.test(m[1].trim())) {
      var y = today.getFullYear(), e = easter(y); if (e < today) e = easter(y + 1); var ne = daysBetween(today, e);
      return A("Easter Sunday is **" + e.getUTCDate() + " " + MN[e.getUTCMonth()].replace(/^./, function (c) { return c.toUpperCase(); }) + " " + e.getUTCFullYear() + "**, which is " + ne + " day" + (ne === 1 ? "" : "s") + " away.");
    }
    m = t.match(/^how many days (?:until|till|to) (\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)(?: (\d{4}))?$/);
    if (m && MN.indexOf(m[2]) >= 0) { var mo = MN.indexOf(m[2]), dd = +m[1], d2 = m[3] ? new Date(+m[3], mo, dd) : nextDate(mo, dd), n2 = daysBetween(today, d2); return A(n2 < 0 ? "That date was **" + (-n2) + " days ago**." : "There " + (n2 === 1 ? "is **1 day**" : "are **" + n2 + " days**") + " until " + dd + " " + m[2].replace(/^./, function (c) { return c.toUpperCase(); }) + " " + d2.getFullYear() + "."); }
    m = t.match(/^how many days (?:since|ago was) (\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+) (\d{4})$/);
    if (m && MN.indexOf(m[2]) >= 0) { var n3 = daysBetween(new Date(+m[3], MN.indexOf(m[2]), +m[1]), today); return A("**" + n3.toLocaleString("en-GB") + " days** since " + m[1] + " " + m[2].replace(/^./, function (c) { return c.toUpperCase(); }) + " " + m[3] + " (about " + (Math.round(n3 / 365.25 * 10) / 10) + " years)."); }
    m = t.match(/^how many days (?:are )?(?:there )?between (\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+) (\d{4}) and (\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+) (\d{4})$/);
    if (m && MN.indexOf(m[2]) >= 0 && MN.indexOf(m[5]) >= 0) { var n4 = daysBetween(new Date(+m[3], MN.indexOf(m[2]), +m[1]), new Date(+m[6], MN.indexOf(m[5]), +m[4])); return A("**" + Math.abs(n4).toLocaleString("en-GB") + " days** between those dates."); }
    m = t.match(/^how old (?:is|am i if i was|would) (?:someone |a person |someone who was |a person who was |i )?born (?:in )?(\d{4})$/) || t.match(/^how old is someone born in (\d{4})$/);
    if (m) { var yb = +m[1], yr = today.getFullYear(); if (yb <= yr) return A("Someone born in " + yb + " is **" + (yr - yb - 1) + " or " + (yr - yb) + "** years old in " + yr + ", depending on whether their birthday has passed this year."); }
    return null;
  }
  function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * mm + 114) / 31), da = ((h + l - 7 * mm + 114) % 31) + 1; return new Date(Date.UTC(y, mo - 1, da)); }

  // ---------------- Tables ----------------
  var TECH = table([
"copy shortcut,how to copy,shortcut to copy,keyboard shortcut for copy|Copy: **Ctrl + C** (Windows/Linux) or **Cmd + C** (Mac). Paste: Ctrl/Cmd + V. Cut: Ctrl/Cmd + X.",
"paste shortcut,how to paste,keyboard shortcut for paste|Paste: **Ctrl + V** (Windows/Linux) or **Cmd + V** (Mac). Paste without formatting: Ctrl/Cmd + Shift + V.",
"undo shortcut,how to undo,keyboard shortcut for undo|Undo: **Ctrl + Z** (Windows) or **Cmd + Z** (Mac). Redo: Ctrl + Y or Cmd + Shift + Z.",
"select all shortcut,how to select all|Select all: **Ctrl + A** (Windows) or **Cmd + A** (Mac).",
"save shortcut,how to save|Save: **Ctrl + S** (Windows) or **Cmd + S** (Mac).",
"find shortcut,how to search a page,keyboard shortcut for find|Find on a page: **Ctrl + F** (Windows) or **Cmd + F** (Mac).",
"screenshot shortcut,how to take a screenshot,how do i screenshot,take a screenshot,screenshot|Screenshot: **Mac** – Cmd + Shift + 3 (whole screen) or Cmd + Shift + 4 (selection). **Windows** – Windows key + Shift + S (snipping), or PrtScn. **iPhone** – side button + volume up. **Android** – power + volume down.",
"task manager shortcut,how to open task manager|Task Manager: **Ctrl + Shift + Esc** (Windows). On Mac use Cmd + Option + Esc (Force Quit).",
"lock screen shortcut,how to lock computer|Lock your screen: **Windows key + L** (Windows) or **Ctrl + Cmd + Q** (Mac).",
"how to force quit on mac,force quit mac|Force quit on Mac: **Cmd + Option + Esc**, pick the app, then Force Quit.",
"emoji shortcut,how to type emoji|Emoji picker: **Windows key + .** (Windows) or **Ctrl + Cmd + Space** (Mac).",
"refresh shortcut,how to refresh a page,hard refresh|Refresh: **F5** or Ctrl/Cmd + R. Hard refresh (ignore the cache): Ctrl + Shift + R or Cmd + Shift + R.",
"new tab shortcut,how to open a new tab|New browser tab: **Ctrl + T** (Windows) or **Cmd + T** (Mac). Reopen a closed tab: Ctrl/Cmd + Shift + T.",
"how to restart a computer,restart computer|Restart: Start menu → Power → Restart (Windows), or Apple menu → Restart (Mac).",
"pdf|PDF (Portable Document Format) is a fixed-layout document file that looks the same on any device.",
"docx,.docx|A .docx file is a Microsoft Word document.",
"xlsx,.xlsx|An .xlsx file is a Microsoft Excel spreadsheet. A .csv is a plain-text table (comma-separated values).",
"pptx,.pptx|A .pptx file is a Microsoft PowerPoint presentation.",
"jpg,jpeg,.jpg,png,.png,gif,.gif|JPG: compressed photos. PNG: lossless images with transparency. GIF: short looping animations with limited colours.",
"mp3,.mp3,mp4,.mp4|MP3 is a compressed audio format. MP4 is a common video container format.",
"zip,.zip|A .zip file bundles and compresses files into one archive.",
"how many megabytes in a gigabyte,mb in a gb|1 gigabyte = **1,000 megabytes** (1,024 MiB in binary terms).",
"what is a good password,strong password,how to make a strong password|A strong password is long (12+ characters or a few random words), unique for every account and stored in a password manager. Turn on two-factor authentication where possible.",
"two factor authentication,2fa|Two-factor authentication (2FA) needs a second proof of identity, such as a code from an app or a security key, on top of your password."
  ]);
  var COOK = table([
"how long to boil an egg,boil an egg,boiling an egg|Eggs in boiling water: **soft-boiled ~4–6 min**, **medium ~7 min**, **hard-boiled ~9–12 min**. Cool in cold water afterwards.",
"how long to cook rice,cook rice,rice water ratio|White rice: about **1 part rice to 2 parts water** (check the packet); bring to the boil, cover and simmer on low for ~10–12 minutes, then rest for 5. Basmati: rinse first; ~1:1.5.",
"how long to cook pasta,cook pasta|Dried pasta usually takes **8–12 minutes** in plenty of salted boiling water; check the packet and taste a piece.",
"safe chicken temperature,chicken cooked temperature,what temperature should chicken be cooked to|Chicken is safe when the thickest part reaches **75 °C (165 °F)** and the juices run clear with no pink meat.",
"safe pork temperature|Pork should reach at least **63 °C (145 °F)** with a rest, or 70 °C for 2 minutes (UK guidance: no pink meat, juices clear).",
"fridge temperature,what temperature should a fridge be|A fridge should be **0–5 °C** (ideally about 3–4 °C); a freezer **−18 °C** or colder.",
"how long to cook a roast chicken,roast chicken time|Roast chicken: about **20 minutes per 500 g plus 20 minutes** at 180 °C (fan 160 °C / gas 4), until 75 °C in the thickest part.",
"how long to cook a turkey,turkey time|A turkey typically needs about **20 minutes per 450 g plus 70 minutes**, at 180 °C (fan 160 °C / gas 4); check it reaches 75 °C. Follow the packaging.",
"oven temperature for roast potatoes,roast potatoes|Roast potatoes: parboil, then roast at **200 °C (fan 180 °C / gas 6)** for about 45–60 minutes, turning once.",
"how many tablespoons in a cup,tablespoons in a cup|There are **16 tablespoons in a US cup** (and 3 teaspoons in a tablespoon).",
"how many teaspoons in a tablespoon,teaspoons in a tablespoon|**3 teaspoons = 1 tablespoon**.",
"180c in fahrenheit,180 celsius in fahrenheit|180 °C = **356 °F** (often written 350 °F) = gas mark 4."
  ]);
  var DRIVE = table([
"stopping distances,stopping distance,uk stopping distances|UK Highway Code overall stopping distances: **20 mph 12 m, 30 mph 23 m, 40 mph 36 m, 50 mph 53 m, 60 mph 73 m, 70 mph 96 m** (thinking + braking, dry road).",
"uk speed limits,speed limits uk,speed limit in the uk|UK national speed limits for cars: **30 mph** in built-up areas (unless signed), **60 mph** on single carriageways, **70 mph** on dual carriageways and motorways.",
"how many points to get banned,penalty points ban|In the UK, **12 penalty points within 3 years** usually means a driving ban (6 in the first 2 years after passing your test means the licence is revoked).",
"tyre tread depth,legal tyre tread|The UK legal minimum tyre tread depth is **1.6 mm** across the central three-quarters of the tyre.",
"mot,how often is an mot needed|A UK car needs its first **MOT** when 3 years old, then every 12 months.",
"learner driver age,when can you start driving lessons uk|You can apply for a UK provisional licence from **15 years and 9 months** and drive a car from **17**.",
"pelican crossing,zebra crossing|At a zebra crossing, give way to anyone who has stepped onto it. At a pelican/puffin crossing, wait for the green man."
  ]);
  var SCHOOL = table([
"key stages,uk key stages|England key stages: KS1 ages 5–7 (Years 1–2), KS2 7–11 (Years 3–6), KS3 11–14 (Years 7–9), KS4 14–16 (Years 10–11, GCSEs), KS5 16–18 (Years 12–13, A-levels/T-levels).",
"gcse grades,gcse grading,how are gcses graded|England GCSEs are graded **9 to 1** (9 is highest). Grade 4 is a 'standard pass', grade 5 a 'strong pass'. A* ≈ 8/9, A ≈ 7, B ≈ 5/6, C ≈ 4.",
"a level grades,a-level grades|A-levels are graded **A* to E** (A* highest). UCAS points: A* = 56, A = 48, B = 40, C = 32, D = 24, E = 16.",
"school leaving age uk,when can you leave school uk|In England you must stay in education or training until **18** (you can leave school after Year 11, at 16, but must continue part-time study, an apprenticeship or training).",
"degree classifications,uk degree classes|UK degree classes: **First (70%+), 2:1 (60–69%), 2:2 (50–59%), Third (40–49%)**.",
"how many terms in a school year,school terms uk|The English school year has **three terms**: autumn (Sept–Dec), spring (Jan–Easter) and summer (April–July), with half-term breaks.",
"umbrella term,what is ucas|UCAS is the UK's university and college admissions service for applying to higher education."
  ]);
  var HEALTH = table([
"cpr,how to do cpr,do cpr,perform cpr|General first-aid information (not a substitute for training): call **999**, push hard and fast in the centre of the chest at about **100–120 compressions per minute**, about 5–6 cm deep. If trained, give 2 rescue breaths after every 30 compressions. Use a defibrillator (AED) if available.",
"how to treat a burn,burn first aid,treat a burn|Burns: cool the burn under cool running water for **at least 20 minutes**, remove jewellery before swelling, cover loosely with cling film or a clean non-fluffy dressing, and seek medical help for large, deep or facial burns. Do not use ice, butter or creams.",
"how to stop a nosebleed,nosebleed,stop a nosebleed|Nosebleed: sit up, lean forward, pinch the soft part of the nose firmly for **10–15 minutes** and breathe through your mouth. Seek help if it lasts over 30 minutes or follows a head injury.",
"choking first aid,how to help someone choking,choking adult|For a choking adult who can't cough or speak: give up to **5 back blows** between the shoulder blades, then up to **5 abdominal thrusts**, alternating; call 999 if it doesn't clear. (General information, take a first-aid course.)",
"normal blood pressure,blood pressure|A typical healthy adult blood pressure is around **120/80 mmHg**; consistently 140/90 or above is considered high. Ask a doctor or pharmacist to check yours.",
"how many hours of sleep do i need,how much sleep do adults need,hours of sleep|Most adults need about **7–9 hours** of sleep a night; teenagers about 8–10; school-age children 9–12.",
"how much water should i drink,water per day|The NHS suggests about **6–8 glasses (roughly 1.5–2 litres)** of fluid a day, more in hot weather or when exercising.",
"bmi,how to calculate bmi|BMI = weight (kg) ÷ height (m)². For adults, 18.5–24.9 is the healthy range (NHS), 25–29.9 overweight, 30+ obesity. It is a rough guide that doesn't suit everyone.",
"how much exercise do adults need,recommended exercise|UK guidance for adults: at least **150 minutes of moderate activity a week** (or 75 minutes vigorous), plus strength exercises on 2 days.",
"resting heart rate,normal heart rate|A normal adult resting heart rate is about **60–100 beats per minute** (fitter people are often lower).",
"nhs emergency numbers,nhs 111,what is 111|**999** is for life-threatening emergencies. **111** is the NHS non-emergency line for urgent medical advice in the UK."
  ]);
  var FIN = table([
"inflation|Inflation is the general rise in prices over time, which reduces what money can buy. In the UK it's measured by the CPI.",
"interest rate|An interest rate is the cost of borrowing or the reward for saving, expressed as a percentage per year.",
"apr|APR (annual percentage rate) is the yearly cost of borrowing including fees, shown as a percentage, so you can compare loans.",
"compound interest explained|Compound interest means you earn (or pay) interest on both the original amount and previously added interest, so it grows faster over time.",
"isa|An ISA (Individual Savings Account) is a UK savings or investment account where interest and gains are free of tax, within an annual allowance set by the government.",
"mortgage|A mortgage is a loan used to buy property, secured against that property and repaid over many years with interest.",
"credit score|A credit score is a rating of how reliably you manage borrowing, used by lenders. Paying bills on time and keeping balances low helps.",
"vat|VAT (value added tax) is a UK sales tax added to most goods and services.",
"gdp|GDP (gross domestic product) is the total value of goods and services a country produces in a year.",
"recession|A recession is a significant fall in economic activity; in the UK it's usually defined as two consecutive quarters of falling GDP.",
"stock market,shares|The stock market is where shares (small ownership stakes in companies) are bought and sold. Prices rise and fall, so investments can lose value.",
"pension|A pension is money saved for retirement. In the UK there's the State Pension plus workplace and personal pensions.",
"budget|A budget is a plan comparing your income with your spending so you can save and avoid debt. A popular guide is 50% needs, 30% wants, 20% savings."
  ]);
  function lookup(t) {
    var m = t.match(/^(?:what(?:'s| is| are)|whats|how do i|how to|how do you|how can i|tell me|define|explain|show me|give me)\s*(?:the |a |an )?(.*)$/), key = (m ? m[1] : t).replace(/^(?:the |a |an )/, "").trim();
    var tabs = [TECH, COOK, DRIVE, SCHOOL, HEALTH, FIN];
    for (var i = 0; i < tabs.length; i++) { if (tabs[i][key]) return A(tabs[i][key]); if (tabs[i][t]) return A(tabs[i][t]); }
    return null;
  }

  F.extend(function (q, low, pl) { var t = clean(low); return timeZones(t) || countdown(t) || lookup(t); });
})(typeof window !== "undefined" ? window : globalThis);
