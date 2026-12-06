/* Ezer Offline Quick Facts: history (monarchs, events, wars) and famous people. Exact answers, no AI. */
(function (G) {
  "use strict";
  var F = G.EzerFacts; if (!F) return;
  var A = F.ans;

  // ---- English / British monarchs: name, from, to ----
  var MON = [["William I (the Conqueror)", 1066, 1087], ["William II (Rufus)", 1087, 1100], ["Henry I", 1100, 1135], ["Stephen", 1135, 1154], ["Henry II", 1154, 1189], ["Richard I (the Lionheart)", 1189, 1199], ["John", 1199, 1216], ["Henry III", 1216, 1272], ["Edward I", 1272, 1307], ["Edward II", 1307, 1327], ["Edward III", 1327, 1377], ["Richard II", 1377, 1399], ["Henry IV", 1399, 1413], ["Henry V", 1413, 1422], ["Henry VI", 1422, 1461], ["Edward IV", 1461, 1483], ["Henry VI (restored)", 1470, 1471], ["Edward V", 1483, 1483], ["Richard III", 1483, 1485], ["Henry VII", 1485, 1509], ["Henry VIII", 1509, 1547], ["Edward VI", 1547, 1553], ["Lady Jane Grey (nine days, 1553)", 1553, 1553], ["Mary I", 1553, 1558], ["Elizabeth I", 1558, 1603], ["James I (James VI of Scotland)", 1603, 1625], ["Charles I", 1625, 1649], ["Charles II", 1660, 1685], ["James II", 1685, 1688], ["William III and Mary II", 1689, 1702], ["Anne", 1702, 1714], ["George I", 1714, 1727], ["George II", 1727, 1760], ["George III", 1760, 1820], ["George IV", 1820, 1830], ["William IV", 1830, 1837], ["Victoria", 1837, 1901], ["Edward VII", 1901, 1910], ["George V", 1910, 1936], ["Edward VIII (abdicated)", 1936, 1936], ["George VI", 1936, 1952], ["Elizabeth II", 1952, 2022], ["Charles III", 2022, 0]];
  function monarchs(pl, low) {
    var m = pl.match(/^who was (?:the )?(?:king|queen|monarch|king or queen|ruler) (?:of (?:england|britain|the uk|the united kingdom|great britain) )?(?:in|during|at) (?:the year )?(\d{4})$/) || pl.match(/^who (?:ruled|reigned|was on the throne) (?:england |britain |the uk )?(?:in|during) (\d{4})$/);
    if (m) {
      var y = +m[1]; if (y < 1066 || y > 2025) return null;
      var hit = MON.filter(function (k) { return y >= k[1] && (k[2] === 0 || y <= k[2]); });
      if (!hit.length) { if (y > 1649 && y < 1660) return A("In " + y + " England had no monarch: it was the **Commonwealth / Protectorate** (Oliver Cromwell was Lord Protector 1653–1658)."); return null; }
      return A("Monarch in " + y + ": **" + hit.map(function (h) { return h[0]; }).join("** / **") + "**" + (hit.length > 1 ? " (the throne changed hands that year)." : "."));
    }
    if (/^(?:how long|how many years) (?:did|was) (?:queen )?victoria (?:reign|on the throne|queen)(?: for)?$/.test(pl)) return A("Queen Victoria reigned for **63 years and 216 days** (20 June 1837 – 22 January 1901).");
    if (/^(?:how long|how many years) (?:did|was) (?:queen )?elizabeth (?:ii|2|the second) (?:reign|on the throne|queen)(?: for)?$/.test(pl)) return A("Queen Elizabeth II reigned for **70 years and 214 days** (6 February 1952 – 8 September 2022), the longest of any British monarch.");
    m = pl.match(/^(?:when|what years?|how long) (?:did|was) (?:king |queen )?(william (?:the conqueror|i|ii|iii)|henry (?:i|ii|iii|iv|v|vi|vii|viii|1|2|3|4|5|6|7|8)|edward (?:i|ii|iii|iv|v|vi|vii|viii)|richard (?:i|ii|iii)|elizabeth (?:i|ii|1|2)|victoria|charles (?:i|ii|iii)|george (?:i|ii|iii|iv|v|vi)|james (?:i|ii)|mary (?:i|ii)|anne|stephen|john) (?:reign|rule)(?: for| as king| as queen)?$/);
    if (m) {
      var nm = m[1].replace(/\b1\b/, "i").replace(/\b2\b/, "ii").replace(/\b3\b/, "iii").replace(/\b4\b/, "iv").replace(/\b5\b/, "v").replace(/\b6\b/, "vi").replace(/\b7\b/, "vii").replace(/\b8\b/, "viii").replace("william the conqueror", "william i");
      for (var i = 0; i < MON.length; i++) if (MON[i][0].toLowerCase().replace(/ \(.*$/, "") === nm || (nm === "victoria" && MON[i][0] === "Victoria")) {
        var k = MON[i], yrs = k[2] ? (k[2] - k[1]) : null; return A("**" + k[0].replace(/ \(.*$/, "") + "** reigned from **" + k[1] + "** to **" + (k[2] || "the present") + "**" + (yrs ? " (about " + yrs + " year" + (yrs === 1 ? "" : "s") + ")." : "."));
      }
    }
    if (/^(?:the )?(?:tudor|tudors)(?: monarchs| kings and queens)?$/.test(pl) || /^who were the tudors?(?: monarchs)?$/.test(pl) || /^list (?:of )?(?:the )?tudor monarchs$/.test(pl)) return A("The Tudor monarchs (1485–1603): **Henry VII, Henry VIII, Edward VI, Lady Jane Grey (9 days), Mary I, Elizabeth I**.");
    if (/^who were the stuarts?(?: monarchs)?$/.test(pl) || /^(?:the )?stuart monarchs$/.test(pl)) return A("The Stuart monarchs (1603–1714): **James I, Charles I, (Commonwealth 1649–60), Charles II, James II, William III & Mary II, Anne**.");
    if (/^(?:the )?longest[- ]reigning (?:british |english )?monarch$/.test(pl)) return A("**Queen Elizabeth II** (70 years, 214 days), ahead of Queen Victoria (63 years, 216 days).");
    if (/^who (?:was|is) (?:the )?(?:king|queen) (?:before|preceding) (?:king )?charles (?:iii|3)$/.test(pl)) return A("**Queen Elizabeth II** reigned before King Charles III.");
    if (/^who (?:was|is) (?:the )?(?:king|queen) after (?:queen )?elizabeth (?:ii|2|the second)$/.test(pl)) return A("**King Charles III** succeeded Queen Elizabeth II on 8 September 2022.");
    return null;
  }

  // ---- Events & periods: [keyword regex, answer] (matched only for "when/what year/what date" questions) ----
  var EV = [
    [/roman invasion of britain|romans? (?:invade|invaded|invasion|came|arrive)/, "The Roman conquest of Britain began in **AD 43** under Emperor Claudius."],
    [/boudicca|boudica/, "Boudicca's revolt against the Romans was in about **AD 60–61**."],
    [/hadrian'?s wall/, "Hadrian's Wall was begun in **AD 122** under Emperor Hadrian."],
    [/romans? (?:leave|left) britain/, "Roman rule in Britain ended around **AD 410**."],
    [/lindisfarne|first viking raid/, "The Viking raid on Lindisfarne was in **AD 793**."],
    [/alfred the great/, "Alfred the Great was King of Wessex **871–899**."],
    [/norman conquest|battle of hastings/, "The Norman Conquest: the Battle of Hastings was on **14 October 1066**."],
    [/domesday/, "The Domesday Book was compiled in **1086**."],
    [/magna carta/, "Magna Carta was sealed on **15 June 1215** at Runnymede."],
    [/bannockburn/, "The Battle of Bannockburn was on **23–24 June 1314**."],
    [/black death/, "The Black Death reached England in **1348**."],
    [/hundred years'? war/, "The Hundred Years' War lasted from **1337 to 1453**."],
    [/peasants'? revolt/, "The Peasants' Revolt was in **1381** (Wat Tyler)."],
    [/agincourt/, "The Battle of Agincourt was on **25 October 1415**."],
    [/wars? of the roses/, "The Wars of the Roses lasted roughly **1455–1487**."],
    [/(?:battle of )?bosworth/, "The Battle of Bosworth Field was on **22 August 1485** (Richard III died; Henry Tudor became Henry VII)."],
    [/flodden/, "The Battle of Flodden was on **9 September 1513**."],
    [/act of supremacy|break with rome|church of england (?:was )?(?:founded|created|formed)/, "Henry VIII's Act of Supremacy (making him head of the Church of England) was in **1534**."],
    [/dissolution of the monasteries/, "The Dissolution of the Monasteries took place **1536–1541**."],
    [/spanish armada|armada/, "The Spanish Armada was defeated in **1588**."],
    [/gunpowder plot/, "The Gunpowder Plot was on **5 November 1605** (Guy Fawkes)."],
    [/mayflower/, "The Mayflower sailed to America in **1620**."],
    [/english civil war|civil war in england/, "The English Civil War ran from **1642 to 1651**."],
    [/execution of charles i|charles i (?:was )?executed|charles i (?:was )?beheaded/, "Charles I was executed on **30 January 1649**."],
    [/restoration/, "The Restoration of the monarchy (Charles II) was in **1660**."],
    [/great plague/, "The Great Plague of London was in **1665**."],
    [/great fire of london/, "The Great Fire of London was **2–6 September 1666**."],
    [/glorious revolution/, "The Glorious Revolution was in **1688**."],
    [/act of union.*scotland|union of (?:the )?crowns|acts? of union 1707|union with scotland/, "The Act of Union joining England and Scotland as Great Britain was in **1707** (the Crowns were united in 1603)."],
    [/culloden/, "The Battle of Culloden was on **16 April 1746**."],
    [/industrial revolution/, "The Industrial Revolution in Britain ran roughly **1760–1840**."],
    [/american revolutionary war|american war of independence|american revolution/, "The American Revolutionary War lasted **1775–1783**."],
    [/declaration of independence/, "The US Declaration of Independence was adopted on **4 July 1776**."],
    [/french revolution/, "The French Revolution began in **1789**."],
    [/trafalgar/, "The Battle of Trafalgar was on **21 October 1805** (Nelson died)."],
    [/napoleonic wars/, "The Napoleonic Wars ran from **1803 to 1815**."],
    [/waterloo/, "The Battle of Waterloo was on **18 June 1815**."],
    [/peterloo/, "The Peterloo Massacre was on **16 August 1819**."],
    [/slave trade act|abolition of (?:the )?slave trade/, "Britain abolished the slave trade in **1807** (Slave Trade Act)."],
    [/abolition of slavery|slavery abolition act/, "The Slavery Abolition Act (British Empire) was passed in **1833**."],
    [/great reform act|reform act 1832/, "The Great Reform Act was passed in **1832**."],
    [/great exhibition/, "The Great Exhibition was held in **1851** at the Crystal Palace."],
    [/crimean war/, "The Crimean War was **1853–1856**."],
    [/american civil war|us civil war/, "The American Civil War lasted **1861–1865**."],
    [/emancipation proclamation/, "Lincoln's Emancipation Proclamation was issued on **1 January 1863**."],
    [/boer war/, "The Second Boer War was **1899–1902**."],
    [/suffragettes?(?: founded| formed| began)?|wspu/, "The Suffragettes' WSPU was founded in **1903** by Emmeline Pankhurst."],
    [/wright brothers|first powered flight/, "The Wright brothers made the first powered flight on **17 December 1903**."],
    [/titanic/, "The Titanic sank on **15 April 1912**."],
    [/world war (?:1|i|one) (?:start|began|begin)|ww1 (?:start|began)|wwi (?:start|began)/, "World War I began on **28 July 1914**."],
    [/world war (?:1|i|one) (?:end|ended)|ww1 end|wwi end|armistice/, "World War I ended on **11 November 1918** (Armistice)."],
    [/world war (?:1|i|one)|ww1|wwi|first world war|great war/, "World War I lasted **1914–1918**."],
    [/gallipoli/, "The Gallipoli campaign was **1915–1916**."],
    [/(?:battle of )?(?:the )?somme/, "The Battle of the Somme was **1 July – 18 November 1916**."],
    [/russian revolution/, "The Russian Revolution took place in **1917** (February and October)."],
    [/women'?s? (?:got|gained|won) the vote|votes? for women|women'?s suffrage/, "Some British women over 30 gained the vote in **1918**; all women over 21 in **1928**."],
    [/general strike/, "The UK General Strike was in **May 1926**."],
    [/wall street crash|great depression/, "The Wall Street Crash was in **October 1929**; the Great Depression followed through the 1930s."],
    [/hitler (?:became|came to power)|rise of hitler/, "Hitler became German Chancellor on **30 January 1933**."],
    [/world war (?:2|ii|two) (?:start|began|begin)|ww2 (?:start|began)|wwii (?:start|began)/, "World War II began on **1 September 1939** (Britain declared war on 3 September)."],
    [/world war (?:2|ii|two) (?:end|ended)|ww2 end|wwii end|ve day/, "World War II ended in **1945**: VE Day 8 May (Europe) and VJ Day 15 August / 2 September (Japan)."],
    [/world war (?:2|ii|two)|ww2|wwii|second world war/, "World War II lasted **1939–1945**."],
    [/dunkirk/, "The Dunkirk evacuation was **26 May – 4 June 1940**."],
    [/battle of britain/, "The Battle of Britain was **July–October 1940**."],
    [/the blitz|blitz/, "The Blitz bombing campaign ran from **September 1940 to May 1941**."],
    [/pearl harbou?r/, "The attack on Pearl Harbor was on **7 December 1941**."],
    [/stalingrad/, "The Battle of Stalingrad was **August 1942 – February 1943**."],
    [/d-?day|normandy landings/, "D-Day was **6 June 1944**."],
    [/hiroshima/, "Hiroshima was bombed on **6 August 1945**."],
    [/nagasaki/, "Nagasaki was bombed on **9 August 1945**."],
    [/\bnhs\b|national health service/, "The NHS was founded on **5 July 1948**."],
    [/indian independence|india (?:got|gained|became) independen/, "India became independent on **15 August 1947**."],
    [/state of israel|israel (?:was )?(?:founded|created|established)/, "The State of Israel was declared on **14 May 1948**."],
    [/korean war/, "The Korean War was **1950–1953**."],
    [/queen elizabeth (?:ii|2|the second)'?s? coronation|elizabeth ii (?:was )?crowned/, "Queen Elizabeth II's coronation was on **2 June 1953**."],
    [/suez crisis/, "The Suez Crisis was in **1956**."],
    [/cuban missile crisis/, "The Cuban Missile Crisis was in **October 1962**."],
    [/jfk (?:was )?(?:assassinated|killed|shot)|kennedy (?:was )?(?:assassinated|killed|shot)/, "President Kennedy was assassinated on **22 November 1963**."],
    [/i have a dream/, "Martin Luther King's 'I Have a Dream' speech was on **28 August 1963**."],
    [/vietnam war/, "The Vietnam War ran from about **1955 to 1975**."],
    [/moon landing|apollo 11/, "Apollo 11 landed on the Moon on **20 July 1969**."],
    [/winter of discontent/, "The Winter of Discontent was **1978–79**."],
    [/falklands war|falklands/, "The Falklands War was **2 April – 14 June 1982**."],
    [/miners'? strike/, "The UK miners' strike was **1984–85**."],
    [/chernobyl/, "The Chernobyl disaster was on **26 April 1986**."],
    [/berlin wall (?:fell|fall|came down|opened)/, "The Berlin Wall fell on **9 November 1989**."],
    [/mandela (?:was )?(?:released|freed)/, "Nelson Mandela was released from prison on **11 February 1990**."],
    [/gulf war/, "The Gulf War was **1990–1991**."],
    [/(?:ussr|soviet union) (?:collapsed|dissolved|ended|fell)|collapse of the (?:ussr|soviet union)/, "The Soviet Union dissolved on **26 December 1991**."],
    [/apartheid (?:ended|end)|first democratic election.*south africa/, "South Africa's first democratic election was on **27 April 1994** (apartheid ended)."],
    [/good friday agreement|belfast agreement/, "The Good Friday Agreement was signed on **10 April 1998**."],
    [/euro (?:was )?(?:launched|introduced)|euro notes/, "The euro was launched in **1999** (electronic) and as notes and coins in **2002**."],
    [/9\/11|september 11|twin towers/, "The 9/11 attacks were on **11 September 2001**."],
    [/iraq war|invasion of iraq/, "The invasion of Iraq began on **20 March 2003**."],
    [/7\/7|7 july bombings|london bombings/, "The London bombings were on **7 July 2005**."],
    [/financial crisis|credit crunch|lehman/, "The global financial crisis peaked in **2008** (Lehman Brothers collapsed 15 September 2008)."],
    [/scottish (?:independence )?referendum/, "The Scottish independence referendum was on **18 September 2014** (55% voted No)."],
    [/brexit (?:referendum|vote)|eu referendum/, "The Brexit referendum was on **23 June 2016**; the UK left the EU on **31 January 2020**."],
    [/covid|coronavirus pandemic|pandemic/, "The WHO declared COVID-19 a pandemic on **11 March 2020**; the UK's first national lockdown began on **23 March 2020**."],
    [/queen elizabeth (?:ii|2|the second) (?:died|death)|elizabeth ii (?:died|death)/, "Queen Elizabeth II died on **8 September 2022**."],
    [/(?:king )?charles (?:iii|3)'?s? coronation|charles (?:iii|3) (?:was )?crowned/, "King Charles III's coronation was on **6 May 2023**."],
    [/columbus|1492/, "Columbus first reached the Americas in **1492**."],
    [/fall of constantinople/, "Constantinople fell to the Ottomans on **29 May 1453**."],
    [/reformation|luther'?s? (?:95|ninety)/, "Martin Luther's 95 Theses (start of the Reformation) were published in **1517**."],
    [/renaissance/, "The Renaissance began in Italy in the **14th century** and flourished through the 15th–16th centuries."],
    [/crusades?/, "The Crusades ran from **1095 to 1291** (the First Crusade was 1096–1099)."],
    [/thirty years'? war/, "The Thirty Years' War was **1618–1648**."],
    [/cold war/, "The Cold War lasted from about **1947 to 1991**."]
  ];
  function events(pl) {
    if (!/^(?:when|what year|what date|which year|in what year|in which year|what was the date|date of)\b/.test(pl)) return null;
    var body = pl.replace(/^(?:when|what year|what date|which year|in what year|in which year|what was the date|date of)\s+(?:was |did |were |is |the |of )*/, "");
    for (var i = 0; i < EV.length; i++) if (EV[i][0].test(body)) return A(EV[i][1]);
    return null;
  }

  // ---- People: name | aliases | born-died | description ----
  var P = [
"William Shakespeare|shakespeare|1564–1616|English playwright and poet; wrote Hamlet, Macbeth, Romeo and Juliet and 37-odd plays; associated with the Globe Theatre in London",
"Isaac Newton|newton|1643–1727|English mathematician and physicist; laws of motion, universal gravitation and calculus; Principia Mathematica (1687)",
"Albert Einstein|einstein|1879–1955|German-born physicist; theories of special and general relativity, E = mc²; Nobel Prize in Physics 1921",
"Charles Darwin|darwin|1809–1882|English naturalist; theory of evolution by natural selection, set out in On the Origin of Species (1859)",
"Winston Churchill|churchill|1874–1965|British Prime Minister 1940–45 and 1951–55; led Britain through the Second World War; Nobel Prize in Literature 1953",
"Napoleon Bonaparte|napoleon,napoleon bonaparte|1769–1821|French military leader and Emperor of the French (1804–1814/15); defeated at Waterloo in 1815",
"Cleopatra|cleopatra|69–30 BC|last active ruler of Ptolemaic Egypt; allied with Julius Caesar and Mark Antony",
"Julius Caesar|julius caesar,caesar|100–44 BC|Roman general and dictator; assassinated on the Ides of March (15 March) 44 BC",
"Alexander the Great|alexander the great|356–323 BC|King of Macedon; built an empire stretching from Greece to northwest India",
"Henry VIII|henry viii,henry 8|1491–1547|King of England 1509–1547; married six times and broke with Rome to form the Church of England",
"Elizabeth I|elizabeth i,elizabeth 1,queen elizabeth i|1533–1603|Queen of England 1558–1603; the 'Virgin Queen'; the Spanish Armada was defeated in 1588",
"Queen Victoria|victoria,queen victoria|1819–1901|Queen of the UK 1837–1901 and Empress of India from 1876; gave her name to the Victorian era",
"Mahatma Gandhi|gandhi,mahatma gandhi|1869–1948|Indian independence leader who championed non-violent civil disobedience",
"Nelson Mandela|mandela,nelson mandela|1918–2013|anti-apartheid leader, imprisoned for 27 years; South Africa's first Black president (1994–1999); Nobel Peace Prize 1993",
"Martin Luther King Jr.|martin luther king,mlk,martin luther king jr|1929–1968|American civil rights leader; 'I Have a Dream' speech (1963); Nobel Peace Prize 1964; assassinated in Memphis",
"Abraham Lincoln|lincoln,abraham lincoln|1809–1865|16th US president; led the Union in the Civil War and issued the Emancipation Proclamation; assassinated by John Wilkes Booth",
"George Washington|washington,george washington|1732–1799|first US president (1789–1797) and commander of the Continental Army",
"Marie Curie|marie curie,curie|1867–1934|Polish-French physicist and chemist; pioneered research on radioactivity; won Nobel Prizes in Physics (1903) and Chemistry (1911)",
"Florence Nightingale|florence nightingale,nightingale|1820–1910|founder of modern nursing, famous for her work in the Crimean War",
"Ada Lovelace|ada lovelace,lovelace|1815–1852|mathematician who wrote the first published algorithm for Babbage's Analytical Engine; often called the first computer programmer",
"Alan Turing|alan turing,turing|1912–1954|British mathematician and codebreaker at Bletchley Park; founder of theoretical computer science (Turing machine, Turing test)",
"Tim Berners-Lee|tim berners-lee,berners-lee|born 1955|British computer scientist who invented the World Wide Web (1989)",
"Steve Jobs|steve jobs|1955–2011|co-founder of Apple; helped launch the Macintosh, iPod, iPhone and iPad",
"Bill Gates|bill gates|born 1955|co-founder of Microsoft and later a philanthropist",
"Leonardo da Vinci|leonardo da vinci,leonardo,da vinci|1452–1519|Italian Renaissance polymath; painted the Mona Lisa and The Last Supper",
"Michelangelo|michelangelo|1475–1564|Italian Renaissance sculptor and painter; sculpted David and painted the Sistine Chapel ceiling",
"Wolfgang Amadeus Mozart|mozart|1756–1791|Austrian composer of the Classical era; wrote over 600 works including The Magic Flute",
"Ludwig van Beethoven|beethoven|1770–1827|German composer who bridged the Classical and Romantic eras; wrote nine symphonies despite going deaf",
"Johann Sebastian Bach|bach,js bach,j s bach|1685–1750|German Baroque composer; Brandenburg Concertos, Mass in B minor",
"Vincent van Gogh|van gogh,vincent van gogh|1853–1890|Dutch post-impressionist painter; The Starry Night and Sunflowers",
"Pablo Picasso|picasso,pablo picasso|1881–1973|Spanish artist; co-founder of Cubism; painted Guernica",
"Galileo Galilei|galileo,galileo galilei|1564–1642|Italian astronomer and physicist; telescope observations supported the heliocentric model",
"Nicolaus Copernicus|copernicus|1473–1543|Polish astronomer who proposed that the Earth orbits the Sun",
"Aristotle|aristotle|384–322 BC|Greek philosopher and scientist; student of Plato and tutor of Alexander the Great",
"Plato|plato|c. 428–348 BC|Greek philosopher; wrote The Republic and founded the Academy in Athens",
"Socrates|socrates|c. 470–399 BC|Athenian philosopher known for the Socratic method of questioning; sentenced to death by drinking hemlock",
"Joan of Arc|joan of arc|c. 1412–1431|French heroine who led armies in the Hundred Years' War; burned at the stake aged about 19",
"Genghis Khan|genghis khan|c. 1162–1227|founder of the Mongol Empire, the largest contiguous land empire in history",
"Christopher Columbus|columbus,christopher columbus|1451–1506|Italian explorer who reached the Americas in 1492 sailing for Spain",
"James Cook|captain cook,james cook,cook|1728–1779|British navigator who charted the east coast of Australia (1770) and New Zealand",
"Neil Armstrong|neil armstrong,armstrong|1930–2012|American astronaut; first person to walk on the Moon (20 July 1969)",
"Rosa Parks|rosa parks|1913–2005|American civil rights activist whose refusal to give up her bus seat in 1955 sparked the Montgomery Bus Boycott",
"Emmeline Pankhurst|emmeline pankhurst,pankhurst|1858–1928|British suffragette leader who founded the WSPU in 1903",
"Anne Frank|anne frank|1929–1945|Jewish girl whose diary, written while hiding from the Nazis in Amsterdam, became world famous; she died in Bergen-Belsen",
"Adolf Hitler|hitler,adolf hitler|1889–1945|dictator of Nazi Germany 1933–1945; his invasion of Poland started the Second World War and his regime carried out the Holocaust",
"Joseph Stalin|stalin,joseph stalin|1878–1953|Soviet leader from the mid-1920s until 1953",
"Vladimir Lenin|lenin,vladimir lenin|1870–1924|leader of the Bolshevik Revolution (1917) and first head of the Soviet government",
"Mao Zedong|mao,mao zedong,chairman mao|1893–1976|founder of the People's Republic of China (1949)",
"Margaret Thatcher|thatcher,margaret thatcher|1925–2013|UK Prime Minister 1979–1990 and the first woman to hold the office",
"Pythagoras|pythagoras|c. 570–495 BC|Greek mathematician associated with the Pythagorean theorem",
"Archimedes|archimedes|c. 287–212 BC|Greek mathematician and inventor; principle of buoyancy, the lever",
"Euclid|euclid|c. 300 BC|Greek mathematician, 'father of geometry'; wrote the Elements",
"Michael Faraday|faraday,michael faraday|1791–1867|English scientist who discovered electromagnetic induction and pioneered electrochemistry",
"James Clerk Maxwell|maxwell,james clerk maxwell|1831–1879|Scottish physicist who unified electricity, magnetism and light in his equations",
"Stephen Hawking|hawking,stephen hawking|1942–2018|British theoretical physicist; work on black holes; author of A Brief History of Time",
"Louis Pasteur|pasteur,louis pasteur|1822–1895|French chemist and microbiologist; germ theory, pasteurisation and vaccines",
"Alexander Fleming|fleming,alexander fleming|1881–1955|Scottish scientist who discovered penicillin in 1928",
"Edward Jenner|jenner,edward jenner|1749–1823|English physician who developed the smallpox vaccine (1796)",
"Gregor Mendel|mendel,gregor mendel|1822–1884|Austrian monk and 'father of genetics', known for his pea-plant experiments",
"Sigmund Freud|freud,sigmund freud|1856–1939|Austrian neurologist who founded psychoanalysis",
"Jane Austen|jane austen,austen|1775–1817|English novelist; Pride and Prejudice, Emma, Sense and Sensibility",
"Charles Dickens|dickens,charles dickens|1812–1870|English novelist; Oliver Twist, Great Expectations, A Christmas Carol",
"George Orwell|orwell,george orwell|1903–1950|pen name of Eric Blair; wrote Animal Farm and Nineteen Eighty-Four",
"J. R. R. Tolkien|tolkien,jrr tolkien,j r r tolkien,j.r.r. tolkien|1892–1973|English author of The Hobbit and The Lord of the Rings",
"J. K. Rowling|jk rowling,j k rowling,rowling,j.k. rowling|born 1965|British author of the Harry Potter series",
"Roald Dahl|roald dahl,dahl|1916–1990|British author of Charlie and the Chocolate Factory, Matilda and The BFG",
"Charlotte Brontë|charlotte bronte,charlotte brontë|1816–1855|English novelist; wrote Jane Eyre",
"Emily Brontë|emily bronte,emily brontë|1818–1848|English novelist and poet; wrote Wuthering Heights",
"Mary Shelley|mary shelley|1797–1851|English novelist; wrote Frankenstein (1818)",
"Geoffrey Chaucer|chaucer,geoffrey chaucer|c. 1343–1400|English poet; wrote The Canterbury Tales",
"Homer|homer|c. 8th century BC|ancient Greek epic poet traditionally credited with the Iliad and the Odyssey",
"Dante Alighieri|dante,dante alighieri|1265–1321|Italian poet; wrote the Divine Comedy",
"Leo Tolstoy|tolstoy,leo tolstoy|1828–1910|Russian novelist; War and Peace and Anna Karenina",
"Ernest Hemingway|hemingway,ernest hemingway|1899–1961|American novelist; The Old Man and the Sea; Nobel Prize in Literature 1954",
"Mark Twain|mark twain,twain|1835–1910|pen name of Samuel Clemens; wrote Tom Sawyer and Huckleberry Finn",
"Thomas Edison|edison,thomas edison|1847–1931|American inventor; developed the practical light bulb, phonograph and motion-picture camera",
"Alexander Graham Bell|alexander graham bell,graham bell|1847–1922|Scottish-born inventor credited with the first practical telephone (patent 1876)",
"Nikola Tesla|tesla,nikola tesla|1856–1943|Serbian-American inventor; pioneered alternating-current (AC) electricity",
"Henry Ford|henry ford|1863–1947|American industrialist who introduced the moving assembly line and the Model T",
"Isambard Kingdom Brunel|brunel,isambard kingdom brunel|1806–1859|British engineer; Great Western Railway, Clifton Suspension Bridge, SS Great Britain",
"James Watt|james watt,watt|1736–1819|Scottish engineer who greatly improved the steam engine",
"George Stephenson|george stephenson,stephenson|1781–1848|English engineer, 'father of railways'; built the locomotive Rocket (1829)",
"Charles Babbage|charles babbage,babbage|1791–1871|English mathematician who designed the first mechanical computers",
"Karl Marx|karl marx,marx|1818–1883|German philosopher and economist; co-wrote The Communist Manifesto (1848) and Das Kapital",
"Adam Smith|adam smith|1723–1790|Scottish economist; wrote The Wealth of Nations (1776)",
"René Descartes|descartes,rene descartes,rené descartes|1596–1650|French philosopher famous for 'I think, therefore I am'",
"Immanuel Kant|kant,immanuel kant|1724–1804|German philosopher; Critique of Pure Reason",
"Friedrich Nietzsche|nietzsche,friedrich nietzsche|1844–1900|German philosopher; wrote Thus Spoke Zarathustra",
"John Lennon|john lennon,lennon|1940–1980|co-founder of the Beatles; murdered in New York in 1980",
"Paul McCartney|paul mccartney,mccartney|born 1942|bassist and singer-songwriter of the Beatles",
"Freddie Mercury|freddie mercury|1946–1991|lead singer of Queen; wrote Bohemian Rhapsody",
"Muhammad Ali|muhammad ali,ali|1942–2016|American heavyweight boxing champion known as 'The Greatest'",
"Pelé|pele,pelé|1940–2022|Brazilian footballer who won three World Cups (1958, 1962, 1970)",
"Diego Maradona|maradona,diego maradona|1960–2020|Argentine footballer who captained Argentina to the 1986 World Cup",
"Usain Bolt|usain bolt,bolt|born 1986|Jamaican sprinter; world records of 9.58 s (100 m) and 19.19 s (200 m), both set in 2009",
"Michael Jordan|michael jordan|born 1963|American basketball legend; six NBA titles with the Chicago Bulls",
"Lionel Messi|messi,lionel messi|born 1987|Argentine footballer; won the 2022 World Cup and a record eight Ballon d'Or awards",
"Cristiano Ronaldo|ronaldo,cristiano ronaldo|born 1985|Portuguese footballer; five Ballon d'Or awards and the all-time leading men's international goalscorer",
"Serena Williams|serena williams|born 1981|American tennis player with 23 Grand Slam singles titles",
"Wilbur and Orville Wright|wright brothers,orville wright,wilbur wright|1867–1912 and 1871–1948|American aviation pioneers who made the first powered flight in 1903",
"William Wordsworth|wordsworth,william wordsworth|1770–1850|English Romantic poet; 'I Wandered Lonely as a Cloud'",
"Robert Burns|robert burns,burns,rabbie burns|1759–1796|Scotland's national poet; wrote 'Auld Lang Syne'; Burns Night is 25 January"
  ];
  var byKey = {};
  P.forEach(function (line) { var p = line.split("|"), rec = { name: p[0], years: p[2], desc: p[3] }; p[1].split(",").forEach(function (k) { byKey[k.trim()] = rec; }); });
  function people(low) {
    var t = low.replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim(), m, r;
    if ((m = t.match(/^(?:who (?:was|is|were)|tell me about|who's|whos) (?:the )?(.+)$/)) && (r = byKey[m[1].trim()])) return A("**" + r.name + "** (" + r.years + "): " + r.desc + ".");
    if ((m = t.match(/^when (?:was|is) (.+?) (born|alive)$/)) && (r = byKey[m[1].trim()])) return A("**" + r.name + "**: " + r.years + ".");
    if ((m = t.match(/^when did (.+?) (?:die|live)$/)) && (r = byKey[m[1].trim()])) return A("**" + r.name + "**: " + r.years + ".");
    if ((m = t.match(/^what (?:did|is) (.+?) (?:famous for|known for|do|invent|discover|write)$/)) && (r = byKey[m[1].trim()])) return A("**" + r.name + "** (" + r.years + "): " + r.desc + ".");
    if (/^who (?:were|are) the beatles$/.test(t)) return A("The Beatles (Liverpool, formed 1960): **John Lennon, Paul McCartney, George Harrison and Ringo Starr**.");
    return null;
  }

  F.extend(function (q, low, pl) { return monarchs(pl, low) || events(pl) || people(low); });
})(typeof window !== "undefined" ? window : globalThis);
