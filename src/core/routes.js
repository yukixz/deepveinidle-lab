export const pages = [
  'combat',
  'gather',
  'craft',
  'alchemy',
  'boss-feed',
  'enhance',
  'mastery',
  'forecast',
  'debug',
  'dungeon',
  'admin',
  'support',
];

const labels = {
  combat: ['战斗', 'Combat'],
  gather: ['采集', 'Gather'],
  craft: ['制造', 'Crafting'],
  alchemy: ['炼金', 'Alchemy'],
  enhance: ['强化', 'Enhance'],
  mastery: ['精通', 'Mastery'],
  dungeon: ['地牢', 'Dungeon'],
  'boss-feed': ['技能首领', 'Skilling Bosses'],
  forecast: ['预报', 'Forecast'],
  debug: ['调试', 'Debug'],
  support: ['打赏一下', 'Support'],
  admin: ['管理', 'Admin'],
};

export function sectionLabel(page, language) {
  const [zh, en] = labels[page];
  return language === 'zh' ? zh : en;
}

export function sectionForPath(pathname) {
  const section = pathname.slice(1).replace(/\/$/, '');
  if (section === 'combat' && pathname !== '/combat') return null;
  return pages.includes(section) ? section : null;
}
