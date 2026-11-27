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
    'تطبيق عربي ثابت يحوّل ملفات PDF إلى ملخصات وأسئلة وشرح وترجمة، وشرائح تعليمية، وفيديو WebM بتعليق صوتي — دون رفع الملف إلى أي خادم.',
  author: 'فريق مُحاضرة',
  repo: 'https://github.com/'
});

export const LIMITS = Object.freeze({
  maxFileBytes: 100 * 1024 * 1024,
  minFileBytes: 32,
  maxPages: 2000,
  maxTextChars: 240000,
  maxCloudChars: 12000,
  maxSlides: 24,
  maxSections: 8,
  maxBulletsPerSlide: 6,
  maxQuestionsPerSection: 4,
  maxDefinitionsPerSection: 4,
  maxHistoryItems: 60,
  maxCloudTtsChars: 360,
  minSlideSeconds: 3.2,
  maxSlideSeconds: 22
});

export const CLOUD = Object.freeze({
  endpoint: 'https://text.pollinations.ai/openai',
  model: 'openai',
  timeoutMs: 90000,
  retryDelayMs: 1800,
  maxRetries: 1,
  temperature: 0.35,
  maxTokens: 3200,
  maxInputChars: 12000
});

export const OLLAMA = Object.freeze({
  defaultBase: 'http://localhost:11434',
  defaultModel: 'llama3.2',
  tagsPath: '/api/tags',
  chatPath: '/api/chat',
  timeoutMs: 180000,
  probeTimeoutMs: 12000
});

export const TTS = Object.freeze({
  soundOfTextEndpoint: 'https://api.soundoftext.com/sounds',
  voice: 'ar-AE',
  pollIntervalMs: 1100,
  maxPolls: 30,
  chunkChars: 175,
  maxChunksPerSlide: 2,
  prepareConcurrency: 2,
  prepareTimeoutMs: 45000
});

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
  audioBitsPerSecond: 128_000,
  minZoom: 1,
  maxZoom: 2.5,
  zoomStep: 0.25
});

export const DB = Object.freeze({
  name: 'muhadara-db',
  version: 1,
  store: 'lectures'
});

export const STORAGE_KEYS = Object.freeze({
  theme: 'muhadara.theme',
  mode: 'muhadara.mode',
  engine: 'muhadara.engine',
  motion: 'muhadara.motion',
  narration: 'muhadara.narration',
  capture: 'muhadara.capture',
  slideTheme: 'muhadara.slideTheme',
  cloudConsent: 'muhadara.cloudConsent',
  ttsConsent: 'muhadara.ttsConsent',
  ollamaBase: 'muhadara.ollamaBase',
  ollamaModel: 'muhadara.ollamaModel'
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
    description: 'ملخص بعناوين فرعية ونقاط واضحة، يبرز الأفكار الأساسية.',
    icon: 'summary',
    prompt:
      'أعد ملخصاً أكاديمياً منظماً بعناوين فرعية ونقاط. غطِّ الأفكار الأساسية، واذكر التعريفات المهمة، وأضف خلاصة قصيرة لكل قسم. لا تختلق معلومات غير موجودة في النص.'
  },
  {
    id: 'questions',
    label: 'أسئلة',
    short: 'أسئلة مراجعة',
    description: 'أسئلة مراجعة متنوعة مع إجاباتها في نهاية الناتج.',
    icon: 'questions',
    prompt:
      'أعد أسئلة مراجعة (٦ إلى ١٢ سؤالاً) تغطي أفكار النص، متنوعة بين الفهم والتطبيق والتحليل. ضع الأسئلة في الأقسام، والإجابات النموذجية في حقل questions مع إجابة كل سؤال. لا تضع الإجابات داخل نص السؤال.'
  },
  {
    id: 'explain',
    label: 'شرح كامل',
    short: 'شرح مفصّل',
    description: 'شرح موسّع يغطي كل فكرة في الملف خطوة بخطوة.',
    icon: 'explain',
    prompt:
      'أعد شرحاً مفصلاً ومنظماً يغطي كل فكرة في النص، بأسلوب تعليمي واضح. اشرح العلاقات بين الأفكار، وأضف أمثلة فقط إذا كانت واردة في النص، واختم كل قسم بخلاصة. لا تختلق مصادر أو أرقاماً.'
  },
  {
    id: 'professor',
    label: 'شرح الأستاذ',
    short: 'شرح الأستاذ الذكي',
    description: 'شرح جامعي بأسلوب أستاذ: مقدمة، أهداف، أمثلة، ربط الأفكار، أسئلة تحقق، وخلاصة — مهيّأ للصوت والفيديو.',
    icon: 'explain',
    prompt:
      'تقم بدور أستاذ جامعي محبوب يشرح المحاضرة لطلابه خطوة بخطوة. ابدأ بمقدمة قصيرة وبيّن أهداف الدرس، ثم اشرح كل فكرة بلغة فصحى بسيطة ومنطوقة، واربطها بالفكرة التي تليها. استخدم أمثلة وتشبيهات واردة في النص فقط، واختتم كل قسم بسؤال تحقق وإجابته في حقل answer، ثم خلاصة موجزة. اجعل كل فقرة من جمل قصيرة صالحة لأن تُقال بصوت عالٍ في فيديو تعليمي، ولا تختلق معلومات أو مصادر أو أرقاماً.'
  },
  {
    id: 'bilingual',
    label: 'شرح عربي وإنجليزي',
    short: 'شرح ثنائي اللغة',
    description: 'شرح كل مادة دراسية بالعربية والإنجليزية جنباً إلى جنب، مع التعرّف التلقائي على المادة.',
    icon: 'explain',
    prompt:
      'أولاً حدّد المادة الدراسية من النص (رياضيات، فيزياء، كيمياء، أحياء، تاريخ، أدب، اقتصاد، حاسوب، قانون، إلخ). ثم اشرح كل فكرة مرتين: فقرة بالعربية الفصحى الواضحة، ثم الفقرة نفسها بالإنجليزية بسيطة ودقيقة. ضع النسخة الإنجليزية في الحقل paragraphsEn الذي يقابل كل فقرة عربية، والنسخة الإنجليزية للنقاط في bulletsEn، وعنوان القسم الإنجليزي في headingEn، وعنوان المحاضرة الإنجليزي في titleEn، واسم المادة في subjectEn وsubjectAr. لا تختلق معلومات، ولا تضف أمثلة غير موجودة في النص. اجعل الإنجليزية مناسبة لطلاب المدرسة والجامعة.'
  },
  {
    id: 'translate',
    label: 'ترجمة',
    short: 'ترجمة عربية',
    description: 'ترجمة كاملة إلى العربية الفصحى مع إبقاء المصطلحات الإنجليزية بين قوسين.',
    icon: 'translate',
    prompt:
      'ترجم النص كاملاً إلى العربية الفصحى ترجمة أمينة، مع الحفاظ على البنية والعناوين. أبقِ المصطلحات العلمية الإنجليزية بين قوسين بعد مقابلها العربي عند الحاجة، مثل: «الاستدلال (Inference)». لا تحذف أفكاراً، ولا تضف شرحاً من عندك.'
  }
]);

export const MODE_MAP = Object.freeze(
  Object.fromEntries(MODES.map((mode) => [mode.id, mode]))
);

export const NARRATION_PROVIDERS = Object.freeze([
  {
    id: 'auto',
    label: 'تلقائي (موصى به)',
    description: 'يختار أفضل تعليق صوتي متاح تلقائياً، مع التقاط صوت التبويب أو الميكروفون عند التسجيل.'
  },
  {
    id: 'browser',
    label: 'صوت المتصفح',
    description: 'تعليق فوري عبر speechSynthesis، يعمل دون إنترنت إذا وُجد صوت عربي مثبت.'
  },
  {
    id: 'cloud',
    label: 'خدمة سحابية',
    description: 'تعليق عربي عبر خدمة تحويل النص إلى كلام. يُرسل نص التعليق فقط، ويتطلب إنترنت.'
  },
  {
    id: 'none',
    label: 'بدون تعليق',
    description: 'تسجيل صامت أو الاعتماد على صوتك عبر الميكروفون.'
  }
]);

export const CAPTURE_SOURCES = Object.freeze([
  {
    id: 'auto',
    label: 'تلقائي',
    description: 'صوت التبويب إن توفر، ثم الميكروفون، ثم فيديو صامت.'
  },
  {
    id: 'tab',
    label: 'صوت التبويب',
    description: 'مشاركة صوت هذا التبويب عبر getDisplayMedia. Chrome وEdge على الحاسوب فقط.'
  },
  {
    id: 'mic',
    label: 'الميكروفون',
    description: 'التقاط الصوت من ميكروفون الجهاز عبر getUserMedia.'
  },
  {
    id: 'none',
    label: 'بدون صوت',
    description: 'تسجيل صورة فقط بصيغة WebM.'
  }
]);

export const STAGES = Object.freeze([
  { id: 'read', label: 'قراءة الملف', detail: 'التحقق من الترويسة وتحميل البيانات' },
  { id: 'extract', label: 'استخراج النص', detail: 'قراءة الصفحات وتنظيف المحتوى' },
  { id: 'summarize', label: 'المعالجة', detail: 'توليد الملخص أو الأسئلة أو الشرح أو الترجمة' },
  { id: 'slides', label: 'توليد الشرائح', detail: 'بناء الشرائح السبعة وضبط التوقيت' },
  { id: 'record', label: 'التسجيل', detail: 'تسجيل الفيديو والتعليق الصوتي (اختياري)' }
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

export const AUDIO_MIME_CANDIDATES = Object.freeze([
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mpeg'
]);

export const VIDEO_MIME_CANDIDATES = Object.freeze([
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
]);

export const CLOUD_ORIGINS = Object.freeze([
  'https://text.pollinations.ai',
  'https://api.soundoftext.com',
  'https://files.soundoftext.com'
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
  CLOUD_OFFLINE: 'لا يوجد اتصال بالإنترنت. سيُستخدم المحرك المحلي بدلاً من المحرك السحابي.',
  CLOUD_TIMEOUT: 'استغرق المحرك السحابي وقتاً أطول من المسموح. تم الرجوع إلى المحرك المحلي.',
  CLOUD_RATE: 'المحرك السحابي مشغول الآن (حد استخدام مؤقت). تم الرجوع إلى المحرك المحلي.',
  CLOUD_AUTH: 'رفض المحرك السحابي الطلب. تم الرجوع إلى المحرك المحلي.',
  CLOUD_EMPTY: 'أعاد المحرك السحابي نتيجة فارغة. تم الرجوع إلى المحرك المحلي.',
  CLOUD_FAILED: 'تعذّر الاتصال بالمحرك السحابي. تم الرجوع إلى المحرك المحلي.',
  CLOUD_CONSENT: 'يلزم تأكيد إرسال النص إلى المحرك السحابي قبل المتابعة.',
  TTS_UNSUPPORTED: 'تعليق المتصفح الصوتي غير متاح في هذا المتصفح. جرّب خدمة التعليق السحابية أو الميكروفون.',
  TTS_NO_VOICE: 'لا يوجد صوت عربي مثبت في المتصفح. قد يكون النطق غير دقيق؛ يمكنك اختيار الخدمة السحابية أو الميكروفون.',
  TTS_FAILED: 'تعذّر تجهيز التعليق الصوتي. يمكنك المتابعة بصوت المتصفح أو الميكروفون أو بدون صوت.',
  TTS_CONSENT: 'يلزم تأكيد إرسال نص التعليق إلى الخدمة السحابية.',
  TTS_TIMEOUT: 'استغرقت خدمة التعليق الصوتي وقتاً طويلاً. جرّب صوت المتصفح أو الميكروفون.',
  REC_UNSUPPORTED: 'متصفحك لا يدعم تسجيل WebM عبر MediaRecorder. استخدم Chrome أو Edge أو Firefox حديثاً، أو حدّث المتصفح.',
  REC_PERMISSION: 'لم تُمنح صلاحية مشاركة الصوت. يمكنك السماح بها ثم إعادة المحاولة، أو اختيار الميكروفون.',
  REC_NO_AUDIO: 'لم يُلتقط أي مسار صوتي. تأكد من اختيار «مشاركة صوت التبويب» أو السماح بالميكروفون.',
  REC_FAILED: 'تعذّر إكمال التسجيل. أوقف التطبيقات الأخرى التي تستخدم الكاميرا أو الميكروفون ثم أعد المحاولة.',
  REC_CANCELLED: 'أُلغي التسجيل. لم يتم حفظ أي فيديو.',
  REC_SILENT: 'التسجيل مستمر لكن مستوى الصوت منخفض جداً. تأكد من تشغيل التعليق ورفع صوت النظام.',
  CLIPBOARD_FAILED: 'تعذّر النسخ إلى الحافظة. يمكنك تحديد النص ونسخه يدوياً.',
  DB_UNAVAILABLE: 'التخزين المحلي غير متاح في هذا المتصفح. لن يُحفظ سجل المحاضرات، لكن بقية الميزات تعمل.',
  DB_QUOTA: 'مساحة التخزين المحلي ممتلئة. احذف بعض المحاضرات من السجل ثم أعد المحاولة.',
  DB_FAILED: 'تعذّر الوصول إلى سجل المحاضرات المحلي.',
  NETWORK: 'تعذّر إكمال الطلب بسبب مشكلة في الشبكة. تحقق من الاتصال ثم أعد المحاولة.',
  OLLAMA_UNREACHABLE:
    'تعذّر الاتصال بـ Ollama. شغّل الخدمة (ollama serve)، واستخدم رابطاً عاماً بـ HTTPS إذا كان الموقع على GitHub Pages، وتأكد من السماح لهذا الموقع عبر OLLAMA_ORIGINS.',
  OLLAMA_MIXED_CONTENT:
    'لا يمكن لصفحة HTTPS الاتصال بـ http://localhost. استخدم رابط Ollama عاماً بـ HTTPS (مثل Cloudflare Tunnel)، أو افتح الموقع محلياً على http://localhost.',
  OLLAMA_BAD_URL: 'عنوان Ollama غير صالح. استخدم رابطاً مثل http://localhost:11434',
  OLLAMA_NO_MODELS: 'لا توجد نماذج محمّلة في Ollama. نزّل نموذجاً أولاً مثل: ollama pull llama3.2',
  OLLAMA_FAILED: 'تعذّر توليد الشرح عبر Ollama. تحقق من اسم النموذج ثم أعد المحاولة.',
  CANCELLED: 'أُلغيت العملية.',
  GENERIC: 'حدث خطأ غير متوقع. أعد المحاولة، وإن استمر الخطأ فحدّث الصفحة.'
});

export const ENGINE_LABELS = Object.freeze({
  local: 'المحرك المحلي',
  cloud: 'المحرك السحابي',
  ollama: 'محرك Ollama'
});

export const MODE_NARRATION = Object.freeze({
  summary: 'ملخص',
  questions: 'أسئلة مراجعة',
  explain: 'شرح',
  professor: 'شرح الأستاذ',
  bilingual: 'شرح عربي وإنجليزي',
  translate: 'ترجمة عربية'
});
