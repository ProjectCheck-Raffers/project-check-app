// Plain node tests for project-status.js. Run: node tests/project-status.test.js
// All text below is made-up example text. No real names, addresses or references.
'use strict';
const assert = require('assert');
const { assess } = require('../Project-Check-MVP-Master-Build/project-status.js');

const TODAY = new Date(2026, 11, 9); // fixed: 9 December 2026
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } }
const doc = (name, text, extra) => Object.assign({ name, type: 'application/pdf', extractedText: text, extractionStatus: 'EXTRACTED', stage: 'Stage 2' }, extra || {});
const proj = (evidence, nation) => ({ evidence, facts: nation ? { regsNation: nation } : {} });
const run = (evidence, nation, today) => assess(proj(evidence, nation), today || TODAY);
const byLabel = (r, label) => r.rows.filter(x => x.label === label);
const text = r => JSON.stringify(r);

const GRANT = 'Example Council. Notice of decision. Planning permission is granted for Example project. Date of decision: 12 March 2024. ' +
  'Conditions: 1. The development shall be begun before the expiration of three years from the date of this permission. ' +
  '2. The materials shall match the plans. 3. Before development commences a drainage scheme shall be approved. 4. A tree report is needed prior to commencement.';

test('1 England: grant + 3 years', () => {
  const r = run([doc('grant.pdf', GRANT.replace('three years', 'the standard period'))], 'England');
  const g = byLabel(r, 'Planning granted')[0];
  assert(g && g.files[0] === 'grant.pdf');
  assert(g.detail.includes('Grant date 12 March 2024'));
  assert(g.detail.includes('Start by 12 March 2027 (3 years, England)'), g.detail);
  assert(/4 conditions found/.test(g.detail), g.detail);
});
test('1 Wales: grant + 5 years', () => {
  const r = run([doc('grant.pdf', 'Planning permission is granted. Date of decision: 12/03/2024. 1. Start works soon. 2. Keep it tidy.')], 'Wales');
  assert(byLabel(r, 'Planning granted')[0].detail.includes('Start by 12 March 2029 (5 years, Wales)'));
});
test('1 Scotland 3 years, Northern Ireland 5 years', () => {
  const t = 'Planning permission is granted. Date of decision: 2024-03-12.';
  assert(byLabel(run([doc('a.pdf', t)], 'Scotland'), 'Planning granted')[0].detail.includes('12 March 2027'));
  assert(byLabel(run([doc('a.pdf', t)], 'Northern Ireland'), 'Planning granted')[0].detail.includes('12 March 2029'));
});
test('1 notice own limit wins over nation', () => {
  const t = 'Planning permission is granted. Date of issue: 12th March 2024. The development must be begun not later than the expiration of five years from the date of this decision.';
  const d = byLabel(run([doc('a.pdf', t)], 'England'), 'Planning granted')[0].detail;
  assert(d.includes('Start by 12 March 2029') && d.includes('time limit stated in the notice'), d);
});
test('1 nation not known: no start-by date, call list line', () => {
  const r = run([doc('a.pdf', 'Planning permission is granted. Date of decision: 12 March 2024.')]);
  assert(/start-by date not worked out: nation not known/i.test(byLabel(r, 'Planning granted')[0].detail));
  assert(r.callList.some(x => /nation not known/.test(x)));
  assert(!/Start by/.test(byLabel(r, 'Planning granted')[0].detail));
});
test('1 grant date missing: never guessed', () => {
  const r = run([doc('a.pdf', 'Planning permission is granted for Example project with no date shown anywhere.')], 'England');
  assert(/not found next to its label/.test(byLabel(r, 'Planning granted')[0].detail));
  assert(r.callList.some(x => /grant date not found/i.test(x)));
});
test('date formats parse', () => {
  const f = s => byLabel(run([doc('a.pdf', 'Planning permission is granted. Date of decision: ' + s)], 'England'), 'Planning granted')[0].detail;
  ['12/03/2024', '12.03.2024', '12-03-2024', '12 March 2024', '12th March 2024', '2024-03-12'].forEach(s => assert(f(s).includes('Grant date 12 March 2024'), s));
});
test('2 acknowledgement is never a grant', () => {
  const r = run([doc('ack.pdf', 'Example Council. We acknowledge receipt of your planning application. Application reference EX/0001. The application is valid. We will decide in due course.')], 'England');
  assert(byLabel(r, 'Planning applied for, no decision yet').length === 1);
  assert(byLabel(r, 'Planning granted').length === 0);
});
test('3 refusal is flagged with a call-list line', () => {
  const r = run([doc('ref.pdf', 'Example Council. Notice of refusal. Planning permission is refused. Reasons for refusal: 1. Too tall.')], 'England');
  const x = byLabel(r, 'Planning refused')[0];
  assert(x && x.tone === 'flag');
  assert(r.callList.some(l => /Planning refused/.test(l)));
});
test('3 refusal wording "the grant of planning permission" inside reasons is not a grant', () => {
  const r = run([doc('ref.pdf', 'Planning permission is refused. Reasons for refusal: the harm would not justify the grant of planning permission.')], 'England');
  assert(byLabel(r, 'Planning refused').length === 1 && byLabel(r, 'Not matching, check on call').length === 0);
});
test('3 grant and refusal in one file: not matching', () => {
  const r = run([doc('both.pdf', 'Planning permission is granted for part A. Planning permission is refused for part B. Date of decision: 12 March 2024.')], 'England');
  assert(byLabel(r, 'Not matching, check on call').length === 1);
  assert(byLabel(r, 'Planning granted').length === 0 && byLabel(r, 'Planning refused').length === 0);
});
test('4 pre-commencement condition flagged with number and 120 chars', () => {
  const r = run([doc('grant.pdf', GRANT)], 'England');
  const c = byLabel(r, 'Clear before work starts');
  assert.strictEqual(c.length, 2, text(c));
  assert(c[0].detail.includes('Condition 3') && c[0].tone === 'flag' && c[0].files.includes('grant.pdf'));
  assert(c[1].detail.includes('Condition 4'));
});
test('4 discharge letter clears by number only', () => {
  const dl = doc('discharge.pdf', 'Example Council. Discharge of condition. The details submitted under conditions 3 and 4 have been discharged. Planning application reference EX/0001.');
  const r = run([doc('grant.pdf', GRANT), dl], 'England');
  const c = byLabel(r, 'Condition cleared');
  assert(c.length === 2 && c.every(x => x.tone === 'ok' && x.detail.includes('Cleared (discharge letter: discharge.pdf)')), text(c));
  assert.strictEqual(byLabel(r, 'Clear before work starts').length, 0);
  const only3 = run([doc('grant.pdf', GRANT), doc('d.pdf', 'The details for condition no. 3 have been discharged by the council.')], 'England');
  const c2 = byLabel(only3, 'Condition cleared'), c3 = byLabel(only3, 'Clear before work starts');
  assert(c2.length === 1 && c2[0].tone === 'ok' && c2[0].detail.includes('Condition 3'));
  assert(c3.length === 1 && c3[0].tone === 'flag' && c3[0].detail.includes('Condition 4'));
});
test('fix 1 condition snippet ends at its own sentence, no stray next number', () => {
  const r = run([doc('grant.pdf', GRANT)], 'England');
  byLabel(r, 'Clear before work starts').forEach(x => {
    const q = /"([^"]*)"/.exec(x.detail)[1];
    assert(!/(?:\d{1,2}\.|\(\d{1,2}\))$/.test(q), q);
  });
  assert(byLabel(r, 'Clear before work starts')[0].detail.includes('"Before development commences a drainage scheme shall be approved."'), text(r));
  const p = run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2024. (1) Before development commences a survey shall be done (2) The materials shall match.')], 'England');
  assert(byLabel(p, 'Clear before work starts')[0].detail.includes('"Before development commences a survey shall be done"'), text(p));
});
test('fix 2 cleared condition is labelled "Condition cleared" and names the letter; uncleared keeps old label', () => {
  const r = run([doc('grant.pdf', GRANT), doc('discharge.pdf', 'Example Council. The details submitted under condition 3 have been discharged. Planning application reference EX/0001.')], 'England');
  const ok = byLabel(r, 'Condition cleared')[0], flag = byLabel(r, 'Clear before work starts')[0];
  assert(ok && ok.tone === 'ok' && ok.detail.includes('discharge.pdf') && ok.files.includes('discharge.pdf'));
  assert(flag && flag.tone === 'flag' && flag.detail.includes('Condition 4'));
});
test('fix 3 civils row from file name has no duplicated wording', () => {
  const r = run([doc('foundation drawing.pdf', 'Sheet 1 of Example project drawing set with plain notes only.')], 'England');
  const d = byLabel(r, 'Civils planned')[0].detail;
  assert.strictEqual(d, 'From the file name (foundation drawing.pdf). This is planning for the groundworks and does not show that any work has begun.');
});
test('4 discharge letter without a number clears nothing', () => {
  const r = run([doc('grant.pdf', GRANT), doc('d.pdf', 'Example Council. The conditions have been discharged. Thank you.')], 'England');
  assert(byLabel(r, 'Clear before work starts').every(x => x.tone === 'flag'));
  assert(r.callList.includes('Discharge letter found (d.pdf): check which conditions it clears'));
});
test('5 temporary permission with end date', () => {
  const r = run([doc('temp.pdf', 'Temporary planning permission. Planning permission is granted. Date of decision: 12 March 2024. The building shall be removed on or before 30 June 2027.')], 'England');
  const t = byLabel(r, 'Temporary permission')[0];
  assert(t && t.tone === 'flag' && t.detail.includes('30 June 2027'), text(t));
});
test('5 temporary permission: period from grant date', () => {
  const r = run([doc('temp.pdf', 'Temporary permission granted for a period of 2 years. Planning permission is granted. Date of decision: 12 March 2024.')], 'England');
  assert(byLabel(r, 'Temporary permission')[0].detail.includes('12 March 2026'));
});
test('5 temporary permission without an end date says so', () => {
  const r = run([doc('temp.pdf', 'This planning permission is for a limited period only. Planning permission is granted. Date of decision: 12 March 2024.')], 'England');
  assert(/no end date could be found/.test(byLabel(r, 'Temporary permission')[0].detail));
  assert(r.callList.some(x => /end date not found/.test(x)));
});
test('6 lapse flagged with fixed today; wording is "may have lapsed"', () => {
  const r = run([doc('grant.pdf', 'Planning permission is granted. Date of decision: 12 March 2021.')], 'England'); // start by 12 March 2024
  const l = byLabel(r, 'Permission may have lapsed');
  assert(l.length === 1 && l[0].tone === 'flag');
  assert(!/has lapsed/.test(text(r)));
});
test('6 no lapse when a start is shown, when still in time, or with several grants not all passed', () => {
  const g = 'Planning permission is granted. Date of decision: 12 March 2021.';
  const started = run([doc('g.pdf', g), doc('cn.pdf', 'Commencement notice. Date of commencement: 1 June 2024.')], 'England');
  assert(byLabel(started, 'Permission may have lapsed').length === 0);
  assert(byLabel(run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2026.')], 'England'), 'Permission may have lapsed').length === 0);
  assert(byLabel(run([doc('g1.pdf', g), doc('g2.pdf', 'Planning permission is granted. Date of decision: 12 March 2026.')], 'England'), 'Permission may have lapsed').length === 0);
  assert(byLabel(run([doc('g1.pdf', g), doc('g2.pdf', 'Planning permission is granted. Date of decision: 1 May 2021.')], 'England'), 'Permission may have lapsed').length === 1);
  assert(byLabel(run([doc('g.pdf', g)]), 'Permission may have lapsed').length === 0); // nation unknown
});
test('7 Building Control in place, not started', () => {
  const r = run([doc('bc.pdf', 'Building Control approval letter: building regulations plans approved for Example project.')], 'England');
  const b = byLabel(r, 'Building Control in place')[0];
  assert(b && /does not mean work has started/.test(b.detail));
  const w = run([doc('w.pdf', 'Example Council building warrant granted for Example project.')], 'Scotland');
  assert(byLabel(w, 'Building Control in place').length === 1);
});
test('8 F10 gives start planned with date', () => {
  const r = run([doc('f10.pdf', 'F10 notification of construction project. Planned start: 3 February 2027.')], 'England');
  const s = byLabel(r, 'Start planned')[0];
  assert(s && s.detail.includes('3 February 2027') && /does not mean work has started/.test(s.detail));
});
test('9 commencement notice gives start notified with date', () => {
  const r = run([doc('cn.pdf', 'Notice of commencement. Date of commencement: 4 March 2025. Example project.')], 'England');
  const s = byLabel(r, 'Start notified')[0];
  assert(s && s.detail.includes('4 March 2025') && /not proof/.test(s.detail));
});
test('9 commencement date missing: not guessed, call-list line', () => {
  const r = run([doc('cn.pdf', 'Notice of commencement for Example project. Please note.')], 'England');
  assert(/could not be found/.test(byLabel(r, 'Start notified')[0].detail));
  assert(r.callList.some(x => /Start date not found/.test(x)));
});
test('9 planning grant is not read as a commencement notice', () => {
  const r = run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2024. Send a notice of commencement before you start. Initiation of development needs notice.')], 'England');
  assert(byLabel(r, 'Start notified').length === 0);
});
test('10 Building Control inspection means work started', () => {
  const r = run([doc('insp.pdf', 'Building Control inspection report. Inspected on 5 May 2025. Example project.')], 'England');
  const w = byLabel(r, 'Work started')[0];
  assert(w && w.detail.includes('5 May 2025'));
});
test('11 civils quote and foundation drawing; file name counts', () => {
  assert(byLabel(run([doc('q.pdf', 'Groundworks quotation for Example project, pad foundations.')], 'England'), 'Civils planned').length === 1);
  const n = byLabel(run([doc('Foundation layout rev2.pdf', 'Sheet 1 of Example project drawing set with plain notes only.')], 'England'), 'Civils planned');
  assert(n.length === 1 && /From the file name/.test(n[0].detail));
  assert(byLabel(run([{ name: 'foundation-plan.dwg', type: '', extractedText: null }], 'England'), 'Civils planned').length === 1);
});
test('12 order confirmation means building ordered', () => {
  const r = run([doc('order.docx', 'Order confirmation and deposit invoice for Example project.', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })], 'England');
  assert(byLabel(r, 'Building ordered').length === 1);
});
test('12 an order letter is not an acknowledgement of a planning application', () => {
  const r = run([doc('order.pdf', 'Order acknowledgement. Thank you for your order. The council is not involved. Planning is your responsibility. We acknowledge your order.')], 'England');
  assert(byLabel(r, 'Planning applied for, no decision yet').length === 0);
});
test('13 photos and DWG are not read; photos row and call line', () => {
  const r = run([{ name: 'site1.JPG', type: 'image/jpeg', extractedText: 'planning permission is granted' }, { name: 'p2.png', extractedText: 'f10' }, { name: 'a.dwg', extractedText: 'planning permission is granted' }], 'England');
  assert(byLabel(r, 'Photos to check on call').length === 1 && byLabel(r, 'Planning granted').length === 0);
  assert(r.callList.some(x => /photos are not read/i.test(x)));
  assert(r.needInfo === true);
});
test('unreadable PDF/DOCX adds a call-list line', () => {
  const r = run([doc('scan.pdf', null, { extractionStatus: 'OCR_REQUIRED' }), doc('x.docx', '')], 'England');
  assert(r.callList.includes('scan.pdf could not be read: bring it to the call'));
  assert(r.callList.includes('x.docx could not be read: bring it to the call'));
});
test('14 start date earlier than grant date: not matching', () => {
  const r = run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2024.'), doc('cn.pdf', 'Notice of commencement. Date of commencement: 1 January 2024.')], 'England');
  const m = byLabel(r, 'Not matching, check on call');
  assert(m.length === 1 && m[0].files.includes('g.pdf') && m[0].files.includes('cn.pdf') && m[0].tone === 'flag');
  assert(r.callList.some(x => /cn\.pdf/.test(x) && /g\.pdf/.test(x)));
});
test('14 grant and refusal in different files: not matching', () => {
  const r = run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2024.'), doc('r.pdf', 'Planning permission is refused. Reasons for refusal: 1. Example reason.')], 'England');
  assert(byLabel(r, 'Not matching, check on call').length === 1);
});
test('14 start after grant is fine', () => {
  const r = run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2024.'), doc('f10.pdf', 'F10 notification. Start date: 1 June 2024.')], 'England');
  assert(byLabel(r, 'Not matching, check on call').length === 0);
});
test('15 nothing uploaded: Need info per area, never "not started"', () => {
  const r = run([], 'England');
  assert.strictEqual(r.needInfo, true);
  ['Planning', 'Building Control', 'Start notice', 'Planned start', 'Building ordered', 'Civils'].forEach(a => {
    const n = r.rows.filter(x => x.area === a && x.label === 'Need info' && x.tone === 'need');
    assert.strictEqual(n.length, 1, a);
    assert.strictEqual(n[0].detail, 'No ' + a.toLowerCase() + ' document was found in your uploads.', a);
    assert(r.callList.includes('Need info: ' + a + '. Upload it or bring it to your Stage 2 call.'), a);
  });
  assert(!r.rows.some(x => x.area === 'Start' && x.label === 'Need info'));
  assert(r.rows.some(x => x.area === 'Overall' && x.label === 'Need info' && x.section === 'none'));
  assert(!/not started|no planning needed|no planning required/i.test(text(r)));
});
test('15 only missing areas show Need info when something is found', () => {
  const r = run([doc('o.pdf', 'Order confirmation for Example project.')], 'England');
  assert.strictEqual(r.needInfo, false);
  assert(!r.rows.some(x => x.area === 'Building ordered' && x.label === 'Need info'));
  assert(r.rows.some(x => x.area === 'Planning' && x.label === 'Need info'));
  assert(!/not started/i.test(text(r)));
});
test('no output wording breaks the copy rules', () => {
  const r = run([doc('grant.pdf', GRANT), doc('bc.pdf', 'Building Control initial notice for Example project.'), doc('f10.pdf', 'F10 start date 1 May 2027')], 'England');
  assert(!/\b(approved|compliant)\b/i.test(r.rows.map(x => x.label + ' ' + x.detail.replace(/Condition \d+: "[^"]*"/g, '')).join(' ')));
});
test('every row from a file carries its file name', () => {
  const r = run([doc('grant.pdf', GRANT), doc('o.pdf', 'Order confirmation. Example project.')], 'England');
  r.rows.filter(x => x.label !== 'Need info').forEach(x => assert(x.files.length >= 1, x.label));
});

// ---- sections (9 Dec 2026): three section screens ----
const { rowsFor } = require('../Project-Check-MVP-Master-Build/project-status.js');
const ALL = [
  doc('grant.pdf', GRANT), doc('ref.pdf', 'Planning permission is refused. Reasons for refusal: 1. Example reason.'),
  doc('ack.pdf', 'Example Council. We acknowledge receipt of your planning application. Application reference EX/0001. The application is valid.'),
  doc('temp.pdf', 'Temporary planning permission for Example project. Expires on 1 June 2027.'),
  doc('dis.pdf', 'Approval of details reserved by condition. Conditions 3 has been discharged. Planning, Example Council.'),
  doc('bc.pdf', 'Building Control initial notice for Example project.'), doc('cn.pdf', 'Notice of commencement. Date of commencement: 1 January 2024.'),
  doc('insp.pdf', 'Building Control inspection report. Inspected on: 2 February 2025.'),
  doc('f10.pdf', 'F10 notification. Start date: 1 June 2025.'), doc('civ.pdf', 'Groundworks quote for Example project.'),
  doc('ord.pdf', 'Order confirmation for Example project.'),
  { name: 'site.jpg', type: 'image/jpeg', extractedText: 'x' }
];
const SECTION_OF = {
  'Planning applied for, no decision yet': 'planning', 'Planning granted': 'planning', 'Planning refused': 'planning', 'Clear before work starts': 'planning',
  'Condition cleared': 'planning', 'Temporary permission': 'planning', 'Permission may have lapsed': 'planning', 'Not matching, check on call': 'planning',
  'Building Control in place': 'regs', 'Start notified': 'regs', 'Work started': 'regs',
  'Start planned': 'cdm', 'Civils planned': 'cdm', 'Building ordered': 'cdm', 'Photos to check on call': 'cdm'
};
test('sections: every row has a section and each rule lands on its section', () => {
  [run(ALL, 'England'), run([], 'England'), run([doc('o.pdf', 'Order confirmation for Example project.')], 'England'),
   run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2020.')], 'England')].forEach(r => {
    r.rows.forEach(x => {
      assert(['planning', 'regs', 'cdm', 'none'].includes(x.section), x.label);
      if (x.label === 'Need info') return;
      assert.strictEqual(x.section, SECTION_OF[x.label], x.label);
    });
  });
  const labels = run(ALL, 'England').rows.map(x => x.label);
  Object.keys(SECTION_OF).filter(l => !['Permission may have lapsed'].includes(l)).forEach(l => assert(labels.includes(l) || l === 'Planning applied for, no decision yet', 'covered: ' + l));
  const lapsed = run([doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2020.')], 'England');
  assert.strictEqual(byLabel(lapsed, 'Permission may have lapsed')[0].section, 'planning');
});
test('sections: Need info rows sit on their own section', () => {
  const r = run([], 'England');
  const sec = a => r.rows.find(x => x.area === a && x.label === 'Need info').section;
  assert.strictEqual(sec('Planning'), 'planning');
  assert.strictEqual(sec('Building Control'), 'regs');
  assert.strictEqual(sec('Start notice'), 'regs');
  assert.strictEqual(sec('Planned start'), 'cdm');
  assert.strictEqual(sec('Civils'), 'cdm');
  assert.strictEqual(sec('Building ordered'), 'cdm');
});
test('sections: rowsFor never returns the old combined row', () => {
  const r = run([], 'England');
  ['planning', 'regs', 'cdm'].forEach(s => { assert(rowsFor(r, s).length >= 1, s); assert(!rowsFor(r, s).some(x => x.area === 'Overall'), s); });
  assert.strictEqual(rowsFor(r, 'planning').length + rowsFor(r, 'regs').length + rowsFor(r, 'cdm').length, r.rows.length - 1);
});
test('sections: something relevant never gives Need info on all three sections', () => {
  [[doc('g.pdf', 'Planning permission is granted. Date of decision: 12 March 2024.')], [doc('bc.pdf', 'Building Control initial notice.')], [doc('o.pdf', 'Order confirmation for Example project.')],
   [doc('f10.pdf', 'F10 notification. Start date: 1 June 2025.')], [doc('c.pdf', 'Groundworks quote for Example project.')]].forEach(ev => {
    const r = run(ev, 'England');
    const needs = ['planning', 'regs', 'cdm'].filter(s => rowsFor(r, s).every(x => x.label === 'Need info'));
    assert(needs.length < 3, JSON.stringify(ev[0].name) + ' ' + needs);
  });
});
test('sections: card markup is only the section rows, no call list, no old combined row', () => {
  const { cardMarkup, callListMarkup } = require('../Project-Check-MVP-Master-Build/project-status.js');
  const r = run([], 'England');
  const html = cardMarkup(rowsFor(r, 'regs'));
  assert(html.includes('Project status from your documents') && html.includes('ps-row') && !html.includes('To go through'));
  assert(!html.includes('Nothing relevant was found'));
  assert.strictEqual(cardMarkup([]), '');
  assert(callListMarkup(r.callList).includes('To go through on your Stage 2 call'));
  assert.strictEqual(callListMarkup([]), '');
  assert(!/not started|no planning needed/i.test(html));
});

test('Stage 2 summary card: every section row, the call list inside the card, Need info rows when nothing is uploaded', () => {
  const { summaryMarkup } = require('../Project-Check-MVP-Master-Build/project-status.js');
  const r = run(ALL, 'England');
  const html = summaryMarkup(r);
  assert.strictEqual((html.match(/class="ps-row"/g) || []).length, r.rows.filter(x => x.section !== 'none').length);
  ['Planning granted', 'Building Control in place', 'Start planned', 'Building ordered', 'Photos to check on call'].forEach(l => assert(html.includes(l), l));
  assert(html.includes('Project status from your documents') && html.includes('Photos and DWG files are not read. This is a guide for your Stage 2 call and does not confirm anything.'));
  assert(html.includes('To go through on your Stage 2 call') && html.indexOf('To go through') > html.lastIndexOf('ps-row'));
  assert(/From: grant\.pdf/.test(html));
  const none = summaryMarkup(run([], 'England'));
  assert.strictEqual((none.match(/class="ps-row"/g) || []).length, 6);
  assert(none.includes('Need info') && !none.includes('Nothing relevant was found'));
});

console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
