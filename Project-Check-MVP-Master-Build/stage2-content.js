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
    note: 'In England, Wales, Scotland and Northern Ireland, your local council decides. The rules are close for a single-storey industrial building, but the forms differ (see Your decision notice).'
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
    meaning: 'For an industrial building, the choice is a temporary permission (for a set number of years) or full permission if it needs to stay longer. The "28 days" rule is for marquees and tents (marquee-type structures) only. It never means an industrial building needs no planning permission.',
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
    todo: "We use the distance from each wall to the boundary taken from the site layout you confirmed. Your designer uses these distances to work out how much of each wall can be unprotected. Where a wall is too close, the usual answers are fire-rated wall panels on that side, fewer openings on that side, or moving the building.",
    who: 'Building designer or fire engineer, then your building inspector. The building supplier prices any fire-rated panels.',
    upload: "Supplier drawings showing doors and openings on each side.",
    roofHeading: 'Roof fire rating near the boundary',
    roofMeaning: 'The roof covering, including roof cladding and rooflights, also has a fire rating that depends on how close the roof is to the boundary. Tell your supplier the distance so the roof panels and rooflights are quoted to the right rating.',
    roofByNation: {
      'England': 'Approved Document B, Volume 2, Table 14.1: roofs within 6 m of a boundary need BROOF(t4); from 6 m they need CROOF(t4); from 20 m they need DROOF(t4). This matters most for roof cladding and rooflights.',
      'Wales': 'Wales has its own Approved Document B. We have not confirmed its roof figures here. Confirm the roof fire rating with Building Control before you order roof cladding or rooflights.',
      'Scotland': 'Scotland uses the Technical Handbook (non-domestic, fire section) for spread to neighbouring buildings. We have not confirmed its roof figures here. Confirm the roof fire rating with your Building Standards team before you order roof cladding or rooflights.',
      'Northern Ireland': 'Northern Ireland uses Technical Booklet E (fire safety). We have not confirmed its roof figures here. Confirm the roof fire rating with Building Control before you order roof cladding or rooflights.'
    },
    byNationLabel: 'Source',
    byNation: {
      'England': 'Fire spread to neighbouring buildings (Approved Document B), Volume 2, Section 13 (Table 13.1, paragraph 13.8).',
      'Wales': 'Welsh Approved Document B, Volume 2 (fire spread to neighbouring buildings). We have not confirmed the wall figures for Wales here. Confirm them with Building Control.',
      'Scotland': 'Scottish Technical Handbook, non-domestic, fire section (spread to neighbouring buildings). We have not confirmed the wall figures for Scotland here. Confirm them with Building Standards.',
      'Northern Ireland': 'Technical Booklet E, fire safety (spread to neighbouring buildings). We have not confirmed the wall figures for Northern Ireland here. Confirm them with Building Control.'
    }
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
      'Wales': 'The same figures (Welsh Approved Document B, Volume 2, Table 3).',
      'Scotland': 'Scottish Technical Handbook, non-domestic, fire section (escape). We have not confirmed the exit numbers for Scotland here. Confirm them with Building Standards.',
      'Northern Ireland': 'Technical Booklet E, fire safety (means of escape). We have not confirmed the exit numbers for Northern Ireland here. Confirm them with Building Control.'
    }
  },
  energy: {
    id: 'energy', title: 'Energy and insulation rules',
    meaning: 'If the building has fixed heating or cooling for the space, the walls, roof, floor, doors and rooflights must meet insulation limits. Buildings that are not heated or cooled (low or no energy use) are exempt. Which edition applies depends on when the Building Control application (Scotland: warrant) goes in, not when you order.',
    todo: 'Decide early whether the building will be heated or cooled. If yes, ask the supplier to quote an insulated envelope to the rules that apply on your application date. If it is not heated, roller doors can be non-insulated.',
    who: 'Building supplier and building designer; heating design is your own (get professional support).',
    upload: 'Supplier quote stating the panel and door specification; your expected Building Control application date.',
    note: "If you add frost or light heating (outside Scotland's 25 W/m² frost disregard), or fit heating, offices or toilets after handover, fresh Building Control energy rules apply. Heating, lighting, and mechanical and electrical services need professional support.",
    byNationLabel: 'Source',
    byNation: {
      'England': 'Building Regulations 2010, regulation 21 (SI 2010/2214); Approved Document L Volume 2, 2021 edition (until 24 March 2027) and 2026 edition (SI 2026/335).',
      'Wales': 'Approved Document L Volume 2, 2022 edition and 2026 edition (new edition from 4 March 2027).',
      'Scotland': 'Non-domestic Technical Handbook, April 2026, standard 6.2 (heated buildings only).',
      'Northern Ireland': 'Technical Booklet F2, 2022.'
    }
  },
  mezzanine: {
    id: 'mezzanine', title: 'Mezzanine or upper floor',
    meaning: 'In England (Approved Document B, Volume 2), a gallery (mezzanine) that covers more than half the floor area of the space it is in is treated as a storey. That brings extra fire protection, escape and structural requirements.',
    todo: 'Ask your supplier and designer to confirm the mezzanine size against the floor area, and to design it to the fire, escape and structural rules that apply.',
    who: 'Building supplier, structural engineer and Building Control (get professional support for the structural design).',
    upload: 'A drawing of the mezzanine showing its size and what it will be used for.',
    byNationLabel: 'Source',
    byNation: {
      'England': 'Approved Document B, Volume 2 (England).',
      'Wales': 'We have not confirmed the exact gallery threshold for Wales here. Confirm it with Building Control.',
      'Scotland': 'We have not confirmed the exact gallery threshold for Scotland here. Confirm it with Building Standards.',
      'Northern Ireland': 'We have not confirmed the exact gallery threshold for Northern Ireland here. Confirm it with Building Control.'
    }
  },
  buildingControlRoute: {
    id: 'buildingControlRoute', title: 'Building Control route',
    meaning: 'Almost every new building needs Building Control sign-off. You, the client, are responsible for applying. Work should not start until the route is in place.',
    byNationLabel: 'What to do',
    byNation: {
      'England': 'Choose council Building Control or a registered building control approver. Give a commencement notice at least 2 days before work starts (Building Regulations 2010, regulation 16). A full plans decision is due within 5 weeks unless a longer time is agreed in writing (regulation 14A).',
      'Wales': 'Building Regulations 2010 as applied in Wales, with the Welsh Approved Documents. Use your local authority or a registered building control approver. Give written notice at least 2 working days before work starts (commencement notice rule from 1 July 2026).',
      'Scotland': "Get a building warrant from the council's building standards service before work starts (Building (Scotland) Act 2003 and the Scottish building standards). Councils are the only verifiers.",
      'Northern Ireland': 'Building Regulations (Northern Ireland) 2012. Deposit plans with the council building control service (there are no approved inspectors in Northern Ireland). Give written notice at least 2 working days before work starts (regulation 12).'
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
  heading: 'Your health and safety duties (CDM 2015 (HSE))',
  source: 'HSE L153 and CDM 2015 (England, Wales and Scotland).',
  meaning: 'As the client you have legal health and safety duties for this build. They apply to commercial buildings across the UK.'
};
var S2C_CDM_NI = {
  heading: 'Your health and safety duties (CDM (NI) 2016 (HSENI))',
  source: 'CDM (NI) 2016 and HSENI (Northern Ireland).',
  meaning: 'In Northern Ireland the same client duties apply under the Construction (Design and Management) Regulations (Northern Ireland) 2016. HSENI enforces them.'
};
var S2C_CDM_TODO = [
  'Allow enough time and money for the job to be done safely (reg 4).',
  'Give your designers and contractors the site information early (reg 4(4)). See the list below.',
  'Make sure toilets, washing and rest facilities are in place before work starts (reg 4).',
  'Make sure the principal contractor (or the contractor, on a single-contractor job) draws up a construction phase plan before the construction phase starts (reg 4, reg 12).',
  'On jobs with more than one contractor, the principal designer prepares the health and safety file. You keep it and pass it on if the building is sold (reg 4, reg 12).'
];
var S2C_CDM_WHO = "If more than one contractor will work on site, appoint a principal designer and a principal contractor in writing (reg 5(1)). If you don't, you hold their duties yourself (reg 5(4)). The principal designer plans and coordinates health and safety during design. The principal contractor plans and coordinates health and safety during the build. Your building supplier only supplies the building envelope; unless they or another firm accept the principal contractor role in writing, those duties stay with you.";
var S2C_CDM_OVERHEAD = {
  GB: "If there are overhead power lines on or near the site, contact the line owner (the network operator) before work starts and plan the work so cranes, lorries, tippers and access platforms cannot reach the lines. HSE guidance GS6 'Avoiding danger from overhead power lines' sets out what to do, and uses a 10 m horizontal risk zone: if any work, plant or access route comes within 10 m of a line, get the line owner's advice first.",
  NI: "If there are overhead power lines on or near the site, contact the line owner (the network operator) before work starts and plan the work so cranes, lorries, tippers and access platforms cannot reach the lines. HSENI cites the same guidance, GS6 'Avoiding danger from overhead power lines', which uses a 10 m horizontal risk zone: if any work, plant or access route comes within 10 m of a line, get the line owner's advice first."
};
var S2C_CDM_BURIED = {
  GB: "Buried services: follow HSE HSG47 'Avoiding danger from underground services'. Obtain utility records for the site and carry out a site scan before breaking ground. Treat every record as a guide, not proof of where pipes and cables run.",
  NI: "Buried services: follow the guidance HSENI cites, HSG47 'Avoiding danger from underground services'. Obtain utility records for the site and carry out a site scan before breaking ground. Treat every record as a guide, not proof of where pipes and cables run."
};
var S2C_CDM_SITE_INFO = [
  'Site boundaries and access.',
  'Underground services and overhead power lines.',
  'Asbestos survey, if there is an existing building built before 2000.',
  'Ground report.',
  'Routes for staff and traffic, if the site stays in use during the build.'
];
var S2C_CDM_UPLOAD = 'Site plan with boundaries and access; services drawings or survey; asbestos survey (existing building); ground report; written appointments of principal designer and principal contractor; construction phase plan when you have it. A construction phase plan or notification shows a planned start, not that work has started.';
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
    'Wind pushes on the walls and lifts the roof. It sets the size of the frame and bracing, the roof and wall sheeting and its fixings, and how strongly the building is held down to the base.',
    'Snow sits on the roof. It sets the size of the roof frame and sheeting.',
    'Higher wind or snow usually means more steel, stronger fixings and bigger foundations. That changes price, so make sure every quote uses the same loads.',
    'Doors and windows must also suit the wind at your site, especially large roller doors.',
    'Snow can build up in deeper drifts against a taller building, a parapet or a change in roof level. If your building sits next to or joins another building, the supplier must allow for this.'
  ],
  askHeading: 'What to ask your building supplier for',
  ask: [
    'The design wind load and design snow load they have used, and the standards they designed to.',
    'Confirmation that the loads are for your site location (postcode sector at tender, full address once appointed) and your final building sizes (length, width, eaves height, roof pitch).',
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
  cardLabels: ['Peak velocity pressure qp (kN/m²) — confirm not qb or wall pressure', 'Wind basis: terrain used (country / town)', 'Roof snow load s (kN/m²) — note ground snow sk if shown', 'Snow drift allowed for', 'Building sizes used (length, width, eaves height, roof pitch)', 'Site used in the calculations', 'Standards stated', 'Roller door wind rating', 'Reaction (support load) documents included'],
  notRead: 'Not read yet – ask your supplier to confirm',
  footer: 'Guidance refers to BS EN 1991-1-3 and BS EN 1991-1-4 with the UK National Annexes. Project Check does not calculate or verify structural loads; final design loads are confirmed by the building supplier or structural engineer.',
  checklistHeading: 'Wind & Snow supplier tender checklist and side-by-side quote load check',
  highlightHeading: 'Column reactions and roller-door wind ratings',
  highlight: 'Ask every supplier for the column reactions (support loads) for your base design, and the wind rating of each roller door. Put them side by side so the quotes are like for like.',
  caveat: 'Early-stage guidance only — final loads confirmed by the supplier.',
  // Shown beside the steel grid only when a wind figure has been recorded (Stage 2 only).
  gridRuleLabel: 'Project Check indicative rule, not from BS EN 1991'
};

// ---- Upload prompts (Stage 2 questions) ---------------------------------------------------------------------------------------
var S2C_UPLOAD_NOTE = "PDFs with selectable text, Word files (.doc, .docx) and RTF files can be read. Drawings saved only as DWG, scanned PDFs and photos are stored but can't be read, so please add a PDF with the dimensions on it as well. If we can't read something, we'll mark it 'need info'. We won't guess.";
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

// ---- Your planning checks (Stage 2) ------------------------------------------------------------------------------------------
// Shown as its own card after "What your risks mean". Never used in Stage 1. No speed is promised or estimated.
var S2C_PLANNING_CHECKS = {
  heading: 'Your planning checks',
  headline: 'Keep every discipline talking before you apply.',
  intro: 'Planning, building control, drainage, ground and the builders should all work from one fixed design. Before you submit, the planning application should hear from your engineer, building control and the ecologist or lighting designer. Everyone should work from the same latest site layout.',
  sections: [
    { title: 'Fix the design first', lines: [
      'Finalise your building design before you apply: size, doors, windows, roof, colours and finishes, and the site layout. Changes after you apply can mean the council has to ask everyone again.',
      'Check the openings against the distance to the boundary before you apply. Our fire spread check uses the boundary distances in your site layout. If a distance is missing it shows Need info, so complete your site layout first.',
      'Check the fee and the type of building on the application form before paying. A wrong category can hold things up.',
      "Send everything the council asks for in the first submission, so the application is complete and valid.",
      'Pick your colours (for example RAL colours) and finishes before you apply, so your planning agent has everything to submit without visiting the site.'
    ] },
    { title: 'Drainage', lines: [
      'Use one drainage layout for both planning and Approved Document H in England and Wales, Technical Handbook Section 3 in Scotland, or Technical Booklet N in Northern Ireland. Have it drawn before you submit, and check it against your answer on underground services and drainage.',
      'Ask what your council and drainage authority expect.'
    ] },
    { title: 'Surveys, levels and ground', lines: [
      'Use one survey, plus any ground or coal mining report, to feed the car park and levels, the foundations and the steel column lengths.',
      'Have your car park and levels designed by a qualified engineer from a proper survey, with the construction details on the plans. Get professional support.',
      'If your site is in a coal mining area, have the ground report ready and ask early what the Coal Authority will want.'
    ] },
    { title: 'Trees, bats and birds', lines: [
      'Show any trees to be removed on the plans and be ready to plant replacements. The council may ask for more new trees than you take out.',
      'The council may ask for bat-friendly lighting and bat and bird boxes. Plan for these early. Bat lighting design: get professional support.'
    ] },
    { title: 'Conditions before work starts', lines: [
      'Some conditions must be dealt with before work starts, before lights go in, or before you use the building. Add them to your programme.',
      'Anything your planning conditions require before work starts, such as tree protection, survey levels and drainage, is part of the site information you give your contractors.',
      'Do not order or start work on the strength of a friendly email from the council. Plan around the written decision.'
    ] },
    { title: 'Keep in touch with the council', lines: [
      "Watch the council's online file and consultee comments. If nothing is visible once the consultation period has passed, ask.",
      'Answer officer and consultee questions the same day, and agree sensible conditions instead of redesigning.',
      'Use a planning agent who knows your council and will chase for you.',
      'Pre-application advice from the council is optional and not binding.'
    ] }
  ],
  separateTitle: 'Planning permission is not building regulations approval',
  separateText: 'Planning permission is a separate step from building regulations approval. You need both.',
  nationTitle: "Your nation's rules",
  majorLine: 'Your building looks major-sized for your nation, so the public consultation below applies before you apply.',
  notConfirmed: 'We have not yet confirmed this for ',
  nationFacts: [
    { label: 'Major-size building', byNation: {
      'England': '1,000 m² or more of floor space, or a site of 1 hectare or more.',
      'Wales': '1,000 m² or more of new floor space, or a site of 1 hectare or more.',
      'Scotland': '10,000 m² or more of floor space, or a site of 2 hectares or more.',
      'Northern Ireland': '5,000 m² or more of floor space, or a site of 1 hectare or more.'
    } },
    { label: 'Public consultation before you apply', byNation: {
      'England': 'No general requirement for an industrial building. Pre-application advice is optional.',
      'Wales': 'Required for a major building. Publicise the proposal (a site notice for at least 28 days and written notice to neighbours), consult the community and specialist consultees, and send a consultation report with the application. The application is not valid without the report.',
      'Scotland': 'Required for a major building. Tell the council first with a proposal of application notice, then wait at least 12 weeks before you apply. Hold at least two public events, place newspaper notices and send a consultation report.',
      'Northern Ireland': 'Required for a major building. Tell the council first with a proposal of application notice, then wait at least 12 weeks before you apply. Hold at least one public event, set up a website and place a newspaper notice.'
    } }
  ],
  buildingControlNotice: { label: 'Building control notice before work starts', byNation: {
    'England': 'Give a commencement notice at least 2 days before work starts (Building Regulations 2010, regulation 16).',
    'Wales': 'Give written notice to your local authority or registered building control approver at least 2 working days before work starts (Welsh Government guide to the building regulations, and the commencement notice rule from 1 July 2026).',
    'Scotland': "Get a building warrant from the council's building standards service before any work starts (Building (Scotland) Act 2003).",
    'Northern Ireland': 'Give written notice to council building control at least 2 working days before work starts (Building Regulations (Northern Ireland) 2012, regulation 12).'
  } },
  uploadTitle: 'Upload your decision notice',
  uploadText: 'A decision notice upload is the strongest check on your answers. We compare it with what you told us. Uploads only cross-check your answers and never fill them in.'
};

// One labelled fact for a nation ('' = not known: all four nations are listed, labelled).
function s2cPlanningFactLines(fact, nation) {
  var out = [];
  if (nation) {
    out.push({ kind: 'text', label: fact.label, text: fact.byNation[nation] || S2C_PLANNING_CHECKS.notConfirmed + nation + '.' });
  } else {
    out.push({ kind: 'label', text: fact.label });
    S2C_NATIONS.forEach(function (n) { out.push({ kind: 'bullet', text: n + ': ' + (fact.byNation[n] || S2C_PLANNING_CHECKS.notConfirmed + n + '.') }); });
  }
  if (fact.note) out.push({ kind: 'text', label: '', text: fact.note });
  return out;
}
// Lines for the "Your planning checks" card, after the headline. majorLikely = the Stage 1 consultation helper's answer.
function s2cPlanningChecksLines(nation, majorLikely, siteAreaM2) {
  var c = S2C_PLANNING_CHECKS, lines = [];
  lines.push({ kind: 'text', label: '', text: c.intro });
  c.sections.forEach(function (sec) {
    lines.push({ kind: 'label', text: sec.title });
    sec.lines.forEach(function (text) { lines.push({ kind: 'bullet', text: text }); });
  });
  lines.push({ kind: 'label', text: c.separateTitle });
  lines.push({ kind: 'text', label: '', text: c.separateText });
  s2cPlanningFactLines(c.buildingControlNotice, nation).forEach(function (line) { lines.push(line); });
  lines.push({ kind: 'label', text: c.nationTitle });
  if (majorLikely && nation && nation !== 'England') lines.push({ kind: 'text', label: '', text: c.majorLine });
  c.nationFacts.forEach(function (fact) { s2cPlanningFactLines(fact, nation).forEach(function (line) { lines.push(line); }); });
  lines.push({ kind: 'label', text: c.uploadTitle });
  lines.push({ kind: 'text', label: '', text: c.uploadText });
  return lines;
}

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
  if (sol.roofByNation) {
    lines.push({ kind: 'label', text: sol.roofHeading });
    lines.push({ kind: 'text', label: '', text: sol.roofMeaning });
    if (nation) lines.push({ kind: 'text', label: '', text: sol.roofByNation[nation] || 'We have not yet confirmed this for ' + nation + '.' });
    else S2C_NATIONS.forEach(function (n) { lines.push({ kind: 'bullet', text: n + ': ' + sol.roofByNation[n] }); });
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
  lines.push({ kind: 'text', label: 'Overhead power lines', text: isNI ? S2C_CDM_OVERHEAD.NI : S2C_CDM_OVERHEAD.GB });
  lines.push({ kind: 'text', label: 'Buried services', text: isNI ? S2C_CDM_BURIED.NI : S2C_CDM_BURIED.GB });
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
  lines.push({ kind: 'text', label: 'Upload', text: S2C_CDM_UPLOAD });
  lines.push({ kind: 'text', label: 'Source', text: cdm.source });
  return lines;
}
// ---- Fire exits and escape routes (Stage 2 only) -----------------------------------------------------------------------------
// Travel-distance guidance by UK nation. Guide only. Never used in Stage 1. No site boundary measurements are given.
var S2C_FIRE_EXIT_GUIDANCE = {
  heading: 'Fire exits and escape routes',
  intro: 'How far people have to walk to reach a final exit (the travel distance) decides whether the doors in your Building Design are enough. It depends on the internal layout, any racking and how many people are inside. Get professional support from your building designer or fire engineer, then Building Control (Building Standards in Scotland), or ask for a fire strategy.',
  byNation: {
    'England': 'Approved Document B Volume 2, normal-risk general storage and industrial use with fewer than 60 people: 25 m where escape is in one direction only, and 45 m where escape is available in more than one direction. If the internal racking or layout is not yet confirmed, the travel distance is assessed at two-thirds of the direct distance.',
    'Wales': 'Approved Document B Volume 2, normal-risk general storage and industrial use with fewer than 60 people: 25 m where escape is in one direction only, and 45 m where escape is available in more than one direction. If the internal racking or layout is not yet confirmed, the travel distance is assessed at two-thirds of the direct distance.',
    'Scotland': 'Non-domestic Technical Handbook, Standard 2.9: general storage (Class 2) and factories: 18 m in one direction and 45 m in more than one direction. Hazardous storage (Class 1): 15 m and 32 m.',
    'Northern Ireland': 'Technical Booklet E (Table 2.3), normal-risk industrial and storage use: 25 m where escape is in one direction only, and 45 m where escape is available in more than one direction. Confirm any other use or risk class, and the exact limits for your layout, with Building Control.'
  },
  people: 'A warehouse is often occupied by only a small number of staff. Give your designer the most people who will be inside at once.',
  exitsHeading: 'Where the final exits go',
  exits: [
    'Every final exit must open outwards at least 90 degrees onto a clear, unobstructed route to a place of safety.',
    'Avoid placing a door where there is only tight clearance beside a boundary, retaining wall or existing building, because the door may not be able to open.',
    'Share the existing buildings around your site, any tight access strips, and lorry and forklift routes in a live yard early with your designers and contractors, so escape routes do not come out into vehicle traffic or a dead end.'
  ],
  uploadHeading: 'Need info',
  upload: 'Where the site context or the internal layout is missing, upload an existing site plan or a topographical or laser survey, or an internal racking or layout drawing. Until then this stays marked Need info.'
};
function s2cFireExitGuidanceLines(nation) {
  var c = S2C_FIRE_EXIT_GUIDANCE, lines = [];
  lines.push({ kind: 'text', label: '', text: c.intro });
  if (nation && c.byNation[nation]) lines.push({ kind: 'text', label: nation, text: c.byNation[nation] });
  else { lines.push({ kind: 'label', text: 'Travel distance by nation' }); S2C_NATIONS.forEach(function (n) { lines.push({ kind: 'bullet', text: n + ': ' + c.byNation[n] }); }); }
  lines.push({ kind: 'text', label: '', text: c.people });
  lines.push({ kind: 'label', text: c.exitsHeading });
  c.exits.forEach(function (text) { lines.push({ kind: 'bullet', text: text }); });
  lines.push({ kind: 'text', label: c.uploadHeading, text: c.upload });
  return lines;
}
// ---- Tall buildings and boundary-close steel frames (Stage 2 only) -----------------------------------------------------------
// Plain guidance card. Never used in Stage 1. No site boundary measurements are given.
var S2C_TALL_BOUNDARY_FRAMES = {
  heading: 'Tall buildings and boundary-close steel frames',
  text: 'Building tight to a site boundary or over 18 m high triggers stricter fire rules across the UK (England, Wales, Scotland and Northern Ireland). A wall sitting tight to a boundary usually needs fire-resisting construction and fire protection to the steel columns supporting it, alongside fire-rated roof coverings where required. Taller buildings can also trigger stricter external wall material rules and fire-service access requirements. Get professional support from your structural engineer, supplier and Building Control (or Building Standards in Scotland) before finalising the frame and cladding.'
};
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
if (typeof module !== 'undefined' && module.exports) module.exports = { S2C_WIND_SNOW: S2C_WIND_SNOW, S2C_SOLUTIONS: S2C_SOLUTIONS, s2cSolutionLines: s2cSolutionLines, s2cCdmLines: s2cCdmLines, S2C_UPLOAD_PROMPTS: S2C_UPLOAD_PROMPTS, S2C_PLANNING_CHECKS: S2C_PLANNING_CHECKS, s2cPlanningChecksLines: s2cPlanningChecksLines, S2C_FIRE_EXIT_GUIDANCE: S2C_FIRE_EXIT_GUIDANCE, s2cFireExitGuidanceLines: s2cFireExitGuidanceLines, S2C_TALL_BOUNDARY_FRAMES: S2C_TALL_BOUNDARY_FRAMES };
