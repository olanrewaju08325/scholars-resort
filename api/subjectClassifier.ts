export interface SubjectSignature {
  canonicalName: string;
  strongTerms: string[];
  mediumTerms: string[];
}

export interface SubjectClassificationResult {
  assignedSubject: string;
  detectedSubject: string | null;
  confidence: 'high' | 'medium' | 'low';
  assignedScore: number;
  detectedScore: number;
  matchedTerms: string[];
  issueType: 'wrong_subject' | 'unlinked_subject' | null;
}

const CANONICAL_ALIAS_MAP: Record<string, string> = {
  'use of english': 'Use of English',
  'english': 'Use of English',
  'english language': 'Use of English',
  'use-of-english': 'Use of English',
  'eng': 'Use of English',
  'general english': 'Use of English',

  'mathematics': 'Mathematics',
  'maths': 'Mathematics',
  'math': 'Mathematics',
  'general mathematics': 'Mathematics',
  'mth': 'Mathematics',

  'physics': 'Physics',
  'phy': 'Physics',

  'chemistry': 'Chemistry',
  'chem': 'Chemistry',
  'chm': 'Chemistry',

  'biology': 'Biology',
  'bio': 'Biology',

  'agricultural science': 'Agricultural Science',
  'agric': 'Agricultural Science',
  'agric science': 'Agricultural Science',
  'agriculture': 'Agricultural Science',
  'agr': 'Agricultural Science',

  'economics': 'Economics',
  'econ': 'Economics',
  'ecn': 'Economics',

  'commerce': 'Commerce',
  'comm': 'Commerce',
  'com': 'Commerce',

  'principles of accounts': 'Principles of Accounts',
  'accounting': 'Principles of Accounts',
  'accounts': 'Principles of Accounts',
  'financial accounting': 'Principles of Accounts',
  'accountancy': 'Principles of Accounts',
  'acc': 'Principles of Accounts',

  'government': 'Government',
  'govt': 'Government',
  'gov': 'Government',

  'literature in english': 'Literature in English',
  'literature': 'Literature in English',
  'lit in eng': 'Literature in English',
  'lit-in-eng': 'Literature in English',
  'english literature': 'Literature in English',
  'lit': 'Literature in English',

  'christian religious studies': 'Christian Religious Studies',
  'crs': 'Christian Religious Studies',
  'crk': 'Christian Religious Studies',
  'christian religious knowledge': 'Christian Religious Studies',
  'christian studies': 'Christian Religious Studies',

  'islamic religious studies': 'Islamic Religious Studies',
  'irs': 'Islamic Religious Studies',
  'irk': 'Islamic Religious Studies',
  'islamic religious knowledge': 'Islamic Religious Studies',
  'islamic studies': 'Islamic Religious Studies',

  'geography': 'Geography',
  'geo': 'Geography',

  'computer studies': 'Computer Studies',
  'computer science': 'Computer Studies',
  'ict': 'Computer Studies',
  'data processing': 'Computer Studies',

  'history': 'History',
  'hist': 'History',

  'french': 'French',
  'hausa': 'Hausa',
  'igbo': 'Igbo',
  'yoruba': 'Yoruba',
};

export function normalizeCanonicalSubjectNameServer(raw?: string | null): string {
  if (!raw) return 'Unlinked';
  const cleaned = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  return CANONICAL_ALIAS_MAP[cleaned] || String(raw).trim();
}

export const SUBJECT_SIGNATURES: SubjectSignature[] = [
  {
    canonicalName: 'Christian Religious Studies',
    strongTerms: [
      'jesus christ', 'apostle paul', 'saul of tarsus', 'john the baptist', 'holy spirit',
      'new testament', 'old testament', 'acts of the apostles', 'corinthians', 'galatians',
      'ephesians', 'philippians', 'thessalonians', 'pharisees', 'sadducees', 'sanhedrin',
      'gentiles', 'pentecost', 'crucifixion', 'resurrection', 'ascension', 'betrayed jesus',
      'mount sinai', 'ten commandments', 'golden calf', 'ark of the covenant', 'king david',
      'king solomon', 'king ahab', 'jezebel', 'nebuchadnezzar', 'belshazzar', 'cyrus',
      'nehemiah', 'ezekiel', 'jeremiah', 'isaiah', 'hosea', 'amos', 'elijah', 'elisha',
      'moses', 'aaron', 'joshua', 'gideon', 'samuel', 'saul', 'absalom', 'bathsheba',
      'matthew', 'mark', 'luke', 'nicodemus', 'zacchaeus', 'lazarus', 'pontius pilate',
      'herod', 'bethlehem', 'nazareth', 'galilee', 'gethsemane', 'calvary', 'golgotha',
      'parable of', 'sermon on the mount', 'beatitudes', 'prodigal son', 'good samaritan',
      'lord\'s supper', 'great commission', 'baptism', 'circumcision', 'covenant with abraham',
      'isaac', 'esau', 'jacob', 'potiphar', 'pharaoh', 'passover', 'manna', 'jericho',
      'rehoboam', 'jeroboam', 'hezekiah', 'josiah', 'gehazi', 'naaman', 'manasseh',
      'shadrach', 'meshach', 'abednego', 'judas iscariot', 'barnabas', 'stephen the martyr',
      'cornelius', 'lydia', 'apollo', 'timothy', 'philemon', 'james the brother',
      'book of revelation', 'gospel according to', 'messiah', 'disciples', 'synagogue'
    ],
    mediumTerms: [
      'bible', 'biblical', 'scripture', 'christ', 'apostle', 'prophet', 'israelites',
      'jerusalem', 'judea', 'samaria', 'antioch', 'damascus', 'salvation', 'righteousness',
      'sinners', 'repentance', 'eternal life', 'miracle', 'faith in god', 'pray', 'fasting',
      'anointed', 'tabernacle', 'high priest', 'levi', 'judah', 'canaan', 'egypt', 'babylon'
    ]
  },
  {
    canonicalName: 'Islamic Religious Studies',
    strongTerms: [
      'prophet muhammad', 'qur\'an', 'quran', 'surah', 'hadith', 'sunnah', 'hijrah',
      'makkah', 'mecca', 'madinah', 'medina', 'zakat', 'salat', 'sawm', 'hajj', 'umrah',
      'shahadah', 'tawhid', 'shirk', 'ramadan', 'laylatul qadr', 'khadijah', 'aisha',
      'abu bakr', 'umar ibn', 'uthman ibn', 'ali ibn abi talib', 'rightly guided caliphs',
      'khulafa', 'battle of badr', 'battle of uhud', 'hudaybiyyah', 'ka\'bah', 'kaaba',
      'qiblah', 'wudu', 'ablution', 'tayammum', 'janazah', 'jum\'ah', 'imam', 'muezzin',
      'al-bukhari', 'sahih muslim', 'tafsir', 'fiqh', 'shari\'ah', 'shariah', 'jihad',
      'ansar', 'muhajirun', 'abraham in islam', 'ibrahim', 'ismail', 'jibril'
    ],
    mediumTerms: [
      'allah', 'islamic', 'muslim', 'mosque', 'masjid', 'caliph', 'revelation', 'ayat',
      'verse of', 'fasting in ramadan', 'alms', 'pilgrimage'
    ]
  },
  {
    canonicalName: 'Mathematics',
    strongTerms: [
      'quadratic equation', 'simultaneous equation', 'logarithm', 'trigonometric',
      'determinant of matrix', 'inverse matrix', 'arithmetic progression', 'geometric progression',
      'nth term', 'differentiate', 'dy/dx', 'integral of', 'polynomial', 'factorize',
      'gradient of the line', 'equation of the line', 'chord of a circle', 'cyclic quadrilateral',
      'standard deviation', 'mean deviation', 'variance of', 'venn diagram', 'binary operation',
      'surds', 'rationalize the denominator', 'compound interest', 'simple interest',
      'permutation', 'combination', 'probability that', 'sample space', 'binomial expansion',
      'inequality', 'interior angle', 'exterior angle', 'polygon', 'bearing of', 'elevation',
      'sin θ', 'cos θ', 'tan θ', 'cosec', 'cotangent', 'secant', 'pythagoras'
    ],
    mediumTerms: [
      'solve for x', 'find x', 'find the value of', 'simplify', 'evaluate', 'express in terms of',
      'radius', 'circumference', 'diameter', 'triangle', 'isosceles', 'parallelogram',
      'trapezium', 'cylinder', 'cone', 'sphere', 'volume of', 'surface area', 'base 2',
      'base 10', 'ratio', 'percentage', 'modulus', 'subset', 'intersection', 'union'
    ]
  },
  {
    canonicalName: 'Physics',
    strongTerms: [
      'newton\'s law', 'kinetic energy', 'potential energy', 'momentum', 'impulse',
      'refractive index', 'snell\'s law', 'focal length', 'concave mirror', 'convex lens',
      'ohm\'s law', 'electromotive force', 'internal resistance', 'capacitance', 'capacitor',
      'inductance', 'transformer', 'alternating current', 'magnetic flux', 'electromagnetic',
      'half-life', 'radioactive decay', 'photoelectric effect', 'threshold frequency',
      'work function', 'thermionic emission', 'boyle\'s law', 'charles\' law', 'specific heat capacity',
      'latent heat', 'linear expansivity', 'young\'s modulus', 'hooke\'s law', 'archimedes',
      'upthrust', 'surface tension', 'viscosity', 'terminal velocity', 'projectile motion',
      'centripetal', 'simple harmonic motion', 'wavelength', 'standing wave', 'doppler',
      'resonance', 'faraday\'s law', 'lenz\'s law', 'wheatstone bridge', 'galvanometer'
    ],
    mediumTerms: [
      'velocity', 'acceleration', 'displacement', 'm/s', 'ms^-1', 'ms^-2', 'joule',
      'watt', 'volt', 'ampere', 'ohm', 'hertz', 'tesla', 'kelvin', 'barometer',
      'hydrometer', 'ammeter', 'voltmeter', 'pendulum', 'friction', 'torque', 'pulley'
    ]
  },
  {
    canonicalName: 'Chemistry',
    strongTerms: [
      'periodic table', 'atomic number', 'mass number', 'isotopes', 'electron configuration',
      'ionization energy', 'electronegativity', 'covalent bond', 'ionic bond', 'electrovalent',
      'le chatelier', 'equilibrium constant', 'enthalpy', 'entropy', 'gibbs free energy',
      'faraday\'s first law', 'electrolysis', 'anode', 'cathode', 'electrolyte', 'oxidation number',
      'oxidizing agent', 'reducing agent', 'redox reaction', 'iupac name', 'alkane', 'alkene',
      'alkyne', 'alkanol', 'alkanoic acid', 'esterification', 'saponification', 'polymerization',
      'cracking of petroleum', 'fractional distillation', 'allotropes', 'haber process',
      'contact process', 'titration', 'molarity', 'molar mass', 'avogadro', 'ph value',
      'weak acid', 'strong base', 'buffer solution', 'graham\'s law', 'dalton\'s law'
    ],
    mediumTerms: [
      'mole', 'moles', 'reagent', 'precipitate', 'catalyst', 'endothermic', 'exothermic',
      'hydrocarbon', 'isomerism', 'functional group', 'halogen', 'alkali metal', 'transition metal',
      'solubility', 'saturated solution', 'effervescence', 'litmus', 'phenolphthalein',
      'h2so4', 'hcl', 'naoh', 'caco3', 'nh3', 'co2'
    ]
  },
  {
    canonicalName: 'Biology',
    strongTerms: [
      'mitochondria', 'chloroplast', 'ribosome', 'endoplasmic reticulum', 'golgi apparatus',
      'photosynthesis', 'cellular respiration', 'glycolysis', 'krebs cycle', 'mitosis', 'meiosis',
      'chromosome', 'alleles', 'genotype', 'phenotype', 'mendel\'s law', 'recessive', 'homozygous',
      'osmosis', 'plasmolysis', 'transpiration', 'xylem', 'phloem', 'stomata', 'vascular bundle',
      'nephron', 'glomerulus', 'bowman\'s capsule', 'homeostasis', 'endocrine', 'thyroxine',
      'adrenaline', 'insulin', 'synapse', 'neuron', 'reflex arc', 'cerebellum', 'medulla oblongata',
      'cochlea', 'retina', 'hemoglobin', 'erythrocytes', 'leukocytes', 'platelets', 'pulmonary artery',
      'food chain', 'trophic level', 'ecological succession', 'mutualism', 'commensalism', 'parasitism',
      'nitrogen fixation', 'denitrifying bacteria', 'mammalian heart', 'binomial nomenclature'
    ],
    mediumTerms: [
      'enzyme', 'amylase', 'pepsin', 'digestion', 'villi', 'alveoli', 'excretion',
      'reproduction', 'pollination', 'fertilization', 'germination', 'metamorphosis',
      'ecosystem', 'habitat', 'biome', 'vertebrate', 'arthropod', 'mammals', 'amphibian'
    ]
  },
  {
    canonicalName: 'Agricultural Science',
    strongTerms: [
      'crop rotation', 'shifting cultivation', 'soil profile', 'soil erosion', 'soil ph',
      'loamy soil', 'clayey soil', 'green manure', 'farmyard manure', 'compost', 'npk fertilizer',
      'ruminant', 'monogastric', 'poultry farming', 'broiler', 'incubation', 'castration',
      'artificial insemination', 'pasture management', 'taungya system', 'agroforestry',
      'cassava mosaic', 'black pod disease', 'swollen shoot', 'newcastle disease', 'coccidiosis',
      'trypanosomiasis', 'tsetse fly', 'fish pond', 'fingerlings', 'apiculture', 'tractors',
      'harrow', 'plough', 'ridger', 'agricultural extension', 'land tenure'
    ],
    mediumTerms: [
      'livestock', 'cattle', 'sheep', 'goat', 'crop yield', 'weed control', 'herbicide',
      'pesticide', 'irrigation', 'drainage', 'harvester', 'mulching', 'silage', 'hay'
    ]
  },
  {
    canonicalName: 'Use of English',
    strongTerms: [
      'nearest in meaning', 'most nearly opposite in meaning', 'opposite in meaning',
      'best completes the sentence', 'emphatic stress', 'same vowel sound', 'same consonant sound',
      'underlined word', 'in each of the following sentences', 'choose the option that best',
      'correctly punctuated', 'grammatically correct', 'antonym', 'synonym', 'idiomatic expression',
      'register', 'phonetic symbol', 'stress pattern', 'primary stress', 'rhyme with'
    ],
    mediumTerms: [
      'sentence', 'clause', 'phrase', 'noun', 'pronoun', 'adjective', 'adverb', 'preposition',
      'conjunction', 'passage', 'comprehension', 'lexis', 'structure', 'vowel', 'consonant'
    ]
  },
  {
    canonicalName: 'Literature in English',
    strongTerms: [
      'figure of speech', 'personification', 'onomatopoeia', 'alliteration', 'assonance',
      'oxymoron', 'hyperbole', 'synecdoche', 'metonymy', 'euphemism', 'soliloquy',
      'dramatic irony', 'foreshadowing', 'flashback', 'protagonist', 'antagonist',
      'tragic flaw', 'hamartia', 'catharsis', 'blank verse', 'iambic pentameter',
      'rhyme scheme', 'sonnet', 'elegy', 'ballad', 'epic poem', 'stanza', 'enjambment',
      'lion and the jewel', 'second class citizen', 'look back in anger', 'unexpected joy at dawn',
      'wole soyinka', 'chinua achebe', 'chika unigwe', 'buchi emecheta'
    ],
    mediumTerms: [
      'poem', 'poet', 'playwright', 'novelist', 'stanzas', 'metaphor', 'simile', 'irony',
      'imagery', 'theme', 'characterization', 'setting', 'plot', 'dialogue', 'drama', 'prose'
    ]
  },
  {
    canonicalName: 'Government',
    strongTerms: [
      'separation of powers', 'rule of law', 'checks and balances', 'federalism',
      'confederation', 'unitary system', 'parliamentary system', 'presidential system',
      'electoral commission', 'inec', 'franchise', 'suffrage', 'gerrymandering',
      'bicameral legislature', 'unicameral', 'veto power', 'impeachment', 'civil service',
      'public corporation', 'local government', 'indirect rule', 'assimilation policy',
      'clifford constitution', 'richards constitution', 'macpherson constitution',
      'lyttleton constitution', 'ecowas', 'african union', 'commonwealth of nations',
      'united nations', 'security council', 'non-aligned movement', 'sovereignty', 'pressure group'
    ],
    mediumTerms: [
      'constitution', 'legislature', 'executive', 'judiciary', 'democracy', 'autocracy',
      'monarchy', 'political party', 'manifesto', 'citizenship', 'colonialism', 'nationalism'
    ]
  },
  {
    canonicalName: 'Economics',
    strongTerms: [
      'law of demand', 'law of supply', 'elasticity of demand', 'cross elasticity',
      'diminishing marginal utility', 'marginal utility', 'indifference curve',
      'production possibility curve', 'opportunity cost', 'scale of preference',
      'economies of scale', 'perfect competition', 'monopoly', 'oligopoly',
      'monopolistic competition', 'gross domestic product', 'national income',
      'multiplier', 'inflation', 'deflation', 'central bank', 'monetary policy',
      'fiscal policy', 'open market operations', 'balance of payments', 'comparative advantage',
      'malthusian theory', 'division of labour', 'factors of production'
    ],
    mediumTerms: [
      'scarcity', 'demand curve', 'supply curve', 'equilibrium price', 'marginal cost',
      'average cost', 'fixed cost', 'variable cost', 'gdp', 'gnp', 'taxation', 'tariff', 'budget'
    ]
  },
  {
    canonicalName: 'Commerce',
    strongTerms: [
      'bill of lading', 'bill of exchange', 'promissory note', 'letter of credit',
      'consignment note', 'proforma invoice', 'credit note', 'debit note',
      'sole proprietorship', 'limited liability company', 'public limited company',
      'memorandum of association', 'articles of association', 'certificate of incorporation',
      'stock exchange', 'chamber of commerce', 'bonded warehouse', 'marine insurance',
      'indemnity', 'utmost good faith', 'subrogation', 'insurable interest',
      'wholesaler', 'retailer', 'hire purchase', 'credit sale', 'entrepot trade',
      'containerization', 'consumerism', 'privity of contract'
    ],
    mediumTerms: [
      'commerce', 'trade', 'aids to trade', 'warehousing', 'advertising', 'banking',
      'insurance', 'transport', 'communication', 'franchising', 'dividends', 'shareholders'
    ]
  },
  {
    canonicalName: 'Principles of Accounts',
    strongTerms: [
      'trial balance', 'balance sheet', 'trading profit and loss', 'appropriation account',
      'cash book', 'petty cash book', 'imprest system', 'bank reconciliation',
      'unpresented cheques', 'uncredited cheques', 'double entry', 'ledger account',
      'suspense account', 'control account', 'provision for bad debts', 'bad debts',
      'depreciation', 'reducing balance method', 'straight line method', 'accruals',
      'prepayments', 'working capital', 'capital expenditure', 'revenue expenditure',
      'receipts and payments', 'income and expenditure', 'accumulated fund',
      'goodwill', 'partner\'s current account', 'revaluation account', 'single entry'
    ],
    mediumTerms: [
      'debit', 'credit', 'journal', 'assets', 'liabilities', 'capital', 'drawings',
      'gross profit', 'net profit', 'cost of goods sold', 'opening stock', 'closing stock'
    ]
  },
  {
    canonicalName: 'Geography',
    strongTerms: [
      'latitude and longitude', 'great circle', 'equinox', 'solstice', 'coriolis',
      'igneous rock', 'sedimentary rock', 'metamorphic rock', 'weathering', 'exfoliation',
      'ox-bow lake', 'meander', 'delta', 'alluvial fan', 'karst topography', 'stalactite',
      'stalagmite', 'barchan', 'sand dune', 'rift valley', 'fold mountain', 'block mountain',
      'koppen climate', 'savanna vegetation', 'equatorial climate', 'mediterranean climate',
      'river Niger', 'river Benue', 'sokoto plains', 'jos plateau', 'adamawa highlands',
      'contour interval', 'cross section', 'map scale', 'representative fraction'
    ],
    mediumTerms: [
      'climate', 'vegetation', 'relief', 'drainage', 'erosion', 'deposition', 'earthquake',
      'volcano', 'humidity', 'isobar', 'isotherm', 'isohyet', 'population density', 'migration'
    ]
  },
  {
    canonicalName: 'History',
    strongTerms: [
      'sokoto caliphate', 'uthman dan fodio', 'kanem-borno', 'oyo empire', 'alaafin',
      'oyo mesi', 'benin kingdom', 'oba of benin', 'igbo-ukwu', 'nok culture',
      'trans-saharan trade', 'atlantic slave trade', 'abolition of slave trade',
      'berlin conference', 'amalgamation of 1914', 'lord lugard', 'royal niger company',
      'aba women\'s riot', 'ekiti parapo', 'yoruba civil war', 'mali empire', 'songhai empire',
      'mansa musa', 'askia muhammad', 'sunni ali', 'berlin west africa conference',
      'treaty of', 'scrambling for africa', 'indirect rule in nigeria'
    ],
    mediumTerms: [
      'pre-colonial', 'century', 'dynasty', 'caliphate', 'empires', 'kingdom', 'archaeology',
      'oral tradition', 'colonial administration', 'nationalist movement', 'independence'
    ]
  },
  {
    canonicalName: 'Computer Studies',
    strongTerms: [
      'central processing unit', 'arithmetic logic unit', 'control unit', 'random access memory',
      'read only memory', 'operating system', 'binary number', 'hexadecimal', 'octal',
      'logic gate', 'truth table', 'and gate', 'or gate', 'nand gate', 'nor gate', 'xor gate',
      'flowchart', 'pseudocode', 'database management system', 'primary key', 'foreign key',
      'sql', 'relational database', 'local area network', 'wide area network', 'tcp/ip',
      'osi model', 'ip address', 'domain name system', 'firewall', 'phishing', 'trojan horse',
      'ms excel', 'spreadsheet', 'compiler', 'interpreter', 'assembler'
    ],
    mediumTerms: [
      'hardware', 'software', 'algorithm', 'byte', 'kilobyte', 'megabyte', 'bandwidth',
      'router', 'modem', 'keyboard', 'printer', 'malware', 'internet', 'protocol'
    ]
  }
];

function serializeQuestionForClassification(q: {
  question_text?: string | null;
  options?: any;
  explanation?: string | null;
}): string {
  const parts: string[] = [];
  if (q.question_text) parts.push(String(q.question_text));
  if (Array.isArray(q.options)) {
    q.options.forEach((opt: any) => {
      if (typeof opt === 'string') parts.push(opt);
      else if (opt && typeof opt === 'object') parts.push(String(opt.text || opt.label || ''));
    });
  } else if (q.options && typeof q.options === 'object') {
    Object.values(q.options).forEach((v) => parts.push(String(v || '')));
  } else if (typeof q.options === 'string') {
    parts.push(q.options);
  }
  if (q.explanation) parts.push(String(q.explanation));
  return parts.join(' ').toLowerCase().replace(/\s+/g, ' ');
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scoreSignature(text: string, sig: SubjectSignature): { score: number; matched: string[] } {
  let score = 0;
  const matched: string[] = [];

  for (const term of sig.strongTerms) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}([^a-z0-9]|$)`, 'i');
    if (pattern.test(text)) {
      score += 4;
      matched.push(term);
    }
  }

  for (const term of sig.mediumTerms) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}([^a-z0-9]|$)`, 'i');
    if (pattern.test(text)) {
      score += 1.5;
      matched.push(term);
    }
  }

  return { score, matched };
}

export function classifyQuestionSubject(q: {
  subject_id?: string | null;
  assigned_subject_name?: string | null;
  question_text?: string | null;
  options?: any;
  explanation?: string | null;
}): SubjectClassificationResult {
  const assignedSubject = normalizeCanonicalSubjectNameServer(q.assigned_subject_name);
  const fullText = serializeQuestionForClassification(q);

  const scores = SUBJECT_SIGNATURES.map((sig) => {
    const { score, matched } = scoreSignature(fullText, sig);
    return {
      canonicalName: sig.canonicalName,
      score,
      matched
    };
  }).sort((a, b) => b.score - a.score);

  const best = scores[0];
  const assignedEntry = scores.find((s) => s.canonicalName === assignedSubject);
  const assignedScore = assignedEntry ? assignedEntry.score : 0;

  if (!q.subject_id || assignedSubject === 'Unlinked') {
    const hasDetection = best && best.score >= 3;
    return {
      assignedSubject: 'Unlinked',
      detectedSubject: hasDetection ? best.canonicalName : null,
      confidence: best && best.score >= 6 ? 'high' : hasDetection ? 'medium' : 'low',
      assignedScore: 0,
      detectedScore: best?.score || 0,
      matchedTerms: best?.matched?.slice(0, 6) || [],
      issueType: 'unlinked_subject'
    };
  }

  // Determine whether this question strongly belongs to a DIFFERENT subject
  if (best && best.canonicalName !== assignedSubject) {
    const scoreDiff = best.score - assignedScore;

    // Extra guard for Use of English comprehension passages that may quote historical/religious topics
    const minScoreRequired = assignedSubject === 'Use of English' ? 7 : 4;
    const minDiffRequired = assignedSubject === 'Use of English' ? 5 : 3;

    if (best.score >= minScoreRequired && scoreDiff >= minDiffRequired && assignedScore <= 2) {
      const confidence: 'high' | 'medium' | 'low' =
        best.score >= 8 && assignedScore === 0 ? 'high' : 'medium';

      return {
        assignedSubject,
        detectedSubject: best.canonicalName,
        confidence,
        assignedScore,
        detectedScore: best.score,
        matchedTerms: best.matched.slice(0, 6),
        issueType: 'wrong_subject'
      };
    }
  }

  return {
    assignedSubject,
    detectedSubject: best && best.score >= 3 ? best.canonicalName : assignedSubject,
    confidence: 'low',
    assignedScore,
    detectedScore: best?.score || 0,
    matchedTerms: assignedEntry?.matched?.slice(0, 4) || [],
    issueType: null
  };
}
