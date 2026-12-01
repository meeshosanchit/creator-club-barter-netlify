/**
 * Meesho Creator Club · Barter Collab — Google Sheet backend
 *
 * 1. Create a blank Google Sheet → Extensions → Apps Script → paste this file → Save.
 * 2. Pick `setup` in the function dropdown → Run → allow access.
 *    It builds every tab, dropdown and colour rule, makes a Drive folder for screenshots,
 *    and prints the API key in the Execution log (copy it into Vercel as APPS_SCRIPT_KEY).
 * 3. Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone → Deploy.
 *    Copy the URL ending in /exec into Vercel as APPS_SCRIPT_URL.
 *
 * After editing this file later: Deploy → Manage deployments → pencil → Version: New version.
 * (A brand-new deployment changes the URL; editing the existing one keeps it.)
 */

const TABS = {
  Creators: ['phone', 'pin', 'creator_name', 'instagram_handle', 'segment', 'active', 'notes'],
  Orders: ['submission_id', 'submitted_at', 'phone', 'creator_name', 'instagram_handle', 'creator_segment',
    'product_id', 'product_name', 'brand', 'order_id', 'order_date', 'amount_paid', 'screenshot_url',
    'order_status', 'order_remarks',
    'content_link', 'content_note', 'content_submitted_at', 'content_status', 'content_remarks',
    'refund_status', 'refund_amount', 'refund_paid_on', 'refund_reference'],
  Content_Log: ['logged_at', 'submission_id', 'phone', 'order_id', 'content_link', 'content_note'],
  Guidelines: ['section', 'sort', 'text'],
  Settings: ['key', 'value', 'what_it_does'],
};

const STATUS = {
  order: ['Pending verification', 'Verified', 'Rejected'],
  content: ['Not submitted', 'Pending review', 'Approved', 'Changes needed', 'Rejected'],
  refund: ['Not eligible yet', 'Approved', 'Paid', 'Rejected'],
};

const DEFAULT_SETTINGS = [
  ['program_name', 'Meesho Creator Club Barter Collab', 'Shown in the browser tab'],
  ['barter_products_link', '', 'Meesho app link to the barter product list (the button on Home)'],
  ['submissions_open', 'Yes', 'No = creators cannot add new orders (reels can still be added)'],
  ['max_refund_per_creator', '800', 'Most we refund per creator across all orders, in ₹. Leave blank for no cap'],
  ['content_deadline_days', '7', 'Days after delivery to post the reel (shown on the guide page)'],
  ['refund_timeline_days', '7', 'Working days after reel approval to refund (shown on the guide page)'],
  ['support_whatsapp', '', '10-digit number creators can message on WhatsApp'],
  ['support_email', '', 'Support email shown on the guide page'],
];

const DEFAULT_GUIDELINES = [
  ['Guidelines to get your refund', 1, 'The product should be clearly visible.'],
  ['Guidelines to get your refund', 2, 'Create your reel within 7 days of the product being delivered.'],
  ['Guidelines to get your refund', 3, 'Your content should be original and not made with AI.'],
  ['Guidelines to get your refund', 4, 'Talk about at least 1 key feature or benefit of the product.'],
  ['Guidelines to get your refund', 5, 'Show only this product in the reel.'],
];

const SAMPLE_CREATORS = [
  ['9999999999', '1234', 'Test Creator', 'test.creator', 'Test', 'Yes', 'Delete after testing'],
];

/* =========================  SETUP  ========================= */

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Kolkata');

  Object.keys(TABS).forEach((name) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      const headers = TABS[name];
      sh.getRange(1, 1, 1, headers.length).setValues([headers])
        .setFontWeight('bold').setBackground('#570A57').setFontColor('#FFFFFF');
      sh.setFrozenRows(1);
    }
  });

  // Phones, PINs and order IDs must stay text (no lost zeros, no 1.2E+10).
  textCols_(ss.getSheetByName('Creators'), ['phone', 'pin']);
  textCols_(ss.getSheetByName('Orders'), ['phone', 'order_id']);

  const orders = ss.getSheetByName('Orders');
  dropdown_(orders, 'order_status', STATUS.order);
  dropdown_(orders, 'content_status', STATUS.content);
  dropdown_(orders, 'refund_status', STATUS.refund);
  dropdown_(ss.getSheetByName('Creators'), 'active', ['Yes', 'No']);
  if (orders.getConditionalFormatRules().length === 0) statusColours_(orders);

  seed_('Settings', DEFAULT_SETTINGS);
  seed_('Guidelines', DEFAULT_GUIDELINES);
  seed_('Creators', SAMPLE_CREATORS);

  const blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('FOLDER_ID')) {
    const folder = DriveApp.createFolder('Creator Club Barter Collab – order screenshots');
    props.setProperty('FOLDER_ID', folder.getId());
  }
  if (!props.getProperty('API_KEY')) props.setProperty('API_KEY', Utilities.getUuid());

  showApiKey();
}

function showApiKey() {
  const props = PropertiesService.getScriptProperties();
  Logger.log('APPS_SCRIPT_KEY for Vercel: ' + props.getProperty('API_KEY'));
  Logger.log('Screenshots folder: https://drive.google.com/drive/folders/' + props.getProperty('FOLDER_ID'));
}

function textCols_(sh, headers) {
  headers.forEach((h) => {
    const col = TABS[sh.getName()].indexOf(h) + 1;
    sh.getRange(1, col, sh.getMaxRows(), 1).setNumberFormat('@');
  });
}

function dropdown_(sh, header, values) {
  const col = TABS[sh.getName()].indexOf(header) + 1;
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).build();
  sh.getRange(2, col, sh.getMaxRows() - 1, 1).setDataValidation(rule);
}

function statusColours_(sh) {
  const colours = {
    'Verified': '#D9F2E6', 'Approved': '#D9F2E6', 'Paid': '#B8E6CF',
    'Pending verification': '#FFF1CC', 'Pending review': '#FFF1CC',
    'Changes needed': '#FFE0CC', 'Rejected': '#FAD4DE',
  };
  const ranges = ['order_status', 'content_status', 'refund_status']
    .map((h) => sh.getRange(2, TABS.Orders.indexOf(h) + 1, sh.getMaxRows() - 1, 1));
  const rules = Object.keys(colours).map((text) => SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo(text).setBackground(colours[text]).setRanges(ranges).build());
  sh.setConditionalFormatRules(rules);
}

function seed_(name, rows) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (sh.getLastRow() > 1 || !rows.length) return;
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
}

/* =========================  WEB APP  ========================= */

function doGet() {
  return json_({ ok: true, service: 'mall-creator-collab', time: new Date().toISOString() });
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!req.key || req.key !== PropertiesService.getScriptProperties().getProperty('API_KEY')) {
      throw fail_('UNAUTHORIZED', 'Backend key mismatch. Check APPS_SCRIPT_KEY in Vercel.');
    }
    const handlers = {
      bootstrap: bootstrap_, login: me_, me: me_,
      submitOrder: submitOrder_, submitContent: submitContent_,
    };
    const fn = handlers[req.action];
    if (!fn) throw fail_('BAD_ACTION', 'Unknown action');
    out = Object.assign({ ok: true }, fn(req));
  } catch (x) {
    out = { ok: false, code: x.code || 'ERROR', error: x.code ? x.message : 'Something went wrong on our side. Try again in a minute.' };
    if (!x.code) console.error(x);
  }
  return json_(out);
}

/* ---------- actions ---------- */

function bootstrap_() {
  const s = settings_();
  const guidelines = readTable_('Guidelines')
    .filter((g) => String(g.text).trim())
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0))
    .map((g) => ({ section: String(g.section || 'Guidelines to get your refund'), text: String(g.text) }));
  const keys = ['program_name', 'barter_products_link', 'submissions_open', 'max_refund_per_creator', 'max_total_orders_per_creator',
    'content_deadline_days', 'refund_timeline_days', 'support_whatsapp', 'support_email'];
  const settings = {};
  keys.forEach((k) => { settings[k] = s[k] == null ? '' : String(s[k]); });
  return { settings, guidelines };
}

function me_(req) {
  const c = auth_(req);
  const orders = readTable_('Orders')
    .filter((r) => normPhone_(r.phone) === c.phone)
    .map((r) => ({
      submissionId: String(r.submission_id),
      submittedAt: date_(r.submitted_at),
      productId: String(r.product_id),
      productName: String(r.product_name),
      orderId: String(r.order_id),
      orderDate: date_(r.order_date),
      amountPaid: num_(r.amount_paid),
      orderStatus: String(r.order_status || 'Pending verification'),
      orderRemarks: String(r.order_remarks || ''),
      contentLink: String(r.content_link || ''),
      contentSubmittedAt: date_(r.content_submitted_at),
      contentStatus: String(r.content_status || (r.content_link ? 'Pending review' : 'Not submitted')),
      contentRemarks: String(r.content_remarks || ''),
      refundStatus: String(r.refund_status || 'Not eligible yet'),
      refundAmount: num_(r.refund_amount),
      refundPaidOn: date_(r.refund_paid_on),
    }))
    .reverse();

  const live = orders.filter((o) => o.orderStatus !== 'Rejected');
  const refundValue = (o) => Number(o.refundAmount || o.amountPaid) || 0;
  const stats = {
    ordersSubmitted: orders.length,
    ordersVerified: orders.filter((o) => o.orderStatus === 'Verified').length,
    contentSubmitted: orders.filter((o) => o.contentLink).length,
    contentApproved: orders.filter((o) => o.contentStatus === 'Approved').length,
    refundsApproved: orders.filter((o) => o.refundStatus === 'Approved' || o.refundStatus === 'Paid').length,
    refundsReceived: orders.filter((o) => o.refundStatus === 'Paid').length,
    amountReceived: orders.filter((o) => o.refundStatus === 'Paid').reduce((a, o) => a + refundValue(o), 0),
    amountPending: orders.filter((o) => o.refundStatus === 'Approved').reduce((a, o) => a + refundValue(o), 0),
    liveOrders: live.length,
    refundCommitted: live.reduce((a, o) => a + refundValue(o), 0),
  };
  return { creator: c, orders, stats };
}

function submitOrder_(req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const c = auth_(req);
    const s = settings_();
    if (isOff_(s.submissions_open)) throw fail_('CLOSED', 'New orders are paused right now.');

    const orderId = String(req.orderId || '').replace(/\s+/g, '');
    if (orderId.length < 5) throw fail_('BAD_ORDER', 'Enter the order ID from the Meesho app.');
    if (!(Number(req.amountPaid) > 0)) throw fail_('BAD_AMOUNT', 'Enter the amount you paid.');

    const all = readTable_('Orders');
    if (all.some((r) => String(r.order_id).replace(/\s+/g, '') === orderId)) {
      throw fail_('DUPLICATE', 'This order ID has already been added.');
    }
    const mine = all.filter((r) => normPhone_(r.phone) === c.phone && r.order_status !== 'Rejected');
    const totalCap = Number(s.max_total_orders_per_creator);
    if (totalCap && mine.length >= totalCap) {
      throw fail_('CAP_REACHED', 'You have reached the limit of ' + totalCap + ' orders for this program.');
    }
    if (!req.screenshot || !req.screenshot.data) throw fail_('NO_SCREENSHOT', 'Upload a screenshot of the order.');

    const screenshotUrl = saveScreenshot_(req.screenshot, c.phone + '_' + orderId);
    const tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
    const id = 'MC' + Utilities.formatDate(new Date(), tz, 'yyMMdd') + '-' +
      Math.random().toString(36).slice(2, 6).toUpperCase();

    append_('Orders', {
      submission_id: id, submitted_at: new Date(), phone: c.phone, creator_name: c.name,
      instagram_handle: c.handle, creator_segment: c.segment,
      order_id: orderId, order_date: req.orderDate || '', amount_paid: Number(req.amountPaid),
      screenshot_url: screenshotUrl, order_status: 'Pending verification',
      content_status: 'Not submitted', refund_status: 'Not eligible yet',
    });
    return { submissionId: id };
  } finally {
    lock.releaseLock();
  }
}

function submitContent_(req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const c = auth_(req);
    const link = igLink_(req.contentLink);
    if (!link) throw fail_('BAD_LINK', 'Paste the link to your Instagram reel. It starts with instagram.com/reel/');

    const rows = readTable_('Orders');
    const row = rows.find((r) => String(r.submission_id) === String(req.submissionId) && normPhone_(r.phone) === c.phone);
    if (!row) throw fail_('NOT_FOUND', "We couldn’t find that order on your account.");
    if (row.order_status === 'Rejected') throw fail_('REJECTED', 'This order was not accepted, so it cannot take a reel.');
    if (row.content_status === 'Approved') throw fail_('LOCKED', 'The reel for this order is already approved.');
    const usedElsewhere = rows.some((r) => r.content_link && igLink_(r.content_link) === link &&
      String(r.submission_id) !== String(row.submission_id));
    if (usedElsewhere) throw fail_('DUPLICATE', 'This reel is already added to another order.');

    const note = String(req.note || '').slice(0, 500);
    setCells_('Orders', row._row, {
      content_link: link, content_note: note, content_submitted_at: new Date(), content_status: 'Pending review',
    });
    append_('Content_Log', {
      logged_at: new Date(), submission_id: row.submission_id, phone: c.phone,
      order_id: row.order_id, content_link: link, content_note: note,
    });
    return { submissionId: String(row.submission_id) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- helpers ---------- */

function auth_(req) {
  const phone = normPhone_(req.phone);
  if (phone.length !== 10) throw fail_('BAD_LOGIN', 'Enter your 10-digit mobile number.');
  const c = readTable_('Creators').find((r) => normPhone_(r.phone) === phone);
  if (!c || isOff_(c.active)) {
    throw fail_('NOT_INVITED', "This number isn’t part of the collab yet. Message the Meesho creator team to join.");
  }
  const pin = String(c.pin || '').trim();
  if (pin && pin !== String(req.pin || '').trim()) throw fail_('BAD_PIN', 'That PIN is incorrect.');
  return {
    phone: phone,
    name: String(c.creator_name || ''),
    handle: String(c.instagram_handle || '').replace(/^@/, ''),
    segment: String(c.segment || ''),
  };
}

function readTable_(name) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const values = sh.getDataRange().getValues();
  const headers = values.shift().map((h) => String(h).trim());
  return values
    .map((r, i) => {
      const o = { _row: i + 2 };
      headers.forEach((h, j) => { if (h) o[h] = r[j]; });
      return o;
    })
    .filter((o) => headers.some((h) => h && o[h] !== '' && o[h] !== null));
}

function append_(name, obj) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map((h) => String(h).trim());
  sh.appendRow(headers.map((h) => (obj[h] === undefined ? '' : obj[h])));
}

function setCells_(name, row, obj) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  const headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map((h) => String(h).trim());
  Object.keys(obj).forEach((k) => {
    const col = headers.indexOf(k) + 1;
    if (col > 0) sh.getRange(row, col).setValue(obj[k]);
  });
}

function settings_() {
  const out = {};
  readTable_('Settings').forEach((r) => { if (r.key) out[String(r.key).trim()] = r.value; });
  return out;
}

function saveScreenshot_(file, baseName) {
  const folder = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER_ID'));
  const mime = /^image\/(jpeg|png|webp)$/.test(file.mimeType) ? file.mimeType : 'image/jpeg';
  const bytes = Utilities.base64Decode(String(file.data).replace(/^data:[^,]+,/, ''));
  if (bytes.length > 6 * 1024 * 1024) throw fail_('TOO_BIG', 'That screenshot is too large. Try a smaller one.');
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const blob = Utilities.newBlob(bytes, mime, baseName.replace(/[^\w-]/g, '_') + '.' + ext);
  return folder.createFile(blob).getUrl();
}

function igLink_(v) {
  const m = String(v || '').trim().match(/^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/i);
  if (!m) return '';
  const kind = m[1].toLowerCase() === 'reels' ? 'reel' : m[1].toLowerCase();
  return 'https://www.instagram.com/' + kind + '/' + m[2] + '/';
}

function isOff_(v) {
  return ['NO', 'FALSE', 'N', '0', 'OFF'].indexOf(String(v == null ? '' : v).trim().toUpperCase()) !== -1;
}

function normPhone_(v) {
  return String(v == null ? '' : v).replace(/\D/g, '').slice(-10);
}

function num_(v) {
  const n = Number(v);
  return v === '' || v == null || isNaN(n) ? '' : n;
}

function date_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'dd MMM yyyy');
  }
  return String(v || '');
}

function fail_(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
