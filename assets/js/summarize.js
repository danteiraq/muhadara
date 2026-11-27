/**
 * summarize.js — المحرك المحلي الاستخراجي (TF-IDF) وبناء نموذج المحاضرة،
 * إضافة إلى تنقية مخرجات المحرك السحابي وتحويلها إلى النموذج نفسه.
 *
 * المحرك المحلي استخراجي فقط: لا يترجم، ولا يختلق معلومات. عند طلب الترجمة
 * دون محرك سحابي يظهر تنبيه صريح بذلك بدلاً من الادعاء بوجود ترجمة.
 */

import { GENERAL_SUBJECT, LIMITS, MODE_MAP, SUBJECTS } from './config.js';
import {
  arabicRatio,
  clamp,
  normalizeForMatch,
  normalizeWhitespace,
  nowIso,
  splitSentences,
  stripMarkdown,
  truncate,
  uid,
  uniqueBy
} from './utils.js';

/* ------------------------------------------------------------------ */
/* كلمات التوقف                                                        */
/* ------------------------------------------------------------------ */

const AR_STOPWORDS = new Set(
  `من في على إلى عن مع هذا هذه ذلك تلك التي الذي الذين اللاتي اللواتي ما لا لم لن إن أن إذا كما قد كان كانت يكون تكون هو هي هم هن نحن أنا أنت أنتم أنتن و أو ثم بل لكن حتى بين بعد قبل عند لدى كل بعض غير سوى نحو حول خلال ضمن دون فوق تحت أمام خلف حيث متى كيف لماذا أين أي أيضا أيضاً فقط جدا جداً ربما لعله عليه عليها به بها له لها منه منها إليه إليها وقد وكان وهذا وهذه فإن وإن ولا وما ومن وفي وعلى إلا أما إذ إذن الآن اليوم أمس غدا غداً نحوه نحوها مما فيما عما لما كلما بينما حينما عندما لكي كي سوف سي تم يتم جرى يجري أصبح أصبحت يمكن ينبغي يجب أيها أيتها يا نعم كلا حسنا حسناً كذلك أيضا وهكذا عليهما عليهما بهما لهما منهما إليهما هؤلاء أولئك هنا هناك ثمة ذات ذو ذي نفس نفسها نفسه أنفسهم عبر ضد دون سوى إلا أنه أنها إنه إنها كأن كأنه كأنها لعل لعلها ليت ليتها لو لولا لوما أما إما إما سواء بينما`
    .split(/\s+/)
    .filter(Boolean)
);

const EN_STOPWORDS = new Set(
  `the a an and or but if then else of to in on at by for with from as is are was were be been being this that these those it its they them their he she his her we our you your i my me us not no yes do does did have has had will would can could should may might must shall about into over under between among through during before after above below up down out off again further once here there when where why how all any both each few more most other some such only own same so than too very just also however therefore thus etc`
    .split(/\s+/)
    .filter(Boolean)
);

/* ------------------------------------------------------------------ */
/* قاموس مصغّر للمصطلحات الإنجليزية                                    */
/* ------------------------------------------------------------------ */

const EN_GLOSSARY = Object.freeze({
  introduction: 'مقدمة',
  conclusion: 'خاتمة',
  summary: 'ملخص',
  abstract: 'ملخص تنفيذي',
  definition: 'تعريف',
  example: 'مثال',
  examples: 'أمثلة',
  theory: 'نظرية',
  hypothesis: 'فرضية',
  method: 'منهج',
  methodology: 'منهجية',
  approach: 'مقاربة',
  analysis: 'تحليل',
  analyze: 'يحلل',
  data: 'بيانات',
  dataset: 'مجموعة بيانات',
  result: 'نتيجة',
  results: 'نتائج',
  discussion: 'مناقشة',
  research: 'بحث',
  study: 'دراسة',
  problem: 'مشكلة',
  question: 'سؤال',
  answer: 'إجابة',
  solution: 'حل',
  system: 'نظام',
  process: 'عملية',
  structure: 'بنية',
  function: 'وظيفة',
  model: 'نموذج',
  framework: 'إطار',
  concept: 'مفهوم',
  principle: 'مبدأ',
  variable: 'متغير',
  variables: 'متغيرات',
  experiment: 'تجربة',
  observation: 'ملاحظة',
  evidence: 'دليل',
  argument: 'حجة',
  claim: 'ادعاء',
  assumption: 'افتراض',
  chapter: 'فصل',
  section: 'قسم',
  lecture: 'محاضرة',
  university: 'جامعة',
  student: 'طالب',
  teacher: 'معلّم',
  language: 'لغة',
  culture: 'ثقافة',
  history: 'تاريخ',
  society: 'مجتمع',
  economy: 'اقتصاد',
  politics: 'سياسة',
  law: 'قانون',
  education: 'تعليم',
  psychology: 'علم النفس',
  biology: 'علم الأحياء',
  chemistry: 'الكيمياء',
  physics: 'الفيزياء',
  mathematics: 'الرياضيات',
  computer: 'حاسوب',
  algorithm: 'خوارزمية',
  network: 'شبكة',
  database: 'قاعدة بيانات',
  software: 'برمجيات',
  hardware: 'عتاد',
  energy: 'طاقة',
  cell: 'خلية',
  gene: 'جين',
  protein: 'بروتين',
  market: 'سوق',
  demand: 'طلب',
  supply: 'عرض',
  price: 'سعر',
  value: 'قيمة',
  government: 'حكومة',
  democracy: 'ديمقراطية',
  rights: 'حقوق',
  learning: 'تعلّم',
  memory: 'ذاكرة',
  attention: 'انتباه',
  behavior: 'سلوك',
  development: 'تطور',
  growth: 'نمو',
  change: 'تغيير',
  cause: 'سبب',
  effect: 'أثر',
  relationship: 'علاقة',
  comparison: 'مقارنة',
  advantage: 'ميزة',
  disadvantage: 'عيب',
  challenge: 'تحدٍّ',
  opportunity: 'فرصة',
  risk: 'خطر',
  strategy: 'استراتيجية',
  management: 'إدارة',
  organization: 'منظمة',
  communication: 'اتصال',
  information: 'معلومات',
  technology: 'تقنية',
  innovation: 'ابتكار',
  design: 'تصميم',
  implementation: 'تنفيذ',
  evaluation: 'تقييم',
  measurement: 'قياس',
  sample: 'عينة',
  population: 'مجتمع الدراسة',
  correlation: 'ارتباط',
  causation: 'سببية',
  qualitative: 'نوعي',
  quantitative: 'كمي',
  interview: 'مقابلة',
  survey: 'استبيان',
  literature: 'أدبيات',
  reference: 'مرجع',
  references: 'مراجع',
  appendix: 'ملحق',
  figure: 'شكل',
  table: 'جدول',
  graph: 'رسم بياني',
  chart: 'مخطط',
  equation: 'معادلة',
  formula: 'صيغة',
  proof: 'برهان',
  theorem: 'مبرهنة',
  law: 'قانون',
  rule: 'قاعدة',
  property: 'خاصية',
  feature: 'سمة',
  component: 'مكوّن',
  layer: 'طبقة',
  node: 'عقدة',
  input: 'مدخل',
  output: 'مخرج',
  feedback: 'تغذية راجعة',
  control: 'تحكم',
  security: 'أمن',
  privacy: 'خصوصية',
  ethics: 'أخلاقيات',
  responsibility: 'مسؤولية',
  sustainability: 'استدامة',
  environment: 'بيئة',
  climate: 'مناخ',
  health: 'صحة',
  disease: 'مرض',
  treatment: 'علاج',
  diagnosis: 'تشخيص',
  prevention: 'وقاية',
  nutrition: 'تغذية',
  exercise: 'تمرين',
  brain: 'دماغ',
  emotion: 'انفعال',
  motivation: 'دافع',
  personality: 'شخصية',
  intelligence: 'ذكاء',
  artificial: 'اصطناعي',
  machine: 'آلة',
  deep: 'عميق',
  neural: 'عصبي',
  training: 'تدريب',
  testing: 'اختبار',
  validation: 'تحقق',
  accuracy: 'دقة',
  performance: 'أداء',
  efficiency: 'كفاءة',
  optimization: 'تحسين',
  scale: 'مقياس',
  distribution: 'توزيع',
  probability: 'احتمال',
  statistics: 'إحصاء',
  average: 'متوسط',
  median: 'وسيط',
  variance: 'تباين',
  standard: 'معياري',
  deviation: 'انحراف',
  significance: 'دلالة',
  confidence: 'ثقة',
  interval: 'فترة',
  estimate: 'تقدير',
  prediction: 'تنبؤ',
  classification: 'تصنيف',
  regression: 'انحدار',
  clustering: 'تجميع',
  feature: 'سمة',
  label: 'تصنيف',
  class: 'صنف',
  object: 'كائن',
  event: 'حدث',
  state: 'حالة',
  action: 'فعل',
  goal: 'هدف',
  objective: 'هدف',
  plan: 'خطة',
  policy: 'سياسة',
  decision: 'قرار',
  problem: 'مشكلة',
  constraint: 'قيد',
  requirement: 'متطلب',
  user: 'مستخدم',
  interface: 'واجهة',
  interaction: 'تفاعل',
  experience: 'تجربة',
  quality: 'جودة',
  standard: 'معيار',
  protocol: 'بروتوكول',
  service: 'خدمة',
  resource: 'مورد',
  storage: 'تخزين',
  cloud: 'سحابة',
  browser: 'متصفح',
  internet: 'إنترنت',
  web: 'ويب',
  page: 'صفحة',
  document: 'مستند',
  file: 'ملف',
  text: 'نص',
  image: 'صورة',
  video: 'فيديو',
  audio: 'صوت',
  speech: 'كلام',
  voice: 'صوت',
  translation: 'ترجمة',
  language: 'لغة',
  arabic: 'العربية',
  english: 'الإنجليزية',
  grammar: 'نحو',
  vocabulary: 'مفردات',
  sentence: 'جملة',
  paragraph: 'فقرة',
  meaning: 'معنى',
  context: 'سياق',
  metaphor: 'استعارة',
  narrative: 'سرد',
  character: 'شخصية',
  theme: 'موضوع',
  plot: 'حبكة',
  poetry: 'شعر',
  novel: 'رواية',
  author: 'مؤلف',
  reader: 'قارئ',
  audience: 'جمهور',
  media: 'إعلام',
  news: 'أخبار',
  source: 'مصدر',
  bias: 'تحيز',
  objectivity: 'موضوعية',
  propaganda: 'دعاية',
  advertising: 'إعلان',
  brand: 'علامة تجارية',
  consumer: 'مستهلك',
  product: 'منتج',
  service: 'خدمة',
  profit: 'ربح',
  cost: 'تكلفة',
  revenue: 'إيراد',
  investment: 'استثمار',
  capital: 'رأس مال',
  inflation: 'تضخم',
  unemployment: 'بطالة',
  trade: 'تجارة',
  globalization: 'عولمة',
  development: 'تنمية',
  poverty: 'فقر',
  inequality: 'لامساواة',
  welfare: 'رفاه',
  taxation: 'ضرائب',
  budget: 'ميزانية',
  policy: 'سياسة',
  institution: 'مؤسسة',
  authority: 'سلطة',
  legitimacy: 'شرعية',
  citizen: 'مواطن',
  participation: 'مشاركة',
  election: 'انتخاب',
  parliament: 'برلمان',
  constitution: 'دستور',
  judiciary: 'قضاء',
  executive: 'تنفيذي',
  legislature: 'تشريعي',
  federalism: 'فدرالية',
  sovereignty: 'سيادة',
  diplomacy: 'دبلوماسية',
  conflict: 'صراع',
  cooperation: 'تعاون',
  treaty: 'معاهدة',
  alliance: 'تحالف',
  security: 'أمن',
  defense: 'دفاع',
  war: 'حرب',
  peace: 'سلام',
  negotiation: 'تفاوض',
  mediation: 'وساطة',
  resolution: 'قرار',
  sanction: 'عقوبة',
  humanitarian: 'إنساني',
  refugee: 'لاجئ',
  migration: 'هجرة',
  identity: 'هوية',
  diversity: 'تنوع',
  inclusion: 'شمول',
  equity: 'إنصاف',
  justice: 'عدالة',
  freedom: 'حرية',
  equality: 'مساواة',
  human: 'إنسان',
  right: 'حق',
  duty: 'واجب',
  responsibility: 'مسؤولية',
  citizenship: 'مواطنة',
  community: 'مجتمع محلي',
  family: 'أسرة',
  marriage: 'زواج',
  childhood: 'طفولة',
  adolescence: 'مراهقة',
  adulthood: 'بلوغ',
  aging: 'شيخوخة',
  death: 'موت',
  religion: 'دين',
  belief: 'اعتقاد',
  ritual: 'طقس',
  myth: 'أسطورة',
  philosophy: 'فلسفة',
  ethics: 'أخلاق',
  logic: 'منطق',
  epistemology: 'معرفة',
  ontology: 'وجود',
  aesthetics: 'جمال',
  reason: 'عقل',
  truth: 'حقيقة',
  knowledge: 'معرفة',
  reality: 'واقع',
  existence: 'وجود',
  consciousness: 'وعي',
  mind: 'عقل',
  body: 'جسد',
  self: 'ذات',
  other: 'آخر',
  meaning: 'معنى',
  purpose: 'غاية',
  happiness: 'سعادة',
  virtue: 'فضيلة',
  justice: 'عدالة',
  beauty: 'جمال',
  art: 'فن',
  music: 'موسيقى',
  literature: 'أدب',
  architecture: 'عمارة',
  painting: 'رسم',
  sculpture: 'نحت',
  theater: 'مسرح',
  cinema: 'سينما',
  photography: 'تصوير',
  creativity: 'إبداع',
  imagination: 'خيال',
  expression: 'تعبير',
  form: 'شكل',
  content: 'محتوى',
  style: 'أسلوب',
  genre: 'نوع أدبي',
  criticism: 'نقد',
  interpretation: 'تفسير',
  analysis: 'تحليل',
  context: 'سياق',
  history: 'تاريخ',
  culture: 'ثقافة',
  tradition: 'تقليد',
  modernity: 'حداثة',
  progress: 'تقدم',
  revolution: 'ثورة',
  reform: 'إصلاح',
  colonialism: 'استعمار',
  independence: 'استقلال',
  nationalism: 'قومية',
  state: 'دولة',
  nation: 'أمة',
  border: 'حدود',
  territory: 'إقليم',
  geography: 'جغرافيا',
  population: 'سكان',
  urbanization: 'تحضر',
  agriculture: 'زراعة',
  industry: 'صناعة',
  trade: 'تجارة',
  transport: 'نقل',
  infrastructure: 'بنية تحتية',
  communication: 'اتصالات',
  energy: 'طاقة',
  water: 'مياه',
  food: 'غذاء',
  health: 'صحة',
  education: 'تعليم',
  housing: 'إسكان',
  employment: 'توظيف',
  income: 'دخل',
  wealth: 'ثروة',
  class: 'طبقة',
  gender: 'نوع اجتماعي',
  race: 'عرق',
  ethnicity: 'إثنية',
  minority: 'أقلية',
  majority: 'أغلبية',
  discrimination: 'تمييز',
  prejudice: 'تحيز',
  stereotype: 'صورة نمطية',
  racism: 'عنصرية',
  sexism: 'تمييز جنسي',
  inclusion: 'دمج',
  diversity: 'تنوع',
  equity: 'عدالة',
  equality: 'مساواة',
  rights: 'حقوق',
  activism: 'نشاط',
  protest: 'احتجاج',
  movement: 'حركة',
  reform: 'إصلاح',
  policy: 'سياسة',
  law: 'قانون',
  court: 'محكمة',
  judge: 'قاض',
  trial: 'محاكمة',
  evidence: 'دليل',
  witness: 'شاهد',
  crime: 'جريمة',
  punishment: 'عقاب',
  prison: 'سجن',
  police: 'شرطة',
  security: 'أمن',
  terrorism: 'إرهاب',
  violence: 'عنف',
  conflict: 'نزاع',
  war: 'حرب',
  peace: 'سلام',
  diplomacy: 'دبلوماسية',
  treaty: 'معاهدة',
  alliance: 'تحالف',
  negotiation: 'تفاوض',
  mediation: 'وساطة',
  resolution: 'قرار',
  sanction: 'عقوبات',
  humanitarian: 'إنساني',
  refugee: 'لاجئ',
  migration: 'هجرة',
  border: 'حدود',
  sovereignty: 'سيادة',
  nation: 'أمة',
  state: 'دولة',
  government: 'حكومة',
  democracy: 'ديمقراطية',
  election: 'انتخابات',
  parliament: 'برلمان',
  constitution: 'دستور',
  citizen: 'مواطن',
  participation: 'مشاركة',
  legitimacy: 'شرعية',
  authority: 'سلطة',
  institution: 'مؤسسة',
  policy: 'سياسة',
  budget: 'ميزانية',
  taxation: 'ضرائب',
  welfare: 'رفاه',
  poverty: 'فقر',
  inequality: 'لامساواة',
  development: 'تنمية',
  globalization: 'عولمة',
  trade: 'تجارة',
  unemployment: 'بطالة',
  inflation: 'تضخم',
  capital: 'رأس مال',
  investment: 'استثمار',
  revenue: 'إيراد',
  cost: 'تكلفة',
  profit: 'ربح',
  product: 'منتج',
  consumer: 'مستهلك',
  brand: 'علامة تجارية',
  advertising: 'إعلان',
  propaganda: 'دعاية',
  objectivity: 'موضوعية',
  bias: 'تحيز',
  source: 'مصدر',
  news: 'أخبار',
  media: 'إعلام',
  audience: 'جمهور',
  reader: 'قارئ',
  author: 'مؤلف',
  novel: 'رواية',
  poetry: 'شعر',
  plot: 'حبكة',
  theme: 'موضوع',
  character: 'شخصية',
  narrative: 'سرد',
  metaphor: 'استعارة',
  context: 'سياق',
  meaning: 'معنى',
  paragraph: 'فقرة',
  sentence: 'جملة',
  vocabulary: 'مفردات',
  grammar: 'نحو',
  english: 'الإنجليزية',
  arabic: 'العربية',
  language: 'لغة',
  translation: 'ترجمة',
  voice: 'صوت',
  speech: 'كلام',
  audio: 'صوت',
  video: 'فيديو',
  image: 'صورة',
  text: 'نص',
  file: 'ملف',
  document: 'مستند',
  page: 'صفحة',
  web: 'ويب',
  internet: 'إنترنت',
  browser: 'متصفح',
  cloud: 'سحابة',
  storage: 'تخزين',
  resource: 'مورد',
  service: 'خدمة',
  protocol: 'بروتوكول',
  quality: 'جودة',
  experience: 'تجربة',
  interaction: 'تفاعل',
  interface: 'واجهة',
  user: 'مستخدم',
  requirement: 'متطلب',
  constraint: 'قيد',
  decision: 'قرار',
  policy: 'سياسة',
  plan: 'خطة',
  objective: 'هدف',
  goal: 'هدف',
  action: 'فعل',
  state: 'حالة',
  event: 'حدث',
  object: 'كائن',
  class: 'صنف',
  label: 'تصنيف',
  feature: 'سمة',
  clustering: 'تجميع',
  regression: 'انحدار',
  classification: 'تصنيف',
  prediction: 'تنبؤ',
  estimate: 'تقدير',
  interval: 'فترة',
  confidence: 'ثقة',
  significance: 'دلالة',
  deviation: 'انحراف',
  standard: 'معياري',
  variance: 'تباين',
  median: 'وسيط',
  average: 'متوسط',
  statistics: 'إحصاء',
  probability: 'احتمال',
  distribution: 'توزيع',
  scale: 'مقياس',
  optimization: 'تحسين',
  efficiency: 'كفاءة',
  performance: 'أداء',
  accuracy: 'دقة',
  validation: 'تحقق',
  testing: 'اختبار',
  training: 'تدريب',
  neural: 'عصبي',
  deep: 'عميق',
  machine: 'آلة',
  artificial: 'اصطناعي',
  intelligence: 'ذكاء',
  personality: 'شخصية',
  motivation: 'دافع',
  emotion: 'انفعال',
  brain: 'دماغ',
  exercise: 'تمرين',
  nutrition: 'تغذية',
  prevention: 'وقاية',
  diagnosis: 'تشخيص',
  treatment: 'علاج',
  disease: 'مرض',
  health: 'صحة',
  climate: 'مناخ',
  environment: 'بيئة',
  sustainability: 'استدامة',
  responsibility: 'مسؤولية',
  ethics: 'أخلاقيات',
  privacy: 'خصوصية',
  security: 'أمن',
  control: 'تحكم',
  feedback: 'تغذية راجعة',
  output: 'مخرج',
  input: 'مدخل',
  node: 'عقدة',
  layer: 'طبقة',
  component: 'مكوّن',
  property: 'خاصية',
  rule: 'قاعدة',
  theorem: 'مبرهنة',
  proof: 'برهان',
  formula: 'صيغة',
  equation: 'معادلة',
  chart: 'مخطط',
  graph: 'رسم بياني',
  table: 'جدول',
  figure: 'شكل',
  appendix: 'ملحق',
  references: 'مراجع',
  reference: 'مرجع',
  literature: 'أدبيات',
  survey: 'استبيان',
  interview: 'مقابلة',
  quantitative: 'كمي',
  qualitative: 'نوعي',
  causation: 'سببية',
  correlation: 'ارتباط',
  population: 'مجتمع الدراسة',
  sample: 'عينة',
  measurement: 'قياس',
  evaluation: 'تقييم',
  implementation: 'تنفيذ',
  design: 'تصميم',
  innovation: 'ابتكار',
  technology: 'تقنية',
  information: 'معلومات',
  communication: 'اتصال',
  organization: 'منظمة',
  management: 'إدارة',
  strategy: 'استراتيجية',
  risk: 'خطر',
  opportunity: 'فرصة',
  challenge: 'تحدٍّ',
  disadvantage: 'عيب',
  advantage: 'ميزة',
  comparison: 'مقارنة',
  relationship: 'علاقة',
  effect: 'أثر',
  cause: 'سبب',
  change: 'تغيير',
  growth: 'نمو',
  development: 'تطور',
  behavior: 'سلوك',
  attention: 'انتباه',
  memory: 'ذاكرة',
  learning: 'تعلّم',
  rights: 'حقوق',
  democracy: 'ديمقراطية',
  government: 'حكومة',
  value: 'قيمة',
  price: 'سعر',
  supply: 'عرض',
  demand: 'طلب',
  market: 'سوق',
  protein: 'بروتين',
  gene: 'جين',
  cell: 'خلية',
  energy: 'طاقة',
  hardware: 'عتاد',
  software: 'برمجيات',
  database: 'قاعدة بيانات',
  network: 'شبكة',
  algorithm: 'خوارزمية',
  computer: 'حاسوب',
  mathematics: 'الرياضيات',
  physics: 'الفيزياء',
  chemistry: 'الكيمياء',
  biology: 'علم الأحياء',
  psychology: 'علم النفس',
  education: 'تعليم',
  law: 'قانون',
  politics: 'سياسة',
  economy: 'اقتصاد',
  society: 'مجتمع',
  history: 'تاريخ',
  culture: 'ثقافة',
  language: 'لغة',
  teacher: 'معلّم',
  student: 'طالب',
  university: 'جامعة',
  lecture: 'محاضرة',
  section: 'قسم',
  chapter: 'فصل',
  claim: 'ادعاء',
  argument: 'حجة',
  evidence: 'دليل',
  observation: 'ملاحظة',
  experiment: 'تجربة',
  variables: 'متغيرات',
  variable: 'متغير',
  principle: 'مبدأ',
  concept: 'مفهوم',
  framework: 'إطار',
  model: 'نموذج',
  function: 'وظيفة',
  structure: 'بنية',
  process: 'عملية',
  system: 'نظام',
  solution: 'حل',
  answer: 'إجابة',
  question: 'سؤال',
  problem: 'مشكلة',
  study: 'دراسة',
  research: 'بحث',
  discussion: 'مناقشة',
  results: 'نتائج',
  result: 'نتيجة',
  dataset: 'مجموعة بيانات',
  data: 'بيانات',
  analyze: 'يحلل',
  analysis: 'تحليل',
  approach: 'مقاربة',
  methodology: 'منهجية',
  method: 'منهج',
  hypothesis: 'فرضية',
  theory: 'نظرية',
  examples: 'أمثلة',
  example: 'مثال',
  definition: 'تعريف',
  abstract: 'ملخص تنفيذي',
  summary: 'ملخص',
  conclusion: 'خاتمة',
  introduction: 'مقدمة'
});

/* ------------------------------------------------------------------ */
/* التعرّف على المادة الدراسية والربط ثنائي اللغة                       */
/* ------------------------------------------------------------------ */

/** مقابل إنجليزي للمصطلح العربي من القاموس الداخلي، أو null. */
const AR_TO_EN = Object.freeze(
  Object.entries(EN_GLOSSARY).reduce((map, [en, ar]) => {
    const key = normalizeForMatch(ar);
    if (key && !map[key]) map[key] = en;
    return map;
  }, {})
);

export function englishTerm(arabicTerm) {
  const key = normalizeForMatch(arabicTerm);
  return AR_TO_EN[key] || null;
}

/**
 * يحدّد المادة الدراسية من النص بمطابقة كلمات عربية/إنجليزية مألوفة.
 * يعيد {...GENERAL_SUBJECT, score, matched} عند عدم كفاية الأدلة.
 */
export function detectSubject(text) {
  const sample = normalizeForMatch(text).slice(0, 14000);
  if (sample.length < 40) return { ...GENERAL_SUBJECT, score: 0, matched: [] };

  let best = { ...GENERAL_SUBJECT, score: 0, matched: [] };
  for (const subject of SUBJECTS) {
    const words = subject.words.split(/\s+/).filter((word) => word.length >= 3);
    let score = 0;
    const matched = [];
    for (const word of words) {
      const needle = normalizeForMatch(word);
      if (needle.length < 3) continue;
      const arabic = /[\u0600-\u06FF]/.test(needle);
      // السماح بالسوابق العربية الشائعة ولواحق الجمع والتأنيث، وبجمع الإنجليزية.
      const prefix = arabic ? '(?:وال|بال|كال|فال|لل|ال|و|ف|ب|ك|ل)?' : '';
      const stem =
        arabic && needle.length > 4 && needle.endsWith('ه') ? needle.slice(0, -1) : needle;
      const suffix = arabic
        ? '(?:ات|ون|ين|ها|هم|هن|ي|ية|ة|ه)?'
        : needle.length >= 4
          ? '(?:s|es|ed|ing)?'
          : '';
      const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const hits = sample.match(
        new RegExp(`(?:^|[^\\p{L}])${prefix}${escaped}${suffix}(?:$|[^\\p{L}])`, 'giu')
      );
      if (hits?.length) {
        score += Math.min(hits.length, 4);
        matched.push(word);
      }
    }
    if (score > best.score) {
      best = { id: subject.id, ar: subject.ar, en: subject.en, score, matched: matched.slice(0, 8) };
    }
  }

  if (best.score < 3) return { ...GENERAL_SUBJECT, score: best.score, matched: best.matched };
  return {
    ...best,
    confidence: Math.round(Math.min(0.97, 0.5 + best.score * 0.035) * 100) / 100
  };
}

/* ------------------------------------------------------------------ */
/* أدوات مساعدة                                                        */
/* ------------------------------------------------------------------ */

function displayTokenMap(text) {
  const map = new Map();
  const regex = /[\p{L}\p{N}][\p{L}\p{N}\u0640\u0610-\u061A\u064B-\u065F]*/gu;
  for (const match of String(text || '').matchAll(regex)) {
    const original = match[0];
    const normalized = normalizeForMatch(original);
    if (normalized && !map.has(normalized)) map.set(normalized, original);
  }
  return map;
}

function tokenizeForTfidf(text) {
  const tokens = [];
  const regex = /[\p{L}\p{N}][\p{L}\p{N}\u0640\u0610-\u061A\u064B-\u065F]*/gu;
  for (const match of String(text || '').matchAll(regex)) {
    const raw = match[0];
    if (/\d/.test(raw) && raw.length <= 4) continue;
    const normalized = normalizeForMatch(raw);
    if (!normalized || normalized.length < 3) continue;
    if (AR_STOPWORDS.has(normalized) || EN_STOPWORDS.has(normalized)) continue;
    tokens.push(normalized);
  }
  return tokens;
}

function jaccard(a, b) {
  const setA = a instanceof Set ? a : new Set(a);
  const setB = b instanceof Set ? b : new Set(b);
  if (!setA.size || !setB.size) return 0;
  let intersection = 0;
  for (const value of setA) {
    if (setB.has(value)) intersection += 1;
  }
  return intersection / (setA.size + setB.size - intersection);
}

function sentenceSimilarity(a, b) {
  return jaccard(tokenizeForTfidf(a), tokenizeForTfidf(b));
}

function isDefinitionSentence(sentence) {
  return /(?:^|\s)(?:هو|هي|يعرف|تُعرف|يُعرف|تعريفه|تعريفها|يعني|تعني|يُقصد|يقصد|عبارة عن)\s/u.test(
    sentence
  ) || /:\s+\S/u.test(sentence) || /\b(?:is|are|refers to|means|is defined as)\b/i.test(sentence);
}

function isHeadingLine(line) {
  const value = String(line || '').trim();
  if (!value || value.length > 90) return false;
  if (/[.!?؟…]$/u.test(value)) return false;
  if (/:$/u.test(value)) return true;
  if (
    /^(?:الفصل|الباب|المحور|الوحدة|المقدمة|مقدمة|الخاتمة|خاتمة|التمهيد|تمهيد|الخلاصة|خلاصة|تعريف|تعاريف|مثال|أمثلة|ملاحظة|ملاحظات|نتائج|النتائج|المنهج|المنهجية|الهدف|الأهداف|المفاهيم|المصطلحات|تمارين|أسئلة|المراجع|المصادر)\b/u.test(
      value
    )
  ) {
    return true;
  }
  if (
    /^(?:chapter|section|part|unit|introduction|conclusion|summary|definition|example|method|methodology|results|discussion|references|objectives|outline)\b/i.test(
      value
    )
  ) {
    return true;
  }
  return false;
}

function cleanHeading(value, fallback) {
  const heading = String(value || '')
    .replace(/^#{1,6}\s*/u, '')
    .replace(/^[-*•]\s*/u, '')
    .replace(/\s+/g, ' ')
    .replace(/[:：]\s*$/u, '')
    .trim();
  return truncate(heading || fallback, 90);
}

/* ------------------------------------------------------------------ */
/* تقسيم النص إلى أقسام                                                */
/* ------------------------------------------------------------------ */

export function splitIntoSections(text) {
  const value = normalizeWhitespace(text);
  if (!value) return [];
  const lines = value.split('\n');
  const sections = [];
  let current = { heading: '', lines: [] };

  const push = () => {
    const body = current.lines.join('\n').trim();
    if (body || current.heading) {
      sections.push({ heading: current.heading, content: body });
    }
    current = { heading: '', lines: [] };
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (current.lines.length) current.lines.push('');
      continue;
    }
    if (isHeadingLine(line)) {
      if (current.lines.join('\n').trim()) push();
      if (current.heading) push();
      current.heading = cleanHeading(line, '');
      continue;
    }
    current.lines.push(line);
  }
  if (current.lines.join('\n').trim() || current.heading) push();

  const filtered = sections.filter((section) => section.content.trim().length > 0);
  if (!filtered.length) return [{ heading: '', content: value }];

  if (filtered.length > LIMITS.maxSections) {
    const groupSize = Math.ceil(filtered.length / LIMITS.maxSections);
    const merged = [];
    for (let i = 0; i < filtered.length; i += groupSize) {
      const group = filtered.slice(i, i + groupSize);
      const heading = group[0]?.heading || '';
      const content = group
        .map((section) => `${section.heading ? `${section.heading}\n` : ''}${section.content}`)
        .join('\n\n');
      merged.push({ heading, content });
    }
    return merged;
  }
  return filtered;
}

/* ------------------------------------------------------------------ */
/* TF-IDF واستخراج المصطلحات                                          */
/* ------------------------------------------------------------------ */

export function extractKeyTerms(text, limit = 12) {
  const sentences = splitSentences(text);
  if (!sentences.length) return [];
  const tokenized = sentences.map((sentence) => tokenizeForTfidf(sentence));
  const documentFrequency = new Map();
  const termFrequency = new Map();

  tokenized.forEach((tokens) => {
    const seen = new Set(tokens);
    for (const token of tokens) {
      termFrequency.set(token, (termFrequency.get(token) || 0) + 1);
      if (seen.has(token)) {
        documentFrequency.set(token, (documentFrequency.get(token) || 0) + 1);
        seen.delete(token);
      }
    }
  });

  const totalSentences = sentences.length;
  const idf = (token) => Math.log((totalSentences + 1) / ((documentFrequency.get(token) || 0) + 1)) + 1;
  const scored = [];
  for (const [token, tf] of termFrequency.entries()) {
    if (tf < 2 && totalSentences > 8) continue;
    const score = tf * idf(token) * (1 + Math.min(1, token.length / 24));
    scored.push({ token, score, count: tf });
  }
  scored.sort((a, b) => b.score - a.score);

  const display = displayTokenMap(text);
  const terms = [];
  const seen = new Set();
  for (const item of scored) {
    if (terms.length >= limit) break;
    if (seen.has(item.token)) continue;
    seen.add(item.token);
    const original = display.get(item.token) || item.token;
    terms.push({
      term: original,
      normalized: item.token,
      count: item.count,
      score: item.score,
      gloss: EN_GLOSSARY[item.token] || null
    });
  }

  // إضافة عبارات ثنائية متكررة ذات قيمة دلالية.
  const bigrams = new Map();
  for (const tokens of tokenized) {
    for (let i = 0; i < tokens.length - 1; i += 1) {
      const first = tokens[i];
      const second = tokens[i + 1];
      if (first.length < 3 || second.length < 3) continue;
      const key = `${first} ${second}`;
      bigrams.set(key, (bigrams.get(key) || 0) + 1);
    }
  }
  const bigramList = [...bigrams.entries()]
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  for (const [key] of bigramList) {
    if (terms.length >= limit) break;
    const normalized = key;
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    const parts = key.split(' ');
    const original = parts.map((part) => display.get(part) || part).join(' ');
    terms.push({
      term: original,
      normalized,
      count: bigrams.get(key),
      score: bigrams.get(key) * 2,
      gloss: null
    });
  }

  return terms.slice(0, limit);
}

function scoreSentences(sentences, keyTerms = []) {
  const tokenized = sentences.map((sentence) => tokenizeForTfidf(sentence));
  const df = new Map();
  tokenized.forEach((tokens) => {
    for (const token of new Set(tokens)) df.set(token, (df.get(token) || 0) + 1);
  });
  const total = sentences.length;
  const idf = (token) => Math.log((total + 1) / ((df.get(token) || 0) + 1)) + 1;
  const keySet = new Set(keyTerms.map((item) => item.normalized).filter(Boolean));

  return sentences.map((sentence, index) => {
    const tokens = tokenized[index];
    if (!tokens.length) {
      return { index, sentence, score: 0, tokens: new Set() };
    }
    const tf = new Map();
    for (const token of tokens) tf.set(token, (tf.get(token) || 0) + 1);
    let score = 0;
    for (const [token, count] of tf.entries()) {
      const weight = 1 + (keySet.has(token) ? 0.65 : 0);
      score += (1 + Math.log(count)) * idf(token) * weight;
    }
    score /= Math.sqrt(tokens.length) + 1;
    if (index === 0) score *= 1.18;
    else if (index === 1) score *= 1.08;
    else if (index === total - 1) score *= 1.1;
    if (sentence.length < 35) score *= 0.82;
    if (sentence.length > 380) score *= 0.9;
    if (isDefinitionSentence(sentence)) score *= 1.08;
    return { index, sentence, score, tokens: new Set(tokens) };
  });
}

function selectSentences(sentences, count, keyTerms = []) {
  if (!sentences.length || count <= 0) return [];
  const scored = scoreSentences(sentences, keyTerms).sort((a, b) => b.score - a.score);
  const selected = [];
  for (const candidate of scored) {
    if (selected.length >= count) break;
    const tooSimilar = selected.some((item) => jaccard(item.tokens, candidate.tokens) > 0.62);
    if (tooSimilar) continue;
    selected.push(candidate);
  }
  if (selected.length < count) {
    for (const candidate of scored) {
      if (selected.length >= count) break;
      if (!selected.includes(candidate)) selected.push(candidate);
    }
  }
  return selected.sort((a, b) => a.index - b.index);
}

/* ------------------------------------------------------------------ */
/* التعريفات والأسئلة                                                  */
/* ------------------------------------------------------------------ */

function cleanTerm(value) {
  return String(value || '')
    .replace(/^[\s"'«»“”‘’\-–—•*]+/u, '')
    .replace(/[\s"'«»“”‘’\-–—:：,،;؛.]+$/u, '')
    .replace(/^(?:و|ف|ثم)\s+/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectDefinitions(sentences, limit = 6) {
  const definitions = [];
  const seen = new Set();
  const patterns = [
    /^(.{2,70}?)\s*[:：]\s*(.{12,360})$/u,
    /^(.{2,70}?)\s+(?:هو|هي|يُعرَّف|تعريفه|تعريفها|يُعرف|تُعرف|يعني|تعني|يُقصد به|يقصد به|عبارة عن)\s+(.{12,360})$/u,
    /^(.{2,70}?)\s+(?:is|are|refers to|means|is defined as)\s+(.{12,360})$/iu
  ];
  for (const sentence of sentences) {
    if (definitions.length >= limit) break;
    for (const pattern of patterns) {
      const match = sentence.match(pattern);
      if (!match) continue;
      const term = cleanTerm(match[1]);
      const definition = match[2].replace(/\s+/g, ' ').trim();
      const normalized = normalizeForMatch(term);
      if (!term || term.length < 2 || definition.length < 12) continue;
      if (/^(?:هذا|هذه|ذلك|تلك|هو|هي|it|this|that|these|those)$/iu.test(term)) continue;
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      definitions.push({ term, definition });
      break;
    }
  }
  return definitions;
}

function makeQuestion(question, answer) {
  return {
    question: String(question || '').replace(/\s+/g, ' ').trim(),
    answer: String(answer || '').replace(/\s+/g, ' ').trim()
  };
}

export function generateQuestions(sentences, definitions, keyTerms, limit = 8) {
  const questions = [];
  const seen = new Set();
  const push = (question, answer) => {
    if (questions.length >= limit) return;
    const q = String(question || '').trim();
    const a = String(answer || '').trim();
    if (!q || !a) return;
    const key = normalizeForMatch(q);
    if (seen.has(key)) return;
    seen.add(key);
    questions.push(makeQuestion(q, a));
  };

  for (const definition of definitions) {
    if (questions.length >= limit) break;
    push(`ما المقصود بـ «${definition.term}»؟`, definition.definition);
  }

  const candidates = selectSentences(sentences, Math.min(limit * 2, 14), keyTerms);
  for (const item of candidates) {
    if (questions.length >= limit) break;
    const sentence = item.sentence;
    const terms = keyTerms
      .map((term) => term.term)
      .filter((term) => term && sentence.includes(term))
      .sort((a, b) => b.length - a.length);
    if (terms.length) {
      const term = terms[0];
      const blanked = sentence.replace(term, '______');
      if (blanked !== sentence) {
        push(`أكمل الفراغ: «${truncate(blanked, 230)}»`, term);
        continue;
      }
    }
    const keyTerm = keyTerms.find((term) => sentence.includes(term.term));
    if (keyTerm) {
      push(
        `اشرح كيف تناولت المحاضرة «${keyTerm.term}» في السياق التالي: «${truncate(sentence, 160)}».`,
        sentence
      );
    } else {
      push(`وضّح الفكرة التي تعالجها العبارة التالية: «${truncate(sentence, 160)}».`, sentence);
    }
  }

  if (questions.length < limit) {
    for (const term of keyTerms) {
      if (questions.length >= limit) break;
      const containing = sentences.find((sentence) =>
        normalizeForMatch(sentence).includes(normalizeForMatch(term.term))
      );
      const answer =
        term.gloss ||
        (containing ? truncate(containing, 300) : 'مصطلح محوري ورد في المحاضرة، ويُفهم من سياق النص.');
      push(`عرّف المصطلح التالي: «${term.term}».`, answer);
    }
  }

  return questions;
}

/* ------------------------------------------------------------------ */
/* بناء الأقسام                                                        */
/* ------------------------------------------------------------------ */

function sectionTargetCount(sectionSentences, mode) {
  if (mode === 'questions') return Math.min(8, Math.max(4, Math.ceil(sectionSentences.length * 0.35)));
  if (mode === 'explain') return Math.min(12, Math.max(4, Math.ceil(sectionSentences.length * 0.8)));
  return Math.min(6, Math.max(2, Math.ceil(sectionSentences.length * 0.4)));
}

function buildSection({ heading, content, mode, keyTerms, globalDefinitions }) {
  const sentences = splitSentences(content);
  if (!sentences.length) return null;
  const target = sectionTargetCount(sentences, mode);
  const selected = selectSentences(sentences, target, keyTerms);
  const selectedSentences = selected.map((item) => item.sentence);
  const definitions = detectDefinitions(selectedSentences, LIMITS.maxDefinitionsPerSection);
  const localQuestions = generateQuestions(
    selectedSentences,
    definitions.length ? definitions : globalDefinitions,
    keyTerms,
    LIMITS.maxQuestionsPerSection
  );

  const baseHeading = cleanHeading(heading, '');
  const fallbackHeading =
    keyTerms.length >= 2
      ? `المحور: ${keyTerms[0].term} و${keyTerms[1].term}`
      : 'المفاهيم الأساسية';
  const finalHeading = baseHeading || fallbackHeading;

  if (mode === 'questions') {
    return {
      heading: finalHeading,
      paragraphs: [
        `أسئلة مراجعة حول ${finalHeading}. حاول الإجابة قبل الرجوع إلى الإجابات في نهاية الناتج.`
      ],
      bullets: [],
      definitions: [],
      questions: localQuestions
    };
  }

  if (mode === 'explain') {
    const paragraphs = [];
    paragraphs.push(
      `يعرض هذا القسم «${finalHeading}» مجموعة من الأفكار المترابطة. وفيما يلي تفصيلها كما وردت في المحاضرة:`
    );
    const groups = [];
    for (let i = 0; i < selectedSentences.length; i += 3) {
      const group = selectedSentences.slice(i, i + 3);
      if (!group.length) continue;
      const lead =
        i === 0
          ? 'يبدأ القسم بـ'
          : i + 3 >= selectedSentences.length
            ? 'ويختتم القسم بـ'
            : 'ثم ينتقل إلى';
      groups.push(`${lead}: ${group.join(' ')}`);
    }
    paragraphs.push(...groups);
    const takeaways = selected.slice(0, 3).map((item) => truncate(item.sentence, 210));
    if (takeaways.length) {
      paragraphs.push(
        `خلاصة القسم: ${takeaways.join(' ')}`
      );
    }
    return {
      heading: finalHeading,
      paragraphs,
      bullets: takeaways,
      definitions: definitions.slice(0, 3),
      questions: localQuestions.slice(0, 2)
    };
  }

  // ملخص أو ترجمة (نص عربي)
  const bullets = selectedSentences.map((sentence) => truncate(sentence, 240));
  const intro = `أبرز ما يتناوله هذا القسم من «${finalHeading}»:`;
  return {
    heading: finalHeading,
    paragraphs: [intro],
    bullets,
    definitions,
    questions: []
  };
}

/* ------------------------------------------------------------------ */
/* العنوان واللغة                                                      */
/* ------------------------------------------------------------------ */

export function detectTitle(fileName, text) {
  const base = String(fileName || '')
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const generic = /^(?:document|scan|scanned|file|untitled|محاضرة|مستند|ملف|بدون عنوان|new document|\d+)$/iu;
  if (base && base.length >= 3 && !generic.test(base)) return truncate(base, 90);

  const lines = normalizeWhitespace(text)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length >= 8 && line.length <= 100);
  const heading = lines.find((line) => isHeadingLine(line)) || lines[0];
  if (heading) return truncate(cleanHeading(heading, ''), 90);

  const firstSentence = splitSentences(text)[0];
  if (firstSentence) return truncate(firstSentence, 90);
  return 'محاضرة بدون عنوان';
}

/* ------------------------------------------------------------------ */
/* بناء المستند المحلي                                                 */
/* ------------------------------------------------------------------ */

/** أقسام ثنائية اللغة: عربية + إنجليزية موازية من النص أو القاموس الداخلي. */
function buildBilingualSections({ cleanText, keyTerms, allSentences, subject, language }) {
  const raw = splitIntoSections(cleanText)
    .map((section) => ({ ...section, sentences: splitSentences(section.content) }))
    .filter((section) => section.sentences.length >= 1);
  const usable =
    raw.length >= 2
      ? raw
      : (() => {
          const size = Math.max(4, Math.ceil(allSentences.length / 3));
          const chunks = [];
          for (let i = 0; i < allSentences.length; i += size) {
            chunks.push({
              heading: '',
              content: allSentences.slice(i, i + size).join(' '),
              sentences: allSentences.slice(i, i + size)
            });
          }
          return chunks.length ? chunks : [{ heading: '', content: cleanText, sentences: allSentences }];
        })();

  const globalEnglish = keyTerms.map((term) => englishTerm(term.term)).filter(Boolean);

  return usable.map((section, index) => {
    const localTerms = extractKeyTerms(section.content, 5);
    const bulletsAr = localTerms.map((term) => `«${term.term}» — ${term.gloss || 'مصطلح وارد في النص'}`);
    const bulletsEn = localTerms.map((term) => englishTerm(term.term)).filter(Boolean);
    const arabicParagraphs =
      language === 'ar'
        ? section.sentences.slice(0, 5).map((sentence) => truncate(sentence, 420))
        : localTerms.length
          ? [`تتناول هذه الفقرة مفاهيم مثل ${localTerms.slice(0, 4).map((term) => `«${term.term}»`).join(' و')} ضمن سياق ${subject.ar}.`]
          : [`تتناول هذه الفقرة أفكاراً ضمن سياق ${subject.ar}.`];
    const englishParagraphs =
      language === 'en'
        ? section.sentences.slice(0, 5).map((sentence) => truncate(sentence, 420))
        : [
            `${subject.en}: ${(bulletsEn.length ? bulletsEn : globalEnglish).slice(0, 6).join(', ') || 'Key ideas from the Arabic text above.'}`
          ];
    return {
      heading: section.heading || `${subject.ar} — القسم ${index + 1}`,
      headingEn: `${subject.en} — Part ${index + 1}`,
      paragraphs: arabicParagraphs.length ? arabicParagraphs : [truncate(section.content, 900)],
      paragraphsEn: englishParagraphs,
      bullets: bulletsAr,
      bulletsEn: bulletsEn.length ? bulletsEn : globalEnglish.slice(0, 5),
      definitions: detectDefinitions(section.sentences, 3).map((item) => ({
        term: item.term,
        definition: item.definition,
        termEn: englishTerm(item.term) || ''
      })),
      questions: generateQuestions(section.sentences, [], keyTerms, 2)
    };
  });
}

export function generateLocalDocument({ text, mode, title, source = {}, fileName = '' }) {
  const cleanText = normalizeWhitespace(text);
  if (cleanText.length < 80) {
    const error = new Error('TEXT_TOO_SHORT');
    error.code = 'TEXT_TOO_SHORT';
    throw error;
  }

  const modeInfo = MODE_MAP[mode] || MODE_MAP.summary;
  const finalTitle = truncate(title || detectTitle(fileName, cleanText), 90);
  const keyTerms = extractKeyTerms(cleanText, 14);
  const allSentences = splitSentences(cleanText);
  const language = arabicRatio(cleanText) >= 0.45 ? 'ar' : 'en';
  const subject = detectSubject(cleanText);
  const notice =
    mode === 'bilingual' && language === 'ar'
      ? `المادة المكتشفة: ${subject.ar} (${subject.en}). المحرك المحلي لا يترجم؛ النص الإنجليزية المعروضة مقابل مصطلحي من قاموس داخلي. للحصول على شرح إنجليزي كامل، شغّل المحرك السحابي أو Ollama.`
      : mode === 'bilingual'
        ? `المادة المكتشفة: ${subject.ar} (${subject.en}). المحرك المحلي يعرض الجمل الإنجليزية الأصلية من الملف مع خلاصة عربية منظمة؛ الترجمة الكاملة تحتاج المحرك السحابي أو Ollama.`
        : mode === 'translate' && language !== 'ar'
      ? 'المحرك المحلي استخراجي ولا يترجم. هذه خلاصة عربية منظمة للمصطلحات والأفكار، مع إبقاء المصطلحات الإنجليزية بين قوسين. للحصول على ترجمة كاملة، شغّل المحرك السحابي.'
      : mode === 'translate'
        ? 'النص الأصلي عربي؛ قام المحرك المحلي بتنظيمه واختصاره. للحصول على ترجمة من لغة أخرى، استخدم المحرك السحابي.'
        : mode === 'professor'
          ? 'شرح الأستاذ يحتاج المحرك السحابي؛ هذا شرح محلي استخراجي ومنظّم للنص. شغّل المحرك السحابي للحصول على أسلوب الأستاذ مع الربط بين الأفكار وأسئلة التحقق.'
          : null;

  let sections = [];

  if (mode === 'bilingual') {
    sections = buildBilingualSections({ cleanText, keyTerms, allSentences, subject, language });
  } else if (mode === 'translate' && language !== 'ar') {
    const termBullets = keyTerms.slice(0, 10).map((term) => {
      const gloss = term.gloss || 'مصطلح وارد في النص ويحتاج إلى ترجمة سياقية.';
      return `«${term.term}»: ${gloss}`;
    });
    sections.push({
      heading: 'المصطلحات الأساسية',
      paragraphs: [
        'يعرض هذا القسم أهم المصطلحات الإنجليزية الواردة في المحاضرة مع مقابلها العربي التقريبي. المقابل مأخوذ من قاموس داخلي محدود، وقد يحتاج إلى ضبط بحسب السياق.'
      ],
      bullets: termBullets,
      definitions: keyTerms.slice(0, 6).map((term) => ({
        term: term.term,
        definition: term.gloss || 'مصطلح وارد في النص، ويُفهم من سياق المحاضرة.'
      })),
      questions: []
    });
    const structural = allSentences.slice(0, 8).map((sentence) => {
      const terms = keyTerms.filter((term) =>
        normalizeForMatch(sentence).includes(normalizeForMatch(term.term))
      );
      const labels = terms.slice(0, 2).map((term) => `«${term.term}»`).join(' و');
      return labels
        ? `تتناول المحاضرة فكرة مرتبطة بـ ${labels}، وتوضحها ضمن سياقها الأكاديمي.`
        : 'تتناول المحاضرة فكرة أكاديمية تحتاج إلى ترجمة كاملة لعرضها بدقة.';
    });
    sections.push({
      heading: 'خلاصة استخراجية',
      paragraphs: [
        'تعذّرت الترجمة الكاملة دون المحرك السحابي. فيما يلي وصف عربي عام للأفكار، دون نقل حرفي للنص الإنجليزي.'
      ],
      bullets: uniqueBy(structural, (item) => item).slice(0, 6),
      definitions: [],
      questions: generateQuestions(allSentences, [], keyTerms, 4)
    });
  } else {
    const rawSections = splitIntoSections(cleanText);
    const usable = rawSections
      .map((section) => ({
        ...section,
        sentences: splitSentences(section.content)
      }))
      .filter((section) => section.sentences.length >= 1);

    const effective =
      usable.length >= 2
        ? usable
        : (() => {
            const chunks = [];
            const chunkSize = Math.max(4, Math.ceil(allSentences.length / 3));
            for (let i = 0; i < allSentences.length; i += chunkSize) {
              chunks.push({
                heading: '',
                content: allSentences.slice(i, i + chunkSize).join(' '),
                sentences: allSentences.slice(i, i + chunkSize)
              });
            }
            return chunks.length ? chunks : [{ heading: '', content: cleanText, sentences: allSentences }];
          })();

    sections = effective
      .map((section, index) => {
        const localTerms = extractKeyTerms(section.content, 4);
        const mergedTerms = [...localTerms, ...keyTerms].slice(0, 8);
        return buildSection({
          heading: section.heading || '',
          content: section.content,
          mode: mode === 'translate' || mode === 'professor' ? 'explain' : mode,
          keyTerms: mergedTerms,
          globalDefinitions: detectDefinitions(section.sentences, 4)
        });
      })
      .filter(Boolean);
  }

  if (!sections.length) {
    sections.push({
      heading: 'المحتوى',
      headingEn: 'Content',
      paragraphs: [cleanText.slice(0, 4000)],
      paragraphsEn: [],
      bullets: [],
      bulletsEn: [],
      definitions: [],
      questions: []
    });
  }

  // ضمان وجود تعريفات وأسئلة كافية للشرائح في كل الأوضاع.
  const allDefinitions = detectDefinitions(allSentences, 8);
  const allQuestions = generateQuestions(allSentences, allDefinitions, keyTerms, 10);
  if (!sections.some((section) => section.definitions?.length)) {
    sections[0].definitions = allDefinitions.slice(0, 3);
  }
  if (mode === 'questions') {
    const totalQuestions = sections.reduce((sum, section) => sum + (section.questions?.length || 0), 0);
    if (totalQuestions < 4) {
      sections[0].questions = uniqueBy(
        [...(sections[0].questions || []), ...allQuestions],
        (item) => normalizeForMatch(item.question)
      ).slice(0, 8);
    }
  }

  const doc = {
    version: 1,
    id: uid('lec'),
    title: finalTitle,
    subtitle: `${modeInfo.short} • ${source.pages || 0} صفحة`,
    mode,
    engine: 'local',
    language,
    bilingual: mode === 'bilingual',
    subject,
    titleEn: subject.en,
    createdAt: nowIso(),
    source: {
      fileName,
      pages: source.pages || 0,
      chars: cleanText.length,
      words: cleanText.split(/\s+/u).length,
      language
    },
    notice,
    sections,
    keyTerms: keyTerms.map(({ term, gloss, count }) => ({ term, gloss, count })),
    stats: {
      sentences: allSentences.length,
      sections: sections.length,
      questions: sections.reduce((sum, section) => sum + (section.questions?.length || 0), 0)
    }
  };
  return doc;
}

/* ------------------------------------------------------------------ */
/* تحويل مخرجات المحرك السحابي                                         */
/* ------------------------------------------------------------------ */

function asString(value, max = 5000) {
  if (typeof value === 'string') return truncate(stripMarkdown(value), max);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function normalizeStringArray(value, maxItems = 12) {
  const list = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\n+/) : [];
  return list
    .map((item) => {
      if (typeof item === 'string') return truncate(stripMarkdown(item.replace(/^[-*•\d.)\s]+/u, '')), 1200);
      if (item && typeof item === 'object') {
        return asString(item.text || item.content || item.point || item.title || '');
      }
      return '';
    })
    .filter(Boolean)
    .slice(0, maxItems);
}

function normalizeDefinitions(value) {
  const list = Array.isArray(value) ? value : [];
  const result = [];
  for (const item of list) {
    if (typeof item === 'string') {
      const match = item.match(/^(.{2,80}?)\s*[:：-]\s*(.{8,500})$/u);
      if (match) result.push({ term: cleanTerm(match[1]), definition: truncate(stripMarkdown(match[2]), 500) });
    } else if (item && typeof item === 'object') {
      const term = cleanTerm(item.term || item.name || item.word || '');
      const definition = truncate(
        stripMarkdown(item.definition || item.meaning || item.description || ''),
        500
      );
      if (term && definition) {
        result.push({ term, definition, termEn: asString(item.termEn || '', 120) || null });
      }
    }
    if (result.length >= 8) break;
  }
  return uniqueBy(result, (item) => normalizeForMatch(item.term));
}

function normalizeQuestions(value) {
  const list = Array.isArray(value) ? value : [];
  const result = [];
  for (const item of list) {
    if (!item) continue;
    if (typeof item === 'string') {
      const match = item.match(/^(?:س|سؤال|q|question)\s*[:：]\s*(.+?)\s*(?:\n|\||\/\/)\s*(?:ج|جواب|a|answer)\s*[:：]\s*(.+)$/iu);
      if (match) {
        result.push({
          question: truncate(stripMarkdown(match[1]), 500),
          answer: truncate(stripMarkdown(match[2]), 900)
        });
      }
      continue;
    }
    if (typeof item === 'object') {
      const question = truncate(
        stripMarkdown(item.question || item.q || item.prompt || ''),
        500
      );
      const answer = truncate(
        stripMarkdown(item.answer || item.a || item.response || item.solution || ''),
        900
      );
      if (question) {
        result.push({ question, answer: answer || 'الإجابة غير متوفرة في الناتج.' });
      }
    }
    if (result.length >= 10) break;
  }
  return uniqueBy(result, (item) => normalizeForMatch(item.question));
}

function normalizeKeyTerms(value) {
  const list = Array.isArray(value) ? value : [];
  const result = [];
  for (const item of list) {
    if (typeof item === 'string') {
      const term = cleanTerm(item);
      if (term) result.push({ term, gloss: null });
    } else if (item && typeof item === 'object') {
      const term = cleanTerm(item.term || item.name || item.word || '');
      const gloss = item.gloss || item.translation || item.meaning || item.definition || null;
      if (term) result.push({ term, gloss: gloss ? truncate(stripMarkdown(String(gloss)), 300) : null });
    }
    if (result.length >= 16) break;
  }
  return uniqueBy(result, (item) => normalizeForMatch(item.term));
}

function parseMarkdownDocument(raw, ctx) {
  const lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n');
  const sections = [];
  let title = '';
  let current = { heading: '', paragraphs: [], bullets: [], definitions: [], questions: [] };
  let pendingQuestion = '';

  const flush = () => {
    if (
      current.heading ||
      current.paragraphs.length ||
      current.bullets.length ||
      current.definitions.length ||
      current.questions.length
    ) {
      sections.push(current);
    }
    current = { heading: '', paragraphs: [], bullets: [], definitions: [], questions: [] };
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^#\s+/.test(line) && !title) {
      title = cleanHeading(line.replace(/^#\s+/, ''), '');
      continue;
    }
    if (/^#{2,4}\s+/.test(line)) {
      flush();
      current.heading = cleanHeading(line, '');
      continue;
    }
    const qMatch = line.match(/^(?:س|سؤال|q|question)\s*[:：]\s*(.+)$/iu);
    if (qMatch) {
      pendingQuestion = truncate(stripMarkdown(qMatch[1]), 500);
      continue;
    }
    const aMatch = line.match(/^(?:ج|جواب|a|answer)\s*[:：]\s*(.+)$/iu);
    if (aMatch && pendingQuestion) {
      current.questions.push({
        question: pendingQuestion,
        answer: truncate(stripMarkdown(aMatch[1]), 900)
      });
      pendingQuestion = '';
      continue;
    }
    const defMatch = line.match(/^(?:\*\*)?(?:تعريف|definition)(?:\*\*)?\s*[:：]\s*(.+)$/iu);
    if (defMatch) {
      const text = stripMarkdown(defMatch[1]);
      const split = text.match(/^(.{2,80}?)\s*[:：-]\s*(.+)$/u);
      if (split) current.definitions.push({ term: cleanTerm(split[1]), definition: truncate(split[2], 500) });
      continue;
    }
    if (/^[-*•]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      current.bullets.push(truncate(stripMarkdown(line.replace(/^[-*•]\s+|^\d+[.)]\s+/u, '')), 1200));
      continue;
    }
    current.paragraphs.push(truncate(stripMarkdown(line), 2000));
  }
  flush();

  if (!sections.length) {
    sections.push({
      heading: 'المحتوى',
      paragraphs: [truncate(stripMarkdown(raw), 6000)],
      bullets: [],
      definitions: [],
      questions: []
    });
  }

  return {
    title: title || ctx.title,
    sections,
    keyTerms: [],
    notice: ctx.notice || null
  };
}

export function parseCloudDocument(raw, ctx = {}) {
  const content = String(raw || '').trim();
  if (!content) {
    const error = new Error('CLOUD_EMPTY');
    error.code = 'CLOUD_EMPTY';
    throw error;
  }
  const mode = ctx.mode || 'summary';
  const title = truncate(ctx.title || 'محاضرة', 90);
  let parsed = null;

  const jsonStart = content.indexOf('{');
  const jsonEnd = content.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    const candidate = content.slice(jsonStart, jsonEnd + 1);
    try {
      parsed = JSON.parse(candidate);
    } catch {
      parsed = null;
    }
  }

  let data;
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    data = {
      title: asString(parsed.title || parsed.heading || title, 120) || title,
      titleEn: asString(parsed.titleEn || '', 160) || null,
      subjectAr: asString(parsed.subjectAr || '', 120) || null,
      subjectEn: asString(parsed.subjectEn || '', 120) || null,
      sections: Array.isArray(parsed.sections) ? parsed.sections : [],
      keyTerms: parsed.keyTerms || parsed.terms || parsed.glossary || [],
      notice: asString(parsed.notice || '', 600) || null
    };
  } else {
    data = parseMarkdownDocument(content, { title, notice: ctx.notice || null });
  }

  const sections = [];
  for (const section of data.sections) {
    if (!section || typeof section !== 'object') continue;
    const heading = cleanHeading(section.heading || section.title || '', `القسم ${sections.length + 1}`);
    const paragraphs = normalizeStringArray(
      section.paragraphs || section.content || section.text || [],
      8
    );
    const bullets = normalizeStringArray(section.bullets || section.points || section.items || [], 10);
    const definitions = normalizeDefinitions(section.definitions || []);
    const questions = normalizeQuestions(section.questions || section.qa || []);
    if (!paragraphs.length && !bullets.length && !definitions.length && !questions.length) continue;
    const headingEn = asString(section.headingEn || '', 160) || '';
    const paragraphsEn = normalizeStringArray(section.paragraphsEn || [], 8);
    const bulletsEn = normalizeStringArray(section.bulletsEn || [], 10);
    for (const definition of definitions) {
      definition.termEn = asString(definition.termEn || englishTerm(definition.term) || '', 120);
    }
    sections.push({
      heading,
      headingEn,
      paragraphs,
      paragraphsEn,
      bullets,
      bulletsEn,
      definitions,
      questions
    });
    if (sections.length >= LIMITS.maxSections) break;
  }

  if (!sections.length) {
    const fallback = normalizeStringArray(
      data.sections.map((section) => section?.content || section?.text || '').filter(Boolean),
      12
    );
    sections.push({
      heading: 'المحتوى',
      headingEn: 'Content',
      paragraphs: fallback.length ? fallback : [truncate(stripMarkdown(content), 6000)],
      paragraphsEn: [],
      bullets: [],
      bulletsEn: [],
      definitions: [],
      questions: []
    });
  }

  if (mode === 'questions') {
    const allQuestions = sections.flatMap((section) => section.questions || []);
    if (!allQuestions.length) {
      const text = sections.flatMap((section) => section.paragraphs || []).join(' ');
      const generated = generateQuestions(
        splitSentences(text),
        detectDefinitions(splitSentences(text), 6),
        extractKeyTerms(text, 10),
        8
      );
      if (generated.length) sections[0].questions = generated;
    }
  }

  const fullText = sections
    .flatMap((section) => [
      section.heading,
      ...section.paragraphs,
      ...section.bullets,
      ...section.definitions.flatMap((definition) => [definition.term, definition.definition]),
      ...section.questions.flatMap((question) => [question.question, question.answer])
    ])
    .join('\n');

  const keyTerms = normalizeKeyTerms(data.keyTerms);
  if (!keyTerms.length) {
    keyTerms.push(
      ...extractKeyTerms(fullText, 10).map(({ term, gloss }) => ({ term, gloss }))
    );
  }

  const modeInfo = MODE_MAP[mode] || MODE_MAP.summary;
  const detected = detectSubject(fullText);
  const subject =
    data.subjectAr || data.subjectEn
      ? {
          id: detected.id,
          ar: data.subjectAr || detected.ar,
          en: data.subjectEn || detected.en,
          score: detected.score,
          confidence: detected.confidence
        }
      : detected;
  return {
    version: 1,
    id: uid('lec'),
    title: truncate(data.title || title, 90),
    titleEn: data.titleEn || subject.en,
    subtitle: `${modeInfo.short} • ${ctx.source?.pages || 0} صفحة`,
    mode,
    engine: ctx.engine || 'cloud',
    language: 'ar',
    bilingual: mode === 'bilingual',
    subject,
    createdAt: nowIso(),
    source: {
      fileName: ctx.fileName || '',
      pages: ctx.source?.pages || 0,
      chars: fullText.length,
      words: fullText.split(/\s+/u).length,
      language: 'ar'
    },
    notice: data.notice || ctx.notice || null,
    sections,
    keyTerms: keyTerms.slice(0, 16),
    stats: {
      sections: sections.length,
      questions: sections.reduce((sum, section) => sum + section.questions.length, 0)
    }
  };
}

export function documentToPlainText(doc) {
  if (!doc) return '';
  const lines = [doc.title, doc.subtitle, ''];
  if (doc.bilingual) {
    lines.push(`المادة: ${doc.subject?.ar || 'موضوع عام'} / ${doc.subject?.en || 'General Studies'}`, '');
    if (doc.titleEn) lines.push(doc.titleEn, '');
  }
  if (doc.notice) lines.push(`تنبيه: ${doc.notice}`, '');
  for (const section of doc.sections || []) {
    if (section.heading) lines.push(section.heading, '');
    for (const paragraph of section.paragraphs || []) lines.push(paragraph, '');
    for (const bullet of section.bullets || []) lines.push(`• ${bullet}`);
    if ((section.bullets || []).length) lines.push('');
    if (doc.bilingual) {
      if (section.headingEn) lines.push(section.headingEn, '');
      for (const paragraph of section.paragraphsEn || []) lines.push(paragraph, '');
      for (const bullet of section.bulletsEn || []) lines.push(`• ${bullet}`);
      if ((section.bulletsEn || []).length) lines.push('');
    }
    for (const definition of section.definitions || []) {
      lines.push(`تعريف — ${definition.term}: ${definition.definition}`, '');
      if (doc.bilingual && definition.termEn) lines.push(`EN: ${definition.termEn}`, '');
    }
    for (const question of section.questions || []) {
      lines.push(`س: ${question.question}`, `ج: ${question.answer}`, '');
    }
  }
  return normalizeWhitespace(lines.join('\n'));
}
