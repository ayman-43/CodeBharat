/** Every tool in CodeBharat, grouped the way a student thinks about them. Shared by the menu and the home page. */
export type Tool = { href: string; name: string; does: string };
export type ToolGroup = { id: string; title: string; colour: 'haldi' | 'rani' | 'peacock' | 'bsky'; tilt: number; tools: Tool[] };

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'path',
    title: 'Find your path',
    colour: 'haldi',
    tilt: -2,
    tools: [
      { href: '/career-navigator', name: 'Career navigator', does: 'Step-by-step help picking a career' },
      { href: '/recommendations', name: 'Careers for you', does: 'Roles that match your profile' },
      { href: '/skill-gap', name: 'Skill gap', does: "What you're missing for a role" },
      { href: '/roadmap', name: 'Roadmap', does: 'A week-by-week plan to get there' },
      { href: '/career-graph', name: 'Career graph', does: 'How roles connect to each other' },
    ],
  },
  {
    id: 'ready',
    title: 'Get job-ready',
    colour: 'rani',
    tilt: 1.5,
    tools: [
      { href: '/resume', name: 'Resume builder', does: 'Write and polish your resume' },
      { href: '/interview-prep', name: 'Interview prep', does: 'Common questions for your role' },
      { href: '/ai-interviewer', name: 'Mock interview', does: 'Practise with an AI interviewer' },
      { href: '/english-helper', name: 'English practice', does: 'Speak and write with confidence' },
      { href: '/mentors', name: 'Find a mentor', does: 'People who have done it already' },
    ],
  },
  {
    id: 'learn',
    title: 'Learn',
    colour: 'peacock',
    tilt: 2,
    tools: [
      { href: '/learning-helper', name: 'Study helper', does: 'Notes, quizzes and summaries' },
      { href: '/ai-career-hub', name: 'Skill picks', does: 'What to learn next, with videos' },
      { href: '/resources', name: 'Free courses', does: 'YouTube, NPTEL, Coursera and more' },
      { href: '/ebooks', name: 'eBooks', does: 'Free books for your subjects' },
      { href: '/library-finder', name: 'Libraries near you', does: 'Quiet places to study' },
    ],
  },
  {
    id: 'loop',
    title: 'Stay in the loop',
    colour: 'bsky',
    tilt: -1.5,
    tools: [
      { href: '/calendar', name: 'Calendar', does: 'Plan study, deadlines and interviews' },
      { href: '/career-updates', name: 'Career updates', does: 'Hiring news for your field' },
      { href: '/news', name: 'News', does: "Today's tech and jobs headlines" },
      { href: '/colleges', name: 'Colleges', does: 'Compare colleges and courses' },
      { href: '/community', name: 'Community', does: 'Ask other students' },
    ],
  },
];

/** Tailwind classes per group colour (written out in full so Tailwind keeps them). */
export const GROUP_STYLE: Record<ToolGroup['colour'], { bg: string; text: string }> = {
  haldi: { bg: 'bg-haldi', text: 'text-ink' },
  rani: { bg: 'bg-rani', text: 'text-ink' },
  peacock: { bg: 'bg-peacock-400', text: 'text-ink' },
  bsky: { bg: 'bg-bsky-300', text: 'text-ink' },
};
