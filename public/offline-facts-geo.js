/* Ezer Offline Quick Facts: world geography (countries, US states, provinces). Exact answers, no AI. */
(function (G) {
  "use strict";
  var F = G.EzerFacts; if (!F) return;
  // Name|Capital|Currency|Languages|Continent|aliases (comma separated)
  var C = [
"Afghanistan|Kabul|Afghan afghani|Pashto and Dari|Asia|",
"Albania|Tirana|Albanian lek|Albanian|Europe|",
"Algeria|Algiers|Algerian dinar|Arabic and Berber|Africa|",
"Andorra|Andorra la Vella|euro|Catalan|Europe|",
"Angola|Luanda|kwanza|Portuguese|Africa|",
"Antigua and Barbuda|St. John's|East Caribbean dollar|English|North America|antigua",
"Argentina|Buenos Aires|Argentine peso|Spanish|South America|",
"Armenia|Yerevan|dram|Armenian|Asia|",
"Australia|Canberra|Australian dollar|English|Oceania|",
"Austria|Vienna|euro|German|Europe|",
"Azerbaijan|Baku|manat|Azerbaijani|Asia|",
"The Bahamas|Nassau|Bahamian dollar|English|North America|bahamas",
"Bahrain|Manama|Bahraini dinar|Arabic|Asia|",
"Bangladesh|Dhaka|taka|Bengali|Asia|",
"Barbados|Bridgetown|Barbadian dollar|English|North America|",
"Belarus|Minsk|Belarusian ruble|Belarusian and Russian|Europe|",
"Belgium|Brussels|euro|Dutch, French and German|Europe|",
"Belize|Belmopan|Belize dollar|English|North America|",
"Benin|Porto-Novo|West African CFA franc|French|Africa|",
"Bhutan|Thimphu|ngultrum|Dzongkha|Asia|",
"Bolivia|Sucre (constitutional capital) and La Paz (seat of government)|boliviano|Spanish (plus many indigenous languages)|South America|",
"Bosnia and Herzegovina|Sarajevo|convertible mark|Bosnian, Croatian and Serbian|Europe|bosnia",
"Botswana|Gaborone|pula|English and Setswana|Africa|",
"Brazil|Brasília|real|Portuguese|South America|brasilia",
"Brunei|Bandar Seri Begawan|Brunei dollar|Malay|Asia|",
"Bulgaria|Sofia|lev (the euro replaced it on 1 January 2026)|Bulgarian|Europe|",
"Burkina Faso|Ouagadougou|West African CFA franc|French|Africa|",
"Burundi|Gitega (political) and Bujumbura (economic)|Burundian franc|Kirundi and French|Africa|",
"Cambodia|Phnom Penh|riel|Khmer|Asia|",
"Cameroon|Yaoundé|Central African CFA franc|French and English|Africa|yaounde",
"Canada|Ottawa|Canadian dollar|English and French|North America|",
"Cape Verde|Praia|Cape Verdean escudo|Portuguese|Africa|cabo verde",
"Central African Republic|Bangui|Central African CFA franc|French and Sango|Africa|car",
"Chad|N'Djamena|Central African CFA franc|French and Arabic|Africa|",
"Chile|Santiago|Chilean peso|Spanish|South America|",
"China|Beijing|renminbi (yuan)|Mandarin Chinese|Asia|",
"Colombia|Bogotá|Colombian peso|Spanish|South America|bogota",
"Comoros|Moroni|Comorian franc|Comorian, Arabic and French|Africa|",
"Republic of the Congo|Brazzaville|Central African CFA franc|French|Africa|congo,congo-brazzaville",
"Democratic Republic of the Congo|Kinshasa|Congolese franc|French|Africa|drc,dr congo,congo-kinshasa",
"Costa Rica|San José|colón|Spanish|North America|",
"Croatia|Zagreb|euro|Croatian|Europe|",
"Cuba|Havana|Cuban peso|Spanish|North America|",
"Cyprus|Nicosia|euro|Greek and Turkish|Europe|",
"Czech Republic (Czechia)|Prague|koruna|Czech|Europe|czechia,czech republic",
"Denmark|Copenhagen|Danish krone|Danish|Europe|",
"Djibouti|Djibouti|Djiboutian franc|French and Arabic|Africa|",
"Dominica|Roseau|East Caribbean dollar|English|North America|",
"Dominican Republic|Santo Domingo|Dominican peso|Spanish|North America|",
"Ecuador|Quito|US dollar|Spanish|South America|",
"Egypt|Cairo|Egyptian pound|Arabic|Africa|",
"El Salvador|San Salvador|US dollar|Spanish|North America|",
"Equatorial Guinea|Malabo|Central African CFA franc|Spanish, French and Portuguese|Africa|",
"Eritrea|Asmara|nakfa|Tigrinya, Arabic and English|Africa|",
"Estonia|Tallinn|euro|Estonian|Europe|",
"Eswatini|Mbabane (administrative) and Lobamba (legislative)|lilangeni|Swazi and English|Africa|swaziland",
"Ethiopia|Addis Ababa|birr|Amharic|Africa|",
"Fiji|Suva|Fijian dollar|English, Fijian and Hindi|Oceania|",
"Finland|Helsinki|euro|Finnish and Swedish|Europe|",
"France|Paris|euro|French|Europe|",
"Gabon|Libreville|Central African CFA franc|French|Africa|",
"The Gambia|Banjul|dalasi|English|Africa|gambia",
"Georgia|Tbilisi|lari|Georgian|Asia|",
"Germany|Berlin|euro|German|Europe|",
"Ghana|Accra|cedi|English|Africa|",
"Greece|Athens|euro|Greek|Europe|",
"Grenada|St. George's|East Caribbean dollar|English|North America|",
"Guatemala|Guatemala City|quetzal|Spanish|North America|",
"Guinea|Conakry|Guinean franc|French|Africa|",
"Guinea-Bissau|Bissau|West African CFA franc|Portuguese|Africa|",
"Guyana|Georgetown|Guyanese dollar|English|South America|",
"Haiti|Port-au-Prince|gourde|French and Haitian Creole|North America|",
"Honduras|Tegucigalpa|lempira|Spanish|North America|",
"Hungary|Budapest|forint|Hungarian|Europe|",
"Iceland|Reykjavík|króna|Icelandic|Europe|reykjavik",
"India|New Delhi|Indian rupee|Hindi and English (plus many regional languages)|Asia|",
"Indonesia|Jakarta|rupiah|Indonesian|Asia|",
"Iran|Tehran|rial|Persian (Farsi)|Asia|",
"Iraq|Baghdad|Iraqi dinar|Arabic and Kurdish|Asia|",
"Ireland|Dublin|euro|Irish and English|Europe|republic of ireland,eire",
"Israel|Jerusalem (its status is disputed internationally; many embassies are in Tel Aviv)|new shekel|Hebrew and Arabic|Asia|",
"Italy|Rome|euro|Italian|Europe|",
"Ivory Coast (Côte d'Ivoire)|Yamoussoukro (political) and Abidjan (economic)|West African CFA franc|French|Africa|ivory coast,cote d'ivoire,côte d'ivoire,cote divoire",
"Jamaica|Kingston|Jamaican dollar|English|North America|",
"Japan|Tokyo|yen|Japanese|Asia|",
"Jordan|Amman|Jordanian dinar|Arabic|Asia|",
"Kazakhstan|Astana|tenge|Kazakh and Russian|Asia|",
"Kenya|Nairobi|Kenyan shilling|Swahili and English|Africa|",
"Kiribati|Tarawa|Australian dollar|English and Gilbertese|Oceania|",
"Kuwait|Kuwait City|Kuwaiti dinar|Arabic|Asia|",
"Kyrgyzstan|Bishkek|som|Kyrgyz and Russian|Asia|",
"Laos|Vientiane|kip|Lao|Asia|",
"Latvia|Riga|euro|Latvian|Europe|",
"Lebanon|Beirut|Lebanese pound|Arabic|Asia|",
"Lesotho|Maseru|loti|Sesotho and English|Africa|",
"Liberia|Monrovia|Liberian dollar|English|Africa|",
"Libya|Tripoli|Libyan dinar|Arabic|Africa|",
"Liechtenstein|Vaduz|Swiss franc|German|Europe|",
"Lithuania|Vilnius|euro|Lithuanian|Europe|",
"Luxembourg|Luxembourg City|euro|Luxembourgish, French and German|Europe|",
"Madagascar|Antananarivo|ariary|Malagasy and French|Africa|",
"Malawi|Lilongwe|Malawian kwacha|English and Chichewa|Africa|",
"Malaysia|Kuala Lumpur|ringgit|Malay|Asia|",
"Maldives|Malé|rufiyaa|Dhivehi|Asia|male",
"Mali|Bamako|West African CFA franc|French|Africa|",
"Malta|Valletta|euro|Maltese and English|Europe|",
"Marshall Islands|Majuro|US dollar|Marshallese and English|Oceania|",
"Mauritania|Nouakchott|ouguiya|Arabic|Africa|",
"Mauritius|Port Louis|Mauritian rupee|English and French|Africa|",
"Mexico|Mexico City|Mexican peso|Spanish|North America|",
"Micronesia|Palikir|US dollar|English|Oceania|",
"Moldova|Chișinău|Moldovan leu|Romanian|Europe|chisinau",
"Monaco|Monaco|euro|French|Europe|",
"Mongolia|Ulaanbaatar|tögrög|Mongolian|Asia|",
"Montenegro|Podgorica|euro|Montenegrin|Europe|",
"Morocco|Rabat|Moroccan dirham|Arabic and Berber|Africa|",
"Mozambique|Maputo|metical|Portuguese|Africa|",
"Myanmar (Burma)|Naypyidaw|kyat|Burmese|Asia|myanmar,burma",
"Namibia|Windhoek|Namibian dollar|English|Africa|",
"Nauru|Yaren (de facto)|Australian dollar|Nauruan and English|Oceania|",
"Nepal|Kathmandu|Nepalese rupee|Nepali|Asia|",
"The Netherlands|Amsterdam (the seat of government is The Hague)|euro|Dutch|Europe|netherlands,holland,the netherlands",
"New Zealand|Wellington|New Zealand dollar|English and Māori|Oceania|nz",
"Nicaragua|Managua|córdoba|Spanish|North America|",
"Niger|Niamey|West African CFA franc|French|Africa|",
"Nigeria|Abuja|naira|English|Africa|",
"North Korea|Pyongyang|North Korean won|Korean|Asia|",
"North Macedonia|Skopje|denar|Macedonian|Europe|macedonia",
"Norway|Oslo|Norwegian krone|Norwegian|Europe|",
"Oman|Muscat|Omani rial|Arabic|Asia|",
"Pakistan|Islamabad|Pakistani rupee|Urdu and English|Asia|",
"Palau|Ngerulmud|US dollar|Palauan and English|Oceania|",
"Panama|Panama City|balboa (the US dollar is also used)|Spanish|North America|",
"Papua New Guinea|Port Moresby|kina|English, Tok Pisin and Hiri Motu|Oceania|png",
"Paraguay|Asunción|guaraní|Spanish and Guaraní|South America|asuncion",
"Peru|Lima|sol|Spanish|South America|",
"The Philippines|Manila|Philippine peso|Filipino and English|Asia|philippines",
"Poland|Warsaw|złoty|Polish|Europe|zloty",
"Portugal|Lisbon|euro|Portuguese|Europe|",
"Qatar|Doha|Qatari riyal|Arabic|Asia|",
"Romania|Bucharest|Romanian leu|Romanian|Europe|",
"Russia|Moscow|Russian ruble|Russian|Europe and Asia (it spans both)|",
"Rwanda|Kigali|Rwandan franc|Kinyarwanda, French and English|Africa|",
"Saint Kitts and Nevis|Basseterre|East Caribbean dollar|English|North America|st kitts and nevis,st kitts",
"Saint Lucia|Castries|East Caribbean dollar|English|North America|st lucia",
"Saint Vincent and the Grenadines|Kingstown|East Caribbean dollar|English|North America|st vincent",
"Samoa|Apia|tala|Samoan and English|Oceania|",
"San Marino|San Marino|euro|Italian|Europe|",
"São Tomé and Príncipe|São Tomé|dobra|Portuguese|Africa|sao tome and principe,sao tome",
"Saudi Arabia|Riyadh|Saudi riyal|Arabic|Asia|",
"Senegal|Dakar|West African CFA franc|French|Africa|",
"Serbia|Belgrade|Serbian dinar|Serbian|Europe|",
"Seychelles|Victoria|Seychellois rupee|Seychellois Creole, English and French|Africa|",
"Sierra Leone|Freetown|leone|English|Africa|",
"Singapore|Singapore|Singapore dollar|English, Malay, Mandarin and Tamil|Asia|",
"Slovakia|Bratislava|euro|Slovak|Europe|",
"Slovenia|Ljubljana|euro|Slovene|Europe|",
"Solomon Islands|Honiara|Solomon Islands dollar|English|Oceania|",
"Somalia|Mogadishu|Somali shilling|Somali and Arabic|Africa|",
"South Africa|Pretoria (executive), Cape Town (legislative) and Bloemfontein (judicial)|rand|11 official languages, including Zulu, Xhosa, Afrikaans and English|Africa|",
"South Korea|Seoul|South Korean won|Korean|Asia|korea",
"South Sudan|Juba|South Sudanese pound|English|Africa|",
"Spain|Madrid|euro|Spanish (Castilian)|Europe|",
"Sri Lanka|Sri Jayawardenepura Kotte (legislative) and Colombo (commercial)|Sri Lankan rupee|Sinhala and Tamil|Asia|",
"Sudan|Khartoum|Sudanese pound|Arabic and English|Africa|",
"Suriname|Paramaribo|Surinamese dollar|Dutch|South America|",
"Sweden|Stockholm|Swedish krona|Swedish|Europe|",
"Switzerland|Bern|Swiss franc|German, French, Italian and Romansh|Europe|berne",
"Syria|Damascus|Syrian pound|Arabic|Asia|",
"Taiwan|Taipei|New Taiwan dollar|Mandarin Chinese|Asia|",
"Tajikistan|Dushanbe|somoni|Tajik|Asia|",
"Tanzania|Dodoma|Tanzanian shilling|Swahili and English|Africa|",
"Thailand|Bangkok|baht|Thai|Asia|",
"Timor-Leste (East Timor)|Dili|US dollar|Tetum and Portuguese|Asia|east timor,timor-leste,timor leste",
"Togo|Lomé|West African CFA franc|French|Africa|lome",
"Tonga|Nuku'alofa|paʻanga|Tongan and English|Oceania|",
"Trinidad and Tobago|Port of Spain|Trinidad and Tobago dollar|English|North America|trinidad",
"Tunisia|Tunis|Tunisian dinar|Arabic|Africa|",
"Turkey (Türkiye)|Ankara|Turkish lira|Turkish|Asia and Europe (it spans both)|turkey,turkiye,türkiye",
"Turkmenistan|Ashgabat|Turkmen manat|Turkmen|Asia|",
"Tuvalu|Funafuti|Australian dollar|Tuvaluan and English|Oceania|",
"Uganda|Kampala|Ugandan shilling|English and Swahili|Africa|",
"Ukraine|Kyiv|hryvnia|Ukrainian|Europe|kiev",
"The United Arab Emirates|Abu Dhabi|UAE dirham|Arabic|Asia|uae,united arab emirates,emirates",
"The United Kingdom|London|pound sterling|English (plus Welsh, Scottish Gaelic and others)|Europe|uk,u.k.,britain,great britain,united kingdom",
"The United States|Washington, D.C.|US dollar|English (no official federal language)|North America|usa,us,u.s.,u.s.a.,america,united states,united states of america",
"Uruguay|Montevideo|Uruguayan peso|Spanish|South America|",
"Uzbekistan|Tashkent|Uzbekistani som|Uzbek|Asia|",
"Vanuatu|Port Vila|vatu|Bislama, English and French|Oceania|",
"Vatican City|Vatican City|euro|Italian and Latin|Europe|the vatican,vatican",
"Venezuela|Caracas|bolívar|Spanish|South America|",
"Vietnam|Hanoi|đồng|Vietnamese|Asia|viet nam",
"Yemen|Sana'a|Yemeni rial|Arabic|Asia|sanaa",
"Zambia|Lusaka|Zambian kwacha|English|Africa|",
"Zimbabwe|Harare|Zimbabwe Gold (ZiG)|English, Shona and Ndebele|Africa|",
"England|London|pound sterling|English|Europe|",
"Scotland|Edinburgh|pound sterling|English, Scots and Scottish Gaelic|Europe|",
"Wales|Cardiff|pound sterling|English and Welsh|Europe|",
"Northern Ireland|Belfast|pound sterling|English (plus Irish and Ulster Scots)|Europe|"
  ];
  var byName = {}, byCap = {};
  function key(s) { return String(s).toLowerCase().replace(/^the\s+/, "").replace(/[^a-z0-9À-ɏ' -]/g, "").replace(/\s+/g, " ").trim(); }
  C.forEach(function (line) {
    var p = line.split("|"), rec = { name: p[0], cap: p[1], cur: p[2], lang: p[3], cont: p[4] };
    byName[key(p[0].replace(/\s*\(.*\)$/, ""))] = rec;
    var m = p[0].match(/\((.*)\)/); if (m) byName[key(m[1])] = rec;
    (p[5] || "").split(",").forEach(function (a) { if (a) byName[key(a)] = rec; });
    var mainCap = p[1].replace(/\s*\(.*$/, "").replace(/ and .*$/, "").trim();
    byCap[key(mainCap)] = byCap[key(mainCap)] || rec;
  });
  function show(r) { return r.name; }

  // US states, Canadian provinces, Australian states: name -> capital
  var ST = { alabama: "Montgomery", alaska: "Juneau", arizona: "Phoenix", arkansas: "Little Rock", california: "Sacramento", colorado: "Denver", connecticut: "Hartford", delaware: "Dover", florida: "Tallahassee", georgia_us: "Atlanta", hawaii: "Honolulu", idaho: "Boise", illinois: "Springfield", indiana: "Indianapolis", iowa: "Des Moines", kansas: "Topeka", kentucky: "Frankfort", louisiana: "Baton Rouge", maine: "Augusta", maryland: "Annapolis", massachusetts: "Boston", michigan: "Lansing", minnesota: "Saint Paul", mississippi: "Jackson", missouri: "Jefferson City", montana: "Helena", nebraska: "Lincoln", nevada: "Carson City", "new hampshire": "Concord", "new jersey": "Trenton", "new mexico": "Santa Fe", "new york": "Albany", "north carolina": "Raleigh", "north dakota": "Bismarck", ohio: "Columbus", oklahoma: "Oklahoma City", oregon: "Salem", pennsylvania: "Harrisburg", "rhode island": "Providence", "south carolina": "Columbia", "south dakota": "Pierre", tennessee: "Nashville", texas: "Austin", utah: "Salt Lake City", vermont: "Montpelier", virginia: "Richmond", washington_state: "Olympia", "west virginia": "Charleston", wisconsin: "Madison", wyoming: "Cheyenne" };
  var CA = { ontario: "Toronto", quebec: "Quebec City", "british columbia": "Victoria", alberta: "Edmonton", manitoba: "Winnipeg", saskatchewan: "Regina", "nova scotia": "Halifax", "new brunswick": "Fredericton", "newfoundland and labrador": "St. John's", "prince edward island": "Charlottetown" };
  var AU = { "new south wales": "Sydney", victoria_au: "Melbourne", queensland: "Brisbane", "western australia": "Perth", "south australia": "Adelaide", tasmania: "Hobart", "northern territory": "Darwin" };
  function region(name, ctx) {
    var n = key(name);
    if (/^georgia$/.test(n)) return /\b(us|usa|america|state|atlanta)\b/i.test(ctx) ? ["the US state of Georgia", ST.georgia_us] : null;
    if (/^washington(?: state)?$/.test(n)) return /\bstate\b/i.test(ctx) ? ["Washington State", ST.washington_state] : null;
    if (/^victoria$/.test(n)) return /\b(australia|state)\b/i.test(ctx) ? ["Victoria (Australia)", AU.victoria_au] : null;
    if (ST[n]) return [cap(n), ST[n]]; if (CA[n]) return [cap(n), CA[n]]; if (AU[n]) return [cap(n), AU[n]];
    if (n === "act" || n === "australian capital territory") return ["the Australian Capital Territory", "Canberra"];
    return null;
  }
  function cap(s) { return String(s).replace(/\b\w/g, function (c) { return c.toUpperCase(); }).replace(/\bAnd\b/g, "and"); }
  var A = F.ans;
  function country(x) { return byName[key(x)] || null; }

  F.extend(function (q, low, pl) {
    var m;
    // capital of X
    m = pl.match(/^(?:the )?capital(?: city)? of (.+)$/) || pl.match(/^(.+?)(?:'s)? capital(?: city)?$/);
    if (m) {
      var x = m[1].replace(/^the\s+/, "");
      if (/^georgia$/.test(x) && !/\b(us|usa|america|state)\b/.test(low)) return A("There are two: the country **Georgia** has the capital **Tbilisi**; the US state of Georgia has the capital **Atlanta**.");
      if (/^washington$/.test(x)) return A("The US capital is **Washington, D.C.**; the state of Washington's capital is **Olympia**.");
      x = x.replace(/\s+(?:usa|us|u\.s\.|america|state|the us state)$/, function (t) { return /state/.test(t) ? " state" : " state"; });
      var r = /state$/.test(x) ? null : country(x), reg = region(x.replace(/ state$/, ""), "state " + low);
      if (reg && !(r && key(x) !== "georgia")) return A("The capital of " + reg[0] + " is **" + reg[1] + "**.");
      if (r) return A("The capital of " + show(r).replace(/^The /, "the ").replace(/^the (?=[A-Z])/, "the ") + " is **" + r.cap + "**.");
      if (reg) return A("The capital of " + reg[0] + " is **" + reg[1] + "**.");
    }
    // reverse capital lookup
    m = pl.match(/^(.+?) is the capital of (?:which|what) country$/) || pl.match(/^(?:which|what) country has (?:the )?capital(?: city)? (?:of )?(.+)$/) || pl.match(/^(?:which|what) country is (.+?) the capital of$/) || pl.match(/^(.+?) is the capital of$/);
    if (m) { var rc = byCap[key(m[1])]; if (rc) return A("**" + m[1].replace(/\b\w/g, function (c) { return c.toUpperCase(); }) + "** is the capital of **" + show(rc).replace(/^The /, "the ") + "**."); }
    // currency
    m = pl.match(/^(?:the )?(?:official )?currency (?:of|in|used in) (.+)$/) || pl.match(/^(?:what )?currency (?:does|do) (.+?) (?:use|have)$/) || pl.match(/^(.+?)(?:'s)? (?:official )?currency$/) || pl.match(/^(?:what )?money (?:does|do) (.+?) use$/);
    if (m) { var cr = country(m[1].replace(/^the\s+/, "")); if (cr) return A("The currency of " + show(cr).replace(/^The /, "the ") + " is the **" + cr.cur + "**."); }
    // languages
    m = pl.match(/^(?:the )?(?:official |main |national )?languages? (?:is |are )?(?:spoken |used )?(?:in|of) (.+)$/) || pl.match(/^(?:what )?languages? (?:do|does) (?:they|people|you) (?:speak|use) in (.+)$/) || pl.match(/^(?:what )?language (?:do|does) (.+?) speak$/) || pl.match(/^what do they speak in (.+)$/) || pl.match(/^(?:what )?languages? (?:do|does) (.+?) (?:speak|use)$/);
    if (m) { var lr = country(m[1].replace(/^the\s+/, "")); if (lr) return A("People in " + show(lr).replace(/^The /, "the ") + " mainly speak **" + lr.lang + "**."); }
    // continent
    m = pl.match(/^(?:which |what )?continent (?:is |are )(.+?) (?:in|on|part of)$/) || pl.match(/^(?:which |what )?continent (?:is |does )(.+?) (?:in|on|belong to|part of)$/) || pl.match(/^(?:which |what )?continent (?:is )?(?:the )?country of (.+?) (?:in|on)$/) || pl.match(/^where is (.+?) located$/);
    if (m) { var kr = country(m[1].replace(/^the\s+/, "")); if (kr) return A(show(kr).replace(/^The /, "The ") + " is in **" + kr.cont + "**."); }
    // counts
    if (/^how many countries (?:are )?(?:there )?(?:in the world|are there|exist)$/.test(pl) || /^how many countries (?:in|are in) the world$/.test(pl)) return A("There are **195 countries** recognised as sovereign states by most counts: 193 UN member states plus 2 observers (the Vatican City and Palestine).");
    if (/^how many countries (?:are )?(?:there )?in africa$/.test(pl)) return A("Africa has **54 countries**.");
    if (/^how many countries (?:are )?(?:there )?in south america$/.test(pl)) return A("South America has **12 sovereign countries**.");
    if (/^how many provinces (?:are )?(?:there )?in canada$/.test(pl)) return A("Canada has **10 provinces and 3 territories**.");
    if (/^how many states (?:are )?(?:there )?in australia$/.test(pl)) return A("Australia has **6 states and 2 mainland territories** (plus some external territories).");
    // physical geography by region
    var G2 = [
      [/^longest river in europe$/, "The **Volga** (about 3,530 km) is Europe's longest river."],
      [/^longest river in africa$/, "The **Nile** (about 6,650 km)."],
      [/^longest river in asia$/, "The **Yangtze** (about 6,300 km)."],
      [/^longest river in (?:north america|the us|the usa|america)$/, "The **Missouri** (about 3,770 km) is the longest; with the Mississippi it forms North America's biggest river system."],
      [/^longest river in south america$/, "The **Amazon** (about 6,400 km)."],
      [/^longest river in (?:the )?(?:uk|united kingdom|britain|great britain)$/, "The **River Severn** (about 354 km)."],
      [/^longest river in england$/, "The **River Severn** is the UK's longest; the **Thames** (about 346 km) is the longest river wholly in England."],
      [/^longest river in scotland$/, "The **River Tay** (about 188 km)."],
      [/^longest river in (?:australia)$/, "The **Murray** (about 2,508 km)."],
      [/^(?:highest|tallest) mountain in (?:the )?(?:uk|united kingdom|britain|great britain|scotland)$/, "**Ben Nevis** (1,345 m) in Scotland."],
      [/^(?:highest|tallest) mountain in england$/, "**Scafell Pike** (978 m) in the Lake District."],
      [/^(?:highest|tallest) mountain in wales$/, "**Snowdon (Yr Wyddfa)** (1,085 m)."],
      [/^(?:highest|tallest) mountain in ireland$/, "**Carrauntoohil** (1,038 m) in County Kerry."],
      [/^(?:highest|tallest) mountain in africa$/, "**Mount Kilimanjaro** (5,895 m) in Tanzania."],
      [/^(?:highest|tallest) mountain in europe$/, "**Mount Elbrus** (5,642 m) in Russia is usually counted as Europe's highest; **Mont Blanc** (4,806 m) is the highest in the Alps/Western Europe."],
      [/^(?:highest|tallest) mountain in (?:north america)$/, "**Denali** (6,190 m) in Alaska."],
      [/^(?:highest|tallest) mountain in south america$/, "**Aconcagua** (6,961 m) in Argentina."],
      [/^(?:highest|tallest) mountain in antarctica$/, "**Vinson Massif** (4,892 m)."],
      [/^(?:highest|tallest) mountain in (?:oceania|australasia)$/, "**Puncak Jaya** (4,884 m) in Indonesian New Guinea."],
      [/^(?:highest|tallest) mountain in australia$/, "**Mount Kosciuszko** (2,228 m)."],
      [/^(?:highest|tallest) mountain in asia$/, "**Mount Everest** (8,849 m)."],
      [/^largest lake(?: in the world)?$/, "The **Caspian Sea** is the largest lake by area (about 371,000 km²); **Lake Superior** is the largest freshwater lake by area, and **Lake Baikal** is the deepest."],
      [/^deepest lake(?: in the world)?$/, "**Lake Baikal** in Russia (about 1,642 m deep)."],
      [/^largest lake in (?:the )?(?:uk|united kingdom|britain)$/, "**Lough Neagh** (Northern Ireland) is the UK's largest lake by area; **Loch Ness** holds the most water in Great Britain."],
      [/^largest lake in (?:africa)$/, "**Lake Victoria**."],
      [/^deepest (?:part of the )?(?:ocean|sea)(?: in the world)?$/, "The **Mariana Trench** (Challenger Deep, about 10,935 m / 35,876 ft deep) in the western Pacific."],
      [/^largest island(?: in the world)?$/, "**Greenland** is the world's largest island (not counting continents); Australia is a continent."],
      [/^largest island in (?:the )?(?:uk|united kingdom|britain)$/, "**Great Britain**."],
      [/^largest city in (?:the )?(?:uk|united kingdom|britain|england)$/, "**London**."],
      [/^largest city in (?:the )?(?:us|usa|united states|america)$/, "**New York City**."],
      [/^largest city in australia$/, "**Sydney** (by population)."],
      [/^largest city in canada$/, "**Toronto**."],
      [/^largest city in scotland$/, "**Glasgow**."],
      [/^largest city in wales$/, "**Cardiff**."],
      [/^largest city in northern ireland$/, "**Belfast**."],
      [/^longest (?:coastline)(?: in the world)?$/, "**Canada** has the longest coastline in the world."],
      [/^(?:driest|hottest) (?:desert|place)(?: in the world| on earth)?$/, "The **Sahara** is the largest hot desert; the **Atacama** (Chile) is the driest non-polar desert; Antarctica is the driest continent overall."],
      [/^coldest (?:continent|place)(?: on earth)?$/, "**Antarctica**."],
      [/^smallest continent$/, "**Australia/Oceania** is the smallest continent."],
      [/^largest continent$/, "**Asia** is the largest continent."],
      [/^how many (?:time ?zones)(?: are there)? (?:in the world)$/, "There are **24** standard time zones in theory (and over 38 in use counting half-hour offsets)."]
    ];
    for (var i = 0; i < G2.length; i++) if (G2[i][0].test(pl)) return A(G2[i][1]);
    return null;
  });
})(typeof window !== "undefined" ? window : globalThis);
