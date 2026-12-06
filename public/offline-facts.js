/* Ezer Offline Quick Facts: exact answers (no AI, no guessing) for common questions. window.EzerFacts.lookup(q) -> {text, model} | null */
(function (G) {
  "use strict";
  var MODEL = "Offline Quick Facts";
  function ans(t) { return { text: t, model: MODEL }; }
  function cap(s) { return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }
  function norm(q) { return String(q || "").trim().replace(/[?!.]+$/, "").replace(/\s+/g, " "); }

  // ---- Periodic table ----
  var EL = "H Hydrogen,He Helium,Li Lithium,Be Beryllium,B Boron,C Carbon,N Nitrogen,O Oxygen,F Fluorine,Ne Neon,Na Sodium,Mg Magnesium,Al Aluminium,Si Silicon,P Phosphorus,S Sulfur,Cl Chlorine,Ar Argon,K Potassium,Ca Calcium,Sc Scandium,Ti Titanium,V Vanadium,Cr Chromium,Mn Manganese,Fe Iron,Co Cobalt,Ni Nickel,Cu Copper,Zn Zinc,Ga Gallium,Ge Germanium,As Arsenic,Se Selenium,Br Bromine,Kr Krypton,Rb Rubidium,Sr Strontium,Y Yttrium,Zr Zirconium,Nb Niobium,Mo Molybdenum,Tc Technetium,Ru Ruthenium,Rh Rhodium,Pd Palladium,Ag Silver,Cd Cadmium,In Indium,Sn Tin,Sb Antimony,Te Tellurium,I Iodine,Xe Xenon,Cs Caesium,Ba Barium,La Lanthanum,Ce Cerium,Pr Praseodymium,Nd Neodymium,Pm Promethium,Sm Samarium,Eu Europium,Gd Gadolinium,Tb Terbium,Dy Dysprosium,Ho Holmium,Er Erbium,Tm Thulium,Yb Ytterbium,Lu Lutetium,Hf Hafnium,Ta Tantalum,W Tungsten,Re Rhenium,Os Osmium,Ir Iridium,Pt Platinum,Au Gold,Hg Mercury,Tl Thallium,Pb Lead,Bi Bismuth,Po Polonium,At Astatine,Rn Radon,Fr Francium,Ra Radium,Ac Actinium,Th Thorium,Pa Protactinium,U Uranium,Np Neptunium,Pu Plutonium,Am Americium,Cm Curium,Bk Berkelium,Cf Californium,Es Einsteinium,Fm Fermium,Md Mendelevium,No Nobelium,Lr Lawrencium,Rf Rutherfordium,Db Dubnium,Sg Seaborgium,Bh Bohrium,Hs Hassium,Mt Meitnerium,Ds Darmstadtium,Rg Roentgenium,Cn Copernicium,Nh Nihonium,Fl Flerovium,Mc Moscovium,Lv Livermorium,Ts Tennessine,Og Oganesson".split(",").map(function (s, i) { var p = s.split(" "); return { n: i + 1, sym: p[0], name: p[1] }; });
  function elementFind(x) {
    x = String(x).trim().toLowerCase().replace(/^the\s+/, "").replace(/ium$/, "ium");
    if (x === "aluminum") x = "aluminium"; if (x === "sulphur") x = "sulfur"; if (x === "cesium") x = "caesium";
    for (var i = 0; i < EL.length; i++) if (EL[i].name.toLowerCase() === x || EL[i].sym.toLowerCase() === x) return EL[i];
    return null;
  }
  function elements(q) {
    var m = q.match(/^(?:what(?:'s| is) )?(?:the )?(?:chemical )?symbol (?:for|of) ([a-z]+)$/i) || q.match(/^([a-z]+)(?:'s)? (?:chemical )?symbol$/i);
    if (m) { var e = elementFind(m[1]); if (e && e.name.toLowerCase() === m[1].toLowerCase().replace("aluminum", "aluminium")) return ans("The chemical symbol for " + e.name.toLowerCase() + " is **" + e.sym + "**."); if (e) return ans("The chemical symbol for " + e.name.toLowerCase() + " is **" + e.sym + "**."); }
    m = q.match(/^(?:what(?:'s| is) )?(?:the )?atomic number (?:of|for) ([a-z]+)$/i);
    if (m) { var e2 = elementFind(m[1]); if (e2) return ans("The atomic number of " + e2.name.toLowerCase() + " (" + e2.sym + ") is **" + e2.n + "**."); }
    m = q.match(/^(?:what(?:'s| is) )?(?:element|atomic number) (?:number )?(\d{1,3})$/i) || q.match(/^which element (?:has|is) atomic number (\d{1,3})$/i);
    if (m) { var k = +m[1]; if (k >= 1 && k <= 118) return ans("Element " + k + " is **" + EL[k - 1].name.toLowerCase() + "** (" + EL[k - 1].sym + ")."); }
    m = q.match(/^what (?:does|is) ([A-Z][a-z]?) (?:stand for|on the periodic table)$/);
    if (m) { var e3 = elementFind(m[1]); if (e3) return ans("**" + e3.sym + "** is the symbol for " + e3.name.toLowerCase() + " (atomic number " + e3.n + ")."); }
    return null;
  }

  // ---- Leaders ----
  var US = [["George Washington", 1789, 1797], ["John Adams", 1797, 1801], ["Thomas Jefferson", 1801, 1809], ["James Madison", 1809, 1817], ["James Monroe", 1817, 1825], ["John Quincy Adams", 1825, 1829], ["Andrew Jackson", 1829, 1837], ["Martin Van Buren", 1837, 1841], ["William Henry Harrison", 1841, 1841], ["John Tyler", 1841, 1845], ["James K. Polk", 1845, 1849], ["Zachary Taylor", 1849, 1850], ["Millard Fillmore", 1850, 1853], ["Franklin Pierce", 1853, 1857], ["James Buchanan", 1857, 1861], ["Abraham Lincoln", 1861, 1865], ["Andrew Johnson", 1865, 1869], ["Ulysses S. Grant", 1869, 1877], ["Rutherford B. Hayes", 1877, 1881], ["James A. Garfield", 1881, 1881], ["Chester A. Arthur", 1881, 1885], ["Grover Cleveland", 1885, 1889], ["Benjamin Harrison", 1889, 1893], ["Grover Cleveland", 1893, 1897], ["William McKinley", 1897, 1901], ["Theodore Roosevelt", 1901, 1909], ["William Howard Taft", 1909, 1913], ["Woodrow Wilson", 1913, 1921], ["Warren G. Harding", 1921, 1923], ["Calvin Coolidge", 1923, 1929], ["Herbert Hoover", 1929, 1933], ["Franklin D. Roosevelt", 1933, 1945], ["Harry S. Truman", 1945, 1953], ["Dwight D. Eisenhower", 1953, 1961], ["John F. Kennedy", 1961, 1963], ["Lyndon B. Johnson", 1963, 1969], ["Richard Nixon", 1969, 1974], ["Gerald Ford", 1974, 1977], ["Jimmy Carter", 1977, 1981], ["Ronald Reagan", 1981, 1989], ["George H. W. Bush", 1989, 1993], ["Bill Clinton", 1993, 2001], ["George W. Bush", 2001, 2009], ["Barack Obama", 2009, 2017], ["Donald Trump", 2017, 2021], ["Joe Biden", 2021, 2025], ["Donald Trump", 2025, 0]];
  var UK = [["Winston Churchill", 1940, 1945], ["Clement Attlee", 1945, 1951], ["Winston Churchill", 1951, 1955], ["Anthony Eden", 1955, 1957], ["Harold Macmillan", 1957, 1963], ["Alec Douglas-Home", 1963, 1964], ["Harold Wilson", 1964, 1970], ["Edward Heath", 1970, 1974], ["Harold Wilson", 1974, 1976], ["James Callaghan", 1976, 1979], ["Margaret Thatcher", 1979, 1990], ["John Major", 1990, 1997], ["Tony Blair", 1997, 2007], ["Gordon Brown", 2007, 2010], ["David Cameron", 2010, 2016], ["Theresa May", 2016, 2019], ["Boris Johnson", 2019, 2022], ["Liz Truss", 2022, 2022], ["Rishi Sunak", 2022, 2024], ["Keir Starmer", 2024, 0]];
  var ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
  function ordinal(w) { w = String(w).toLowerCase(); if (ORD[w]) return ORD[w]; var m = w.match(/^(\d+)(?:st|nd|rd|th)$/); return m ? +m[1] : 0; }
  function inYear(list, y) { return list.filter(function (p) { return y >= p[1] && (p[2] === 0 || y <= p[2]); }).map(function (p) { return p[0]; }).filter(function (v, i, a) { return a.indexOf(v) === i; }); }
  function leaders(q) {
    var m = q.match(/^who (?:was|is|were) (?:the )?(\w+) (?:us |u\.s\. |american )?president(?: of the (?:us|usa|united states|u\.s\.))?$/i) || q.match(/^who was (?:the )?(\w+) president of (?:the )?(?:us|usa|united states|america)$/i);
    if (m && ordinal(m[1]) >= 1 && ordinal(m[1]) <= 47) { var o = ordinal(m[1]), p = US[o - 1]; return ans("The " + o + (o % 10 === 1 && o !== 11 ? "st" : o % 10 === 2 && o !== 12 ? "nd" : o % 10 === 3 && o !== 13 ? "rd" : "th") + " US president was **" + p[0] + "** (" + p[1] + (p[2] ? "–" + p[2] : "–present") + ")."); }
    m = q.match(/^who was (?:the )?(?:us |u\.s\. |american )?president (?:of the (?:us|usa|united states|america) )?(?:in|during) (\d{4})$/i);
    if (m) { var y = +m[1]; if (y >= 1789 && y <= 2025) { var r = inYear(US, y); if (r.length) return ans("US president in " + y + ": **" + r.join("** / **") + "**" + (r.length > 1 ? " (the office changed hands that year)." : ".")); } }
    m = q.match(/^who was (?:the )?(?:uk |british )?prime minister (?:of (?:the )?(?:uk|britain|united kingdom|england) )?(?:in|during) (\d{4})$/i);
    if (m) { var y2 = +m[1]; if (y2 >= 1940 && y2 <= 2025) { var r2 = inYear(UK, y2); if (r2.length) return ans("UK prime minister in " + y2 + ": **" + r2.join("** / **") + "**" + (r2.length > 1 ? " (the office changed hands that year)." : ".")); } }
    return null;
  }

  // ---- Event tables ----
  var OLYMPICS = { 1896: "Athens", 1900: "Paris", 1904: "St. Louis", 1908: "London", 1912: "Stockholm", 1920: "Antwerp", 1924: "Paris", 1928: "Amsterdam", 1932: "Los Angeles", 1936: "Berlin", 1948: "London", 1952: "Helsinki", 1956: "Melbourne", 1960: "Rome", 1964: "Tokyo", 1968: "Mexico City", 1972: "Munich", 1976: "Montreal", 1980: "Moscow", 1984: "Los Angeles", 1988: "Seoul", 1992: "Barcelona", 1996: "Atlanta", 2000: "Sydney", 2004: "Athens", 2008: "Beijing", 2012: "London", 2016: "Rio de Janeiro", 2020: "Tokyo (held in 2021)", 2024: "Paris" };
  var EUROS = { 1960: "Soviet Union", 1964: "Spain", 1968: "Italy", 1972: "West Germany", 1976: "Czechoslovakia", 1980: "West Germany", 1984: "France", 1988: "Netherlands", 1992: "Denmark", 1996: "Germany", 2000: "France", 2004: "Greece", 2008: "Spain", 2012: "Spain", 2016: "Portugal", 2020: "Italy (played in 2021)", 2024: "Spain" };
  function events(q) {
    var m = /olympic/i.test(q) && /\b(where|host|held|which city|what city)\b/i.test(q) ? q.match(/\b(1[89]\d\d|20[0-2]\d)\b/) : null;
    if (m && !/winter|paralympic/i.test(q)) { var y = m[1]; if (OLYMPICS[y]) return ans("The " + y + " Summer Olympics were held in **" + OLYMPICS[y] + "**."); if (+y >= 1896 && +y <= 2024) return ans("There were no Summer Olympics in " + y + ". They are held every four years (1896, 1900… with gaps in 1916, 1940 and 1944)."); }
    m = q.match(/\bwho won\b.*\b(?:euros?|european championships?|euro)\b.*?\b(19[6-9]\d|20[0-2]\d)\b/i) || q.match(/\b(19[6-9]\d|20[0-2]\d)\b.*\b(?:euros?|european championships?)\b.*\b(?:winner|champion|won)/i);
    if (m && !/women|rugby|cricket|basketball/i.test(q)) { var e = EUROS[m[1]]; if (e) return ans("**" + e + "** won the " + m[1] + " men's European Championship (Euros)."); }
    return null;
  }

  // ---- Q&A table (regex -> answer) ----
  var QA = [
    [/speed of light/, "The speed of light in a vacuum is **299,792,458 m/s** (about 300,000 km/s, or 186,282 miles per second)."],
    [/speed of sound/, "The speed of sound in air at 20 °C is about **343 m/s** (roughly 1,235 km/h or 767 mph)."],
    [/acceleration (?:due to|of) gravity|value of g\b|gravity on earth/, "Standard gravity on Earth is **9.81 m/s²** (9.80665 m/s²)."],
    [/avogadro/, "Avogadro's constant is **6.022 × 10²³ per mole**."],
    [/value of pi|what is pi\b|digits of pi/, "π ≈ **3.14159265358979…** (never ends, never repeats)."],
    [/boiling point of water/, "Water boils at **100 °C (212 °F)** at standard sea-level pressure."],
    [/freezing point of water|water freeze/, "Water freezes at **0 °C (32 °F)** at standard pressure."],
    [/absolute zero/, "Absolute zero is **−273.15 °C** (−459.67 °F, 0 kelvin)."],
    [/chemical formula (?:of|for) (?:water)|formula (?:of|for) water/, "Water is **H₂O**."],
    [/chemical formula (?:of|for) (?:carbon dioxide|co2)|formula (?:of|for) carbon dioxide/, "Carbon dioxide is **CO₂**."],
    [/chemical formula (?:of|for) (?:salt|table salt|sodium chloride)|formula (?:of|for) (?:salt|sodium chloride)/, "Table salt (sodium chloride) is **NaCl**."],
    [/chemical formula (?:of|for) (?:glucose)/, "Glucose is **C₆H₁₂O₆**."],
    [/powerhouse of the cell/, "The **mitochondria** are the powerhouse of the cell."],
    [/photosynthesis (?:equation|formula)|equation (?:for|of) photosynthesis/, "6CO₂ + 6H₂O + light energy → C₆H₁₂O₆ + 6O₂."],
    [/how many (?:planets|planets are there)/, "There are **8 planets**: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune."],
    [/(?:order|list) of (?:the )?planets|planets in (?:order|the solar system)/, "In order from the Sun: **Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune**."],
    [/^(?:which|what) planet is (?:the )?(?:largest|biggest)(?: in the solar system)?$/, "**Jupiter** is the largest planet in the Solar System."],
    [/^(?:which|what) planet is (?:the )?smallest(?: in the solar system)?$/, "**Mercury** is the smallest planet in the Solar System."],
    [/^(?:which|what) planet is (?:the )?hottest(?: in the solar system)?$/, "**Venus** is the hottest planet (about 465 °C) thanks to its thick CO₂ atmosphere."],
    [/^(?:which|what) planet is (?:the )?(?:closest|nearest) to the sun$/, "**Mercury** is the closest planet to the Sun."],
    [/^(?:what is |which is )?(?:the )?(?:largest|biggest) planet(?: in the solar system)?$/, "**Jupiter** is the largest planet in the Solar System."],
    [/^(?:what is |which is )?(?:the )?smallest planet(?: in the solar system)?$/, "**Mercury** is the smallest planet in the Solar System."],
    [/closest planet to the sun|nearest planet to the sun/, "**Mercury** is the closest planet to the Sun."],
    [/^(?:what is |which is )?(?:the )?hottest planet(?: in the solar system)?$/, "**Venus** is the hottest planet (about 465 °C) thanks to its thick CO₂ atmosphere."],
    [/red planet/, "**Mars** is called the Red Planet."],
    [/how many bones.*(?:human|body|adult)/, "An adult human has **206 bones**."],
    [/how many chromosomes/, "Humans have **46 chromosomes** (23 pairs)."],
    [/largest organ.*(?:human|body)/, "The **skin** is the body's largest organ."],
    [/how many (?:continents)/, "There are **7 continents**: Africa, Antarctica, Asia, Australia/Oceania, Europe, North America, South America."],
    [/how many (?:oceans)/, "There are **5 oceans**: Pacific, Atlantic, Indian, Southern and Arctic."],
    [/^(?:what is |which is )?(?:the )?(?:largest|biggest) ocean(?: in the world| on earth)?$/, "The **Pacific Ocean** is the largest."],
    [/^(?:what is |which is )?(?:the )?longest river(?: in the world| on earth)?$/, "The **Nile** (about 6,650 km) is traditionally the longest; the Amazon is the largest by volume and some measurements put it longer."],
    [/^(?:what is |which is )?(?:the )?(?:tallest|highest) mountain(?: in the world| on earth)?$/, "**Mount Everest** (8,849 m / 29,032 ft) is the highest mountain above sea level."],
    [/^(?:what is |which is )?(?:the )?(?:largest|biggest) country(?: in the world| by area)?$/, "**Russia** is the largest country by area."],
    [/^(?:what is |which is )?(?:the )?smallest country(?: in the world| by area)?$/, "**Vatican City** is the smallest country by area."],
    [/^(?:what is |which is )?(?:the )?(?:most populous country|country with the (?:most|largest) (?:people|population))(?: in the world)?$/, "**India** and **China** have the largest populations (each about 1.4 billion); India has been the most populous since 2023."],
    [/^(?:what is |which is )?(?:the )?(?:largest|biggest) desert(?: in the world)?$/, "**Antarctica** is the largest desert; the largest hot desert is the Sahara."],
    [/how many (?:days in a|days are in a) (?:leap )?year/, "A year has **365 days**, or **366** in a leap year."],
    [/how many (?:minutes) (?:in|are in) a day/, "**1,440** minutes in a day."],
    [/how many seconds (?:in|are in) an? hour/, "**3,600** seconds in an hour."],
    [/how many (?:centimetres|centimeters|cm) (?:in|are in) an? (?:inch)/, "**2.54 cm** in an inch."],
    [/how many (?:feet|ft) (?:in|are in) a (?:mile)/, "**5,280 feet** in a mile."],
    [/how many (?:kilometres|kilometers|km) (?:in|are in) a (?:mile)/, "**1.609 km** in a mile."],
    [/how many (?:ounces|oz) (?:in|are in) a (?:pound|lb)/, "**16 ounces** in a pound."],
    [/how many (?:players) .*(?:football|soccer) team/, "A football (soccer) team has **11 players** on the pitch."],
    [/how many (?:players) .*rugby union/, "A rugby union team has **15 players**; rugby league has 13."],
    [/how many (?:players) .*basketball/, "**5 players** per side on court in basketball."],
    [/how many (?:players) .*cricket/, "**11 players** per side in cricket."],
    [/how many (?:strings) .*guitar/, "A standard guitar has **6 strings**."],
    [/how many (?:keys) .*piano/, "A standard piano has **88 keys** (52 white, 36 black)."],
    [/how many (?:letters) .*alphabet/, "The English alphabet has **26 letters**."],
    [/how many (?:sides) .*(?:hexagon)/, "A hexagon has **6 sides**."],
    [/how many (?:sides) .*(?:octagon)/, "An octagon has **8 sides**."],
    [/how many (?:wives) .*henry (?:viii|8)/, "Henry VIII had **six wives**: Catherine of Aragon (divorced), Anne Boleyn (beheaded), Jane Seymour (died), Anne of Cleves (divorced), Catherine Howard (beheaded), Catherine Parr (survived)."],
    [/who wrote (?:romeo and juliet|hamlet|macbeth|othello|king lear|a midsummer night'?s dream|the tempest)/, "That is by **William Shakespeare**."],
    [/who wrote (?:pride and prejudice|emma|sense and sensibility|persuasion)/, "That is by **Jane Austen**."],
    [/who wrote (?:1984|nineteen eighty-four|animal farm)/, "That is by **George Orwell**."],
    [/who wrote (?:great expectations|oliver twist|a christmas carol|david copperfield|a tale of two cities)/, "That is by **Charles Dickens**."],
    [/who wrote (?:harry potter)/, "**J. K. Rowling** wrote the Harry Potter books."],
    [/who wrote (?:the hobbit|the lord of the rings)/, "**J. R. R. Tolkien**."],
    [/who wrote (?:to kill a mockingbird)/, "**Harper Lee**."],
    [/who wrote (?:frankenstein)/, "**Mary Shelley**."],
    [/who wrote (?:pride and prejudice)/, "**Jane Austen**."],
    [/who painted the mona lisa/, "**Leonardo da Vinci** (c. 1503–1519)."],
    [/who painted (?:the starry night|sunflowers)/, "**Vincent van Gogh**."],
    [/who painted (?:the sistine chapel)/, "**Michelangelo** (1508–1512)."],
    [/who composed (?:the )?(?:fifth|5th) symphony|who composed (?:ode to joy|moonlight sonata)/, "**Ludwig van Beethoven**."],
    [/who (?:discovered|developed) (?:the )?(?:theory of )?(?:relativity)/, "**Albert Einstein** (special relativity 1905, general relativity 1915)."],
    [/who discovered gravity|who (?:formulated|discovered) (?:the )?(?:laws? of )?(?:motion|universal gravitation)/, "**Isaac Newton** formulated the law of universal gravitation and the laws of motion (published 1687)."],
    [/who invented the (?:telephone)/, "**Alexander Graham Bell** is credited (patent 1876)."],
    [/who invented the (?:light ?bulb|lightbulb)/, "**Thomas Edison** developed the first practical incandescent bulb (1879); Joseph Swan independently invented one in Britain."],
    [/who invented the (?:world wide web|www)/, "**Tim Berners-Lee** (1989–1991, at CERN)."],
    [/who invented (?:the )?(?:printing press)/, "**Johannes Gutenberg** (c. 1440)."],
    [/who discovered penicillin/, "**Alexander Fleming** (1928)."],
    [/who discovered america|who (?:found|reached) (?:the )?(?:americas)/, "**Christopher Columbus** reached the Caribbean in 1492 (Norse explorers such as Leif Erikson had reached North America around 1000 AD)."],
    [/first (?:person|man) (?:on|to walk on) the moon/, "**Neil Armstrong**, on 20 July 1969 (Apollo 11)."],
    [/first (?:woman) in space/, "**Valentina Tereshkova** (USSR, 1963)."],
    [/first (?:person|man) in space/, "**Yuri Gagarin** (USSR, 12 April 1961)."],
    [/first (?:woman|female) prime minister of (?:the )?(?:uk|britain|united kingdom)$/, "**Margaret Thatcher** (1979)."],
    [/when did (?:world war (?:1|i|one)|ww1|wwi) (?:start|begin)/, "World War I began on **28 July 1914**."],
    [/when did (?:world war (?:1|i|one)|ww1|wwi) end/, "World War I ended on **11 November 1918** (Armistice)."],
    [/when did (?:world war (?:2|ii|two)|ww2|wwii) (?:start|begin)/, "World War II began on **1 September 1939** (Germany invaded Poland; Britain declared war 3 September)."],
    [/when did (?:world war (?:2|ii|two)|ww2|wwii) end/, "World War II ended in 1945: **8 May** (VE Day, Europe) and **2 September** (Japan's surrender)."],
    [/when was d-?day|when was the d-?day landings?/, "D-Day was **6 June 1944** (Normandy landings)."],
    [/(?:when|what year) (?:was the )?battle of hastings/, "The Battle of Hastings was in **1066** (14 October)."],
    [/(?:when|what year) (?:was the )?magna carta/, "Magna Carta was sealed in **1215** (15 June) by King John."],
    [/(?:when|what year) (?:was the )?great fire of london/, "The Great Fire of London was in **1666** (2–6 September)."],
    [/(?:when|what year) (?:was the )?spanish armada/, "The Spanish Armada was defeated in **1588**."],
    [/(?:when|what year) (?:was the )?battle of waterloo/, "The Battle of Waterloo was on **18 June 1815**."],
    [/(?:when|what year) (?:was the )?battle of trafalgar/, "The Battle of Trafalgar was on **21 October 1805**."],
    [/(?:when|what year) (?:was the )?gunpowder plot/, "The Gunpowder Plot was in **1605** (5 November)."],
    [/(?:when|what year) (?:did the )?titanic (?:sink|sank)/, "The Titanic sank on **15 April 1912**."],
    [/(?:when|what year) (?:was the )?french revolution/, "The French Revolution began in **1789**."],
    [/(?:when|what year) (?:did the )?berlin wall (?:fall|come down)/, "The Berlin Wall fell on **9 November 1989**."],
    [/(?:when|what year) (?:was the )?(?:us )?declaration of independence/, "The US Declaration of Independence was adopted on **4 July 1776**."],
    [/(?:when|what year) (?:did )?(?:the )?(?:russian revolution)/, "The Russian Revolution took place in **1917**."],
    [/(?:when|what year) (?:did )?(?:the )?(?:wall street crash)/, "The Wall Street Crash was in **October 1929**."],
    [/(?:when|what year) (?:was )?(?:9\/11|september 11)/, "The 9/11 attacks were on **11 September 2001**."],
    [/(?:when|what year) (?:was )?(?:the )?brexit (?:referendum|vote)/, "The Brexit referendum was on **23 June 2016**; the UK left the EU on **31 January 2020**."],
    [/(?:when|what year) (?:did )?(?:queen )?elizabeth (?:ii|2|the second) die/, "Queen Elizabeth II died on **8 September 2022** after reigning since 1952."],
    [/(?:when|what year) (?:was )?(?:king )?charles (?:iii|3) (?:crowned|coronation)/, "King Charles III's coronation was on **6 May 2023** (he became king on 8 September 2022)."],
    [/(?:when|what year) (?:was )?(?:the )?moon landing/, "The first Moon landing (Apollo 11) was on **20 July 1969**."],
    [/capital of (?:the )?(?:uk|united kingdom)/, "The capital of the UK is **London**."],
    [/currency of (?:the )?(?:uk|united kingdom|britain|england)/, "The UK currency is the **pound sterling (£, GBP)**."],
    [/currency of (?:the )?(?:us|usa|united states|america)/, "The US currency is the **US dollar ($, USD)**."],
    [/currency of japan/, "Japan's currency is the **yen (¥, JPY)**."],
    [/currency of (?:the )?(?:eu|eurozone|europe|france|germany|spain|italy)/, "The euro (€, EUR) is the currency of the eurozone, including France, Germany, Spain and Italy."],
    [/how many (?:countries) .*(?:in the )?(?:uk|united kingdom)|countries (?:make up|are in) (?:the )?(?:uk|united kingdom)/, "The UK has **four countries**: England, Scotland, Wales and Northern Ireland."],
    [/how many (?:member )?(?:states|countries) .*(?:eu|european union)/, "The EU has **27 member states** (since the UK left in 2020)."],
    [/how many (?:states) .*(?:usa|united states|america|us)\b/, "The USA has **50 states**."],
    [/how many (?:days) .*(?:february)/, "February has **28 days**, or **29** in a leap year."],
    [/^what is the (?:largest|biggest) (?:mammal|animal)(?: in the world| on earth)?$/, "The **blue whale** is the largest animal ever known."],
    [/^(?:what is |which is )?(?:the )?fastest land animal(?: in the world)?$/, "The **cheetah** (up to about 100 km/h)."],
    [/^(?:what is |which is )?(?:the )?tallest animal(?: in the world)?$/, "The **giraffe**."],
    [/what (?:gas|element) do (?:plants|humans) (?:breathe|need|absorb)/, "Plants absorb **carbon dioxide (CO₂)**; humans need **oxygen (O₂)**."],
    [/what is the (?:most abundant|commonest) gas in (?:the )?(?:earth'?s )?atmosphere/, "**Nitrogen**, about 78% of the atmosphere (oxygen is about 21%)."],
    [/hardest (?:natural )?(?:substance|material|mineral)/, "**Diamond** is the hardest natural mineral (10 on the Mohs scale)."],
    [/(?:what is )?(?:the )?pythagoras'?s? (?:theorem)|pythagorean theorem/, "In a right-angled triangle, **a² + b² = c²**, where c is the hypotenuse."],
    [/(?:what is )?(?:the )?(?:quadratic formula)/, "For ax² + bx + c = 0: **x = (−b ± √(b² − 4ac)) / 2a**."],
    [/(?:what is )?(?:the )?area of a circle|formula for the area of a circle/, "Area of a circle = **πr²**; circumference = **2πr**."],
    [/(?:what is )?(?:the )?(?:formula for )?(?:the )?area of a triangle/, "Area of a triangle = **½ × base × height**."],
    [/(?:what is )?(?:the )?(?:formula for )?(?:the )?(?:volume of a sphere)/, "Volume of a sphere = **(4/3)πr³**."],
    [/(?:what is )?(?:the )?(?:equation )?(?:for )?(?:newton'?s )?(?:second law)/, "Newton's second law: **F = ma** (force = mass × acceleration)."],
    [/e\s*=\s*mc|einstein'?s? (?:famous )?equation/, "**E = mc²**: energy equals mass times the speed of light squared."],
    [/(?:what is )?(?:ohm'?s law)/, "Ohm's law: **V = IR** (voltage = current × resistance)."],
    [/(?:what is )?(?:the )?(?:speed|velocity) formula|formula for speed/, "**Speed = distance ÷ time**."],
    [/who is the (?:author|writer) of (?:the )?bible/, "The Bible is a collection of texts by many authors over centuries."],
    [/what language (?:is spoken|do they speak) in (?:brazil)/, "**Portuguese**."],
    [/what language (?:is spoken|do they speak) in (?:austria|switzerland)/, "Austria: **German**. Switzerland: German, French, Italian and Romansh."],
    [/most spoken language|most widely spoken language/, "By total speakers **English** is largest (about 1.5 billion); by native speakers, **Mandarin Chinese**."]
  ];

  function roman(q) {
    var m = q.match(/^(?:what is )?(\d{1,4}) in roman numerals$/i) || q.match(/^convert (\d{1,4}) to roman(?: numerals)?$/i);
    if (m) {
      var n = +m[1]; if (n < 1 || n > 3999) return null;
      var v = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]], o = "", k = n;
      v.forEach(function (p) { while (k >= p[0]) { o += p[1]; k -= p[0]; } });
      return ans(n + " in Roman numerals is **" + o + "**.");
    }
    m = q.match(/^(?:what is )?([MDCLXVI]{1,15}) in (?:numbers|digits|arabic|decimal)$/);
    if (m) {
      var map = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 }, s = m[1], t = 0;
      for (var i = 0; i < s.length; i++) { var a = map[s[i]], b = map[s[i + 1]] || 0; t += a < b ? -a : a; }
      return ans(s + " is **" + t + "**.");
    }
    return null;
  }

  // Extra data modules (offline-facts-*.js) register lookup functions: fn(q, low, plain) -> {text, model} | null
  var extras = [];
  // plain(): lower-case, strip filler like "what is the", "tell me", punctuation, so "What's the capital of France??" == "capital of france".
  function plain(q) {
    return String(q || "").toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/[?!.,;:"]/g, " ")
      .replace(/^(?:hey |hi |please |ok |so )+/, "").replace(/^(?:can|could) you (?:please )?(?:tell|show) me /, "").replace(/^(?:tell me|do you know|i want to know|i need to know|quick question)[, ]+/, "")
      .replace(/^(?:what|which|who)(?:'s|s| is| are| was| were)\s+/, function (m) { return /^(?:what|which|who)(?:'s|s| is| are)/.test(m) ? "" : m; })
      .replace(/\s+/g, " ").trim();
  }
  // Common typos / chat spellings, so "wat is the capitol of frnace" still hits an exact answer.
  var TYPOS = { capitol: "capital", capitals: "capital", wat: "what", wut: "what", wot: "what", whats: "what's", wich: "which", whch: "which", wen: "when", wher: "where", wheres: "where's", whos: "who's", wo: "who", hw: "how", hou: "how", mny: "many", managment: "management", teh: "the", thw: "the", abaut: "about", wich: "which", winer: "winner", wone: "won", wom: "won", wno: "who", wasnt: "wasn't", ww2: "world war 2", ww1: "world war 1", uk: "uk", sqaure: "square", squre: "square", sqrt: "square root", presidnet: "president", presidant: "president", minster: "minister", frnace: "france", frence: "france", germnay: "germany", itlay: "italy", spian: "spain", amercia: "america", austrailia: "australia", austraila: "australia", japn: "japan", chian: "china", brazl: "brazil", canda: "canada", egpyt: "egypt", rusia: "russia", rusian: "russian", newtons: "newton's", einstien: "einstein", shakespear: "shakespeare", shakespere: "shakespeare", churchil: "churchill", napolean: "napoleon", worldcup: "world cup", olympcs: "olympics", premeir: "premier", premier_league: "premier league" };
  function fixTypos(q) { return q.replace(/[A-Za-z_']+/g, function (w) { var k = w.toLowerCase(); return Object.prototype.hasOwnProperty.call(TYPOS, k) && TYPOS[k] !== k ? TYPOS[k] : w; }); }
  function lookup(raw) {
    var r0 = lookup1(raw); if (r0) return r0;
    var fixed = fixTypos(String(raw || "")); if (fixed !== String(raw || "")) return lookup1(fixed);
    return null;
  }
  function lookup1(raw) {
    var q = norm(raw); if (!q || q.length > 140) return null;
    var r = elements(q) || leaders(q) || events(q) || roman(q);
    if (r) return r;
    var low = q.toLowerCase(), pl = plain(q);
    for (var j = 0; j < extras.length; j++) { try { r = extras[j](q, low, pl); } catch (e) { r = null; } if (r) return r; }
    for (var i = 0; i < QA.length; i++) if (QA[i][0].test(low)) return ans(QA[i][1]);
    return null;
  }
  G.EzerFacts = { lookup: lookup, fix: fixTypos, extend: function (fn) { extras.push(fn); }, ans: ans, plain: plain, cap: cap, _count: function () { return QA.length + EL.length + US.length + UK.length + Object.keys(OLYMPICS).length + Object.keys(EUROS).length; } };
})(typeof window !== "undefined" ? window : globalThis);
