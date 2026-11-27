/**
 * config.js — الثوابت والإعدادات العامة لتطبيق «مُحاضرة».
 * لا تعتمد هذه الوحدة على DOM، ويمكن استيرادها من العامل (worker) أيضاً.
 */

export const APP = Object.freeze({
  name: 'مُحاضرة',
  latinName: 'Muhadara',
  version: '1.0.0',
  tagline: 'من ملف PDF إلى محاضرة تفاعلية',
  description:
    'واجهة عربية ثابتة لرفع PDF وشرحه وترجمته. المعالجة الافتراضية محلية، وتُفعّل خدمات Gemini والصوت العراقي والترجمة اختيارياً عبر خادم منفصل بموافقة واضحة.',
  author: 'فريق مُحاضرة',
  repo: 'https://github.com/'
});

export const LIMITS = Object.freeze({
  maxFileBytes: 100 * 1024 * 1024,
  minFileBytes: 32,
  maxPages: 2000,
  maxTextChars: 240000,
  maxSlides: 24,
  maxSections: 8,
  maxBulletsPerSlide: 6,
  maxQuestionsPerSection: 4,
  maxDefinitionsPerSection: 4,
  maxHistoryItems: 60,
  maxCachedDocs: 40,
  minSlideSeconds: 3.2,
  maxSlideSeconds: 22
});

export const TTS = Object.freeze({
  lang: 'ar-IQ',
  rate: 0.95
});

/** يتغيّر عند تغيير خوارزمية المحرك، فتُبطل الكاش القديم تلقائياً. */
export const ENGINE_VERSION = 'extractive-local-v4-iraqi';

/** نتيجة Gemini تُخزَّن بمفتاح مستقل، ولا تُستبدل بنتيجة المحرك المحلي. */
export const AI_CACHE_VARIANT = 'gemini-v1';

export const SLIDE = Object.freeze({
  width: 1920,
  height: 1080,
  fps: 30,
  transitionSeconds: 0.7,
  marginX: 120,
  marginTop: 104,
  marginBottom: 96,
  contentTop: 236,
  contentBottom: 948,
  footerY: 1012,
  videoBitsPerSecond: 8_000_000,
  minZoom: 1,
  maxZoom: 2.5,
  zoomStep: 0.25
});

export const DB = Object.freeze({
  name: 'muhadara-db',
  version: 2,
  store: 'lectures',
  cacheStore: 'cache'
});

export const STORAGE_KEYS = Object.freeze({
  theme: 'muhadara.theme',
  mode: 'muhadara.mode',
  motion: 'muhadara.motion',
  narration: 'muhadara.narration',
  slideTheme: 'muhadara.slideTheme',
  aiLanguage: 'muhadara.aiLanguage'
});

/**
 * SUBJECTS — قاموس التعرّف على المادة الدراسية.
 * تُطابق الكلمات العربية والإنجليزية بعد التطبيع، وتُستخدم لتسمية المحاضرة
 * وتوجيه الشرح في الوضع ثنائي اللغة. لا تُرسل هذه البيانات لأي خدمة.
 */
export const SUBJECTS = Object.freeze([
  { id: 'mathematics', ar: 'الرياضيات', en: 'Mathematics', words: 'رياضيات mathematics maths algebra calculus geometry equation integral derivative theorem function matrix probability جبر تفاضل تكامل هندسة معادلة دالة مصفوفة مبرهنة' },
  { id: 'statistics', ar: 'الإحصاء', en: 'Statistics', words: 'إحصاء statistics probability sample distribution variance mean regression hypothesis احتمال عينة توزيع تباين متوسط انحدار اختبار' },
  { id: 'physics', ar: 'الفيزياء', en: 'Physics', words: 'فيزياء physics force energy motion wave quantum velocity acceleration mass charge field optics relativity قوة طاقة حركة موجة كم سرعة تسارع كتلة شحنة مجال بصريات نسبية' },
  { id: 'chemistry', ar: 'الكيمياء', en: 'Chemistry', words: 'كيمياء chemistry atom molecule reaction bond acid base solution element compound oxidation ذرة جزيء تفاعل رابط حمض قاعد قواعد أحماض كيميائي محلول عنصر مركب أكسدة' },
  { id: 'biology', ar: 'علم الأحياء', en: 'Biology', words: 'أحياء biology cell gene protein dna rna organism tissue ecosystem evolution photosynthesis خلية جين بروتين حمض نووي كائن نسيج نظام بيئي تطور تمثيل ضوئي' },
  { id: 'medicine', ar: 'الطب', en: 'Medicine', words: 'طب medicine disease patient diagnosis treatment therapy symptom vaccine clinical surgery مرض مريض تشخيص علاج عرض سريري جراحة لقاح' },
  { id: 'engineering', ar: 'الهندسة', en: 'Engineering', words: 'هندسة engineering circuit design structure mechanical electrical civil control system دائرة تصميم هيكل ميكانيكا كهرباء مدني تحكم نظام' },
  { id: 'computer', ar: 'علوم الحاسوب', en: 'Computer Science', words: 'حاسوب computer computing algorithm programming software hardware database network data structure encryption compiler خوارزمية برمجة برمجيات عتاد قاعدة بيانات شبكة بنية بيانات تشفير مترجم' },
  { id: 'history', ar: 'التاريخ', en: 'History', words: 'تاريخ history civilization empire war revolution dynasty ancient modern archaeologist حضارة إمبراطورية حرب ثورة سلالة قديم حديث أثري' },
  { id: 'literature', ar: 'الأدب', en: 'Literature', words: 'أدب literature poem poetry novel story narrative poet writer prose rhyme قصيدة شعر رواية قصة سرد شاعر كاتب نثر قافية' },
  { id: 'linguistics', ar: 'اللغويات', en: 'Linguistics', words: 'لغويات linguistics grammar syntax phonetics phonology semantics language نحو صرف إعراب دلالة صوتيات لغة' },
  { id: 'economics', ar: 'الاقتصاد', en: 'Economics', words: 'اقتصاد economics market demand supply inflation gdp trade fiscal monetary سوق طلب عرض تضخم تجارة مالي نقدي تنمية' },
  { id: 'business', ar: 'إدارة الأعمال', en: 'Business Administration', words: 'أعمال business management marketing finance accounting company strategy leadership تسويق تمويل شركة استراتيجية قيادة إدارة مشروع' },
  { id: 'accounting', ar: 'المحاسبة', en: 'Accounting', words: 'محاسبة accounting ledger balance audit asset liability revenue دفتر ميزانية تدقيق أصل خصم إيراد قيد' },
  { id: 'law', ar: 'القانون', en: 'Law', words: 'قانون law court contract crime justice statute regulation liability محكمة عقد جريمة عدالة تشريع لائحة مسؤولية' },
  { id: 'politics', ar: 'العلوم السياسية', en: 'Political Science', words: 'سياسة political government democracy election parliament policy sovereignty حكومة ديمقراطية انتخابات برلمان سيادة رأي عام علاقات دولية' },
  { id: 'sociology', ar: 'علم الاجتماع', en: 'Sociology', words: 'اجتماع sociology society community culture class institution مجتمع ثقافة طبقة مؤسسة تنشئة اجتماعية' },
  { id: 'psychology', ar: 'علم النفس', en: 'Psychology', words: 'نفس psychology mind behavior memory emotion personality cognition عقل سلوك ذاكرة انفعال شخصية إدراك' },
  { id: 'education', ar: 'التربية والتعليم', en: 'Education', words: 'تربية تعليم education teaching learning curriculum student school assessment pedagogy تدريس تعلم مناهج طالب مدرسة تقييم تربوي' },
  { id: 'philosophy', ar: 'الفلسفة', en: 'Philosophy', words: 'فلسفة philosophy ethics logic metaphysics epistemology existence knowledge أخلاق منطق ميتافيزيقا معرفة وجود قيمة' },
  { id: 'geography', ar: 'الجغرافيا', en: 'Geography', words: 'جغرافيا geography climate river mountain map region continent population مناخ نهر جبل خريطة إقليم قارة سكان' },
  { id: 'astronomy', ar: 'علم الفلك', en: 'Astronomy', words: 'فلك astronomy planet star galaxy orbit telescope universe cosmos كوكب نجم مجرة مدار تلسكوب كون' },
  { id: 'environment', ar: 'العلوم البيئية', en: 'Environmental Science', words: 'بيئة environment pollution climate change ecosystem sustainability recycling تلوث تغير مناخ نظام بيئي استدامة تدوير' },
  { id: 'art', ar: 'الفنون', en: 'Arts', words: 'فن art painting music architecture design color theatre sculpture رسم موسيقى عمارة تصميم لون مسرح نحت' },
  { id: 'religion', ar: 'الدراسات الدينية', en: 'Religious Studies', words: 'دين إسلام religion islam theology faith worship belief تفسير فقه عقيدة حديث صلاة قرآن مسجد' },
  { id: 'nutrition', ar: 'التغذية', en: 'Nutrition', words: 'تغذية nutrition diet vitamin calorie protein food غذاء نظام غذائي فيتامين سعرات بروتين صحة' },
  { id: 'sports', ar: 'علوم الرياضة', en: 'Sports Science', words: 'رياضة sports exercise fitness muscle training athlete تمارين لياقة عضلة تدريب رياضي' },
  { id: 'agriculture', ar: 'الزراعة', en: 'Agriculture', words: 'زراعة agriculture crop soil irrigation harvest fertilizer محصول تربة ري حصاد سماد' },
  { id: 'pharmacy', ar: 'الصيدلة', en: 'Pharmacy', words: 'صيدلة pharmacy drug medicine prescription dosage vaccine دواء صيدلية وصفة جرعة لقاح' },
  { id: 'nursing', ar: 'التمريض', en: 'Nursing', words: 'تمريض nursing nurse patient care hospital مرضة مريض رعاية مستشفى' },
  { id: 'dentistry', ar: 'طب الأسنان', en: 'Dentistry', words: 'أسنان dentistry dental tooth orthodontic سن فم لثة تقويم' },
  { id: 'veterinary', ar: 'الطب البيطري', en: 'Veterinary Medicine', words: 'بيطري veterinary animal pet livestock حيوان قط كلب ماشية' },
  { id: 'architecture', ar: 'العمارة', en: 'Architecture', words: 'عمارة architecture building design structure urban مبنى تصميم هيكل عمران مدينة' },
  { id: 'media', ar: 'الإعلام والاتصال', en: 'Media and Communication', words: 'إعلام media communication journalism news advertising broadcast اتصال صحافة أخبار إعلان تلفاز إذاعة' },
  { id: 'arabic', ar: 'اللغة العربية', en: 'Arabic Language', words: 'عربية arabic grammar نحو بلاغة أدب لغة فصحى إعراب صرف بلاغة' },
  { id: 'geology', ar: 'الجيولوجيا', en: 'Geology', words: 'جيولوجيا geology rock mineral earthquake volcano layer صخر معدن زلزال بركان طبقة' },
  { id: 'materials', ar: 'علم المواد', en: 'Materials Science', words: 'مواد materials metal polymer ceramic composite crystallization معدن بوليمر سيراميك مركب تبلور' },
  { id: 'ai', ar: 'الذكاء الاصطناعي', en: 'Artificial Intelligence', words: 'ذكاء اصطناعي artificial intelligence machine learning neural network model inference robot تعلم آلي شبكة عصبية نموذج استدلال روبوت' },
  { id: 'cybersecurity', ar: 'الأمن السيبراني', en: 'Cybersecurity', words: 'أمن سيبراني cybersecurity encryption hacking malware network threat auth تشفير اختراق برمجية خبيثة تهديد مصادقة' },
  { id: 'dataScience', ar: 'علم البيانات', en: 'Data Science', words: 'بيانات data science statistics visualization mining pipeline تحليل بيانات تصور تنقيب خط أنابيب' },
  { id: 'music', ar: 'الموسيقى', en: 'Music', words: 'موسيقى music melody rhythm harmony instrument concert لحن إيقاع تناغم آلة موسيقية حفل' }
]);

export const GENERAL_SUBJECT = Object.freeze({
  id: 'general',
  ar: 'موضوع عام',
  en: 'General Studies',
  words: ''
});

export const MODES = Object.freeze([
  {
    id: 'summary',
    label: 'ملخص',
    short: 'ملخص منظم',
    description: 'عناوين ونقاط مستخرجة من النص نفسه، مكتوبة بالعربي العراقي وبلا إضافة من برّه الملف.',
    icon: 'summary'
  },
  {
    id: 'questions',
    label: 'أسئلة',
    short: 'أسئلة مراجعة',
    description: 'أسئلة مبنية من الجمل والمصطلحات اللي بالملف، وإجاباتها بآخر المستند.',
    icon: 'questions'
  },
  {
    id: 'explain',
    label: 'شرح كامل',
    short: 'شرح مفصّل',
    description: 'تنظيم الجمل المهمة وربطها ببعضها كما جاية بالملف، بشرح عربي واضح.',
    icon: 'explain'
  },
  {
    id: 'professor',
    label: 'شرح الأستاذ',
    short: 'شرح الأستاذ',
    description: 'صياغة محلية باللهجة العراقية: مقدمة، أفكار، سؤال تحقق، وخلاصة؛ جاهزة للنطق المباشر.',
    icon: 'explain'
  },
  {
    id: 'bilingual',
    label: 'شرح عربي + مصطلحات',
    short: 'عربي بالمصطلحات',
    description: 'الشرح كله عربي؛ المصطلحات الإنجليزية تُذكر كأسماء وتُشرح بالعربي، بلا ترجمة كاملة.',
    icon: 'explain'
  },
  {
    id: 'translate',
    label: 'نص إنجليزي',
    short: 'شرح عربي للنص',
    description: 'النص الإنجليزي يُشرح بالعربي العراقي؛ المحرك استخراجي وما يدّعي ترجمة حرفية.',
    icon: 'translate'
  },
  {
    id: 'translatePdf',
    label: 'ترجمة PDF',
    short: 'ترجمة الملف',
    description: 'وضع مستقل يُترجم النص مع الحفاظ على مواضعه قدر الإمكان، ويُنشئ ملف PDF قابل للتنزيل.',
    icon: 'translate'
  }
]);

export const MODE_MAP = Object.freeze(
  Object.fromEntries(MODES.map((mode) => [mode.id, mode]))
);

/** الواجهة لا تتصل بـ Hugging Face مباشرة؛ الخادم فقط يستخدم @gradio/client. */
export const VOICE_SERVICE = Object.freeze({
  space: 'oddadmix/lahgtna-chatterbox-demo',
  endpoint: '/generate_tts_audio',
  languageId: 'iq',
  chunkChars: 700
});

export const API = Object.freeze({
  storageKey: 'muhadara.apiBase',
  timeoutMs: 180000,
  translateBatch: 16,
  healthTtlMs: 60000
});

export const AI_LANGUAGES = Object.freeze([
  { id: 'iraqi', label: 'عراقية (الأساس)', description: 'الشرح كله باللهجة العراقية الواضحة.' },
  { id: 'msa', label: 'عربية فصحى مبسّطة', description: 'شرح عربي فصيح بجمل قصيرة.' },
  { id: 'en', label: 'English', description: 'شرح إنجليزي بسيط؛ استخدمه فقط إذا كنت تدرس المصطلحات بالإنجليزية.' }
]);

export const TRANSLATION_UNITS = Object.freeze([
  { id: 'line', label: 'سطر بسطر' },
  { id: 'word', label: 'كلمة بكلمة' },
  { id: 'paragraph', label: 'فقرة بفقرة' }
]);

export const TRANSLATION_POSITIONS = Object.freeze([
  { id: 'below', label: 'تحت النص الأصلي' },
  { id: 'above', label: 'فوق النص الأصلي' },
  { id: 'beside', label: 'بجانب النص الأصلي' },
  { id: 'replace', label: 'بدل النص الأصلي' }
]);

export const TRANSLATION_ENGINES = Object.freeze([
  { id: 'gemini', label: 'الذكاء الاصطناعي (Gemini)' },
  { id: 'google', label: 'Google Translate' }
]);

export const TRANSLATION_TARGETS = Object.freeze([
  { id: 'ar', label: 'العربية' },
  { id: 'en', label: 'الإنجليزية' },
  { id: 'fr', label: 'الفرنسية' },
  { id: 'de', label: 'الألمانية' },
  { id: 'es', label: 'الإسبانية' },
  { id: 'tr', label: 'التركية' },
  { id: 'ku', label: 'الكردية' },
  { id: 'fa', label: 'الفارسية' }
]);

export const TRANSLATION_FONTS = Object.freeze([
  { id: 'Noto Sans Arabic, Tahoma, Arial, sans-serif', label: 'Noto Sans / Tahoma' },
  { id: 'Traditional Arabic, Tahoma, serif', label: 'Traditional Arabic' },
  { id: 'Arial, sans-serif', label: 'Arial' },
  { id: 'Times New Roman, serif', label: 'Times New Roman' }
]);

export const NARRATION_PROVIDERS = Object.freeze([
  {
    id: 'auto',
    label: 'تلقائي (موصى به)',
    description: 'ينطق الشرح العربي مباشرة بصوت المتصفح عند التشغيل، دون إنترنت ودون التقاط صوت.'
  },
  {
    id: 'browser',
    label: 'صوت المتصفح',
    description: 'نطق فوري بالعربية عبر speechSynthesis؛ الصوت لا يُدمج داخل ملف WebM.'
  },
  {
    id: 'server',
    label: 'صوت عراقي عبر الخادم (بموافقة)',
    description:
      'الخادم يرسل نص الشرح إلى لهجتنا على Hugging Face ويولّد صوتاً عراقياً. يحتاج إنترنت وموافقتك؛ الصوت لا يُدمج داخل WebM.'
  },
  {
    id: 'none',
    label: 'بدون نطق',
    description: 'عرض الشرائح صامتاً؛ تقدر تنزّل نص الشرح العربي.'
  }
]);

export const STAGES = Object.freeze([
  { id: 'read', label: 'قراءة الملف', detail: 'التحقق من الترويسة وتحميل البيانات' },
  { id: 'extract', label: 'استخراج النص', detail: 'قراءة الصفحات وتنظيف المحتوى' },
  { id: 'summarize', label: 'المعالجة', detail: 'تنظيم النص محلياً أو استرجاع النتيجة المخزّنة' },
  { id: 'slides', label: 'توليد الشرائح', detail: 'بناء الشرائح السبعة وضبط التوقيت' },
  { id: 'record', label: 'التسجيل', detail: 'تسجيل فيديو WebM صامت (اختياري)' }
]);

export const SLIDE_TYPES = Object.freeze([
  'cover',
  'section',
  'bullets',
  'definition',
  'questions',
  'summary',
  'outro'
]);

export const SLIDE_TYPE_LABELS = Object.freeze({
  cover: 'غلاف',
  section: 'قسم',
  bullets: 'نقاط',
  definition: 'تعريف',
  questions: 'سؤال',
  summary: 'ملخص',
  outro: 'خاتمة'
});

export const VIDEO_MIME_CANDIDATES = Object.freeze([
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
]);

export const FONT_STACK = Object.freeze({
  heading: '"Cairo", "Segoe UI", "Tahoma", "Arial", sans-serif',
  body: '"Tajawal", "Segoe UI", "Tahoma", "Arial", sans-serif',
  mono: '"Cascadia Code", "Consolas", monospace'
});

export const ERROR_MESSAGES = Object.freeze({
  FILE_TOO_LARGE: 'حجم الملف يتجاوز ١٠٠ ميجابايت. اختر ملفاً أصغر أو قسّم المحاضرة إلى أجزاء.',
  FILE_EMPTY: 'الملف فارغ أو تالف. اختر ملف PDF صالحاً.',
  NOT_PDF: 'هذا الملف ليس PDF صالحاً. تأكد من أن الملف ينتهي بالامتداد .pdf وأنه غير تالف.',
  NOT_PDF_HEADER: 'ترويسة الملف لا تطابق PDF. قد يكون الملف صورة أو مستنداً بصيغة أخرى أُعيدت تسميته.',
  PDF_CORRUPT: 'تعذّر فتح ملف PDF. قد يكون الملف تالفاً أو غير مكتمل التنزيل.',
  PDF_PASSWORD: 'الملف محمي بكلمة مرور. أزل الحماية عنه ثم أعد المحاولة.',
  PDF_FAILED: 'تعذّرت قراءة ملف PDF داخل المتصفح. جرّب ملفاً آخر أو أعد تنزيل الملف.',
  PDF_NO_TEXT: 'لا يحتوي النطاق المحدد على نص قابل للاستخراج. قد يكون الملف ممسوحاً ضوئياً (صور) ويحتاج إلى OCR.',
  SCANNED: 'يبدو أن الملف ممسوح ضوئياً. لا يستطيع التطبيق قراءة الصور دون تقنية OCR. يمكنك المتابعة بالصفحات التي تحتوي نصاً.',
  RANGE_INVALID: 'نطاق الصفحات غير صالح. تأكد من أن البداية والنهاية ضمن عدد صفحات الملف وأن البداية لا تتجاوز النهاية.',
  RANGE_EMPTY: 'لم يتم اختيار أي صفحة. حدّد صفحة بداية وصفحة نهاية.',
  TEXT_TOO_SHORT: 'النص المستخرج قصير جداً لبناء محاضرة. جرّب صفحات أخرى أو ملفاً يحتوي نصاً أكثر.',
  TTS_UNSUPPORTED: 'نطق المتصفح غير متاح بهذا المتصفح. تقدر تنزّل نص الشرح بدل منه.',
  TTS_NO_VOICE: 'ما في صوت عربي مثبّت بالمتصفح؛ النطق ممكن يكون تقريبي.',
  TTS_FAILED: 'تعذّر تجهيز نطق الشرح. تقدر تنزّل نص الشرح.',
  EXTERNAL_CONSENT: 'ما تفعّل الصوت العراقي حتى تؤكد موافقتك على إرسال نص الشرح إلى الخادم ثم إلى Hugging Face.',
  EXTERNAL_FAILED: 'تعذّر توليد الصوت العراقي. الخدمة قد تكون نائمة أو مزدحمة؛ أعد المحاولة أو ارجع لصوت المتصفح.',
  BACKEND_NOT_CONFIGURED: 'ما في خادم مربوط بهذا الموقع. افتح الإعدادات وأدخل رابط الخادم، أو استخدم المعالجة المحلية.',
  BACKEND_UNREACHABLE: 'تعذّر الوصول إلى الخادم. تأكد من أنه شغال وأن رابطه صحيح، ثم أعد المحاولة.',
  AI_FAILED: 'تعذّر الحصول على الشرح من Gemini. أعد المحاولة، أو استخدم المحرك المحلي.',
  TRANSLATE_FAILED: 'تعذّرت الترجمة. أعد المحاولة، أو غيّر محرك الترجمة.',
  TRANSLATE_CONSENT: 'فعّل الموافقة قبل إرسال نص الملف إلى خدمة الترجمة.',
  TRANSLATE_NO_TEXT: 'ما في نص قابل للترجمة في النطاق المحدد. الملف قد يكون ممسوحاً ضوئياً.',
  REC_UNSUPPORTED: 'متصفحك لا يدعم تسجيل WebM عبر MediaRecorder. استخدم Chrome أو Edge أو Firefox حديثاً، أو حدّث المتصفح.',
  REC_FAILED: 'تعذّر إكمال تسجيل الفيديو. أعد المحاولة، وتأكد من بقاء التبويب مرئياً.',
  REC_CANCELLED: 'أُلغي التسجيل. لم يتم حفظ أي فيديو.',
  CLIPBOARD_FAILED: 'تعذّر النسخ إلى الحافظة. يمكنك تحديد النص ونسخه يدوياً.',
  DB_UNAVAILABLE: 'التخزين المحلي غير متاح في هذا المتصفح. لن يُحفظ سجل المحاضرات، لكن بقية الميزات تعمل.',
  DB_QUOTA: 'مساحة التخزين المحلي ممتلئة. احذف بعض المحاضرات من السجل ثم أعد المحاولة.',
  DB_FAILED: 'تعذّر الوصول إلى سجل المحاضرات المحلي.',
  NETWORK: 'تعذّر إكمال الطلب بسبب مشكلة في الشبكة. التطبيق لا يحتاج إنترنت للمعالجة.',
  CANCELLED: 'أُلغيت العملية.',
  GENERIC: 'حدث خطأ غير متوقع. أعد المحاولة، وإن استمر الخطأ فحدّث الصفحة.'
});

export const ENGINE_LABELS = Object.freeze({
  local: 'المحرك المحلي الاستخراجي',
  cache: 'محلي (من التخزين)',
  gemini: 'Gemini عبر الخادم',
  aiCache: 'Gemini (من التخزين المحلي)'
});


