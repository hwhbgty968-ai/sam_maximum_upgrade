/* Ezer Offline Quick Facts: English & essay helpers, languages, landmarks, sport, calendar & everyday facts. No AI, no guessing. */
(function (G) {
  "use strict";
  var F = G.EzerFacts; if (!F) return;
  var A = F.ans;
  function table(lines) { var t = {}; lines.forEach(function (l) { var i = l.indexOf("|"); l.slice(0, i).split(",").forEach(function (k) { t[k.trim()] = l.slice(i + 1); }); }); return t; }
  function clean(low) { return low.replace(/[?!.,"]/g, " ").replace(/\s+/g, " ").trim(); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------------- English: literary devices, grammar, essay skills ----------------
  var EN = table([
"simile|A simile compares two things using 'like' or 'as': 'as brave as a lion'.",
"metaphor|A metaphor says one thing *is* another to create an image: 'The classroom was a zoo.'",
"personification|Personification gives human qualities to non-human things: 'The wind whispered through the trees.'",
"alliteration|Alliteration repeats the same consonant sound at the start of nearby words: 'Peter Piper picked a peck of pickled peppers.'",
"onomatopoeia|Onomatopoeia is a word that imitates a sound: buzz, crash, sizzle, hiss.",
"hyperbole|Hyperbole is deliberate exaggeration for effect: 'I've told you a million times.'",
"irony|Irony is when the meaning or outcome is the opposite of what is expected. Verbal irony says the opposite of what is meant; dramatic irony is when the audience knows something a character does not.",
"oxymoron|An oxymoron combines contradictory terms: 'deafening silence', 'bittersweet'.",
"imagery|Imagery is descriptive language that appeals to the senses (sight, sound, smell, taste, touch).",
"symbolism|Symbolism uses an object, colour or image to represent a bigger idea, e.g. a dove for peace.",
"foreshadowing|Foreshadowing is a hint at what will happen later in a story.",
"pathetic fallacy|Pathetic fallacy gives weather or surroundings a mood that mirrors the characters' feelings, e.g. storms during a conflict.",
"juxtaposition|Juxtaposition places two contrasting ideas or images side by side to highlight differences.",
"rhetorical question|A rhetorical question is asked for effect, not to get an answer: 'Who wouldn't want to be happy?'",
"tricolon,rule of three|The rule of three (tricolon) uses three items for rhythm and emphasis: 'Veni, vidi, vici' / 'blood, toil, tears and sweat' (a famous variation).",
"anaphora|Anaphora repeats a word or phrase at the start of successive sentences or clauses, e.g. 'We shall fight on the beaches, we shall fight on the landing grounds…'",
"sibilance|Sibilance repeats 's' and 'sh' sounds, often giving a soft or hissing effect.",
"assonance|Assonance repeats the same vowel sound in nearby words: 'the rain in Spain stays mainly in the plain'.",
"enjambment|Enjambment is when a sentence runs over the end of a line of poetry into the next without a pause.",
"soliloquy|A soliloquy is a speech in which a character speaks their thoughts aloud, usually alone on stage, e.g. Hamlet's 'To be, or not to be'.",
"sonnet|A sonnet is a 14-line poem, usually in iambic pentameter. Shakespearean sonnets rhyme ABAB CDCD EFEF GG.",
"iambic pentameter|Iambic pentameter is a line of ten syllables in five 'iambs' (unstressed-stressed): da-DUM da-DUM da-DUM da-DUM da-DUM.",
"haiku|A haiku is a three-line Japanese poem with 5, 7 and 5 syllables.",
"limerick|A limerick is a humorous five-line poem with an AABBA rhyme scheme.",
"tragedy|A tragedy is a serious drama in which the main character, often through a flaw (hamartia), meets a downfall, e.g. Macbeth, Romeo and Juliet.",
"genre|A genre is a category of writing or art, such as fantasy, crime, romance, science fiction or horror.",
"narrator|The narrator is the voice that tells the story: first person ('I'), second person ('you') or third person ('he/she/they').",
"noun|A noun names a person, place, thing or idea: teacher, London, table, freedom.",
"verb|A verb describes an action, event or state: run, think, is.",
"adjective|An adjective describes a noun: tall, red, interesting.",
"adverb|An adverb describes a verb, adjective or another adverb: quickly, very, almost.",
"pronoun|A pronoun replaces a noun: he, she, it, they, we, them.",
"preposition|A preposition shows the relationship between a noun and another word: in, on, under, between, after.",
"conjunction|A conjunction joins words or clauses: and, but, or, because, although.",
"clause|A clause has a subject and a verb. A main clause makes sense alone; a subordinate clause depends on the main clause: 'I stayed in *because it was raining*'.",
"active and passive,active voice,passive voice|Active: 'The dog chased the cat' (subject does the action). Passive: 'The cat was chased by the dog' (subject receives the action).",
"simple sentence|A simple sentence has one main clause. A compound sentence joins two main clauses with a conjunction (and, but, or). A complex sentence has a main clause plus at least one subordinate clause.",
"present perfect|The present perfect uses has/have + past participle ('I have finished') for actions linked to now.",
"apostrophe|Apostrophes show possession (the dog's bone, the dogs' bones) or omission (don't = do not). Never use one for a plain plural; its (possessive) has no apostrophe, it's = it is.",
"comma splice|A comma splice wrongly joins two main clauses with only a comma. Fix it with a full stop, semicolon or a conjunction.",
"semicolon|A semicolon joins two closely related main clauses ('It was late; we went home') or separates items in a complex list.",
"colon|A colon introduces a list, an explanation or a quotation: 'You will need three things: a pen, paper and time.'",
"their there they're,their or there,there their|their = belonging to them; there = a place or 'there is'; they're = they are.",
"your you're,your or you're|your = belonging to you; you're = you are.",
"its it's,its or it's|its = belonging to it; it's = it is / it has.",
"affect effect,affect or effect|affect (verb) = to influence; effect (noun) = a result. 'The weather affects my mood; the effect was dramatic.'",
"to too two|to = direction or before a verb; too = also / excessively; two = the number 2.",
"fewer or less,fewer less|Use fewer with things you can count ('fewer apples') and less with amounts ('less water').",
"who or whom,who whom|Use who for the subject ('Who called?') and whom for the object ('To whom did you speak?').",
"peel,peel paragraph|PEEL: Point (topic sentence), Evidence (quote or example), Explain (analyse how the evidence proves the point), Link (back to the question or next paragraph).",
"essay structure|Essay structure: Introduction (hook, context, thesis) → body paragraphs (one point each, using PEEL) → conclusion (restate thesis, summarise, final thought). Plan first, and answer the exact question.",
"thesis statement|A thesis statement is one clear sentence stating your argument or position, e.g. 'Although social media connects people, its impact on mental health outweighs its benefits.' It usually ends the introduction.",
"how to start an essay,essay introduction,introduction|Open with a hook (a striking fact, question or short anecdote), add context, then end with a clear thesis that previews your points. Avoid starting with 'In this essay I will…'.",
"how to end an essay,essay conclusion,conclusion|Restate your thesis in new words, summarise your key points without repeating them, and end with a final insight or implication. Never introduce brand-new evidence.",
"linking words,connectives,transition words|Addition: moreover, furthermore, in addition. Contrast: however, nevertheless, on the other hand, whereas. Cause/effect: consequently, therefore, as a result. Example: for instance, to illustrate. Sequence: firstly, subsequently, finally. Conclusion: in conclusion, ultimately, overall.",
"formal writing,formal and informal|Formal writing avoids contractions, slang and first-person opinion openers; it uses precise vocabulary and complete sentences. Informal writing is conversational.",
"harvard referencing,harvard reference|Harvard style: in the text (Author, Year, p. x). In the reference list: Surname, Initial. (Year) Title of book. Place: Publisher. Check your school's guide for exact rules.",
"plagiarism|Plagiarism is presenting someone else's words or ideas as your own. Avoid it by paraphrasing in your own words and citing every source."
  ]);
  var SYN = table([
"good|excellent, superb, first-rate, admirable, commendable, beneficial",
"bad|poor, dreadful, inferior, detrimental, adverse, substandard",
"big,large|substantial, considerable, immense, vast, significant",
"small|minute, modest, slight, compact, negligible",
"important|significant, crucial, vital, essential, paramount, pivotal",
"happy|delighted, content, elated, jubilant, cheerful",
"sad|sorrowful, melancholy, despondent, downcast, dejected",
"said|stated, remarked, declared, asserted, replied, murmured",
"very|extremely, remarkably, exceptionally, highly, particularly",
"nice|pleasant, delightful, agreeable, charming, likeable",
"interesting|fascinating, compelling, intriguing, engaging, thought-provoking",
"show,shows|demonstrate, illustrate, reveal, indicate, highlight",
"help|assist, support, aid, facilitate, contribute to",
"use|employ, utilise, apply, harness, exploit",
"get|obtain, acquire, receive, secure, gain",
"make|create, produce, construct, generate, form",
"think|consider, believe, contend, reflect, deduce",
"angry|furious, irate, indignant, enraged, livid",
"tired|exhausted, weary, fatigued, drained, spent",
"hard,difficult|challenging, demanding, arduous, formidable, complex",
"easy|straightforward, simple, effortless, uncomplicated",
"however|nevertheless, nonetheless, yet, on the other hand",
"because|since, as, owing to the fact that, due to",
"but|however, yet, although, whereas, nevertheless"
  ]);
  function english(low) {
    var t = clean(low), m, term;
    if ((m = t.match(/^(?:what(?:'s| is| are)|whats|define|definition of|meaning of|explain|what does (.+) mean|tell me about|describe|what is meant by|how do you use)\s*(?:the |a |an )?(.*)$/))) { term = (m[1] || m[2] || "").replace(/^(?:the |a |an )/, "").replace(/ (?:in english|in english language|in writing|in literature|in grammar|in poetry)$/, "").trim(); if (EN[term]) return A(EN[term]); if (EN[term.replace(/s$/, "")]) return A(EN[term.replace(/s$/, "")]); if ((EN[term.replace(/^difference between /, "")])) return A(EN[term.replace(/^difference between /, "")]); }
    if ((m = t.match(/^(?:difference between|what is the difference between) (.+?) and (.+)$/))) { var k = m[1] + " " + m[2]; if (EN[k]) return A(EN[k]); k = m[1] + " or " + m[2]; if (EN[k]) return A(EN[k]); k = m[1] + " " + m[2]; }
    if ((m = t.match(/^(?:synonyms? (?:for|of)|another word for|other words for|words (?:for|like)|what is another word for|better word for|alternatives? to) (.+)$/))) { var w = m[1].replace(/^(?:the word )/, ""); if (SYN[w]) return A("Alternatives to **" + w + "**: " + SYN[w] + "."); }
    if ((m = t.match(/^(?:how (?:do you|to|can i) )?(?:write|start|begin|structure) (?:a |an )?(essay|introduction|conclusion|paragraph)(?: well)?$/))) { var kk = { essay: "essay structure", introduction: "essay introduction", conclusion: "essay conclusion", paragraph: "peel" }[m[1]]; if (EN[kk]) return A(EN[kk]); }
    return null;
  }

  // ---------------- Languages ----------------
  var LANG = {
    french: { hello: "bonjour", goodbye: "au revoir", please: "s'il vous plaît", "thank you": "merci", thanks: "merci", yes: "oui", no: "non", sorry: "désolé(e) (or 'pardon')", "excuse me": "excusez-moi", "good morning": "bonjour", "good evening": "bonsoir", "good night": "bonne nuit", "how are you": "comment allez-vous ? (formal) / ça va ? (informal)", "i love you": "je t'aime", cheers: "santé", water: "l'eau", "my name is": "je m'appelle…", "i don't understand": "je ne comprends pas", "where is the toilet": "où sont les toilettes ?", "how much is it": "combien ça coûte ?", help: "au secours / aidez-moi", "one": "un", "two": "deux", "three": "trois", "four": "quatre", "five": "cinq", "six": "six", "seven": "sept", "eight": "huit", "nine": "neuf", "ten": "dix", "cat": "chat", "dog": "chien", "house": "maison", "book": "livre", "friend": "ami(e)", "red": "rouge", "blue": "bleu", "green": "vert", "yellow": "jaune", "black": "noir", "white": "blanc" },
    spanish: { hello: "hola", goodbye: "adiós", please: "por favor", "thank you": "gracias", thanks: "gracias", yes: "sí", no: "no", sorry: "lo siento / perdón", "excuse me": "disculpe / perdón", "good morning": "buenos días", "good evening": "buenas tardes / buenas noches", "good night": "buenas noches", "how are you": "¿cómo estás? (informal) / ¿cómo está? (formal)", "i love you": "te quiero / te amo", cheers: "salud", water: "agua", "my name is": "me llamo…", "i don't understand": "no entiendo", "where is the toilet": "¿dónde está el baño?", "how much is it": "¿cuánto cuesta?", help: "ayuda / socorro", one: "uno", two: "dos", three: "tres", four: "cuatro", five: "cinco", six: "seis", seven: "siete", eight: "ocho", nine: "nueve", ten: "diez", cat: "gato", dog: "perro", house: "casa", book: "libro", friend: "amigo/amiga", red: "rojo", blue: "azul", green: "verde", yellow: "amarillo", black: "negro", white: "blanco" },
    german: { hello: "hallo", goodbye: "auf Wiedersehen (or 'tschüss' informally)", please: "bitte", "thank you": "danke", thanks: "danke", yes: "ja", no: "nein", sorry: "es tut mir leid", "excuse me": "Entschuldigung", "good morning": "guten Morgen", "good evening": "guten Abend", "good night": "gute Nacht", "how are you": "wie geht's? (informal) / wie geht es Ihnen? (formal)", "i love you": "ich liebe dich", cheers: "prost", water: "Wasser", "my name is": "ich heiße…", "i don't understand": "ich verstehe nicht", "where is the toilet": "wo ist die Toilette?", "how much is it": "wie viel kostet das?", help: "Hilfe", one: "eins", two: "zwei", three: "drei", four: "vier", five: "fünf", six: "sechs", seven: "sieben", eight: "acht", nine: "neun", ten: "zehn", cat: "Katze", dog: "Hund", house: "Haus", book: "Buch", friend: "Freund/Freundin", red: "rot", blue: "blau", green: "grün", yellow: "gelb", black: "schwarz", white: "weiß" },
    italian: { hello: "ciao (or 'buongiorno')", goodbye: "arrivederci (or 'ciao')", please: "per favore", "thank you": "grazie", thanks: "grazie", yes: "sì", no: "no", sorry: "mi dispiace", "excuse me": "scusi", "good morning": "buongiorno", "good evening": "buonasera", "good night": "buonanotte", "how are you": "come stai? (informal) / come sta? (formal)", "i love you": "ti amo / ti voglio bene", cheers: "salute / cin cin", water: "acqua", "my name is": "mi chiamo…", "i don't understand": "non capisco", "where is the toilet": "dov'è il bagno?", "how much is it": "quanto costa?", help: "aiuto", one: "uno", two: "due", three: "tre", four: "quattro", five: "cinque", six: "sei", seven: "sette", eight: "otto", nine: "nove", ten: "dieci", cat: "gatto", dog: "cane", house: "casa", book: "libro", friend: "amico/amica", red: "rosso", blue: "blu", green: "verde", yellow: "giallo", black: "nero", white: "bianco" }
  };
  var LATIN = table([
"carpe diem|'Seize the day'.", "et cetera,etc|'And the rest' / and so on.", "per annum|'Per year'.", "ad hoc|'For this purpose': made or done for a particular reason only.", "vice versa|'The other way round'.", "status quo|'The existing state of affairs'.", "bona fide|'In good faith': genuine.", "in vitro|'In glass': in a lab dish rather than in a living body.", "alma mater|'Nourishing mother': the school or university you attended.", "quid pro quo|'Something for something': an exchange of favours.", "de facto|'In fact': in practice, whether or not officially recognised.", "habeas corpus|'You shall have the body': a legal safeguard against unlawful detention.", "ie,i.e.|i.e. = id est, 'that is' (explaining).", "eg,e.g.|e.g. = exempli gratia, 'for example'.", "nb,n.b.|N.B. = nota bene, 'note well'.", "ps,p.s.|P.S. = post scriptum, 'written after'.", "am|a.m. = ante meridiem, 'before midday'; p.m. = post meridiem, 'after midday'.", "ad nauseam|'To the point of sickness': over and over, to excess.", "cogito ergo sum|'I think, therefore I am' (Descartes).", "veni vidi vici|'I came, I saw, I conquered' (Julius Caesar).", "tempus fugit|'Time flies'.", "magnum opus|'Great work': an artist's masterpiece.", "pro bono|'For the public good': work done without charge.", "per se|'By itself' / in itself.", "verbatim|'Word for word'.", "sine qua non|'Without which not': an essential condition.", "mea culpa|'My fault'.", "caveat emptor|'Let the buyer beware'."
  ]);
  function languages(low) {
    var t = clean(low), m;
    if ((m = t.match(/^(?:how do you say|how to say|how would you say|how can i say|what is|what's|whats|translate|say) (?:the word |the phrase )?(.+?) (?:in|into|to) (french|spanish|german|italian)$/))) {
      var ph = m[1].replace(/^["']|["']$/g, "").trim(), d = LANG[m[2]], key = ph === "thank you very much" ? "thank you" : ph;
      if (d[key]) return A("**" + cap(ph) + "** in " + cap(m[2]) + ": **" + d[key] + "**.");
    }
    if ((m = t.match(/^(?:what does|what do) (?:the )?(?:latin )?(?:phrase |term |word )?(.+?) mean$/)) || (m = t.match(/^(?:what is|what's|whats) (?:the )?meaning of (?:the )?(?:latin )?(?:phrase |term |word )?(.+)$/)) || (m = t.match(/^(?:what is|what's) (.+?) (?:in latin|short for|an abbreviation for)$/))) { var lk = m[1].trim(); if (LATIN[lk]) return A("**" + lk + "** — " + LATIN[lk]); }
    var wm = t.match(/^(?:what does|what is) (bonjour|merci|hola|gracias|ciao|danke|bonsoir|adios|adiós|au revoir|grazie|bitte|guten tag|buenos dias|arrivederci|hasta la vista|sayonara|konnichiwa|namaste|aloha|salaam|shalom) (?:mean|in english)$/);
    if (wm) { var meanings = { bonjour: "hello / good day (French)", merci: "thank you (French)", hola: "hello (Spanish)", gracias: "thank you (Spanish)", ciao: "hello or goodbye (Italian)", danke: "thank you (German)", bonsoir: "good evening (French)", adios: "goodbye (Spanish)", "adiós": "goodbye (Spanish)", "au revoir": "goodbye (French)", grazie: "thank you (Italian)", bitte: "please / you're welcome (German)", "guten tag": "good day / hello (German)", "buenos dias": "good morning (Spanish)", arrivederci: "goodbye (Italian)", "hasta la vista": "see you later (Spanish)", sayonara: "goodbye (Japanese)", konnichiwa: "hello / good afternoon (Japanese)", namaste: "a respectful greeting 'I bow to you' (Sanskrit/Hindi)", aloha: "hello, goodbye and love (Hawaiian)", salaam: "peace; used as a greeting (Arabic)", shalom: "peace; hello or goodbye (Hebrew)" }; return A("**" + wm[1] + "** means **" + meanings[wm[1]] + "**."); }
    return null;
  }

  // ---------------- Landmarks ----------------
  var LM = table([
"eiffel tower|The Eiffel Tower is in **Paris, France** (built 1889, 330 m tall).",
"big ben,elizabeth tower|Big Ben (the bell; the tower is the Elizabeth Tower) is at the Palace of Westminster in **London, England**.",
"statue of liberty|The Statue of Liberty is on Liberty Island, **New York, USA** (a gift from France, 1886).",
"colosseum|The Colosseum is in **Rome, Italy**.",
"taj mahal|The Taj Mahal is in **Agra, India** (built 1632–1653 by Shah Jahan).",
"great wall of china,great wall|The Great Wall is across northern **China**.",
"pyramids of giza,great pyramid,pyramids|The Pyramids of Giza are near Cairo, **Egypt**.",
"machu picchu|Machu Picchu is in the Andes of **Peru**.",
"sydney opera house|The Sydney Opera House is in **Sydney, Australia**.",
"christ the redeemer|Christ the Redeemer is on Corcovado mountain in **Rio de Janeiro, Brazil**.",
"stonehenge|Stonehenge is on Salisbury Plain, **Wiltshire, England**.",
"burj khalifa|The Burj Khalifa is in **Dubai, UAE**, at 828 m the tallest building in the world.",
"leaning tower of pisa|The Leaning Tower of Pisa is in **Pisa, Italy**.",
"acropolis,parthenon|The Acropolis and Parthenon are in **Athens, Greece**.",
"petra|Petra is in **Jordan**.",
"angkor wat|Angkor Wat is in **Cambodia**.",
"mount rushmore|Mount Rushmore is in **South Dakota, USA**.",
"golden gate bridge|The Golden Gate Bridge is in **San Francisco, USA**.",
"brandenburg gate|The Brandenburg Gate is in **Berlin, Germany**.",
"sagrada familia,sagrada família|The Sagrada Família basilica is in **Barcelona, Spain** (designed by Gaudí).",
"alhambra|The Alhambra is in **Granada, Spain**.",
"louvre,the louvre|The Louvre (home of the Mona Lisa) is in **Paris, France**.",
"buckingham palace|Buckingham Palace is in **London, England**.",
"tower of london|The Tower of London is in **London, England**.",
"edinburgh castle|Edinburgh Castle is in **Edinburgh, Scotland**.",
"giant's causeway,giants causeway|The Giant's Causeway is on the coast of **Northern Ireland**.",
"angel of the north|The Angel of the North is in **Gateshead, England**.",
"eden project|The Eden Project is in **Cornwall, England**.",
"loch ness|Loch Ness is in the Highlands of **Scotland**.",
"niagara falls|Niagara Falls is on the border of **Canada (Ontario) and the USA (New York)**.",
"victoria falls|Victoria Falls is on the border of **Zambia and Zimbabwe**.",
"grand canyon|The Grand Canyon is in **Arizona, USA**.",
"mount fuji|Mount Fuji is in **Japan** (3,776 m).",
"forbidden city|The Forbidden City is in **Beijing, China**.",
"kremlin|The Kremlin is in **Moscow, Russia**.",
"hagia sophia|The Hagia Sophia is in **Istanbul, Turkey**.",
"cn tower|The CN Tower is in **Toronto, Canada**.",
"empire state building|The Empire State Building is in **New York City, USA**.",
"white house|The White House is in **Washington, D.C., USA**.",
"parthenon|The Parthenon is in **Athens, Greece**.",
"great barrier reef|The Great Barrier Reef is off the coast of **Queensland, Australia**.",
"uluru,ayers rock|Uluru is in the **Northern Territory, Australia**.",
"mount everest|Mount Everest is in the Himalayas on the border of **Nepal and Tibet (China)**.",
"sahara|The Sahara is in **northern Africa**.",
"amazon rainforest,the amazon|The Amazon rainforest is mainly in **Brazil**, spreading into Peru, Colombia and other countries.",
"vatican,st peter's basilica|St Peter's Basilica is in **Vatican City**, Rome.",
"windsor castle|Windsor Castle is in **Berkshire, England**.",
"tower bridge|Tower Bridge is in **London, England**.",
"london eye|The London Eye is on the South Bank in **London, England**.",
"blackpool tower|Blackpool Tower is in **Blackpool, Lancashire, England**.",
"white cliffs of dover|The White Cliffs of Dover are in **Kent, England**."
  ]);
  function landmarks(low) {
    var t = clean(low), m = t.match(/^(?:where(?:'s| is| are| can i find)|which (?:country|city) is|what country is|what city is|where is the)\s*(?:the )?(.+?)(?: located| in| situated| found)?$/);
    if (m) { var k = m[1].replace(/^the /, "").trim(); if (LM[k]) return A(LM[k]); }
    return null;
  }

  // ---------------- Sport ----------------
  var PL = { 1993: "Manchester United", 1994: "Manchester United", 1995: "Blackburn Rovers", 1996: "Manchester United", 1997: "Manchester United", 1998: "Arsenal", 1999: "Manchester United", 2000: "Manchester United", 2001: "Manchester United", 2002: "Arsenal", 2003: "Manchester United", 2004: "Arsenal (unbeaten)", 2005: "Chelsea", 2006: "Chelsea", 2007: "Manchester United", 2008: "Manchester United", 2009: "Manchester United", 2010: "Chelsea", 2011: "Manchester United", 2012: "Manchester City", 2013: "Manchester United", 2014: "Manchester City", 2015: "Chelsea", 2016: "Leicester City", 2017: "Chelsea", 2018: "Manchester City", 2019: "Manchester City", 2020: "Liverpool", 2021: "Manchester City", 2022: "Manchester City", 2023: "Manchester City", 2024: "Manchester City", 2025: "Liverpool" };
  var CL = { 1993: "Marseille", 1994: "AC Milan", 1995: "Ajax", 1996: "Juventus", 1997: "Borussia Dortmund", 1998: "Real Madrid", 1999: "Manchester United", 2000: "Real Madrid", 2001: "Bayern Munich", 2002: "Real Madrid", 2003: "AC Milan", 2004: "Porto", 2005: "Liverpool", 2006: "Barcelona", 2007: "AC Milan", 2008: "Manchester United", 2009: "Barcelona", 2010: "Inter Milan", 2011: "Barcelona", 2012: "Chelsea", 2013: "Bayern Munich", 2014: "Real Madrid", 2015: "Barcelona", 2016: "Real Madrid", 2017: "Real Madrid", 2018: "Real Madrid", 2019: "Liverpool", 2020: "Bayern Munich", 2021: "Chelsea", 2022: "Real Madrid", 2023: "Manchester City", 2024: "Real Madrid", 2025: "Paris Saint-Germain" };
  var F1 = { 1950: "Giuseppe Farina", 1951: "Juan Manuel Fangio", 1952: "Alberto Ascari", 1953: "Alberto Ascari", 1954: "Juan Manuel Fangio", 1955: "Juan Manuel Fangio", 1956: "Juan Manuel Fangio", 1957: "Juan Manuel Fangio", 1958: "Mike Hawthorn", 1959: "Jack Brabham", 1960: "Jack Brabham", 1961: "Phil Hill", 1962: "Graham Hill", 1963: "Jim Clark", 1964: "John Surtees", 1965: "Jim Clark", 1966: "Jack Brabham", 1967: "Denny Hulme", 1968: "Graham Hill", 1969: "Jackie Stewart", 1970: "Jochen Rindt", 1971: "Jackie Stewart", 1972: "Emerson Fittipaldi", 1973: "Jackie Stewart", 1974: "Emerson Fittipaldi", 1975: "Niki Lauda", 1976: "James Hunt", 1977: "Niki Lauda", 1978: "Mario Andretti", 1979: "Jody Scheckter", 1980: "Alan Jones", 1981: "Nelson Piquet", 1982: "Keke Rosberg", 1983: "Nelson Piquet", 1984: "Niki Lauda", 1985: "Alain Prost", 1986: "Alain Prost", 1987: "Nelson Piquet", 1988: "Ayrton Senna", 1989: "Alain Prost", 1990: "Ayrton Senna", 1991: "Ayrton Senna", 1992: "Nigel Mansell", 1993: "Alain Prost", 1994: "Michael Schumacher", 1995: "Michael Schumacher", 1996: "Damon Hill", 1997: "Jacques Villeneuve", 1998: "Mika Häkkinen", 1999: "Mika Häkkinen", 2000: "Michael Schumacher", 2001: "Michael Schumacher", 2002: "Michael Schumacher", 2003: "Michael Schumacher", 2004: "Michael Schumacher", 2005: "Fernando Alonso", 2006: "Fernando Alonso", 2007: "Kimi Räikkönen", 2008: "Lewis Hamilton", 2009: "Jenson Button", 2010: "Sebastian Vettel", 2011: "Sebastian Vettel", 2012: "Sebastian Vettel", 2013: "Sebastian Vettel", 2014: "Lewis Hamilton", 2015: "Lewis Hamilton", 2016: "Nico Rosberg", 2017: "Lewis Hamilton", 2018: "Lewis Hamilton", 2019: "Lewis Hamilton", 2020: "Lewis Hamilton", 2021: "Max Verstappen", 2022: "Max Verstappen", 2023: "Max Verstappen", 2024: "Max Verstappen" };
  var RWC = { 1987: "New Zealand", 1991: "Australia", 1995: "South Africa", 1999: "Australia", 2003: "England", 2007: "South Africa", 2011: "New Zealand", 2015: "New Zealand", 2019: "South Africa", 2023: "South Africa" };
  var CWC = { 1975: "West Indies", 1979: "West Indies", 1983: "India", 1987: "Australia", 1992: "Pakistan", 1996: "Sri Lanka", 1999: "Australia", 2003: "Australia", 2007: "Australia", 2011: "India", 2015: "Australia", 2019: "England", 2023: "Australia" };
  var WWC = { 1991: "USA", 1995: "Norway", 1999: "USA", 2003: "Germany", 2007: "Germany", 2011: "Japan", 2015: "USA", 2019: "USA", 2023: "Spain" };
  var SB = { 2017: "New England Patriots (Super Bowl LI)", 2018: "Philadelphia Eagles (LII)", 2019: "New England Patriots (LIII)", 2020: "Kansas City Chiefs (LIV)", 2021: "Tampa Bay Buccaneers (LV)", 2022: "Los Angeles Rams (LVI)", 2023: "Kansas City Chiefs (LVII)", 2024: "Kansas City Chiefs (LVIII)", 2025: "Philadelphia Eagles (LIX)" };
  var SPORT = table([
"marathon distance,how long is a marathon,length of a marathon|A marathon is **26.2 miles (42.195 km)**.",
"100m world record,100 metres world record,100m record|The men's 100 m world record is **9.58 s**, by Usain Bolt (Berlin, 2009); his 200 m record is 19.19 s.",
"mile world record|The men's mile world record is **3:43.13**, by Hicham El Guerrouj (1999).",
"grand slams,tennis grand slams|The four tennis Grand Slams: Australian Open, French Open (Roland Garros), Wimbledon and US Open.",
"golf majors,major golf championships|The four golf majors: the Masters, the PGA Championship, the US Open and The Open Championship.",
"tennis scoring|Tennis points go love (0), 15, 30, 40, game. Win 6 games (by 2) to take a set; deuce at 40–40 needs two clear points.",
"snooker maximum break,maximum break in snooker|A maximum snooker break is **147** (15 reds with 15 blacks, then all six colours).",
"darts maximum,maximum score in darts,perfect score in darts|The maximum score with three darts is **180** (three treble 20s). A nine-dart finish is the perfect leg (501).",
"ten pin bowling perfect score,perfect score in bowling|A perfect game in ten-pin bowling is **300** (12 strikes in a row).",
"how many players in a netball team|A netball team has **7 players** on court.",
"rugby union scoring,rugby scoring,points in rugby|Rugby union: try 5, conversion 2, penalty 3, drop goal 3.",
"american football touchdown,touchdown points|A touchdown is worth 6 points (plus 1 for the kick or 2 for a two-point conversion); a field goal is 3.",
"cricket over,balls in an over,how many balls in an over|An over in cricket is **6 legal balls**.",
"test cricket length,how long is a test match|A Test match lasts up to **five days**.",
"the ashes|The Ashes is the Test cricket series between England and Australia, played since 1882.",
"offside rule football,offside rule|In football a player is offside if they are nearer to the opponent's goal line than both the ball and the second-last defender when the ball is played to them, unless in their own half.",
"yellow card red card|A yellow card is a caution; two yellows (or a direct red card) mean the player is sent off.",
"how many players on a football pitch,players on a football pitch|Each football team has **11 players** on the pitch, including the goalkeeper.",
"world cup 2026|The 2026 FIFA World Cup is hosted by the **USA, Canada and Mexico**, and is the first with **48 teams**.",
"chess pieces,pieces in chess|Each chess player starts with **16 pieces**: 1 king, 1 queen, 2 rooks, 2 bishops, 2 knights and 8 pawns, on a board of 64 squares.",
"boat race|The Boat Race is the annual rowing race between Oxford and Cambridge universities on the Thames in London.",
"wimbledon surface,what surface is wimbledon played on|Wimbledon is played on **grass**."
  ]);
  var YEARTAB = [
    [/premier league|epl\b/, PL, "the Premier League (season ending in {y})"],
    [/champions league|european cup/, CL, "the Champions League (final in {y})"],
    [/formula (?:1|one)|f1|world drivers'? championship/, F1, "the Formula 1 Drivers' Championship in {y}"],
    [/rugby world cup/, RWC, "the {y} Rugby World Cup"],
    [/cricket world cup/, CWC, "the {y} Cricket World Cup (men's ODI)"],
    [/women'?s world cup|womens world cup/, WWC, "the {y} FIFA Women's World Cup"],
    [/super bowl/, SB, "the Super Bowl in {y}"]
  ];
  function sport(low) {
    var t = clean(low), m;
    if ((m = t.match(/\b(19[4-9]\d|20[0-2]\d)\b/)) && /\b(?:who won|winner|champion|champions|who were the champions|who was champion|world champion)\b/.test(t)) {
      var y = m[1];
      for (var i = 0; i < YEARTAB.length; i++) if (YEARTAB[i][0].test(t) && !(i === 2 && /constructors/.test(t))) {
        if (i === 0 && /women|wsl/.test(t)) return null;
        if (YEARTAB[i][1][y]) return A("**" + YEARTAB[i][1][y] + "** won " + YEARTAB[i][2].replace("{y}", y) + ".");
        return null;
      }
    }
    if ((m = t.match(/^(?:what|which) (?:is|are|was) (?:the )?(.+)$/)) || (m = t.match(/^(?:tell me about|explain|define) (?:the )?(.+)$/)) || (m = t.match(/^how (?:long is|many (?:balls|players)).*$/))) { var k = (m[1] || t).trim().replace(/^(?:a|an|the) /, ""); if (SPORT[k]) return A(SPORT[k]); }
    if (SPORT[t]) return A(SPORT[t]);
    return null;
  }

  // ---------------- Calendar & everyday ----------------
  function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * mm + 114) / 31), da = ((h + l - 7 * mm + 114) % 31) + 1; return new Date(Date.UTC(y, mo - 1, da)); }
  var MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  function dstr(d) { return DN[d.getUTCDay()] + " " + d.getUTCDate() + " " + MN[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function nthWeekday(y, mo, wd, n) { var d = new Date(Date.UTC(y, mo, 1)), c = 0; while (true) { if (d.getUTCDay() === wd && ++c === n) return d; d = new Date(d.getTime() + 864e5); } }
  var ZOD = [["Capricorn", 12, 22, 1, 19], ["Aquarius", 1, 20, 2, 18], ["Pisces", 2, 19, 3, 20], ["Aries", 3, 21, 4, 19], ["Taurus", 4, 20, 5, 20], ["Gemini", 5, 21, 6, 20], ["Cancer", 6, 21, 7, 22], ["Leo", 7, 23, 8, 22], ["Virgo", 8, 23, 9, 22], ["Libra", 9, 23, 10, 22], ["Scorpio", 10, 23, 11, 21], ["Sagittarius", 11, 22, 12, 21]];
  var STONES = ["garnet", "amethyst", "aquamarine", "diamond", "emerald", "pearl", "ruby", "peridot", "sapphire", "opal", "topaz", "turquoise"];
  var ANNIV = { 1: "paper", 2: "cotton", 3: "leather", 4: "fruit and flowers (or linen)", 5: "wood", 6: "sugar (or iron)", 7: "wool or copper", 8: "bronze", 9: "pottery", 10: "tin or aluminium", 11: "steel", 12: "silk or linen", 13: "lace", 14: "ivory", 15: "crystal", 20: "china", 25: "silver", 30: "pearl", 35: "coral", 40: "ruby", 45: "sapphire", 50: "gold", 55: "emerald", 60: "diamond", 70: "platinum" };
  var GAS = { "1/4": "110 °C / 225 °F", "1/2": "130 °C / 250 °F", "1": "140 °C / 275 °F", "2": "150 °C / 300 °F", "3": "170 °C / 325 °F", "4": "180 °C / 350 °F", "5": "190 °C / 375 °F", "6": "200 °C / 400 °F", "7": "220 °C / 425 °F", "8": "230 °C / 450 °F", "9": "240 °C / 475 °F" };
  var GODS = table([
"zeus,jupiter|**Zeus** (Greek) = **Jupiter** (Roman): king of the gods and god of the sky and thunder.",
"hera,juno|**Hera** (Greek) = **Juno** (Roman): queen of the gods, goddess of marriage.",
"poseidon,neptune|**Poseidon** (Greek) = **Neptune** (Roman): god of the sea.",
"hades,pluto|**Hades** (Greek) = **Pluto** (Roman): god of the underworld.",
"athena,minerva|**Athena** (Greek) = **Minerva** (Roman): goddess of wisdom and war strategy.",
"ares,mars|**Ares** (Greek) = **Mars** (Roman): god of war.",
"aphrodite,venus|**Aphrodite** (Greek) = **Venus** (Roman): goddess of love and beauty.",
"hermes,mercury|**Hermes** (Greek) = **Mercury** (Roman): messenger of the gods.",
"apollo|**Apollo** (same name in Greek and Roman): god of the sun, music and healing.",
"artemis,diana|**Artemis** (Greek) = **Diana** (Roman): goddess of the hunt and the Moon.",
"hephaestus,vulcan|**Hephaestus** (Greek) = **Vulcan** (Roman): god of fire and the forge.",
"demeter,ceres|**Demeter** (Greek) = **Ceres** (Roman): goddess of the harvest.",
"dionysus,bacchus|**Dionysus** (Greek) = **Bacchus** (Roman): god of wine."
  ]);
  var MISC = table([
"seven wonders of the ancient world,7 wonders of the ancient world|Great Pyramid of Giza, Hanging Gardens of Babylon, Statue of Zeus at Olympia, Temple of Artemis at Ephesus, Mausoleum at Halicarnassus, Colossus of Rhodes, Lighthouse of Alexandria. Only the Great Pyramid survives.",
"seven deadly sins|Pride, greed, lust, envy, gluttony, wrath and sloth.",
"seven wonders of the modern world,new seven wonders|The New 7 Wonders (2007): Great Wall of China, Petra, Christ the Redeemer, Machu Picchu, Chichén Itzá, the Colosseum and the Taj Mahal.",
"patron saints of the uk,patron saints|England: St George (23 April). Scotland: St Andrew (30 November). Wales: St David (1 March). Ireland: St Patrick (17 March).",
"national flowers of the uk,national flowers|England: Tudor rose. Scotland: thistle. Wales: daffodil (and leek). Northern Ireland: shamrock (flax is also used).",
"union jack,union flag|The Union Flag combines the crosses of St George (England), St Andrew (Scotland) and St Patrick (Ireland). Wales is not represented.",
"national anthem of the uk,uk national anthem|The UK's national anthem is 'God Save the King' (the wording changes with the monarch's gender).",
"emergency number uk,uk emergency number,emergency number|UK emergency number: **999** (or **112**). EU: 112. USA/Canada: 911. Australia: 000.",
"voting age uk,voting age in the uk|The UK voting age is **18** (16 in Scotland and Wales for devolved elections).",
"driving age uk,legal driving age in the uk|In the UK you can get a provisional driving licence at **15 years 9 months** and drive a car from **17**.",
"leap year|A leap year has 366 days. It is every 4 years, except century years unless divisible by 400 (2000 was a leap year, 1900 was not).",
"months with 31 days,which months have 31 days|January, March, May, July, August, October and December have 31 days. April, June, September and November have 30; February has 28 or 29.",
"seasons uk,four seasons|The four seasons: spring, summer, autumn and winter. Meteorological UK seasons: spring Mar–May, summer Jun–Aug, autumn Sep–Nov, winter Dec–Feb.",
"how many weeks in a year,weeks in a year|A year has **52 weeks** plus 1 day (2 in a leap year).",
"rainbow colours,colours of the rainbow|The rainbow colours: red, orange, yellow, green, blue, indigo, violet (Richard Of York Gave Battle In Vain).",
"primary colours|Primary colours of light: red, green, blue. Primary pigments (paint): red, yellow, blue (or cyan, magenta, yellow for printing).",
"how many cups in a pint,cups in a pint|There are **2 US cups in a US pint** (16 fl oz); a UK pint is 20 fl oz (568 ml).",
"how many ml in a cup|A US cup is about **240 ml**; a metric cup is 250 ml.",
"how many ml in a tablespoon,tablespoon in ml|A tablespoon is **15 ml** (UK/metric); a teaspoon is **5 ml**.",
"how many grams in an ounce,ounce in grams|1 ounce = **28.35 g**; 1 pound = 453.6 g.",
"how many pounds in a stone,pounds in a stone|1 stone = **14 pounds** (6.35 kg).",
"how many ml in a pint,pint in ml|A UK pint = **568 ml**; a US pint = 473 ml.",
"celsius to fahrenheit|°F = °C × 9/5 + 32. Example: 20 °C = 68 °F; 100 °C = 212 °F.",
"fahrenheit to celsius|°C = (°F − 32) × 5/9. Example: 98.6 °F = 37 °C.",
"how many days until christmas|Christmas Day is 25 December every year."
  ]);
  function calendar(low, pl) {
    var t = clean(low), m;
    if ((m = t.match(/^(?:when|what date|what day) (?:is|was|will be) easter(?: sunday)?(?: in| of)? ?(\d{4})?$/))) { var y = +(m[1] || new Date().getFullYear()); if (y >= 1583 && y <= 4099) return A("Easter Sunday " + y + " is **" + dstr(easter(y)) + "** (Good Friday is two days before).") }
    if ((m = t.match(/^(?:when|what date|what day) (?:is|was|will be) (?:mothering sunday|mother'?s day)(?: in| of)? ?(\d{4})?(?: uk| in the uk)?$/))) { var y2 = +(m[1] || new Date().getFullYear()); if (y2 >= 1583 && y2 <= 4099) return A("Mothering Sunday (UK Mother's Day) in " + y2 + " is **" + dstr(new Date(easter(y2).getTime() - 21 * 864e5)) + "**, three weeks before Easter. (US Mother's Day is the second Sunday of May: " + dstr(nthWeekday(y2, 4, 0, 2)) + ".)"); }
    if ((m = t.match(/^(?:when|what date|what day) (?:is|was|will be) father'?s day(?: in| of)? ?(\d{4})?$/))) { var y3 = +(m[1] || new Date().getFullYear()); return A("Father's Day (UK and US) in " + y3 + " is **" + dstr(nthWeekday(y3, 5, 0, 3)) + "** (third Sunday of June)."); }
    if ((m = t.match(/^(?:when|what date|what day) (?:is|was|will be) thanksgiving(?: in| of)? ?(\d{4})?$/))) { var y4 = +(m[1] || new Date().getFullYear()); return A("US Thanksgiving in " + y4 + " is **" + dstr(nthWeekday(y4, 10, 4, 4)) + "** (fourth Thursday of November)."); }
    if ((m = t.match(/^(?:when|what date|what day) (?:is|was|will be) remembrance (?:sunday|day)(?: in| of)? ?(\d{4})?$/))) { var y5 = +(m[1] || new Date().getFullYear()), d11 = new Date(Date.UTC(y5, 10, 11)), dow = d11.getUTCDay(), off = dow <= 3 ? -dow : 7 - dow; return A("Remembrance Sunday " + y5 + " is **" + dstr(new Date(d11.getTime() + off * 864e5)) + "** (the Sunday nearest 11 November). Armistice Day is 11 November."); }
    var FIX = { christmas: "Christmas Day is **25 December**.", "christmas eve": "Christmas Eve is **24 December**.", "boxing day": "Boxing Day is **26 December**.", halloween: "Halloween is **31 October**.", "bonfire night": "Bonfire Night (Guy Fawkes Night) is **5 November**.", "guy fawkes night": "Guy Fawkes Night is **5 November**.", "valentine's day": "Valentine's Day is **14 February**.", "valentines day": "Valentine's Day is **14 February**.", "new year's day": "New Year's Day is **1 January**.", "new years day": "New Year's Day is **1 January**.", "new year's eve": "New Year's Eve is **31 December**.", "burns night": "Burns Night is **25 January**.", "st george's day": "St George's Day is **23 April**.", "st patrick's day": "St Patrick's Day is **17 March**.", "st andrew's day": "St Andrew's Day is **30 November**.", "st david's day": "St David's Day is **1 March**.", "april fools day": "April Fools' Day is **1 April**.", "april fool's day": "April Fools' Day is **1 April**.", "independence day": "US Independence Day is **4 July**.", "pancake day": "Pancake Day (Shrove Tuesday) is the day before Ash Wednesday, **47 days before Easter Sunday**.", "shrove tuesday": "Shrove Tuesday is **47 days before Easter Sunday**.", "ash wednesday": "Ash Wednesday is **46 days before Easter Sunday**.", "good friday": "Good Friday is **two days before Easter Sunday**." };
    if ((m = t.match(/^(?:when|what date|what day) (?:is|was) (.+)$/)) && FIX[m[1].trim()]) return A(FIX[m[1].trim()]);
    if ((m = t.match(/^(?:what )?(?:star sign|zodiac(?: sign)?) (?:is|am i if|for|if (?:you are )?born on) (?:someone born on |born on |my birthday is |the )?(\d{1,2})(?:st|nd|rd|th)? (?:of )?([a-z]+)$/)) || (m = t.match(/^(?:what )?(?:star sign|zodiac(?: sign)?) is (?:the )?([a-z]+) (\d{1,2})(?:st|nd|rd|th)?$/))) {
      var dd, mo; if (/^\d/.test(m[1])) { dd = +m[1]; mo = MN.map(function (x) { return x.toLowerCase(); }).indexOf(m[2]) + 1; } else { dd = +m[2]; mo = MN.map(function (x) { return x.toLowerCase(); }).indexOf(m[1]) + 1; }
      if (mo > 0 && dd >= 1 && dd <= 31) for (var i = 0; i < ZOD.length; i++) { var z = ZOD[i]; if ((mo === z[1] && dd >= z[2]) || (mo === z[3] && dd <= z[4])) return A("Born on " + dd + " " + MN[mo - 1] + ": **" + z[0] + "** (" + z[2] + " " + MN[z[1] - 1].slice(0, 3) + " – " + z[4] + " " + MN[z[3] - 1].slice(0, 3) + ")."); }
    }
    if ((m = t.match(/^(?:what is |what's |whats )?(?:the )?birthstone (?:for|of) ([a-z]+)$/)) || (m = t.match(/^(?:what is |what's )?([a-z]+) birthstone$/))) { var bi = MN.map(function (x) { return x.toLowerCase(); }).indexOf(m[1]); if (bi >= 0) return A("The birthstone for " + MN[bi] + " is **" + STONES[bi] + "**."); }
    if ((m = t.match(/^(?:what is |what's )?(?:the )?(\d{1,2})(?:st|nd|rd|th)? (?:wedding )?anniversary(?: gift| present| theme)?$/)) || (m = t.match(/^(?:what is |what's )?(?:the )?(?:wedding )?anniversary (?:gift|present) for (?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: anniversary| year)?$/))) { var n = +m[1]; if (ANNIV[n]) return A("Traditional gift for the **" + n + (n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th") + "** wedding anniversary: **" + ANNIV[n] + "**."); }
    if ((m = t.match(/^(?:what is )?gas mark (1\/4|1\/2|\d) (?:in|to) (?:celsius|fahrenheit|degrees|c|f)?$/)) || (m = t.match(/^gas mark (1\/4|1\/2|\d)$/))) { if (GAS[m[1]]) return A("Gas mark " + m[1] + " = **" + GAS[m[1]] + "**."); }
    if ((m = t.match(/^(?:what is )?(\d{3}) ?(?:degrees )?(?:c|celsius) (?:in|to) gas mark$/))) { var best = null, c = +m[1]; Object.keys(GAS).forEach(function (k) { var v = +GAS[k].split(" ")[0]; if (v === c) best = k; }); if (best) return A(c + " °C = **gas mark " + best + "**."); }
    if ((m = t.match(/^(?:what is |what's )?(?:the )?(?:greek|roman) (?:god|goddess) (?:of|equivalent of|name for) ([a-z]+)$/)) || (m = t.match(/^who (?:was|is) (?:the )?(?:greek |roman )?(?:god|goddess) ([a-z]+)$/)) || (m = t.match(/^who (?:was|is) ([a-z]+)$/))) { if (GODS[m[1]]) return A(GODS[m[1]]); }
    var mm = t.match(/^(?:what(?:'s| is| are)|whats|tell me about|define|list(?: of)?)\s*(?:the )?(.*)$/), key = (mm ? mm[1] : t).replace(/^(?:the )/, "").trim();
    if (MISC[key]) return A(MISC[key]);
    return null;
  }

  F.extend(function (q, low, pl) { return english(low) || languages(low) || landmarks(low) || sport(low) || calendar(low, pl); });
})(typeof window !== "undefined" ? window : globalThis);
