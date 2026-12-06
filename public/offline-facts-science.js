/* Ezer Offline Quick Facts: science, maths (computed exactly), computing and health basics. No AI, no guessing. */
(function (G) {
  "use strict";
  var F = G.EzerFacts; if (!F) return;
  var A = F.ans;
  function fmt(n) {
    if (!isFinite(n)) return String(n);
    var r = Math.round(n * 1e6) / 1e6; if (Math.abs(r) >= 1e15) return r.toExponential(4);
    var parts = String(r).split("."); parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ","); return parts.join(".");
  }
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = b; b = a % b; a = t; } return a; }
  function isPrime(n) { if (n < 2 || n !== Math.floor(n)) return false; if (n < 4) return true; if (n % 2 === 0) return false; for (var i = 3; i * i <= n; i += 2) if (n % i === 0) return false; return true; }
  function factors(n) { var f = []; for (var i = 1; i * i <= n; i++) if (n % i === 0) { f.push(i); if (i !== n / i) f.push(n / i); } return f.sort(function (a, b) { return a - b; }); }
  function primeFactors(n) { var o = [], d = 2; while (n > 1 && d * d <= n) { while (n % d === 0) { o.push(d); n /= d; } d++; } if (n > 1) o.push(n); return o; }
  function nums(s) { return (String(s).match(/-?\d+(?:\.\d+)?/g) || []).map(Number); }
  var WORDS_S = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"], TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  function words(n) {
    if (n < 20) return WORDS_S[n]; if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? "-" + WORDS_S[n % 10] : "");
    if (n < 1000) return WORDS_S[Math.floor(n / 100)] + " hundred" + (n % 100 ? " and " + words(n % 100) : "");
    var u = [[1e9, "billion"], [1e6, "million"], [1e3, "thousand"]];
    for (var i = 0; i < u.length; i++) if (n >= u[i][0]) { var h = Math.floor(n / u[i][0]), r = n % u[i][0]; return words(h) + " " + u[i][1] + (r ? (r < 100 ? " and " : " ") + words(r) : ""); }
  }
  var MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  function maths(q, low, pl) {
    var m, n, a, b;
    if ((m = pl.match(/^is (\d{1,12}) (?:a )?prime(?: number)?$/))) { n = +m[1]; if (n < 2) return A("**" + n + "** is not prime (primes start at 2)."); return isPrime(n) ? A("Yes, **" + n + " is prime**.") : A("No, **" + n + " is not prime**: " + n + " = " + primeFactors(n).join(" × ") + "."); }
    if ((m = pl.match(/^(?:list |what are |first )?(?:the )?prime numbers (?:up to|below|less than|under|between 1 and) (\d{1,4})$/))) { n = +m[1]; var ps = []; for (var i = 2; i <= n; i++) if (isPrime(i)) ps.push(i); return A("Prime numbers up to " + n + " (" + ps.length + "): **" + ps.join(", ") + "**."); }
    if ((m = pl.match(/^(?:what are )?(?:the )?first (\d{1,3}) prime numbers$/))) { var c = +m[1], out = [], k = 2; while (out.length < c && c <= 200) { if (isPrime(k)) out.push(k); k++; } if (out.length) return A("First " + c + " primes: **" + out.join(", ") + "**."); }
    if ((m = pl.match(/^(?:what are )?(?:the )?factors of (\d{1,9})$/))) { n = +m[1]; if (n > 0) return A("Factors of " + n + ": **" + factors(n).join(", ") + "**."); }
    if ((m = pl.match(/^(?:what is )?(?:the )?prime factori[sz]ation of (\d{1,12})$/)) || (m = pl.match(/^(?:what are )?(?:the )?prime factors of (\d{1,12})$/))) { n = +m[1]; if (n > 1) { var pf = primeFactors(n), cnt = {}; pf.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; }); return A("Prime factorisation of " + n + ": **" + Object.keys(cnt).map(function (x) { return cnt[x] > 1 ? x + "^" + cnt[x] : x; }).join(" × ") + "**."); } }
    if ((m = pl.match(/^(?:what is )?(?:the )?(?:gcd|hcf|highest common factor|greatest common (?:divisor|factor)) of (\d+) and (\d+)$/))) return A("The highest common factor of " + m[1] + " and " + m[2] + " is **" + gcd(+m[1], +m[2]) + "**.");
    if ((m = pl.match(/^(?:what is )?(?:the )?(?:lcm|lowest common multiple|least common multiple) of (\d+) and (\d+)$/))) { a = +m[1]; b = +m[2]; if (a && b) return A("The lowest common multiple of " + a + " and " + b + " is **" + (a / gcd(a, b) * b) + "**."); }
    if ((m = pl.match(/^(?:what is )?(\d{1,2})(?: factorial|!)$/)) || (m = pl.match(/^(?:what is )?factorial of (\d{1,2})$/))) { n = +m[1]; var f = 1n; for (var j = 2n; j <= BigInt(n); j++) f *= j; return A(n + "! = **" + f.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "**."); }
    if ((m = pl.match(/^(?:what is )?(?:the )?(\d{1,3})(?:st|nd|rd|th) fibonacci(?: number)?$/))) { n = +m[1]; var x = 0n, y = 1n; for (var q2 = 1; q2 < n; q2++) { var t = x + y; x = y; y = t; } return A("The " + n + "th Fibonacci number (starting 1, 1, 2, 3…) is **" + (n === 0 ? "0" : y.toString()) + "**."); }
    if ((m = pl.match(/^(?:what are )?(?:the )?first (\d{1,2}) fibonacci numbers$/) )) { var fb = [1, 1]; while (fb.length < +m[1]) fb.push(fb[fb.length - 1] + fb[fb.length - 2]); return A("First " + m[1] + " Fibonacci numbers: **" + fb.slice(0, +m[1]).join(", ") + "**."); }
    if ((m = pl.match(/^(?:what is )?(?:the )?(?:square root|sqrt) of (\d+(?:\.\d+)?)$/))) { n = +m[1]; var r = Math.sqrt(n); return A("√" + m[1] + " = **" + (Number.isInteger(r) ? r : fmt(r) + " (approx.)") + "**."); }
    if ((m = pl.match(/^(?:what is )?(?:the )?cube root of (-?\d+(?:\.\d+)?)$/))) { n = +m[1]; var cr = Math.cbrt(n); return A("∛" + m[1] + " = **" + (Number.isInteger(cr) ? cr : fmt(cr) + " (approx.)") + "**."); }
    if ((m = pl.match(/^(?:what is )?(\d+(?:\.\d+)?) (?:squared|cubed)$/))) { n = +m[1]; var cubed = /cubed/.test(pl); return A(m[1] + (cubed ? "³" : "²") + " = **" + fmt(cubed ? n * n * n : n * n) + "**."); }
    if ((m = pl.match(/^(?:what is )?(\d+(?:\.\d+)?) ?% of (\d+(?:\.\d+)?)$/)) || (m = pl.match(/^(?:what is )?(\d+(?:\.\d+)?) percent of (\d+(?:\.\d+)?)$/))) return A(m[1] + "% of " + m[2] + " = **" + fmt(+m[1] * +m[2] / 100) + "**.");
    if ((m = pl.match(/^(?:what )?(?:percentage|percent) is (\d+(?:\.\d+)?) of (\d+(?:\.\d+)?)$/)) || (m = pl.match(/^(\d+(?:\.\d+)?) is what (?:percentage|percent) of (\d+(?:\.\d+)?)$/))) { if (+m[2]) return A(m[1] + " is **" + fmt(+m[1] / +m[2] * 100) + "%** of " + m[2] + "."); }
    if ((m = pl.match(/^(?:what is )?(?:the )?percentage (?:change|increase|decrease) from (\d+(?:\.\d+)?) to (\d+(?:\.\d+)?)$/))) { a = +m[1]; b = +m[2]; if (a) { var ch = (b - a) / a * 100; return A("From " + m[1] + " to " + m[2] + " is a **" + fmt(Math.abs(ch)) + "% " + (ch >= 0 ? "increase" : "decrease") + "**."); } }
    if ((m = pl.match(/^(?:what is )?(?:the )?(\d{1,2}) times table$/)) || (m = pl.match(/^(\d{1,2}) times tables?$/))) { n = +m[1]; var tt = []; for (var z = 1; z <= 12; z++) tt.push(n + " × " + z + " = " + (n * z)); return A("The " + n + " times table:\n\n" + tt.join("\n")); }
    if ((m = pl.match(/^(?:what is )?(\d+) in (binary|hex|hexadecimal|octal)$/)) || (m = pl.match(/^convert (\d+) to (binary|hex|hexadecimal|octal)$/))) { n = +m[1]; var base = /bin/.test(m[2]) ? 2 : /oct/.test(m[2]) ? 8 : 16; return A(n + " in " + (base === 2 ? "binary" : base === 8 ? "octal" : "hexadecimal") + " is **" + n.toString(base).toUpperCase() + "**."); }
    if ((m = pl.match(/^(?:what is )?(?:binary )?([01]{1,40}) (?:in|to) (?:decimal|denary|base 10)$/)) || (m = pl.match(/^convert (?:binary )?([01]{1,40}) to (?:decimal|denary)$/))) return A("Binary " + m[1] + " = **" + parseInt(m[1], 2) + "** in decimal.");
    if ((m = pl.match(/^(?:what is )?(?:hex(?:adecimal)? )?(?:0x)?([0-9a-f]{1,10}) (?:in|to) (?:decimal|denary|base 10)$/))) return A("Hex " + m[1].toUpperCase() + " = **" + parseInt(m[1], 16) + "** in decimal.");
    if ((m = pl.match(/^(?:write |say |spell |what is )?(\d{1,9}) in words$/)) || (m = pl.match(/^(?:how do you )?(?:write|spell) (\d{1,9}) in words$/))) return A(m[1] + " in words: **" + words(+m[1]) + "**.");
    if ((m = pl.match(/^is (\d{1,4}) a leap year$/))) { n = +m[1]; var lp = (n % 4 === 0 && n % 100 !== 0) || n % 400 === 0; return A(n + (lp ? " **is** a leap year (366 days)." : " is **not** a leap year (365 days).")); }
    if ((m = pl.match(/^is (\d{1,12}) (even|odd)$/))) { n = +m[1]; return A(n + " is **" + (n % 2 === 0 ? "even" : "odd") + "**."); }
    if ((m = pl.match(/^(?:what is )?(?:the )?(mean|average|median|mode|range) of ([\d.,\s and-]+)$/))) {
      var arr = nums(m[2]); if (arr.length >= 2) {
        var sorted = arr.slice().sort(function (p, q3) { return p - q3; }), kind = m[1], res;
        if (kind === "mean" || kind === "average") res = arr.reduce(function (p, c) { return p + c; }, 0) / arr.length;
        else if (kind === "median") res = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
        else if (kind === "range") res = sorted[sorted.length - 1] - sorted[0];
        else { var cn = {}, best = 0; arr.forEach(function (v) { cn[v] = (cn[v] || 0) + 1; best = Math.max(best, cn[v]); }); var modes = Object.keys(cn).filter(function (k2) { return cn[k2] === best; }); return A("Mode of " + arr.join(", ") + ": " + (best === 1 ? "**no mode** (every value appears once)." : "**" + modes.join(", ") + "** (appears " + best + " times).")); }
        return A((kind === "average" ? "Mean" : kind.charAt(0).toUpperCase() + kind.slice(1)) + " of " + arr.join(", ") + " = **" + fmt(res) + "**.");
      }
    }
    if ((m = pl.match(/^(?:what is )?(?:the )?(area|circumference|perimeter) of (?:a )?circle (?:with )?(?:a )?(?:radius|r) (?:of |= ?)?(\d+(?:\.\d+)?)(?: ?(?:cm|m|mm|km|inches|in|ft))?$/))) { var rr = +m[2]; var val = m[1] === "area" ? Math.PI * rr * rr : 2 * Math.PI * rr; return A("Circle, radius " + rr + ": " + (m[1] === "area" ? "area = πr² = **" + fmt(val) + "** square units." : "circumference = 2πr = **" + fmt(val) + "** units.")); }
    if ((m = pl.match(/^(?:what is )?(?:the )?(area|perimeter) of (?:a )?(?:rectangle|rectangle that is) (?:with )?(\d+(?:\.\d+)?) (?:by|x|×|and) (\d+(?:\.\d+)?)/))) { a = +m[2]; b = +m[3]; return A("Rectangle " + a + " × " + b + ": " + (m[1] === "area" ? "area = **" + fmt(a * b) + "**." : "perimeter = **" + fmt(2 * (a + b)) + "**.")); }
    if ((m = pl.match(/^(?:what is )?(?:the )?area of (?:a )?triangle (?:with )?base (\d+(?:\.\d+)?) (?:and )?height (\d+(?:\.\d+)?)$/))) return A("Triangle area = ½ × " + m[1] + " × " + m[2] + " = **" + fmt(+m[1] * +m[2] / 2) + "**.");
    if ((m = pl.match(/^(?:what is )?(?:the )?volume of (?:a )?cube (?:with )?(?:side|edge|sides) (?:of |length )?(\d+(?:\.\d+)?)$/))) return A("Cube volume = " + m[1] + "³ = **" + fmt(Math.pow(+m[1], 3)) + "**.");
    if ((m = pl.match(/^(?:what is )?(?:the )?hypotenuse (?:of|for) (?:a )?(?:right[- ]angled? )?triangle (?:with )?(?:sides )?(\d+(?:\.\d+)?) (?:and |x )?(\d+(?:\.\d+)?)$/))) return A("Hypotenuse = √(" + m[1] + "² + " + m[2] + "²) = **" + fmt(Math.sqrt(m[1] * m[1] + m[2] * m[2])) + "**.");
    if ((m = low.match(/^solve\s+(?:for x\s*:?\s*)?([+-]?\s*\d*\.?\d*)\s*x\s*(?:\^2|²)\s*([+-]\s*\d*\.?\d*)\s*x\s*([+-]\s*\d+(?:\.\d+)?)\s*=\s*0\s*$/))) {
      var qa = m[1].replace(/\s/g, ""), qb = m[2].replace(/\s/g, ""), qc = m[3].replace(/\s/g, "");
      a = qa === "" || qa === "+" ? 1 : qa === "-" ? -1 : +qa; b = qb === "+" ? 1 : qb === "-" ? -1 : +qb; var cc = +qc, d = b * b - 4 * a * cc;
      if (a) { if (d < 0) return A("x² has **no real roots** (discriminant " + fmt(d) + " < 0)."); var x1 = (-b + Math.sqrt(d)) / (2 * a), x2 = (-b - Math.sqrt(d)) / (2 * a); return A(d === 0 ? "One repeated root: **x = " + fmt(x1) + "**." : "Roots: **x = " + fmt(x1) + "** and **x = " + fmt(x2) + "** (discriminant " + fmt(d) + ")."); }
    }
    if ((m = pl.match(/^(?:what )?day (?:of the week )?(?:was|is|will be) (?:the )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+),? (\d{4})$/)) || (m = pl.match(/^(?:what )?day (?:of the week )?(?:was|is|will be) ([a-z]+) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/))) {
      var dd, mm, yy = +m[3]; if (/^\d/.test(m[1])) { dd = +m[1]; mm = MONTHS.indexOf(m[2]); } else { dd = +m[2]; mm = MONTHS.indexOf(m[1]); }
      if (mm >= 0 && dd >= 1 && dd <= 31 && yy >= 1583) { var dt = new Date(Date.UTC(yy, mm, dd)); if (dt.getUTCDate() === dd) return A(dd + " " + cap(MONTHS[mm]) + " " + yy + " " + (dt < new Date() ? "was" : "is") + " a **" + DAYS[dt.getUTCDay()] + "**."); }
    }
    return null;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---- Definitions & constants: "term1,term2|answer" ----
  var D = [
"photosynthesis|Photosynthesis is how plants, algae and some bacteria turn light energy, carbon dioxide and water into glucose and oxygen: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ (in chloroplasts, using chlorophyll).",
"respiration,cellular respiration|Respiration releases energy from glucose in cells. Aerobic: glucose + oxygen → carbon dioxide + water (+ energy). Anaerobic in muscles: glucose → lactic acid (+ less energy).",
"mitosis|Mitosis is cell division that produces two genetically identical daughter cells; it is used for growth and repair.",
"meiosis|Meiosis is cell division that produces four genetically different gametes (sex cells) with half the chromosomes.",
"dna|DNA (deoxyribonucleic acid) is the double-helix molecule that carries genetic information. Its four bases are A, T, C and G (A pairs with T, C with G).",
"rna|RNA (ribonucleic acid) is a single-stranded molecule that helps turn the code in DNA into proteins; it uses uracil (U) instead of thymine.",
"gene|A gene is a section of DNA that codes for a protein, and so controls a characteristic.",
"chromosome|A chromosome is a long coiled strand of DNA carrying many genes. Humans have 23 pairs (46).",
"cell|The cell is the basic unit of life. Animal cells have a nucleus, cytoplasm, cell membrane and mitochondria; plant cells also have a cell wall, chloroplasts and a vacuole.",
"osmosis|Osmosis is the net movement of water across a partially permeable membrane from a dilute solution to a more concentrated one.",
"diffusion|Diffusion is the net movement of particles from an area of higher concentration to lower concentration.",
"enzyme|Enzymes are biological catalysts (proteins) that speed up reactions in living things; each works best at its optimum temperature and pH.",
"evolution|Evolution is the change in the inherited characteristics of populations over generations, driven mainly by natural selection.",
"natural selection|Natural selection is the process by which individuals with characteristics better suited to their environment survive and reproduce more, passing those characteristics on.",
"ecosystem|An ecosystem is a community of living organisms interacting with each other and their non-living environment.",
"food chain|A food chain shows the transfer of energy: producer → primary consumer → secondary consumer → tertiary consumer.",
"atom|An atom is the smallest unit of an element. It has a nucleus of protons (positive) and neutrons (neutral) surrounded by electrons (negative).",
"molecule|A molecule is two or more atoms chemically bonded together, e.g. H₂O or O₂.",
"element|An element is a substance made of only one type of atom, listed on the periodic table.",
"compound|A compound is a substance made of two or more different elements chemically bonded in fixed proportions, e.g. NaCl.",
"mixture|A mixture is two or more substances that are not chemically bonded and can be separated physically (e.g. by filtration or distillation).",
"isotope|Isotopes are atoms of the same element with the same number of protons but different numbers of neutrons.",
"ion|An ion is an atom or group of atoms that has gained or lost electrons so it has an electric charge.",
"proton|A proton has a relative charge of +1 and a relative mass of 1, and sits in the nucleus. The number of protons is the atomic number.",
"neutron|A neutron has no charge and a relative mass of 1, and sits in the nucleus.",
"electron|An electron has a relative charge of −1 and negligible mass (about 1/1836 of a proton), and orbits the nucleus in shells.",
"ph scale,ph|The pH scale runs 0–14: below 7 is acidic, 7 is neutral and above 7 is alkaline. Each step is a tenfold change in acidity.",
"acid|An acid is a substance that releases hydrogen ions (H⁺) in water and has a pH below 7, e.g. hydrochloric acid (HCl).",
"alkali|An alkali is a soluble base that releases hydroxide ions (OH⁻) in water and has a pH above 7, e.g. sodium hydroxide (NaOH).",
"catalyst|A catalyst speeds up a chemical reaction without being used up.",
"exothermic|An exothermic reaction releases energy to the surroundings (temperature rises), e.g. combustion.",
"endothermic|An endothermic reaction takes in energy from the surroundings (temperature falls), e.g. photosynthesis.",
"electrolysis|Electrolysis uses electricity to break down an ionic compound (molten or in solution) into its elements.",
"noble gases|The noble gases (group 0/18: helium, neon, argon, krypton, xenon, radon) are unreactive because they have full outer electron shells.",
"alkali metals,group 1|The alkali metals (group 1: lithium, sodium, potassium…) are soft, very reactive metals that react with water to form an alkali and hydrogen.",
"halogens,group 7|The halogens (group 7: fluorine, chlorine, bromine, iodine, astatine) are reactive non-metals; reactivity decreases down the group.",
"states of matter|The three main states of matter are solid, liquid and gas (plus plasma). Melting: solid→liquid; boiling/evaporating: liquid→gas; condensing: gas→liquid; freezing: liquid→solid; sublimation: solid→gas.",
"rock cycle|The three rock types are igneous (cooled magma/lava), sedimentary (compacted sediments, may contain fossils) and metamorphic (changed by heat and pressure).",
"water cycle|The water cycle: evaporation → condensation (clouds) → precipitation → collection (rivers, seas, groundwater) → back to evaporation.",
"greenhouse effect|The greenhouse effect is the warming of Earth as gases like carbon dioxide and methane trap heat in the atmosphere. Enhancing it through burning fossil fuels causes global warming.",
"global warming,climate change|Global warming is the long-term rise in Earth's average temperature, mainly caused by human emissions of greenhouse gases such as CO₂ and methane from burning fossil fuels.",
"ozone layer|The ozone layer is a region of the stratosphere containing ozone (O₃) that absorbs most of the Sun's harmful ultraviolet radiation.",
"tectonic plates,plate tectonics|Earth's crust is split into tectonic plates that move slowly. Earthquakes, volcanoes and mountain ranges form mostly at plate boundaries.",
"renewable energy|Renewable energy comes from sources that are naturally replenished: solar, wind, hydroelectric, tidal, wave, geothermal and biomass.",
"fossil fuels|Fossil fuels (coal, oil, natural gas) formed from ancient living things over millions of years; they are non-renewable and release CO₂ when burned.",
"newton's first law,newtons first law,first law of motion|Newton's first law: an object stays at rest or keeps moving at constant velocity unless a resultant force acts on it (inertia).",
"newton's second law,newtons second law,second law of motion|Newton's second law: resultant force = mass × acceleration (F = ma).",
"newton's third law,newtons third law,third law of motion|Newton's third law: for every action there is an equal and opposite reaction.",
"gravity|Gravity is the force of attraction between objects with mass. On Earth it gives an acceleration of about 9.81 m/s² (gravitational field strength 9.8 N/kg).",
"mass and weight,weight|Mass is the amount of matter in an object (kg) and stays the same everywhere; weight is the force of gravity on it (N): weight = mass × gravitational field strength (W = mg).",
"velocity|Velocity is speed in a given direction (a vector). Speed = distance ÷ time.",
"acceleration|Acceleration is the rate of change of velocity: a = (v − u) ÷ t, measured in m/s².",
"momentum|Momentum = mass × velocity (p = mv), measured in kg m/s. It is conserved in collisions.",
"kinetic energy|Kinetic energy = ½ × mass × velocity² (KE = ½mv²).",
"gravitational potential energy,potential energy|Gravitational potential energy = mass × gravitational field strength × height (GPE = mgh).",
"work done,work|Work done = force × distance moved in the direction of the force (W = Fd), measured in joules.",
"power|Power = work done ÷ time (P = W/t), measured in watts. Electrical power = current × voltage (P = IV).",
"pressure|Pressure = force ÷ area (P = F/A), measured in pascals (Pa).",
"density|Density = mass ÷ volume (ρ = m/V). Water's density is 1 g/cm³ (1,000 kg/m³).",
"wave speed|Wave speed = frequency × wavelength (v = fλ).",
"frequency|Frequency is the number of waves per second, measured in hertz (Hz).",
"conservation of energy|Energy cannot be created or destroyed, only transferred from one store to another or dissipated.",
"electromagnetic spectrum|In order of increasing frequency: radio waves, microwaves, infrared, visible light, ultraviolet, X-rays, gamma rays. All travel at the speed of light in a vacuum.",
"current|Electric current is the rate of flow of charge, measured in amperes (A). Charge = current × time (Q = It).",
"voltage,potential difference|Potential difference (voltage) is the energy transferred per unit charge, measured in volts (V).",
"resistance|Resistance opposes current and is measured in ohms (Ω): R = V/I. In series resistances add; in parallel the total is smaller than the smallest.",
"big bang|The Big Bang theory says the universe began expanding from an extremely hot, dense state about 13.8 billion years ago.",
"age of the universe|The universe is about 13.8 billion years old.",
"age of the earth,how old is the earth|The Earth is about 4.54 billion years old.",
"light year,light-year|A light-year is the distance light travels in one year: about 9.46 trillion km (5.88 trillion miles).",
"black hole|A black hole is a region of space where gravity is so strong that nothing, not even light, can escape once past the event horizon.",
"galaxy|A galaxy is a huge system of stars, gas, dust and dark matter held together by gravity. Ours is the Milky Way.",
"solar system|The Solar System is the Sun and everything orbiting it: 8 planets, dwarf planets, moons, asteroids and comets.",
"sun|The Sun is a G-type main-sequence star about 4.6 billion years old; its surface is about 5,500 °C and it is about 150 million km from Earth.",
"moon|The Moon is Earth's only natural satellite, about 384,400 km away, and takes about 27.3 days to orbit the Earth.",
"eclipse|A solar eclipse happens when the Moon passes between the Sun and Earth; a lunar eclipse when Earth passes between the Sun and Moon.",
"pluto|Pluto is a dwarf planet (reclassified from planet in 2006).",
"heart|The human heart has four chambers (two atria and two ventricles) and pumps blood around the body.",
"blood|Blood is made of plasma, red blood cells (carry oxygen), white blood cells (fight infection) and platelets (clotting).",
"red blood cells|Red blood cells carry oxygen using haemoglobin; they have no nucleus.",
"white blood cells|White blood cells defend the body against infection.",
"normal body temperature|Normal human body temperature is about 37 °C (98.6 °F).",
"how many teeth|Adults have 32 teeth (including wisdom teeth); children have 20 baby teeth.",
"five senses|The five senses are sight, hearing, smell, taste and touch.",
"largest bone|The femur (thigh bone) is the longest and strongest bone in the human body.",
"smallest bone|The stapes in the middle ear is the smallest bone in the human body.",
"vitamin c|Vitamin C (ascorbic acid) supports the immune system and prevents scurvy; found in citrus fruit, peppers and broccoli.",
"vitamin d|Vitamin D helps the body absorb calcium for bones; made in skin from sunlight and found in oily fish and eggs.",
"balanced diet|A balanced diet includes carbohydrates, proteins, fats, vitamins, minerals, fibre and water in the right proportions.",
"antibiotics|Antibiotics kill or stop the growth of bacteria; they do not work on viruses.",
"vaccine,vaccination|A vaccine trains the immune system to recognise a pathogen using a harmless form of it, so the body can respond quickly if infected.",
"virus|A virus is a tiny infectious agent that can only reproduce inside living cells.",
"bacteria|Bacteria are single-celled microorganisms without a nucleus; some cause disease but many are harmless or helpful.",
"mean,average|The mean is the sum of the values divided by how many there are.",
"median|The median is the middle value when the numbers are put in order (the mean of the middle two if there is an even number).",
"mode|The mode is the most common value.",
"range|The range is the largest value minus the smallest value.",
"prime number|A prime number is a whole number greater than 1 whose only factors are 1 and itself (2, 3, 5, 7, 11…). 2 is the only even prime.",
"square number|Square numbers are the results of multiplying a whole number by itself: 1, 4, 9, 16, 25, 36, 49, 64, 81, 100…",
"cube number|Cube numbers: 1, 8, 27, 64, 125, 216, 343, 512, 729, 1000…",
"fibonacci sequence,fibonacci|The Fibonacci sequence starts 1, 1, 2, 3, 5, 8, 13, 21, 34… where each term is the sum of the previous two.",
"bodmas,bidmas,order of operations|BODMAS/BIDMAS: Brackets, Orders (powers/roots) or Indices, Division and Multiplication (left to right), Addition and Subtraction (left to right).",
"sohcahtoa,soh cah toa|SOH CAH TOA: sin θ = opposite/hypotenuse, cos θ = adjacent/hypotenuse, tan θ = opposite/adjacent.",
"angles in a triangle|The angles in a triangle add up to 180°; in a quadrilateral they add up to 360°.",
"interior angles of a polygon,sum of interior angles|The sum of the interior angles of a polygon with n sides is (n − 2) × 180°.",
"exterior angles of a polygon|The exterior angles of any polygon add up to 360°.",
"area of a rectangle|Area of a rectangle = length × width; perimeter = 2(length + width).",
"area of a trapezium,area of a trapezoid|Area of a trapezium = ½ × (a + b) × h, where a and b are the parallel sides.",
"area of a parallelogram|Area of a parallelogram = base × perpendicular height.",
"volume of a cylinder|Volume of a cylinder = πr²h.",
"volume of a cone|Volume of a cone = ⅓πr²h.",
"volume of a cuboid|Volume of a cuboid = length × width × height.",
"surface area of a sphere|Surface area of a sphere = 4πr².",
"compound interest|Compound interest: A = P(1 + r/100)ⁿ, where P is the principal, r the yearly rate in % and n the number of years.",
"probability|Probability = number of successful outcomes ÷ total number of possible outcomes, between 0 (impossible) and 1 (certain).",
"standard form|Standard form writes a number as A × 10ⁿ where 1 ≤ A < 10, e.g. 4,500 = 4.5 × 10³.",
"gradient,slope|Gradient = change in y ÷ change in x. A straight line is y = mx + c, where m is the gradient and c the y-intercept.",
"pi to 50 digits|π = 3.14159265358979323846264338327950288419716939937510…",
"value of e,euler's number,eulers number|e ≈ 2.718281828459045 (the base of natural logarithms).",
"golden ratio|The golden ratio φ = (1 + √5)/2 ≈ 1.6180339887.",
"square root of 2,root 2|√2 ≈ 1.41421356237.",
"planck constant,plancks constant|Planck's constant h ≈ 6.626 × 10⁻³⁴ J s.",
"gravitational constant|The gravitational constant G ≈ 6.674 × 10⁻¹¹ N m²/kg².",
"charge of an electron,electron charge|The elementary charge e ≈ 1.602 × 10⁻¹⁹ coulombs.",
"mass of an electron|An electron's mass is about 9.109 × 10⁻³¹ kg.",
"mass of a proton|A proton's mass is about 1.673 × 10⁻²⁷ kg.",
"mass of the earth,earth's mass|The Earth's mass is about 5.972 × 10²⁴ kg.",
"mass of the sun|The Sun's mass is about 1.989 × 10³⁰ kg.",
"radius of the earth,diameter of the earth,size of the earth|Earth's mean radius is about 6,371 km (diameter about 12,742 km).",
"distance to the moon,distance from earth to the moon|The Moon is about 384,400 km (238,855 miles) from Earth on average.",
"distance to the sun,distance from earth to the sun,astronomical unit,au|The Earth–Sun distance is about 149.6 million km (93 million miles), defined as 1 astronomical unit (AU).",
"parsec|A parsec is about 3.26 light-years (3.086 × 10¹³ km).",
"cpu|The CPU (central processing unit) is the 'brain' of a computer; it fetches, decodes and executes instructions.",
"ram|RAM (random-access memory) is fast, temporary memory that holds the data and programs currently in use; it is cleared when power is off.",
"rom|ROM (read-only memory) stores permanent start-up instructions such as the firmware that boots a computer.",
"gpu|A GPU (graphics processing unit) is a processor specialised for parallel work such as graphics and AI.",
"operating system,os|An operating system (Windows, macOS, Linux, Android, iOS) manages hardware and software and provides the interface for the user.",
"algorithm|An algorithm is a step-by-step set of instructions for solving a problem.",
"bit|A bit is the smallest unit of data: a 0 or a 1. 8 bits = 1 byte.",
"byte|A byte is 8 bits. A kilobyte is 1,000 bytes (1,024 in binary use, a kibibyte); then MB, GB, TB.",
"binary|Binary is the base-2 number system using only 0 and 1; computers use it to represent all data.",
"html|HTML (HyperText Markup Language) is the language that structures web pages with elements like headings, paragraphs and links.",
"css|CSS (Cascading Style Sheets) controls the look and layout of web pages: colours, fonts and spacing.",
"javascript|JavaScript is the programming language that makes web pages interactive; it also runs on servers via Node.js.",
"python|Python is a popular, readable general-purpose programming language used for web development, data science and AI.",
"url|A URL (Uniform Resource Locator) is the address of a resource on the web, e.g. https://example.com/page.",
"ip address|An IP address is a number that identifies a device on a network, e.g. 192.168.0.1 (IPv4) or a longer IPv6 address.",
"dns|DNS (Domain Name System) translates domain names like example.com into IP addresses.",
"http,https|HTTP is the protocol browsers use to fetch web pages; HTTPS is the secure version that encrypts the connection using TLS.",
"internet,the internet|The internet is the global network of connected computers. The World Wide Web is the collection of pages and services that run on top of it.",
"world wide web,www,the web|The World Wide Web is the system of linked pages accessed via browsers over the internet; invented by Tim Berners-Lee in 1989.",
"cloud computing,the cloud|Cloud computing means using remote servers over the internet to store data and run software instead of your own computer.",
"artificial intelligence,ai|Artificial intelligence is the field of making computers do tasks that normally need human intelligence, such as understanding language, recognising images and making decisions.",
"machine learning|Machine learning is a branch of AI where systems learn patterns from data instead of being explicitly programmed.",
"large language model,llm|A large language model (LLM) is an AI trained on huge amounts of text to predict and generate language; it powers chatbots like Sam.",
"api|An API (application programming interface) lets one piece of software request data or actions from another.",
"sql|SQL (Structured Query Language) is used to store, query and manage data in relational databases.",
"database|A database is an organised collection of data that can be searched, updated and managed.",
"open source|Open-source software has source code that anyone can view, modify and share, under a licence.",
"git|Git is a version-control system that tracks changes to code and lets teams collaborate (GitHub hosts Git repositories).",
"phishing|Phishing is a scam that uses fake emails, texts or sites to trick people into giving passwords or money. Don't click unexpected links and check the sender.",
"malware|Malware is malicious software such as viruses, worms, ransomware and spyware.",
"encryption|Encryption scrambles data using a key so only authorised people can read it.",
"firewall|A firewall monitors and filters network traffic to block unauthorised access.",
"vpn|A VPN (virtual private network) encrypts your internet traffic and routes it through another server, hiding your IP address from sites.",
"pixel|A pixel is the smallest dot of a digital image or screen. Screens mix red, green and blue (RGB) light in each pixel.",
"wifi,wi-fi|Wi-Fi is wireless networking that connects devices to a local network and the internet using radio waves."
  ];
  var byTerm = {};
  D.forEach(function (line) { var i = line.indexOf("|"), keys = line.slice(0, i).split(","), ans = line.slice(i + 1); keys.forEach(function (k) { byTerm[k.trim()] = ans; }); });
  function define(low) {
    var t = low.replace(/[?!.,"]/g, " ").replace(/\s+/g, " ").trim().replace(/'s\b/g, "'s");
    var m = t.match(/^(?:what(?:'s| is| are)|whats|define|definition of|meaning of|explain|what does (.+) mean|tell me about|describe|what is meant by)\s*(?:the |a |an )?(.*)$/);
    var term = null;
    if (m) term = m[1] || m[2]; else if (/^how many teeth/.test(t)) term = "how many teeth"; else if (/^(?:how old is the earth|age of the earth)$/.test(t)) term = "age of the earth";
    if (!term) return null;
    term = term.replace(/^(?:the |a |an )/, "").replace(/\s+/g, " ").trim().replace(/ in (?:biology|chemistry|physics|maths|math|computing|science)$/, "");
    if (/^(?:what|how) (?:is|are) .*$/.test(term)) return null;
    var alt = { "newtons first law": "newton's first law", "newtons second law": "newton's second law", "newtons third law": "newton's third law", "planck's constant": "planck constant", "plancks constant": "planck constant", "earths mass": "earth's mass" };
    var hit = byTerm[term] || byTerm[alt[term]] || byTerm[term.replace(/s$/, "")];
    return hit ? A(hit) : null;
  }
  F.extend(function (q, low, pl) {
    var r = maths(q, low, pl); if (r) return r;
    return define(low);
  });
})(typeof window !== "undefined" ? window : globalThis);
