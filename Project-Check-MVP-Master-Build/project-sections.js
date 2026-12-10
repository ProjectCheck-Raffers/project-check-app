/* Project sections (9 Dec 2026, second round).
 * Three one-screen section pages: Planning, Building Regulations, Health and safety on site (CDM).
 * Each page holds only its own questions, uses the SAME fact keys, options and wording as before (so every saved answer still loads
 * and the regs checker still reads it), and has one "Save and continue" button that saves every field on that page at once.
 * 10 Dec 2026: two modes, each with its own route names so a Stage 1 URL can never show Stage 2 content.
 *  - Stage 1 mode (route sectionPlanning / sectionRegs / sectionCdm): the questions only. No upload readings, no status rows,
 *    no call list, no Building Control help or links, no "Stage 2" label. Back and next stay in the Stage 1 flow.
 *  - Stage 2 mode (route stage2Planning / stage2Regs / stage2Cdm, opened from the Stage 2 summary once Stage 1 is complete):
 *    the same questions plus the Stage 2-only content (Building Control help, referral and links, upload help) and that
 *    section's status rows from project-status.js. Back and next return to the Stage 2 summary.
 * Pure helpers (field map, validation, save rules) have no DOM and are tested in tests/project-sections.test.js.
 * The page itself is drawn by render(), which app.js calls with a small deps object (routing, storage, shared helpers).
 * Exposes window.pcProjectSections and, for node tests, module.exports. */
(function (root) {
  'use strict';

  // ---------- section map ----------
  // keys = every fact the page shows. The same key never appears in two sections.
  var SECTIONS = {
    planning: { route: 'sectionPlanning', stage2Route: 'stage2Planning', name: 'Planning', next: 'regs', keys: ['buildingDuration', 'tempOver60Days', 'regsFlammable'] },
    // 10 Dec 2026: people inside, sleeping, offices/welfare, fire wall, wall and roof finish and racking (fire, structure and use) moved here from their own Stage 1 pages.
    regs: { route: 'sectionRegs', stage2Route: 'stage2Regs', name: 'Building Regulations', next: 'cdm', keys: ['base', 'regsPeopleInside', 'regsPeopleBusiest', 'regsSleeping', 'regsOfficesWelfare', 'regsFireWall', 'regsFinish', 'regsMezzanine', 'regsMezzanineUse', 'regsRacking'] },
    // 10 Dec 2026: overhead crane (lifting on site) moved here from its own Stage 1 page.
    cdm: { route: 'sectionCdm', stage2Route: 'stage2Cdm', name: 'Health and safety on site', next: '', keys: ['undergroundServices', 'otherFirms', 'siteInUseDuringBuild', 'regsCrane'] }
  };
  var ORDER = ['planning', 'regs', 'cdm'];
  // Field element ids on the page (otherFirms is a group of checkboxes named psecOtherFirms).
  var FIELD_IDS = {
    buildingDuration: 'psecDuration', tempOver60Days: 'psecOver60', regsFlammable: 'psecFlammable',
    base: 'psecBase', regsMezzanine: 'psecMezzanine', regsMezzanineUse: 'psecMezzanineUse', regsPeopleBusiest: 'psecPeople',
    undergroundServices: 'psecUnderground', otherFirms: 'psecOtherFirms', siteInUseDuringBuild: 'psecSiteInUse',
    regsPeopleInside: 'psecPeopleInside', regsSleeping: 'psecSleeping', regsOfficesWelfare: 'psecOffices', regsFireWall: 'psecFireWall',
    regsFinish: 'psecFinish', regsRacking: 'psecRacking', regsCrane: 'psecCrane'
  };
  // Old edit-field ids (Edit project details page) -> where the item lives now.
  var OLD_FIELD_TARGETS = {
    psDuration: { section: 'planning', field: FIELD_IDS.buildingDuration },
    psOver60: { section: 'planning', field: FIELD_IDS.tempOver60Days },
    psExistingBase: { section: 'regs', field: FIELD_IDS.base },
    psOtherFirms: { section: 'cdm', field: FIELD_IDS.otherFirms },
    psSiteInUse: { section: 'cdm', field: FIELD_IDS.siteInUseDuringBuild }
  };
  var ALONE_FIRMS = ['None yet', 'Not sure'];

  function sectionOfKey(key) {
    for (var i = 0; i < ORDER.length; i++) if (SECTIONS[ORDER[i]].keys.indexOf(key) >= 0) return ORDER[i];
    return '';
  }
  function sectionOfRoute(routeName) {
    for (var i = 0; i < ORDER.length; i++) if (SECTIONS[ORDER[i]].route === routeName || SECTIONS[ORDER[i]].stage2Route === routeName) return ORDER[i];
    return '';
  }
  // 'stage2' only for the Stage 2 route names; everything else is Stage 1.
  function modeOfRoute(routeName) {
    for (var i = 0; i < ORDER.length; i++) if (SECTIONS[ORDER[i]].stage2Route === routeName) return 'stage2';
    return 'stage1';
  }
  function routeFor(section, mode) { return SECTIONS[section] ? (mode === 'stage2' ? SECTIONS[section].stage2Route : SECTIONS[section].route) : ''; }
  function allKeys() { return ORDER.reduce(function (a, s) { return a.concat(SECTIONS[s].keys); }, []); }
  function has(v) { return v !== undefined && v !== null && String(v).trim() !== ''; }

  // ---------- validation and save rules (pure) ----------
  // values holds only the fields that are on the page. Blank answers are allowed; a filled headcount must be a whole number.
  function validate(values) {
    var n = values && values.regsPeopleBusiest;
    if (has(n) && !/^\d+$/.test(String(n).trim())) return 'Enter a whole number, 0 or more.';
    return '';
  }
  // Returns the next facts object. Only keys in `values` are read and written; every other fact (hsManager, reuse answers, saved answers
  // for fields not on this page, anything else) is copied through untouched. A blank answer clears the key, as setOrClear does in projectSettings.
  // opts.needsOver60(nation, duration) is the Scottish follow-up rule.
  function applyAnswers(facts, section, values, opts) {
    var next = {}, k;
    for (k in facts) if (Object.prototype.hasOwnProperty.call(facts, k)) next[k] = facts[k];
    var mine = SECTIONS[section] ? SECTIONS[section].keys : [];
    var nation = next.regsNation;
    function setOrClear(key, value) {
      if (value !== '' && value !== undefined && value !== null) next[key] = value; else delete next[key];
    }
    var effective = function (key) { return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : facts[key]; };
    mine.forEach(function (key) {
      if (!Object.prototype.hasOwnProperty.call(values, key)) return;
      var v = values[key];
      if (key === 'otherFirms') {
        var ticked = Array.isArray(v) ? v.filter(function (x) { return has(x); }) : [];
        if (ticked.length) next.otherFirms = ticked; else delete next.otherFirms;
      } else if (key === 'tempOver60Days') {
        var need = opts && typeof opts.needsOver60 === 'function' && opts.needsOver60(nation, effective('buildingDuration'));
        setOrClear(key, need ? String(v == null ? '' : v) : '');
      } else if (key === 'regsMezzanineUse') {
        // Asked only when the mezzanine answer is Yes; otherwise the saved answer is left as it is.
        if (effective('regsMezzanine') === 'Yes') setOrClear(key, String(v == null ? '' : v));
      } else {
        setOrClear(key, String(v == null ? '' : v).trim());
      }
    });
    return next;
  }
  // Is every question on the page answered? Used for the drawer step. Needs facts and whether the base question applies.
  function sectionDone(section, facts, opts) {
    var f = facts || {}, steelFree = !!(opts && opts.steelFree), over60 = opts && typeof opts.needsOver60 === 'function' ? opts.needsOver60 : function () { return false; };
    if (section === 'planning') {
      return has(f.buildingDuration) && has(f.regsFlammable) && (!over60(f.regsNation, f.buildingDuration) || has(f.tempOver60Days));
    }
    if (section === 'regs') {
      return (!steelFree || has(opts && opts.baseValue !== undefined ? opts.baseValue : f.base)) && has(f.regsMezzanine) && (f.regsMezzanine !== 'Yes' || has(f.regsMezzanineUse)) && has(f.regsPeopleBusiest) &&
        ['regsPeopleInside', 'regsSleeping', 'regsOfficesWelfare', 'regsFireWall', 'regsFinish', 'regsRacking'].every(function (k) { return has(f[k]); });
    }
    if (section === 'cdm') {
      return has(f.undergroundServices) && Array.isArray(f.otherFirms) && f.otherFirms.length > 0 && has(f.siteInUseDuringBuild) && has(f.regsCrane);
    }
    return false;
  }
  // "None yet" and "Not sure" stand alone; ticking a trade clears them, and ticking either clears the trades. Returns the ticked values after a change.
  function firmsAfterTick(current, value, checked) {
    if (!checked) return current.filter(function (x) { return x !== value; });
    if (ALONE_FIRMS.indexOf(value) >= 0) return [value];
    return current.filter(function (x) { return ALONE_FIRMS.indexOf(x) < 0; }).concat(current.indexOf(value) < 0 ? [value] : []);
  }
  // Reads the page. `scope` is the document (or any object with querySelector / querySelectorAll). Only fields that are on the page are returned.
  function collect(section, scope) {
    var out = {};
    SECTIONS[section].keys.forEach(function (key) {
      var id = FIELD_IDS[key];
      if (key === 'otherFirms') {
        if (scope.querySelector('#' + id)) out[key] = Array.prototype.map.call(scope.querySelectorAll('input[name="psecOtherFirms"]:checked'), function (b) { return b.value; });
        return;
      }
      var el = scope.querySelector('#' + id);
      if (el) out[key] = el.value;
    });
    return out;
  }

  // ---------- people over 60 note ----------
  // Stage 1 names the risk only. Stage 2 adds the detail. Both keep the booking link agreed on 9 Dec 2026.
  var PEOPLE_OVER_60_STAGE1 = 'More than 60 people inside is a fire safety risk for this building.';
  var PEOPLE_OVER_60_STAGE2 = 'Buildings for more than 60 people need extra fire exits and design checks.';
  var BOOK_LINK = '<button type="button" class="link-button" data-route="contact">Book a free 10-minute consultation with our team</button>.';
  function peopleOver60Text(mode) { return mode === 'stage2' ? PEOPLE_OVER_60_STAGE2 : PEOPLE_OVER_60_STAGE1; }
  function peopleOver60Markup(count, mode) {
    return typeof count === 'number' && count > 60 ? peopleOver60Text(mode) + ' ' + BOOK_LINK : '';
  }

  // ---------- page ----------
  // Builds the page HTML (no DOM, so it is tested in node). mode is 'stage1' or 'stage2'; anything else is Stage 1.
  // Stage 1 mode never calls the upload readers (evidence help, project status) or the Building Control block.
  function pageMarkup(section, p, id, mode, d) {
    var stage2 = mode === 'stage2';
    var def = SECTIONS[section], facts = d.projectFacts(p), esc = d.esc, steelFree = d.projectIsSteelFreeStanding(facts);
    var pageRoute = routeFor(section, stage2 ? 'stage2' : 'stage1');
    var returnRoute = stage2 ? 'stage2Summary' : 'stage1Workspace';
    var q = function (key) { return d.questions[key] || [key, key, 'select', []]; };
    var banner = function (key) { return stage2 && d.evidenceHint ? d.evidenceHint(p, id, key, pageRoute) || '' : ''; };
    var sel = function (fid, label, options, current) {
      return '<div class="field"><label for="' + fid + '">' + esc(label) + '</label><select id="' + fid + '"><option value="">Choose… (optional)</option>' +
        options.map(function (o) { return '<option value="' + esc(o) + '"' + (current === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></div>';
    };
    var plain = function (key) { return banner(key) + sel(FIELD_IDS[key], q(key)[1], q(key)[3] || [], facts[key] || ''); };
    var body = '', extra = '';
    if (section === 'planning') {
      var showOver60 = !!d.needsOver60(facts.regsNation, facts.buildingDuration);
      body = '<div class="project-requirement-card">' +
        banner('buildingDuration') + sel(FIELD_IDS.buildingDuration, 'How long do you need the building?', d.options.duration, facts.buildingDuration || '') +
        '<div id="psecOver60Wrap"' + (showOver60 ? '' : ' hidden') + '>' + sel(FIELD_IDS.tempOver60Days, 'Will it be up for more than 60 days in total in any year?', d.options.yesNoNotSure, facts.tempOver60Days || '') + '</div>' +
        plain('regsFlammable') +
        '</div>';
    } else if (section === 'regs') {
      var mezz = facts.regsMezzanine === 'Yes', people = d.peopleBusiestCount(facts.regsPeopleBusiest);
      body = '<div class="project-requirement-card">' +
        (steelFree ? banner('base') + '<div class="field"><label for="' + FIELD_IDS.base + '">What is currently on the proposed building area?</label><select id="' + FIELD_IDS.base + '"><option value="">Choose…</option>' +
          // An older saved answer that is not one of the options is kept as an option, so saving never wipes it.
          (function () { var cur = d.projectExistingBase(facts); return d.options.base.concat(cur && d.options.base.indexOf(cur) < 0 ? [cur] : []); })().map(function (o) { return '<option value="' + esc(o) + '"' + (d.projectExistingBase(facts) === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></div>' : '') +
        plain('regsPeopleInside') +
        banner('regsPeopleBusiest') + '<div class="field"><label for="' + FIELD_IDS.regsPeopleBusiest + '">' + esc(q('regsPeopleBusiest')[1]) + '</label><input id="' + FIELD_IDS.regsPeopleBusiest + '" type="number" min="0" step="1" inputmode="numeric" data-mode="' + (stage2 ? 'stage2' : 'stage1') + '" value="' + (people === null ? '' : people) + '" oninput="updatePeopleBusiestWarning(this)">' +
        '<p id="peopleBusiestWarning" class="meta people-over60" role="status" aria-live="polite">' + peopleOver60Markup(people, stage2 ? 'stage2' : 'stage1') + '</p></div>' +
        plain('regsSleeping') + plain('regsOfficesWelfare') + plain('regsFireWall') + plain('regsFinish') +
        plain('regsMezzanine') +
        '<div id="psecMezzanineUseWrap"' + (mezz ? '' : ' hidden') + '>' + plain('regsMezzanineUse') + '</div>' +
        plain('regsRacking') +
        '</div>';
      // Stage 2 only: Building Control "?" help, referral sentence and the guide links.
      if (stage2 && d.buildingControlBlockMarkup) extra = '<div class="project-requirement-card">' + d.buildingControlBlockMarkup(facts.regsNation, 'sec') + '</div>';
    } else {
      var firms = Array.isArray(facts.otherFirms) ? facts.otherFirms : [];
      body = '<div class="project-requirement-card">' +
        plain('undergroundServices') +
        '<fieldset class="field ps-checks" id="psecOtherFirms"><legend>Apart from the building supplier, who else will work on site?</legend><p class="field-note">Tick all that apply.</p>' +
        d.options.otherFirms.map(function (o) { return '<label class="ps-check"><input type="checkbox" name="psecOtherFirms" value="' + esc(o) + '"' + (firms.indexOf(o) >= 0 ? ' checked' : '') + '> ' + esc(o) + '</label>'; }).join('') + '</fieldset>' +
        sel(FIELD_IDS.siteInUseDuringBuild, 'Will your business keep working on site during the build?', d.options.yesNoNotSure, facts.siteInUseDuringBuild || '') +
        plain('regsCrane') +
        '</div>';
    }
    // Stage 2 only: this section's status rows read from the uploads.
    var status = '';
    if (stage2 && d.projectStatus) status = d.projectStatus.cardMarkup(d.projectStatus.rowsFor(d.projectStatus.assess(p), section));
    return '<div class="container customer-area project-management-page project-section-page">' + d.projectJourneyNav(p, pageRoute, returnRoute) +
      '<div class="customer-heading"><div><div class="eyebrow">' + (stage2 ? 'Stage 2' : 'Stage 1') + ' · ' + esc(def.name) + '</div><h1>' + esc(def.name) + '</h1></div></div>' +
      '<section class="card management-card"><div class="profile-form project-specification-form">' + body + extra + '</div>' + status +
      '<div class="actions psec-actions"><button type="button" class="btn green" id="sectionSave">Save and continue</button></div></section></div>';
  }
  // Where "Save and continue" goes: the next section in the same mode, then the Project Summary (Stage 1) or the Stage 2 summary.
  function nextRoute(section, mode) {
    var def = SECTIONS[section];
    if (def.next) return routeFor(def.next, mode);
    return mode === 'stage2' ? 'stage2Summary' : 'stage1Confirm';
  }

  function render(section, id, d, mode) {
    if (!d.requireUser()) return;
    var p = d.getP(id);
    if (!p) return d.route('dashboard');
    mode = mode === 'stage2' ? 'stage2' : 'stage1';
    // Stage 2 pages are reached only once Stage 1 is complete; before that the Stage 1 page is shown instead.
    if (mode === 'stage2' && !p.stage1Complete) return d.route(routeFor(section, 'stage1'), id);
    var facts = d.projectFacts(p), steelFree = d.projectIsSteelFreeStanding(facts);
    d.setPage(routeFor(section, mode));
    d.app.innerHTML = pageMarkup(section, p, id, mode, d);

    // live behaviour
    var on = function (fid, fn) { var el = d.app.querySelector('#' + fid); if (el) el.addEventListener('change', fn); };
    if (section === 'planning') {
      on(FIELD_IDS.buildingDuration, function () { d.app.querySelector('#psecOver60Wrap').hidden = !d.needsOver60(facts.regsNation, d.app.querySelector('#' + FIELD_IDS.buildingDuration).value); });
    } else if (section === 'regs') {
      on(FIELD_IDS.regsMezzanine, function () { d.app.querySelector('#psecMezzanineUseWrap').hidden = d.app.querySelector('#' + FIELD_IDS.regsMezzanine).value !== 'Yes'; });
    } else {
      Array.prototype.forEach.call(d.app.querySelectorAll('input[name="psecOtherFirms"]'), function (box) {
        box.addEventListener('change', function () {
          var now = Array.prototype.map.call(d.app.querySelectorAll('input[name="psecOtherFirms"]:checked'), function (b) { return b.value; });
          var keep = firmsAfterTick(now.filter(function (x) { return x !== box.value; }), box.value, box.checked);
          Array.prototype.forEach.call(d.app.querySelectorAll('input[name="psecOtherFirms"]'), function (b) { b.checked = keep.indexOf(b.value) >= 0; });
        });
      });
    }
    d.app.querySelector('#sectionSave').onclick = function () {
      var values = collect(section, d.app), err = validate(values);
      if (err) return d.alert(err);
      var before = JSON.stringify(facts);
      var next = applyAnswers(facts, section, values, { needsOver60: d.needsOver60 });
      p.facts = next;
      if (JSON.stringify(next) !== before) p.history.push({ at: d.now(), text: 'Project details updated' });
      d.afterFactsChanged(p, steelFree);
      d.save();
      d.route(nextRoute(section, mode), id);
    };
    var focus = d.takeEditFocus(id);
    if (focus) setTimeout(function () { var t = d.app.querySelector('#' + focus); if (t) { t.focus({ preventScroll: true }); if (t.scrollIntoView) t.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 0);
  }

  var api = {
    SECTIONS: SECTIONS, ORDER: ORDER, FIELD_IDS: FIELD_IDS, OLD_FIELD_TARGETS: OLD_FIELD_TARGETS,
    sectionOfKey: sectionOfKey, sectionOfRoute: sectionOfRoute, modeOfRoute: modeOfRoute, routeFor: routeFor, nextRoute: nextRoute,
    allKeys: allKeys, ownsKey: function (key) { return sectionOfKey(key) !== ''; },
    validate: validate, applyAnswers: applyAnswers, sectionDone: sectionDone, firmsAfterTick: firmsAfterTick, collect: collect,
    peopleOver60Text: peopleOver60Text, peopleOver60Markup: peopleOver60Markup, pageMarkup: pageMarkup, render: render
  };
  if (typeof window !== 'undefined') root.pcProjectSections = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
