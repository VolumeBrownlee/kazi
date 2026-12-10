/* Kazi — the in-app guide, start-here path and release notes.
   This file is the single source of truth for learning content. When a
   user-facing feature changes, update its topic here; when a new capability
   ships, bump GUIDE_VERSION and add a release entry. The guide page, the
   Today path and What's New all read from this module. */

export const GUIDE_VERSION = 5;

export const GUIDE_RELEASES = [
  {
    version: 1,
    date: '2026-12-04',
    title: 'The complete Kazi guide',
    summary: 'Every current screen and workflow now has a topic, a start-here path and a home for future updates.'
  },
  {
    version: 2,
    date: '2026-12-04',
    title: 'Discover public roles',
    summary: 'Check public job feeds and company watchlists in one ranked list, then review a role before you capture it.'
  },
  {
    version: 3,
    date: '2026-12-06',
    title: 'Uganda roles from Jobweb',
    summary: 'Jobweb Uganda joins Discover. Existing workspaces can turn it on under Sources and watchlists.'
  },
  {
    version: 4,
    date: '2026-12-08',
    title: 'Read job fliers',
    summary: 'Screenshots and forwarded fliers can now be read on your device, then checked and captured like any other message.'
  },
  {
    version: 5,
    date: '2026-12-11',
    title: 'Read job PDFs',
    summary: 'A PDF advert with selectable text can now be read on your device, then checked and captured like any other message.'
  }
];

export const GUIDE_CATEGORIES = [
  {
    id: 'start',
    label: 'Start here',
    copy: 'Set up, install and understand the privacy model.'
  },
  {
    id: 'find',
    label: 'Find work',
    copy: 'Public roles and alerts, without scraping or auto-applying.'
  },
  {
    id: 'capture',
    label: 'Capture & track',
    copy: 'Get a job in, then keep every next move visible.'
  },
  {
    id: 'apply',
    label: 'Apply well',
    copy: 'Turn your profile into documents that fit the role.'
  },
  {
    id: 'ahead',
    label: 'Stay ahead',
    copy: 'Dates, people and numbers that keep the search moving.'
  },
  {
    id: 'data',
    label: 'Connect & protect',
    copy: 'Optional helpers, AI and the backup that gets you out.'
  }
];

export const GUIDE_TOPICS = [
  {
    id: 'start',
    category: 'start',
    version: 1,
    icon: 'book',
    title: 'Find your way around',
    summary: 'Kazi has four everyday places: Today, Pipeline, CV studio and More. Everything else sits behind them.',
    steps: [
      'Today shows the next move that needs you. If nothing is open, it says so.',
      'Pipeline holds every captured job, grouped by who moves next: Needs you, Waiting and Parked.',
      'CV studio holds your profile, master CV, tailored CVs and cover letters.',
      'More opens Calendar, People, Insights, Settings and this guide.',
      'The sample workspace is clearly marked. Load or remove it in Settings without touching your own records.'
    ],
    tip: 'Kazi is local-first: no account, no tracking, and your records stay in this browser until you export them.',
    route: '#/today',
    routeLabel: 'Open Today',
    keywords: ['navigation', 'today', 'pipeline', 'studio', 'more', 'sample', 'workspace']
  },
  {
    id: 'install',
    category: 'start',
    version: 1,
    icon: 'download',
    title: 'Install it on your phone',
    summary: 'Kazi works as an app without an app store. Install it once, then open it from your home screen, even offline.',
    steps: [
      'On Android Chrome, open the live site and choose Install app or Add to Home screen.',
      'On iPhone Safari, tap Share, then Add to Home Screen.',
      'After the first visit the shell is cached, so Kazi opens without a connection. Your saved data is already on the device.',
      'On Android, Kazi also appears in the share sheet. Share a WhatsApp message, link or screenshot straight into capture.',
      'On iPhone, copy the message or link and paste it into Capture.'
    ],
    tip: 'The share target needs HTTPS and an installed app. iOS does not support web share targets.',
    route: '',
    routeLabel: '',
    keywords: ['install', 'pwa', 'offline', 'home screen', 'android', 'iphone', 'share target']
  },
  {
    id: 'privacy',
    category: 'start',
    version: 2,
    icon: 'shield',
    title: 'Know what stays private',
    summary: 'Kazi is designed to work without an account. Most actions never leave the device; the few that do are always chosen by you.',
    steps: [
      'Applications, CVs, covers, notes and attachments live in this browser, in localStorage and IndexedDB.',
      'There is no account, analytics, tracking pixel, third-party font or CDN.',
      'Read links sends only the URLs you select. Read with AI sends only the text you choose. Check email reads only your private token inbox. Discover checks only the public sources you choose, when you press the button.',
      'AI is off by default. Every local feature keeps working if it is unavailable.',
      'A JSON backup contains everything, including attachments. It is not encrypted, so treat it like a password.'
    ],
    tip: 'Clearing site data or uninstalling the browser profile deletes the workspace. A recent backup is the escape hatch.',
    route: '#/settings',
    routeLabel: 'Open Settings',
    keywords: ['privacy', 'local', 'storage', 'backup', 'tracking', 'account', 'data']
  },
  {
    id: 'discover',
    category: 'find',
    version: 3,
    icon: 'search',
    title: 'Discover public roles',
    summary: 'Check public job feeds and company watchlists in one ranked list. Jobweb Uganda joins ReliefWeb and UNDP; you still review every role yourself.',
    steps: [
      'Open Discover from the sidebar, or More on a phone. Choose the public feeds you want: Jobweb Uganda for local vacancies, plus ReliefWeb and UNDP for East Africa.',
      'Add a company watchlist by pasting a public board link from Greenhouse, Lever, Ashby, Workable or SmartRecruiters. Watchlists stay on this device.',
      'Press Check public sources. Kazi fetches only those sources, once, and shows which answered. Nothing refreshes in the background.',
      'Search, filter by source, or sort by best match, closing soon or newest. Closed deadlines are hidden.',
      'Press Review & capture on a role. Kazi fills the capture form from the public advert; check it before saving. It never applies for you.'
    ],
    tip: 'Only sources that publish a public feed are added. BrighterMonday, Fuzu, LinkedIn and Indeed do not offer a public jobs API. Forward their alert emails to your private token inbox instead; Kazi does not scrape them.',
    route: '#/discover',
    routeLabel: 'Open Discover',
    keywords: ['discover', 'public jobs', 'reliefweb', 'undp', 'jobweb', 'uganda', 'watchlist', 'greenhouse', 'lever', 'ashby', 'workable', 'smartrecruiters', 'alerts', 'search']
  },
  {
    id: 'capture',
    category: 'capture',
    version: 3,
    icon: 'plus',
    title: 'Capture a job from anywhere',
    summary: 'Start with the + button, the Capture shortcut or your phone share sheet. Paste first; Kazi asks you to confirm the rest.',
    steps: [
      'Paste a WhatsApp forward, email or job link. Press Read this message to pull out role, company, deadline, pay, location and contact details.',
      'If the message has links, press Read links. Review each card, choose the jobs you want and press Add selected. Duplicates are marked.',
      'Add a screenshot or photo under Screenshot, then press Read text from image. Kazi reads it on this device and fills the message for you to check. The first use downloads the reader once; the image is never uploaded.',
      'Add a PDF advert and press Read text from PDF. Kazi reads the selectable text on this device and fills the same message. Scanned PDFs have no text layer; keep those as evidence or read a screenshot of each page.',
      'Use Manual when you already know the details. Only role and company are required.',
      'Check every field, add a deadline or next step, then save.'
    ],
    tip: 'Read this message, Read text from image and Read text from PDF are local and send nothing. Read with AI is optional and sends only the pasted text.',
    route: '',
    action: 'capture',
    routeLabel: 'Capture a job',
    keywords: ['capture', 'add job', 'paste', 'whatsapp', 'email', 'link', 'screenshot', 'photo', 'flier', 'poster', 'ocr', 'image text', 'pdf', 'pdf text', 'document', 'parse', 'duplicate']
  },
  {
    id: 'pipeline',
    category: 'capture',
    version: 1,
    icon: 'briefcase',
    title: 'Read the pipeline',
    summary: 'Pipeline groups applications by who moves next, so you can see what needs you without sorting a long list.',
    steps: [
      'Needs you: a deadline, interview, follow-up or offer is close.',
      'Waiting: someone else has the next move, or the role is not submitted yet.',
      'Parked: closed applications, kept for the record.',
      'Use the rail, search and the source or stage filters to narrow the list. Clear filters with Show all.',
      'Archived applications sit in a drawer at the bottom. Restore one whenever you need it.'
    ],
    tip: 'High-priority roles sort first. The count beside Pipeline is every live application.',
    route: '#/jobs',
    routeLabel: 'Open pipeline',
    keywords: ['pipeline', 'needs you', 'waiting', 'parked', 'search', 'filter', 'archive', 'status']
  },
  {
    id: 'job',
    category: 'capture',
    version: 1,
    icon: 'target',
    title: 'Work one application',
    summary: 'Open any row for the next move, the story so far, the full record and the documents you have used.',
    steps: [
      'Start with Next move. It tells you what to do, when it is due and roughly how long it takes.',
      'Log a reply, edit the details or tailor a CV from the row of tools.',
      'Open Full record to change the stage, read replies, see every event and reach the saved advert.',
      'Use the menu to write a cover letter, open the advert, archive the role or delete it.',
      'Set a next step date. Without a date, the role will not come back on Today.'
    ],
    tip: 'Archiving keeps the record but removes it from the live pipeline. Deleting is permanent.',
    route: '#/jobs',
    routeLabel: 'Open pipeline',
    keywords: ['job', 'application', 'next move', 'stage', 'status', 'timeline', 'story', 'notes', 'archive', 'delete', 'documents']
  },
  {
    id: 'replies',
    category: 'capture',
    version: 1,
    icon: 'mail',
    title: 'Log a reply',
    summary: 'Paste an employer email and Kazi classifies it, suggests the next step and keeps the thread in the application story.',
    steps: [
      'Open the application and choose Log a reply.',
      'Paste the email body. Press Read this reply to detect an offer, rejection, interview, assessment or request for information.',
      'Check the suggested stage, dates and next step. Edit anything before saving.',
      'Save. The reply, stage change and next step are added to the timeline.'
    ],
    tip: 'You can also open Log a reply from More. The local classifier never sends the email anywhere.',
    route: '#/jobs',
    routeLabel: 'Open pipeline',
    keywords: ['reply', 'email', 'offer', 'rejection', 'interview', 'assessment', 'intent', 'follow up']
  },
  {
    id: 'profile',
    category: 'apply',
    version: 1,
    icon: 'user',
    title: 'Build your source of truth',
    summary: 'Your profile feeds every CV, cover letter and People card. Fill it once, then reuse it.',
    steps: [
      'Add your name, headline, email, phone, location and links.',
      'Write a short summary of what you do and the value you bring.',
      'Add skills, experience, education, projects, certifications and languages.',
      'Watch the completeness ring. It points to the fields that will strengthen your documents.',
      'Edit the profile whenever something changes. New CVs can be created from the latest version.'
    ],
    tip: 'A tailored CV starts from a copy. Your profile and master CV stay untouched.',
    route: '#/studio/profile',
    routeLabel: 'Edit profile',
    keywords: ['profile', 'skills', 'experience', 'education', 'summary', 'completeness', 'cv']
  },
  {
    id: 'cv-studio',
    category: 'apply',
    version: 1,
    icon: 'cv',
    title: 'Create and tailor a CV',
    summary: 'Build one master CV from your profile, then make a focused copy for each serious application.',
    steps: [
      'Open CV studio and create the master CV from your profile.',
      'Open a job and choose Tailor CV, or start a new CV in the studio and paste the advert.',
      'Kazi compares the advert with the CV and shows matched and missing keywords plus simple ATS checks.',
      'Edit the tailored copy. Only add a missing term where it is genuinely true of your experience.',
      'Print or save as PDF, or download a Word file. The master stays as your base.'
    ],
    tip: 'The match score is a guide, not a gate. A clear, honest CV beats keyword stuffing.',
    route: '#/studio',
    routeLabel: 'Open CV studio',
    keywords: ['cv', 'resume', 'master', 'tailor', 'keywords', 'ats', 'match', 'pdf', 'word', 'print']
  },
  {
    id: 'cover-letters',
    category: 'apply',
    version: 1,
    icon: 'mail',
    title: 'Write a cover letter',
    summary: 'Draft a letter from the job and your CV, then edit it until it sounds like you.',
    steps: [
      'Open the job and choose Write a cover letter, or start one in CV studio.',
      'Pick the application and CV to base it on.',
      'Generate a local draft. With AI enabled, you can ask for an AI draft instead.',
      'Edit the letter in the editor. Check every claim and the company name.',
      'Print or save as PDF, or download a Word file. Keep the version with the application.'
    ],
    tip: 'The local draft works without AI. AI is opt-in and only sends the text involved.',
    route: '#/studio',
    routeLabel: 'Open CV studio',
    keywords: ['cover letter', 'draft', 'letter', 'ai', 'pdf', 'word', 'application']
  },
  {
    id: 'today',
    category: 'ahead',
    version: 1,
    icon: 'home',
    title: 'Let Today choose the next move',
    summary: 'Today is the calm front page: one focus, a few quieter moves and a line on what is being watched.',
    steps: [
      'The focus card is the most urgent thing that needs you. Start there.',
      'Quieter moves are other deadlines, interviews, follow-ups or offers that are close.',
      'The tally shows how many moves are open and whether anything is overdue or due today.',
      'The watching line tells you what is in play but does not need action yet.',
      'If nothing is open, Today says so. Capture a job or open the pipeline when you are ready.'
    ],
    tip: 'Today only surfaces roles with a date or a clear next step. Add one in the job record to bring a role back.',
    route: '#/today',
    routeLabel: 'Open Today',
    keywords: ['today', 'focus', 'moves', 'overdue', 'due today', 'watching', 'reminders']
  },
  {
    id: 'calendar',
    category: 'ahead',
    version: 1,
    icon: 'calendar',
    title: 'See every date',
    summary: 'Calendar collects deadlines, interviews, follow-ups and next steps. Export it when you want it on your phone.',
    steps: [
      'Browse the month. Labels show what is on each day.',
      'Select a day to see its events. Open an event to jump back to the application.',
      'Coming up lists the next five dated events.',
      'Add to calendar downloads an ICS file you can import into Google Calendar, Outlook or your phone.',
      'Turn on reminders in Settings for one quiet daily nudge when something needs attention.'
    ],
    tip: 'Reminders use browser notifications. They work best from an installed app.',
    route: '#/calendar',
    routeLabel: 'Open Calendar',
    keywords: ['calendar', 'deadline', 'interview', 'ics', 'export', 'google calendar', 'outlook', 'reminder']
  },
  {
    id: 'people',
    category: 'ahead',
    version: 1,
    icon: 'users',
    title: 'Keep contacts close',
    summary: 'People gathers the recruiters and hiring managers you save with applications, with every role they are connected to.',
    steps: [
      'Add a contact name, role, email or phone when you capture or edit a job.',
      'Open People to see everyone in one list, sorted by name.',
      'Use the email or phone link to reach out, or open an application from the card.',
      'Update a contact in the job record. The People card follows.'
    ],
    tip: 'People only shows contacts from applications that are not archived.',
    route: '#/people',
    routeLabel: 'Open People',
    keywords: ['people', 'contacts', 'recruiter', 'hiring manager', 'email', 'phone', 'network']
  },
  {
    id: 'insights',
    category: 'ahead',
    version: 1,
    icon: 'chart',
    title: 'Learn from your numbers',
    summary: 'Insights shows response, interview and offer rates, where jobs come from and whether you are applying on time.',
    steps: [
      'Mark roles as applied and log replies so the rates have something to count.',
      'Watch the funnel to see where applications narrow.',
      'Compare sources by response rate to decide where to spend more attention.',
      'Use weekly activity and deadline performance to spot a quiet or overloaded week.',
      'Export CSV or the calendar from here when you need the data elsewhere.'
    ],
    tip: 'Small samples are noisy. Read the notes as prompts, not verdicts.',
    route: '#/insights',
    routeLabel: 'Open Insights',
    keywords: ['insights', 'stats', 'response rate', 'interview rate', 'offer', 'funnel', 'sources', 'deadline', 'csv']
  },
  {
    id: 'email',
    category: 'data',
    version: 2,
    icon: 'inbox',
    title: 'Bring in job alerts by email',
    summary: 'Kazi can pull job alerts from Gmail without your password, using a private token inbox and a small script you run yourself.',
    steps: [
      'In Settings, open Email capture, create a private inbox and copy the token.',
      'Open script.google.com, create a project and paste in the Kazi Gmail bridge.',
      'Add KAZI_URL and KAZI_TOKEN in Script Properties, then run setup once and approve Gmail access.',
      'Label the job-alert emails you want with Kazi. The script checks every 15 minutes and sends only those messages.',
      'In Kazi, press Check email. Review the email, read its links and add the jobs you want.',
      'Use this for BrighterMonday, Fuzu, LinkedIn and Indeed alerts. Those sites have no public jobs API; forwarding is the supported path.'
    ],
    tip: 'The token is a password. Emails expire after 14 days; Kazi never scans your whole mailbox or checks in the background.',
    route: '#/settings',
    routeLabel: 'Open Settings',
    keywords: ['email', 'gmail', 'alerts', 'inbox', 'token', 'bridge', 'apps script', 'label', 'forward']
  },
  {
    id: 'ai',
    category: 'data',
    version: 1,
    icon: 'target',
    title: 'Use AI only when you choose',
    summary: 'AI is optional and off by default. Local parsing, CV analysis and drafts work without it.',
    steps: [
      'Turn on AI assistance in Settings. If the deployment has no key, Kazi says so and keeps the local tools.',
      'Use Read with AI on a pasted message, Suggest with AI for a summary, or Generate an AI draft for a cover letter.',
      'Only the text involved in that action is sent to this deployment AI endpoint. Nothing is sent in the background.',
      'Review every AI draft. It can be wrong, generic or too confident.',
      'Turn AI off again at any time. The local tools stay available.'
    ],
    tip: 'Kazi never puts an AI provider key in the browser. The key lives on the server.',
    route: '#/settings',
    routeLabel: 'Open Settings',
    keywords: ['ai', 'assistant', 'summary', 'cover draft', 'privacy', 'key', 'optional']
  },
  {
    id: 'backup',
    category: 'data',
    version: 1,
    icon: 'download',
    title: 'Back up and move devices',
    summary: 'Your workspace lives in this browser. A full backup is the safe way to change phones, clear data or start over.',
    steps: [
      'Open Settings, then Your data, and press Full backup. The JSON file includes applications, CVs, covers, settings and attachments.',
      'Keep the file somewhere private. It is not encrypted.',
      'On a new device, open Kazi, choose Restore backup and pick the file. This replaces the current workspace after confirmation.',
      'Use CSV for a spreadsheet of the pipeline, or Calendar for an ICS export.',
      'Back up before clearing site data, resetting the workspace or changing phones.'
    ],
    tip: 'The app shows the last backup time. If it has been a while, make a new one.',
    route: '#/settings',
    routeLabel: 'Open Settings',
    keywords: ['backup', 'restore', 'json', 'csv', 'ics', 'export', 'import', 'move device', 'storage']
  },
  {
    id: 'settings',
    category: 'data',
    version: 1,
    icon: 'settings',
    title: 'Tune the workspace',
    summary: 'Settings holds reminders, AI, email capture, backups, the sample workspace and the reset button.',
    steps: [
      'Set how many days before a deadline or interview you want to be reminded.',
      'Turn AI or email capture on only if you want them.',
      'Load or remove the sample workspace without touching your own records.',
      'Check local storage used and make a backup.',
      'Use Erase this workspace only when you want a completely clean start.'
    ],
    tip: 'Every setting is optional. Kazi works as a manual tracker with none of them.',
    route: '#/settings',
    routeLabel: 'Open Settings',
    keywords: ['settings', 'reminders', 'ai', 'email', 'backup', 'sample', 'reset', 'storage']
  }
];

export function guideTopic(id) {
  return GUIDE_TOPICS.find(topic => topic.id === id) || null;
}

export function guideTopicsByCategory() {
  return GUIDE_CATEGORIES.map(category => ({
    ...category,
    topics: GUIDE_TOPICS.filter(topic => topic.category === category.id)
  }));
}

export function guideSearchText(topic) {
  const category = GUIDE_CATEGORIES.find(item => item.id === topic.category);
  return [
    category?.label || '',
    topic.title,
    topic.summary,
    ...(topic.steps || []),
    topic.tip || '',
    ...(topic.keywords || [])
  ].join(' ').toLowerCase();
}

export function guideTopicIsNew(topic, seenVersion) {
  const seen = Number(seenVersion);
  // A workspace that predates the guide has no seen version. Announce the
  // guide once without stamping "New" on every topic for that first visit.
  return Number.isFinite(seen) && seen > 0 && topic.version > seen;
}

export function guideUnseenTopics(seenVersion) {
  const seen = Number(seenVersion);
  const baseline = Number.isFinite(seen) ? Math.max(0, Math.floor(seen)) : GUIDE_VERSION;
  return GUIDE_TOPICS.filter(topic => topic.version > baseline);
}

function ownApplications(state) {
  return (Array.isArray(state.applications) ? state.applications : []).filter(app => !app.isDemo);
}

function ownCVs(state) {
  return (Array.isArray(state.cvs) ? state.cvs : []).filter(cv => !cv.isDemo);
}

export function guideChecklist(state = {}) {
  const apps = ownApplications(state);
  const cvs = ownCVs(state);
  const profile = state.profile || {};
  const meta = state.meta || {};
  const hasProfile = !meta.profileIsDemo
    && Boolean(String(profile.name || '').trim())
    && Boolean(String(profile.headline || '').trim() || String(profile.summary || '').trim())
    && (['experience', 'skills', 'education', 'projects', 'certifications']
      .some(key => Array.isArray(profile[key]) && profile[key].length > 0));
  const hasCapture = apps.length > 0;
  const hasSchedule = apps.some(app => app.deadline || app.nextActionDate || app.interviewDate);
  const hasMaster = cvs.some(cv => cv.kind === 'master');
  const hasTailored = cvs.some(cv => cv.kind === 'tailored') || apps.some(app => app.cvId);
  const hasReply = apps.some(app => (Array.isArray(app.replies) && app.replies.length > 0)
    || ['reply', 'assessment', 'interview', 'offer', 'rejected'].includes(app.status));
  const hasBackup = Boolean(meta.lastExportAt);

  return [
    {
      id: 'profile',
      title: 'Add your profile',
      copy: 'Name, headline and a little experience give every CV a head start.',
      done: hasProfile,
      href: '#/studio/profile',
      action: '',
      cta: 'Open profile',
      topic: 'profile'
    },
    {
      id: 'capture',
      title: 'Capture your first job',
      copy: 'Paste a forward, a link, a screenshot or a PDF.',
      done: hasCapture,
      href: '#/jobs',
      action: 'capture',
      cta: 'Capture a job',
      topic: 'capture'
    },
    {
      id: 'schedule',
      title: 'Set a deadline or next step',
      copy: 'A date brings the role back on Today when it matters.',
      done: hasSchedule,
      href: '#/jobs',
      action: '',
      cta: 'Open pipeline',
      topic: 'job'
    },
    {
      id: 'master',
      title: 'Create your master CV',
      copy: 'Build one strong base document from your profile.',
      done: hasMaster,
      href: '#/studio',
      action: '',
      cta: 'Open CV studio',
      topic: 'cv-studio'
    },
    {
      id: 'tailor',
      title: 'Tailor a CV for a job',
      copy: 'See matched and missing keywords before you apply.',
      done: hasTailored,
      href: '#/studio',
      action: '',
      cta: 'Open CV studio',
      topic: 'cv-studio'
    },
    {
      id: 'reply',
      title: 'Log a reply',
      copy: 'Track what an employer said and when to follow up.',
      done: hasReply,
      href: '#/jobs',
      action: '',
      cta: 'Open pipeline',
      topic: 'replies'
    },
    {
      id: 'backup',
      title: 'Back up your workspace',
      copy: 'One JSON file restores everything if you change phones.',
      done: hasBackup,
      href: '#/settings',
      action: '',
      cta: 'Open Settings',
      topic: 'backup'
    }
  ];
}

export function guideProgress(state = {}) {
  const items = guideChecklist(state);
  const done = items.filter(item => item.done).length;
  return {
    items,
    done,
    total: items.length,
    percent: items.length ? Math.round((done / items.length) * 100) : 0,
    next: items.find(item => !item.done) || null,
    complete: done === items.length
  };
}
