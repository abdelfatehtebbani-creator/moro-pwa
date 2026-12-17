// What changed in each version, shown once to every user after the app updates itself
// ("What's new"), with what they need to do. Newest first. Add an entry with every release.
//   todo: for everyone; admin: only for users who manage users (the admin).
export const CHANGELOG = [
  { v: '0.9.426', date: '2026-12-17',
    ar: { news: ['المواد والموردون ← المواد ← «قائمة الأسعار»: زر «حفظ Excel» بجانب الطباعة. اختر من القائمة «منتجات نهائية» أو قسمًا لتنزيل أصنافه وأسعارها.'] },
    en: { news: ['Materials and suppliers → Materials → Price list: a Save Excel button beside Print. Choose Final products or a department to download its items and prices.'] } },
  { v: '0.9.425', date: '2026-12-17',
    ar: { news: ['المواد والموردون ← المواد: البحث يجد رقم الصنف أيضًا، مثل I0689 أو 689.'] },
    en: { news: ['Materials and suppliers → Materials: the search finds the item ID too, as I0689 or 689.'] } },
  { v: '0.9.424', date: '2026-12-17',
    ar: { news: ['محل سلوى حين يطلب أصناف إنتاج سلوى: طلبية عادية تمر بمسؤول التوزيع، لا طلبية سلوى منفصلة.'] },
    en: { news: ['Salwa ordering Salwa Production items: an ordinary order through distribution, not a separate Salwa order.'] } },
  { v: '0.9.423', date: '2026-12-17',
    ar: { news: ['نوبة واحدة مفتوحة لكل كاشير: الضغط مرتين على اختيار المحل لا يفتح نوبتين بعد الآن.'] },
    en: { news: ['One open shift per cashier: choosing the shop twice no longer opens two shifts.'] } },
  { v: '0.9.422', date: '2026-12-17',
    ar: { news: ['إتلاف المنتهي الصلاحية صار طلبًا: يضغط أمين المخزن «إتلاف» فيُرسل الطلب، ويعتمده مسؤول التوزيع من لوحة التحكم ← طلبات إتلاف بانتظار اعتمادك. بعد الاعتماد تُحذف الكمية من المخزون نهائيًا.'] },
    en: { news: ['Throwing away expired stock is now a request: the storekeeper presses Dispose, and the distribution manager approves it on the Dashboard → Disposals awaiting your approval. Once approved, the quantity leaves the stock for good.'] } },
  { v: '0.9.421', date: '2026-12-17',
    ar: { news: ['الأصناف المنتهية الصلاحية لا تُصرف للأقسام ولا تُسلَّم للمحلات. في لوحة التحكم ← صلاحية خلال 30 يومًا: «تصحيح التاريخ» إن كان مكتوبًا خطأ، أو «إتلاف» فتُحذف الكمية من المخزون نهائيًا. شاشة الصرف تعرض الكمية المنتهية بالأحمر.'] },
    en: { news: ['Expired stock is not issued to departments or handed to shops. On the Dashboard → Expiring within 30 days: Correct the date if it was typed wrong, or Dispose to remove it from the stock for good. The issue screen shows the expired quantity in red.'] } },
  { v: '0.9.420', date: '2026-12-17',
    ar: { news: ['لوحة التحكم: كل البطاقات مطوية، وتُفتح بالضغط عليها، وتُغلق بالضغط خارجها أو بفتح غيرها. جدول كل بطاقة من البطاقات الأربع يُفتح تحتها مباشرة.'] },
    en: { news: ['Dashboard: every part is folded; a press opens it, and a press outside or opening another folds it. Each of the four cards opens its table right under it.'] } },
  { v: '0.9.419', date: '2026-12-17',
    ar: { news: ['تقرير «قيمة المخزون في تاريخ»: خيار «إظهار الرصيد الصفري» يضيف كل الأصناف النشطة التي رصيدها صفر؛ دونه يعرض ما رصيده ليس صفرًا فقط.', 'جدول «المواد» يعرض كل الأصناف (كان يتوقف عند 400)، وفوقه عدد الأصناف الظاهرة في كل مخزن والإجمالي.'] },
    en: { news: ['Stock value on a date: "Show zero balances" adds every active item with a zero balance; without it only non-zero balances show.', 'The Items table shows every item (it stopped at 400), with the number shown in each store and the total above it.'] } },
  { v: '0.9.418', date: '2026-12-16',
    ar: { news: ['التقارير: «عدد السجلات» لا يحسب صفوف الإجمالي، في الشاشة والطباعة وملف Excel.'] },
    en: { news: ['Reports: the number of records leaves out the total rows, on screen, in print and in Excel.'] } },
  { v: '0.9.417', date: '2026-12-16',
    ar: { news: ['تقرير «قيمة المخزون في تاريخ»: عمود رقم الصنف قبل اسمه، في الطباعة والتصدير.'] },
    en: { news: ['Stock value on a date report: an item number column before the name, printed and exported.'] } },
  { v: '0.9.416', date: '2026-12-16',
    ar: { news: ['الفاتورة النهائية: المنتج النهائي الذي ليس له سعر يُفوتر بتكلفته (من وصفته بآخر أسعار الشراء)، كما في فاتورة التحميل وعمود «السعر»، فلا تتوقف الفاتورة.'] },
    en: { news: ['Final invoice: a final product with no price set is billed at its cost (its recipe at the latest prices), as on the loading invoice and in the Price column, so the invoice is not stopped.'] } },
  { v: '0.9.415', date: '2026-12-16',
    ar: { news: ['تسليم الطلبيات: بعد تسليم جزء من السطر للتوزيع تقترح الشاشة ما بقي منه (مثلًا 2 من 5 بعد تسليم 3)، لا الرقم الذي كُتب قبل التسليم.'] },
    en: { news: ['Handing shop orders: after part of a line is handed, the screen offers what is left (e.g. 2 of 5 after handing 3), not the number typed before.'] } },
  { v: '0.9.414', date: '2026-12-16',
    ar: { news: ['الإشعارات بصوت: إشعار الهاتف يصدر صوت التنبيه مع اهتزاز، والتطبيق المفتوح يصدر نغمة قصيرة عند وصول إشعار جديد. صوت الإشعار والتطبيق مغلق يتبع إعدادات الهاتف.'] },
    en: { news: ['Notifications with sound: the phone notification rings and vibrates, and the open app plays a short chime when one arrives. With the app closed, the sound follows the phone settings.'] } },
  { v: '0.9.413', date: '2026-12-15',
    ar: { news: ['فاتورة التحميل بالأسعار: المنتج النهائي الذي ليس له سعر يُفوتر بتكلفته (من وصفته بآخر أسعار الشراء) ثم تُطبَّق نسبة المحل. وتظهر هذه التكلفة أيضًا في عمود «السعر» في جدول المواد.'] },
    en: { news: ['Priced loading invoice: a final product with no price set is billed at its cost (its recipe at the latest prices), then the shop %. The items table shows that cost in the Price column too.'] } },
  { v: '0.9.412', date: '2026-12-14',
    ar: { news: ['المواد والموردون: عمود «السعر» يعرض لأصناف المخازن سعر آخر شراء (للوحدة الأساسية)، وللمنتجات النهائية سعرها المحدَّد، كما تحسبه فاتورة التحميل.'] },
    en: { news: ['Items and suppliers: the Price column shows the last purchase price (per base unit) for store items and the set price for final products, as the loading invoice takes it.'] } },
  { v: '0.9.411', date: '2026-12-14',
    ar: { news: ['فاتورة التحميل بالأسعار: في بطاقة المحل خانة ثانية لنسبة سعر المواد الأولية (أصناف كل المخازن ما عدا المنتجات النهائية). فارغة = 100%، ولا تُطبع النسبة. والنسب كلها تقبل أكثر من 100%.'] },
    en: { news: ['Priced loading invoice: a second % on the shop card for the raw materials (every store but the final products). Empty = 100%; the % is not printed. Every % may be above 100.'] } },
  { v: '0.9.409', date: '2026-12-14',
    ar: { news: ['فاتورة التحميل بالأسعار: لكل صنف نهائي خانة نسبته الخاصة في بطاقته (مثلًا 80 أو 100) بدل نسبة المحل؛ فارغة = نسبة المحل.'] },
    en: { news: ['Priced loading invoice: each final product has its own % field on its card (e.g. 80 or 100) instead of the shop\u2019s; empty = the shop\u2019s.'] } },
  { v: '0.9.408', date: '2026-12-14',
    ar: { news: ['فاتورة التحميل بالأسعار: لكل محل نسبة من السعر الحقيقي للمنتجات النهائية (مثلًا 60%)، ولكل صنف نهائي نسبته الخاصة إن احتجت (مثلًا 80% أو 100%). النسبة لا تُطبع على الفاتورة.'] },
    en: { news: ['Priced loading invoice: each shop can be billed a share of the real price of final products (e.g. 60%), and any final product can have its own % (e.g. 80% or 100%). The % is not printed.'] } },
  { v: '0.9.407', date: '2026-12-13',
    ar: { news: ['شاشة «الإنتاج» لا تقبل أكياس القهوة بعد الآن: تُسجَّل من «أكياس القهوة ← تعبئة الأكياس» ليُخصم البن المطحون والأكياس الفارغة.'] },
    en: { news: ['The Production screen no longer takes coffee bags: they are recorded in «Coffee bags → Pack bags», so the ground coffee and the empty pouches are taken.'] } },
  { v: '0.9.406', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: تمييز لوني خفيف سطرًا بسطر في جداول الأوراق، لتسهيل قراءة السطر.'] },
    en: { news: ['Cash purchases: a light shade on every other line in the sheet tables, easier to read across.'] } },
  { v: '0.9.405', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: «تسوية المصروف الفعلي» بعد الاعتماد. م.المشتريات يسجّل ما دُفع فعلًا لكل سطر أو «لم يُشترَ»، مع صورة الفاتورة، ويضيف ما اشتُري خارج الطلب. الطلب المعتمد يبقى كما هو. عند «إغلاق الورقة» يُخصم من النقد المدفوع فعلًا فقط ويرجع الفرق للرصيد، وتُطبع الورقة بعمودي المعتمد والفعلي والفرق.'] },
    en: { news: ['Cash purchases: «Record actual spend» after approval. Purchasing records what was really paid per line or «Not bought», with the invoice photo, and adds what was bought outside the request. The approved request stays as it was. «Close the sheet» takes only what was really paid from the cash (the difference goes back) and prints Approved, Actual and the difference.'] } },
  { v: '0.9.404', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: إمضاء «Procurement Manager» صار إمضاء من أرسل الورقة للاعتماد (لا كاتبها الأول بالضرورة).'] },
    en: { news: ['Cash purchases: the «Procurement Manager» signature is now that of whoever sent the sheet for approval (not necessarily its first writer).'] } },
  { v: '0.9.403', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: إصلاح زر «عرض» لورقة عدّلها غير كاتبها (كانت لا تُفتح للاعتماد).'] },
    en: { news: ['Cash purchases: fixed «View» for a sheet edited by someone other than its writer (it did not open for approval).'] } },
  { v: '0.9.402', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: من له صلاحية كتابة الأوراق يستطيع تعديل مسودة أو ورقة مرفوضة كتبها غيره. يظهر له تنبيه قبل التعديل، ويُسجَّل اسمه ووقت التعديل على الورقة (✎ عدّلها) في القائمة والعرض.'] },
    en: { news: ['Cash purchases: whoever may write sheets can edit a draft or rejected sheet written by someone else. A notice shows first, and their name and the time are recorded on the sheet (✎ Edited by) in the list and the view.'] } },
  { v: '0.9.401', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: كل من له صلاحية الشاشة يرى كل الأوراق مهما كان كاتبها. التعديل يبقى لكاتبها أو لمن يعتمد.'] },
    en: { news: ['Cash purchases: everyone with the screen sees every sheet, whoever wrote it. Editing stays with its writer or the approver.'] } },
  { v: '0.9.400', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: «وصف الصنف» قائمة بأصناف المخازن (دون المنتجات النهائية) تبحث فيها بالكتابة، ويبقى الكتابة الحرة ممكنًا (بنزين، تحويل…). الصنف المختار يملأ الوحدة إن كانت فارغة.', 'خانة «ملاحظات» تقترح ما كتبته من قبل، وما تكتبه في سطر يظهر في الأسطر التالية.'] },
    en: { news: ['Cash purchases: «Item description» lists the stores\' items (not final products), searched as you type; free text still works (petrol, a transfer…). A picked item fills an empty UOM.', '«Remarks» suggests what was written before, and what you type in a line is offered in the next lines.'] } },
  { v: '0.9.399', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: على الحاسوب، Enter ينقلك إلى الخانة التالية في السطر، ومن آخر خانة إلى سطر جديد.'] },
    en: { news: ['Cash purchases: on a computer, Enter moves to the next field of the line, and from the last field to a new line.'] } },
  { v: '0.9.398', date: '2026-12-13',
    ar: { news: ['استلام البضاعة حسب LPO: بعد الحفظ ترجع الشاشة كلها إلى وضعها الأول (المورد ورقم الفاتورة والتاريخ)، فلا يُحفظ الاستلام التالي برقم الفاتورة السابق.'] },
    en: { news: ['Receiving by LPO: after saving, the whole form goes back to its start (supplier, invoice number, date), so the next delivery is not saved under the previous invoice number.'] } },
  { v: '0.9.397', date: '2026-12-13',
    ar: { news: ['استلام البضاعة حسب LPO: الجدول يبقى بما كتبته حتى يؤكد الخادم الحفظ، وإن رُفض الاستلام يظهر السبب ولا تُفقد البيانات.'] },
    en: { news: ['Receiving by LPO: the table keeps what was typed until the server confirms the save; if the receipt is refused, the reason is shown and nothing is lost.'] } },
  { v: '0.9.396', date: '2026-12-13',
    ar: { news: ['المشتريات النقدية: خانات الإدخال صارت مثل نموذج «Petty Cash Request Form»: اسم المورد، الفرع، وصف الصنف، الكمية، الوحدة، المبلغ، ملاحظات.', 'الورقة المطبوعة صارت بنفس النموذج: الشعار، تاريخ الطلب، الجدول مع سطر فارغ بين الموردين، Total Amount و Cash on hand و Required Amount، وإمضاءا Procurement Manager و Finance Manager.', 'الورقة النقدية تُحفظ تلقائيًا: على الجهاز عند كل تغيير، وكمسودة على الخادم عند إغلاقها أو الخروج من الشاشة أو التطبيق. الورقة غير المكتملة ترجع مفتوحة.'] },
    en: { news: ['Cash purchases: the entry columns now follow the «Petty Cash Request Form»: supplier name, branch, item description, qty, UOM, total, remarks.', 'The printed sheet is the same form: logo, request date, the table with a blank row between suppliers, Total Amount, Cash on hand and Required Amount, and the Procurement Manager and Finance Manager signatures.', 'A cash sheet saves by itself: on the device at every change, and as a draft on the server when closed or when leaving the screen or the app. An unfinished sheet comes back open.'] } },
  { v: '0.9.395', date: '2026-12-12',
    ar: { news: ['استلام البضاعة: المورد أولًا ثم أمر الشراء. تظهر تحت المورد أوامر الشراء المعتمدة التي لم تُستلم كلها؛ اختيار واحد منها يملأ جدولًا بكل أصنافه (الكمية الباقية والسعر)، فتعدّل ما اختلف وتحفظ مرة واحدة. وزر «إغلاق الباقي» يُخرج أمر الشراء من القائمة إذا رُفض صنف أو لن يأتي.'] },
    en: { news: ['Goods receiving: the supplier first, then the purchase order. Approved LPOs of the supplier not received in full are shown; picking one fills a table with all its items (what is left and the price): change what differs and save once. «Close the rest» takes an LPO off the list when an item is refused or not coming.'] } },
  { v: '0.9.394', date: '2026-12-12',
    ar: { news: ['الطلبيات: أُوقف مؤقتًا زر «تسليم للتوزيع» عند الأقسام المنتجة. عند اعتماد م.التوزيع للطلبية (أو تعديلها) تُعدّ أصنافها مسلّمة فورًا بالكمية المعتمدة، ويُسجَّل إنتاج ما ينقص. المخازن تسلّم كما كانت. مفتاح الإيقاف في إعدادات المستخدمين.'] },
    en: { news: ['Orders: «Hand to distribution» is paused for the producing departments. When distribution approves (or changes) an order, their items count as handed at once at the approved quantity, and what the stock lacks is recorded as made. The stores hand as before. The switch is in the Users screen settings.'] } },
  { v: '0.9.393', date: '2026-12-12',
    ar: { news: ['تجهيز الطلبيات: تسليم سطر سلّمه شخص آخر قبلك يقول الآن «سلّمه شخص آخر قبلك» بدل «السجل غير موجود».'] },
    en: { news: ['Preparing orders: handing a line someone else already handed now says «Someone else handed it before you» instead of «Record not found».'] } },
  { v: '0.9.392', date: '2026-12-12',
    ar: { news: ['أوامر الشراء LPO والمشتريات النقدية: شعار العكر الجديد على الورقة المطبوعة.', 'إمضاءات المستخدمين: الآدمن يرفع إمضاء لكل مستخدم في «إعدادات LPO». على LPO والمشتريات النقدية المعتمدة يظهر إمضاء كاتبها فوق «Purchasing Manager» وإمضاء من اعتمدها فوق «Finance Manager».', 'المدير عند اعتماد LPO أو ورقة المشتريات النقدية أو الجرد له زران: «موافق» (اعتماد دون إمضاء) و«إعتماد» (اعتماد مع إمضائه على الورقة المطبوعة).', 'زر «إرسال للمورد» على LPO المعتمد: يجهّز ملف PDF (بالشعار والإمضاءات) ويرسله عبر واتساب أو البريد الإلكتروني (أو «تنزيل PDF»)، وإن نقص رقم المورد أو بريده فزر يفتح بياناته.'] },
    en: { news: ['LPO and cash purchases: the new Al Aker logo on the printed sheet.', 'User signatures: the admin uploads one per user in «LPO settings». Approved LPOs and cash sheets carry the writer\'s signature above «Purchasing Manager» and the approver\'s above «Finance Manager».', 'Approving an LPO, a cash sheet or a stock count, the manager has two buttons: «OK» (approve without signature) and «Approve & sign».', '«Send to supplier» on an approved LPO: makes a PDF and sends it by WhatsApp or e-mail (or «Download PDF»).'] } },
  { v: '0.9.391', date: '2026-12-11',
    ar: { news: ['التوزيع: الوحدة التي تختارها لسطر الطلبية (عند الاعتماد أو التعديل) تبقى بعد الحفظ، وتظهر بها الكميات في الطلبية وفي التجهيز. تغيير الوحدة وحده يُحفظ أيضًا.'] },
    en: { news: ['Distribution: the unit picked for an order line (approving or amending) stays after saving, and its quantities show in it in the order and in preparing. Changing the unit alone is saved too.'] } },
  { v: '0.9.390', date: '2026-12-11',
    ar: { news: ['التوزيع: في «تعديل» الطلبية المعتمدة أيضًا، اختيار وحدة الصنف بجانب كميته (والصنف المضاف كذلك)، وتتحول الكمية تلقائيًا.'] },
    en: { news: ['Distribution: «Amend» on an approved order also has the item unit list beside each quantity (and for an added item); the quantity converts by itself.'] } },
  { v: '0.9.389', date: '2026-12-11',
    ar: { news: ['التوزيع: عند اعتماد الطلبية وعند تجهيزها، بجانب كمية كل صنف له أكثر من وحدة قائمة لاختيار الوحدة (مثل BOX أو PC)، وتتحول الكمية تلقائيًا.'] },
    en: { news: ['Distribution: when approving and preparing an order, an item with more than one unit has a unit list beside its quantity (such as BOX or PC); the quantity converts by itself.'] } },
  { v: '0.9.388', date: '2026-12-10',
    ar: { news: ['أوامر الشراء LPO: المدير يعاين أمر الشراء بانتظار الاعتماد كما سيُطبع (زر «معاينة LPO»)، ويعتمده أو يرفضه من المعاينة نفسها.'] },
    en: { news: ['LPO: the manager previews an LPO waiting for approval as it will print («Preview LPO»), and approves or rejects it from the preview.'] } },
  { v: '0.9.387', date: '2026-12-10',
    ar: { news: ['أوامر الشراء LPO: زر «معاينة LPO» يعرض أمر الشراء كما سيُطبع قبل إرساله للاعتماد، ومنه ترسله أو ترجع للتعديل.'] },
    en: { news: ['LPO: a «Preview LPO» button shows the purchase order as it will print before sending it for approval; send it or go back to edit from there.'] } },
  { v: '0.9.386', date: '2026-12-10',
    ar: { news: ['قائمة البحث عن المادة داخل الجداول (مثل سطور أمر الشراء LPO) تظهر الآن كاملة فوق الصفحة، لا مخفية داخل الجدول.'] },
    en: { news: ['The item search list inside tables (such as LPO lines) now opens in full over the page instead of hidden inside the table.'] } },
  { v: '0.9.385', date: '2026-12-09',
    ar: { news: ['الجهاز الذي لم يلمسه أحد منذ 15 دقيقة يتوقف عن سؤال الخادم، ويتحدّث فور لمسه. جهاز المصنع كذلك. شاشة طلبيات الزبائن وخريطة السائقين تبقى تتحدّث ساعة بلا لمس. هذا يترك قاعدة البيانات تنام حين لا يعمل أحد.'] },
    en: { news: ['A device nobody has touched for 15 minutes stops asking the server, and updates as soon as it is touched; the factory device too. The customer orders screen and the drivers map keep updating for an hour without a touch. The database can sleep when nobody works.'] } },
  { v: '0.9.384', date: '2026-12-07',
    ar: { news: ['«طلبيتي»: الطلبية لا تضيع بعد الآن. كل تعديل يُحفظ في الجهاز ويعود عند فتح الشاشة، وعند الخروج من الشاشة أو من التطبيق أو إنهاء النوبة تُحفظ مسودة تلقائيًا (المسودة نفسها في كل مرة). الإرسال يبقى بالضغط.', 'الكمية تُعدّل مباشرة في سطر الطلبية، و0 يحذف السطر.', 'أزرار «إرسال» و«حفظ كمسودة» وعدد السطور ثابتة أسفل الشاشة.'] },
    en: { news: ['«My order»: the order is no longer lost. Every change is kept on the device and comes back when the screen opens; leaving the screen or the app, or ending the shift, saves it as a draft by itself (the same draft each time). Sending stays a press.', 'The quantity is changed in the order’s line; 0 removes the line.', '«Send», «Save as draft» and the number of lines stay at the bottom of the screen.'] } },
  { v: '0.9.383', date: '2026-12-07',
    ar: { news: ['«تتبّع المواد ودفعاتها»: صار يفلتر بالمادة أيضًا. اختر مادة أو أكثر دون أقسام لترى كل ما صُرف منها لكل الأقسام، مع دفعته ومورده وفاتورته.'] },
    en: { news: ['«Traceability»: it now filters by item too. Choose one or more items without departments to see everything issued of them to every department, with its batch, supplier and invoice.'] } },
  { v: '0.9.382', date: '2026-12-07',
    ar: { news: ['«المواد والموردون - المواد»: «منتجات نهائية» صار في فلتر المخازن، ويعرض فقط المنتجات النهائية التي دخلت المخزن من «استلام البضاعة». وبطاقة «مواد متوفرة في المخزن» في لوحة التحكم تعدّ المنتجات النهائية بالشرط نفسه.'],
      admin: 'bootstrap.received_final: المنتجات FINAL التي لها حركة RECEIPT غير محذوفة؛ Data.inStoreRecord.' },
    en: { news: ['«Materials and suppliers - Materials»: «Final products» is in the stores filter, showing only the final products received into the store through «Receive goods». The dashboard card «Items in stock» counts final products the same way.'],
      admin: 'bootstrap.received_final: FINAL items with a RECEIPT movement not deleted; Data.inStoreRecord.' } },
  { v: '0.9.381', date: '2026-12-06',
    ar: { news: ['زر المسودة صار بالعربية: «مراجعة وإرسال» لمن يرسل الطلبيات، و«تعديل» لغيره.'] },
    en: { news: ['The draft’s button is translated: «Review and send» for who sends orders, «Edit» for the others.'] } },
  { v: '0.9.380', date: '2026-12-06',
    ar: { news: ['«مسوداتي» صارت «مسودة»: فيها كل مسودات المحل أيًا كان كاتبها. مسودة المساعد يراجعها الكاشير أو مسؤول المحل ويعدّلها ويرسلها.', 'مسؤول المحل يفتح «طلبيتي» ويختار أحد محلاته (دون نوبة) ليراجع مسوداته ويرسلها أو يكتب طلبية.'],
      admin: 'orders.list: المسودة لمحلها لا لكاتبها فقط. branch_manager: orders.create + orders.send، والمحل في p.shop من فروعه (لا Users.shop ولا نوبة). الترحيل 83: الصلاحيتان لمسؤولي المحلات ذوي الصلاحيات الخاصة.' },
    en: { news: ['«My drafts» is now «Drafts»: every draft of the shop, whoever wrote it. The cashier or the branch manager reviews an assistant’s draft, changes it and sends it.', 'A branch manager opens «My order» and chooses one of their shops (no shift) to review and send its drafts or write an order.'],
      admin: 'orders.list: a draft belongs to its shop, not only its writer. branch_manager: orders.create + orders.send, the shop in p.shop from their branches (no Users.shop, no shift). Migration 83: both ticks for branch managers with custom ticks.' } },
  { v: '0.9.379', date: '2026-12-06',
    ar: { news: ['«مساعد محل» يتنقل بين المحلات: يختار المحل الذي يعمل فيه عند فتح «طلبيتي»، ويغادره بزر «مغادرة المحل» أو عند الخروج. لا مبلغ ولا نوبة، ولا يمنع كاشير المحل.'],
      admin: 'orders.shift لـ shop_assistant يضبط Users.shop فقط (بلا Shifts ولا فحص المحل المحجوز)، وorders.shiftEnd يفرغه بلا مبلغ. التدقيق: shop_join / shop_leave.' },
    en: { news: ['«Shop assistant» moves between shops: chooses the shop they work in when opening «My order», and leaves it with «Leave the shop» or on signing out. No amount, no shift, and the shop’s cashier is not blocked.'],
      admin: 'orders.shift for shop_assistant sets Users.shop only (no Shifts row, no taken check); orders.shiftEnd clears it without an amount. Audit: shop_join / shop_leave.' } },
  { v: '0.9.378', date: '2026-12-06',
    ar: { news: ['دور جديد «مساعد محل»: يُربط بمحل، يرى طلبيات محله ويستلمها، ويكتب الطلبية ويحفظها مسودة. إرسالها إلى التوزيع صلاحية مستقلة «إرسال طلبية المحل» لا تُعطى له إلا من المدير.'],
      admin: 'shop_assistant (orders.create + orders.receive، مع Users.shop، بلا نوبة ولا يحجز المحل عن الكاشير). ورقة جديدة orders.send مطلوبة عند send:true. الترحيل 82: من له orders.create بصلاحيات خاصة يأخذ orders.send.' },
    en: { news: ['A new role «Shop assistant»: linked to a shop, sees and receives its orders, writes the order and saves it as a draft. Sending it to distribution is its own permission «Send the shop’s order», given only by the admin.'],
      admin: 'shop_assistant (orders.create + orders.receive, with Users.shop, no shift, does not take the shop from the cashier). New leaf orders.send required when send:true. Migration 82: users with custom ticks that have orders.create get orders.send.' } },
  { v: '0.9.377', date: '2026-12-06',
    ar: { news: ['دور جديد «مساعد قسم»: يطلب من المخازن لقسمه. مساعدو الأقسام الذين كانت حساباتهم بدور «مسؤول قسم» صاروا «مساعد قسم» بالصلاحيات نفسها.'],
      admin: 'section_assistant (requests.view/create، مع الأقسام). الترحيل 81: حسابات العمال المساعدين بدور section_head → section_assistant، والصلاحيات كما هي.' },
    en: { news: ['A new role «Department assistant»: asks the stores for their department. Department helpers whose accounts had the department head role are now department assistants, with the same permissions.'],
      admin: 'section_assistant (requests.view/create, with departments). Migration 81: helper workers’ accounts with role section_head → section_assistant, ticks unchanged.' } },
  { v: '0.9.376', date: '2026-12-06',
    ar: { news: ['اعتماد الطلبيات، تبويب «الكل»: الطلبيات مجمّعة حسب يوم التسليم؛ طلبيات اليوم مفتوحة، وباقي الأيام مطوية تُفتح باللمس.'] },
    en: { news: ['Approving orders, the «All» tab: orders are grouped by delivery day; today’s are open, the other days are folded and open with a tap.'] } },
  { v: '0.9.375', date: '2026-12-06',
    ar: { news: ['الجداول في الواجهة العربية: الأرقام تظهر تحت عناوين أعمدتها (من اليمين)، لا في أقصى اليسار.'] },
    en: { news: ['Tables in Arabic: numbers now sit under their column headings (from the right), not at the far left.'] } },
  { v: '0.9.374', date: '2026-12-06',
    ar: { news: ['متابعة الطلبيات: الطلبية المضافة إلى رحلة ولم تُحمَّل بعد تظهر «بانتظار التحميل» كما في باقي الشاشات، بدل «في رحلة».'] },
    en: { news: ['Order follow-up: an order added to a trip but not loaded yet shows «Waiting to be loaded», as on the other screens, instead of «In a trip».'] } },
  { v: '0.9.373', date: '2026-12-05',
    ar: { news: ['بطاقات الأصناف (طلبات الأقسام وطلبية الكاشير): يظهر الاسم كاملًا تحت الصورة، وتظهر الوحدة والكمية تحت الاسم الطويل.'] },
    en: { news: ['Item cards (department requests and the cashier’s order): the full name shows under the picture, and the unit and quantity show under a long name.'] } },
  { v: '0.9.372', date: '2026-12-05',
    ar: { news: ['MORO يعمل الآن على خادم جديد أسرع (قاعدة بيانات PostgreSQL). البيانات كلها نُقلت كما هي، ولا تحتاج إلى فعل شيء.'] },
    en: { news: ['MORO now runs on a new, faster server (a PostgreSQL database). All data moved as it was; nothing for you to do.'] } },
  { v: '0.9.371', date: '2026-12-05',
    ar: { news: ['عاد MORO مؤقتًا إلى خادمه السابق. لا تحتاج إلى فعل شيء.'] },
    en: { news: ['MORO is back on its previous server for now. Nothing for you to do.'] } },
  { v: '0.9.370', date: '2026-12-05',
    ar: { news: ['MORO يعمل الآن على خادم جديد أسرع (قاعدة بيانات PostgreSQL). البيانات كلها نُقلت كما هي، ولا تحتاج إلى فعل شيء.'] },
    en: { news: ['MORO now runs on a new, faster server (a PostgreSQL database). All data moved as it was; nothing for you to do.'] } },
  { v: '0.9.369', date: '2026-12-05',
    ar: { news: ['تحضير الانتقال إلى الخادم الجديد: وضع «القراءة فقط» يُشغّله المدير يوم النقل، فيمكن العرض ولا تُقبل كتابة جديدة، وتظهر رسالة توضح السبب.'],
      admin: 'admin.readOnly {on} يضبط خاصية MORO_READONLY؛ withLock يرفض الكتابة بـ read_only.' },
    en: { news: ['Getting ready for the new server: a «read-only» mode the admin turns on on move day: viewing works, no new writes are taken, and a message says why.'],
      admin: 'admin.readOnly {on} sets the MORO_READONLY property; withLock refuses writes with read_only.' } },
  { v: '0.9.368', date: '2026-12-05',
    ar: { news: ['سجل التدقيق: رقم كل سطر صار فريدًا دائمًا، حتى لسطرين يُكتبان في اللحظة نفسها.'] },
    en: { news: ['Audit log: every row’s number is now always unique, even for two rows written in the same moment.'] } },
  { v: '0.9.367', date: '2026-12-05',
    ar: { news: ['تصحيح بيانات (بموافقة المدير): حركات المخزون التي أخذت رقمًا مكررًا قبل إصلاح 0.9.363 أخذت أرقامًا جديدة دون تغيير الكميات، وأُعيد حساب رصيد ثلاثة أصناف من حركاتها. كل تغيير مسجّل في سجل التدقيق.'],
      admin: 'SCHEMA_VERSION 80: Recovery.renumberMovements وRecovery.rebalance([I0287, I0159, I0691]).' },
    en: { news: ['Data correction (approved by the admin): stock movements that got a repeated number before the 0.9.363 fix got new numbers, quantities unchanged, and three items’ balances were set again from their movements. Each change is in the audit log.'],
      admin: 'SCHEMA_VERSION 80: Recovery.renumberMovements and Recovery.rebalance([I0287, I0159, I0691]).' } },
  { v: '0.9.366', date: '2026-12-05',
    ar: { news: ['«اعتماد الطلبيات»: الرقم على تبويب «مرفوضة» يختفي بعد فتحه ولا يعود إلا عند رفض طلبية جديدة (كان يعود عند الخروج من التبويب).'] },
    en: { news: ['Order approval: the number on the «Rejected» tab clears once the tab is opened and comes back only when another order is rejected (it used to come back on leaving the tab).'] } },
  { v: '0.9.365', date: '2026-12-05',
    ar: { news: ['المدير يقوم بعمل السائق والكاشير عند الحاجة: في «الرحلات» يحمّل ويغادر ويسلّم أي رحلة، وفي «اعتماد الطلبيات» تبويب جديد «وصلت» يستلم منه الطلبية مكان الكاشير. كل إجراء يُسجَّل باسم المدير.'],
      admin: 'Trips.confirm/depart وTrips.receive تقبل دور admin؛ loaded_by وdeparted_by وdelivered_by وreceived_by تحمل المدير، والتدقيق يذكر السائق.' },
    en: { news: ['The admin can do the driver’s and the cashier’s work when needed: in Trips they load, leave and deliver any trip, and in Order approval a new «Delivered» tab lets them receive an order in the cashier’s place. Each step is recorded under the admin’s name.'],
      admin: 'Trips.confirm/depart and Trips.receive accept the admin role; loaded_by, departed_by, delivered_by and received_by hold the admin, the audit names the driver.' } },
  { v: '0.9.364', date: '2026-12-05',
    ar: { news: ['«اعتماد الطلبيات ← تعديل»: إن رفع م.التوزيع كمية صنف بعد استلامه من القسم أو المخزن، تُحسب الزيادة مسلّمة منه مباشرة ولا يعود السطر مفتوحًا عند القسم. صنف المخزن تُصرف زيادته من مخزنه، ومنتج القسم لا يمسّ المخزون. وفاتورة التوزيع تحمل الكمية المحمّلة فعلًا للسائق بعد الخفض أو الرفع.'],
      admin: 'Orders.amend: الرفع بعد التسليم يزيد handed_qty (حركة ISSUE لصنف المخزن)، وسجل التدقيق shop_line_raised.' },
    en: { news: ['Order approval → change: when distribution raises an item after receiving it from the department or store, the extra counts as handed by distribution at once and the line does not reopen at the department. A store item’s extra is issued from its store; a department’s product touches no stock. The distribution invoice carries what is actually loaded for the driver, lowered or raised.'],
      admin: 'Orders.amend: a raise after handing adds to handed_qty (an ISSUE movement for a store item); audit shop_line_raised.' } },
  { v: '0.9.363', date: '2026-12-05',
    ar: { news: ['رقم الطلبية لا يتكرر بعد الآن: طلبيتان تُرسلان في اللحظة نفسها من محلين مختلفين تأخذ كل منهما رقمًا خاصًا بها، والرقم المأخوذ من قبل يُتخطّى تلقائيًا.',
      '«طلبات الأقسام ← طلب صرف جديد»: المواد تظهر بطاقاتٍ بصورها مثل طلبية المحل، وما طلبته لهذا القسم من قبل أولًا (★). الكتابة في خانة المادة تضيّق البطاقات، والضغط على بطاقة يختارها.',
      'الشاشة المشتركة (POS): بطاقات المواد في طلب القسم والإنتاج وتسليم طلبيات المحلات تُظهر صورة المادة إن كانت لها صورة.'],
      admin: 'Repo.stale يعيد قراءة ورقة الإعدادات داخل القفل إن لم تتغير الخاصية؛ Orders.newId يتخطى رقمًا موجودًا.' },
    en: { news: ['Order numbers no longer repeat: two orders sent at the same moment from two shops each get their own number, and a number already taken is skipped.',
      'Department requests → new request: the items show as cards with their pictures, like the shop order, with what you asked for this department before first (★). Typing in the item box narrows the cards; a press picks one.',
      'Shared screen (POS): item tiles in the department request, production and shop-order handing show the item picture when it has one.'],
      admin: 'Repo.stale re-reads the Settings sheet under the lock when the property did not change; Orders.newId skips a taken number.' } },
  { v: '0.9.362', date: '2026-12-04',
    ar: { news: ['لوحة التحكم: قسم جديد «الطلب والتسليم اليومي (كل المحلات)» يُطوى ويُفتح. تختار يوم التسليم فترى مجموع كل صنف لكل المحلات: المطلوب والمعتمد والمصروف والمحمَّل والمستلَم، مع تمييز ما يقل بالأحمر وما يزيد بالأزرق. الضغط على الصنف يُظهر توزيعه على المحلات، ويمكن حفظه Excel.'],
      admin: 'صلاحية جديدة في شجرة الصلاحيات تحت «لوحة التحكم»: «الطلب والتسليم اليومي لكل المحلات»، أُعطيت للمدير ومسؤول التوزيع.' },
    en: { news: ['Dashboard: a new folding part “Day’s orders and deliveries (all shops)”. Choose the delivery day to see each item added up for all shops: requested, approved, issued, loaded and received, less in red and more in blue. Press an item to see its shops; it can be saved to Excel.'],
      admin: 'A new permission under “Dashboard”: “Day’s orders and deliveries of all shops”, given to the admin and distribution.' } },
  { v: '0.9.360', date: '2026-12-04',
    ar: { news: ['الطلبية المدموجة: يظهر عليها رقم كل طلبية دُمجت فيها واسم من أرسلها.'] },
    en: { news: ['A merged order shows the number of each order merged into it and who sent it.'] } },
  { v: '0.9.359', date: '2026-12-04',
    ar: { news: ['اعتماد الطلبيات: عند الضغط على «اعتماد الطلبية» وللمحل طلبية عادية أخرى لنفس اليوم تنتظر الاعتماد، يُقترح الدمج أولًا: «دمج مع طلبية أخرى» أو «اعتماد هذه وحدها».'] },
    en: { news: ['Order approval: pressing “Approve” when the shop has another normal order for the same day waiting, merging is proposed first: “Merge with another order” or “Approve this one alone”.'] } },
  { v: '0.9.358', date: '2026-12-04',
    ar: { news: ['اعتماد الطلبيات: إن أرسل محل أكثر من طلبية عادية ليوم التسليم نفسه، يظهر لمسؤول التوزيع زر «دمج مع طلبية أخرى» قبل الموافقة، فتصير طلبية واحدة بتجهيز واحد وفاتورة واحدة (الصنف نفسه تُجمع كميته). الطلبية الأخرى تبقى في السجل باسم «مدموجة».'] },
    en: { news: ['Order approval: when a shop sent more than one normal order for the same delivery day, distribution gets a “Merge with another order” button before approving; they become one order, prepared once, with one invoice (the same item adds up). The other stays on record as “merged”.'] } },
  { v: '0.9.357', date: '2026-12-03',
    ar: { news: ['الرحلات: تبويب جديد «رحلاتي (السائق)» يعرض رحلات أي سائق تختاره كما تظهر عنده، الجارية أو الكل، للمتابعة فقط.'],
      admin: 'شجرة الصلاحيات صارت مجموعتين: «الرحلات (التوزيع)» و«رحلاتي (السائق)»، وفي الثانية صلاحية جديدة «معاينة رحلات أي سائق» أُعطيت للمدير.' },
    en: { news: ['Trips: a new “My trips (driver)” tab shows any driver you choose, their trips as they see them, running or all, for following only.'],
      admin: 'The permissions tree now has two groups: “Trips (distribution)” and “My trips (driver)”, the second with a new permission “See any driver’s trips”, given to the admin.' } },
  { v: '0.9.356', date: '2026-12-03',
    ar: { news: ['شجرة الصلاحيات: صلاحية السائق صار اسمها «رحلاتي (السائق): تأكيد التحميل والتسليم» تحت «الرحلات / رحلاتي».'] },
    en: { news: ['Permissions tree: the driver’s permission is now named “My trips (driver): confirm loading and delivery” under “Trips / My trips”.'] } },
  { v: '0.9.355', date: '2026-12-03',
    ar: { news: ['الإعدادات العامة: «بداية يوم العمل» صار اسمه «نهاية يوم العمل» (الساعة التي ينتهي عندها يوم العمل بعد منتصف الليل). لا تغيير في العمل.'] },
    en: { news: ['General settings: “Start of the working day” is now “End of the working day” (the hour the working day ends after midnight). Nothing else changes.'] } },
  { v: '0.9.354', date: '2026-12-03',
    ar: { news: ['تاريخ تسليم الطلبية العادية: النوبة التي تُفتح بعد منتصف الليل وقبل الساعة 05:00 تُحسب من اليوم السابق، فتكون الطلبية لصباح اليوم نفسه. ساعة بداية اليوم إعداد يغيّره المدير (المستخدمون – الإعدادات العامة).'] },
    en: { news: ['Normal order delivery date: a shift opened after midnight and before 05:00 belongs to the day before, so the order is for that same morning. The hour the day starts is an admin setting (Users – General settings).'] } },
  { v: '0.9.353', date: '2026-12-03',
    ar: { news: ['فاتورة التحميل بالأسعار: إن كان فيها صنف بلا سعر لا تُطبع، وتظهر قائمة هذه الأصناف ليُضاف سعرها من «المواد والموردون – المواد». صنف المخزن صار له «سعر البيع للمحلات» يُستعمل إن لم يكن له شراء بعد.'] },
    en: { news: ['Loading invoice with prices: with an item without a price it is not printed; those items are listed so their price is set in Items & suppliers – Items. A store item has a “Sale price for shops”, used when it has no purchase yet.'] } },
  { v: '0.9.352', date: '2026-12-03',
    ar: { news: ['فاتورة التحميل (يطبعها م. التوزيع للسائق): عمودا UNIT PRICE وTOTAL AMOUNT والمجموع، لكن فقط للمحلات المفعّل فيها «فاتورة التحميل بالأسعار» (المواد والموردون – الجهات، المحل). السعر سعر فاتورة المحل: السعر النهائي للمنتجات، وآخر شراء لأصناف المخازن.'] },
    en: { news: ['Loading invoice (printed by distribution for the driver): UNIT PRICE, TOTAL AMOUNT and the total, only for the shops with “Loading invoice with prices” ticked (Items & suppliers – Parties, the shop). The price is the shop invoice’s: final price for products, last purchase for store items.'] } },
  { v: '0.9.351', date: '2026-12-03',
    ar: { news: ['جدول الطلبية: عمود «المحمَّل» (ما بقي بعد تعديل م. التوزيع على ما صرفته الأقسام). «المعتمد» يبقى ما اعتمده التوزيع قبل التجهيز. المعتمد والمصروف والمحمَّل: الأقل من المطلوب بالأحمر ▼ والأكبر بالأزرق ▲. والعمودان نفساهما في «عرض الطلبية» عند إنشاء رحلة.'] },
    en: { news: ['Order lines: a “Loaded” column (what is left after distribution’s change to what the departments issued). “Approved” stays what distribution approved before the preparing. Approved, issued and loaded: below the ordered quantity red ▼, above it blue ▲. The same columns in “View order” when making a trip.'] } },
  { v: '0.9.350', date: '2026-12-03',
    ar: { news: ['الرحلات – رحلة جديدة: زر «عرض الطلبية» بجانب كل طلبية جاهزة، يعرض أصنافها مصنّفة حسب الأقسام: المطلوب والمعتمد والمسلَّم، وما يختلف عن المطلوب مميَّز (أقل بالأحمر ▼، أكثر بالأزرق ▲).'] },
    en: { news: ['Trips – New trip: “View order” beside each ready order shows its items by department: ordered, approved and handed, a quantity other than the ordered one marked (less red ▼, more blue ▲).'] } },
  { v: '0.9.349', date: '2026-12-03',
    ar: { news: ['تعديل الطلبية (م. التوزيع): يمكن تخفيض الكمية تحت ما سُلّم. صنف المخازن (ومنها مخزن المنتجات النهائية) يعود زائده إلى مخزنه تلقائيًا كـ«لم تُرسل»، ومنتج القسم تُخفَّض كميته فقط. الكمية المخفّضة تُطرح من الحمولة والاستلام.'] },
    en: { news: ['Changing an order (distribution): a quantity may go below what was handed. A store item (the final products store too) sends the extra back to its store as “not sent”; a department’s product is just lowered. What was lowered is taken off the load and the receipt.'] } },
  { v: '0.9.347', date: '2026-12-03',
    ar: { news: ['فروعي – الطلبيات: في تفاصيل الطلبية، كمية المرسَل والمستلَم الأقل من المطلوب بالأحمر ▼، والأكبر منه بالأزرق ▲.'] },
    en: { news: ['My branches – Orders: in an order’s lines, a sent or received quantity below the ordered one is red ▼, above it blue ▲.'] } },
  { v: '0.9.346', date: '2026-12-03',
    ar: { news: ['فروعي: أسماء المحلات في قائمة تُطوى. في «الطلبيات» اضغط اسم المحل لترى أصناف الطلبية: المطلوب والمرسَل والمستلَم، والنقص مميَّز بالأحمر، مع اسم الكاشير الذي طلب والسائق الذي سلّم ووقت التسليم والاستلام.'] },
    en: { news: ['My branches: the shop names in a folding list. In “Orders” press the shop name to see the order’s items: ordered, sent and received, a shortage in red, with the cashier who ordered, the driver who delivered and the delivery and receipt times.'] } },
  { v: '0.9.344', date: '2026-12-03',
    ar: { news: ['الرحلات: حمولة السائق (لكل محل وللرحلة كلها) مصنّفة حسب الأقسام، ثم مواد المخازن، ثم الطلبات الخاصة، وعنوان لكل مجموعة.'] },
    en: { news: ['Trips: the driver’s load (per shop and for the whole trip) is grouped by department, then the material stores, then the special orders, with a heading for each.'] } },
  { v: '0.9.343', date: '2026-12-02',
    ar: { news: ['المواد والموردون: خيار «الأصناف بلا صورة فقط» يشمل كل الأصناف (المنتجات ومواد المخازن).'] },
    en: { news: ['Items & suppliers: “Only items without a picture” covers every item (products and store materials).'] } },
  { v: '0.9.342', date: '2026-12-02',
    ar: { news: ['المواد والموردون: علامة 📷 تظهر بجانب كل صنف له صورة، ومنها مواد المخازن (كانت تظهر للمنتجات فقط).'] },
    en: { news: ['Items & suppliers: 📷 shows beside every item that has a picture, store materials included (it showed only on products).'] } },
  { v: '0.9.341', date: '2026-12-02',
    ar: { news: ['التقارير على الهاتف: نوع التقرير وخياراته والمعاينة في عمود واحد بعرض الشاشة، والتقرير العريض يظهر بطاقةً لكل سطر (اسم الصنف عنوانها) فلا يحتاج سحبًا جانبيًا. أسماء التحليل البياني تظهر كاملة.'] },
    en: { news: ['Reports on a phone: the report type, its options and the preview in one full-width column; a wide report shows one card per row (the item as its title), with no sideways move. The analysis names show whole.'] } },
  { v: '0.9.340', date: '2026-12-02',
    ar: { news: ['م. التوزيع يعدّل الطلبية المعتمدة قبل وضعها في رحلة (زر «تعديل»): يغيّر الكميات ويضيف أصنافًا (منتج أو مادة أولية) تذهب إلى مخزنها أو قسمها وعليها «أضافه التوزيع». الكمية لا تقل عمّا سُلّم، ويُبلَّغ الكاشير.'] },
    en: { news: ['Distribution changes an approved order before its trip (“Change”): quantities, and items added (a product or a material) that go to their store or department, marked “Added by distribution”. A quantity may not go below what was handed; the cashier is told.'] } },
  { v: '0.9.339', date: '2026-12-02',
    ar: { news: ['الرحلات: إذا كانت هناك طلبيات جاهزة تنتظر رحلة، تفتح الشاشة على «رحلة جديدة» مباشرة.'] },
    en: { news: ['Trips: when ready orders wait for a trip, the screen opens on “New trip”.'] } },
  { v: '0.9.338', date: '2026-12-02',
    ar: { news: ['النجمة في «المواد والموردين» تتغير فور الضغط عليها، والنجمة في بطاقات «طلبيتي» صارت أسفل البطاقة فلا تغطي الاسم.'] },
    en: { news: ['The star in “Items & suppliers” changes at once when pressed, and the star on “My order” cards sits at the bottom so it no longer covers the name.'] } },
  { v: '0.9.337', date: '2026-12-02',
    ar: { news: ['«المواد والموردين»: نجمة ☆ بجانب اسم كل صنف، تُفعَّل لجعله من الأكثر طلبًا. الصنف المميَّز بالنجمة يظهر أولًا في «طلبيتي» بنجمة ذهبية.'] },
    en: { news: ['“Items & suppliers”: a ☆ star beside each item’s name marks it as most ordered; a starred item shows first on “My order” with a gold star.'] } },
  { v: '0.9.336', date: '2026-12-02',
    ar: { news: ['الطلبية العادية للتسليم في اليوم التالي ليوم بدء نوبة الكاشير، لا ليوم الإرسال: محل يرسل بعد منتصف الليل تبقى طلبيته لنفس اليوم.'] },
    en: { news: ['A normal order is delivered the day after the cashier’s shift began, not the day after it was sent: a shop sending after midnight keeps the same day.'] } },
  { v: '0.9.335', date: '2026-12-02',
    ar: { news: ['جدول الطلبية يناسب الهاتف: الأعمدة الفارغة لا تظهر، والجدول يتسع للشاشة دون تمرير جانبي.'] },
    en: { news: ['An order’s table fits a phone: empty columns are not shown, and the table fits the screen without sideways scrolling.'] } },
  { v: '0.9.334', date: '2026-12-02',
    ar: { news: ['الطلبيات: اسم الكاشير الذي كتب الطلبية يظهر بجانب اسم المحل ورقمها.'] },
    en: { news: ['Orders: the name of the cashier who wrote the order shows next to the shop and its number.'] } },
  { v: '0.9.333', date: '2026-12-01',
    ar: { news: ['فحص السيارة: الخانات الإجبارية (العداد، الوقود، حرارة الصندوق) مميزة بعلامة خفيفة، والحفظ لا يغلق النافذة حتى تُملأ، مع سبب الرفض فوقها.', 'العداد لا يقل عن آخر قراءة سُجلت لنفس السيارة.', 'السائق: شريط خفيف «لم تفحص السيارة اليوم بعد» في كل الشاشات حتى يحفظ الفحص.'] },
    en: { news: ['Vehicle check: the required fields (odometer, fuel, box temperature) are lightly marked, and saving keeps the window open until they are filled, with the reason shown.', 'The odometer may not be below the last reading of the same vehicle.', 'Driver: a thin “car not checked today” bar on every screen until the check is saved.'] } },
  { v: '0.9.332', date: '2026-12-01',
    ar: { news: ['شاشة «سيارتي» للسائق أبسط: سطر هادئ للدوام والسيارة، وثلاث بطاقات (الفحص يقول إن كان تم اليوم، الوقود، العطل)، وآخر ثلاثة سجلات فقط والباقي عند الطلب.'] },
    en: { news: ['The driver’s “My car” is simpler: one quiet line for the shift and the car, three tiles (the check says whether it was done today, fuel, a fault) and only the last three records, the rest on demand.'] } },
  { v: '0.9.331', date: '2026-12-01',
    ar: { news: ['نسخة التطوير: شاشة الدخول تعرض كل المستخدمين مع تصفية بالدور وبحث، والضغط على مستخدم يدخل به.'] },
    en: { news: ['Development copy: the sign-in screen lists every user with a role filter and a search; a press signs in as that user.'] } },
  { v: '0.9.330', date: '2026-12-01',
    ar: { news: ['السائق: «بدء الدوام» و«إنهاء الدوام» في الشريط العلوي على كل الشاشات (البدء يسأل عن السيارة).', 'دوام السائق يُعدّ منتهيًا تلقائيًا بعد 20 ساعة إذا لم ينهه (كان 16).'] },
    en: { news: ['Driver: “Start the shift” and “End the shift” in the top bar on every screen (the start asks for the car).', 'A driver’s shift is taken as ended after 20 hours if they do not end it (was 16).'] } },
  { v: '0.9.329', date: '2026-12-01',
    ar: { news: ['«المواد والموردين»: عمود «وحدة المخزن» في قائمة الأصناف (مثل BOX = 12 PC)، و«—» للصنف الذي ليس له وحدة مخزن.'] },
    en: { news: ['“Items & suppliers”: a “Store unit” column in the item list (such as BOX = 12 PC), and “—” for an item without one.'] } },
  { v: '0.9.328', date: '2026-12-01',
    ar: { news: ['تجهيز الطلبيات والمرتجعات بوحدة المخزن التي حددها م. المخزن للصنف (مثل BOX): المطلوب والمسلَّم والمحجوز والناقص وكمية التسليم.'] },
    en: { news: ['Order preparation and returns in the store unit the storekeeper set for the item (such as BOX): requested, handed, reserved, missing and the quantity to hand.'] } },
  { v: '0.9.327', date: '2026-12-01',
    ar: { news: ['التوزيع: اعتماد الطلبيات وقائمة التحميل وفاتورة التوزيع وحمولة الرحلة بوحدة المخزن التي حددها م. المخزن للصنف (مثل BOX).'] },
    en: { news: ['Distribution: approving orders, the loading list, the distribution invoice and the trip load in the store unit the storekeeper set for the item (such as BOX).'] } },
  { v: '0.9.326', date: '2026-12-01',
    ar: { news: ['«طلبيتي»: الكمية تُكتب وتُقرأ بوحدة المخزن التي حددها م. المخزن للصنف (مثل BOX)، في البطاقات والطلبية والاستلام.'] },
    en: { news: ['“My order”: quantities are typed and shown in the store unit the storekeeper set for the item (such as BOX), on the cards, the order and the receipt.'] } },
  { v: '0.9.325', date: '2026-12-01',
    ar: { news: ['دليل الأصناف: خانة البحث والتصفية تبقى ظاهرة في الأعلى عند التمرير.'] },
    en: { news: ['Item guide: the search and the filter stay at the top when scrolling.'] } },
  { v: '0.9.324', date: '2026-12-01',
    ar: { news: ['دليل الأصناف: شاشة جديدة لكل المستخدمين، فيها كل صنف بصورته واسميه الإنجليزي والعربي ووحدته، مع بحث بأي من الاسمين وتصفية حسب المخزن أو القسم.', '«طلبيتي»: ضغطة مطوّلة على بطاقة صنف تُظهر اسمه باللغة الأخرى.'] },
    en: { news: ['Item guide: a new screen for everyone, with each item’s picture, English and Arabic names and unit, a search by either name and a filter by store or department.', '“My order”: a long press on an item card shows its name in the other language.'] } },
  { v: '0.9.323', date: '2026-12-01', ar: { news: [
    'نافذة المادة: «الوحدة الكبرى» تقبل الآن واحدًا أو جزءًا من الواحد، مثل 1 كيس = 0.5 كغ.',
  ] }, en: { news: [
    'The item window: the larger unit now accepts one or a part of one too (1 BAG = 0.5 KG).',
  ] } },
  { v: '0.9.322', date: '2026-12-01', ar: { news: [
    'طلبيتي: الضغط على بطاقة صنف يُظهر فيها خانة الكمية مع － و＋ وزر ✓ للإضافة، وحُذف الشريط السفلي القديم.',
    'الرحلات: زر «فاتورة التوزيع» يطبع لكل محل في الرحلة صفحة بنموذج الشركة: الرمز والاسم بالإنجليزية والعربية والوحدة والكمية، مقسمة إلى المستودع ثم كل قسم، مع توقيع مسؤول التوزيع والسائق والمستلم.',
  ] }, en: { news: [
    'My order: pressing an item’s card shows its quantity box in the card, with − and + and ✓ to add it; the old bottom bar is gone.',
    'Trips: Distribution invoice prints a page per shop of the trip in the company’s form: code, English and Arabic names, unit and quantity, the store first then each department, signed by distribution, the driver and the receiver.',
  ] } },
  { v: '0.9.321', date: '2026-12-01', ar: { news: [
    'زر «إنهاء النوبة» يظهر للكاشير في الشريط العلوي على كل الشاشات ما دامت نوبته مفتوحة.',
    'طلبيتي: صورة الصنف في أعلى بطاقته واسمه تحتها بخط دقيق.',
    'قائمة التحميل مقسمة حسب القسم أو المخزن في «حسب الصنف» و«حسب المحل» وفي الطباعة.',
    'قائمة التحميل في القائمة الجانبية ضمن مجموعة الطلبيات، بجوار «الرحلات».',
  ] }, en: { news: [
    'End the shift shows in the top bar on every screen for a cashier whose shift is open.',
    'My order: the item’s picture at the top of its card, its name under it in fine type.',
    'The loading list is split by department or store in By item and By shop, and when printed.',
    'The loading list is in the side menu in the orders group, next to Trips.',
  ] } },
  { v: '0.9.319', date: '2026-12-01', ar: { news: [
    'دور جديد «مساعد توزيع» وشاشة «قائمة التحميل»: الطلبيات المعتمدة ليوم التوزيع حسب الصنف (المجموع وتوزيعه على المحلات) وحسب المحل، مع ملاحظات على أي صنف أو محل يرد عليها مسؤول التوزيع، وعلامة «حُمّل» لكل محل، وطباعة القائمتين.',
  ] }, en: { news: [
    'A new role, Distribution helper, and the Loading list screen: the approved orders of the delivery day by item (the total and its share per shop) and by shop, with notes on any item or shop answered by the distribution manager, a Loaded mark per shop, and both lists printable.',
  ] } },
  { v: '0.9.318', date: '2026-12-01', ar: { news: [
    'خُفّف الأخضر الذي يملأ بطاقة الإدخال في «مواد جافة»، وبقيت بقية الألوان كما كانت.',
    'الحسابات ← مقبوضات النوبات: في أعلاها «المحلات الآن»، وفيها كل محل والكاشير المناوب فيه ومنذ متى، أو «لا نوبة».',
  ] }, en: { news: [
    'The green filling the entry card on Dry goods is lighter; the other colours stay as they were.',
    'Accounts, Shift takings: The shops now at the top, each shop with the cashier on shift there and since when, or No shift.',
  ] } },
  { v: '0.9.314', date: '2026-11-30', ar: { news: [
    'نافذة المادة (المواد والموردون) فيها الآن «صورة الصنف»: تُعرض الصورة، ويمكن إضافتها أو تغييرها أو حذفها مباشرة. هي الصورة التي تظهر خلف بطاقة الصنف في الطلبية وفي صفحة الطلب أونلاين.',
    'في قائمة المواد يحمل كل منتج نهائي 📷 إن كانت له صورة أو «بلا صورة» إن لم تكن، وخيار جديد يعرض المنتجات بلا صورة فقط. وأُزيلت خانة «رابط الصورة» القديمة التي لم يعد لها استعمال.',
  ] }, en: { news: [
    'The item window (Items and suppliers) now has Item picture: the picture is shown and can be added, changed or removed at once. It is the picture behind the item’s card in the order and on the online order page.',
    'In the items list each final product carries 📷 when it has a picture or No picture when not, with a new option to show only those without one. The old Picture link field, no longer used, is gone.',
  ] } },
  { v: '0.9.312', date: '2026-11-30', ar: { news: [
    'طلبية الكاشير: عنوانا «المخزن» و«القسم» في سطر واحد، واسم القسم يظهر بلغة الشاشة فقط (مثل «البقلاوة عربي» بدل «Section (البقلاوة عربي) Arabic Baklava»).',
    '«طلبية عادية / خاصة» زر واحد يتبدل اسمه عند الضغط، وهو مع «المخزن» و«القسم» في سطر واحد بخط أدق.',
    'عند اختيار مخزن أو قسم يظهر اسم الاختيار مكان كلمة «المخزن» أو «القسم»، ويزول تحديد الأول عند فتح الثاني.',
  ] }, en: { news: [
    'The cashier’s order: the Store and Department headings take one line each, and a department shows its name in the screen’s language only (Arabic Baklava rather than Section (…) Arabic Baklava).',
    'Normal / Special order is one button whose label switches when pressed, on one line with Store and Department in a finer type.',
    'A chosen store or department shows its name in place of the word Store or Department, and the first loses its mark when the second is opened.',
  ] } },
  { v: '0.9.309', date: '2026-11-30', ar: { news: [
    'شاشة «طلبيتي» على الهاتف تركّز على الطلب: شريط واحد في الأعلى فيه «الرئيسية» واسم المحل و«إنهاء النوبة» بدل الشريطين العلوي والسفلي، وحُذفت ملاحظة الطلب العادي، وأزرار الأسفل تتسع لعرض الشاشة.',
    'زر «إرسال الطلبية» صار بجوار «حفظ كمسودة»، وبقي «إضافة إلى الإذن» وحده في الشريط السفلي.',
    'تبويبات الطلبية في سطر واحد قصير، و«عادية / خاصة» مفتاح صغير، فتظهر المواد مباشرة تحت الشريط.',
  ] }, en: { news: [
    'My order on a phone is about the order: one bar on top with Home, the shop and End the shift in place of the top and bottom bars; the normal order’s note is gone, and the buttons at the bottom fit the screen.',
    'Send the order now sits beside Save as draft; Add to the order is alone in the bar at the bottom.',
    'The order’s tabs are on one short line and Normal / Special is a small switch, so the items start right under the bar.',
  ] } },
  { v: '0.9.306', date: '2026-11-30', ar: { news: [
    'طلب المواد: لم تعد عبارة «غير متوفر» تظهر على المواد عند الطلب، وتبقى «متوفر» حين يكون للمادة رصيد.',
  ] }, en: { news: [
    'Ordering items: Not available no longer shows on items while ordering; Available still shows when an item has stock.',
  ] } },
  { v: '0.9.305', date: '2026-11-30', ar: { news: [
    'طلبية الكاشير: البطاقة المختارة صار إطارها أزرق ليتميز عن الإطار البرتقالي للأصناف المضافة إلى الإذن.',
  ] }, en: { news: [
    'The cashier’s order: the chosen card’s frame is now blue, to stand apart from the orange frame of items already in the order.',
  ] } },
  { v: '0.9.304', date: '2026-11-30', ar: { news: [
    'طلبية الكاشير: صورة الصنف تظهر خلف بطاقته، والبطاقة المختارة بإطار أحمر، والأصناف المضافة إلى الإذن بإطار برتقالي عريض.',
  ] }, en: { news: [
    'The cashier’s order: each item’s picture shows behind its card; the chosen card has a red frame, and items already in the order a wide orange one.',
  ] } },
  { v: '0.9.300', date: '2026-11-28', ar: { news: [
    'أُزيل القرص الدوار والساعة من الشاشة الرئيسية، وصار الشعار بحجم عادي في زاوية الشريط العلوي.',
    'على الهاتف لم تعد الصفحة تتحرك يمينًا ويسارًا: الجداول العريضة تُمرَّر داخل إطارها.',
    'دور جديد «مساعد»: يأخذه العامل الذي يفتح حسابه بنفسه كمساعد، ويطلب من المخزن لقسمه.',
    'طلبية الكاشير: «المخزن» و«القسم» عنوانان يفتح كل منهما قائمته ويطوي الأخرى، والمواد بطاقات كنقطة البيع والأكثر طلبًا أولًا، وزرّا «إضافة إلى الإذن» و«إرسال الطلبية» ثابتان في أسفل الشاشة.',
  ] }, en: { news: [
    'The turning disc and the clock left the home screen; the logo sits, ordinary size, at the corner of the top bar.',
    'On a phone the page no longer moves sideways: wide tables scroll inside their own box.',
    'A new role, Assistant: a worker who opens their own account as a helper gets it, and asks the store for their department.',
    'The cashier’s order: Store and Department are headings that each open their list and fold the other, the items are cards like a point of sale with the most ordered first, and Add to the order and Send the order stay at the bottom of the screen.',
  ] } },
  { v: '0.9.299', date: '2026-11-24', ar: { news: [
    'زر «↗ فتح MyFiles» يظهر الآن لكل من في حسابه بريد MyFiles، لا للمدير وHR وحدهما. وزر MORO في MyFiles يظهر كذلك لمن له حساب في MORO فقط.',
  ] }, en: { news: [
    'The Open MyFiles button now shows for everyone with a MyFiles email on their account, not only the admin and HR. Likewise, the MORO button in MyFiles shows only for people with a MORO account.',
  ] } },
  { v: '0.9.298', date: '2026-11-24', ar: { news: [
    'في شاشة المستخدمين حقل جديد «بريد حساب MyFiles». عند فتح MORO من زر MyFiles يدخل صاحب البريد إلى حسابه في MORO مباشرة، دون اسم مستخدم أو رمز.',
  ] }, en: { news: [
    'The users screen has a new field, MyFiles account email. When MORO is opened from the MyFiles button, the owner of that email goes straight into their MORO account, without a username or PIN.',
  ] } },
  { v: '0.9.297', date: '2026-11-23', ar: { news: [
    'شاشة «الصيانة» الجديدة: الكاشير ومدير المحل ومدير الإنتاج ومسؤول القسم وأمين المخزن يبلّغون عن عطل في مكانهم، مع العتاد ونوع العطل والوصف وصورتين.',
    'الصيانة تستلم البلاغ بدرجة استعجاله، وترد بحل مقترح أو بموعد تدخل، ثم تسجّل النتيجة: كليًا أو جزئيًا أو لم يُصلح. والمُبلِّغ يؤكد الإصلاح أو يقول «ما زال العطل».',
    'الصيانة تطلب المال من المحاسب، فيوافق ويصرف أو يرفض، وتسجّل كل نفقة بصورة فاتورتها. وتقارير للإدارة: الأماكن والعتاد والأعطال الأكثر تكرارًا، والعتاد الأكثر كلفة، وأزمنة الاستجابة، والمتأخر.',
  ] }, en: { news: [
    'New Maintenance screen: the cashier, shop manager, production manager, department head and storekeeper report a fault in their place, with the equipment, the kind of fault, a description and two photos.',
    'Maintenance receives the report with its urgency, answers with a fix to try or a visit date, then records the result: fully, partly or not fixed. The reporter confirms the fix or says it is still broken.',
    'Maintenance asks the accountant for money (approved and paid, or refused) and records every expense with its invoice photo. Figures for the management: most frequent places, equipment and faults, most costly equipment, response times and late reports.',
  ] } },
  {
    v: '0.9.296', date: '2026-11-23',
    ar: {"news": ["زر «↗ فتح MyFiles» في القائمة وفي «المزيد» للمدير والموارد البشرية، يفتح تطبيق MyFiles في نافذة جديدة. عنوانه يُكتب في «المستخدمون ← الإعدادات العامة ← رابط MyFiles»."]},
    en: {"news": ["An Open MyFiles button in the menu and in More, for the admin and HR, opens the MyFiles app in a new window. Its address is set in Users, General settings, MyFiles link."]}
  },
  {
    v: '0.9.295', date: '2026-11-23',
    ar: {"news": ["«الموارد البشرية»: تبويبات الموظف (ملفي، طلب جديد، طلباتي، مخالفاتي) صارت تحت تبويب واحد «خدماتي» في إطار خاص، وبجانبه تبويبات العمل: «الطلبات» و«المخالفات» و«الموظفون». و«الموظفون» صار له صلاحية مستقلة في شجرة الصلاحيات «قائمة الموظفين وربطها بالحسابات»، ويحتفظ بها من كان يرد على الطلبات."]},
    en: {"news": ["Human resources: the employee's tabs (My file, New request, My requests, My penalties) are under one tab, My services, in their own frame, next to the work tabs Requests, Penalties and Employees. Employees has its own tick now (The employees list and its links to the accounts); whoever answered the requests keeps it."]}
  },
  {
    v: '0.9.294', date: '2026-11-23',
    ar: {"news": ["دور جديد «الموارد البشرية»: يرد على طلبات الموظفين (الإجازة، الوثائق، السلفة)، ويسجّل المخالفات ويصدرها ويفصل في الاعتراضات، ويرفع قائمة الموظفين ويربطها بالحسابات. لا يرى المخزون ولا المستخدمين."]},
    en: {"news": ["A new role, Human resources: answers the employees' requests (leave, documents, advances), records and issues penalties and rules on objections, uploads the employees list and links it to the accounts. No stock, no users."]}
  },
  {
    v: '0.9.293', date: '2026-11-22',
    ar: {"news": ["«الموظفون»: الحساب المربوط يظهر في عمود «حسابه في MORO» لكل الحسابات، ومنها حساب المطوّر."]},
    en: {"news": ["Employees: the linked account shows in the MORO account column for every account, the developer's included."]}
  },
  {
    v: '0.9.292', date: '2026-11-22',
    ar: {"news": ["«الموظفون»: قائمة اختيار الحساب تشمل كل الحسابات النشطة، ومنها حساب الموارد البشرية نفسه، مع اسم المستخدم والقسم. والحسابات المربوطة من قبل تظهر في الآخر بعلامة «مربوط»."]},
    en: {"news": ["Employees: the account list has every active account, HR's own included, with the username and department; accounts already linked come last, marked linked."]}
  },
  {
    v: '0.9.291', date: '2026-11-22',
    ar: {"news": ["«الموارد البشرية ← ملفي»: يرى كل موظف بياناته هو فقط: الرمز والوظيفة والشركة وتاريخ الالتحاق وسنوات الخدمة، ووثائقه (البطاقة، الجواز، البطاقة الصحية) مع الأيام المتبقية لانتهاء كل منها بلون. يعمل حتى والشاشة «قيد البناء».", "تبويب «الموظفون» للموارد البشرية: رفع قائمة الموظفين (ملف Excel المصدَّر من MyFiles). العامل يُربط بحسابه تلقائيًا برقم بطاقته، والباقون يُربطون من الجدول. من لم يعد في الملف يُعلَّم غير نشط ولا يُحذف."]},
    en: {"news": ["Human resources, My file: each employee sees their own data only: code, job, company, joining date and years of service, and their documents (ID card, passport, health card) with the days left on each, in colour. It works even while the screen is being built.", "An Employees tab for HR: upload the employees list (the Excel exported from MyFiles). A worker is linked to their account by their QID; the others are linked in the table. Who is no longer in the file is marked inactive, not deleted."]}
  },
  {
    v: '0.9.290', date: '2026-11-22',
    ar: {"news": ["MORO صار يرمز إلى «Management of Operations, Resources & Orders»: إدارة العمليات والموارد والطلبيات، ليصف كل ما يضمه التطبيق اليوم. الاسم والأيقونة والرابط كما هي."]},
    en: {"news": ["MORO now stands for Management of Operations, Resources & Orders, to describe all the app holds today. The name, icon and link stay the same."]}
  },
  {
    v: '0.9.289', date: '2026-11-22',
    ar: {"news": ["شاشة «الموارد البشرية» تعمل دائمًا في نسخة التطوير للتجربة، وتبقى «قيد البناء» في الإنتاج حتى يشغّلها المدير."]},
    en: {"news": ["The Human resources screen always works in the development copy, for testing; in production it stays \"being built\" until the admin switches it on."]}
  },
  {
    v: '0.9.288', date: '2026-11-22',
    ar: {"news": ["شاشة «الموارد البشرية» تظهر للجميع «قيد البناء»: يمكن الاطلاع عليها، وكل زر يعرض رسالة ولا يُرسل شيئًا، حتى يشغّلها المدير من «المستخدمون ← الإعدادات العامة ← شاشة الموارد البشرية» عند جاهزية الربط مع MyFiles."]},
    en: {"news": ["The Human resources screen shows to everyone as \"being built\": it can be looked at, every button shows a message and sends nothing, until the admin switches it on in Users, General settings, Human resources screen (when the link with MyFiles is ready)."]}
  },
  {
    v: '0.9.287', date: '2026-11-22',
    ar: {"news": ["أنواع المخالفات بلغتين: كل نوع «بالعربية | بالإنجليزية»، ويرى كل مستخدم النوع بلغة تطبيقه. وفي «الطلبات ← تم الرد» عند الموارد البشرية: الطلبات مطوية ومجمّعة حسب نوعها مع عددها."]},
    en: {"news": ["Kinds of penalty in two languages: each kind \"Arabic | English\", each user sees it in their app's language. In HR's Requests, Answered: folded and grouped by type, with their number."]}
  },
  {
    v: '0.9.286', date: '2026-11-22',
    ar: {"news": ["«الموارد البشرية»: فتح «مخالفاتي» يُعدّ اطلاعًا (لا زر «اطّلعت»)، وزر الاعتراض يختفي بعد 24 ساعة. أرقام على التبويبات بما ينتظرك فيها. شريط أحمر أعلى التطبيق عند صدور مخالفة، وأخضر عند قبول طلب، يبقى حتى تفتح التبويب. وتمييز خفيف لشاشة «الموارد البشرية» في القائمة.", "المخالفات: لكل مخالفة نوع تختاره الموارد البشرية من قائمة تعدّلها (⚙ أنواع المخالفات)، وصورة إن وُجدت. المخالفات المغلقة في «الأرشيف» مع بحث بالاسم والتاريخ والحالة والنوع."]},
    en: {"news": ["Human resources: opening My penalties counts as seen (no Seen button); the objection button goes after 24 hours. Numbers on the tabs for what waits there. A red banner at the top when a penalty is issued, a green one when a request is approved, until the tab is opened. A light mark for the screen in the menu.", "Penalties: each has a kind HR picks from a list they edit (Kinds of penalty), and a photo when there is one. Closed penalties are in the Archive, searched by name, date, state and kind."]}
  },
  {
    v: '0.9.285', date: '2026-11-22',
    ar: {"news": ["«الموارد البشرية»: المخالفات المالية. تسجّل الموارد البشرية المخالفة مباشرة (الموظف، التاريخ، المبلغ، ما حدث)، أو يقترحها مدير القسم أو مسؤول سلامة الغذاء أو مسؤول الإنتاج فتصدرها الموارد البشرية أو لا تعتمدها.", "الموظف يُبلَّغ ويرى مخالفته في «مخالفاتي»، فيضغط «اطّلعت» أو يعترض مع السبب خلال 24 ساعة. الموارد البشرية ترفض الاعتراض أو تلغي المخالفة مع ملاحظة. لا يُحذف شيء، ويُخصم المبلغ مع الراتب لدى الموارد البشرية."]},
    en: {"news": ["Human resources: financial penalties. HR records one directly (employee, date, amount, what happened), or a department head, the food safety officer or the production manager proposes it and HR issues it or not.", "The employee is told and sees it in My penalties: Seen, or an objection with its reason within 24 hours; HR refuses the objection or cancels the penalty, with a note. Nothing is deleted; HR takes the amount from the salary."]}
  },
  {
    v: '0.9.284', date: '2026-11-22',
    ar: {"news": ["شاشة «طلبات الموظفين» صار اسمها «الموارد البشرية» (في قسم «شؤون الموظفين»). و«طلباتي» مرتبة: التي في الانتظار أولًا، ثم الموافق عليها والجاهزة، ثم المرفوضة والملغاة."]},
    en: {"news": ["The Employee requests screen is now called Human resources (in Staff affairs). My requests are in order: waiting first, then approved / ready, then refused and cancelled."]}
  },
  {
    v: '0.9.283', date: '2026-11-22',
    ar: {"news": ["«طلبات الموظفين»: نوع جديد «💵 سلفة» بالمبلغ والسبب (الحد الأعلى راتب شهر واحد، وتتم باقي الإجراءات لدى الموارد البشرية). مدير القسم يُبلَّغ أيضًا برد الموارد البشرية على طلبات قسمه ويراه في «طلبات قسمي». وحُذف خيار «نسخة من وثيقة»."]},
    en: {"news": ["Employee requests: a new kind Advance, with the amount and the reason (at most one month's salary; HR handles the rest). The department head is told of HR's answer too and sees it in My department. The copy of a document option is removed."]}
  },
  {
    v: '0.9.282', date: '2026-11-22',
    ar: {"news": ["«طلبات الموظفين»: مدير القسم يرى طلبات قسمه للاطلاع فقط دون زر «اطّلعت». و«وثيقة أو طلب إداري» صار فيه أيضًا: شهادة خبرة، طلب استقالة، طلب نقل كفالة، طلب إعارة، طلب ترقية. الشهادات والنسخ تُجهَّز («جاهزة للاستلام»)، والطلبات الإدارية يُوافَق عليها أو تُرفض."]},
    en: {"news": ["Employee requests: the department head sees their department's requests for information only, with no Seen button. Document or other request now also has: experience certificate, resignation, sponsorship transfer, secondment, promotion. Certificates and copies are made ready; the other requests are approved or refused."]}
  },
  {
    v: '0.9.281', date: '2026-11-22',
    ar: {"news": ["شاشة جديدة «طلبات الموظفين» لكل مستخدم: «طلب جديد» لطلب إجازة (سنوية، اضطرارية، مرضية، بدون راتب: من/إلى، وعدد الأيام يُحسب) أو وثيقة/شهادة (شهادة عمل، شهادة راتب، تعريف، نسخة من وثيقة، أخرى)، و«طلباتي» لمتابعة الحالة وإلغاء طلب لم يُرَد عليه.", "مدير القسم يُبلَّغ ويرى طلبات موظفي قسمه في «طلبات قسمي» للاطلاع فقط («اطّلعت»). والموارد البشرية (صلاحية «الرد على الطلبات») توافق أو ترفض الإجازة، وتجهّز الوثيقة أو ترفضها، مع ملاحظة، ويُبلَّغ الموظف بالرد."]},
    en: {"news": ["A new screen Employee requests for every user: New request for a leave (annual, emergency, sick, unpaid: from/to, the days counted) or a document/certificate (work, salary, to whom it may concern, copy of a document, other); My requests to follow them and cancel one not answered yet.", "The head of the department is told and sees their department's requests (My department, for information: Seen). HR (Answer the requests) approves or refuses a leave, prepares or refuses a document, with a note; the employee is told."]}
  },
  {
    v: '0.9.280', date: '2026-11-21',
    ar: {"news": ["«طلبات الأقسام ← طلب صرف جديد»: القسم يُعرف تلقائيًا من المستخدم. من له قسم واحد يظهر قسمه ثابتًا ولا يستطيع تغييره، ومن له عدة أقسام يختار من أقسامه فقط، ويرفض الخادم الطلب لغيرها. المدير يطلب لأي قسم."]},
    en: {"news": ["Department requests, new request: the department comes from the user. With one department it is shown fixed and cannot be changed; with several, only theirs are listed, and the server refuses others. The admin asks for any department."]}
  },
  {
    v: '0.9.279', date: '2026-11-20',
    ar: {"news": ["«الإنتاج»: زر جديد «🧮 حاسبة الوصفة» يظهر بعد اختيار منتج له وصفة. تغيّر أي رقم، كمية المنتج أو أي مكوّن، فتتغير الأرقام الأخرى بالنسبة نفسها. وإن أزلت علامة «تغيير المقادير مع بعضها» تغيّر نسبة مكوّن واحد فقط. يمكنك إضافة مادة أو مادة عامة، وتعطيل مكوّن. «استخدم في هذا الإنتاج» يضع الكمية. «حفظ في الوصفة» يغيّر الوصفة، ويظهر لمن يملك صلاحية تعديل الوصفات فقط، ويُسجَّل قبل التغيير وبعده.", "الوصفات: المكوّن المعطّل يبقى محفوظًا في الوصفة، ويظهر في «المواد ← الوصفات» بعلامة «معطّلة» مع زر «تفعيل»، لكنه لا يُحسب في التكلفة ولا يُخصم في الإنتاج."]},
    en: {"news": ["Production: a new button Recipe calculator, once a product with a recipe is picked. Change any number (the product or an ingredient) and the others follow at the same ratio; untick Change the amounts together to change one ingredient's share. Add an item or a generic material, turn an ingredient off. Use for this production puts the quantity; Save to the recipe changes the recipe (only for who edits recipes), with before and after kept in the audit.", "Recipes: an ingredient turned off stays in the recipe (shown Off in Materials, Recipes, with Turn on) but is not counted in the cost nor taken when producing."]}
  },
  {
    v: '0.9.278', date: '2026-11-20',
    ar: {"news": ["«المواد والموردون»: قائمة جديدة بجانب البحث «كل المواد العامة». تختار مادة عامة، مثل «بهارات الكرمة»، فتظهر المواد المصنفة تحتها فقط، وبجانب كل مادة عامة عدد موادها. والخيار «بلا مادة عامة» يعرض المواد الخام التي لم تُصنَّف بعد."]},
    en: {"news": ["Materials and suppliers: a new list next to the search, All generic materials. Pick one (like Karma spices) to see only the materials classed under it, with their number next to each; No generic material shows the raw materials not classed yet."]}
  },
  {
    v: '0.9.277', date: '2026-11-20',
    ar: {"news": ["الهاتف: لم تعد الصفحات تتحرك يمينًا ويسارًا. الشريط العلوي صار بعرض الشاشة: الإصدار واللغة وتسجيل الخروج في «المزيد»، وحالة الاتصال تظهر بنقطتها وزر التحديث. الجداول العريضة تُسحب داخل إطارها فقط، والصفحة ثابتة."]},
    en: {"news": ["Phone: the pages no longer move sideways. The top bar fits the screen: the version, the language and sign out are in More, and the connection shows its dot and refresh button. Wide tables scroll inside their frame only; the page stays still."]}
  },
  {
    v: '0.9.276', date: '2026-11-20',
    ar: {"news": ["تقرير جديد «حركة مادة (كرت الصنف)». تختار مادة، فيعرض كل حركاتها منذ أول إدخال، أو من تاريخ تختاره، إلى اليوم. في كل سطر: التاريخ، والنوع، والجهة، والداخل، والخارج، والرصيد بعد الحركة، والمستند، ومن أدخله. وفي أسفله الرصيد الحالي. يحصل عليه تلقائيًا كل من يرى «تغيرات المخزون»."]},
    en: {"news": ["A new report: Item card. Pick an item to see every movement since its first entry (or from a date you choose) to today: date, type, party, in, out, the balance after it, the document and who entered it, with the current balance under it. Whoever sees Stock changes gets it too."]}
  },
  {
    v: '0.9.275', date: '2026-11-20',
    ar: {"news": ["التقارير: لم تعد كلمة «null» تظهر تحت التقرير الذي ليس له سطر ملاحظات. وأُصلح الخطأ نفسه في سجل أسعار المادة في «أوامر الشراء»."]},
    en: {"news": ["Reports: the word «null» no longer shows under a report with no notes line. The same slip was fixed in an item's price history in Purchase orders."]}
  },
  {
    v: '0.9.274', date: '2026-11-19',
    ar: {"news": ["«المواد والموردون»: زر جديد «رفع مواد خام (Excel)». يرفع ملفًا فيه أعمدة: الاسم، والوحدة، والمخزن، والمادة العامة، وما تحتويه الوحدة منها. يعرض النظام المواد أولًا، الجديد منها والموجود من قبل وما فيه خطأ، ثم يحفظ الجديد فقط، وينشئ المادة العامة إن لم تكن موجودة."]},
    en: {"news": ["Materials and suppliers: a new button Upload raw materials (Excel). The sheet has the name, unit, store, generic material and how much of it one unit holds. The materials are shown first (new, already there, with an error), then only the new ones are saved, and the generic material is made if it is not there yet."]}
  },
  {
    v: '0.9.273', date: '2026-11-19',
    ar: {"news": ["الشاشة المشتركة: أزرار الأقسام فوق الأسماء صارت قائمة تُطوى في سطر واحد «القسم: الكل ▾». اضغطها لتختار قسمًا، فتُطوى من جديد بعد الاختيار."]},
    en: {"news": ["Shared device: the department buttons above the names are now one folded line «Department: All ▾». Press it to pick a department; it folds again once picked."]}
  },
  {
    v: '0.9.272', date: '2026-11-19',
    ar: {"news": ["«المستخدمون»: العامل الذي فتح حسابه من قائمة العمال يظهر بوظيفته «شيف» أو «مساعد» بدل «مسؤول قسم»، وقائمة الأدوار تفرز الشيفات والمساعدين كلًا على حدة."]},
    en: {"news": ["Users: a worker who opened their account from the workers list shows their job, Chef or Assistant, instead of Department head, and the roles list filters chefs and assistants apart."]}
  },
  {
    v: '0.9.271', date: '2026-11-19',
    ar: {"news": ["«طلبات الأقسام»: كل طلب في الأرشيف يظهر بساعة إرساله، وبساعة صرفه بعد التنفيذ.", "«صرف البضاعة»: كل صرف في السجل يحمل مصدره: «بطلب قسم» مع رقم الطلب، أو «طلبية محل» مع رقمها، أو «صرف مباشر». وفلتر جديد بجانب البحث يعرض مصدرًا واحدًا."]},
    en: {"news": ["Department requests: each request in the archive shows the time it was sent, and the time it was issued once done.", "Issue goods: each issue in the records shows where it came from: Dept. request with its number, Shop order with its number, or Direct. A new filter next to the search shows one source."]}
  },
  {
    v: '0.9.270', date: '2026-11-19',
    ar: {"news": ["إعداد جديد في «المستخدمون ← الإعدادات العامة»: «إذن الصرف المباشر». يختار المدير أحد ثلاثة خيارات: ممنوع للكل، أو مسموح لأقسام ومحلات يختارها، أو مسموح للكل كما كان. من لا يُسمح له لا يظهر في قائمة «صرف البضاعة»، ويطلب بضاعته من الشاشة المشتركة، وصرف الطلبات يبقى كما هو. جهات المالك الخاصة لا تتأثر."]},
    en: {"news": ["A new setting in Users, General settings: Direct issue permission. The admin picks one of three: closed for all, open to chosen departments and shops, or open to all as before. Those not allowed are not listed in Issue goods and ask for their goods on the shared device; issuing their requests is unchanged. The owner's own parties are not concerned."]}
  },
  {v: "0.9.269", "date": "2026-11-19", "ar": {"news": ["تبويب «صرف للأقسام» أصبح اسمه «صرف البضاعة»."]}, "en": {"news": ["The «Department issues» tab is now called «Issue goods»."]}},
  {
    v: '0.9.268', date: '2026-11-18',
    ar: {"news": ["شاشة «التقارير»: خيارات كل تقرير في سطرين تقريبًا: التواريخ والمدة والخيارات صغيرة جنبًا إلى جنب، والمخازن والمواد والأقسام والأشهر قوائم مطوية بسطر واحد يقول ما اختير، وزر «إنشاء التقرير» في آخر السطر."]},
    en: {"news": ["Reports: each report's options in about two lines: dates, period and choices small side by side; stores, items, departments and months folded to one line saying what is chosen; \"Create report\" at the end of the line."]},
  },
  {
    v: '0.9.267', date: '2026-11-18',
    ar: {"news": ["شاشة «التقارير»: إطار خيارات التقرير أقصر بكثير: الخانة بجانب عنوانها، والمسافات والخانات والزر أصغر."]},
    en: {"news": ["Reports: the options frame is much shorter: each field beside its title, tighter spacing, smaller fields and button."]},
  },
  {
    v: '0.9.266', date: '2026-11-18',
    ar: {"news": ["شاشة «التقارير»: إطار خيارات التقرير أصغر، لا يملأ كل العرض بجانب «نوع التقرير»، والخانات والأزرار بحجم مناسب."]},
    en: {"news": ["Reports: the report's options frame is smaller, not filling the whole width beside the report type; fields and buttons sized to fit."]},
  },
  {
    v: '0.9.265', date: '2026-11-18',
    ar: {"news": ["شاشة «التقارير»: قائمة «نوع التقرير» مطوية، ويظهر في عنوانها التقرير المختار. تفتحها لتختار تقريرًا آخر فتُطوى وحدها."]},
    en: {"news": ["Reports: the \"Report type\" list is folded, its title showing the report chosen; opened to choose another, it folds by itself."]},
  },
  {
    v: '0.9.264', date: '2026-11-18',
    ar: {"news": ["الجهاز المشترك ← طلب مواد: الصنف الذي له وحدة صغرى وكبرى (مثل BOX و PC) تظهر فوق الأرقام أزرار لاختيار الوحدة، ويتغير المتوفر معها. يُحفظ الطلب بوحدة المخزن (50 PC من علبة 250 = 0.2 BOX)."]},
    en: {"news": ["Shared device → Ask the store: an item with a small and a large unit (BOX and PC…) shows buttons above the keypad to choose the unit, and the available quantity follows. The request is kept in the stock unit (50 PC of a 250 box = 0.2 BOX)."]},
  },
  {
    v: '0.9.263', date: '2026-11-18',
    ar: {"news": ["الجهاز المشترك: الشاشة لا تتجاوز عرض الجهاز (يظهر الجانب الأيمن وزر الإرسال وزر الخروج كاملين)، وقائمة «المطلوب» تعرض كل الأصناف وتُسحب بالإصبع للأعلى والأسفل، وآخر صنف مضاف يبقى ظاهرًا."]},
    en: {"news": ["The shared device: the screen never goes wider than the device (the right side, Send and Sign out show in full); the asked-for list shows every line and scrolls with a finger, the last line added stays in view."]},
  },
  {
    v: '0.9.262', date: '2026-11-18',
    ar: {"news": ["الجهاز المشترك: لوحة المفاتيح تظهر في كل بحث لا في أوله فقط، وزر «خروج» يبقى ظاهرًا مهما طال الاسم (يُختصر الاسم الطويل)."]},
    en: {"news": ["The shared device: the on-screen keyboard opens on every search, not only the first; \"Sign out\" always stays on screen however long the name (a long name is shortened)."]},
  },
  {
    v: '0.9.261', date: '2026-11-18',
    ar: {"news": ["السائق: قبل «بدء الدوام» يرى الرحلات وطلبيات الزبائن فقط، دون تحميل أو انطلاق أو تسليم، مع تنبيه وزر «بدء الدوام». والخادم يرفض الاستلام والتسليم قبل الدوام."]},
    en: {"news": ["Drivers: before \"Start the shift\" they see trips and customer orders only, without loading, leaving or delivering, with a notice and a \"Start the shift\" button. The server refuses loading and delivering before the shift."]},
  },
  {
    v: '0.9.260', date: '2026-11-18',
    ar: {"news": ["عند السائق صار اسم شاشة «السيارات» في القائمة وعنوانها «سيارتي». مسؤول السيارات يراها «السيارات» كما هي."]},
    en: {"news": ["For drivers, the Vehicles screen is now called \"My car\" in the menu and its title. The car park manager still sees \"Vehicles\"."]},
  },
  {
    v: '0.9.259', date: '2026-11-18',
    ar: {"news": ["الجهاز المشترك: زر تحديث ↻ في الأعلى يجلب قائمة الأسماء فورًا (عامل جديد أو قسم أُظهر)، والقائمة تتحدث وحدها كل 3 دقائق بدل 10."]},
    en: {"news": ["The shared device: a refresh button ↻ at the top reads the list of names at once (a new worker, a department shown); the list also refreshes itself every 3 minutes instead of 10."]},
  },
  {
    v: '0.9.258', date: '2026-11-18',
    ar: {"news": ["تسجيل العمال: المساعد يرى كل الأقسام عند فتح حسابه (التنظيف، الإدارة، السيارات، السكن…) ليطلب منها المواد. الشيف يرى الأقسام المنتجة فقط."]},
    en: {"news": ["Workers' sign-up: a helper sees every department when opening their account (cleaning, administration, vehicles, housing…) to request materials for it. A chef sees the producing departments only."]},
  },
  {
    v: '0.9.257', date: '2026-11-18',
    ar: {"news": ["موقع السيارات في كل الحالات: السائق يضغط «بدء الدوام» في «سيارتي» فيظهر مكان سيارته لمسؤول السيارات حتى «نهاية الدوام»، لا أثناء الرحلات فقط. وعند نهاية الدوام يُحفظ مكان السيارة، فتظهر السيارات الواقفة 🅿️ على الخريطة بآخر مكان لها."]},
    en: {"news": ["Vehicles' places at all times: the driver presses \"Start the shift\" in My car and their vehicle shows to the car park manager until \"End the shift\", not only on trips. At the end of the shift the vehicle's place is kept, so parked vehicles 🅿️ show on the map at their last place."]},
  },
  {
    v: '0.9.256', date: '2026-11-18',
    ar: {"news": ["الأقسام المنتجة: لا خطوة إنتاج حين يُصنع المنتج لطلبية. في «تجهيز الطلبيات» تُعرض الكمية كاملة، وعند «تسليم للتوزيع» يُسجَّل الإنتاج الناقص تلقائيًا (بالتشغيلة والصلاحية) ثم يُسلَّم، وتظهر تحت الكمية «سيُسجَّل إنتاج … تلقائيًا». شاشة «الإنتاج» تبقى لما يُنتج دون طلب."]},
    en: {"news": ["Producing departments: no production step when a product is made for an order. In Prepare orders the full quantity is offered, and \"Hand to distribution\" records the missing production automatically (with batch and expiry) then hands it; \"… will be recorded as made\" shows under the quantity. The Production screen stays for what is made without an order."]},
  },
  {
    v: '0.9.255', date: '2026-11-17',
    ar: {"news": ["خريطة السائقين: رقم المركبة بجانب اسم السائق على الخريطة."]},
    en: {"news": ["Drivers' map: the vehicle's plate next to the driver's name on the map."]},
  },
  {
    v: '0.9.254', date: '2026-11-17',
    ar: {"news": ["دور جديد «مسؤول السيارات» وشاشة «السيارات»: للسائق تبويب «سيارتي» يسجل فيه فحص قبل الانطلاق، وتعبئة الوقود، والإبلاغ عن عطل (مع صور). ولمسؤول السيارات: قائمة السيارات بالعداد والكيلومترات واستهلاك الوقود وآخر فحص، والأعطال المفتوحة مع إشعار وزر «أُصلح»، والسجل، والخريطة."]},
    en: {"news": ["A new role, \"Car park manager\", and a Vehicles screen: the driver's \"My car\" tab records a check before leaving, fuel refills and faults (with photos). The car park manager sees the vehicles with odometer, kilometres, fuel use and last check, the open faults with a notification and a \"Fixed\" button, the records, and the map."]},
  },
  {
    v: '0.9.253', date: '2026-11-17',
    ar: {"news": ["خريطة السائقين: تبويب «الخريطة» في شاشة الرحلات لمسؤول التوزيع والمدير، عليها كل سائق في الطريق (رحلات المحلات وطلبيات الزبائن) بمحلاته ووقت آخر موقع. مدير الفرع يرى «السائق القادم إلى محلك» في شاشة الفروع. جوال السائق يشارك موقعه من الانطلاق حتى آخر تسليم والتطبيق مفتوح."]},
    en: {"news": ["Drivers' map: a Map tab in the Trips screen for distribution and the admin, with every driver on the road (shop trips and customer orders), their shops and how recent the position is. A branch manager sees \"The driver coming to your shop\" in the Branches screen. The driver's phone shares its position from leaving to the last delivery while the app is open."]},
  },
  {
    v: '0.9.252', date: '2026-11-17',
    ar: {"news": ["تحت خريطة السائق عند الزبون: زر «افتح في خرائط Google» يُظهر موقع السائق والطريق إلى بيته."]},
    en: {"news": ["Under the driver's map on the customer's page: an \"Open in Google Maps\" button showing the driver's position and the way to their home."]},
  },
  {
    v: '0.9.251', date: '2026-11-17',
    ar: {"news": ["تتبع السائق: بعد «استلمت الطلبية وانطلقت» يرسل جوال السائق موقعه كل 20 ثانية والتطبيق مفتوح، ويرى الزبون خريطة حية في صفحة طلبيته عليها السائق وبيته والمسافة ووقت آخر موقع. تتوقف المشاركة عند التسليم."]},
    en: {"news": ["Driver tracking: after \"Got the order, leaving\" the driver's phone sends its position every 20 seconds while the app is open, and the customer sees a live map on the order page with the driver, their home, the distance and how recent the position is. Sharing stops at delivery."]},
  },
  {
    v: '0.9.250', date: '2026-11-17',
    ar: {"news": ["أُزيلت كلمة null في آخر جدول العمال."]},
    en: {"news": ["The stray \"null\" at the end of the workers' table is gone."]},
  },
  {
    v: '0.9.249', date: '2026-11-17',
    ar: {"news": ["جدول العمال: رقم البطاقة، وتعديل الاسم والبطاقة والوظيفة، وحذف العامل من القائمة. الأرقام تظهر للعمال المرفوعين من الآن؛ ارفع الملف مرة أخرى لتظهر أرقام المرفوعين قبل ذلك."]},
    en: {"news": ["The workers' table: the ID card number, editing the name, card and job, and removing a worker from the list. Numbers show for workers uploaded from now on; upload the file again to show the earlier ones."]},
  },
  {
    v: '0.9.248', date: '2026-11-17',
    ar: {"news": ["المستخدمون ← «العمال»: قائمة كل العمال المرفوعين (الاسم، شيف أو مساعد، فتح حسابه أم لا) دون أرقام البطاقات."]},
    en: {"news": ["Users → Workers: the list of every worker uploaded (name, chef or helper, account opened or not), without the card numbers."]},
  },
  {
    v: '0.9.247', date: '2026-11-17',
    ar: {"news": ["رفع قائمة العمال: يجد سطر العناوين وحده حتى لو سبقه عنوان للملف، ويجد عمود الوظيفة (Chef / Helper) من قيمه حتى بلا عنوان."]},
    en: {"news": ["Uploading the workers' list: it finds the titles' row even after a sheet title, and the job column (Chef / Helper) from its values even without a title."]},
  },
  {
    v: '0.9.246', date: '2026-11-16',
    ar: {"news": ["«اعتماد الطلبيات ← المتابعة»: اسم السائق والسيارة على الطلبيات في الرحلات، وأُزيلت كلمة null في آخر القائمة."]},
    en: {"news": ["Approve orders → Follow-up: the driver's name and vehicle on orders in trips, and the stray \"null\" at the end of the list is gone."]},
  },
  {
    v: '0.9.245', date: '2026-11-16',
    ar: {"news": ["صفحة الزبون: زر تحديث برتقالي بارز في الرأس، يجلب الأصناف والأسعار وحالة الطلبية المعروضة."]},
    en: {"news": ["The customer's page: a clear orange refresh button in the header, reading the products, prices and the order shown again."]},
  },
  {
    v: '0.9.244', date: '2026-11-16',
    ar: {"news": ["شاشة السائق أسرع: تفتح فورًا من آخر نسخة على الجوال، وتتحدث كل 15 ثانية وفور وصول إشعار، والأزرار تتغير فورًا. وصورة صينية بدل السلة في الصواني."]},
    en: {"news": ["A faster driver screen: it opens at once from the last copy on the phone, refreshes every 15 seconds and as soon as a notification arrives, and its buttons change at once. A tray picture instead of the basket for trays."]},
  },
  {
    v: '0.9.243', date: '2026-11-16',
    ar: {"news": ["«طلبيات الزبائن»: الأحدث أولًا، وتظهر طلبيات اليوم فقط والباقي في «الأرشيف» مطويًا. بطاقات الإعدادات مطوية. «يحوّل بعد القبول» قبل القبول. لا «رفض» بعد الدفع. وأُصلح خطأ «سلّمت للسائق» بعد «وصل التحويل»."]},
    en: {"news": ["Customer orders: newest first, only today's orders shown and the rest folded in the Archive. The settings cards are folded. \"Transfers after acceptance\" before acceptance. No \"Refuse\" once paid. Fixed the error on \"Handed to the driver\" after \"Transfer arrived\"."]},
  },
  {
    v: '0.9.242', date: '2026-11-16',
    ar: {"news": ["طرق الدفع: الدفع عند الاستلام (نقدًا أو بالبطاقة) للزبائن الموثوقين فقط، يعلّمهم محل سلوى من بطاقة الطلبية أو المدير من الإعدادات. التحويل عبر «فورا» بعد قبول الطلبية: يرى الزبون الرقم والمبلغ مع زر نسخ وزر لإرسال الإثبات على واتساب، وسلوى تضغط «وصل التحويل». ويبقى الدفع في المحل."]},
    en: {"news": ["Payment: on delivery (cash or card) only for trusted customers, marked by the Salwa shop from an order's card or by the admin in the settings. A Fawran transfer after the order is accepted: the customer sees the number and amount with copy buttons and a button to send the proof on WhatsApp; Salwa presses \"Transfer arrived\". Cash at a shop stays."]},
  },
  {
    v: '0.9.241', date: '2026-11-16',
    ar: {"news": ["التوصيل: محل سلوى يضغط «سلّمت للسائق»، والسائق «استلمت الطلبية وانطلقت» (عندها فقط يُعلَم الزبون أنها في الطريق)، ثم «سُلّمت» عند السائق وحده. ثم يسلّم السائق المبلغ ويؤكد الكاشير «استلمت المبلغ».", "الصواني: تبويب «الصواني» لكاشير أي محل: يبحث بالرقم أو الجوال، ويسجل عدد الصواني الراجعة ويدفع التأمين، ويصل الزبون إشعار. صفحة الزبون تُظهر الصواني عنده والمدة الباقية وما استرده، وبعد انتهاء المدة يُحتسب التأمين ثمنًا للصينية.", "زر تحديث واضح في الشريط العلوي، وتوقيت التسليم في الطلبيات المنتهية، وسطر الدفع «نقدًا في محل … · بانتظار الدفع»."]},
    en: {"news": ["Delivery: the Salwa shop presses \"Handed to the driver\", the driver \"Got the order, leaving\" (only then is the customer told it is on its way), then \"Delivered\" by the driver only. The driver then hands the money and the cashier confirms \"Money received\".", "Trays: a \"Trays\" tab for any shop's cashier: search by number or mobile, record the trays returned and pay the deposit; the customer is notified. The customer's page shows the trays they have, the days left and what was paid back; after the time, the deposit is kept as the tray's price.", "A clear refresh button in the top bar, the delivery time on finished orders, and the payment line \"Cash at … · waiting for payment\"."]},
  },
  {
    v: '0.9.240', date: '2026-11-16',
    ar: {"news": ["السائق: تبويب «توصيلاتي» في «طلبيات الزبائن» مع إشعار ورقم، فيه العنوان والخريطة والاتصال والمبلغ الذي يقبضه، وزر «سُلّمت».", "الدفع نقدًا في محل: يختاره الزبون ويختار المحل، وتظهر الطلبية لكاشير أي محل في تبويب «الدفع في المحل» فيضغط «قبضت» فيُحسب لمحله وورديته. لا تخرج للتوصيل قبل الدفع، وتُلغى وحدها إن لم تُدفع قبل الموعد، مع زر واتساب جاهز للزبون.", "إشعارات الزبون: يُطلب منه تفعيلها بعد الإرسال وفي صفحة المتابعة (مع خطوات آيفون)، ويصله إشعار عند القبول والدفع والخروج والتسليم. ويمكنه استرجاع طلبيته على جهاز آخر برقمها وجواله."]},
    en: {"news": ["Drivers: a \"My deliveries\" tab in Customer orders, with a notification and a number, showing the address, map, call, the amount to collect, and a \"Delivered\" button.", "Cash at a shop: the customer chooses it and the shop; any shop's cashier sees the order in \"Paid at the shop\" and presses \"Taken\", counted for their shop and shift. It does not leave before it is paid, and is cancelled by itself when not paid in time, with a ready WhatsApp message for the customer.", "Customer notifications: asked after sending and on the tracking page (with the iPhone steps); they are told when it is accepted, paid, out and delivered. They can find their order on another device by its number and mobile."]},
  },
  {
    v: '0.9.239', date: '2026-11-16',
    ar: {"news": ["طلبيات الزبائن أسرع: صور الأصناف كلها تُجلب بطلب واحد فور فتح الصفحة وتبقى على الجوال، ومتابعة الطلبية تفتح فورًا وتتحدث وحدها كل 30 ثانية، وأشكال تحميل بدل الصفحة الفارغة.", "شاشة سلوى: القبول والخروج والتسليم والرفض تظهر فورًا وتُرسل في الخلفية، وتبويب الإعدادات يفتح فورًا."]},
    en: {"news": ["Faster customer orders: all product photos come in one call as the page opens and stay on the phone, following an order opens at once and refreshes itself every 30 seconds, and loading shapes replace the blank page.", "The Salwa screen: accept, out, delivered and refuse show at once and are sent in the background; the Settings tab opens at once."]},
  },
  {
    v: '0.9.238', date: '2026-11-16',
    ar: {"news": ["صفحة طلب الزبون: زر الإرسال باهت حتى يوافق على الشروط، وسؤال الإلغاء من الصفحة نفسها، وزرا «طلباتي» و«اطلب من جديد» أوضح، والموقع المحفوظ يمكن تحديثه أو حذفه، والدفع نقدًا عند الاستلام فقط."]},
    en: {"news": ["The customer's order page: the send button stays faded until the terms are agreed, the cancel question comes from the page itself, clearer \"My orders\" and \"Order again\" buttons, the saved location can be updated or removed, and payment is cash on delivery only."]},
  },
  {
    v: '0.9.237', date: '2026-11-15',
    ar: {"news": ["طلبيات الزبائن من الجوال: صفحة للزبون (رابط أو QR لكل محل) يختار فيها الصواني ثم الإضافات ثم ملاحظته وبياناته ويوم ووقت التسليم، ويراجع الرسوم والشروط ويرسل، ثم يتابع طلبيته ويتواصل على واتساب.", "شاشة «طلبيات الزبائن» لمحل سلوى: الطلبيات الجديدة أولًا مع رقم على القائمة، اتصال، قبول أو رفض بسبب، خروج للتوصيل مع السائق، تسليم، و«نفد اليوم» للأصناف.", "للمدير: تبويب «الإعدادات» في الشاشة نفسها: الأصناف المعروضة والصواني الإلزامية وصورها، الرسوم، أيام وساعات التوصيل، المهلة، واتساب، الشروط، الأرقام المحظورة، ورابط الصفحة لكل محل."]},
    en: {"news": ["Customer orders from the phone: a page for customers (a link or QR per shop) to choose the trays, then add-ons, a note, their details and the delivery day and time, review the fees and terms and send, then follow the order and reach the shop on WhatsApp.", "A \"Customer orders\" screen for the Salwa shop: new orders first with a number on the menu, call, accept or refuse with a reason, out for delivery with the driver, delivered, and \"Sold out today\" for products.", "For the admin: a Settings tab in the same screen: products offered, required trays and their photos, fees, delivery days and hours, notice, WhatsApp, terms, blocked numbers, and the page's link for each shop."]},
  },
  {
    v: '0.9.236', date: '2026-11-15',
    ar: {"news": ["قائمة المدير والرئيسية: مجموعة جديدة «الإنتاج والجودة» تضم الإنتاج وسجل التشغيلات وأكياس القهوة. وبقي في «المخازن» الاستلام والصرف وطلبات الأقسام والجرد."]},
    en: {"news": ["The admin's menu and home: a new group \"Production and quality\" with Production, Batch records and Coffee bags; Stores keeps receiving, issues, department requests and counts."]},
  },
  {
    v: '0.9.235', date: '2026-11-15',
    ar: {"news": ["أكياس القهوة ← «المخزون والسجل»: لكل نوع من البطاقات لون وعلامة: الأكياس المعبأة (أخضر مزرق)، والمحمصة المطحونة (بني)، والبن الأخضر (أخضر)."]},
    en: {"news": ["Coffee bags → Stock and history: each kind of card has its colour and tag: packed bags (teal), roasted ground (brown), green coffee (green)."]},
  },
  {
    v: '0.9.234', date: '2026-11-15',
    ar: {"news": ["أكياس القهوة: البطاقات صارت «القهوة المحمصة المطحونة في المخزن» و«محمصة مطحونة من …»."]},
    en: {"news": ["Coffee bags: the cards now read \"Roasted ground coffee in stock\" and \"Roasted ground from …\"."]},
  },
  {
    v: '0.9.233', date: '2026-11-15',
    ar: {"news": ["أكياس القهوة ← «المخزون والسجل»: بطاقة للبن المحمص المطحون في المخزن، وبطاقة لكل صنف أخضر بنصيبه منه (تقدير بنسبة ما أعطته دفعات تحميصه)."]},
    en: {"news": ["Coffee bags → Stock and history: a card for the roasted ground coffee in stock, and one per green coffee with its share of it (an estimate from what its roasts gave)."]},
  },
  {
    v: '0.9.232', date: '2026-11-15',
    ar: {"news": ["أكياس القهوة ← «دفعات التعبئة»: سطر التعبئة من المطحون يعرض الآن البن الأخضر المقابل والفاقد الكلي وفاقد التحميص، محسوبة من متوسط فاقد دفعات التحميص التي سبقته، بعلامة ≈ لأنها تقدير."]},
    en: {"news": ["Coffee bags → batches: a packing from ground coffee now shows its matching green coffee, total loss and roasting loss, worked out from the roasts before it, marked ≈ as estimates."]},
  },
  {
    v: '0.9.231', date: '2026-11-15',
    ar: {"news": ["أكياس القهوة ← «تجهيز الأكياس» صار ثلاث خطوات، كل واحدة في يومها: 1) سحب البن الأخضر للتحميص (يخرج من المخزن وتُفتح دفعة «في التحميص»)، 2) ناتج التحميص والطحن (يدخل المخزن كـ Coffee Powder For Packaging ويُحسب فاقد التحميص)، 3) تعبئة الأكياس من المطحون (يُخصم المطحون والأكياس الفارغة وتدخل الأكياس الجاهزة، ويُحسب هدر الكيس). «المخزون والسجل» يعرض دفعات التحميص ثم التعبئة."]},
    en: {"news": ["Coffee bags → Prepare bags is now three steps, each on its own day: 1) green coffee taken for roasting (leaves the stock, a roast opens), 2) roasted and ground (goes in as Coffee Powder For Packaging, the roasting loss is worked out), 3) bags packed from the ground coffee (ground coffee and empty pouches taken, bags in, waste per bag worked out). Stock and log shows the roasts, then the packings."]},
  },
  {
    v: '0.9.230', date: '2026-11-14',
    ar: {"news": ["«صرف للأقسام»: مربع جديد «إرجاع من القسم إلى المخزن». يختار أمين المخزن القسم والمادة والكمية، فتزيد في رصيد المخزن، ويظهر في السجل «↩ مرتجع من قسم» بكمية موجبة، ويُطرح مما صُرف للقسم في التقارير."]},
    en: {"news": ["Department issues: a new box \"Return from the department to the store\". The storekeeper picks the department, the item and the quantity; the store's stock goes up, the record shows \"↩ Return from dept.\" with a plus quantity, and the reports take it off what the department was issued."]},
  },
  {
    v: '0.9.229', date: '2026-11-14',
    ar: {"news": ["إنشاء الحساب ذاتيًا: المدير يرفع قائمة العمال (الاسم، رقم البطاقة QID، الوظيفة) من «المستخدمون» ← «إعدادات عامة» ← «قائمة العمال»، ويُحفظ رقم البطاقة مشفّرًا. في شاشة الدخول «ليس لديك حساب؟»: يكتب العامل رقم بطاقته فيظهر اسمه، يختار قسمه واسم مستخدم ورمزًا، فيُنشأ حسابه ويدخل. الشيف يأخذ تجهيز الطلبيات (الشاشة، التسليم للتوزيع، لا يمكن توفيره) والإنتاج (الشاشة، تسجيل إنتاج) وطلبات الأقسام (الشاشة، إنشاء طلب)، والمساعد طلبات الأقسام فقط. لكل عامل حساب واحد."]},
    en: {"news": ["Opening one's own account: the admin uploads the workers list (name, ID card QID, job) in Users → General settings → Workers list; the card number is kept hashed. On the sign-in screen, \"No account?\": a worker types their card number, sees their name, picks their department, a username and a PIN; the account is made and they are signed in. A chef gets preparing orders (screen, hand to distribution, cannot be provided), production (screen, record) and department requests (screen, create); an assistant department requests only. One account per worker."]},
  },
  {
    v: '0.9.228', date: '2026-11-14',
    ar: {"news": ["«مركبات الشركة»: زر «تعديل» لكل مركبة يغيّر رقمها ونوعها في مكانه. الرحلات السابقة تبقى بالرقم الذي كانت به."]},
    en: {"news": ["Company vehicles: \"Edit\" on each vehicle changes its plate and model in place; earlier trips keep the plate they had."]},
  },
  {
    v: '0.9.227', date: '2026-11-14',
    ar: {"news": ["شاشة «المستخدمون»: بطاقة المستخدمين وبطاقة «إعدادات عامة» تنطويان، وداخل الإعدادات كل جزء ينطوي وحده: الرجوع إلى الرئيسية، خصم الوصفات، الجهاز المشترك، المركبات، قنوات المبيعات، الفترة المقفلة."]},
    en: {"news": ["Users screen: the users card and the General settings card fold, and each part of the settings folds on its own: return to home, recipe stock, shared device, vehicles, sales channels, closed period."]},
  },
  {
    v: '0.9.226', date: '2026-11-14',
    ar: {"news": ["مركبات الشركة (31 مركبة) صارت ضمن بيانات التطبيق. عند تجهيز رحلة، اختيار السائق يضع آخر مركبة استعملها في أعلى قائمة المركبات ويختارها، ويمكن تغييرها من القائمة. المدير يضيف مركبة أو يوقفها من «المستخدمون» ← «إعدادات عامة» ← «مركبات الشركة»."]},
    en: {"news": ["The company's vehicles (31) are part of the app's data. When a trip is prepared, choosing the driver puts their last vehicle at the top of the list and chooses it; another can be picked from the list. The admin adds or stops a vehicle in Users → General settings → Company vehicles."]},
  },
  {
    v: '0.9.225', date: '2026-11-14',
    ar: {"news": ["الجهاز المشترك: كل زر يُضغط يتميز فورًا ولا يقبل ضغطة ثانية لثانية (أزرار لوحة الأرقام والحروف تكتب بسرعتها). وصار أسرع: قائمة الأسماء تظهر فورًا من الجهاز ثم تتحدث، وبعد الدخول تُستعمل نسخة الكتالوج المحفوظة دون انتظار ولا يُعاد تحميلها إلا إن تغيّرت، والمنتجات والمواد تظهر فورًا ثم تُرتب حسب ما تنتظره المحلات وما يطلبه القسم عادة عند وصوله."]},
    en: {"news": ["Shared device: every button pressed shows it at once and takes no second press for a second (keypad and keyboard keys type at their speed). Faster too: the names show at once from the device then refresh; after signing in the saved catalogue is used with no wait and read again only when it changed; products and materials show at once and are sorted by what the shops wait for and what the department usually asks for when that arrives."]},
  },
  {
    v: '0.9.224', date: '2026-11-14',
    ar: {"news": ["«استيراد الوصفات من Excel» في «الوصفات» ← «وصفة المنتج»: يُعرف المنتج باسمه الإنجليزي أو العربي، والمكوّن باسم مادته العامة أو اسم المادة، والكمية لكل وحدة منتج. تُعرض قبل التنفيذ المنتجات غير الموجودة والمكونات غير المعروفة، ثم تُستبدل وصفة كل منتج يُطابق."]},
    en: {"news": ["\"Import recipes from Excel\" in Recipes → Product recipe: a product is found by its English or Arabic name, an ingredient by its generic material or item name, with the quantity per unit of the product. Products and ingredients not found show first; then the recipe of each product found is replaced."]},
  },
  {
    v: '0.9.223', date: '2026-11-14',
    ar: {"news": ["«أكمل بيانات المادة»: أمين المخزن يكمل المادة بنفسه (المادة العامة ووزن الوحدة) بصلاحية الاستلام أو الصرف، دون الرجوع إلى المدير."]},
    en: {"news": ["\"Complete the item\": the storekeeper completes the item (generic material and unit weight) with the receiving or issuing right, without the admin."]},
  },
  {
    v: '0.9.222', date: '2026-11-14',
    ar: {"news": ["نافذة «أكمل بيانات المادة» عند الاستلام والصرف تظهر لأمين المخزن فقط."]},
    en: {"news": ["The \"Complete the item\" window when receiving or issuing shows to the storekeeper only."]},
  },
  {
    v: '0.9.221', date: '2026-11-14',
    ar: {"news": ["المواد العامة: زر «استيراد من Excel» في «الوصفات» ← «المواد العامة» يرفع ملف المواد العامة: ينشئ المواد العامة ويربط بها الأصناف بأوزانها. يُعرض الملخص قبل التنفيذ، ولا يُربط رقم غير موجود، ولا منتج نهائي، ولا رقم اسمه مختلف عن اسم الصنف.", "عند الاستلام أو الصرف: المادة الأولية الناقصة (بلا مادة عامة أو بلا وزن وحدة) تفتح نافذة «أكمل بيانات المادة» قبل المتابعة. من لا يملك صلاحية التعديل يُطلب منه الرجوع إلى المدير."]},
    en: {"news": ["Generic materials: \"Import from Excel\" in Recipes → Generic materials uploads the sheet: it creates the generic materials and links the items with their weights. A summary shows first; unknown numbers, final products and numbers whose name differs are not linked.", "When receiving or issuing: an incomplete raw material (no generic material or no unit weight) opens \"Complete the item\" before going on. Someone who cannot edit items is told to ask the admin."]},
  },
  {
    v: '0.9.220', date: '2026-11-13',
    ar: {"news": ["القائمة الجانبية: كل مجموعة (المخازن، دورة الطلبيات، المشتريات والمالية…) تنطوي بالضغط على عنوانها، ويتذكر الجهاز اختيارك. المجموعة المطوية التي فيها عمل ينتظرك تظهر بجانب عنوانها نقطة برتقالية، وفتح شاشة منها يفتحها."]},
    en: {"news": ["Side menu: each group (Stores, Order cycle, Purchasing and finance…) folds with a press on its title, remembered on this device. A folded group with work waiting shows an orange dot by its title, and opening one of its screens unfolds it."]},
  },
  {
    v: '0.9.219', date: '2026-11-12',
    ar: {"news": ["نافذة المنتج النهائي: «تكلفة المنتج» صارت خانة مثل باقي الخانات، تظهر لكل منتج نهائي. ومن لا وصفة له تقول له الخانة ذلك."]},
    en: {"news": ["Final product window: \"Product cost\" is a field like the others, shown for every final product; for one with no recipe it says so."]},
  },
  {
    v: '0.9.218', date: '2026-11-12',
    ar: {"news": ["نافذة المنتج النهائي: تفاصيل التكلفة صارت مطوية تحت سطر واحد «تكلفة المنتج: … QR». يُفتح لرؤية المواد والتشغيل وزر التكلفة المخصصة و«اعتمادها سعرًا»."]},
    en: {"news": ["Final product window: the cost detail folds under one line \"Product cost: … QR\"; open it for the materials, running costs, the own-costs button and \"Use as price\"."]},
  },
  {
    v: '0.9.217', date: '2026-11-12',
    ar: {"news": ["«تصحيح وحدة الأساس» صار أسرع بكثير: الخادم يعيد كتابة سطور المادة نفسها فقط بدل كل السجل. ووزن الوحدة في المادة العامة يتعدل مع الوحدة الجديدة."]},
    en: {"news": ["\"Change the stock unit\" is much faster: the server rewrites only the item's own rows instead of the whole record. What one unit holds of its generic material follows the new unit."]},
  },
  {
    v: '0.9.216', date: '2026-11-12',
    ar: {"news": ["الوصفات: عند اختيار منتج له وصفة تظهر تحته تكلفته (المواد، التشغيل، الكاملة) وزر «تكلفة تشغيل مخصصة لهذا المنتج»."]},
    en: {"news": ["Recipes: picking a product with a recipe shows its cost under it (materials, running costs, full) and the \"This product's own running costs\" button."]},
  },
  {
    v: '0.9.215', date: '2026-11-12',
    ar: {"news": ["الوصفات: جزء «وصفة المنتج» ينطوي مثل «تكاليف التشغيل» و«المواد العامة»."]},
    en: {"news": ["Recipes: the \"Product recipe\" part folds like \"Running costs\" and \"Generic materials\"."]},
  },
  {
    v: '0.9.214', date: '2026-11-12',
    ar: {"news": ["تكلفة تشغيل مخصصة لمنتج واحد: في نافذة المنتج النهائي زر «تكلفة تشغيل مخصصة لهذا المنتج». تكتب تقديرات تكاليفه (كهرباء، عمالة…) لكمية منه، فتُقسم عليها وتحل محل النسبة العامة لهذا المنتج وحده، ووصفته كما هي. وزر «الرجوع إلى النسبة العامة» يلغيها."]},
    en: {"news": ["One product's own running costs: the final product window has \"This product's own running costs\". Write its estimated costs (electricity, labour…) for a quantity of it; divided by that quantity they replace the factory's rate for this product only, its recipe unchanged. \"Back to the factory's rate\" removes it."]},
  },
  {
    v: '0.9.213', date: '2026-11-12',
    ar: {"news": ["تكاليف التشغيل: المدير الذي له صلاحيات مخصصة يأخذ صلاحية «تكاليف التشغيل» تلقائيًا، فيظهر له القسم في «الوصفات»."]},
    en: {"news": ["Running costs: an admin with their own set of ticks gets the \"Running costs\" tick automatically, so the section shows in Recipes."]},
  },
  {
    v: '0.9.212', date: '2026-11-12',
    ar: {"news": ["تكاليف التشغيل: في «الوصفات» قسم جديد يكتب فيه المدير تكاليف فترة (كهرباء، رواتب، غاز، إيجار…). النظام يقسمها على تكلفة مواد ما أُنتج في الفترة، فتخرج نسبة (مثل 25%) تُضاف فوق تكلفة مواد كل منتج. نافذة المنتج تعرض: المواد، التشغيل، التكلفة الكاملة. ويدخل ذلك في تقرير الهامش وتنبيه «التكلفة فوق السعر»."]},
    en: {"news": ["Running costs: the Recipes tab has a new section where the admin writes the costs of a period (electricity, salaries, gas, rent…). They are divided by the material cost of what was produced in the period, giving a rate (like 25%) added on top of each product's material cost. The product window shows materials, running costs and the full cost; the margin report and the cost-over-price alert use it."]},
  },
  {
    v: '0.9.211', date: '2026-11-12',
    ar: {"news": ["مخزن جديد «العُدّة والأدوات» للعتاد الذي لا يُستهلك: السكاكين والصواني والماكنات وغيرها. يُستلم ويُصرف ويُجرد مثل باقي المخازن، دون تاريخ صلاحية ودون مادة عامة. يعطيه المدير لمن يعمل فيه من «المستخدمون»، وينشئ له مكان تخزين من «أماكن التخزين»."]},
    en: {"news": ["A new store \"Equipment and tools\" for what is not used up: knives, trays, machines and the like. Received, issued and counted like the other stores, with no expiry date and no generic material. The admin gives it to the people who work in it (Users) and creates a storage location for it (Storage locations)."]},
  },
  {
    v: '0.9.210', date: '2026-11-12',
    ar: {"news": ["المادة الأولية الجديدة (المواد الجافة والمبردة) لا تُحفظ دون مادتها العامة وكم تحوي وحدتها. تختار المادة العامة من القائمة، أو تنشئ واحدة جديدة من نفس النافذة. المواد الحالية تُربط من نفس النافذة عند تعديلها.", "الجهاز المشترك: من «المستخدمون» ← «إعدادات عامة» ← «الجهاز المشترك في المصنع» يخفي المدير أقسامًا (فلا تظهر ولا يظهر موظفوها) ويوقف أي بطاقة من القائمة: تسجيل إنتاج، طلبيات المحلات، طلب مواد."]},
    en: {"news": ["A new raw material (dry and chilled stores) is not saved without its generic material and what one of its units holds. Pick the generic material from the list, or create a new one in the same window. Current items are linked from the same window when edited.", "Shared device: in Users → General settings → The shared device in the factory, the admin hides departments (they and their people do not show) and switches off any menu card: record production, shop orders, ask the store."]},
  },
  {
    v: '0.9.209', date: '2026-11-12',
    ar: {"news": ["طباعة قائمة الأسعار: الصفحة المطبوعة تعرض جداول الأقسام بالأعمدة المختارة بدل نص غريب."]},
    en: {"news": ["Price list printing: the printed page shows each department's table with the chosen columns instead of odd text."]},
  },
  {
    v: '0.9.208', date: '2026-11-12',
    ar: {"news": ["طباعة قائمة الأسعار: نافذة اختيار الأعمدة تعرض مربعات الأعمدة بدل نص غريب."]},
    en: {"news": ["Price list printing: the column choice shows the column boxes again instead of odd text."]},
  },
  {
    v: '0.9.207', date: '2026-11-12',
    ar: {"news": ["الإنتاج لا يخصم مكونات الوصفات من المخزن حاليًا: يزيد رصيد المنتج النهائي فقط، والوصفة تظهر للعرض وتُستعمل للتكلفة وسجل التشغيلة. يفعّل المدير الخصم من «المستخدمون» ← «إعدادات عامة» ← «الإنتاج يخصم مكونات الوصفة من المخزن» عندما تكتمل الوصفات."]},
    en: {"news": ["Producing no longer takes the recipe's ingredients from the stores for now: it only raises the final product's stock; the recipe is shown and used for the cost and the batch record. The admin switches taking on in Users → General settings when the recipes are complete."]},
  },
  {
    v: '0.9.206', date: '2026-11-12',
    ar: {"news": ["المواد العامة للوصفات: في صفحة «الوصفات» قسم جديد «المواد العامة». أنشئ مادة عامة مثل «سمنة نباتية» بوحدة الكيلو، واربط بها البراندات مع ما تحويه وحدة كل براند (مثل 4*4 كغ = 16 كغ). تُكتب الوصفة بالمادة العامة (تظهر بعلامة ◆)، وعند الإنتاج يُخصم من البراند المتوفر، الأقدم استلامًا أولًا. شاشة الإنتاج تعرض المتاح من كل البراندات بالكيلو، وسجل التشغيلة يذكر البراند الذي استُعمل فعلًا. التكلفة تُحسب من أسعار البراندات المتوفرة، وإن نفدت كلها فمن آخر براند اشتُري."]},
    en: {"news": ["Generic materials for recipes: the Recipes tab has a new \"Generic materials\" section. Create one like \"Vegetable ghee\" in KG and link the brands with how much one unit of each holds (4*4 kg = 16 KG). A recipe is written with the generic material (marked ◆); producing takes the brand in the store, the oldest received first. The production screen shows what all the brands hold in KG, and the batch record names the brand really used. The cost comes from the prices of the brands in the store, or the brand bought last when none is left."]},
  },
  {
    v: '0.9.205', date: '2026-11-12',
    ar: {"news": ["الوصفات: خانة «المنتج» صارت قائمة بالمنتجات النهائية، وفوقها فلتر «القسم الذي ينتجه». بجانب كل منتج قسمه، وعلامة «له وصفة» إن كانت له وصفة."]},
    en: {"news": ["Recipes: the product field is now a list of the final products, with a filter by the department that makes them above it. Each product shows its department and whether it has a recipe."]},
  },
  {
    v: '0.9.204', date: '2026-11-11',
    ar: {"news": ["طلبات الأقسام: في السطر الذي رصيده صفر تبدأ خانة «للصرف الآن» بصفر بدل الكمية المطلوبة."]},
    en: {"news": ["Department requests: on a line with nothing in stock, \"Issue now\" starts at 0 instead of the quantity asked for."]},
  },
  {
    v: '0.9.203', date: '2026-11-11',
    ar: {"news": ["الجهاز المشترك: لوحة مفاتيح على الشاشة تظهر عند لمس خانة البحث في «طلب مواد»، بالعربية أو الإنجليزية، والقائمة تصغر فوقها فلا يختفي شيء خلفها. والبحث لا يفرّق بين أ وإ وا، ولا بين ى وي، ولا بين ة وه."]},
    en: {"news": ["Shared device: an on-screen keyboard opens when the search field in \"Ask the store\" is touched, in Arabic or English; the list shrinks above it so nothing is hidden. The search treats the forms of alef, yaa and taa marbuta alike."]},
  },
  {
    v: '0.9.202', date: '2026-11-11',
    ar: {"news": ["الجهاز المشترك: أيقونة «طلب مواد» صارت عربة تسوق بعجلات."]},
    en: {"news": ["Shared device: the \"Ask the store\" icon is now a shopping cart on wheels."]},
  },
  {
    v: '0.9.201', date: '2026-11-11',
    ar: {"news": ["طلبات الأقسام: السطر الذي رصيده في المخزن صفر يظهر بخلفية حمراء وعلامة «نفد» بجانب الرصيد."]},
    en: {"news": ["Department requests: a line with nothing in stock shows with a red background and an \"Out of stock\" mark beside the balance."]},
  },
  {
    v: '0.9.200', date: '2026-11-11',
    ar: {"news": ["الجهاز المشترك: أمين المخزن لم يعد في قائمة الأسماء، وشريط الأقسام في الأعلى يُظهر كل الأقسام في سطرين عند الحاجة.", "طلبات الأقسام: مسؤول القسم يطلب لقسمه فقط؛ إن كان له قسم واحد يظهر اسمه بدل خانة الاختيار."]},
    en: {"news": ["Shared device: the storekeeper is no longer in the names list, and the departments bar at the top shows every department, on two lines when needed.", "Department requests: a section head asks for their own departments only; with one department, its name shows instead of the choice."]},
  },
  {
    v: '0.9.199', date: '2026-11-11',
    ar: {"news": ["الجهاز المشترك في المصنع: شاشة لمسية واحدة لكل الأقسام المنتجة (صفحة kiosk.html). يضغط الموظف على اسمه، ثم يكتب رمزه على لوحة الأرقام، ثم يسجّل إنتاجًا أو يسلّم أسطر طلبيات المحلات أو يطلب مواد من المخزن. كل عملية تُحفظ باسمه، ويخرج الجهاز تلقائيًا بعدها وبعد دقيقة بلا لمس. لا تمرير في أي اتجاه، والقوائم الطويلة صفحات."], "admin": "لتفعيل الجهاز: شغّل عليه ملف MORO-kiosk.bat (يفتح Chrome بملء الشاشة)، وادخل باسمك ورمزك مرة واحدة. للإغلاق: Alt+F4."},
    en: {"news": ["The shared device in the factory: one touch screen for every producing department (kiosk.html). A person presses their name, types their PIN on the keypad, then records a production, hands shop-order lines or asks the store for materials. Every entry is theirs, and the device signs out after it and after a minute without a touch. Nothing scrolls; long lists are pages."], "admin": "To set up the device: run MORO-kiosk.bat on it (Chrome full screen) and sign in once with your name and PIN. To close it: Alt+F4."},
  },
  {
    v: '0.9.198', date: '2026-11-11',
    ar: {"news": ["سجل صرف وتسليم المنتجات: عنوان عمود الفرع والعنوان صار «الجهة المستلمة»."]},
    en: {"news": ["Dispatching record: the branch and address column is now headed \"Destination\"."]},
  },
  {
    v: '0.9.197', date: '2026-11-11',
    ar: {"news": ["سجل صرف وتسليم المنتجات: سطر مراجعة الجودة مقسّم إلى أجزاء قصيرة بتواريخ رقمية، فيُقرأ بالعربية بترتيبه الصحيح."]},
    en: {"news": ["Dispatching record: the quality review line is in short parts with numeric dates, so it reads in order in Arabic."]},
  },
  {
    v: '0.9.196', date: '2026-11-11',
    ar: {"news": ["سجل صرف وتسليم المنتجات: الجدول كاملًا في PDF (صفحة بالعرض)، ومراجعة مسؤول الجودة ظاهرة في Excel على عرض الجدول، والفرع وعنوان الوجهة في عمود واحد، وزر حفظ المراجعة داخل الشاشة."]},
    en: {"news": ["Dispatching record: the whole table in the PDF (landscape page), the quality review visible in Excel across the table, the branch and the destination address in one column, and the review save button within the screen."]},
  },
  {
    v: '0.9.195', date: '2026-11-11',
    ar: {"news": ["سجل صرف وتسليم المنتجات: مربع «مراجعة مسؤول الجودة» يظهر الآن لمستخدمي سلامة الغذاء ذوي الصلاحيات المخصصة، واختفت كلمة null التي كانت تظهر تحت الجدول."]},
    en: {"news": ["Dispatching record: the \"Quality officer review\" box now shows for food safety users with custom permissions, and the stray \"null\" under the table is gone."]},
  },
  {
    v: '0.9.194', date: '2026-11-11',
    ar: {"news": ["استلام الطلبية: يكتب الكاشير درجة حرارة المنتجات عند الوصول مع الكميات، وتظهر في سجل الصرف والتسليم بجانب حرارة المغادرة."], "todo": "الكاشير: عند تأكيد استلام الطلبية اكتب درجة حرارة المنتجات عند الوصول."},
    en: {"news": ["Receiving an order: the cashier writes the temperature of the products on arrival with the quantities, shown in the dispatching record beside the temperature when leaving."], "todo": "Cashiers: when confirming an order received, write the temperature of the products on arrival."},
  },
  {
    v: '0.9.193', date: '2026-11-11',
    ar: {"news": ["مدة صلاحية المنتج النهائي: خانة جديدة بجانب سعره. عند كل إنتاج يُحسب تاريخ الانتهاء تلقائيًا من يوم الإنتاج وهذه المدة، ويظهر في سجل الصرف والتسليم وفي تقارير الصلاحية."], "admin": "اكتب مدة الصلاحية بالأيام لكل منتج نهائي في شاشة المواد. من يعدّل السعر يعدّل المدة."},
    en: {"news": ["Final product shelf life: a new field beside its price. At each production the expiry is worked out from the production day and this shelf life, and shows in the dispatching record and the expiry reports."], "admin": "Write the shelf life in days for each final product in the materials screen. Whoever sets the price sets it."},
  },
  {
    v: '0.9.192', date: '2026-11-11',
    ar: {"news": ["الرحلات: يختار مسؤول التوزيع المركبة عند تجهيز الرحلة. تظهر مركبة السائق تلقائيًا ويمكن تغييرها."]},
    en: {"news": ["Trips: distribution chooses the vehicle when making the trip. The driver’s vehicle is filled in and can be changed."]},
  },
  {
    v: '0.9.191', date: '2026-11-11',
    ar: {"news": ["سجل صرف وتسليم المنتجات لسلامة الغذاء، في التقارير: لكل منتج حُمّل في رحلة التاريخ ووقت التحميل ورقم التشغيلة وتاريخ الإنتاج والكمية والفرع والمركبة والسائق ودرجة الحرارة ووقت المغادرة والمستلم ومسؤول التسليم، ويُصدَّر PDF أو Excel. ويراجع مسؤول الجودة كل يوم: نعم أو لا مع ملاحظة."], "todo": "السائق: بعد تحميل كل طلبيات الرحلة اكتب رقم المركبة ودرجة حرارة المنتجات واضغط «انطلقت»، ثم سلّم. رقم المركبة يُحفظ للرحلات التالية.", "admin": "يمكن كتابة رقم مركبة كل سائق في شاشة المستخدمين. المستخدمون بصلاحيات مخصصة يحتاجون تفعيل «سجل صرف وتسليم المنتجات» في التقارير، و«مراجعة سجل صرف وتسليم المنتجات» تحت سجل التشغيلات."},
    en: {"news": ["The dispatching and delivery record for food safety, in the reports: for each product loaded on a trip, the date and loading time, batch number, production date, quantity, branch, vehicle, driver, temperature, departure time, recipient and who handed it over, saved as PDF or Excel. The quality officer reviews each day: yes or no, with a note."], "todo": "Drivers: once every order of the trip is loaded, write the vehicle number and the temperature of the products and press \"Leaving\", then deliver. The vehicle number is kept for the next trips.", "admin": "Each driver’s vehicle number can be written in the users screen. Users with custom permissions need \"Dispatching and delivery record\" ticked under reports, and \"Review the dispatching and delivery record\" under batch records."},
  },
  {
    v: '0.9.190', date: '2026-11-10',
    ar: { news: ['المواد: خانة البحث تأخذ السطر كله بجانب فلتر القسم، والأزرار في سطر تحتها.'] },
    en: { news: ['Materials: the search takes the whole line beside the department filter, with the buttons on the line under it.'] },
  },
  {
    v: '0.9.189', date: '2026-11-10',
    ar: { news: ['الاستلام بلا خانة إضافية: سجل التشغيلات يستعمل رقم الفاتورة رقمًا لتشغيلة المورد.'] },
    en: { news: ['Receiving without an extra field: the batch records use the invoice number as the supplier lot.'] },
  },
  {
    v: '0.9.188', date: '2026-11-10',
    ar: { news: ["سلامة الغذاء: دور جديد \"سلامة الغذاء\" يتابع الإنتاج وصلاحية المواد ولا يعدّل المخزون. كل إنتاج يأخذ رقم تشغيلة (مثل B-2026-1110-01)، وشاشة \"سجل التشغيلات\" تعرض لكل تشغيلة المواد التي دخلتها (من وصفة المنتج، أو مما صُرف لقسمه يوم الإنتاج حتى تكتمل الوصفات) ودفعاتها: المورد ورقم التشغيلة وتاريخ الاستلام والصلاحية. يكمل المسؤول الوردية والأوقات والتحقق ويطبعه بتصميم سجل المصنع. وفي الاستلام خانة اختيارية \"رقم تشغيلة المورد\"."] },
    en: { news: ["Food safety: a new \"Food safety\" role follows production and the expiry of materials, changing no stock. Every production gets a batch number (like B-2026-1110-01), and the \"Batch records\" screen shows for each batch the materials that went into it (from the product recipe, or what was issued to its department that day until the recipes are in) and their lots: supplier, lot number, date received and expiry. The officer completes the shift, the times and the checks and prints it in the factory form. Receiving has an optional \"Supplier lot No.\" field."] },
  },
  {
    v: '0.9.187', date: '2026-11-10',
    ar: { news: ['الدليل كله بالإنجليزية أيضًا: الكاشير، وم.التوزيع، وأمين المخزن، ومدير الفروع، والمدير العام، والمدير، والتقارير، والمصطلحات، إلى جانب ما تُرجم من قبل.'] },
    en: { news: ['The whole guide is in English too: cashier, distribution, storekeeper, branch manager, general manager, admin, reports and terms, with the chapters translated before.'] },
  },
  {
    v: '0.9.186', date: '2026-11-09',
    ar: { news: ['الدليل: شرح الشاشة التي فتحته منها يظهر أولًا في إطار مميز، ثم فصول دورك، والأساسيات ودورة الطلبية والتقارير والمصطلحات في الآخر.'] },
    en: { news: ['The guide: the screen you opened it from comes first, in a framed box, then the chapters of your role, and the basics, the order cycle, reports and terms last.'] },
  },
  {
    v: '0.9.185', date: '2026-11-09',
    ar: { news: ['الدليل: زر "؟" يفتحه، وداخله يصير "✕" فيعيدك إلى الشاشة التي كنت فيها.'] },
    en: { news: ['The guide: "?" opens it, and inside it the button becomes "✕" and takes you back to the screen you were on.'] },
  },
  {
    v: '0.9.184', date: '2026-11-09',
    ar: { news: ["الدليل داخل التطبيق: صفحة \"الدليل\" تعرض شرح شاشات دورك وعملك اليومي، مع بحث. وزر \"؟\" أعلى كل شاشة يفتح الفصل الذي يشرحها. بالإنجليزية: الأساسيات ودورة الطلبية والسائق والأقسام المنتجة والمحاسب والمشتريات، وبقية الفصول تظهر بالعربية حتى تُترجم."] },
    en: { news: ["The guide inside the app: a \"Guide\" page explains your role's screens and daily work, with a search, and the \"?\" at the top of every screen opens the chapter for it. In English: the basics, the order cycle, the driver, the producing departments, the accountant and purchasing; the other chapters show in Arabic until translated."] },
  },
  {
    v: '0.9.183', date: '2026-11-09',
    ar: { news: ['المرتجعات: بعد تثبيت القرار أو تأكيد الاستلام تتحدّث القائمة وحدها حالما يصل إلى الخادم، فلا يبقى "قيد الإرسال…" ظاهرًا.'] },
    en: { news: ['Returns: after a decision or a confirmation the list refreshes by itself once the server has it, so "Sending…" no longer stays on.'] },
  },
  {
    v: '0.9.182', date: '2026-11-09',
    ar: { news: ['على الهاتف: بطاقة الرحلة عند السائق لا تخرج عن الشاشة، وأزرار الفترة في "فروعي" صارت مقروءة.'] },
    en: { news: ['On the phone: the trip card stays inside the screen for the driver, and the period buttons in "My branches" are readable.'] },
  },
  {
    v: '0.9.181', date: '2026-11-09',
    ar: { news: ['على الهاتف: التبويبات الكثيرة (مثل اعتماد الطلبيات) تنزل إلى سطر ثانٍ بدل أن تدفع الصفحة خارج الشاشة.'] },
    en: { news: ['On the phone: many tabs (like Approve orders) go on to a second line instead of pushing the page off the screen.'] },
  },
  {
    v: '0.9.180', date: '2026-11-09',
    ar: { news: ["المرتجعات: الكاشير يختار وجهة المرتجع (المصنع أو سلوى). مرتجع سلوى يقرر فيه مدير فرعها، وما يصلح يعود إلى رصيدها فورًا. ومرتجع المصنع الذي يقرر مدير الإنتاج أنه يصلح لا يدخل الرصيد حتى يؤكد أمين المخزن ما وصل فعلًا (تبويب \"للاستلام في المخزن\")، والنقص يحتاج سببًا ويصل خبره لمن قرر."] },
    en: { news: ["Returns: the cashier chooses where the return goes (the factory or Salwa). Salwa returns are decided by its branch manager, and what is fit is back in its stock at once. A factory return the production manager finds fit enters the stock only when the storekeeper confirms what came in (\"To take into the store\" tab); a shortfall needs a reason and is reported to whoever decided."] },
  },
  {
    v: '0.9.179', date: '2026-11-09',
    ar: { news: ['استلام البضاعة: خانة أمر الشراء تعرض أولًا أوامر المورد التي فيها المادة المختارة، مع الكمية المطلوبة والمتبقي منها، ولا تعرض الأوامر التي استُلمت كل موادها.'] },
    en: { news: ['Receiving: the purchase order field lists first the supplier orders that hold the chosen item, with the quantity ordered and what is left, and no longer offers orders received in full.'] },
  },
  {
    v: '0.9.178', date: '2026-11-09',
    ar: { news: ['الوصفات: خانة المنتج تقترح أسماء المنتجات النهائية، فتُربط الوصفة بمنتجها دون خطأ في الاسم.'] },
    en: { news: ['Recipes: the product field offers the names of the final products, so a recipe is linked to its product without a mistyped name.'] },
  },
  {
    v: '0.9.176', date: '2026-11-08',
    ar: { news: ["الوصفات: خيار \"للتكلفة فقط\". الوصفة تحسب تكلفة المنتج (مثل سمنة العكر: نسبة الحيواني × سعره + نسبة النباتي × سعره) من آخر سعر شراء لكل مادة، ولا يُخصم شيء من المخزن عند الإنتاج. في نافذة المنتج يظهر \"التكلفة حسب الوصفة\" بتفصيلها وزر \"اعتمادها سعرًا\"، وفي الرئيسية يُنبَّه المدير إذا صارت التكلفة أعلى من السعر بعد شراء جديد."] },
    en: { news: ["Recipes: a \"For the cost only\" option. The recipe prices the product (like Al Aker ghee: animal share \u00d7 its price + vegetable share \u00d7 its price) from the latest purchase price of each material, and producing it takes nothing from the stores. The product window shows \"Cost from the recipe\" with its detail and a \"Use it as the price\" button; the admin's home tells when a new purchase makes the cost pass the price."] },
  },
  {
    v: '0.9.175', date: '2026-11-08',
    ar: { news: ['المستخدمون: فلترة حسب الدور (مع عدد كل دور) وبحث بالاسم.'] },
    en: { news: ['Users: filter by role (with how many in each) and search by name.'] },
  },
  {
    v: '0.9.174', date: '2026-11-08',
    ar: { news: ['طلبيات سلوى: الرمز في أول الرقم، مثل S-O00022.'] },
    en: { news: ['Salwa orders: the mark comes first, like S-O00022.'] },
  },
  {
    v: '0.9.173', date: '2026-11-08',
    ar: { news: ['الإنتاج: بعد "تأكيد الإنتاج" تفرغ خانتا المنتج والكمية معًا، فيظهر أن التسجيل تم.'] },
    en: { news: ['Production: after "Confirm production" both the product and the quantity are emptied, so it is clear it was recorded.'] },
  },
  {
    v: '0.9.172', date: '2026-11-08',
    ar: { news: ["\"لم تُرسل (مرتجع)\" في تجهيز الطلبيات يظهر فقط ما دامت البضاعة عند م.التوزيع، ويختفي بعد تحميلها مع السائق أو لطلبيات سلوى. وطلبية من أصناف سلوى فقط تأخذ هي أيضًا الرمز -S."] },
    en: { news: ["\"Not sent (return)\" in Prepare orders shows only while the goods are still with distribution; it goes once they are loaded with the driver, and for Salwa orders. An order of Salwa products only also takes the -S mark."] },
  },
  {
    v: '0.9.171', date: '2026-11-08',
    ar: { news: ["توصيل سلوى المباشر: عند إرسال الطلبية تنفصل سطور أصناف سلوى تلقائيًا في طلبية مرتبطة (رقمها مثل 1045-S)، معتمدة فورًا، تذهب مباشرة إلى سلوى. في \"تجهيز الطلبيات\" يكتب مدير سلوى أو كاشيرها الكميات (ويعدّلها إن لزم) ثم يضغط \"تسليم للسائق\" ويختار السائق الموجود: تُنشأ الرحلة محمَّلة دون م.التوزيع. ثم يوصلها السائق ويستلمها المحل كالعادة. م.التوزيع يراها في المتابعة فقط."] },
    en: { news: ["Salwa direct delivery: when an order is sent, the lines of Salwa products leave it in a linked order (No. like 1045-S), approved at once, straight to Salwa. In \"Prepare orders\" Salwa's manager or cashier writes the quantities (changing them if needed) and presses \"Give to the driver\", choosing the driver who is there: the trip is made, loaded, without distribution. The driver delivers and the shop receives as usual. Distribution sees it in the follow-up only."] },
  },
  {
    v: '0.9.170', date: '2026-11-07',
    ar: { news: ["إنتاج سلوى: كاشير المحل الذي يعمل فيه القسم يستطيع أيضًا تسليم سطوره للسائق من \"تجهيز الطلبيات\" (لا يرى غيرها)، إلى جانب مدير الفرع."] },
    en: { news: ["Salwa production: the cashier of the shop where the department works can also hand its lines to the driver from \"Prepare orders\" (and sees no others), as well as the branch manager."] },
  },
  {
    v: '0.9.169', date: '2026-11-07',
    ar: { news: ["مدير الفرع يستطيع أيضًا أن يكون مسؤول قسم يعمل في فرعه (مثل إنتاج سلوى): يُختار له القسم في شاشة المستخدمين، فيستلم سطور الطلبيات ويسجّل إنتاجها ويسلّمها للسائق."] },
    en: { news: ["A branch manager may also head a department working in their branch (like Salwa production): choose it in Users, and they get its order lines, record its production and hand it to the driver."] },
  },
  {
    v: '0.9.168', date: '2026-11-07',
    ar: { news: ["إنتاج سلوى: للقسم المنتج خانة \"مكان القسم\" (المصنع أو محل). قسم يعمل في محل، مثل إنتاج سلوى، تُربط به أصنافه، فيطلبها المحل في طلبيته العادية، ويجهّزها رئيس القسم في سلوى. وتظهر سطوره لـ م.التوزيع وفي حمولة السائق تحت \"يُستلم من سلوى\"."] },
    en: { news: ["Salwa production: a producing department has \"Where it works\" (the factory or a shop). A department working in a shop, like Salwa production, has its products; shops order them in their usual order, its head prepares them there, and its lines show to distribution and in the driver's load as \"Picked up at Salwa\"."] },
  },
  {
    v: '0.9.167', date: '2026-11-07',
    ar: { news: ["مدير الفروع: دور جديد يُربط بفرع أو أكثر في شاشة المستخدمين. شاشة \"فروعي\" تعرض لفروعه الطلبيات وتأخرها، ونوبات الكاشير وفروق المقبوضات، ويوميات المبيعات، والمرتجعات وما استُلم ناقصًا. لا يعتمد شيئًا، ويستطيع إضافة ملاحظة على طلبية (تظهر عند م.التوزيع والكاشير) أو على يومية مبيعات (تظهر عند المحاسب). وتصله تنبيهات فروعه: نقص الاستلام، والمرتجعات، ونوبة أُغلقت دون مبلغ، وفرق المقبوضات."] },
    en: { news: ["Branch manager: a new role linked to one or more branches in Users. The \"My branches\" screen shows their orders and how late they are, the cashiers' shifts and takings differences, the daily sales sheets, returns and what was received short. They approve nothing and may add a note to an order (seen by distribution and the cashier) or to a daily sales sheet (seen by the accountant). They are told of their branches' short receipts, returns, shifts closed without an amount and takings differences."] },
  },
  {
    v: '0.9.166', date: '2026-11-07',
    ar: { news: ["الأطراف: نوع جديد \"خاص\" لصاحب المصنع ومصانعه الأخرى. يُصرف لها ويُرتجع منها كالأقسام، وتظهر في تقارير الاستهلاك، ولا تدخل في دورة الطلبيات ولا الكاشير ولا الحسابات. يحوّل المدير القسم إليها من نافذة تعديله."] },
    en: { news: ["Parties: a new kind \"Special\" for the factory owner and his other factories. Issued to and returned from like departments, shown in the consumption reports, outside the shop-order cycle, cashiers and accounts. The admin turns a department into one from its edit window."] },
  },
  {
    v: '0.9.164', date: '2026-11-07',
    ar: { news: ['الموردون والأقسام: خيار "إظهار غير النشطة" كما في المواد؛ غير النشطة مخفية حتى تختاره.'] },
    en: { news: ['Suppliers & departments: a "Show inactive" option as in Materials; inactive ones are hidden until it is ticked.'] },
  },
  {
    v: '0.9.163', date: '2026-11-07',
    ar: { news: ['الأطراف: المدير يستطيع تحويل قسم إلى محل (أو العكس) من نافذة تعديله، فيبقى رقمه وكل صرفياته. المحلات تظهر في شاشة الصرف وفي تقارير استهلاك الأقسام.'] },
    en: { news: ['Parties: the admin can turn a department into a shop (or back) from its edit window; its ID and every issue stay. Shops appear in the issue screen and in the department consumption reports.'] },
  },
  {
    v: '0.9.162', date: '2026-11-07',
    ar: { news: ['المستخدمون: إضافة كاشير لا تطلب المحل بعد الآن؛ الكاشير يختار محله عند فتح النوبة.'] },
    en: { news: ['Users: adding a cashier no longer asks for the shop; the cashier chooses it when opening the shift.'] },
  },
  {
    v: '0.9.161', date: '2026-11-07',
    ar: { news: ['المواد: خانة "كل الأقسام" فيها أيضًا المخازن الأربعة (المبرَّدة، الجافة، التغليف، التنظيف) لعرض موادها وطباعة قائمتها.'] },
    en: { news: ['Materials: the "All departments" filter also lists the four stores (chilled, dry, packaging, cleaning), to show and print their materials.'] },
  },
  {
    v: '0.9.160', date: '2026-11-07',
    ar: { news: ['استيراد المنتجات: عمود اختياري old_name لتغيير اسم منتج موجود دون إنشاء منتج مكرر (يبقى رقمه وتاريخه، والاسم القديم يُحفظ). ويقرأ أيضًا الملف المفصول بعلامات Tab من Excel.'] },
    en: { news: ['Import products: an optional old_name column renames an existing product instead of making a duplicate (its ID and history stay, the old name is kept). Tab-separated files from Excel are read too.'] },
  },
  {
    v: '0.9.159', date: '2026-11-07',
    ar: { news: ['استيراد المنتجات والأسماء العربية: يقرأ ملف CSV المحفوظ من Excel بالعربية كما هو، فلا تظهر الحروف العربية مشوّهة.'] },
    en: { news: ['Importing products and Arabic names: a CSV file saved by Excel in Arabic is read as it is, so Arabic letters are no longer garbled.'] },
  },
  {
    v: '0.9.158', date: '2026-11-06',
    ar: { news: ['طباعة قائمة الأسعار: تختار قبلها الأعمدة التي تُطبع (الرقم، الاسم الإنجليزي، الاسم العربي، الوحدة، السعر)، ويُحفظ اختيارك.'] },
    en: { news: ['Printing the price list: choose the columns first (ID, English name, Arabic name, unit, price); your choice is kept.'] },
  },
  {
    v: '0.9.157', date: '2026-11-06',
    ar: { news: ['المواد: عمود "السعر" بدل الحد الأدنى في القائمة، وزر "طباعة قائمة الأسعار" للقسم المختار (أو لكل الأقسام).'] },
    en: { news: ['Materials: a Price column in place of the minimum in the list, and a "Print the price list" button for the department chosen (or every department).'] },
  },
  {
    v: '0.9.156', date: '2026-11-05',
    ar: { news: ['استيراد المنتجات: القسم يُعرف بأي طريقة كُتب بها ("Kunafa" أو "الكنافة" أو "Section (الكنافة) Kunafa")، فيذهب المنتج إلى القسم الموجود ولا يُنشأ قسم مكرر. المعاينة تُظهر القسم الذي طابقه برقمه.'] },
    en: { news: ['Import products: a department is recognised however it is written ("Kunafa", "الكنافة" or "Section (الكنافة) Kunafa"), so the product goes to the existing one and no duplicate is made. The preview shows the department matched, with its ID.'] },
  },
  {
    v: '0.9.155', date: '2026-11-05',
    ar: { news: ['المواد: زر "استيراد المنتجات" للمدير، يقرأ قائمة أسعار (ملف CSV: القسم، الاسم، الاسم العربي، الوحدة، السعر) ويعرض قبل الحفظ ما سيُضاف وما سيُحدّث وما يُترك، ثم يحفظها دفعة واحدة. القسم غير الموجود يُنشأ قسمًا منتجًا، والاسم الذي لمادة خام لا يتحول إلى منتج.'] },
    en: { news: ['Materials: an "Import products" button for the admin reads a price list (a CSV file: department, name, Arabic name, unit, price), shows what will be added, updated or left out, then saves it at once. A missing department is created as a producing one; a name used by a raw material is never turned into a product.'] },
  },
  {
    v: '0.9.154', date: '2026-11-05',
    ar: { news: ['اعتماد الطلبيات: تبويب "المتابعة" بكل طلبية من إرسالها حتى فوترتها، بمراحلها ومدة مرحلتها ولون التأخر، ورقم المتأخرة على التبويب والقائمة. والكاشير: عند الخروج ونوبته مفتوحة يُطلب منه إنهاؤها بالمبلغ، والكاشير التالي يستطيع استلام محل تُرك مفتوحًا، فتُغلق النوبة دون مبلغ ويكملها المحاسب.'] },
    en: { news: ['Approve orders: a Follow-up tab with every order from sending to its invoice, its stage, how long it has been there and a colour when late, with the number of late ones on the tab and the menu. The cashier: signing out with a shift open asks to end it with its amount; the next cashier can take over a shop left open, its shift closing without an amount for the accountant to complete.'] },
  },
  {
    v: '0.9.153', date: '2026-11-05',
    ar: { news: ['الحسابات: تاريخ بداية للحسابات (يوم التثبيت افتراضيًا)، وتبويب "الرصيد الافتتاحي" يكتب فيه المحاسب ما علينا لكل مورد وما عند كل محل في ذلك اليوم. ما قبل البداية لا يُحسب، فتبدأ الأرصدة من صفر حتى يُكتب الافتتاحي.'] },
    en: { news: ['Accounts: a day the accounts start (the install day by default), and an Opening balances tab where the accountant writes what was owed to each supplier and held by each shop that day. What came before is not counted, so balances start at zero until an opening balance is written.'] },
  },
  {
    v: '0.9.152', date: '2026-11-05',
    ar: { news: ['لوحة المدير العام: شاشة قراءة فقط بدور "مدير عام"، في سبعة تبويبات (نظرة عامة، المبيعات، الربحية، المخزون، الخسائر، الموردون، الخدمة)، لكل فترة مقارنة بالفترة التي قبلها، مع رسوم وطباعة.'] },
    en: { news: ['The general manager screen: read only, with a General manager role, in seven tabs (overview, sales, profitability, stock, losses, suppliers, service), each period against the one before, with charts and print.'] },
  },
  {
    v: '0.9.151', date: '2026-11-05',
    ar: { news: ['المواد والموردون: نافذة الحفظ تُغلق حالما يحفظ الخادم، وتُقرأ البيانات من جديد في الخلفية بدل انتظار طلب ثانٍ بطيء.'] },
    en: { news: ['Items and suppliers: the save window closes as soon as the server has saved; the data is read again in the background instead of waiting for a second slow request.'] },
  },
  {
    v: '0.9.150', date: '2026-11-05',
    ar: { news: ['القسم الإنتاجي: إن لم يكفِ رصيد منتج القسم للطلبيات يظهر الرقم على "الإنتاج" والإشعار "إنتاج مطلوب"، وبعد الإنتاج ينتقل الرقم إلى "تجهيز الطلبيات" مع إشعار "جاهز للتجهيز".'] },
    en: { news: ['Producing departments: when a department product\u2019s stock does not cover the orders, the number shows on Production with a Production needed message; once made, the number moves to Prepare orders with a Ready to prepare message.'] },
  },
  {
    v: '0.9.149', date: '2026-11-04',
    ar: { news: ['الإنتاج: المنتجات التي تنتظرها طلبيات المحلات تظهر أولًا في خانة "المنتج" لكل قسم، مع الكمية الناقصة (المطلوب ناقص الرصيد). واختيار منتج منها يملأ "الكمية" بها.'] },
    en: { news: ['Production: the products the shop orders wait for come first in Product for each department, with the quantity still to make (ordered less stock); choosing one fills Quantity with it.'] },
  },
  {
    v: '0.9.148', date: '2026-11-04',
    ar: { news: ['اعتماد أوامر الشراء والصندوق، وإرسال المرتجع وقراره، فورية وتُرسل في الخلفية. وأرصدة الحسابات تُحسب بمرور واحد على الحركات بدل مرور لكل مورد، فصار تحميلها أسرع بكثير.'] },
    en: { news: ['Approving LPOs and cash sheets, sending a return and deciding it are immediate and sent in the background. The account balances read the movements once instead of once per supplier, so they load much faster.'] },
  },
  {
    v: '0.9.147', date: '2026-11-04',
    ar: { news: ['الرحلات: إنشاء الرحلة وتحميل السائق وتسليمه وإلغاء الرحلة فورية وتُرسل في الخلفية، ونموذج "رحلة جديدة" يفتح فورًا بما كان آخر مرة.'] },
    en: { news: ['Trips: creating a trip, the driver loading and delivering, and cancelling are immediate and sent in the background; the New trip form opens at once with what was there last time.'] },
  },
  {
    v: '0.9.146', date: '2026-11-04',
    ar: { news: ['تجهيز الطلبيات: تظهر الأسطر فورًا من آخر مرة ثم تُحدَّث في الخلفية، ولا تُعاد رسم الصفحة بعد التسليم للتوزيع إلا إن تغيّرت الأسطر، ويبقى موضع التمرير.'] },
    en: { news: ['Prepare orders: the lines show at once from last time and are checked in the background; after handing to distribution the page is drawn again only if the lines changed, and the scroll stays.'] },
  },
  {
    v: '0.9.145', date: '2026-11-04',
    ar: { news: ['الطلبيات: الاعتماد والرفض والتوجيه وإغلاق الناقص واعتماد الفرق والاستلام والإلغاء فورية، وتُرسل في الخلفية. البطاقة تقول "يُرسل" حتى تصل، ولا تعرض أزرارها مرة ثانية.'] },
    en: { news: ['Orders: approve, reject, route, close the short, accept the difference, receive and cancel are immediate and sent in the background. The card says sending until it arrives and offers no button twice.'] },
  },
  {
    v: '0.9.144', date: '2026-11-04',
    ar: { news: ['طلبيتي: الإرسال والحفظ فوريان، والطلبية تُرسل إلى الخادم في الخلفية (وتنتظر الاتصال إن انقطع). تظهر "طلبية في الطريق" حتى تصل.'] },
    en: { news: ['My order: sending and saving are immediate; the order goes to the server in the background (and waits for the connection if it is lost). An on-the-way note shows until it arrives.'] },
  },
  {
    v: '0.9.143', date: '2026-11-04',
    ar: { news: ['سرعة: إشعارات الهاتف تُرسل بعد الرد على الحفظ في طلب ثانٍ، فلا ينتظرها من يحفظ. وإضافة سطر إلى سجل التدقيق أو جدول طويل لم تعد تقرأ الجدول كله.'] },
    en: { news: ['Speed: phone messages go out after the save has answered, in a second request, so the person saving does not wait for them. Adding a row to the audit log or a long sheet no longer reads the whole sheet.'] },
  },
  {
    v: '0.9.142', date: '2026-11-04',
    ar: { news: ['سرعة: الحفظ يكتب تغييراته دفعة واحدة في آخر العملية بدل كتابة كل سطر وحده، ولا يعيد قراءة الجداول تحت القفل إن لم يكتب أحد. والبحث في الجداول بفهرس، فصار تحميل البيانات وقائمة الطلبيات أسرع بكثير.'] },
    en: { news: ['Speed: a save writes its changes together at the end instead of one row at a time, and does not read the sheets again under the lock when nobody wrote. Lookups use an index, so loading the data and the orders list are much faster.'] },
  },
  {
    v: '0.9.141', date: '2026-11-04',
    ar: { news: ['لوحة التحكم: "مقبوضات اليوم" صارت خانة مستقلة في شجرة الصلاحيات (لوحة التحكم ← مقبوضات اليوم للمحلات)، للمدير فقط افتراضيًا، فلا تظهر لأمناء المخازن.'] },
    en: { news: ['Dashboard: Today’s takings is its own tick in the permission tree (Dashboard → Shops’ takings of the day), the admin only by default, so storekeepers no longer see it.'] },
  },
  {
    v: '0.9.140', date: '2026-11-04',
    ar: { news: ['نافذة تأكيد إرسال الطلبية: الأسطر مجمّعة حسب القسم ثم المخزن ثم المنتجات الخاصة، مع عدد كل مجموعة.'] },
    en: { news: ['The order send window: lines grouped by department, then store, then special products, with the count of each.'] },
  },
  {
    v: '0.9.139', date: '2026-11-04',
    ar: { news: ['طلبيتي: لا إرسال ولا حفظ إن بقيت مادة أو كمية مكتوبة لم تُضف، ويومض زر "إضافة إلى الإذن". ونافذة الإرسال تعرض أسطر الطلبية لمراجعتها قبل التأكيد.'] },
    en: { news: ['My order: nothing is sent or saved while an item or quantity is typed and not added; the Add button flashes. The send window lists the lines to check before confirming.'] },
  },
  {
    v: '0.9.138', date: '2026-11-04',
    ar: { news: ['الحسابات: "دفعة جديدة" للموردين فقط. وكشف حساب المحل يُبنى وحده: الفواتير عليه، ويومية المبيعات المعتمدة له، فالرصيد ما استلمه المحل ولم يقابله بيع.'] },
    en: { news: ['Accounts: New payment is for suppliers only. A shop statement builds itself: invoices against its approved daily sales, so the balance is what it received and has not sold.'] },
  },
  {
    v: '0.9.137', date: '2026-11-04',
    ar: { news: ['شجرة الصلاحيات: الحسابات صارت تبويبًا تبويبًا (الأرصدة، كشف حساب، دفعة جديدة، مطابقة أوامر الشراء، مقبوضات النوبات، يومية المبيعات)، لكل منها خانته.'] },
    en: { news: ['Permission tree: Accounts by tab (balances, statement, new payment, purchase orders matched, shift takings, daily sales), each with its own tick.'] },
  },
  {
    v: '0.9.136', date: '2026-11-04',
    ar: { news: ['مقبوضات النوبات: إن اختلف المستلم عن المصرّح به يكتب المحاسب "الإجراء المتخذ" (إلزامي). والمدير يرى "فروق المقبوضات" بإجراءاتها في تبويب المقبوضات، ورقمًا في قراراتك لكل فرق جديد حتى يطّلع عليه.'] },
    en: { news: ['Shift takings: when received differs from declared, the accountant writes the action taken (required). The admin sees Takings differences with their actions in the takings tab, and a number in Your decisions for each new one until looked at.'] },
  },
  {
    v: '0.9.135', date: '2026-11-04',
    ar: { news: ['يومية المبيعات: المحلات وإعداد القنوات تنطوي، وخانة النقد بشكل بقية الخانات. واليوميات للاعتماد في جدول واحد: المحلات في الأسطر والقنوات في الأعمدة، مع الإجمالي وزر اعتماد الكل.'] },
    en: { news: ['Daily sales: the shops and the channels settings fold, and the cash field looks like the others. The sheets to approve in one table: shops in rows, channels in columns, with totals and Approve all.'] },
  },
  {
    v: '0.9.134', date: '2026-11-04',
    ar: { news: ['يومية المبيعات في الحسابات: لكل محل ويوم النقد من النوبات، والبطاقة والتطبيقات يكتبها المحاسب، ثم يرسلها للمدير فيعتمدها أو يعيدها. القنوات تُضبط في شاشة المستخدمين (qlub للؤلؤة وحدها). وتقرير "المبيعات حسب القناة"، والهامش ولوحة التحكم يقرآن اليومية.'] },
    en: { news: ['Daily sales sheet in Accounts: per shop and day, cash from the shifts, card and apps typed by the accountant, sent to the admin to approve or return. Channels set in the users screen (qlub for the Pearl only). A Sales by channel report; margin and dashboard read the sheet.'] },
  },
  {
    v: '0.9.133', date: '2026-11-04',
    ar: { news: ['إصلاح: بعد كل تحديث للتطبيق تُقرأ الصلاحيات من جديد، فتظهر الشاشات والتبويبات الجديدة دون انتظار تغيّر في البيانات.'] },
    en: { news: ['Fix: after each app update the permissions are read again, so new screens and tabs show without waiting for a data change.'] },
  },
  {
    v: '0.9.132', date: '2026-11-04',
    ar: { news: ['الحسابات: عمود الطرف صار "المورد / المحل" بدل "المورد / القسم".'] },
    en: { news: ['Accounts: the party column reads Supplier / shop.'] },
  },
  {
    v: '0.9.131', date: '2026-11-04',
    ar: { news: ['تقرير التكلفة والهامش: لكل محل مقبوضاته في الفترة والفرق بينها وبين ما فوتر له. ولوحة التحكم: بطاقة مقبوضات اليوم لكل محل، مع النوبات المفتوحة.'] },
    en: { news: ['Cost and margin report: each shop with its takings in the period and the difference against what it was invoiced. The dashboard: a card of today\u2019s takings per shop, with the shifts still open.'] },
  },
  {
    v: '0.9.130', date: '2026-11-04',
    ar: { news: ['مقبوضات النوبات: في شاشة الحسابات تبويب جديد، يستلم فيه المحاسب نقد كل نوبة مغلقة ويكتب ما استلمه فيظهر الفرق. وتقرير جديد "مقبوضات المحلات" لكل يوم ومحل وكاشير.'] },
    en: { news: ['Shift takings: a new tab in Accounts where the accountant receives the cash of each closed shift; the difference shows. A new report, Shop takings, per day, shop and cashier.'] },
  },
  {
    v: '0.9.129', date: '2026-11-04',
    ar: { news: ['الكاشير: عند إنهاء النوبة يكتب المبلغ المحصّل فيها (وملاحظة)، ويُحفظ لكل نوبة. والشاشة الرئيسية للمدير: "قراراتك" و"عمل الفريق" في إطارين منفصلين.'] },
    en: { news: ['The cashier: ending a shift asks the amount collected in it (and a note), kept for each shift. The admin home: Your decisions and Team work in two separate frames.'] },
  },
  {
    v: '0.9.128', date: '2026-11-04',
    ar: { news: ['المدير: رقم الإصدار وتغيير اللغة وتسجيل الخروج على الشريط العلوي في كل الشاشات.'] },
    en: { news: ['The admin: the version, the language and sign out on the top bar of every screen.'] },
  },
  {
    v: '0.9.127', date: '2026-11-04',
    ar: { news: ['"قراراتك" تُحسب من صلاحية الاعتماد نفسها (أوامر الشراء، الصندوق، الجرد، الطلبيات الخاصة) لا من الشاشة. وخانة "حساب المطوّر" في شاشة المستخدمين: يرى كل شيء ولا تُعرض عليه القرارات ولا تصله إشعارات الأدوار.'] },
    en: { news: ['Your decisions are counted by the approval itself (purchase orders, cash, stock counts, special orders), not by the screen. A Developer account tick in the users screen: sees everything, is shown no decisions and gets no role messages.'] },
  },
  {
    v: '0.9.126', date: '2026-11-04',
    ar: { news: ['إصلاح: "قراراتك" و"عمل الفريق" في الشاشة الرئيسية للمدير كانا يعرضان نصًا خاطئًا بدل الأسماء والأرقام.'] },
    en: { news: ['Fix: Your decisions and Team work on the admin home screen showed wrong text instead of the names and numbers.'] },
  },
  {
    v: '0.9.125', date: '2026-11-04',
    ar: { news: ['الشاشة الرئيسية للمدير: "بانتظارك" صار قسمين: "قراراتك" لما لا يقرره غيرك، و"عمل الفريق" سطر أرقام لما ينتظر مستخدمين آخرين.'] },
    en: { news: ['The admin home screen: Waiting for you is now two parts: Your decisions, for what nobody else decides, and Team work, a line of numbers for what waits for other users.'] },
  },
  {
    v: '0.9.124', date: '2026-11-04',
    ar: { news: ['الشاشة الرئيسية للمدير: "بانتظارك" في الأعلى بالشاشات التي عليها رقم، ثم المفضلة (النجمة على كل شاشة، حتى 6)، ثم خمس مجموعات قابلة للطي: المخازن، دورة الطلبيات، المشتريات والمالية، المتابعة، الإدارة. والقائمة الجانبية بالمجموعات نفسها.'] },
    en: { news: ['The admin home screen: Waiting for you at the top with the screens that have a number, then favourites (the star on each screen, up to 6), then five folding groups: stores, order cycle, purchasing and finance, follow-up, admin. The side menu uses the same groups.'] },
  },
  {
    v: '0.9.123', date: '2026-11-04',
    ar: { news: ['التقارير تتبع لغة الشاشة: بالعربية العنوان والأعمدة والكلمات الثابتة وأسماء الأصناف، في المعاينة والطباعة وExcel وواتساب، من اليمين إلى اليسار.'] },
    en: { news: ['Reports follow the screen language: in Arabic the title, columns, fixed words and item names, in the preview, print, Excel and WhatsApp, right to left.'] },
  },
  {
    v: '0.9.122', date: '2026-11-03',
    ar: { news: ['الاستلام: خانة "أمر الشراء (اختياري)" تعرض أوامر الشراء المعتمدة للمورد المختار، فتصير مطابقة أوامر الشراء في الحسابات دقيقة لكل استلام يحمل رقمه.'] },
    en: { news: ['Receiving: a Purchase order (optional) field lists the approved LPOs of the chosen supplier, so the purchase order matching in Accounts is exact for each receipt that names it.'] },
  },
  {
    v: '0.9.121', date: '2026-11-03',
    ar: { news: ['للمحاسب: إقفال الفترة حتى تاريخ (في شاشة المستخدمين)، وتقرير قيمة المخزون في تاريخ، وتقرير التكلفة والهامش، وتقرير الخسائر يضم المرتجعات التالفة والمنتهية والضائع في الطريق. وشاشة الحسابات: أرصدة الموردين والمحلات، وكشف حساب، وتسجيل الدفعات، ومطابقة أوامر الشراء.'] },
    en: { news: ['For the accountant: the period closed until a date (users screen), stock value on a date, cost and margin, and the losses report with returns damaged or expired and goods lost on the way. The Accounts screen: supplier and shop balances, statements, payments, and purchase orders matched.'] },
  },
  {
    v: '0.9.120', date: '2026-11-03',
    ar: { news: ['الطلبية الخاصة: "مواد من القائمة (اختياري)" مطوية وتُفتح بالضغط. م.المشتريات: خانة "للتوزيع / للمحل مباشرة" فارغة ويجب اختيارها قبل التسليم.'] },
    en: { news: ['Special order: Items from the list (optional) is folded and opens on a press. Purchasing: To distribution / Straight to the shop starts empty and must be chosen before handing.'] },
  },
  {
    v: '0.9.119', date: '2026-11-03',
    ar: { news: ['المنتج الخاص المشترى: م.المشتريات يسلّمه للتوزيع أو للمحل مباشرة. الطلبية التي كل ما فيها سُلّم للمحل مباشرة لا تحتاج رحلة، وتظهر للكاشير "وصلت" ليستلمها. والسائق لا يرى في حمولته ما سُلّم للمحل مباشرة.'] },
    en: { news: ['A bought special product: purchasing hands it to distribution or straight to the shop. An order whose every line went straight to the shop needs no trip and shows as arrived for the cashier to receive. The driver load leaves out what went straight to the shop.'] },
  },
  {
    v: '0.9.118', date: '2026-11-03',
    ar: { news: ['المنتج الخاص الموجَّه إلى المشتريات: م.المشتريات يختار من المخزن (يذهب إلى أمين المخزن ويُخصم من الرصيد)، أو شراء بسعر نهائي يكتبه ثم يسلّمه هو للتوزيع، أو غير متوفر بسبب (يصل الكاشير إشعار). سعر الكاشير تقديري.'] },
    en: { news: ['A special product sent to purchasing: from the store (to the storekeeper, taken from the balance), buy at a final price written by purchasing who hands it to distribution, or not available with a reason (the cashier is told). The cashier price is an estimate.'] },
  },
  {
    v: '0.9.117', date: '2026-11-03',
    ar: { news: ['رحلة جديدة: الطلبية الخاصة بإطار ملوّن وموعدها واسم الزبون وعنوانه، وترسل مع أي سائق. النقص: كل مخزن أو قسم يرى نقصه وحده. صلاحيات تجهيز الطلبيات بالعربية. المنتج الخاص الموجَّه إلى المشتريات يظهر في طلبات الشراء الخاصة.'] },
    en: { news: ['New trip: a special order has a coloured frame with its time, customer and address, and goes with any driver. Shortages: each store or department sees its own. Prepare orders permissions in Arabic. A special product routed to purchasing shows in Special purchase requests.'] },
  },
  {
    v: '0.9.116', date: '2026-11-03',
    ar: { news: ['الطلبية الخاصة: في "طلبيتي" يختار الكاشير طلبية خاصة، يكتب الزبون وتاريخ ووقت ومكان التسليم، ويصف المنتج بسعره المتفق عليه مع حتى 3 صور. مدير الإنتاج يوجّه كل منتج إلى قسمه أو إلى المشتريات، والقسم يراه في تجهيز الطلبيات بموعده. السائق يرى العنوان والهاتف، والتسليم عند الزبون يُعدّ استلامًا، والفاتورة على المحل.'] },
    en: { news: ['Special orders: in My order the cashier picks a special order, writes the customer, date, time and place, and describes the product with the agreed price and up to 3 photos. The production manager sends each product to its department or to purchasing; the department sees it in Prepare orders with its deadline. The driver sees the address and phone; delivery at the customer counts as received, invoiced to the shop.'] },
  },
  {
    v: '0.9.115', date: '2026-11-03',
    ar: { news: ['شاشة المرتجعات: الكاشير يُرجع بضاعة بسببها، فتدخل الحجر ولا تُحسب في الرصيد. مدير الإنتاج يقرر لكل صنف: يعود للمخزن أو تالف أو منتهي الصلاحية. و"إرجاع إلى المخزن" في فرق الاستلام يمر عبر الحجر أيضًا.'] },
    en: { news: ['Returns screen: the cashier returns goods with a reason; they go to quarantine and are not in the balance. The production manager decides each item: back to the store, damaged or expired. A receipt difference back to the store goes through quarantine too.'] },
  },
  {
    v: '0.9.114', date: '2026-11-03',
    ar: { news: ['الفواتير: كل طلبية بانتظار فاتورتها تعرض لكل مادة ما طُلب وما سُلّم وما استُلم، والسطر المختلف ملوّن. وفي جدول البيانات أمر للقراءة فقط: MORO ثم Check for duplicate numbers.'] },
    en: { news: ['Invoices: each order waiting for its invoice shows, for every item, what was ordered, handed and received, with a line that differs in colour. In the spreadsheet, a read-only command: MORO, then Check for duplicate numbers.'] },
  },
  {
    v: '0.9.113', date: '2026-11-02',
    ar: { news: ['فروق الاستلام: خانة المصير فارغة لكل سطر، ويجب أن يختار مسؤول التوزيع (رجع إلى المخزن أو تالف أو مفقود) قبل اعتماد الفرق.'] },
    en: { news: ['Receipt differences: the choice is empty on each line, and distribution must pick (back to the store, or damaged or lost) before accepting.'] },
  },
  {
    v: '0.9.112', date: '2026-11-02',
    ar: { news: ['فروق الاستلام: طلبية استلمها الكاشير ناقصة تظهر في تبويب "فروق الاستلام" عند مسؤول التوزيع، ولا تُفوتر حتى يعتمد الفرق ويختار لكل سطر: رجع إلى المخزن (تعود الكمية إلى الرصيد) أو تالف أو مفقود.'] },
    en: { news: ['Receipt differences: an order received short shows in distribution’s "Receipt differences" tab, and is not invoiced until the difference is accepted with, per line, back to the store (the quantity returns to stock) or damaged or lost.'] },
  },
  {
    v: '0.9.111', date: '2026-11-02',
    ar: { news: ['الكاشير: رقم على تبويب "وصلت" بعدد الطلبيات التي وصلت ولم يؤكَّد استلامها.'] },
    en: { news: ['The cashier: a number on "Delivered" with the orders that arrived and are not yet received.'] },
  },
  {
    v: '0.9.110', date: '2026-11-02',
    ar: { news: ['السائق: تسليم محل قبل محل يسبقه في ترتيب الرحلة يطلب تأكيدًا.'] },
    en: { news: ['The driver: delivering a shop before one earlier in the trip asks for a confirmation.'] },
  },
  {
    v: '0.9.109', date: '2026-11-02',
    ar: { news: ['السائق: لا تسليم قبل تحميل كل طلبيات الرحلة. يظهر زر "تم التسليم" بعد تحميل الجميع.'] },
    en: { news: ['The driver: no delivery before every order of the trip is loaded. "Delivered" shows once all are loaded.'] },
  },
  {
    v: '0.9.108', date: '2026-11-02',
    ar: { news: ['حالات الطلبية بعد الرحلة: "بانتظار التحميل" (أُسندت لرحلة ولم تُحمَّل بعد) ثم "في الطريق" (حمّلها السائق) ثم "وصلت".'] },
    en: { news: ['Order states after the trip: "Waiting to be loaded" (in a trip, not loaded yet), then "On the way" (the driver loaded it), then "Delivered".'] },
  },
  {
    v: '0.9.107', date: '2026-11-02',
    ar: { news: ['إصلاح: زرّا "تم التحميل" و"تم التسليم" عند السائق لم يكونا يحفظان شيئًا منذ النسخة 0.9.104.'] },
    en: { news: ['Fix: the driver’s "Loaded" and "Delivered" buttons saved nothing since version 0.9.104.'] },
  },
  {
    v: '0.9.106', date: '2026-11-02',
    ar: { news: ['اعتماد الطلبيات: رقم على كل تبويب بعدد طلبياته (بانتظار الاعتماد، قيد التجهيز، جاهزة للتوزيع)، وعلى "مرفوضة" عدد ما رُفض منذ آخر فتح لها. يتحدّث مع كل تغيير.'] },
    en: { news: ['Approve orders: a number on each tab with its orders (waiting, being prepared, ready), and on "Rejected" those rejected since it was last opened. It follows every change.'] },
  },
  {
    v: '0.9.105', date: '2026-11-02',
    ar: { news: ['إصلاح: طلبيتان في اللحظة نفسها كانتا تأخذان الرقم نفسه. كل رقم (طلبية، حركة، رحلة، فاتورة…) يُقرأ الآن من جديد داخل القفل.'] },
    en: { news: ['Fix: two orders at the same moment took the same number. Every counter (order, movement, trip, invoice…) is now read afresh inside the lock.'] },
  },
  {
    v: '0.9.104', date: '2026-11-02',
    ar: { news: ['اعتماد الطلبيات أسرع (الإشعارات تُرسل بعد حفظ القرار)، ولا تتحدّث القائمة أثناء إرسال القرار فلا يظهر الزر مرة ثانية. وإن سبقك أحد إلى الطلبية تظهر رسالة واضحة بدل "السجل غير موجود".'] },
    en: { news: ['Approving orders is quicker (messages go out after the decision is saved), and the list does not refresh while a decision is on its way, so the button does not come back. If someone acted on the order first, a clear message replaces "Record not found".'] },
  },
  {
    v: '0.9.103', date: '2026-11-02',
    ar: { news: ['القرص في الشاشة الرئيسية: كلمة «MORO» بخط رقيق وبين علامتي تنصيص.'] },
    en: { news: ['The home screen disc: "MORO" in a thin type, between quotes.'] },
  },
  {
    v: '0.9.101', date: '2026-11-02',
    ar: { news: ['القرص في الشاشة الرئيسية: كلمة MORO أصغر، وجملة Materials Operations & Records Organizer أكبر.'] },
    en: { news: ['The home screen disc: MORO smaller, Materials Operations & Records Organizer larger.'] },
  },
  {
    v: '0.9.100', date: '2026-11-02',
    ar: { news: ['السائق: زر "عرض الحمولة" لكل محل في الرحلة (ما سُلّم من كل مادة وكميته)، و"حمولة الرحلة كاملة" بمجموع كل المحلات، ليطابقها مع ما في السيارة قبل التحميل.'] },
    en: { news: ['The driver: "Show the load" for each shop of the trip (each item handed and its quantity), and "The whole trip’s load" summed over the shops, to check against the car before loading.'] },
  },
  {
    v: '0.9.99', date: '2026-11-02',
    ar: { news: ['إصلاح: التطبيق لم يكن يفتح بعد النسخة 0.9.97.'] },
    en: { news: ['Fix: the app did not open after version 0.9.97.'] },
  },
  {
    v: '0.9.98', date: '2026-11-02',
    ar: { news: ['إشعار على الهاتف لكل خطوة في الطلبية، لمن عليه التصرّف: طلبية جديدة للاعتماد، اعتماد أو رفض للكاشير، نقص في التجهيز، جاهزة للتوزيع، رحلة جديدة أو ملغاة للسائق، في الطريق، وصلت، وطلبية للفوترة. وأرقام على "طلبيتي" و"الرحلات" و"الفواتير" بما ينتظرك.'] },
    en: { news: ['A phone message for every step of an order, to whoever has to act: a new order to approve, approved or rejected for the cashier, short in preparation, ready for distribution, a new or cancelled trip for the driver, on the way, delivered, and an order to invoice. Numbers on "My order", "Trips" and "Invoices" for what waits for you.'] },
  },
  {
    v: '0.9.97', date: '2026-11-02',
    ar: { news: ['طلبية لم تُجهَّز كاملة: في "اعتماد الطلبيات" ← قيد التجهيز، زر "اعتماد ما سُلّم وإغلاق الباقي" ينقلها بما سُلّم إلى الرحلات. إن لم يُسلَّم شيء تُغلق.'] },
    en: { news: ['An order not fully prepared: in "Approve orders" → being prepared, "Accept what was handed, close the rest" sends it on to the trips with what was handed. Nothing handed: it is closed.'] },
  },
  {
    v: '0.9.96', date: '2026-11-02',
    ar: { news: ['القسم منتج أو غير منتج (التنظيف، الإدارة…): علّم "قسم منتج" في نافذة القسم. الأقسام المنتجة وحدها تظهر في "القسم الذي ينتجه" وفي أقسام مسؤول القسم وفلتر المواد.'] },
    en: { news: ['A department makes products or not (cleaning, management…): tick "Producing department" in its window. Only producing departments show in "Made by department", the department head’s departments and the items filter.'] },
  },
  {
    v: '0.9.87', date: '2026-11-01',
    ar: { news: ['أسماء جديدة: "طلبيتي" للكاشير، و"اعتماد الطلبيات" للتوزيع، و"تجهيز الطلبيات" للأقسام والمخازن. الكاشير يبدأ نوبة في المحل الذي يعمل فيه (لا يأخذه كاشير آخر حتى ينهيها)، ويختار المادة بتبويبات المخازن والأقسام. تبويبات للرحلات والفواتير، وفلتر القسم في قائمة المواد.'] },
    en: { news: ['New names: "My order" for the cashier, "Approve orders" for distribution, "Prepare orders" for departments and stores. The cashier starts a shift in the shop they work in (no other cashier can take it until it ends) and picks items by store or department tabs. Tabs for trips and invoices, and a department filter in the items list.'] },
  },
  {
    v: '0.9.86', date: '2026-11-01',
    ar: { news: ['طلبيات المحلات، المرحلة 3: مسؤول التوزيع يُصدر فاتورة الطلبية المستلَمة بالكميات المستلَمة، بقسمين (منتجات نهائية بسعرها النهائي، ومواد المخزن بسعر آخر شراء) والسعر يُجمَّد لحظة الإصدار، وتُطبع بتصميم ورقة الشركة. وأربعة تقارير: توقيتات الطلبيات، فروق الاستلام، ما لم يمكن توفيره، ومبيعات المحلات بمجموع كل قسم.'] },
    en: { news: ['Shop orders, stage 3: distribution issues the invoice of a received order from what was received, in two parts (final products at their final price, store items at their last purchase price), the prices frozen when issued, printed in the company layout. And four reports: order times, received short, could not be supplied, and shop sales with each part’s sum.'] },
  },
  {
    v: '0.9.84', date: '2026-11-01',
    ar: { news: ['طلبيات المحلات، المرحلة 2: مسؤول التوزيع ينشئ رحلة بسائق وطلبيات جاهزة بترتيب التوقف؛ السائق يؤكّد التحميل ثم التسليم لكل محل؛ الكاشير يستلم ويكتب المستلَم، والنقص بسببه. والإنتاج ممكن الآن دون وصفة للمنتجات النهائية.'] },
    en: { news: ['Shop orders, stage 2: distribution makes a trip with a driver and ready orders in stop order; the driver confirms loading then delivery per shop; the cashier receives and enters what came, a shortfall with its reason. Final products can now be produced without a recipe.'] },
  },
  {
    v: '0.9.83', date: '2026-11-01',
    ar: { news: ['طلبيات المحلات داخل مورو، المرحلة 1: الكاشير يكتب طلبية محله ويرسلها لليوم الموالي، ومسؤول التوزيع يعتمدها، وكل سطر يذهب لقسمه المنتِج أو لمخزنه في "طلبيات المحلات"، بتبويبات لكل قسم ومخزن.'] },
    en: { news: ['Shop orders inside MORO, stage 1: the cashier writes the shop’s order for the next day, distribution approves it, and each line goes to the department that makes it or to its store in "Shop orders", with a tab per department and store.'] },
  },
  {
    v: '0.9.83', date: '2026-11-02',
    ar: { news: ['إصلاح: عمليتان محفوظتان في اللحظة نفسها لم تعودا تأخذان الرقم نفسه.'] },
    en: { news: ['Fix: two operations saved at the same moment no longer take the same number.'] },
  },
  {
    v: '0.9.82', date: '2026-11-01',
    ar: { news: ['طلبات الأقسام: الطلب المصروف جزئيًا يُؤرشف مثل غيره، وزر "طلب الباقي" يظهر عند الطالب في تبويبة "جزئي" من الأرشيف فقط.'] },
    en: { news: ['Department requests: a request given in part goes to the archive like the others; "Ask for the rest" shows to the requester in the "partial" tab of the archive only.'] },
  },
  {
    v: '0.9.81', date: '2026-11-01',
    ar: { news: ['طلبات الأقسام عند الطالب: يظهر نموذج الطلب الجديد فقط، وزر "أرشيف الطلبات" يفتح الطلبات السابقة. الطلبات التي يمكن طلب باقيها تظهر تحت النموذج.'] },
    en: { news: ['Department requests for the requester: only the new request shows; "Requests archive" opens the earlier ones. Requests whose rest can be asked for show under the form.'] },
  },
  {
    v: '0.9.80', date: '2026-11-01',
    ar: {
      news: ['أسماء المواد تظهر بالعربية لمن يستعمل التطبيق بالعربية، حين يكون للمادة اسم عربي. الاسم الأصلي لا يتغيّر في البيانات ولا في التقارير، والبحث يقبل الاسمين.',
        'طلبات الأقسام: أمين المخزن يستطيع "رفض الطلب" مع السبب، ويرى الطالب السبب. وبعد اختيار القسم تظهر المواد التي سبق طلبها له لاختيارها بضغطة. والقائمة تتحدّث تلقائيًا دون أن تضيع الكميات المكتوبة.'],
      admin: 'في شاشة المواد زر "استيراد الأسماء العربية" (ملف CSV فيه item_id و name_ar)، وخانة "الاسم بالعربية" في نافذة المادة.',
    },
    en: {
      news: ['Item names show in Arabic to Arabic users when the item has an Arabic name. The name itself does not change in the data or the reports, and search takes both.',
        'Department requests: the storekeeper can "Reject request" with a reason the requester sees. After choosing the department, the items asked for it before show to pick with one press. The list refreshes by itself and keeps the quantities typed.'],
      admin: 'In the items screen, "Import Arabic names" (a CSV file with item_id and name_ar), and an "Arabic name" field in the item window.',
    },
  },
  {
    v: '0.9.79', date: '2026-11-01',
    ar: { news: ['طلبات الأقسام: الشاشة تتحدّث كل 15 ثانية وهي مفتوحة، فيظهر الطلب الجديد في المخزن أسرع.', 'زر "إلغاء الطلب" لمن طلب فقط، ويسأل للتأكيد ثم يلغي مباشرة.'] },
    en: { news: ['Department requests: the screen refreshes every 15 seconds while open, so a new request shows in the store sooner.', '"Cancel request" is for the requester only; it asks to confirm, then cancels at once.'] },
  },
  {
    v: '0.9.78', date: '2026-11-01',
    ar: { news: ['طلبات الأقسام: أمين المخزن يصرف ما يستطيع وتنتهي العملية عنده. إن سمح المخزون بالباقي، يظهر لمن طلب خانة "للصرف الآن" وزر "طلب الباقي"؛ وإن لم يطلبه فهو مكتفٍ بما سُلّم. ولا يرى أمين المخزن إلا طلبات وسطور مخازنه.',
      'رقم على أيقونة "طلبات الأقسام" بعدد الطلبات التي تنتظرك، وسطر "طلبات بانتظار التنفيذ" في الشاشة الرئيسية.'] },
    en: { news: ['Department requests: the storekeeper gives what they can and is done. When the stock allows the rest, the requester sees "To issue now" and "Ask for the rest"; not asking keeps what was given. A storekeeper sees only the requests and lines of their stores.',
      'A number on the "Department requests" icon with the requests waiting for you, and a "Requests waiting" line on the home screen.'] },
  },
  {
    v: '0.9.76', date: '2026-11-01',
    ar: { news: ['طلبات الأقسام: بعد الضغط على "صرف الطلب" يتعطل الزر وتظهر "قيد الإرسال…" حتى يرد الخادم، فلا يُصرف الطلب مرتين.'] },
    en: { news: ['Department requests: after "Issue request" the button stays off and shows "Sending…" until the server answers, so a request is not issued twice.'] },
  },
  {
    v: '0.9.75', date: '2026-11-01',
    ar: { news: ['اسم المستخدم الداخل يظهر أعلى كل شاشة.'] },
    en: { news: ['The name of the signed-in user shows at the top of every screen.'] },
  },
  {
    v: '0.9.74', date: '2026-11-01',
    ar: { news: ['نسخة التطوير (DIV) فقط: الدخول باسم المستخدم دون رمز، للتجربة. الإنتاج لم يتغيّر.'] },
    en: { news: ['The development copy (DIV) only: sign in with the username, no PIN, for testing. Production is unchanged.'] },
  },
  {
    v: '0.9.73', date: '2026-11-01',
    ar: {
      news: ['طلبات الأقسام: لا يُضاف سطر إلى الطلب إن كانت الكمية أكبر من المتوفر في المخزن، ويظهر المتاح.',
        'لوحة التحكم لها الآن خانة "دخول الشاشة" في شجرة الصلاحيات، فلا تظهر إلا لمن عُلّمت له.'],
      admin: 'كل من كان يرى لوحة التحكم ما زال يراها. لإخفائها عن مستخدم أزل علامة "لوحة التحكم ← دخول الشاشة" من صلاحياته.',
    },
    en: {
      news: ['Department requests: a line is not added when the quantity is more than the stock, and the available quantity shows.',
        'The dashboard now has an "Open the screen" tick in the permissions tree, and shows only to users who have it.'],
      admin: 'Everyone who saw the dashboard still sees it. To hide it from a user, untick "Dashboard → Open the screen".',
    },
  },
  {
    v: '0.9.72', date: '2026-11-01',
    ar: { news: ['على الهاتف: خانة البحث في شاشة المواد والموردين تأخذ صفًا كاملًا، والفلتر والزر تحتها.'] },
    en: { news: ['On the phone: the search box in the items and suppliers screen takes a full row, with the filter and the button below it.'] },
  },
  {
    v: '0.9.71', date: '2026-10-31',
    ar: { news: ['صلاحية المخزون تُحسب الآن من آخر الاستلامات: الرصيد الموجود يُغطّى من أحدث استلام رجوعًا حتى تكتمل الكمية، ولكل جزء صلاحية استلامه. مثلًا 17 كيس سكر من آخر استلامات صلاحيتها 31-Mar-28 تظهر كلها بهذا التاريخ. المرتجعات من الأقسام لا تُحسب دفعة جديدة. ويتبع تقرير "تتبّع المواد ودفعاتها" القاعدة نفسها: الصرف يأخذ من الأقدم استلامًا.'] },
    en: { news: ['The expiry of the stock now comes from the latest receipts: the balance is covered from the newest receipt back until the quantity is complete, each part with the expiry of its receipt. For example 17 bags of sugar from receipts expiring 31-Mar-28 all show that date. Returns from departments are not a new batch. The traceability report follows the same rule: issues take from the oldest received.'] },
  },
  {
    v: '0.9.70', date: '2026-10-31',
    ar: {
      news: ['تبويبة جديدة "التحليل البياني" في شاشة التقارير: المشتريات شهريًا، وأكبر الموردين، وقيمة المخزون، وتطوّر سعر مادة، والصرف للأقسام، وأكثر المواد صرفًا، والصلاحية، والإتلاف وفروق الجرد، والمواد تحت الحد الأدنى، وأكياس القهوة، وطلبات المحلات. المبالغ تظهر فقط لمن يرى الأسعار.',
        'ثلاثة تقارير جديدة: "المواد الراكدة"، و"أيام التغطية واقتراح الطلب"، و"الإتلاف وفروق الجرد".'],
      admin: 'تعلّم "التحليل البياني" في التقارير لمن تريد أن يراه (المدير يراه تلقائيًا). ومن له صلاحيات مخصصة تعلّم له التقارير الثلاثة الجديدة.',
    },
    en: {
      news: ['A new "Charts" tab in the reports screen: purchases per month, top suppliers, stock value, price of an item, issues to departments, most issued items, expiry, disposals and count differences, items below minimum, coffee bags and shop orders. Amounts show only to users who see prices.',
        'Three new reports: "Slow-moving stock", "Days of cover and suggested order" and "Disposals and count differences".'],
      admin: 'Tick "Charts" under reports for whoever should see it (the admin has it already). Users with custom permissions need the three new reports ticked.',
    },
  },
  {
    v: '0.9.69', date: '2026-10-31',
    ar: { news: ['في أوامر الشراء والمشتريات النقدية: الأمر أو الورقة المفتوحة (جديدة أو للعرض) تظهر أعلى الشاشة، والجدول تحتها.'] },
    en: { news: ['In purchase orders and cash purchases: the open LPO or sheet (new or viewed) shows at the top, with the list below it.'] },
  },
  {
    v: '0.9.68', date: '2026-10-30',
    ar: { news: ['حاسبة أكياس القهوة: الكميات تظهر برقم عشري واحد (مثل 25.5 كغ). وزر جديد "حفظ كقيم افتراضية" يجعل القيم المكتوبة في الحاسبة هي القيم الافتراضية في كل الأجهزة، و"استرجاع القيم الافتراضية" يعيدها.'] },
    en: { news: ['Coffee bag calculator: quantities show one decimal (like 25.5 kg). A new "Save as defaults" button makes the values in the calculator the defaults on every device, and "Back to the defaults" brings them back.'] },
  },
  {
    v: '0.9.67', date: '2026-10-30',
    ar: { news: ['يستطيع المدير أن يحدّد لكل مستخدم ما يُسمح له في كل مخزن على حدة: الاستلام، والصرف، وطلبات الأقسام، وطلبات المحلات، والجرد، ووحدات المواد. مثلًا: استلام وصرف في المواد الجافة، وصرف فقط في التغليف.'],
      admin: 'في شاشة المستخدمين، تحت المخازن، جدول "العمليات المسموحة في كل مخزن". المستخدمون الحاليون كل العمليات مسموحة لهم كما كانت.' },
    en: { news: ['The admin can set, for each user, what they may do in each store separately: receiving, issuing, department requests, shop orders, counts and item units. For example: receive and issue in Dry foods, issue only in Packaging.'],
      admin: 'In the users screen, under the stores, a table "Operations allowed in each store". Existing users keep every operation as before.' },
  },
  {
    v: '0.9.66', date: '2026-10-30',
    ar: { news: ['في شاشة الاستلام، جدول "سجلات الاستلام" فيه عمود جديد لتاريخ الصلاحية بعد الكمية.'] },
    en: { news: ['In the goods receiving screen, the "Receiving records" table has a new expiry date column after the quantity.'] },
  },
  {
    v: '0.9.65', date: '2026-10-28',
    ar: { news: ['بعد 5 دقائق دون أي حركة (يغيّرها المدير من شاشة المستخدمين ← إعدادات عامة) تعود الشاشة إلى الرئيسية، وتبقى الشاشة التي كنت فيها خلفها بكل ما كتبته. زرها يظهر بحلقة برتقالية وكلمة "متابعة" ويعيدها كما تركتها. وإن اخترت شاشة أخرى وفيها بيانات لم تُحفظ، يسألك التطبيق أولًا.'] },
    en: { news: ['After 5 minutes without any activity (the admin can change it in the users screen, General settings) the app goes back to the home screen, keeping the screen you were on behind it with everything you typed. Its button shows an orange ring and "Continue" and brings it back as you left it. If you choose another screen while it has unsaved data, the app asks first.'] },
  },
  {
    v: '0.9.64', date: '2026-10-28',
    ar: { news: ['القائمة الجانبية بلا لون داكن: الشاشات أزرار بيضوية مرتبة عموديًا، بأسلوب الشاشة الرئيسية.'] },
    en: { news: ['The side menu is no longer dark: the screens are pill-shaped buttons in a column, in the style of the home screen.'] },
  },
  {
    v: '0.9.63', date: '2026-10-28',
    ar: {
      news: ['تقرير جديد "تتبّع المواد ودفعاتها" للتحقيق الصحي: لكل مادة صُرفت لقسم في فترة: الكمية وتاريخ الصرف، وتاريخ صلاحية الدفعة التي خرجت منها، والمورد ورقم فاتورة استلامها. الدفعة تُستنتج بقاعدة "الأقرب انتهاءً يُصرف أولًا".'],
      admin: 'من له صلاحيات مخصصة تعلّم له "تتبّع المواد ودفعاتها" في التقارير.',
    },
    en: {
      news: ['A new "Traceability: materials and their batches" report for health inquiries: for every material issued to a department in a period, the quantity and date, the expiry of the batch it came from, and that batch\u2019s supplier and invoice number. The batch is worked out by "first to expire, first out".'],
      admin: 'Users with custom permissions need "Traceability of materials and batches" ticked under reports.',
    },
  },
  {
    v: '0.9.62', date: '2026-10-27',
    ar: {
      news: [
        'شاشة جديدة "طلبيات المحلات": طلبيات المواد الأولية التي يرسلها كاشير المحل من مسار تصل هنا، ويُحجز رصيدها فورًا. يجهّز أمين كل مخزن أسطره (كاملة أو جزئية أو "لا يمكن توفيره" مع السبب) ثم يسلّمها للتوزيع، فيُسجَّل الصرف للمحل.',
        'المحلات جهات جديدة بجانب الموردين والأقسام، والإتلاف حركة جديدة في شاشة الصرف بسبب إلزامي.',
        'النقص والأصناف خارج القائمة (شراء خاص) تظهر لمسؤول المشتريات ليقرر فيها.',
      ],
      todo: 'أمين المخزن: تابع شاشة "طلبيات المحلات" وجهّز أسطر مخزنك ثم سلّمها للتوزيع.',
      admin: 'من له صلاحيات مخصصة تعلّم له صلاحيات "طلبيات المحلات" (لأمناء المخازن) و"الشراء الخاص" (لمسؤول المشتريات).',
    },
    en: {
      news: [
        'A new "Shop orders" screen: raw-material orders sent by shop cashiers from Masar arrive here and their stock is reserved at once. Each storekeeper prepares the lines of their store (in full, in part, or "cannot supply" with a reason) and hands them to distribution, which records the issue to the shop.',
        'Shops are a new kind of party beside suppliers and sections, and disposal is a new movement in the issue screen with a required reason.',
        'Shortages and items outside the list (special purchases) go to the purchasing officer to decide.',
      ],
      todo: 'Storekeeper: follow the "Shop orders" screen, prepare the lines of your store and hand them to distribution.',
      admin: 'Users with custom permissions need "Shop orders" (storekeepers) and "Special purchases" (purchasing) ticked.',
    },
  },
  {
    v: '0.8.40', date: '2026-10-27',
    ar: { news: ['في الشاشة الرئيسية خلف القرص الدوار ثلاثة عقارب (الساعة والدقيقة والثانية) تعرض وقت جهازك.'] },
    en: { news: ['On the home screen, three hands (hour, minute and second) behind the turning disc show your device\u2019s time.'] },
  },
  {
    v: '0.8.39', date: '2026-10-27',
    ar: {
      news: [
        'تبويب "أكياس القهوة" فيه الآن ثلاثة أقسام: الحاسبة، وتجهيز الأكياس، والمخزون والسجل.',
        'تجهيز الأكياس: يُدخل أمين المخزن القهوة الخضراء المأخوذة ووزنها بعد التحميص وعدد الأكياس المعبأة؛ تنقص القهوة الخضراء وكيس فارغ (Coffee Pouch) لكل كيس معبأ من المخزون، ويزيد صنف COFFEE BAG 200G، ويُحسب الهدر الفعلي مقابل نسب الحاسبة.',
        'تسليم الأكياس للزبون من شاشة "صرف للأقسام" كأي صنف، وتظهر التسليمات في سجل القهوة.',
      ],
      todo: 'أمين المخزن: سجّل كل دفعة أكياس من "تجهيز الأكياس" بالكميات الحقيقية.',
      admin: 'أضف "مؤسسة الجيش" مرة واحدة في شاشة المواد والموردين كجهة صرف. من له صلاحيات مخصصة تعلّم له "تجهيز أكياس القهوة".',
    },
    en: {
      news: [
        'The "Coffee bags" tab now has three parts: the calculator, preparing bags, and stock & history.',
        'Preparing bags: the storekeeper enters the green coffee taken, its weight after roasting and the bags filled; the green coffee and one empty pouch (Coffee Pouch) per bag leave the stock, COFFEE BAG 200G is added, and the real loss is set against the calculator.',
        'Bags go to the customer from the "Department issues" screen like any item, and appear in the coffee history.',
      ],
      todo: 'Storekeeper: record every batch of bags from "Prepare bags" with the real quantities.',
      admin: 'Add the army customer once in the materials and suppliers screen as an issue destination. Users with custom permissions need "Prepare coffee bags" ticked.',
    },
  },
  {
    v: '0.8.38', date: '2026-10-27',
    ar: { news: ['على الهاتف تظهر الشاشة الرئيسية دون الشريط السفلي، وأزرار حسابك (ما الجديد، تغيير الرمز، اللغة، الخروج) أسفل الشاشات. يعود الشريط في باقي الشاشات.'] },
    en: { news: ['On the phone the home screen shows without the bottom bar, with your account buttons (What\u2019s new, change PIN, language, sign out) under the screens. The bar is back on every other screen.'] },
  },
  {
    v: '0.8.37', date: '2026-10-27',
    ar: {
      news: [
        'في الشاشة الرئيسية على الحاسوب اختفى الشريط الجانبي، وصارت الشاشات أزرارًا دائرية موزعة بالتساوي على دائرة حول القرص. يعود الشريط الجانبي في باقي الشاشات.',
        'أزرار حسابك (ما الجديد، الإشعارات، تغيير الرمز، اللغة، الخروج) موزعة على جانبي الدائرة في الشاشة الرئيسية.',
      ],
    },
    en: {
      news: [
        'On a computer the home screen no longer shows the side menu, and the screens are round buttons spread evenly on a circle around the disc. The side menu is back on every other screen.',
        'Your account buttons (what\'s new, notifications, change PIN, language, sign out) are on both sides of the circle on the home screen.',
      ],
    },
  },
  {
    v: '0.8.36', date: '2026-10-27',
    ar: {
      news: [
        'شاشة رئيسية جديدة تظهر بعد الدخول: قرص يدور بشعار الشركة على وجه واسم التطبيق على الآخر، وحوله الشاشات المسموح لك بفتحها. اضغط أي شاشة لتنتقل إليها.',
        'كل الشاشات في مكانها كما كانت، والقائمة الجانبية وشريط الهاتف فيهما "الرئيسية" للعودة إليها.',
      ],
    },
    en: {
      news: [
        'A new home screen after signing in: a turning disc with the company logo on one face and the app name on the other, with the screens you may open around it. Tap a screen to go to it.',
        'Every screen is where it was; the side menu and the phone bar have "Home" to come back to it.',
      ],
    },
  },
  {
    v: '0.8.35', date: '2026-10-27',
    ar: {
      news: [
        'لوحة التحكم (المخزون) تظهر فقط لمن يعمل على المخزون؛ المحاسب يفتح التطبيق مباشرة على أوامر الشراء.',
        'الإشعار على الهاتف يهتز عند وصوله.',
      ],
    },
    en: {
      news: [
        'The dashboard (stock) is shown only to those who work with stock; the accountant opens the app straight on purchase orders.',
        'Notifications vibrate the phone when they arrive.',
      ],
    },
  },
  {
    v: '0.8.34', date: '2026-10-27',
    ar: {
      news: [
        'دور جديد "محاسب": يرى الأوراق النقدية وأوامر الشراء، ويسلّم النقد لمسؤول المشتريات، ولا يكتب الأوراق ولا يعتمدها.',
        'عند اعتماد المدير لورقة نقدية يصل المحاسب إشعار بالمبلغ المعتمد ليسلّمه لمسؤول المشتريات.',
        'تسليم النقد لم يعد ضمن دور المدير.',
      ],
      admin: 'أضف المحاسب من شاشة المستخدمين بدور "محاسب". إن احتجت أن تسلّم النقد بنفسك، علّم لنفسك "تسليم النقد" في صلاحياتك.',
    },
    en: {
      news: [
        'A new "Accountant" role: sees the cash sheets and the purchase orders and hands the cash over to purchasing, but does not write or approve sheets.',
        'When the admin approves a cash sheet, the accountant is notified of the approved amount to hand over to purchasing.',
        'Handing over cash is no longer part of the admin role.',
      ],
      admin: 'Add the accountant from the users screen with the "Accountant" role. If you need to hand over cash yourself, tick "Hand over cash" in your own permissions.',
    },
  },
  {
    v: '0.8.33', date: '2026-10-27',
    ar: {
      news: [
        'في شاشة أوامر الشراء تبويب جديد "المشتريات النقدية" بدل شيت Petty Cash: ورقة يومية بالمصاريف النقدية (مواد من المحلات، مصاريف، دفعات للموردين) تُرسل للمدير للاعتماد ثم تُطبع.',
        'رصيد نقدي متحرك: يُضاف إليه ما يسلّمه المدير، ويُخصم منه كل ورقة مرسلة أو معتمدة.',
        'يستطيع المدير رفض أسطر بعينها مع التعليل عند الاعتماد، ويعرض زر الرصيد النقدي سجل كل تسليم وكل ورقة وتغير الرصيد.',
        'تسليم النقد صلاحية منفصلة، ويصل مسؤول المشتريات إشعار عند كل تسليم. والإشعارات تصل الآن بلغة التطبيق على كل جهاز.',
      ],
      todo: 'مسؤول المشتريات: اكتب مصاريف اليوم النقدية في التبويب الجديد. المبلغ إجباري لكل سطر. المواد تُستلم في المخزن من شاشة الاستلام كالعادة.',
      admin: 'سجّل النقد الذي تسلّمه لمسؤول المشتريات من زر "تسليم نقد" (ابدأ بالمبلغ المتوفر معه اليوم). من له صلاحيات مخصصة تعلّم له "كتابة وإرسال أوراق المشتريات النقدية"، و"تسليم النقد" لمن يسلّم النقد.',
    },
    en: {
      news: [
        'The purchase orders screen has a new "Cash purchases" tab instead of the Petty Cash sheet: a daily sheet of cash payments (shop materials, expenses, supplier payments) sent to the admin for approval, then printed.',
        'A running cash balance: what the admin hands over is added, every sent or approved sheet is taken off.',
        'The admin can refuse single lines with a reason while approving; the cash balance button shows every hand-over and sheet and how the balance changed.',
        'Handing over cash is its own permission and the purchasing officer is notified each time. Notifications now come in the language of the app on each device.',
      ],
      todo: 'Purchasing: write the day’s cash payments in the new tab. Every line needs an amount. Materials are still received in stock from the receive screen.',
      admin: 'Record the cash you give the purchasing officer with "Hand over cash" (start with what they hold today). For users with custom permissions, tick "Write and send cash purchase sheets".',
    },
  },
  {
    v: '0.8.32', date: '2026-10-26',
    ar: {
      news: [
        'حاسبة أكياس القهوة صارت داخل MORO، في قسم "أدوات" من القائمة، بنفس المعادلات: كم تشتري من البن الأخضر قبل التحميص، وكم من كل صنف في الخلطة.',
      ],
      todo: 'لا شيء. القيم التي تكتبها تبقى محفوظة على جهازك.',
      admin: 'الحاسبة مفعّلة للمدير ومسؤول المشتريات. لمنحها لمستخدم آخر علّم "حاسبة أكياس القهوة" في صلاحياته.',
    },
    en: {
      news: [
        'The coffee bag calculator is now inside MORO, under "Tools" in the menu, with the same formulas: how much green coffee to buy before roasting, and how much of each origin in the blend.',
      ],
      todo: 'Nothing. The values you type stay saved on your device.',
      admin: 'The calculator is on for the admin and purchasing. To give it to another user, tick "Coffee bag calculator" in their permissions.',
    },
  },
  {
    v: '0.8.31', date: '2026-10-26',
    ar: {
      news: [
        'إشعارات على الهاتف والحاسوب حتى والتطبيق مغلق: يصل المدير إشعار عند إرسال أمر شراء LPO، ويصل مسؤول المشتريات إشعار عند اعتماده أو رفضه.',
        'يظهر رقم الأوامر المنتظرة على أيقونة التطبيق في الأجهزة التي تدعم ذلك.',
      ],
      todo: 'المدير ومسؤول المشتريات: اضغط "تفعيل الإشعارات" في القائمة على كل جهاز تستعمله، ثم "سماح". على الآيفون أضف التطبيق إلى الشاشة الرئيسية أولًا وافتحه منها.',
    },
    en: {
      news: [
        'Phone and computer notifications, even with the app closed: the admin is told when an LPO is sent, the purchasing officer when it is approved or rejected.',
        'The number of waiting LPOs shows on the app icon where the device supports it.',
      ],
      todo: 'Admin and purchasing: tap "Turn on notifications" in the menu on every device you use, then "Allow". On an iPhone add the app to the home screen first and open it from there.',
    },
  },
  {
    v: '0.8.30', date: '2026-10-26',
    ar: {
      news: [
        'بطاقة حركات اليوم في لوحة التحكم تعرض الآن آخر الحركات مع السعر والصافي ومن أدخلها، لمتابعة صحة الإدخال (السعر والمورد).',
        'فلترة الحركات: الكل، استلام، صرف. علامة ✎ تعني أن الحركة عُدّلت بعد إدخالها.',
      ],
      todo: 'لا شيء. افتح بطاقة حركات اليوم لترى الجديد.',
    },
    en: {
      news: [
        'The dashboard card of today’s movements now lists the latest movements with price, net amount and who entered them, to check the entries (price and supplier).',
        'Filter the movements: all, receipts, issues. A ✎ mark means the movement was edited after entry.',
      ],
      todo: 'Nothing. Open the today’s movements card to see it.',
    },
  },
  {
    v: '0.8.29', date: '2026-10-26',
    ar: {
      news: [
        'شاشة جديدة "أوامر الشراء LPO": يكتب مسؤول المشتريات أمر الشراء ويرسله للمدير، ويطبعه بعد الاعتماد بنفس شكل النموذج الورقي.',
        'عند اختيار المورد تظهر المواد التي ورّدها من قبل بآخر سعر، وعند اختيار مادة تظهر أسعار شرائها من هذا المورد وكل الموردين الآخرين لها.',
        'رقم على أيقونة الشاشة: للمدير عدد الأوامر التي تنتظر اعتماده، ولمسؤول المشتريات الأوامر التي اعتُمدت أو رُفضت.',
        'بطاقة المورد فيها الآن الهاتف والفاكس والبريد والشخص المسؤول، وتُطبع على أمر الشراء.',
      ],
      todo: 'مسؤول المشتريات: أكمل بيانات الاتصال للموردين من "المواد والموردون". الرقم المقترح لأول أمر هو 320 ويمكن تغييره.',
      admin: 'راجع الشروط وبيانات الشركة من زر "إعدادات LPO". الأوامر المرسلة تظهر لك في الشاشة لتعتمدها أو ترفضها مع ذكر السبب. إن كان لمسؤول المشتريات صلاحيات مخصصة فأضف له "أوامر الشراء LPO" من شاشة المستخدمين.',
    },
    en: {
      news: [
        'New screen "Purchase orders (LPO)": the purchasing officer writes an LPO and sends it to the admin, then prints it after approval in the same layout as the paper form.',
        'Choosing a supplier lists what it supplied before with the last price; choosing an item shows the prices paid to this supplier and every other supplier of it.',
        'A number on the screen icon: for the admin the LPOs awaiting approval, for the purchasing officer the LPOs approved or rejected.',
        'The supplier card now has tel, fax, e-mail and contact person, printed on the LPO.',
      ],
      todo: 'Purchasing: fill in the contact details of the suppliers in "Items & suppliers". The first LPO number proposed is 320 and can be changed.',
      admin: 'Check the terms and company block from "LPO settings". Sent LPOs appear on the screen for you to approve, or reject with a reason. If the purchasing officer has a custom permission set, tick "Purchase orders (LPO)" for them in Users.',
    },
  },
  {
    v: '0.8.28', date: '2026-10-25',
    ar: {
      news: [
        'عند كل تحديث يظهر لك هذا الإشعار مرة واحدة: ما الجديد وما يجب عليك فعله.',
        'تجده لاحقًا من زر "ما الجديد" في القائمة.',
      ],
      todo: 'لا شيء. واصل عملك كالمعتاد.',
    },
    en: {
      news: [
        'After every update this notice appears once: what is new and what you need to do.',
        'You can open it again from "What\'s new" in the menu.',
      ],
      todo: 'Nothing. Carry on as usual.',
    },
  },
];

/** -1 / 0 / 1 for two versions like 0.8.27 */
export function cmpVersion(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
