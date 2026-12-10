// Plain node tests: site boundaries and the uploaded documents list are Stage 2 only (10 Dec 2026).
// Run: node tests/stage-boundaries-documents.test.js. All values below are made-up example values.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; } }
const read = f => fs.readFileSync(path.join(__dirname, '..', 'Project-Check-MVP-Master-Build', f), 'utf8');
const APP = read('app.js');
const between = (a, b) => { const i = APP.indexOf(a); assert(i >= 0, 'missing ' + a); const j = APP.indexOf(b, i + a.length); assert(j > i, 'missing ' + b); return APP.slice(i, j); };
const CHECKER = require('../Project-Check-MVP-Master-Build/regs-checker/checker.js');

// Load the real answer-group, boundary and regs-findings functions from app.js with small stubs.
const block = between('function stage1AnswerGroups(p){', '// Regs and planning answers still missing');
const ctx = {
  projectFacts: p => (p && p.facts) || {},
  stage1HasValue: v => v !== undefined && v !== null && String(v).trim() !== '',
  esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
  projectNeedsOver60Question: () => false, peopleBusiestCount: () => 0, PEOPLE_OVER_60_TEXT: '',
  PROJECT_SSSI_FLAG: '', PROJECT_LISTED_FLAG: '', PROJECT_ASBESTOS_FLAG: '',
  projectBaseIsExistingBuilding: () => false, projectIsSteelFreeStanding: () => true, projectAdjacentBuildingNeedsJunction: () => false,
  describePermittedDevelopment: CHECKER.describePermittedDevelopment
};
vm.createContext(ctx);
vm.runInContext(block + '\nthis.api={stage1AnswerGroups,stage2BoundaryGroup,stage1BoundaryFireFault,stage1RegsFindings,stage1RegsCheckerMarkup,stage1PermittedDevelopment,LINE:STAGE1_BOUNDARY_FAULT_LINE};', ctx);
const J = v => JSON.parse(JSON.stringify(v)); // vm objects come from another realm
const A = ctx.api;

const LINE = 'Potential design fault: fire regulations';
const facts = { regsNation: 'England', relevantBoundaries: [[[0, 0], [1, 1]]], relevantBoundaryTypes: ['Neighbour'], buildingType: 'Free-standing building' };
const boundaryResult = (ruleId, result, elevation, distance) => ({ ruleId, result, stage1Problem: 'Elevation ' + elevation + ' is ' + distance + ' m from the boundary', stage1WhyItMatters: 'Walls close to a boundary are limited.', needInfo: result === 'need info' ? 'Boundary on elevation ' + elevation + ' not marked (mark every site boundary in Site Layout)' : '' });
const project = results => ({ facts, backgroundChecks: { buildingRegs: { boundaryDistances: { A: 33.5, B: 2.4, C: null, D: 40 } }, regsChecker: { nation: 'England', results } } });
const triggered = project([boundaryResult('B_BOUNDARY', 'potential problem', 'A', 2.4), boundaryResult('B_BOUNDARY', 'potential problem', 'B', 4.1), boundaryResult('B_BOUNDARY_1M', 'potential problem', 'A', 0.6)]);
const needInfo = project([boundaryResult('B_BOUNDARY', 'need info', 'C', null)]);
const clear = project([{ ruleId: 'B_BOUNDARY', result: 'ok' }]);

test('Stage 1 answer groups have no Site boundaries group; Stage 2 group keeps the same rows', () => {
  assert(!A.stage1AnswerGroups(triggered).some(g => g.title === 'Site boundaries'));
  const g = A.stage2BoundaryGroup(triggered);
  assert.strictEqual(g.title, 'Site boundaries');
  assert.deepStrictEqual(J(g.rows.map(r => r[0])), ['Boundary 1', 'Distance from wall A to the nearest boundary', 'Distance from wall B to the nearest boundary', 'Distance from wall C to the nearest boundary', 'Distance from wall D to the nearest boundary']);
  assert.strictEqual(g.rows[0][1], 'Neighbour');
  assert.strictEqual(g.rows[1][1], '33.5 m (from your site map)');
});
test('trigger: existing regs checker boundary fire rules only', () => {
  assert.strictEqual(A.stage1BoundaryFireFault(triggered), true);
  assert.strictEqual(A.stage1BoundaryFireFault(needInfo), false);
  assert.strictEqual(A.stage1BoundaryFireFault(clear), false);
  assert.strictEqual(A.stage1BoundaryFireFault({ facts }), false);
});
test('Stage 1 regs findings: boundary problems become the one line, once, with no figures or explanation', () => {
  const found = A.stage1RegsFindings(triggered);
  assert.deepStrictEqual(J(found.problems), [{ text: LINE, why: '' }]);
  const html = A.stage1RegsCheckerMarkup(triggered);
  assert.strictEqual(html.split(LINE).length - 1, 1);
  assert(!/\d+(\.\d)? m|[Ee]levation|Walls close/.test(html), html);
});
test('Stage 1 regs findings: need info stays, with no figures and no fault line', () => {
  const found = A.stage1RegsFindings(needInfo);
  assert.deepStrictEqual(J(found.problems), []);
  assert(found.needInfo.some(t => /not marked/.test(t)));
  assert(!found.needInfo.some(t => /\d/.test(t)));
  assert.deepStrictEqual(J(A.stage1RegsFindings(clear).problems), []);
});
test('Stage 1 permitted development wording leaves out boundary distances', () => {
  const pd = reasons => ({ facts, backgroundChecks: { regsChecker: { nation: 'England', results: [{ ruleId: 'PLAN_PD', measured: { status: 'not-pd', reasons } }] } } });
  assert.strictEqual(A.stage1PermittedDevelopment(pd(['elevation A is 2.4 m from the boundary, within the 5 m limit'])).text, 'Planning probably needed. Get professional support.');
  const mixed = A.stage1PermittedDevelopment(pd(['elevation A is 2.4 m from the boundary, within the 5 m limit', 'the building takes parking, loading or vehicle turning space'])).text;
  assert(/parking/.test(mixed) && !/boundary|2\.4/.test(mixed), mixed);
});
test('Stage 1 Project Summary: no Site boundaries, no documents list, no evidence notices; section 05 unchanged', () => {
  const confirm = between('function stage1Confirm(id){', '// Evidence-help banner for one question');
  [/Site boundaries/, /Documents and evidence/, /confirmation-document-list/, /viewProjectDocument/, /stage1ConfirmationEvidenceNotices/, /Evidence needing confirmation/, /<span>04<\/span>/].forEach(re => assert(!re.test(confirm), 'confirm ' + re));
  assert(confirm.includes('<span>05</span><div><h2>Information still required</h2>'));
});
test('Stage 1 report page and PDF: the fault line when triggered, no boundary rows', () => {
  const report = between('function stage1Summary(id){', '\nconst stage2Questions=');
  assert(report.includes('if(stage1BoundaryFireFault(p))answerRows+=') && report.includes('STAGE1_BOUNDARY_FAULT_LINE'));
  assert(!/stage2BoundaryGroup|Distance from wall/.test(report));
  const pdf = between('async function downloadReport(id,stage){', "heading('PERMITTED DEVELOPMENT');");
  assert(pdf.includes('if(stage1BoundaryFireFault(p))add(STAGE1_BOUNDARY_FAULT_LINE,9,true,5)'));
  assert(!/stage2BoundaryGroup|Distance from wall/.test(pdf));
  assert(APP.includes("const STAGE1_BOUNDARY_FAULT_LINE='" + LINE + "'"));
});
test('Stage 2 summary: Site boundaries and the documents list with evidence notices, below the status card', () => {
  const fn = between('function stage2Summary(id){', 'function quotes(id){');
  assert(/\$\{projectStatusCard\}\n\$\{stage2BoundariesAndDocumentsMarkup\(p\)\}/.test(fn));
  const extra = between('function stage2BoundariesAndDocumentsMarkup(p){', 'function stage2Summary(id){');
  ['stage2BoundaryGroup(p)', 'From Site Layout and Building Design.', 'Documents and evidence', 'confirmation-document-list', 'viewProjectDocument', 'stage1ConfirmationEvidenceNotices(p)', 'Evidence needing confirmation', '"Drawing evidence"'].forEach(t => assert(extra.includes(t), 'stage 2 ' + t));
});

console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
