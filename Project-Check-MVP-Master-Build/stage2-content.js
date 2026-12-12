// Project Check - Stage 2 guidance text (12 Dec 2026). Stage 2 only: nothing here is shown in Stage 1, the Stage 1 report or its PDF.
// Text comes from the planning, building regs, CDM, upload and wind and snow drafts. No fees, prices or names.
// Where a nation's source is not confirmed, nothing is invented: the section shows only the nations that are confirmed.

var S2C_NATIONS = ['England', 'Wales', 'Scotland', 'Northern Ireland'];

// ---- Solution sections -------------------------------------------------------------------------------------------------------
// meaning / todo (string or list) / who / upload / note: plain text. byNation: { nation: text } only for confirmed nations.
var S2C_SOLUTIONS = {
  planningNeedInfo: {
    id: 'planningNeedInfo', title: 'Planning – Need info',
    meaning: "We can't yet tell whether your building needs planning permission, or which kind, because some details are missing. Until that's settled, don't order or start work.",
    todo: 'Answer the missing questions below, or upload the documents listed. A planning consultant can confirm whether permission is needed and, if so, prepare and submit the application.',
    who: "A planning consultant or agent, and your local council's planning team (many offer pre-application advice).",
    upload: "Any past decision notice for the site, approved drawings, and any pre-application advice you've had.",
    note: 'In England, Wales, Scotland and Northern Ireland, your local council decides. The rules are close for a single-storey industrial building, but the forms and time limits differ (see Your decision notice).'
  },
  decisionNotice: {
    id: 'decisionNotice', title: 'Your decision notice',
    meaning: "The decision notice is the council's written decision. It says whether permission was granted, what it covers (the approved drawings), the date work must start by, and any conditions you must meet.",
    todo: [
      "Check the building you're buying matches the approved drawings: size, height, position and finish. If it doesn't, you may need a fresh or amended application.",
      'Read every condition. Some must be met before any work starts (for example drainage, materials or landscaping details). Starting before these are cleared can make the whole permission unsafe.',
      "Note the start-by date. If work hasn't properly started by then, the permission lapses and you must apply again.",
      'If you start before a decision, that work is at your own risk until permission is granted.'
    ],
    byNationLabel: 'Time to start, unless your notice says otherwise (the notice wins)',
    byNation: {
      'England': '3 years from the decision.',
      'Wales': '5 years.',
      'Scotland': '3 years, and you must tell the council before you start (notice of initiation).',
      'Northern Ireland': '5 years.'
    },
    who: 'Your planning consultant, to clear the conditions with the council.',
    upload: 'The full decision notice (all pages), approved drawings, and any letters clearing conditions.',
    note: 'A decision notice proves permission only, not that work has started.'
  },
  temporaryOrFull: {
    id: 'temporaryOrFull', title: 'Temporary or full permission',
    meaning: 'For an industrial building, the choice is a temporary permission (for a set number of years) or full permission if it needs to stay longer. The "28 days" rule is for marquee-type structures only, not for an industrial building.',
    todo: [
      'If you need the building for a fixed period, ask for temporary permission. When it ends, you must remove the building or apply again.',
      "If you might need it longer, apply for full permission from the start. Renewing a temporary permission is a new decision and isn't guaranteed.",
      'If you already have a temporary permission, check its end date on the decision notice and plan well before it.'
    ],
    who: 'Your planning consultant.',
    upload: 'Any current decision notice, so we can read the end date and conditions.',
    note: 'Temporary permission is available in all four nations. Exact wording and limits are on each notice.'
  },
  drainage: {
    id: 'drainage', title: 'Surface water drainage',
    meaning: 'The council will want to know where rainwater from the new roof and hard ground goes. Drainage details are a common planning condition and often must be agreed before work starts.',
    todo: [
      'Find out where rainwater from the site goes now (mains drain, soakaway, ditch or stream).',
      'Get a drainage design that shows how roof water will be handled.'
    ],
    who: 'A drainage engineer or civil engineer, your planning consultant, and the water company if you connect to a public sewer.',
    upload: 'Any drainage survey or drawings, and any condition on drainage from a past decision notice.'
  },
  fireBoundary: {
    id: 'fireBoundary', title: 'Fire spread to the boundary',
    meaning: "Walls close to the site boundary can let fire spread to the neighbour's land. The closer the wall, the less of it can be open or unprotected (doors, windows, non-rated cladding), and walls on or very near the boundary have extra rules.",
    todo: 'Get the distance from each wall to the boundary from a measured or drawn site plan, not an aerial photo. Your designer works out how much of each wall can be unprotected. Where a wall is too close, the usual answers are fire-rated wall panels on that side, fewer openings on that side, or moving the building.',
    who: 'Building designer or fire engineer, then your building inspector. The building supplier prices any fire-rated panels.',
    upload: 'Site plan with boundaries and distances; supplier drawings showing doors and openings on each side.',
    byNationLabel: 'Source',
    byNation: { 'England': 'Fire spread to neighbouring buildings (Approved Document B), Volume 2, Section 13 (Table 13.1, paragraph 13.8).' }
  },
  fireExits: {
    id: 'fireExits', title: 'Fire exits',
    meaning: 'The number of people inside at the busiest time sets the minimum number of exits, and how far people walk to an exit can add more.',
    todo: 'Tell your designer the most people who will be inside at once. Mark the fire exits on the supplier drawings. If you have racking or machinery, give your designer the layout so walking distances can be checked.',
    who: 'Building designer or fire engineer, then your building inspector.',
    upload: 'Floor layout (racking, machinery, offices) and supplier drawings with door positions.',
    byNationLabel: 'Source',
    byNation: {
      'England': 'Approved Document B, Volume 2, paragraph 2.9 and Table 2.2: one exit up to 60 people, two up to 600, three above 600. Walking distance may need more.',
      'Wales': 'The same figures (Welsh Approved Document B, Volume 2, Table 3).'
    }
  },
  energy: {
    id: 'energy', title: 'Energy rules (Part L)',
    meaning: 'If the building has fixed heating or cooling for the space, the walls, roof, floor, doors and rooflights must meet insulation limits. Some low-energy workshops and short-term buildings are exempt. Which edition applies depends on when the Building Control application (Scotland: warrant) goes in, not when you order.',
    todo: 'Decide early whether the building will be heated or cooled. If yes, ask the supplier to quote an insulated envelope to the rules that apply on your application date. If it is not heated, roller doors can be non-insulated.',
    who: 'Building supplier and building designer; heating design is your own (get professional support).',
    upload: 'Supplier quote stating the panel and door specification; your expected Building Control application date.',
    byNationLabel: 'Source',
    byNation: {
      'England': 'Building Regulations 2010, regulation 21 (SI 2010/2214); Approved Document L Volume 2, 2021 edition (until 24 March 2027) and 2026 edition (SI 2026/335).',
      'Wales': 'Approved Document L Volume 2, 2022 edition and 2026 edition (new edition from 4 March 2027).',
      'Scotland': 'Non-domestic Technical Handbook, April 2026, standard 6.2 (heated buildings only).',
      'Northern Ireland': 'Technical Booklet F2, 2022.'
    }
  },
  buildingControlRoute: {
    id: 'buildingControlRoute', title: 'Building Control route',
    meaning: 'Almost every new building needs Building Control sign-off. You, the client, are responsible for applying. Work should not start until the route is in place.',
    byNationLabel: 'What to do',
    byNation: {
      'England': 'Choose council Building Control or a registered building control approver. Give a commencement notice at least 2 days before work starts (Building Regulations 2010, regulation 16). A full plans decision is due within 5 weeks unless a longer time is agreed in writing (regulation 14A).',
      'Wales': 'Use council Building Control.',
      'Scotland': 'Get a building warrant from the council before work begins. Councils are the only verifiers.',
      'Northern Ireland': 'Deposit plans with the district council.'
    },
    who: 'Building inspector (Building Control); your building designer prepares the drawings and calculations.',
    upload: 'Building Control application, approval or warrant, commencement notice.'
  },
  slabBase: {
    id: 'slabBase', title: 'Slab and base',
    meaning: 'The building is fixed to a base that must carry the loads from the frame. An existing slab or yard may or may not be strong enough, and a new base needs designing.',
    todo: 'Get the support reactions (loads) from your building supplier. Give them, with a ground report or site investigation, to a structural engineer to check the existing base or design new foundations. The base and foundations are your scope, not the building supply.',
    who: 'Structural engineer and groundworks contractor (get professional support).',
    upload: 'Supplier reaction loads, ground report or site investigation, existing slab drawings if any, civils or foundation drawings.',
    note: "Source: Building Regulations Part A (structure). Figures come only from the engineer's design."
  }
};

// ---- CDM (client duties) -----------------------------------------------------------------------------------------------------
var S2C_CDM_GB = {
  heading: 'Your health and safety duties (CDM 2015)',
  source: 'HSE L153 and CDM 2015 (Great Britain).',
  meaning: 'As the client you have legal health and safety duties for this build. They apply to commercial buildings across the UK.'
};
var S2C_CDM_NI = {
  heading: 'Your health and safety duties (CDM (NI) 2016)',
  source: 'CDM (NI) 2016 and HSENI (Northern Ireland).',
  meaning: 'In Northern Ireland the same client duties apply under the Construction (Design and Management) Regulations (Northern Ireland) 2016. HSENI enforces them.'
};
var S2C_CDM_TODO = [
  'Allow enough time and money for the job to be done safely (reg 4).',
  'Give your designers and contractors the site information early (reg 4(4)). See the list below.',
  'Make sure toilets, washing and rest facilities are in place before work starts (reg 4).',
  'Check there is a construction phase plan before work starts (reg 4, reg 12).',
  'Keep the health and safety file at the end, and hand it on if you sell the building (reg 4, reg 12).'
];
var S2C_CDM_WHO = "If more than one contractor will work on site, appoint a principal designer and a principal contractor in writing (reg 5(1)). If you don't, you hold their duties yourself (reg 5(4)). The principal designer plans and coordinates health and safety during design. The principal contractor plans and coordinates health and safety during the build.";
var S2C_CDM_SITE_INFO = [
  'Site boundaries and access.',
  'Underground services and overhead power lines.',
  'Asbestos survey, if there is an existing building built before 2000.',
  'Ground report.',
  'Routes for staff and traffic, if the site stays in use during the build.'
];
var S2C_CDM_UPLOAD = 'Site plan with boundaries and access; services drawings or survey; asbestos survey (existing building); ground report; written appointments of principal designer and principal contractor; construction phase plan when you have it. A construction phase plan or notification shows a planned start, not that work has started.';
var S2C_CDM_NOTIFY = {
  heading: 'Does this job need to be notified?',
  lines: [
    'A job must be notified if the construction work will either last more than 30 working days and have more than 20 people working on site at the same time, or add up to more than 500 person-days (one person working one shift is one person-day) (reg 6). Working days count any day work happens, including weekends.',
    'You, as the client, notify before work starts. You can ask someone else to send it for you, but it stays your duty.',
    'Notifying does not add new duties. Your client duties apply whether the job is notifiable or not.',
    'Most single-supplier builds of this type do not reach it. Bigger groundworks or several firms working at once can.'
  ],
  upload: 'A copy of the notification if one was sent.'
};
// The tick list: "Apart from the building supplier, who else will work on site?"
var S2C_SITE_TRADES = ['Groundworks/civils', 'Electrician', 'Plumber/drainage', 'Fire protection', 'Racking installer', 'Mezzanine installer', 'Other', 'None yet', 'Not sure yet'];
var S2C_TRADE_TEXT = {
  'Groundworks/civils': 'Usually on site before the supplier. Agree the handover of the base and site area between them. Share the ground report and services information.',
  'Electrician': 'Share the services drawings. Agree when power is isolated or connected and who controls it.',
  'Plumber/drainage': 'Share the services and ground information. Agree how open excavations are protected and handed over.',
  'Fire protection': 'Usually fitted after the building is up. Agree when they start and who controls the site then.',
  'Racking installer': 'Usually after the building is handed over. Agree who controls the site while racking goes in.',
  'Mezzanine installer': 'Usually after the building is handed over, often working alone. Agree who controls the site while it goes in.'
};
var S2C_TRADE_MORE_THAN_ONE = 'More than one contractor means you need a principal designer and principal contractor (reg 5(1)), or you hold those duties (reg 5(4)). Agree in writing who is principal contractor before work starts.';
var S2C_TRADE_NONE = 'If only one contractor works on site, a principal designer and principal contractor are not needed, but your client duties still apply. Tell us when you appoint other firms.';
var S2C_TRADE_UNSURE = 'Find out before you order. Your duties depend on how many contractors work on site.';
var S2C_TRADE_UPLOAD = 'List of firms and their start dates; written principal contractor appointment.';

// ---- Wind and snow (Stage 2) -------------------------------------------------------------------------------------------------
var S2C_WIND_SNOW = {
  heading: 'Wind and snow loads',
  intro: 'Every building in the UK must be designed for the wind and snow at its own site. The same standards apply in England, Wales, Scotland and Northern Ireland: BS EN 1991-1-3 (snow) and BS EN 1991-1-4 (wind), with the UK National Annexes.',
  meaningHeading: 'What the loads mean for your building',
  meaning: [
    'Wind pushes on the walls and lifts the roof. It sets the size of the steel frame and bracing, the roof and wall sheeting and its fixings, and how strongly the building is held down to the base.',
    'Snow sits on the roof. It sets the size of the roof steel and sheeting.',
    'Higher wind or snow usually means more steel, stronger fixings and bigger foundations. That changes price, so make sure every quote uses the same loads.',
    'Doors and windows must also suit the wind at your site, especially large roller doors.',
    'Snow can build up in deeper drifts against a taller building, a parapet or a change in roof level. If your building sits next to or joins another building, the supplier must allow for this.'
  ],
  askHeading: 'What to ask your building supplier for',
  ask: [
    'The design wind load and design snow load they have used, and the standards they designed to.',
    'Confirmation that the loads are for your site address and your final building sizes (length, width, eaves height, roof pitch).',
    'Confirmation of any snow drift allowance if the building is near or joined to another building.',
    'The wind rating of the roller doors and other doors they are supplying.',
    'Their structural calculations and the reaction (support load) documents for the base design.'
  ],
  uploadHeading: 'What to upload',
  upload: [
    "The supplier's structural calculations, showing the wind and snow loads used.",
    'The reaction (support load) documents or foundation load drawing.',
    'Door data sheets showing wind rating, if supplied.'
  ],
  emptyStatus: 'Waiting for supplier calculations',
  emptyLine: "Upload the supplier's structural calculations to see the loads they used.",
  emptyButton: 'Upload supplier calculations',
  cardLabels: ['Design wind load (peak velocity pressure)', 'Wind basis: terrain used (country / town)', 'Design snow load on roof', 'Snow drift allowed for', 'Building sizes used (length, width, eaves height, roof pitch)', 'Site used in the calculations', 'Standards stated', 'Roller door wind rating', 'Reaction (support load) documents included'],
  notRead: 'Not read yet – ask your supplier to confirm',
  footer: 'Calculated to BS EN 1991-1-3 and 1991-1-4 with UK National Annexes. Final design loads confirmed by the building supplier.',
  // Shown beside the steel grid only when a wind figure has been recorded (Stage 2 only).
  gridRuleLabel: 'Project Check indicative rule, not from BS EN 1991'
};

// ---- Upload prompts (Stage 2 questions) ---------------------------------------------------------------------------------------
var S2C_UPLOAD_NOTE = "PDFs with selectable text can be read. Drawings saved only as DWG, scanned PDFs and photos are stored but can't be read, so please add a PDF with the dimensions on it as well. If we can't read something, we'll mark it 'need info'. We won't guess.";
var S2C_UPLOAD_PROMPTS = {
  beneathSurface: 'Upload any drawings or test reports for the existing base or slab, and photos of it.',
  slabThickness: 'Upload any drawings or test reports for the existing base or slab, and photos of it.',
  slabThicknessDetail: 'Upload any drawings or test reports for the existing base or slab, and photos of it.',
  reinforcement: 'Upload any drawings or test reports for the existing base or slab, and photos of it.',
  groundTesting: 'Upload any ground investigation or soil report for the site.',
  surfaceCondition: 'Upload recent photos of the build area from each side.',
  topo: "Upload a topographical (levels) survey of the site if you have one. If you don't, tell us.",
  drainInfo: 'Upload any drainage drawing showing where the rainwater will go.',
  serviceInfo: 'Upload any services survey or utility drawings showing pipes, cables or overhead lines near the build area.',
  planning: 'Upload the planning decision notice and the approved drawings.',
  planningPermissionType: 'Upload the planning decision notice and the approved drawings.',
  planningConstraints: 'Upload any earlier planning decisions for this site, including refusals, lapsed or temporary permissions.',
  planningDetail: 'Upload any pre-application advice from the council.',
  buildingControl: 'Upload any building control application, approval, inspection report or completion certificate for this building.',
  fireStrategy: 'Upload the drawing that shows the doors, fire exits and windows, with their sizes and positions.',
  racking: 'Upload a floor layout if you have one (racking, machinery, walkways). We need it for a full fire exit check.',
  mezzanine: 'Upload any drawing of the mezzanine showing its size and what it will be used for.',
  supplierQuotes: "Upload each building quote you've had, so we can compare them like for like.",
  regsServices: 'Upload any layout showing the offices, toilets or canteen inside the building.',
  regsExistingArea: 'Upload a drawing or photo showing the existing building next to the new one, with its size and height if known.',
  regsExistingHeight: 'Upload a drawing or photo showing the existing building next to the new one, with its size and height if known.'
};

// ---- Rendering helpers (plain text lines: shared by the screen, the report page and the PDF) -------------------------------------
// Lines of one solution section for a nation ('' = not known: every confirmed nation is listed, labelled).
// kind: 'label' (bold lead-in), 'text', 'bullet'.
function s2cSolutionLines(sol, nation) {
  var lines = [];
  var text = function (label, body) {
    if (!body) return;
    if (Array.isArray(body)) { lines.push({ kind: 'label', text: label }); body.forEach(function (item) { lines.push({ kind: 'bullet', text: item }); }); }
    else lines.push({ kind: 'text', label: label, text: body });
  };
  text('What it means', sol.meaning);
  if (sol.byNation && sol.byNationLabel === 'What to do') {
    s2cNationLines(sol, nation).forEach(function (line) { lines.push(line); });
  } else {
    text('What to do', sol.todo);
    if (sol.byNation) s2cNationLines(sol, nation).forEach(function (line) { lines.push(line); });
  }
  text('Who to bring in', sol.who);
  text('Upload', sol.upload);
  if (sol.note) lines.push({ kind: 'text', label: '', text: sol.note });
  return lines;
}
function s2cNationLines(sol, nation) {
  var out = [], label = sol.byNationLabel || '';
  if (nation) {
    if (sol.byNation[nation]) out.push({ kind: 'text', label: label, text: sol.byNation[nation] });
    else out.push({ kind: 'text', label: label, text: 'We have not yet confirmed this for ' + nation + '.' });
  } else {
    out.push({ kind: 'label', text: label });
    S2C_NATIONS.forEach(function (n) { if (sol.byNation[n]) out.push({ kind: 'bullet', text: n + ': ' + sol.byNation[n] }); });
  }
  return out;
}
// The CDM block lines for a nation, with the tick-list text for the firms the client ticked.
function s2cCdmLines(isNI, trades) {
  var cdm = isNI ? S2C_CDM_NI : S2C_CDM_GB, lines = [];
  lines.push({ kind: 'text', label: 'What it means', text: cdm.meaning });
  lines.push({ kind: 'label', text: 'What to do' });
  S2C_CDM_TODO.forEach(function (item) { lines.push({ kind: 'bullet', text: item }); });
  lines.push({ kind: 'text', label: 'Who to bring in', text: S2C_CDM_WHO });
  lines.push({ kind: 'label', text: 'Site information to gather (reg 4(4), Sch 3)' });
  S2C_CDM_SITE_INFO.forEach(function (item) { lines.push({ kind: 'bullet', text: item }); });
  trades = Array.isArray(trades) ? trades : [];
  var firms = trades.filter(function (name) { return name !== 'None yet' && name !== 'Not sure yet'; });
  if (trades.length) {
    lines.push({ kind: 'label', text: 'You told us these firms will work on site as well as the building supplier' });
    if (firms.length > 1 || (firms.length === 1 && firms[0] !== 'Other')) lines.push({ kind: 'text', label: '', text: S2C_TRADE_MORE_THAN_ONE });
    firms.forEach(function (name) { if (S2C_TRADE_TEXT[name]) lines.push({ kind: 'bullet', text: name + ': ' + S2C_TRADE_TEXT[name] }); });
    if (trades.indexOf('None yet') !== -1) lines.push({ kind: 'text', label: 'None yet', text: S2C_TRADE_NONE });
    if (trades.indexOf('Not sure yet') !== -1) lines.push({ kind: 'text', label: 'Not sure yet', text: S2C_TRADE_UNSURE });
    lines.push({ kind: 'text', label: 'Upload', text: S2C_TRADE_UPLOAD });
  }
  if (firms.length >= 2) {
    lines.push({ kind: 'label', text: S2C_CDM_NOTIFY.heading });
    S2C_CDM_NOTIFY.lines.forEach(function (item) { lines.push({ kind: 'bullet', text: item }); });
    lines.push({ kind: 'text', label: 'Where', text: isNI ? 'HSENI in Northern Ireland.' : 'HSE (form F10 on hse.gov.uk).' });
    lines.push({ kind: 'text', label: 'Upload', text: S2C_CDM_NOTIFY.upload });
  }
  lines.push({ kind: 'text', label: 'Upload', text: S2C_CDM_UPLOAD });
  lines.push({ kind: 'text', label: 'Source', text: cdm.source });
  return lines;
}
function s2cLinesHtml(lines, esc) {
  var html = '', open = false;
  var close = function () { if (open) { html += '</ul>'; open = false; } };
  lines.forEach(function (line) {
    if (line.kind === 'bullet') { if (!open) { html += '<ul>'; open = true; } html += '<li>' + esc(line.text) + '</li>'; return; }
    close();
    if (line.kind === 'label') html += '<p><b>' + esc(line.text) + '</b></p>';
    else html += '<p>' + (line.label ? '<b>' + esc(line.label) + ':</b> ' : '') + esc(line.text) + '</p>';
  });
  close();
  return html;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { S2C_SOLUTIONS: S2C_SOLUTIONS, s2cSolutionLines: s2cSolutionLines, s2cCdmLines: s2cCdmLines, S2C_UPLOAD_PROMPTS: S2C_UPLOAD_PROMPTS };
