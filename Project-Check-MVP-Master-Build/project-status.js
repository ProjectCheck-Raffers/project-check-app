/* Project status from uploads (9 Dec 2026).
 * Reads only PDF and DOCX text already extracted from the client's uploads and works out, in plain words,
 * where the project seems to be: planning, Building Control, start, civils, ordering.
 * Keyword, regex and date rules only. No scoring, no AI. The client is asked nothing new.
 * Photos (.jpg .jpeg .png) and DWG files are never read.
 * It is a guide for the Stage 2 call and never confirms anything.
 * Exposes window.pcProjectStatus.assess(project, today) and, for node tests, module.exports. */
(function (root) {
  'use strict';

  var MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var MON = 'january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec';
  var DATE_SRC = '(?<!\\d)(?:(\\d{4})-(\\d{1,2})-(\\d{1,2})|(\\d{1,2})[\\/.\\-](\\d{1,2})[\\/.\\-](\\d{4})|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(' + MON + ')(?![a-z])\\.?,?\\s+(\\d{4}))';
  var NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  var NUM_SRC = '\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten';

  // ---------- dates (all held as UTC midnight milliseconds) ----------
  function mk(y, m, d) {
    var t = Date.UTC(y, m, d), x = new Date(t);
    return (x.getUTCFullYear() === y && x.getUTCMonth() === m && x.getUTCDate() === d) ? t : null;
  }
  function firstDate(str) {
    var re = new RegExp(DATE_SRC, 'g'), m;
    while ((m = re.exec(str))) {
      var t = null;
      if (m[1]) t = mk(+m[1], +m[2] - 1, +m[3]);
      else if (m[4]) t = mk(+m[6], +m[5] - 1, +m[4]);
      else t = mk(+m[9], MONTH_NAMES.map(function (n) { return n.slice(0, 3).toLowerCase(); }).indexOf(m[8].slice(0, 3)), +m[7]);
      if (t !== null) return { t: t, at: m.index };
    }
    return null;
  }
  function fmt(t) { var d = new Date(t); return d.getUTCDate() + ' ' + MONTH_NAMES[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function addMonths(t, n) {
    var d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
    var yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
    var last = new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
    return Date.UTC(yy, mm, Math.min(day, last));
  }
  // Date found within a short distance after a label. Never guesses: null when nothing is next to the label.
  function dateAfter(text, labelSrc) {
    var re = new RegExp('(?:' + labelSrc + ')', 'g'), m;
    while ((m = re.exec(text))) {
      var d = firstDate(text.substr(m.index + m[0].length, 45));
      if (d && d.at <= 30) return d.t;
      if (m[0].length === 0) re.lastIndex++;
    }
    return null;
  }

  // ---------- phrases ----------
  var GRANT_RE = [
    /planning permission is (?:hereby )?granted/, /permission is hereby granted/, /granted subject to/,
    /approved subject to conditions?/, /decision\s*[:\-]?\s*(?:granted|approved?)\b/, /notice of decision[^.]{0,200}?\b(?:granted|approved)\b/
  ];
  var REFUSAL_RE = [
    /planning permission is (?:hereby )?refused/, /permission is hereby refused/, /notice of refusal/, /reasons? for refusal/,
    /refused planning permission/, /decision\s*[:\-]?\s*refus(?:ed|al)\b/
  ];
  var ORDER_RE = /order confirmation|confirmation of order|sales order|order acknowledg[e]?ment|deposit invoice|proforma invoice|deposit (?:due|required|payment)|purchase order confirmation/;
  var PRE_COMMENCE_RE = /before (?:any )?(?:the )?development(?: hereby (?:permitted|approved))? (?:is |are )?(?:commences?|commenced|begins?|begun|starts?|started)|prior to (?:the )?commencement|pre-commencement|before (?:any )?works? (?:is |are )?(?:commences?|commenced|begins?|begun|starts?|started)|before commencement/;
  var DISCHARGE_STRONG_RE = /approval of details reserved by condition|conditions? (?:\(s\) )?(?:[^.]|\bnos?\.){0,80}?(?:has|have|is|are) (?:hereby |now )?(?:been )?discharged|conditions?\(s\)[^.]{0,80}?discharged/;
  var DISCHARGE_WEAK_RE = /discharge of conditions?/;
  var TEMP_RE = [
    /temporary (?:planning )?permission/, /temporary use/, /temporary (?:building|structure)/, /for a limited period/,
    /shall be removed[^.]{0,160}?on or before/, /expires on/, /for a period of (?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) (?:years?|months?)/
  ];
  var BC_CTX = /building control|building regulations|building standards/;
  var BC_PHRASE = /initial notice|building regulations plans approved|plans approved|full plans approval|approval letter/;
  var F10_RE = /\bf10\b|notification of construction project|construction phase (?:health and safety )?plan/;
  var COMMENCE_RE = /commencement notice|notice of commencement|notice of initiation of development|initiation of development/;
  var INSPECT_RE = /inspection report|site visit|inspection|inspected on|visit report/;
  var CIVILS_RE = /(?:civils?|groundworks?)\s+(?:quote|quotation|tender|estimate)|foundation (?:drawing|plan|layout|design)|pad foundations/;

  function anyMatch(list, text) { return list.some(function (r) { return r.test(text); }); }
  // "grant of planning permission" is also used inside refusal reasons ("would not justify the grant of..."), so those are ignored.
  function isGrant(low) {
    if (anyMatch(GRANT_RE, low)) return true;
    var re = /grant of planning permission/g, m;
    while ((m = re.exec(low))) {
      if (!/refus|not justify|not warrant|would not|cannot|unable to|no justification|not support/.test(low.slice(Math.max(0, m.index - 70), m.index))) return true;
    }
    return false;
  }

  // ---------- file helpers ----------
  function ext(e) { var m = /\.([a-z0-9]+)$/i.exec(String(e && e.name || '')); return m ? m[1].toLowerCase() : ''; }
  function kind(e) {
    var x = ext(e), t = String(e && e.type || '').toLowerCase();
    if (x === 'pdf' || (!x && t.indexOf('pdf') >= 0)) return 'pdf';
    if (x === 'docx' || (!x && t.indexOf('wordprocessingml') >= 0)) return 'docx';
    if (x === 'jpg' || x === 'jpeg' || x === 'png') return 'photo';
    if (x === 'dwg') return 'dwg';
    return 'other';
  }
  var NO_TEXT_STATUS = { UNSUPPORTED: 1, EXTRACTION_FAILED: 1, OCR_REQUIRED: 1 };
  function readableText(e) {
    var s = e && e.extractionStatus;
    if (s && NO_TEXT_STATUS[s]) return '';
    var t = typeof (e && e.extractedText) === 'string' ? e.extractedText : '';
    return t.replace(/\s+/g, ' ').trim().length >= 15 ? t : '';
  }
  function uniq(a) { var s = {}; return a.filter(function (x) { if (s[x]) return false; s[x] = 1; return true; }); }

  // ---------- numbered conditions ----------
  function splitConditions(orig, low) {
    var re = /(?:^|\s)(?:condition\s+(?:no\.?\s*)?(\d{1,2})\s*[:.\-]|\((\d{1,2})\)|(\d{1,2})\.)\s+(?=[a-z])/g, m, marks = [], next = 1;
    while ((m = re.exec(low))) {
      var n = +(m[1] || m[2] || m[3]);
      if (n === next) { marks.push({ n: n, start: m.index + m[0].length }); next++; }
      re.lastIndex = m.index + Math.max(1, m[0].length - 1);
    }
    var src = orig.length === low.length ? orig : low;
    return marks.map(function (k, i) {
      var end = i + 1 < marks.length ? marks[i + 1].start : Math.min(low.length, k.start + 1500);
      return { n: k.n, text: src.slice(k.start, end).trim(), low: low.slice(k.start, end) };
    });
  }
  // Snippet of one condition: ends at its own sentence, with no stray number of the next condition ("3." or "(4)").
  var STRAY_NUM_RE = /\s*(?:condition\s+(?:no\.?\s*)?\d{1,2}\s*[:.\-]?|\(\d{1,2}\)|\d{1,2}\.)\s*$/i;
  function conditionSnippet(text) {
    var s = String(text).replace(STRAY_NUM_RE, '').trim();
    var m = /^[\s\S]*?[^\s.!?][.!?](?=\s|$)/.exec(s);
    if (m) s = m[0];
    return s.slice(0, 120).replace(STRAY_NUM_RE, '').trim();
  }
  function dischargeNumbers(low) {
    var re = /conditions?(?:\(s\))?\s*(?:nos?\.?\s*)?(\d{1,2}(?:\s*(?:,|and|&)\s*\d{1,2})*)/g, m, out = [];
    while ((m = re.exec(low))) (m[1].match(/\d{1,2}/g) || []).forEach(function (x) { out.push(+x); });
    return out;
  }

  // ---------- sections (9 Dec 2026): each row is drawn on one of three section screens ----------
  var SECTIONS = ['planning', 'regs', 'cdm'];
  var SECTION_OF_LABEL = {
    'Planning applied for, no decision yet': 'planning', 'Planning granted': 'planning', 'Planning refused': 'planning', 'Clear before work starts': 'planning',
    'Condition cleared': 'planning', 'Temporary permission': 'planning', 'Permission may have lapsed': 'planning', 'Not matching, check on call': 'planning',
    'Building Control in place': 'regs', 'Start notified': 'regs', 'Work started': 'regs',
    'Start planned': 'cdm', 'Civils planned': 'cdm', 'Building ordered': 'cdm', 'Photos to check on call': 'cdm'
  };
  function rowsFor(result, section) {
    return (result && Array.isArray(result.rows) ? result.rows : []).filter(function (r) { return r.section === section; });
  }
  var HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escHtml(v) { return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) { return HTML_ESC[c]; }); }
  // Shared markup: the status rows of one section (same ps-card markup as before). Empty string when the section has no rows.
  // callList (optional) adds the "To go through on your Stage 2 call" list inside the same card (Stage 2 summary).
  function cardMarkup(rows, callList) {
    if (!rows || !rows.length) return '';
    return '<div class="card ps-card"><h3>Project status from your documents</h3><p class="meta">Read from the PDF and Word files you have uploaded. Photos and DWG files are not read. This is a guide for your Stage 2 call and does not confirm anything.</p><div class="ps-rows">' +
      rows.map(function (r) {
        return '<div class="ps-row"><div class="ps-head"><span class="ps-pill ps-' + escHtml(r.tone) + '">' + escHtml(r.label) + '</span><span class="ps-area">' + escHtml(r.area) + '</span></div><p class="ps-detail">' + escHtml(r.detail) + '</p>' +
          (r.files && r.files.length ? '<p class="ps-from">From: ' + r.files.map(escHtml).join(', ') + '</p>' : '') + '</div>';
      }).join('') + '</div>' + callListMarkup(callList) + '</div>';
  }
  // Stage 2 summary: every drawn row from all three sections (the stored "Overall" row is never drawn), then the call list, in one card.
  function summaryMarkup(result) {
    var rows = (result && Array.isArray(result.rows) ? result.rows : []).filter(function (r) { return SECTIONS.indexOf(r.section) >= 0; });
    return cardMarkup(rows, result && result.callList);
  }
  // Shared markup: the "to go through on your Stage 2 call" list. Empty string when there are no lines.
  function callListMarkup(callList) {
    if (!callList || !callList.length) return '';
    return '<div class="ps-call"><h4>To go through on your Stage 2 call</h4><ul>' + callList.map(function (x) { return '<li>' + escHtml(x) + '</li>'; }).join('') + '</ul></div>';
  }

  // ---------- main ----------
  function assess(project, today) {
    var t0 = today instanceof Date ? today : new Date();
    var todayT = Date.UTC(t0.getFullYear(), t0.getMonth(), t0.getDate());
    var nation = project && project.facts && project.facts.regsNation || '';
    var yearsByNation = { England: 3, Scotland: 3, Wales: 5, 'Northern Ireland': 5 };
    var evidence = project && Array.isArray(project.evidence) ? project.evidence : [];

    var rows = [], callList = [];
    var photos = [], docs = [];
    var has = { planning: false, bc: false, startNotice: false, plannedStart: false, ordered: false, civils: false };
    var anyFound = false;
    // Every row belongs to one of the three section screens (SECTION_OF_LABEL); the Need info rows pass their section explicitly.
    function row(area, label, tone, detail, files, section) { rows.push({ area: area, label: label, tone: tone, detail: detail, files: uniq(files || []), section: section || SECTION_OF_LABEL[label] || 'none' }); }

    evidence.forEach(function (e) {
      if (!e) return;
      var k = kind(e), name = String(e.name || 'Unnamed file');
      if (k === 'photo') { photos.push(name); return; }
      if (k === 'pdf' || k === 'docx') {
        var text = readableText(e);
        if (!text) { callList.push(name + ' could not be read: bring it to the call'); return; }
        var orig = text.replace(/\s+/g, ' ').trim();
        docs.push({ name: name, orig: orig, low: orig.toLowerCase() });
      }
    });

    var grants = [], refusals = [], starts = [], precond = [], discharges = [], mismatches = [];
    var acks = [];

    docs.forEach(function (d) {
      var low = d.low, name = d.name;
      var grant = isGrant(low), refusal = anyMatch(REFUSAL_RE, low);
      var strongDis = DISCHARGE_STRONG_RE.test(low), weakDis = DISCHARGE_WEAK_RE.test(low);
      var discharge = strongDis || (weakDis && !grant);
      if (discharge) grant = false;
      var planCtx = /planning|local planning authority|council|application reference/.test(low);

      if (grant && refusal) {
        mismatches.push({ files: [name], detail: name + ' contains wording for both a grant and a refusal of planning permission. Project Check cannot tell which is right.' });
        has.planning = true; anyFound = true;
        return; // planning decision is exclusive: nothing else is read from it
      }
      if (grant) {
        grants.push(readGrant(d)); has.planning = true; anyFound = true;
      } else if (refusal) {
        refusals.push(name); has.planning = true; anyFound = true;
        row('Planning', 'Planning refused', 'flag', 'Read from ' + name + '. The notice says planning permission was refused.', [name]);
        callList.push('Planning refused (' + name + '): bring it to the call');
      }
      if (grant || refusal) {
        // Planning decisions are exclusive: not also read as acknowledgement or commencement notice (or any other type).
        if (grant) readTemporary(d, grants[grants.length - 1].date);
        if (grant) readPrecommencement(d, true);
        return;
      }

      if (discharge) {
        var nums = dischargeNumbers(low);
        discharges.push({ name: name, nums: nums });
        if (!nums.length) callList.push('Discharge letter found (' + name + '): check which conditions it clears');
        has.planning = true; anyFound = true;
      }

      var isOrder = ORDER_RE.test(low);
      if (!discharge && planCtx && /acknowledg|validat|receipt|we have received|has been received|is valid|has been registered|registered your application|valid application/.test(low) && !isOrder) {
        acks.push({ name: name }); has.planning = true; anyFound = true;
      }
      if (!discharge) readPrecommencement(d, false);
      readTemporary(d, null);

      var bcCtx = BC_CTX.test(low);
      if ((bcCtx && BC_PHRASE.test(low)) || /building warrant[^.]{0,80}?(?:granted|issued)|(?:granted|issued)[^.]{0,80}?building warrant/.test(low)) {
        row('Building Control', 'Building Control in place', 'ok', 'Read from ' + name + '. Building Control paperwork was found. This does not mean work has started.', [name]);
        has.bc = true; anyFound = true;
      }
      if (F10_RE.test(low)) {
        var sd = dateAfter(low, '\\b(?:planned start|proposed start|expected start|start|commencement)(?: date)?(?: of (?:construction )?works?)?\\s*[:\\-]?\\s*(?:on |is |date )?');
        if (sd !== null) { starts.push({ name: name, t: sd }); row('Start', 'Start planned', 'info', 'Read from ' + name + '. Planned start ' + fmt(sd) + '. This does not mean work has started.', [name]); }
        else { row('Start', 'Start planned', 'info', 'Read from ' + name + '. The planned start date could not be found next to its label. This does not mean work has started.', [name]); callList.push('Planned start date not found in ' + name + ': bring it to the call'); }
        has.plannedStart = true; anyFound = true;
      }
      if (COMMENCE_RE.test(low)) {
        var cd = dateAfter(low, '\\b(?:date of commencement|commencing|commence on|start date|date of initiation)\\s*[:\\-]?\\s*(?:on |is )?');
        if (cd === null) cd = dateAfter(low, '\\b(?:date of notice|date of issue|date issued|dated)\\s*[:\\-]?\\s*');
        if (cd !== null) { starts.push({ name: name, t: cd, notified: true }); row('Start', 'Start notified', 'ok', 'Read from ' + name + '. Start date ' + fmt(cd) + '. A start notice is not proof that work has happened.', [name]); }
        else { starts.push({ name: name, t: null, notified: true }); row('Start', 'Start notified', 'ok', 'Read from ' + name + '. The start date could not be found next to its label. A start notice is not proof that work has happened.', [name]); callList.push('Start date not found in ' + name + ': bring it to the call'); }
        has.startNotice = true; anyFound = true;
      }
      if (bcCtx && INSPECT_RE.test(low)) {
        var id = dateAfter(low, '\\b(?:inspected on|date of inspection|date of visit|site visit|inspection|visit)(?: report)?(?: date)?\\s*[:\\-]?\\s*(?:on )?');
        starts.push({ name: name, t: id, inspected: true });
        row('Start', 'Work started', 'ok', 'Read from ' + name + '. A Building Control inspection or site visit was recorded' + (id !== null ? ' on ' + fmt(id) : '; the date was not found') + '.', [name]);
        has.startNotice = true; has.bc = true; anyFound = true;
      }
      if (CIVILS_RE.test(low)) {
        row('Civils', 'Civils planned', 'info', 'Read from ' + name + '. This is a quote or drawing for the groundworks and does not show that any work has begun.', [name]);
        has.civils = true; anyFound = true;
      }
      if (isOrder) {
        row('Building ordered', 'Building ordered', 'info', 'Read from ' + name + '. This shows an order or deposit. It is not proof of delivery or of any work on site.', [name]);
        has.ordered = true; anyFound = true;
      }
    });

    function readGrant(d) {
      var low = d.low, name = d.name;
      var gd = dateAfter(low, '\\b(?:date of decision|decision date|date of issue|date issued|date of notice|dated)\\s*[:\\-]?\\s*');
      var limit = null, re = new RegExp('\\b(' + NUM_SRC + ')\\b(?:\\s*\\(\\d{1,2}\\))?\\s+years?', 'g'), m;
      while ((m = re.exec(low))) {
        var ctx = low.slice(Math.max(0, m.index - 120), m.index + m[0].length + 120);
        if (/\b(?:begun|commenced|commence|begin|start|started)\b/.test(ctx) && /expir|within|not later than|before the/.test(ctx)) { limit = NUM_WORDS[m[1]] || +m[1]; break; }
      }
      var parts = ['Read from ' + name + '.'], startBy = null, files = [name];
      if (gd === null) {
        parts.push('Grant date not found next to its label.');
        callList.push('Planning grant date not found in ' + name + ': bring it to the call');
      } else {
        parts.push('Grant date ' + fmt(gd) + '.');
        if (limit) { startBy = addMonths(gd, limit * 12); parts.push('Start by ' + fmt(startBy) + ' (' + limit + ' year' + (limit > 1 ? 's' : '') + ', time limit stated in the notice).'); }
        else if (yearsByNation[nation]) { var y = yearsByNation[nation]; startBy = addMonths(gd, y * 12); parts.push('Start by ' + fmt(startBy) + ' (' + y + ' years, ' + nation + ').'); }
        else { parts.push('Start-by date not worked out: nation not known.'); callList.push('Start-by date not worked out for ' + name + ': nation not known. Bring it to the call'); }
      }
      var conds = splitConditions(d.orig, low);
      parts.push(conds.length ? conds.length + (conds.length === 1 ? ' condition found.' : ' conditions found.') : 'No numbered conditions found.');
      row('Planning', 'Planning granted', 'ok', parts.join(' '), files);
      return { name: name, date: gd, startBy: startBy };
    }

    function readPrecommencement(d, isGrantDoc) {
      var low = d.low, name = d.name;
      if (!isGrantDoc && !(/planning|local planning authority/.test(low) && /conditions?\b/.test(low))) return;
      var conds = splitConditions(d.orig, low), found = false;
      conds.forEach(function (c) {
        if (PRE_COMMENCE_RE.test(c.low)) { precond.push({ name: name, n: c.n, text: conditionSnippet(c.text) }); found = true; }
      });
      if (!found && !conds.length) {
        var m = PRE_COMMENCE_RE.exec(low);
        if (m) {
          var src = d.orig.length === low.length ? d.orig : low;
          precond.push({ name: name, n: null, text: src.slice(Math.max(0, m.index - 40), m.index + 80).trim().slice(0, 120) });
          callList.push('Check which conditions in ' + name + ' must be cleared before work starts');
          found = true;
        }
      }
      if (found) { has.planning = true; anyFound = true; }
    }

    function readTemporary(d, grantDate) {
      var low = d.low, name = d.name;
      var phrase = anyMatch(TEMP_RE, low);
      var until = dateAfter(low, '\\buntil\\s+');
      if (!(phrase || until !== null)) return;
      if (!/planning|permission|council/.test(low)) return;
      var end = dateAfter(low, '\\b(?:on or before|no later than|expires on)\\s*[:\\-]?\\s*');
      if (end === null) end = until;
      if (end === null && grantDate !== null && grantDate !== undefined) {
        var p = /for a period of (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) (year|month)s?/.exec(low);
        if (p) { var n = NUM_WORDS[p[1]] || +p[1]; end = addMonths(grantDate, p[2] === 'year' ? n * 12 : n); }
      }
      if (end === null && grantDate === null) {
        var q = /for a period of (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) (year|month)s?/.exec(low);
        if (q) {
          var gd2 = dateAfter(low, '\\b(?:date of decision|decision date|date of issue|date issued|date of notice|dated)\\s*[:\\-]?\\s*');
          if (gd2 !== null) { var n2 = NUM_WORDS[q[1]] || +q[1]; end = addMonths(gd2, q[2] === 'year' ? n2 * 12 : n2); }
        }
      }
      has.planning = true; anyFound = true;
      if (end !== null) row('Planning', 'Temporary permission', 'flag', 'Read from ' + name + '. The permission looks temporary and ends on ' + fmt(end) + '.', [name]);
      else {
        row('Planning', 'Temporary permission', 'flag', 'Read from ' + name + '. The permission looks temporary but no end date could be found.', [name]);
        callList.push('Temporary permission end date not found in ' + name + ': bring it to the call');
      }
    }

    // acknowledgement rows (never a grant); hidden once a decision has been found
    if (!grants.length && !refusals.length) {
      acks.forEach(function (a) {
        row('Planning', 'Planning applied for, no decision yet', 'info', 'Read from ' + a.name + '. This is an acknowledgement or receipt only. It is not a decision.', [a.name]);
      });
    }

    // Civils from the file name alone (rule 11): only when no row for that file was already made from its text.
    evidence.forEach(function (e) {
      if (!e || kind(e) === 'photo' || !/foundation/i.test(String(e.name || ''))) return;
      var name = String(e.name);
      if (rows.some(function (r) { return r.label === 'Civils planned' && r.files.indexOf(name) >= 0; })) return;
      row('Civils', 'Civils planned', 'info', 'From the file name (' + name + '). This is planning for the groundworks and does not show that any work has begun.', [name]);
      has.civils = true; anyFound = true;
    });

    // pre-commencement conditions and discharge letters
    precond.forEach(function (c) {
      var cleared = c.n !== null ? discharges.filter(function (x) { return x.nums.indexOf(c.n) >= 0; }) : [];
      var head = (c.n !== null ? 'Condition ' + c.n + ': ' : 'Condition (number not found): ') + '"' + c.text + '". Read from ' + c.name + '.';
      if (cleared.length) row('Planning', 'Condition cleared', 'ok', head + ' Cleared (discharge letter: ' + cleared[0].name + ').', [c.name].concat(cleared.map(function (x) { return x.name; })));
      else row('Planning', 'Clear before work starts', 'flag', head + ' This is to be cleared before work starts.', [c.name]);
    });

    // lapse
    var startEvidence = starts.length > 0;
    if (grants.length && !startEvidence && grants.every(function (g) { return g.startBy !== null && g.startBy < todayT; })) {
      row('Planning', 'Permission may have lapsed', 'flag', 'The start-by date (' + grants.map(function (g) { return fmt(g.startBy); }).join(', ') + ') has passed and no start notice or Building Control inspection report was uploaded. Ask the council whether the permission is still live.', grants.map(function (g) { return g.name; }));
      callList.push('Permission may have lapsed: ask the council whether it is still live');
    }

    // contradictions
    if (grants.length && refusals.length) mismatches.push({ files: grants.map(function (g) { return g.name; }).concat(refusals), detail: 'One file says planning was granted and another says it was refused. Project Check cannot tell which is right.' });
    var dated = grants.filter(function (g) { return g.date !== null; });
    if (dated.length) {
      var earliest = dated.reduce(function (a, b) { return b.date < a.date ? b : a; });
      starts.forEach(function (s) {
        if (s.t !== null && s.t < earliest.date) mismatches.push({ files: [s.name, earliest.name], detail: 'The start date in ' + s.name + ' (' + fmt(s.t) + ') is earlier than the planning grant date in ' + earliest.name + ' (' + fmt(earliest.date) + '). Project Check cannot tell which is right.' });
      });
    }
    mismatches.forEach(function (m) {
      row('Check', 'Not matching, check on call', 'flag', m.detail, m.files);
      callList.push('Not matching, check on call: ' + uniq(m.files).join(' and '));
    });

    // photos (never read)
    if (photos.length) {
      row('Photos', 'Photos to check on call', 'info', photos.length + (photos.length === 1 ? ' photo was' : ' photos were') + ' uploaded. Photos are not read.', photos);
      callList.push('Site photos are not read: bring them to the call (' + photos.join(', ') + ')');
    }

    // need info: one row per area, each on the section screen where that document belongs
    [['planning', 'Planning', 'planning'], ['bc', 'Building Control', 'regs'], ['startNotice', 'Start notice', 'regs'], ['plannedStart', 'Planned start', 'cdm'], ['ordered', 'Building ordered', 'cdm'], ['civils', 'Civils', 'cdm']].forEach(function (a) {
      if (!has[a[0]]) {
        row(a[1], 'Need info', 'need', 'No ' + a[1].toLowerCase() + ' document was found in your uploads.', [], a[2]);
        callList.push('Need info: ' + a[1] + '. Upload it or bring it to your Stage 2 call.');
      }
    });
    var needInfo = !anyFound;
    if (needInfo) rows.unshift({ area: 'Overall', label: 'Need info', tone: 'need', detail: 'Nothing relevant was found in your uploads yet.', files: [], section: 'none' }); // stays in the data, never drawn

    return { rows: rows, callList: uniq(callList), needInfo: needInfo };
  }

  var api = { assess: assess, formatDate: fmt, rowsFor: rowsFor, cardMarkup: cardMarkup, callListMarkup: callListMarkup, summaryMarkup: summaryMarkup, SECTIONS: SECTIONS };
  if (typeof window !== 'undefined') root.pcProjectStatus = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
